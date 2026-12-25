import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_STATION_CONFIG,
  addMinutesToTime,
  buildDefaultPrinters,
  buildDefaultTicketTemplates,
  buildSampleDisplays,
  buildSampleLines,
  buildSampleTrains,
  generateAnnouncementText,
} from '../lib/seedData';
import type {
  AnnouncementEvent,
  AnnouncementType,
  AuditLog,
  DisplayBoard,
  PrinterProfile,
  RailwayLine,
  RoleGrant,
  StationConfig,
  TicketSale,
  TicketTemplate,
  TrainService,
  UserAccount,
  UserRole,
} from '../types/station';

export interface AuthUserInfo {
  uid: string;
  email: string;
  displayName: string;
}

export type NetworkSyncStatus = 'connected' | 'reconnecting' | 'local-only';

interface LocalSnapshot {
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
  updatedAt?: string;
}

const STORAGE_KEY = 'station_os_local_state_v2';
const DEVICE_LABEL_KEY = 'station_os_device_label';
const BROADCAST_CHANNEL_NAME = 'station-os-lan-bus';

function makeLocalId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function createDefaultSnapshot(): LocalSnapshot {
  const now = new Date().toISOString();
  return {
    revision: 1,
    stationConfig: { ...DEFAULT_STATION_CONFIG, updatedAt: now, updatedBy: 'local' },
    trains: buildSampleTrains('local').map((t) => ({ ...t, updatedAt: now })),
    lines: buildSampleLines().map((l) => ({ ...l, createdAt: now, updatedAt: now })),
    announcements: [],
    displays: buildSampleDisplays().map((d) => ({ ...d, updatedAt: now })),
    tickets: [],
    ticketTemplates: buildDefaultTicketTemplates('local').map((t) => ({ ...t, updatedAt: now })),
    printers: buildDefaultPrinters('local').map((p) => ({ ...p, updatedAt: now })),
    auditLogs: [],
    updatedAt: now,
  };
}

function loadCachedSnapshot(): LocalSnapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalSnapshot>;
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
          trains: parsed.trains,
          lines: Array.isArray(parsed.lines) ? parsed.lines : [],
          announcements: Array.isArray(parsed.announcements) ? parsed.announcements : [],
          displays:
            Array.isArray(parsed.displays) && parsed.displays.length > 0
              ? parsed.displays
              : buildSampleDisplays(),
          tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
          ticketTemplates:
            Array.isArray(parsed.ticketTemplates) && parsed.ticketTemplates.length > 0
              ? parsed.ticketTemplates
              : buildDefaultTicketTemplates('local'),
          printers:
            Array.isArray(parsed.printers) && parsed.printers.length > 0
              ? parsed.printers
              : buildDefaultPrinters('local'),
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
          updatedAt: parsed.updatedAt,
        };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return createDefaultSnapshot();
}

function persistCachedSnapshot(snap: LocalSnapshot) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
  } catch {
    // Ignore quota errors (e.g. very large uploaded images)
  }
}

function applyEventToSnapshot(
  prev: LocalSnapshot,
  type: string,
  payload: Record<string, unknown>,
  revision?: number
): LocalSnapshot {
  const nextRev = typeof revision === 'number' ? revision : prev.revision + 1;

  switch (type) {
    case 'sync:init': {
      const incoming = payload.state as LocalSnapshot | undefined;
      if (!incoming || !incoming.stationConfig) return prev;
      return {
        ...incoming,
        revision: typeof incoming.revision === 'number' ? incoming.revision : nextRev,
        stationConfig: {
          ...DEFAULT_STATION_CONFIG,
          ...incoming.stationConfig,
          announcementDefaults: {
            ...DEFAULT_STATION_CONFIG.announcementDefaults,
            ...(incoming.stationConfig.announcementDefaults || {}),
          },
        },
        trains: Array.isArray(incoming.trains) ? incoming.trains : [],
        lines: Array.isArray(incoming.lines) ? incoming.lines : [],
        announcements: Array.isArray(incoming.announcements) ? incoming.announcements : [],
        displays:
          Array.isArray(incoming.displays) && incoming.displays.length > 0
            ? incoming.displays
            : buildSampleDisplays(),
        tickets: Array.isArray(incoming.tickets) ? incoming.tickets : [],
        ticketTemplates:
          Array.isArray(incoming.ticketTemplates) && incoming.ticketTemplates.length > 0
            ? incoming.ticketTemplates
            : buildDefaultTicketTemplates('local'),
        printers:
          Array.isArray(incoming.printers) && incoming.printers.length > 0
            ? incoming.printers
            : buildDefaultPrinters('local'),
        auditLogs: Array.isArray(incoming.auditLogs) ? incoming.auditLogs : [],
      };
    }

    case 'config:save': {
      const cfg = payload.config as StationConfig | undefined;
      if (!cfg) return prev;
      return { ...prev, revision: nextRev, stationConfig: cfg };
    }

    case 'train:upsert': {
      const train = payload.train as TrainService | undefined;
      if (!train?.id) return prev;
      const list = [...prev.trains];
      const idx = list.findIndex((t) => t.id === train.id);
      if (idx >= 0) list[idx] = train;
      else list.push(train);
      list.sort((a, b) => a.scheduledDeparture.localeCompare(b.scheduledDeparture));
      return { ...prev, revision: nextRev, trains: list };
    }

    case 'train:delete': {
      const trainId = typeof payload.trainId === 'string' ? payload.trainId : '';
      return {
        ...prev,
        revision: nextRev,
        trains: prev.trains.filter((t) => t.id !== trainId),
      };
    }

    case 'line:upsert': {
      const line = payload.line as RailwayLine | undefined;
      if (!line?.id) return prev;
      const list = [...prev.lines];
      const idx = list.findIndex((l) => l.id === line.id);
      if (idx >= 0) list[idx] = line;
      else list.push(line);
      list.sort((a, b) => a.code.localeCompare(b.code));
      return { ...prev, revision: nextRev, lines: list };
    }

    case 'line:delete': {
      const lineId = typeof payload.lineId === 'string' ? payload.lineId : '';
      return {
        ...prev,
        revision: nextRev,
        lines: prev.lines.filter((l) => l.id !== lineId),
      };
    }

    case 'announcement:create': {
      const ann = payload.announcement as AnnouncementEvent | undefined;
      if (!ann?.id) return prev;
      if (prev.announcements.some((a) => a.id === ann.id || (ann.eventId && a.eventId === ann.eventId))) {
        return prev;
      }
      return {
        ...prev,
        revision: nextRev,
        announcements: [ann, ...prev.announcements].slice(0, 80),
      };
    }

    case 'announcement:delete': {
      const id = typeof payload.id === 'string' ? payload.id : '';
      return {
        ...prev,
        revision: nextRev,
        announcements: prev.announcements.filter((a) => a.id !== id),
      };
    }

    case 'display:upsert': {
      const display = payload.display as DisplayBoard | undefined;
      if (!display?.id) return prev;
      const list = [...prev.displays];
      const idx = list.findIndex((d) => d.id === display.id);
      if (idx >= 0) list[idx] = display;
      else list.push(display);
      return { ...prev, revision: nextRev, displays: list };
    }

    case 'display:delete': {
      const displayId = typeof payload.displayId === 'string' ? payload.displayId : '';
      return {
        ...prev,
        revision: nextRev,
        displays: prev.displays.filter((d) => d.id !== displayId),
      };
    }

    case 'ticket:create': {
      const ticket = payload.ticket as TicketSale | undefined;
      if (!ticket?.id) return prev;
      if (prev.tickets.some((t) => t.id === ticket.id)) return prev;
      return {
        ...prev,
        revision: nextRev,
        tickets: [ticket, ...prev.tickets].slice(0, 500),
      };
    }

    case 'ticket:reprint': {
      const ticket = payload.ticket as TicketSale | undefined;
      const ticketId = typeof payload.ticketId === 'string' ? payload.ticketId : ticket?.id;
      if (!ticketId) return prev;
      return {
        ...prev,
        revision: nextRev,
        tickets: prev.tickets.map((t) =>
          t.id === ticketId
            ? ticket || { ...t, reprintCount: (t.reprintCount || 0) + 1 }
            : t
        ),
      };
    }

    case 'ticket:cancel': {
      const ticket = payload.ticket as TicketSale | undefined;
      const ticketId = typeof payload.ticketId === 'string' ? payload.ticketId : ticket?.id;
      const status = payload.status === 'refunded' ? 'refunded' : 'cancelled';
      if (!ticketId) return prev;
      return {
        ...prev,
        revision: nextRev,
        tickets: prev.tickets.map((t) =>
          t.id === ticketId ? ticket || { ...t, status } : t
        ),
      };
    }

    case 'template:upsert': {
      const template = payload.template as TicketTemplate | undefined;
      if (!template?.id) return prev;
      const list = [...prev.ticketTemplates];
      const idx = list.findIndex((t) => t.id === template.id);
      if (idx >= 0) list[idx] = template;
      else list.push(template);
      return { ...prev, revision: nextRev, ticketTemplates: list };
    }

    case 'template:delete': {
      const templateId = typeof payload.templateId === 'string' ? payload.templateId : '';
      return {
        ...prev,
        revision: nextRev,
        ticketTemplates: prev.ticketTemplates.filter((t) => t.id !== templateId),
      };
    }

    case 'printer:upsert': {
      const printer = payload.printer as PrinterProfile | undefined;
      if (!printer?.id) return prev;
      const list = [...prev.printers];
      const idx = list.findIndex((p) => p.id === printer.id);
      if (idx >= 0) list[idx] = printer;
      else list.push(printer);
      return { ...prev, revision: nextRev, printers: list };
    }

    case 'printer:delete': {
      const printerId = typeof payload.printerId === 'string' ? payload.printerId : '';
      return {
        ...prev,
        revision: nextRev,
        printers: prev.printers.filter((p) => p.id !== printerId),
      };
    }

    case 'log:append': {
      const log = payload.log as AuditLog | undefined;
      if (!log?.id) return prev;
      if (prev.auditLogs.some((l) => l.id === log.id)) return prev;
      return {
        ...prev,
        revision: nextRev,
        auditLogs: [log, ...prev.auditLogs].slice(0, 200),
      };
    }

    default:
      return prev;
  }
}

interface StationContextValue {
  // Always ready & unlocked (zero login)
  authReady: boolean;
  authUser: AuthUserInfo;
  currentUser: UserAccount;
  userRole: UserRole;
  isAdmin: boolean;
  isStaffOrAdmin: boolean;

  // Local network sync status
  connectionStatus: NetworkSyncStatus;
  connectedDevices: number;
  networkUrls: string[];
  deviceLabel: string;
  setDeviceLabel: (label: string) => void;

  stationConfig: StationConfig;
  trains: TrainService[];
  lines: RailwayLine[];
  announcements: AnnouncementEvent[];
  displays: DisplayBoard[];
  tickets: TicketSale[];
  ticketTemplates: TicketTemplate[];
  printers: PrinterProfile[];
  users: UserAccount[];
  roleGrants: RoleGrant[];
  auditLogs: AuditLog[];
  dataLoading: boolean;

  saveStationConfig: (cfg: StationConfig) => Promise<void>;
  saveTrain: (train: Omit<TrainService, 'updatedAt' | 'updatedBy'>) => Promise<void>;
  deleteTrain: (trainId: string) => Promise<void>;
  publishTrainDelayOrChange: (params: {
    train: TrainService;
    delayMinutes?: number;
    actualPlatform?: string;
    status?: TrainService['status'];
    infoText?: string;
    announcementType?: AnnouncementType;
    customAnnouncementText?: string;
    publishAnnouncementFlag?: boolean;
    playGong?: boolean;
    targetDisplayIds?: string[];
  }) => Promise<void>;
  saveLine: (line: Omit<RailwayLine, 'createdAt' | 'updatedAt'> & { createdAt?: unknown }) => Promise<void>;
  deleteLine: (lineId: string) => Promise<void>;
  publishAnnouncement: (params: {
    type: AnnouncementType;
    title: string;
    messageText: string;
    playGong: boolean;
    priority: 'normal' | 'high' | 'urgent';
    targetDisplayIds: string[];
    volumeOverride?: number;
    trainId?: string;
    trainNumber?: string;
  }) => Promise<AnnouncementEvent>;
  deleteAnnouncement: (id: string) => Promise<void>;
  saveDisplay: (display: Omit<DisplayBoard, 'updatedAt'>) => Promise<void>;
  deleteDisplay: (displayId: string) => Promise<void>;
  createTicket: (
    payload: Omit<
      TicketSale,
      | 'id'
      | 'ticketNumber'
      | 'status'
      | 'reprintCount'
      | 'soldByUid'
      | 'soldByName'
      | 'terminalName'
      | 'createdAt'
      | 'updatedAt'
    >
  ) => Promise<TicketSale>;
  reprintTicket: (ticket: TicketSale) => Promise<void>;
  cancelTicket: (ticket: TicketSale, nextStatus?: 'cancelled' | 'refunded') => Promise<void>;
  saveTicketTemplate: (
    tpl: Omit<TicketTemplate, 'createdBy' | 'updatedAt'> & { createdBy?: string }
  ) => Promise<void>;
  deleteTicketTemplate: (templateId: string) => Promise<void>;
  savePrinter: (printer: Omit<PrinterProfile, 'updatedBy' | 'updatedAt'>) => Promise<void>;
  deletePrinter: (printerId: string) => Promise<void>;
  upsertRoleGrant: (params: {
    email: string;
    role: UserRole;
    displayName?: string;
    terminalName?: string;
  }) => Promise<void>;
  deleteRoleGrant: (grantId: string) => Promise<void>;
  updateUserAccount: (
    uid: string,
    patch: { role: UserRole; active: boolean; displayName: string; terminalName?: string }
  ) => Promise<void>;
  loadSampleData: () => Promise<void>;
  exportBackupJson: () => string;
  importScheduleJson: (rawJson: string) => Promise<number>;
}

const StationContext = createContext<StationContextValue | null>(null);

export function useStation(): StationContextValue {
  const ctx = useContext(StationContext);
  if (!ctx) {
    throw new Error('useStation must be used within StationProvider');
  }
  return ctx;
}

export function StationProvider({ children }: { children: React.ReactNode }) {
  const clientIdRef = useRef<string>(makeLocalId('client'));
  const wsRef = useRef<WebSocket | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const pendingQueueRef = useRef<Array<{ type: string; payload: Record<string, unknown> }>>([]);

  const [snapshot, setSnapshot] = useState<LocalSnapshot>(() => loadCachedSnapshot());
  const [connectionStatus, setConnectionStatus] = useState<NetworkSyncStatus>('reconnecting');
  const [connectedDevices, setConnectedDevices] = useState<number>(1);
  const [networkUrls, setNetworkUrls] = useState<string[]>([]);
  const [dataLoading, setDataLoading] = useState<boolean>(true);
  const [deviceLabel, setDeviceLabelState] = useState<string>(() => {
    try {
      return localStorage.getItem(DEVICE_LABEL_KEY) || 'Lokales Gerät';
    } catch {
      return 'Lokales Gerät';
    }
  });

  const setDeviceLabel = useCallback((label: string) => {
    const clean = label.trim() || 'Lokales Gerät';
    setDeviceLabelState(clean);
    try {
      localStorage.setItem(DEVICE_LABEL_KEY, clean);
    } catch {
      // Ignore
    }
  }, []);

  const authUser = useMemo<AuthUserInfo>(
    () => ({
      uid: clientIdRef.current,
      email: 'lokal@netzwerk',
      displayName: deviceLabel,
    }),
    [deviceLabel]
  );

  const currentUser = useMemo<UserAccount>(
    () => ({
      uid: clientIdRef.current,
      email: 'lokal@netzwerk',
      displayName: deviceLabel,
      role: 'admin',
      active: true,
      terminalName: deviceLabel,
    }),
    [deviceLabel]
  );

  // Persist snapshot locally as mirror/cache
  useEffect(() => {
    persistCachedSnapshot(snapshot);
  }, [snapshot]);

  // Fetch LAN URLs from local host (optional, graceful fallback)
  useEffect(() => {
    let active = true;
    void fetch('/api/network-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { lanUrls?: string[] } | null) => {
        if (active && data?.lanUrls && Array.isArray(data.lanUrls)) {
          setNetworkUrls(data.lanUrls);
        }
      })
      .catch(() => {
        // Standalone / offline mode
      });
    return () => {
      active = false;
    };
  }, []);

  // Same-browser tab sync (works even without WebSocket)
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    bcRef.current = channel;
    channel.onmessage = (event) => {
      const msg = event.data as {
        type?: string;
        payload?: Record<string, unknown>;
        revision?: number;
        originClientId?: string;
      };
      if (!msg?.type || msg.originClientId === clientIdRef.current) return;
      setSnapshot((prev) => applyEventToSnapshot(prev, msg.type!, msg.payload || {}, msg.revision));
    };
    return () => {
      channel.close();
      bcRef.current = null;
    };
  }, []);

  // Local-network WebSocket sync with auto-reconnect
  useEffect(() => {
    let unmounted = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;

    const connect = () => {
      if (unmounted) return;
      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${proto}//${window.location.host}/ws`;
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (unmounted) return;
          attempts = 0;
          setConnectionStatus('connected');
          setDataLoading(false);

          // Flush any local mutations made while reconnecting
          const queued = pendingQueueRef.current.splice(0);
          for (const item of queued) {
            ws.send(
              JSON.stringify({
                ...item,
                clientId: clientIdRef.current,
              })
            );
          }
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(String(event.data)) as {
              type?: string;
              payload?: Record<string, unknown>;
              revision?: number;
              connectedClients?: number;
            };
            if (!msg?.type) return;

            if (msg.type === 'presence:update') {
              if (typeof msg.connectedClients === 'number') {
                setConnectedDevices(msg.connectedClients);
              }
              return;
            }

            setSnapshot((prev) =>
              applyEventToSnapshot(prev, msg.type!, msg.payload || {}, msg.revision)
            );
            setDataLoading(false);
          } catch {
            // Ignore malformed WS message
          }
        };

        ws.onclose = () => {
          wsRef.current = null;
          if (unmounted) return;
          attempts += 1;
          setConnectionStatus(attempts > 3 ? 'local-only' : 'reconnecting');
          setDataLoading(false);
          const delay = Math.min(10000, 1200 * Math.pow(1.4, Math.min(attempts, 6)));
          reconnectTimer = setTimeout(connect, delay);
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        setConnectionStatus('local-only');
        setDataLoading(false);
      }
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, []);

  const dispatchMutation = useCallback(
    (type: string, payload: Record<string, unknown>) => {
      // 1) Optimistic local update
      setSnapshot((prev) => applyEventToSnapshot(prev, type, payload));

      // 2) Broadcast to other tabs in the same browser immediately
      bcRef.current?.postMessage({
        type,
        payload,
        originClientId: clientIdRef.current,
      });

      // 3) Send over local network WebSocket so every device on WLAN/LAN updates in real time
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type,
            payload,
            clientId: clientIdRef.current,
          })
        );
      } else {
        pendingQueueRef.current.push({ type, payload });
        if (pendingQueueRef.current.length > 60) {
          pendingQueueRef.current.shift();
        }
      }
    },
    []
  );

  const appendAuditLog = useCallback(
    (category: AuditLog['category'], action: string, details: string) => {
      const log: AuditLog = {
        id: makeLocalId('log'),
        category,
        action,
        details,
        actorUid: clientIdRef.current,
        actorName: deviceLabel,
        createdAt: new Date().toISOString(),
      };
      dispatchMutation('log:append', { log });
    },
    [deviceLabel, dispatchMutation]
  );

  const saveStationConfig = useCallback(
    async (cfg: StationConfig) => {
      const next: StationConfig = {
        ...cfg,
        updatedAt: new Date().toISOString(),
        updatedBy: deviceLabel,
      };
      dispatchMutation('config:save', { config: next });
      appendAuditLog('system', 'Bahnhofseinstellungen gespeichert', `Bahnhof: ${cfg.stationName}`);
    },
    [deviceLabel, dispatchMutation, appendAuditLog]
  );

  const saveTrain = useCallback(
    async (train: Omit<TrainService, 'updatedAt' | 'updatedBy'>) => {
      const full: TrainService = {
        ...train,
        updatedAt: new Date().toISOString(),
        updatedBy: deviceLabel,
      };
      dispatchMutation('train:upsert', { train: full });
      appendAuditLog('train', 'Zug gespeichert', `${train.trainNumber} → ${train.destination} (Gleis ${train.actualPlatform})`);
    },
    [deviceLabel, dispatchMutation, appendAuditLog]
  );

  const deleteTrain = useCallback(
    async (trainId: string) => {
      dispatchMutation('train:delete', { trainId });
      appendAuditLog('train', 'Zug gelöscht', `ID: ${trainId}`);
    },
    [dispatchMutation, appendAuditLog]
  );

  const publishAnnouncement = useCallback(
    async (params: {
      type: AnnouncementType;
      title: string;
      messageText: string;
      playGong: boolean;
      priority: 'normal' | 'high' | 'urgent';
      targetDisplayIds: string[];
      volumeOverride?: number;
      trainId?: string;
      trainNumber?: string;
    }): Promise<AnnouncementEvent> => {
      const eventId = makeLocalId('ev');
      const ann: AnnouncementEvent = {
        id: eventId,
        eventId,
        trainId: params.trainId,
        trainNumber: params.trainNumber,
        type: params.type,
        title: params.title,
        messageText: params.messageText,
        playGong: params.playGong,
        priority: params.priority,
        targetDisplayIds: params.targetDisplayIds.length > 0 ? params.targetDisplayIds : ['ALL'],
        volumeOverride: params.volumeOverride,
        createdBy: clientIdRef.current,
        createdByName: deviceLabel,
        publishedAt: new Date().toISOString(),
      };
      dispatchMutation('announcement:create', { announcement: ann });
      appendAuditLog('announcement', 'Durchsage veröffentlicht', params.title);
      return ann;
    },
    [deviceLabel, dispatchMutation, appendAuditLog]
  );

  const publishTrainDelayOrChange = useCallback(
    async (params: {
      train: TrainService;
      delayMinutes?: number;
      actualPlatform?: string;
      status?: TrainService['status'];
      infoText?: string;
      announcementType?: AnnouncementType;
      customAnnouncementText?: string;
      publishAnnouncementFlag?: boolean;
      playGong?: boolean;
      targetDisplayIds?: string[];
    }) => {
      const { train } = params;
      const delay = params.delayMinutes ?? train.delayMinutes;
      const actualPlatform = params.actualPlatform ?? train.actualPlatform;
      const status = params.status ?? train.status;
      const actualDeparture = addMinutesToTime(train.scheduledDeparture, delay);
      const actualArrival = addMinutesToTime(train.scheduledArrival, delay);
      const eventId = makeLocalId('evt');

      const updatedTrain: TrainService = {
        ...train,
        delayMinutes: delay,
        actualPlatform,
        status,
        actualDeparture,
        actualArrival,
        infoText: params.infoText ?? train.infoText,
        lastPublishedEventId: eventId,
        published: true,
        publishedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        updatedBy: deviceLabel,
      };

      dispatchMutation('train:upsert', { train: updatedTrain });
      appendAuditLog(
        'delay',
        `Disposition ${train.trainNumber}`,
        `Status: ${status}, Verspätung: +${delay} Min., Gleis ${actualPlatform}`
      );

      if (params.publishAnnouncementFlag) {
        const annType: AnnouncementType =
          params.announcementType ||
          (status === 'Entfällt'
            ? 'cancellation'
            : status === 'Ersatzverkehr'
              ? 'replacement'
              : actualPlatform !== train.scheduledPlatform
                ? 'platform_change'
                : delay > 0
                  ? 'delay'
                  : 'boarding');

        const generated = generateAnnouncementText({
          type: annType,
          train: updatedTrain,
        });

        await publishAnnouncement({
          type: annType,
          title: generated.title,
          messageText: params.customAnnouncementText?.trim() || generated.messageText,
          playGong: params.playGong ?? true,
          priority: status === 'Entfällt' ? 'urgent' : 'high',
          targetDisplayIds: params.targetDisplayIds || ['ALL'],
          trainId: train.id,
          trainNumber: train.trainNumber,
        });
      }
    },
    [deviceLabel, dispatchMutation, appendAuditLog, publishAnnouncement]
  );

  const deleteAnnouncement = useCallback(
    async (id: string) => {
      dispatchMutation('announcement:delete', { id });
    },
    [dispatchMutation]
  );

  const saveLine = useCallback(
    async (line: Omit<RailwayLine, 'createdAt' | 'updatedAt'> & { createdAt?: unknown }) => {
      const now = new Date().toISOString();
      const full: RailwayLine = {
        ...line,
        createdAt: line.createdAt || now,
        updatedAt: now,
      };
      dispatchMutation('line:upsert', { line: full });
      appendAuditLog('line', 'Linie gespeichert', `${line.code} · ${line.name}`);
    },
    [dispatchMutation, appendAuditLog]
  );

  const deleteLine = useCallback(
    async (lineId: string) => {
      dispatchMutation('line:delete', { lineId });
      appendAuditLog('line', 'Linie gelöscht', `ID: ${lineId}`);
    },
    [dispatchMutation, appendAuditLog]
  );

  const saveDisplay = useCallback(
    async (display: Omit<DisplayBoard, 'updatedAt'>) => {
      const full: DisplayBoard = { ...display, updatedAt: new Date().toISOString() };
      dispatchMutation('display:upsert', { display: full });
      appendAuditLog('display', 'Anzeigetafel gespeichert', display.name);
    },
    [dispatchMutation, appendAuditLog]
  );

  const deleteDisplay = useCallback(
    async (displayId: string) => {
      dispatchMutation('display:delete', { displayId });
    },
    [dispatchMutation]
  );

  const createTicket = useCallback(
    async (
      payload: Omit<
        TicketSale,
        | 'id'
        | 'ticketNumber'
        | 'status'
        | 'reprintCount'
        | 'soldByUid'
        | 'soldByName'
        | 'terminalName'
        | 'createdAt'
        | 'updatedAt'
      >
    ): Promise<TicketSale> => {
      const now = new Date().toISOString();
      const code = snapshot.stationConfig.stationCode || 'ST';
      const ticketNumber = `${code}-${new Date().getFullYear()}-${String(
        Math.floor(100000 + Math.random() * 899999)
      )}`;
      const ticket: TicketSale = {
        ...payload,
        id: makeLocalId('tkt'),
        ticketNumber,
        status: 'active',
        reprintCount: 0,
        soldByUid: clientIdRef.current,
        soldByName: deviceLabel,
        terminalName: deviceLabel,
        createdAt: now,
        updatedAt: now,
      };
      dispatchMutation('ticket:create', { ticket });
      appendAuditLog(
        'ticket',
        `Fahrkarte verkauft: ${ticketNumber}`,
        `${ticket.origin} → ${ticket.destination} (${(ticket.priceCents / 100).toFixed(2).replace('.', ',')} EUR)`
      );
      return ticket;
    },
    [snapshot.stationConfig.stationCode, deviceLabel, dispatchMutation, appendAuditLog]
  );

  const reprintTicket = useCallback(
    async (ticket: TicketSale) => {
      dispatchMutation('ticket:reprint', { ticketId: ticket.id });
    },
    [dispatchMutation]
  );

  const cancelTicket = useCallback(
    async (ticket: TicketSale, nextStatus: 'cancelled' | 'refunded' = 'cancelled') => {
      dispatchMutation('ticket:cancel', { ticketId: ticket.id, status: nextStatus });
      appendAuditLog('ticket', `Fahrkarte storniert: ${ticket.ticketNumber}`, `Status: ${nextStatus}`);
    },
    [dispatchMutation, appendAuditLog]
  );

  const saveTicketTemplate = useCallback(
    async (tpl: Omit<TicketTemplate, 'createdBy' | 'updatedAt'> & { createdBy?: string }) => {
      const full: TicketTemplate = {
        ...tpl,
        createdBy: tpl.createdBy || deviceLabel,
        updatedAt: new Date().toISOString(),
      };
      dispatchMutation('template:upsert', { template: full });
      appendAuditLog('ticket', 'Ticketvorlage gespeichert', tpl.name);
    },
    [deviceLabel, dispatchMutation, appendAuditLog]
  );

  const deleteTicketTemplate = useCallback(
    async (templateId: string) => {
      dispatchMutation('template:delete', { templateId });
    },
    [dispatchMutation]
  );

  const savePrinter = useCallback(
    async (printer: Omit<PrinterProfile, 'updatedBy' | 'updatedAt'>) => {
      const full: PrinterProfile = {
        ...printer,
        connectionType: printer.connectionType === 'a4-printer' ? 'a4-printer' : 'bluetooth',
        updatedBy: deviceLabel,
        updatedAt: new Date().toISOString(),
      };
      dispatchMutation('printer:upsert', { printer: full });
    },
    [deviceLabel, dispatchMutation]
  );

  const deletePrinter = useCallback(
    async (printerId: string) => {
      dispatchMutation('printer:delete', { printerId });
    },
    [dispatchMutation]
  );

  // Kept as no-op compatibility hooks since accounts/login are removed
  const upsertRoleGrant = useCallback(async () => {}, []);
  const deleteRoleGrant = useCallback(async () => {}, []);
  const updateUserAccount = useCallback(async () => {}, []);

  const loadSampleData = useCallback(async () => {
    const fresh = createDefaultSnapshot();
    fresh.revision = snapshot.revision + 1;
    setSnapshot(fresh);
    persistCachedSnapshot(fresh);
    bcRef.current?.postMessage({
      type: 'sync:init',
      payload: { state: fresh },
      revision: fresh.revision,
      originClientId: clientIdRef.current,
    });
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'state:seed',
          payload: {},
          clientId: clientIdRef.current,
        })
      );
    }
  }, [snapshot.revision]);

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        mode: 'local-network',
        stationConfig: snapshot.stationConfig,
        trains: snapshot.trains,
        lines: snapshot.lines,
        displays: snapshot.displays,
        ticketTemplates: snapshot.ticketTemplates,
        tickets: snapshot.tickets,
        announcements: snapshot.announcements,
      },
      null,
      2
    );
  }, [snapshot]);

  const importScheduleJson = useCallback(
    async (rawJson: string): Promise<number> => {
      const parsed = JSON.parse(rawJson) as { trains?: TrainService[] } | TrainService[];
      const incoming = Array.isArray(parsed) ? parsed : parsed?.trains;
      if (!Array.isArray(incoming)) {
        throw new Error('JSON muss ein Array oder ein Objekt mit dem Feld "trains" enthalten.');
      }
      const valid = incoming.filter((t) => t && t.id && t.trainNumber);
      dispatchMutation('state:import-schedule', { trains: valid });
      appendAuditLog('system', 'Fahrplan importiert', `${valid.length} Züge geladen`);
      return valid.length;
    },
    [dispatchMutation, appendAuditLog]
  );

  const value: StationContextValue = {
    authReady: true,
    authUser,
    currentUser,
    userRole: 'admin',
    isAdmin: true,
    isStaffOrAdmin: true,

    connectionStatus,
    connectedDevices,
    networkUrls,
    deviceLabel,
    setDeviceLabel,

    stationConfig: snapshot.stationConfig,
    trains: snapshot.trains,
    lines: snapshot.lines,
    announcements: snapshot.announcements,
    displays: snapshot.displays,
    tickets: snapshot.tickets,
    ticketTemplates: snapshot.ticketTemplates,
    printers: snapshot.printers,
    users: [],
    roleGrants: [],
    auditLogs: snapshot.auditLogs,
    dataLoading,

    saveStationConfig,
    saveTrain,
    deleteTrain,
    publishTrainDelayOrChange,
    saveLine,
    deleteLine,
    publishAnnouncement,
    deleteAnnouncement,
    saveDisplay,
    deleteDisplay,
    createTicket,
    reprintTicket,
    cancelTicket,
    saveTicketTemplate,
    deleteTicketTemplate,
    savePrinter,
    deletePrinter,
    upsertRoleGrant,
    deleteRoleGrant,
    updateUserAccount,
    loadSampleData,
    exportBackupJson,
    importScheduleJson,
  };

  return <StationContext.Provider value={value}>{children}</StationContext.Provider>;
}
