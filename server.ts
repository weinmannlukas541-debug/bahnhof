import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { LocalStationStore, getLanUrls } from './server/localStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Dedicated Gemini TTS client (v1beta required for speechMetadata and speechConfig)
const apiKey = process.env.GEMINI_API_KEY;
const ttsAi = apiKey
  ? new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

interface VoicePreset {
  id: string;
  label: string;
  description: string;
  geminiVoice: 'Kore' | 'Charon' | 'Zephyr' | 'Fenrir' | 'Puck';
  style: string;
}

const VOICE_PRESETS: Record<string, VoicePreset> = {
  'db-heike': {
    id: 'db-heike',
    label: 'DB Klassik (Weiblich · Klar)',
    description: 'Professionelle, ruhige Bahnhofssprecherin im Stil moderner DB-Fernverkehrsansagen.',
    geminiVoice: 'Kore',
    style:
      'Sprich auf akzentfreiem Hochdeutsch wie eine professionelle Bahnhofssprecherin der Deutschen Bahn: ruhig, glasklar artikuliert, sachlich-freundlich, angenehmes Tempo mit deutlicher Betonung von Zugnummern, Zielbahnhöfen, Uhrzeiten und Gleisnummern.',
  },
  'db-ingo': {
    id: 'db-ingo',
    label: 'DB Leitstelle (Männlich · Sonor)',
    description: 'Tiefe, ruhige und autoritative männliche Bahnhofsstimme für Haupthallen.',
    geminiVoice: 'Charon',
    style:
      'Sprich auf akzentfreiem Hochdeutsch wie ein erfahrener männlicher Bahnhofssprecher der Deutschen Bahn: ruhige, sonore, autoritative Stimme mit hoher Sprachverständlichkeit in großen Bahnhofshallen.',
  },
  'db-modern': {
    id: 'db-modern',
    label: 'ICE Terminal (Modern · Präzise)',
    description: 'Moderne, warme und präzise Stimme für digitale Informationstafeln.',
    geminiVoice: 'Zephyr',
    style:
      'Sprich auf akzentfreiem Hochdeutsch mit einer modernen, warmen, präzisen Ansagestimme für digitale Fernverkehrsbahnhöfe.',
  },
  'db-regio': {
    id: 'db-regio',
    label: 'Regio Express (Markant · Direkt)',
    description: 'Markante, direkte Stimme für schnelle Bahnsteig- und Umsteigehinweise.',
    geminiVoice: 'Fenrir',
    style:
      'Sprich auf akzentfreiem Hochdeutsch mit einer markanten, direkten und sehr deutlichen Stimme für kurze Bahnsteig-Durchsagen.',
  },
  'db-service': {
    id: 'db-service',
    label: 'Service-Ansage (Freundlich · Hell)',
    description: 'Freundliche, helle Stimme für allgemeine Fahrgastinformationen.',
    geminiVoice: 'Puck',
    style:
      'Sprich auf akzentfreiem Hochdeutsch freundlich, hell und einladend wie eine moderne Service-Ansage im Personenverkehr.',
  },
};

// Bounded in-memory LRU cache so multiple connected boards share identical TTS audio
const ttsCache = new Map<string, { audioBase64: string; mimeType: string; voiceId: string }>();
const MAX_CACHE_ENTRIES = 45;

function getCachedTts(key: string) {
  const hit = ttsCache.get(key);
  if (!hit) return null;
  ttsCache.delete(key);
  ttsCache.set(key, hit);
  return hit;
}

function setCachedTts(
  key: string,
  val: { audioBase64: string; mimeType: string; voiceId: string }
) {
  if (ttsCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = ttsCache.keys().next().value;
    if (oldest) ttsCache.delete(oldest);
  }
  ttsCache.set(key, val);
}

async function startServer() {
  const store = new LocalStationStore();
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mode: 'local-network',
      ttsConfigured: Boolean(ttsAi),
      voices: Object.values(VOICE_PRESETS).map(({ id, label, description }) => ({
        id,
        label,
        description,
      })),
    });
  });

  app.get('/api/network-info', (_req, res) => {
    const lanUrls = getLanUrls(PORT);
    res.json({
      port: PORT,
      lanUrls,
      primaryUrl: lanUrls[0] || `http://localhost:${PORT}`,
    });
  });

  app.get('/api/state', (_req, res) => {
    res.json(store.getSnapshot());
  });

  app.get('/api/tts/voices', (_req, res) => {
    res.json({
      ttsConfigured: Boolean(ttsAi),
      voices: Object.values(VOICE_PRESETS).map(({ id, label, description }) => ({
        id,
        label,
        description,
      })),
    });
  });

  app.post('/api/tts', async (req, res) => {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const rawVoiceId = typeof req.body?.voiceId === 'string' ? req.body.voiceId : 'db-heike';
    const customStyle = typeof req.body?.customStyle === 'string' ? req.body.customStyle.trim() : '';

    if (!rawText || rawText.length > 1000) {
      return res.status(400).json({ error: 'Ungültiger Durchsagetext (1–1000 Zeichen erforderlich).' });
    }

    if (!ttsAi) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY ist auf dem Server nicht konfiguriert.',
        fallbackRecommended: true,
      });
    }

    const preset = VOICE_PRESETS[rawVoiceId] || VOICE_PRESETS['db-heike'];
    const stylePrompt = customStyle ? customStyle.slice(0, 220) : preset.style;
    const cacheKey = `${preset.id}::${stylePrompt}::${rawText}`;

    const cached = getCachedTts(cacheKey);
    if (cached) {
      return res.json({ ...cached, cached: true });
    }

    try {
      const model = customStyle ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';
      const response = await ttsAi.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: rawText,
                speechMetadata: {
                  style: stylePrompt,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: preset.geminiVoice,
              },
            },
          },
        },
      });

      const part = response.candidates?.[0]?.content?.parts?.[0];
      const base64Audio = part?.inlineData?.data;
      const mimeType = part?.inlineData?.mimeType || 'audio/wav';

      if (!base64Audio) {
        return res.status(502).json({
          error: 'TTS-Modell hat keine Audiodaten zurückgegeben.',
          fallbackRecommended: true,
        });
      }

      const result = {
        audioBase64: base64Audio,
        mimeType,
        voiceId: preset.id,
      };
      setCachedTts(cacheKey, result);
      return res.json({ ...result, cached: false });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'TTS-Generierung fehlgeschlagen.';
      console.error('Gemini TTS Error:', message);
      return res.status(500).json({
        error: message,
        fallbackRecommended: true,
      });
    }
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  const broadcastJson = (msg: Record<string, unknown>) => {
    const serialized = JSON.stringify(msg);
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    });
  };

  const broadcastPresence = () => {
    let count = 0;
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) count += 1;
    });
    broadcastJson({ type: 'presence:update', connectedClients: count });
  };

  wss.on('connection', (socket) => {
    socket.send(
      JSON.stringify({
        type: 'sync:init',
        payload: { state: store.getSnapshot() },
        revision: store.getSnapshot().revision,
      })
    );
    broadcastPresence();

    socket.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString('utf-8')) as {
          type?: string;
          payload?: Record<string, unknown>;
          clientId?: string;
        };
        if (!parsed?.type) return;

        if (parsed.type === 'sync:request') {
          socket.send(
            JSON.stringify({
              type: 'sync:init',
              payload: { state: store.getSnapshot() },
              revision: store.getSnapshot().revision,
            })
          );
          return;
        }

        const result = store.applyMutation(parsed.type, parsed.payload || {});
        if (result) {
          broadcastJson({
            ...result,
            originClientId: parsed.clientId || null,
          });
        }
      } catch (err) {
        console.error('WS-Nachricht ungültig:', err);
      }
    });

    socket.on('close', () => {
      broadcastPresence();
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    const lanUrls = getLanUrls(PORT);
    console.log(`Station OS (Lokales Netzwerk, ohne Login) läuft auf http://localhost:${PORT}`);
    if (lanUrls.length > 0) {
      console.log(`Im selben WLAN/LAN erreichbar unter: ${lanUrls.join(', ')}`);
    }
  });
}

void startServer();
