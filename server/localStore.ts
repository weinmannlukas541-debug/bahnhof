import fs from 'fs';
import os from 'os';
import path from 'path';
import type {
  AnnouncementEvent,
  AuditLog,
  DisplayBoard,
  PrinterProfile,
  RailwayLine,
  StationConfig,
  TicketSale,
  TicketTemplate,
  TrainService,
} from '../src/types/station.js';
import {
  DEFAULT_STATION_CONFIG,
  buildDefaultPrinters,
  buildDefaultTicketTemplates,
  buildSampleDisplays,
  buildSampleLines,
  buildSampleTrains,
} from '../src/lib/seedData.js';

export interface StationStateSnapshot {
  revision: number;
  stationConfig: StationConfig;
  trains: TrainService[];
  lines: RailwayLine[];
  announcements: AnnouncementEvent[];
  displays: DisplayBoard[];
  tickets: TicketSale[];
  ticketTemplates: TicketTemplate[];
  printers: PrinterProfile[];
  auditLogs: AuditLog[];
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'station-state.json');

function createInitialState(): StationStateSnapshot {
  const now = new Date().toISOString();
  return {
    revision: 1,
    stationConfig: {
      ...DEFAULT_STATION_CONFIG,
      updatedAt: now,
      updatedBy: 'local',
    },
    trains: buildSampleTrains('local').map((t) => ({ ...t, updatedAt: now })),
    lines: buildSampleLines().map((l) => ({ ...l, createdAt: now, updatedAt: now })),
    announcements: [],
    displays: buildSampleDisplays().map((d) => ({ ...d, updatedAt: now })),
    tickets: [],
    ticketTemplates: buildDefaultTicketTemplates('local').map((t) => ({ ...t, updatedAt: now })),
    printers: buildDefaultPrinters('local').map((p) => ({ ...p, updatedAt: now })),
    auditLogs: [
      {
        id: `log_init_${Date.now()}`,
        category: 'system',
        action: 'Lokales Netzwerk gestartet',
        details: 'Station OS arbeitet anmeldefrei im lokalen Netzwerk.',
        actorUid: 'local',
        actorName: 'System',
        createdAt: now,
      },
    ],
    updatedAt: now,
  };
}

export class LocalStationStore {
  private state: StationStateSnapshot;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.state = this.loadFromDisk();
  }

  private loadFromDisk(): StationStateSnapshot {
    try {
      if (fs.existsSync(STATE_FILE)) {
        const raw = fs.readFileSync(STATE_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<StationStateSnapshot>;
        if (parsed && parsed.stationConfig && Array.isArray(parsed.trains)) {
          return {
            revision: typeof parsed.revision === 'number' ? parsed.revision : 1,
            stationConfig: {
              ...DEFAULT_STATION_CONFIG,
              ...parsed.stationConfig,
              announcementDefaults: {
                ...DEFAULT_STATION_CONFIG.announcementDefaults,
                ...(parsed.stationConfig.announcementDefaults || {}),
              },
            },
            trains: Array.isArray(parsed.trains) ? parsed.trains : [],
            lines: Array.isArray(parsed.lines) ? parsed.lines : [],
            announcements: Array.isArray(parsed.announcements) ? parsed.announcements : [],
            displays: Array.isArray(parsed.displays) ? parsed.displays : buildSampleDisplays(),
            tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
            ticketTemplates:
              Array.isArray(parsed.ticketTemplates) && parsed.ticketTemplates.length > 0
                ? parsed.ticketTemplates
                : buildDefaultTicketTemplates('local'),
            printers: Array.isArray(parsed.printers) ? parsed.printers : buildDefaultPrinters('local'),
            auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
            updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
          };
        }
      }
    } catch (err) {
      console.error('Warnung: Lokale Stationsdatei konnte nicht gelesen werden, nutze Standarddaten.', err);
    }

    const initial = createInitialState();
    this.writeToDiskSync(initial);
    return initial;
  }

  private writeToDiskSync(snapshot: StationStateSnapshot) {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmpPath = `${STATE_FILE}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf-8');
      fs.renameSync(tmpPath, STATE_FILE);
    } catch (err) {
      console.error('Fehler beim Speichern von station-state.json:', err);
    }
  }

  private scheduleSave() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.writeToDiskSync(this.state);
    }, 120);
  }

  private touch() {
    this.state.revision += 1;
    this.state.updatedAt = new Date().toISOString();
    this.scheduleSave();
  }

  getSnapshot(): StationStateSnapshot {
    return this.state;
  }

  /**
   * Processes a named idempotent mutation event from a LAN client.
   * Returns a broadcast event payload if state changed, or null if ignored (e.g. duplicate).
   */
  applyMutation(
    type: string,
    payload: Record<string, unknown>
  ): { type: string; payload: Record<string, unknown>; revision: number } | null {
    const now = new Date().toISOString();

    switch (type) {
      case 'config:save': {
        const cfg = payload.config as StationConfig | undefined;
        if (!cfg || typeof cfg.stationName !== 'string') return null;
        this.state.stationConfig = { ...cfg, updatedAt: now };
        this.touch();
        return { type, payload: { config: this.state.stationConfig }, revision: this.state.revision };
      }

      case 'train:upsert': {
        const train = payload.train as TrainService | undefined;
        if (!train || !train.id) return null;
        const nextTrain: TrainService = { ...train, updatedAt: now };
        const idx = this.state.trains.findIndex((t) => t.id === train.id);
        if (idx >= 0) {
          this.state.trains[idx] = nextTrain;
        } else {
          this.state.trains.push(nextTrain);
        }
        this.state.trains.sort((a, b) => a.scheduledDeparture.localeCompare(b.scheduledDeparture));
        this.touch();
        return { type, payload: { train: nextTrain }, revision: this.state.revision };
      }

      case 'train:delete': {
        const trainId = typeof payload.trainId === 'string' ? payload.trainId : '';
        if (!trainId) return null;
        const prevLen = this.state.trains.length;
        this.state.trains = this.state.trains.filter((t) => t.id !== trainId);
        if (this.state.trains.length === prevLen) return null;
        this.touch();
        return { type, payload: { trainId }, revision: this.state.revision };
      }

      case 'line:upsert': {
        const line = payload.line as RailwayLine | undefined;
        if (!line || !line.id) return null;
        const nextLine: RailwayLine = { ...line, createdAt: line.createdAt || now, updatedAt: now };
        const idx = this.state.lines.findIndex((l) => l.id === line.id);
        if (idx >= 0) {
          this.state.lines[idx] = nextLine;
        } else {
          this.state.lines.push(nextLine);
        }
        this.state.lines.sort((a, b) => a.code.localeCompare(b.code));
        this.touch();
        return { type, payload: { line: nextLine }, revision: this.state.revision };
      }

      case 'line:delete': {
        const lineId = typeof payload.lineId === 'string' ? payload.lineId : '';
        if (!lineId) return null;
        const prevLen = this.state.lines.length;
        this.state.lines = this.state.lines.filter((l) => l.id !== lineId);
        if (this.state.lines.length === prevLen) return null;
        this.touch();
        return { type, payload: { lineId }, revision: this.state.revision };
      }

      case 'announcement:create': {
        const ann = payload.announcement as AnnouncementEvent | undefined;
        if (!ann || !ann.id) return null;
        // Idempotency guard against duplicate announcements
        if (
          this.state.announcements.some(
            (a) => a.id === ann.id || (ann.eventId && a.eventId === ann.eventId)
          )
        ) {
          return null;
        }
        const nextAnn: AnnouncementEvent = { ...ann, publishedAt: ann.publishedAt || now };
        this.state.announcements.unshift(nextAnn);
        if (this.state.announcements.length > 80) {
          this.state.announcements.length = 80;
        }
        this.touch();
        return { type, payload: { announcement: nextAnn }, revision: this.state.revision };
      }

      case 'announcement:delete': {
        const id = typeof payload.id === 'string' ? payload.id : '';
        if (!id) return null;
        const prevLen = this.state.announcements.length;
        this.state.announcements = this.state.announcements.filter((a) => a.id !== id);
        if (this.state.announcements.length === prevLen) return null;
        this.touch();
        return { type, payload: { id }, revision: this.state.revision };
      }

      case 'display:upsert': {
        const display = payload.display as DisplayBoard | undefined;
        if (!display || !display.id) return null;
        const nextDisplay: DisplayBoard = { ...display, updatedAt: now };
        const idx = this.state.displays.findIndex((d) => d.id === display.id);
        if (idx >= 0) {
          this.state.displays[idx] = nextDisplay;
        } else {
          this.state.displays.push(nextDisplay);
        }
        this.touch();
        return { type, payload: { display: nextDisplay }, revision: this.state.revision };
      }

      case 'display:delete': {
        const displayId = typeof payload.displayId === 'string' ? payload.displayId : '';
        if (!displayId) return null;
        const prevLen = this.state.displays.length;
        this.state.displays = this.state.displays.filter((d) => d.id !== displayId);
        if (this.state.displays.length === prevLen) return null;
        this.touch();
        return { type, payload: { displayId }, revision: this.state.revision };
      }

      case 'ticket:create': {
        const ticket = payload.ticket as TicketSale | undefined;
        if (!ticket || !ticket.id) return null;
        if (this.state.tickets.some((t) => t.id === ticket.id)) return null;
        const nextTicket: TicketSale = {
          ...ticket,
          createdAt: ticket.createdAt || now,
          updatedAt: now,
        };
        this.state.tickets.unshift(nextTicket);
        if (this.state.tickets.length > 500) {
          this.state.tickets.length = 500;
        }
        this.touch();
        return { type, payload: { ticket: nextTicket }, revision: this.state.revision };
      }

      case 'ticket:reprint': {
        const ticketId = typeof payload.ticketId === 'string' ? payload.ticketId : '';
        if (!ticketId) return null;
        const idx = this.state.tickets.findIndex((t) => t.id === ticketId);
        if (idx < 0) return null;
        const updated: TicketSale = {
          ...this.state.tickets[idx],
          reprintCount: (this.state.tickets[idx].reprintCount || 0) + 1,
          updatedAt: now,
        };
        this.state.tickets[idx] = updated;
        this.touch();
        return { type, payload: { ticket: updated }, revision: this.state.revision };
      }

      case 'ticket:cancel': {
        const ticketId = typeof payload.ticketId === 'string' ? payload.ticketId : '';
        const status = payload.status === 'refunded' ? 'refunded' : 'cancelled';
        if (!ticketId) return null;
        const idx = this.state.tickets.findIndex((t) => t.id === ticketId);
        if (idx < 0) return null;
        const updated: TicketSale = {
          ...this.state.tickets[idx],
          status,
          updatedAt: now,
        };
        this.state.tickets[idx] = updated;
        this.touch();
        return { type, payload: { ticket: updated }, revision: this.state.revision };
      }

      case 'template:upsert': {
        const template = payload.template as TicketTemplate | undefined;
        if (!template || !template.id) return null;
        const nextTpl: TicketTemplate = { ...template, updatedAt: now };
        const idx = this.state.ticketTemplates.findIndex((t) => t.id === template.id);
        if (idx >= 0) {
          this.state.ticketTemplates[idx] = nextTpl;
        } else {
          this.state.ticketTemplates.push(nextTpl);
        }
        this.touch();
        return { type, payload: { template: nextTpl }, revision: this.state.revision };
      }

      case 'template:delete': {
        const templateId = typeof payload.templateId === 'string' ? payload.templateId : '';
        if (!templateId) return null;
        const prevLen = this.state.ticketTemplates.length;
        this.state.ticketTemplates = this.state.ticketTemplates.filter((t) => t.id !== templateId);
        if (this.state.ticketTemplates.length === prevLen) return null;
        this.touch();
        return { type, payload: { templateId }, revision: this.state.revision };
      }

      case 'printer:upsert': {
        const printer = payload.printer as PrinterProfile | undefined;
        if (!printer || !printer.id) return null;
        const nextPrinter: PrinterProfile = {
          ...printer,
          connectionType: printer.connectionType === 'a4-printer' ? 'a4-printer' : 'bluetooth',
          updatedAt: now,
        };
        const idx = this.state.printers.findIndex((p) => p.id === printer.id);
        if (idx >= 0) {
          this.state.printers[idx] = nextPrinter;
        } else {
          this.state.printers.push(nextPrinter);
        }
        this.touch();
        return { type, payload: { printer: nextPrinter }, revision: this.state.revision };
      }

      case 'printer:delete': {
        const printerId = typeof payload.printerId === 'string' ? payload.printerId : '';
        if (!printerId) return null;
        const prevLen = this.state.printers.length;
        this.state.printers = this.state.printers.filter((p) => p.id !== printerId);
        if (this.state.printers.length === prevLen) return null;
        this.touch();
        return { type, payload: { printerId }, revision: this.state.revision };
      }

      case 'log:append': {
        const log = payload.log as AuditLog | undefined;
        if (!log || !log.id) return null;
        if (this.state.auditLogs.some((l) => l.id === log.id)) return null;
        const nextLog: AuditLog = { ...log, createdAt: log.createdAt || now };
        this.state.auditLogs.unshift(nextLog);
        if (this.state.auditLogs.length > 200) {
          this.state.auditLogs.length = 200;
        }
        this.touch();
        return { type, payload: { log: nextLog }, revision: this.state.revision };
      }

      case 'state:seed': {
        const seeded = createInitialState();
        seeded.revision = this.state.revision + 1;
        this.state = seeded;
        this.writeToDiskSync(this.state);
        return {
          type: 'sync:init',
          payload: { state: this.state },
          revision: this.state.revision,
        };
      }

      case 'state:import-schedule': {
        const trains = payload.trains as TrainService[] | undefined;
        if (!Array.isArray(trains)) return null;
        for (const tr of trains) {
          if (!tr || !tr.id) continue;
          const idx = this.state.trains.findIndex((t) => t.id === tr.id);
          const next = { ...tr, updatedAt: now };
          if (idx >= 0) this.state.trains[idx] = next;
          else this.state.trains.push(next);
        }
        this.state.trains.sort((a, b) => a.scheduledDeparture.localeCompare(b.scheduledDeparture));
        this.touch();
        return {
          type: 'sync:init',
          payload: { state: this.state },
          revision: this.state.revision,
        };
      }

      default:
        return null;
    }
  }
}

export function getLanUrls(port: number): string[] {
  const interfaces = os.networkInterfaces();
  const urls: string[] = [];
  for (const name of Object.keys(interfaces)) {
    const list = interfaces[name];
    if (!list) continue;
    for (const iface of list) {
      if (iface.family === 'IPv4' && !iface.internal) {
        urls.push(`http://${iface.address}:${port}`);
      }
    }
  }
  return Array.from(new Set(urls));
}
