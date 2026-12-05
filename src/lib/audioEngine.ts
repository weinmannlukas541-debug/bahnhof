import type { GongStyle, VoicePresetId } from '../types/station';

// Audio- und Durchsagenverwaltung für Station OS
// Realistische Bahnhofsgongs + Neuronale deutsche TTS-Stimmen (Server-Proxy /api/tts + Browser-Fallback)

const PLAYED_EVENTS_STORAGE_KEY = 'station_os_played_announcement_events_v1';

export const VOICE_PRESET_OPTIONS: Array<{
  id: VoicePresetId;
  label: string;
  description: string;
}> = [
  {
    id: 'db-heike',
    label: 'DB Klassik (Weiblich · Klar)',
    description: 'Ruhige, glasklar artikulierte Fernverkehrssprecherin (Heike-Stil)',
  },
  {
    id: 'db-ingo',
    label: 'DB Leitstelle (Männlich · Sonor)',
    description: 'Tiefe, sonore und autoritative Haupthallen-Stimme (Ingo-Stil)',
  },
  {
    id: 'db-modern',
    label: 'ICE Terminal (Modern · Präzise)',
    description: 'Warme, moderne Stimme für digitale Informationstafeln',
  },
  {
    id: 'db-regio',
    label: 'Regio Express (Markant · Direkt)',
    description: 'Markante, direkte Stimme für Bahnsteig- und Umsteigehinweise',
  },
  {
    id: 'db-service',
    label: 'Service-Ansage (Freundlich · Hell)',
    description: 'Freundliche, helle Stimme für allgemeine Fahrgastinformationen',
  },
];

export const GONG_STYLE_OPTIONS: Array<{ id: GongStyle; label: string }> = [
  { id: 'db-3tone', label: 'DB Dreiklang (Klassik C–E–G)' },
  { id: 'regio-2tone', label: 'Regio Zweiklang (E–C)' },
  { id: 'ice-4tone', label: 'ICE Vierklang (C–E–G–H)' },
];

interface QueueItem {
  eventId: string;
  messageText: string;
  playGong: boolean;
  gongStyle: GongStyle;
  voiceId: VoicePresetId;
  customStyle?: string;
  hallReverb: boolean;
  volume: number;
  pitch: number;
  rate: number;
  onStart?: () => void;
  onEnd?: () => void;
}

class StationAudioEngine {
  private audioCtx: AudioContext | null = null;
  private isSpeaking = false;
  private activeSource: AudioBufferSourceNode | null = null;
  private queue: QueueItem[] = [];
  private playedSet: Set<string>;
  private unlocked = false;
  private lastEngineStatus: 'neural' | 'browser-fallback' = 'neural';

  constructor() {
    this.playedSet = this.loadPlayedEvents();
  }

  public getLastEngineStatus(): 'neural' | 'browser-fallback' {
    return this.lastEngineStatus;
  }

  private loadPlayedEvents(): Set<string> {
    try {
      const raw = window.localStorage.getItem(PLAYED_EVENTS_STORAGE_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.slice(-200));
      }
    } catch {
      // Ignore storage failures
    }
    return new Set();
  }

  private persistPlayedEvent(eventId: string): void {
    this.playedSet.add(eventId);
    try {
      const latest = Array.from(this.playedSet).slice(-200);
      window.localStorage.setItem(PLAYED_EVENTS_STORAGE_KEY, JSON.stringify(latest));
    } catch {
      // Ignore storage failures
    }
  }

  public hasPlayedEvent(eventId: string): boolean {
    return this.playedSet.has(eventId);
  }

  public markEventAsSeen(eventId: string): void {
    this.persistPlayedEvent(eventId);
  }

  public isAudioUnlocked(): boolean {
    return this.unlocked;
  }

  public async unlockAudio(): Promise<boolean> {
    try {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!this.audioCtx && AudioContextCtor) {
        this.audioCtx = new AudioContextCtor();
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }
      this.unlocked = true;
      return true;
    } catch (err) {
      console.warn('AudioContext konnte nicht aktiviert werden:', err);
      return false;
    }
  }

  private connectHallChain(ctx: AudioContext, destination: AudioNode, hallReverb: boolean): AudioNode {
    if (!hallReverb) return destination;

    const inputGain = ctx.createGain();
    const dryGain = ctx.createGain();
    const wetGain = ctx.createGain();
    const delayA = ctx.createDelay(1.0);
    const delayB = ctx.createDelay(1.0);
    const feedback = ctx.createGain();
    const damping = ctx.createBiquadFilter();

    dryGain.gain.value = 0.92;
    wetGain.gain.value = 0.19;
    delayA.delayTime.value = 0.085;
    delayB.delayTime.value = 0.145;
    feedback.gain.value = 0.28;

    damping.type = 'lowpass';
    damping.frequency.value = 2600;

    inputGain.connect(dryGain);
    dryGain.connect(destination);

    inputGain.connect(delayA);
    delayA.connect(delayB);
    delayB.connect(damping);
    damping.connect(feedback);
    feedback.connect(delayA);
    damping.connect(wetGain);
    wetGain.connect(destination);

    return inputGain;
  }

  public async playStationGong(
    volumePercent = 85,
    gongStyle: GongStyle = 'db-3tone',
    hallReverb = true
  ): Promise<void> {
    const vol = Math.max(0, Math.min(1, volumePercent / 100));
    if (vol <= 0.01) return;

    try {
      await this.unlockAudio();
      if (!this.audioCtx) return;

      const ctx = this.audioCtx;
      const now = ctx.currentTime;

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(vol * 0.44, now);
      masterGain.connect(ctx.destination);

      const targetNode = this.connectHallChain(ctx, masterGain, hallReverb);

      const notes =
        gongStyle === 'regio-2tone'
          ? [
              { freq: 659.25, start: 0.0, duration: 1.0 },
              { freq: 523.25, start: 0.34, duration: 1.35 },
            ]
          : gongStyle === 'ice-4tone'
            ? [
                { freq: 523.25, start: 0.0, duration: 0.9 },
                { freq: 659.25, start: 0.22, duration: 1.0 },
                { freq: 783.99, start: 0.44, duration: 1.1 },
                { freq: 987.77, start: 0.66, duration: 1.45 },
              ]
            : [
                { freq: 523.25, start: 0.0, duration: 1.05 },
                { freq: 659.25, start: 0.28, duration: 1.15 },
                { freq: 783.99, start: 0.56, duration: 1.55 },
              ];

      for (const note of notes) {
        const startTime = now + note.start;
        const oscPrimary = ctx.createOscillator();
        const oscHarmonic = ctx.createOscillator();
        const noteGain = ctx.createGain();

        oscPrimary.type = 'sine';
        oscPrimary.frequency.setValueAtTime(note.freq, startTime);

        oscHarmonic.type = 'triangle';
        oscHarmonic.frequency.setValueAtTime(note.freq * 2, startTime);

        const harmonicGain = ctx.createGain();
        harmonicGain.gain.setValueAtTime(0.15, startTime);
        harmonicGain.gain.exponentialRampToValueAtTime(0.001, startTime + note.duration * 0.6);

        noteGain.gain.setValueAtTime(0.0001, startTime);
        noteGain.gain.linearRampToValueAtTime(0.85, startTime + 0.02);
        noteGain.gain.exponentialRampToValueAtTime(0.0008, startTime + note.duration);

        oscPrimary.connect(noteGain);
        oscHarmonic.connect(harmonicGain);
        harmonicGain.connect(noteGain);
        noteGain.connect(targetNode);

        oscPrimary.start(startTime);
        oscHarmonic.start(startTime);
        oscPrimary.stop(startTime + note.duration + 0.05);
        oscHarmonic.stop(startTime + note.duration + 0.05);
      }

      const waitMs = gongStyle === 'ice-4tone' ? 1650 : gongStyle === 'regio-2tone' ? 1250 : 1450;
      await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
    } catch (err) {
      console.warn('Bahnhofsgong-Wiedergabe fehlgeschlagen:', err);
    }
  }

  private base64ToArrayBuffer(base64: string): ArrayBuffer {
    const binary = window.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  private async playNeuralAudioBase64(
    audioBase64: string,
    volumePercent: number,
    hallReverb: boolean
  ): Promise<boolean> {
    await this.unlockAudio();
    if (!this.audioCtx) return false;

    const ctx = this.audioCtx;
    const arrayBuffer = this.base64ToArrayBuffer(audioBase64);
    const decoded = await ctx.decodeAudioData(arrayBuffer);

    return new Promise<boolean>((resolve) => {
      try {
        const source = ctx.createBufferSource();
        source.buffer = decoded;
        this.activeSource = source;

        const gainNode = ctx.createGain();
        gainNode.gain.value = Math.max(0, Math.min(1.2, (volumePercent / 100) * 1.05));
        gainNode.connect(ctx.destination);

        const targetNode = this.connectHallChain(ctx, gainNode, hallReverb);
        source.connect(targetNode);

        source.onended = () => {
          if (this.activeSource === source) {
            this.activeSource = null;
          }
          resolve(true);
        };

        source.start(0);
      } catch (err) {
        console.warn('AudioBuffer Wiedergabe fehlgeschlagen:', err);
        resolve(false);
      }
    });
  }

  private async tryNeuralTts(params: {
    text: string;
    voiceId: VoicePresetId;
    customStyle?: string;
    volume: number;
    hallReverb: boolean;
  }): Promise<boolean> {
    try {
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: params.text,
          voiceId: params.voiceId,
          customStyle: params.customStyle || '',
        }),
      });

      if (!resp.ok) {
        return false;
      }

      const data = (await resp.json()) as { audioBase64?: string };
      if (!data.audioBase64) {
        return false;
      }

      const ok = await this.playNeuralAudioBase64(
        data.audioBase64,
        params.volume,
        params.hallReverb
      );
      if (ok) {
        this.lastEngineStatus = 'neural';
      }
      return ok;
    } catch {
      return false;
    }
  }

  private formatAnnouncementForSpeech(text: string): string {
    return text
      .replace(/\bHbf\b/g, 'Hauptbahnhof')
      .replace(/\bBf\b/g, 'Bahnhof')
      .replace(/\bMin\./g, 'Minuten')
      .replace(/\bca\./g, 'circa')
      .replace(/\bICE\b/g, 'I C E')
      .replace(/\bIRE\b/g, 'I R E')
      .replace(/\bRE\b/g, 'R E')
      .replace(/\bRB\b/g, 'R B')
      .replace(/\bIC\b/g, 'I C')
      .replace(/\bEC\b/g, 'E C');
  }

  public getGermanVoices(): SpeechSynthesisVoice[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return [];
    }
    const voices = window.speechSynthesis.getVoices();
    return voices.filter((v) => v.lang.toLowerCase().startsWith('de'));
  }

  private pickBestGermanVoice(voiceId: VoicePresetId = 'db-heike'): SpeechSynthesisVoice | null {
    const deVoices = this.getGermanVoices();
    if (deVoices.length === 0) return null;

    const preferredByPreset: Record<VoicePresetId, string[]> = {
      'db-ingo': ['conrad', 'killian', 'yannick', 'florian', 'stefan', 'markus', 'google deutsch'],
      'db-regio': ['killian', 'conrad', 'katja', 'amala', 'google deutsch'],
      'db-heike': ['katja', 'amala', 'google deutsch', 'hedda', 'petra', 'anna', 'marlene'],
      'db-modern': ['amala', 'vicki', 'katja', 'google deutsch', 'anna'],
      'db-service': ['hedda', 'petra', 'anna', 'katja', 'google deutsch'],
    };

    const preferredOrder = [...(preferredByPreset[voiceId] || []), 'de-de'];
    for (const pattern of preferredOrder) {
      const match = deVoices.find(
        (v) => v.name.toLowerCase().includes(pattern) || v.lang.toLowerCase() === pattern
      );
      if (match) return match;
    }
    return deVoices[0];
  }

  public speakGermanBrowserFallback(
    text: string,
    options: { volume?: number; pitch?: number; rate?: number; voiceId?: VoicePresetId } = {}
  ): Promise<void> {
    this.lastEngineStatus = 'browser-fallback';
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        resolve();
        return;
      }

      try {
        window.speechSynthesis.cancel();
        const spokenText = this.formatAnnouncementForSpeech(text);
        const utterance = new SpeechSynthesisUtterance(spokenText);
        utterance.lang = 'de-DE';
        const voiceId = options.voiceId || 'db-heike';
        const voice = this.pickBestGermanVoice(voiceId);
        if (voice) {
          utterance.voice = voice;
        }
        const presetPitchOffset =
          voiceId === 'db-ingo' ? -0.14 : voiceId === 'db-service' ? 0.08 : voiceId === 'db-regio' ? -0.05 : 0;
        const presetRateOffset =
          voiceId === 'db-ingo' ? -0.04 : voiceId === 'db-regio' ? 0.04 : 0;

        utterance.volume = Math.max(0, Math.min(1, (options.volume ?? 90) / 100));
        utterance.pitch = Math.max(0.6, Math.min(1.4, (options.pitch ?? 1.0) + presetPitchOffset));
        utterance.rate = Math.max(0.75, Math.min(1.25, (options.rate ?? 0.96) + presetRateOffset));

        let settled = false;
        const finish = () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        };

        utterance.onend = finish;
        utterance.onerror = finish;
        setTimeout(finish, Math.max(8000, spokenText.length * 115));

        window.speechSynthesis.speak(utterance);
      } catch {
        resolve();
      }
    });
  }

  public async speakGerman(
    text: string,
    options: {
      volume?: number;
      pitch?: number;
      rate?: number;
      voiceId?: VoicePresetId;
      customStyle?: string;
      hallReverb?: boolean;
    } = {}
  ): Promise<void> {
    const vol = options.volume ?? 90;
    if (vol <= 0) return;

    const spokenText = this.formatAnnouncementForSpeech(text);
    const neuralOk = await this.tryNeuralTts({
      text: spokenText,
      voiceId: options.voiceId || 'db-heike',
      customStyle: options.customStyle,
      volume: vol,
      hallReverb: options.hallReverb ?? true,
    });

    if (!neuralOk) {
      await this.speakGermanBrowserFallback(spokenText, options);
    }
  }

  public stopAll(): void {
    this.queue = [];
    this.isSpeaking = false;
    if (this.activeSource) {
      try {
        this.activeSource.stop();
      } catch {
        // Ignore already stopped source
      }
      this.activeSource = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public enqueueAnnouncement(params: {
    eventId: string;
    messageText: string;
    playGong: boolean;
    gongStyle?: GongStyle;
    voiceId?: VoicePresetId;
    customStyle?: string;
    hallReverb?: boolean;
    volume?: number;
    pitch?: number;
    rate?: number;
    skipDedupe?: boolean;
    onStart?: () => void;
    onEnd?: () => void;
  }): boolean {
    if (!params.skipDedupe && this.hasPlayedEvent(params.eventId)) {
      return false;
    }
    if (!params.skipDedupe) {
      this.persistPlayedEvent(params.eventId);
    }

    this.queue.push({
      eventId: params.eventId,
      messageText: params.messageText,
      playGong: params.playGong,
      gongStyle: params.gongStyle || 'db-3tone',
      voiceId: params.voiceId || 'db-heike',
      customStyle: params.customStyle,
      hallReverb: params.hallReverb ?? true,
      volume: params.volume ?? 90,
      pitch: params.pitch ?? 1.0,
      rate: params.rate ?? 0.96,
      onStart: params.onStart,
      onEnd: params.onEnd,
    });

    void this.processQueue();
    return true;
  }

  private async processQueue(): Promise<void> {
    if (this.isSpeaking) return;
    const next = this.queue.shift();
    if (!next) return;

    this.isSpeaking = true;
    try {
      next.onStart?.();
      if (next.playGong) {
        await this.playStationGong(next.volume, next.gongStyle, next.hallReverb);
      }
      await this.speakGerman(next.messageText, {
        volume: next.volume,
        pitch: next.pitch,
        rate: next.rate,
        voiceId: next.voiceId,
        customStyle: next.customStyle,
        hallReverb: next.hallReverb,
      });
    } finally {
      next.onEnd?.();
      this.isSpeaking = false;
      if (this.queue.length > 0) {
        void this.processQueue();
      }
    }
  }
}

export const audioEngine = new StationAudioEngine();
