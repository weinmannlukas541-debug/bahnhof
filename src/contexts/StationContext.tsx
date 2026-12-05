import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { isSchemaMissingError, supabase } from '../lib/supabase';
import {
  addMinutesToTime,
  buildDefaultPrinters,
  buildDefaultTicketTemplates,
  buildSampleDisplays,
  buildSampleLines,
  buildSampleTrains,
  DEFAULT_STATION_CONFIG,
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

const BOOTSTRAP_ADMIN_EMAIL = 'weinmannlukas541@gmail.com';

export interface AuthUserInfo {
  uid: string;
  email: string;
  displayName: string;
}

function sanitizeEmailKey(email: string): string {
  return email.toLowerCase().replace(/[^a-z0-9]/g, '_');
}

function makeId(prefix: string): string {
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rnd}`;
}

// ---------------- Row Mappers (PostgreSQL snake_case <-> TypeScript camelCase) ----------------
function mapStationConfig(row: Record<string, unknown>): StationConfig {
  const annDef = (row.announcement_defaults as StationConfig['announcementDefaults']) || {};
  return {
    stationName: String(row.station_name || DEFAULT_STATION_CONFIG.stationName),
    stationCode: String(row.station_code || DEFAULT_STATION_CONFIG.stationCode),
    platformCount: Number(row.platform_count || DEFAULT_STATION_CONFIG.platformCount),
    defaultLanguage: (row.default_language === 'en' ? 'en' : 'de'),
    operators: Array.isArray(row.operators) ? (row.operators as StationConfig['operators']) : DEFAULT_STATION_CONFIG.operators,
    trainTypes: Array.isArray(row.train_types) ? (row.train_types as StationConfig['trainTypes']) : DEFAULT_STATION_CONFIG.trainTypes,
    announcementDefaults: {
      ...DEFAULT_STATION_CONFIG.announcementDefaults,
      ...annDef,
    },
    updatedAt: row.updated_at,
    updatedBy: row.updated_by ? String(row.updated_by) : undefined,
  };
}

function mapUserAccount(row: Record<string, unknown>): UserAccount {
  return {
    uid: String(row.uid),
    email: String(row.email || ''),
    displayName: String(row.display_name || ''),
    role: (row.role as UserRole) || 'display',
    active: row.active !== false,
    terminalName: row.terminal_name ? String(row.terminal_name) : '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRoleGrant(row: Record<string, unknown>): RoleGrant {
  return {
    id: String(row.id),
    email: String(row.email || ''),
    role: (row.role as UserRole) || 'staff',
    displayName: row.display_name ? String(row.display_name) : undefined,
    terminalName: row.terminal_name ? String(row.terminal_name) : undefined,
    grantedBy: String(row.granted_by || ''),
    createdAt: row.created_at,
  };
}

function mapRailwayLine(row: Record<string, unknown>): RailwayLine {
  return {
    id: String(row.id),
    code: String(row.code || ''),
    name: String(row.name || ''),
    trainType: String(row.train_type || 'RE'),
    operator: String(row.operator || 'DB Regio'),
    color: String(row.color || '#0284C7'),
    textColor: String(row.text_color || '#FFFFFF'),
    stops: Array.isArray(row.stops) ? (row.stops as RailwayLine['stops']) : [],
    active: row.active !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTrain(row: Record<string, unknown>): TrainService {
  return {
    id: String(row.id),
    trainNumber: String(row.train_number || ''),
    lineId: row.line_id ? String(row.line_id) : undefined,
    lineCode: row.line_code ? String(row.line_code) : undefined,
    lineColor: row.line_color ? String(row.line_color) : undefined,
    trainType: String(row.train_type || 'RE'),
    operator: String(row.operator || ''),
    origin: String(row.origin || ''),
    destination: String(row.destination || ''),
    viaStops: Array.isArray(row.via_stops) ? (row.via_stops as string[]) : [],
    direction: (row.direction as TrainService['direction']) || 'departure',
    scheduledPlatform: String(row.scheduled_platform || '1'),
    actualPlatform: String(row.actual_platform || '1'),
    scheduledDeparture: String(row.scheduled_departure || ''),
    scheduledArrival: String(row.scheduled_arrival || ''),
    actualDeparture: String(row.actual_departure || ''),
    actualArrival: String(row.actual_arrival || ''),
    delayMinutes: Number(row.delay_minutes || 0),
    status: (row.status as TrainService['status']) || 'Pünktlich',
    infoText: row.info_text ? String(row.info_text) : undefined,
    coachSequence: row.coach_sequence ? String(row.coach_sequence) : undefined,
    published: row.published !== false,
    lastPublishedEventId: row.last_published_event_id ? String(row.last_published_event_id) : undefined,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by ? String(row.updated_by) : undefined,
  };
}

function mapAnnouncement(row: Record<string, unknown>): AnnouncementEvent {
  return {
    id: String(row.id),
    eventId: String(row.event_id),
    trainId: row.train_id ? String(row.train_id) : undefined,
    trainNumber: row.train_number ? String(row.train_number) : undefined,
    type: (row.type as AnnouncementType) || 'manual',
    title: String(row.title || ''),
    messageText: String(row.message_text || ''),
    playGong: row.play_gong !== false,
    priority: (row.priority as AnnouncementEvent['priority']) || 'normal',
    targetDisplayIds: Array.isArray(row.target_display_ids)
      ? (row.target_display_ids as string[])
      : ['ALL'],
    volumeOverride: typeof row.volume_override === 'number' ? row.volume_override : undefined,
    createdBy: String(row.created_by || ''),
    createdByName: row.created_by_name ? String(row.created_by_name) : undefined,
    publishedAt: row.published_at,
  };
}

function mapDisplayBoard(row: Record<string, unknown>): DisplayBoard {
  return {
    id: String(row.id),
    name: String(row.name || ''),
    mode: (row.mode as DisplayBoard['mode']) || 'both',
    autoSwitchSeconds: Number(row.auto_switch_seconds || 18),
    theme: (row.theme as DisplayBoard['theme']) || 'db-classic',
    fontSize: (row.font_size as DisplayBoard['fontSize']) || 'md',
    platformFilter: row.platform_filter ? String(row.platform_filter) : '',
    maxRows: Number(row.max_rows || 10),
    audioEnabled: row.audio_enabled !== false,
    volume: Number(row.volume ?? 88),
    showClock: row.show_clock !== false,
    tickerText: row.ticker_text ? String(row.ticker_text) : '',
    active: row.active !== false,
    updatedAt: row.updated_at,
  };
}

function mapTicketTemplate(row: Record<string, unknown>): TicketTemplate {
  return {
    id: String(row.id),
    name: String(row.name || ''),
    paperFormat: (row.paper_format as TicketTemplate['paperFormat']) || 'a4',
    widthMm: Number(row.width_mm || 210),
    heightMm: Number(row.height_mm || 148),
    backgroundColor: String(row.background_color || '#FFFFFF'),
    accentColor: String(row.accent_color || '#EC0016'),
    elements: Array.isArray(row.elements) ? (row.elements as TicketTemplate['elements']) : [],
    isDefault: Boolean(row.is_default),
    createdBy: String(row.created_by || ''),
    updatedAt: row.updated_at,
  };
}

function mapTicketSale(row: Record<string, unknown>): TicketSale {
  return {
    id: String(row.id),
    ticketNumber: String(row.ticket_number || ''),
    origin: String(row.origin || ''),
    destination: String(row.destination || ''),
    travelDate: String(row.travel_date || ''),
    departureTime: String(row.departure_time || ''),
    arrivalTime: row.arrival_time ? String(row.arrival_time) : undefined,
    trainNumber: row.train_number ? String(row.train_number) : undefined,
    travelClass: (row.travel_class as TicketSale['travelClass']) || '2. Klasse',
    adults: Number(row.adults ?? 1),
    children: Number(row.children ?? 0),
    tripType: (row.trip_type as TicketSale['tripType']) || 'Einfache Fahrt',
    priceCents: Number(row.price_cents ?? 0),
    currency: 'EUR',
    trainBinding: Boolean(row.train_binding),
    coach: row.coach ? String(row.coach) : undefined,
    seat: row.seat ? String(row.seat) : undefined,
    ticketType: String(row.ticket_type || 'Sparpreis'),
    notes: row.notes ? String(row.notes) : undefined,
    operatorName: row.operator_name ? String(row.operator_name) : undefined,
    templateId: row.template_id ? String(row.template_id) : undefined,
    status: (row.status as TicketSale['status']) || 'active',
    reprintCount: Number(row.reprint_count ?? 0),
    soldByUid: String(row.sold_by_uid || ''),
    soldByName: row.sold_by_name ? String(row.sold_by_name) : undefined,
    terminalName: row.terminal_name ? String(row.terminal_name) : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPrinterProfile(row: Record<string, unknown>): PrinterProfile {
  return {
    id: String(row.id),
    name: String(row.name || ''),
    connectionType: 'bluetooth',
    paperFormat: (row.paper_format as PrinterProfile['paperFormat']) || 'thermal-80mm',
    dpi: Number(row.dpi || 203),
    quality: (row.quality as PrinterProfile['quality']) || 'standard',
    isDefault: Boolean(row.is_default),
    bluetoothDeviceName: row.bluetooth_device_name ? String(row.bluetooth_device_name) : undefined,
    lastTestedAt: row.last_tested_at ? String(row.last_tested_at) : undefined,
    updatedBy: String(row.updated_by || ''),
    updatedAt: row.updated_at,
  };
}

function mapAuditLog(row: Record<string, unknown>): AuditLog {
  return {
    id: String(row.id),
    category: (row.category as AuditLog['category']) || 'system',
    action: String(row.action || ''),
    details: String(row.details || ''),
    actorUid: String(row.actor_uid || ''),
    actorName: row.actor_name ? String(row.actor_name) : undefined,
    createdAt: row.created_at,
  };
}

interface StationContextValue {
  authReady: boolean;
  authUser: AuthUserInfo | null;
  currentUser: UserAccount | null;
  userRole: UserRole;
  isAdmin: boolean;
  isStaffOrAdmin: boolean;
  authError: string | null;
  supabaseSchemaMissing: boolean;
  supabaseError: string | null;
  retrySupabaseConnection: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    email: string,
    password: string,
    displayName: string
  ) => Promise<{ needsConfirmation: boolean }>;
  logout: () => Promise<void>;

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
    throw new Error('useStation muss innerhalb von StationProvider verwendet werden.');
  }
  return ctx;
}

export function StationProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [sbUser, setSbUser] = useState<SupabaseUser | null>(null);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [supabaseSchemaMissing, setSupabaseSchemaMissing] = useState(false);
  const [supabaseError, setSupabaseError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [stationConfig, setStationConfig] = useState<StationConfig>(DEFAULT_STATION_CONFIG);
  const [trains, setTrains] = useState<TrainService[]>([]);
  const [lines, setLines] = useState<RailwayLine[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementEvent[]>([]);
  const [displays, setDisplays] = useState<DisplayBoard[]>([]);
  const [tickets, setTickets] = useState<TicketSale[]>([]);
  const [ticketTemplates, setTicketTemplates] = useState<TicketTemplate[]>([]);
  const [printers, setPrinters] = useState<PrinterProfile[]>([]);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [roleGrants, setRoleGrants] = useState<RoleGrant[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  const authUser: AuthUserInfo | null = useMemo(() => {
    if (!sbUser) return null;
    const metaName =
      typeof sbUser.user_metadata?.display_name === 'string'
        ? sbUser.user_metadata.display_name
        : '';
    return {
      uid: sbUser.id,
      email: sbUser.email || '',
      displayName: currentUser?.displayName || metaName || sbUser.email?.split('@')[0] || 'Benutzer',
    };
  }, [sbUser, currentUser]);

  const userRole: UserRole = useMemo(() => {
    if (!sbUser) return 'display';
    if (sbUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) {
      return 'admin';
    }
    if (currentUser && currentUser.active) {
      return currentUser.role;
    }
    return 'display';
  }, [sbUser, currentUser]);

  const isAdmin = userRole === 'admin' && Boolean(sbUser);
  const isStaffOrAdmin = (userRole === 'admin' || userRole === 'staff') && Boolean(sbUser);

  const syncUserProfile = useCallback(async (user: SupabaseUser | null) => {
    if (!user) {
      setCurrentUser(null);
      setAuthReady(true);
      return;
    }

    try {
      const { data: existing, error: fetchErr } = await supabase
        .from('station_users')
        .select('*')
        .eq('uid', user.id)
        .maybeSingle();

      if (fetchErr) {
        if (isSchemaMissingError(fetchErr)) {
          setSupabaseSchemaMissing(true);
          setSupabaseError(null);
          setCurrentUser(null);
          return;
        }
        throw fetchErr;
      }

      if (existing) {
        setCurrentUser(mapUserAccount(existing as Record<string, unknown>));
        return;
      }

      // Falls Profil nach Schema-Erstellung noch fehlt, RPC aufrufen
      const { data: rpcUser, error: rpcErr } = await supabase.rpc('sync_my_station_profile');
      if (!rpcErr && rpcUser) {
        setCurrentUser(mapUserAccount(rpcUser as Record<string, unknown>));
        return;
      }

      const fallbackRole: UserRole =
        user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL ? 'admin' : 'display';
      const fallbackProfile: UserAccount = {
        uid: user.id,
        email: user.email || '',
        displayName:
          (typeof user.user_metadata?.display_name === 'string' &&
            user.user_metadata.display_name) ||
          user.email?.split('@')[0] ||
          'Mitarbeiter',
        role: fallbackRole,
        active: true,
        terminalName: fallbackRole === 'admin' ? 'Leitstelle Hauptbahnhof' : 'Anzeigeterminal',
      };
      setCurrentUser(fallbackProfile);
    } catch (err) {
      console.warn('Profil-Synchronisierung:', err);
      setAuthError(err instanceof Error ? err.message : 'Fehler beim Laden des Benutzerprofils.');
    } finally {
      setAuthReady(true);
    }
  }, []);

  // 1. Supabase Auth State
  useEffect(() => {
    let active = true;

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setAuthError(error.message);
      }
      const user = data.session?.user ?? null;
      setSbUser(user);
      void syncUserProfile(user);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const user = session?.user ?? null;
      setSbUser(user);
      setAuthError(null);
      void syncUserProfile(user);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [syncUserProfile, reloadTick]);

  // 2. Öffentliche Daten laden + Realtime abonnieren
  const fetchPublicData = useCallback(async () => {
    try {
      const [cfgRes, trainsRes, linesRes, annRes, dispRes] = await Promise.all([
        supabase.from('station_config').select('*').eq('id', 'main').maybeSingle(),
        supabase.from('trains').select('*').order('scheduled_departure', { ascending: true }).limit(150),
        supabase.from('railway_lines').select('*').order('code', { ascending: true }).limit(100),
        supabase.from('announcements').select('*').order('published_at', { ascending: false }).limit(50),
        supabase.from('display_boards').select('*').limit(30),
      ]);

      const firstError =
        cfgRes.error || trainsRes.error || linesRes.error || annRes.error || dispRes.error;

      if (firstError) {
        if (isSchemaMissingError(firstError)) {
          setSupabaseSchemaMissing(true);
          setSupabaseError(null);
          setDataLoading(false);
          return;
        }
        setSupabaseError(firstError.message);
      } else {
        setSupabaseSchemaMissing(false);
        setSupabaseError(null);
      }

      if (cfgRes.data) {
        setStationConfig(mapStationConfig(cfgRes.data as Record<string, unknown>));
      }
      if (trainsRes.data) {
        setTrains((trainsRes.data as Record<string, unknown>[]).map(mapTrain));
      }
      if (linesRes.data) {
        setLines((linesRes.data as Record<string, unknown>[]).map(mapRailwayLine));
      }
      if (annRes.data) {
        setAnnouncements((annRes.data as Record<string, unknown>[]).map(mapAnnouncement));
      }
      if (dispRes.data) {
        setDisplays((dispRes.data as Record<string, unknown>[]).map(mapDisplayBoard));
      }
    } catch (err) {
      setSupabaseError(err instanceof Error ? err.message : 'Verbindung zu Supabase fehlgeschlagen.');
    } finally {
      setDataLoading(false);
    }
  }, []);

  const fetchStaffData = useCallback(async () => {
    if (!sbUser || !isStaffOrAdmin || supabaseSchemaMissing) {
      setTickets([]);
      setTicketTemplates([]);
      setPrinters([]);
      return;
    }

    const [tktRes, tplRes, prnRes] = await Promise.all([
      supabase.from('tickets').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('ticket_templates').select('*').limit(40),
      supabase.from('printers').select('*').limit(30),
    ]);

    if (tktRes.data) setTickets((tktRes.data as Record<string, unknown>[]).map(mapTicketSale));
    if (tplRes.data) setTicketTemplates((tplRes.data as Record<string, unknown>[]).map(mapTicketTemplate));
    if (prnRes.data) setPrinters((prnRes.data as Record<string, unknown>[]).map(mapPrinterProfile));
  }, [sbUser, isStaffOrAdmin, supabaseSchemaMissing]);

  const fetchAdminData = useCallback(async () => {
    if (!sbUser || !isAdmin || supabaseSchemaMissing) {
      setUsers([]);
      setRoleGrants([]);
      setAuditLogs([]);
      return;
    }

    const [usrRes, grantRes, logRes] = await Promise.all([
      supabase.from('station_users').select('*').limit(100),
      supabase.from('role_grants').select('*').limit(100),
      supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(150),
    ]);

    if (usrRes.data) setUsers((usrRes.data as Record<string, unknown>[]).map(mapUserAccount));
    if (grantRes.data) setRoleGrants((grantRes.data as Record<string, unknown>[]).map(mapRoleGrant));
    if (logRes.data) setAuditLogs((logRes.data as Record<string, unknown>[]).map(mapAuditLog));
  }, [sbUser, isAdmin, supabaseSchemaMissing]);

  useEffect(() => {
    void fetchPublicData();
  }, [fetchPublicData, isStaffOrAdmin, reloadTick]);

  useEffect(() => {
    if (!authReady) return;
    void fetchStaffData();
  }, [authReady, fetchStaffData, reloadTick]);

  useEffect(() => {
    if (!authReady) return;
    void fetchAdminData();
  }, [authReady, fetchAdminData, reloadTick]);

  // 3. Supabase Realtime Subscriptions + Local BroadcastChannel
  useEffect(() => {
    if (supabaseSchemaMissing) return;

    const channel = supabase
      .channel('station-os-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'station_config' }, () => {
        void fetchPublicData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trains' }, () => {
        void fetchPublicData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'railway_lines' }, () => {
        void fetchPublicData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'announcements' }, () => {
        void fetchPublicData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'display_boards' }, () => {
        void fetchPublicData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, () => {
        void fetchStaffData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ticket_templates' }, () => {
        void fetchStaffData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'printers' }, () => {
        void fetchStaffData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'station_users' }, () => {
        void fetchAdminData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'role_grants' }, () => {
        void fetchAdminData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'audit_logs' }, () => {
        void fetchAdminData();
      })
      .subscribe();

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('station_os_sync_v1');
      bc.onmessage = () => {
        void fetchPublicData();
        void fetchStaffData();
        void fetchAdminData();
      };
    }

    return () => {
      void supabase.removeChannel(channel);
      bc?.close();
    };
  }, [supabaseSchemaMissing, fetchPublicData, fetchStaffData, fetchAdminData]);

  const notifyLocalTabs = useCallback(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel('station_os_sync_v1');
        bc.postMessage({ ts: Date.now() });
        bc.close();
      } catch {
        // Ignore broadcast errors
      }
    }
  }, []);

  const retrySupabaseConnection = useCallback(async () => {
    setSupabaseSchemaMissing(false);
    setSupabaseError(null);
    setReloadTick((x) => x + 1);
    await fetchPublicData();
  }, [fetchPublicData]);

  const appendAuditLog = useCallback(
    async (category: AuditLog['category'], action: string, details: string) => {
      if (!sbUser || supabaseSchemaMissing) return;
      try {
        await supabase.from('audit_logs').insert({
          id: makeId('log'),
          category,
          action: action.slice(0, 120),
          details: details.slice(0, 500),
          actor_uid: sbUser.id,
          actor_name: authUser?.displayName || sbUser.email || 'System',
        });
      } catch {
        // Non-blocking audit log failure
      }
    },
    [sbUser, authUser?.displayName, supabaseSchemaMissing]
  );

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      const msg =
        error.message.includes('Invalid login credentials')
          ? 'E-Mail oder Passwort ungültig.'
          : error.message.includes('Email not confirmed')
            ? 'E-Mail-Adresse wurde noch nicht bestätigt. Bitte prüfen Sie Ihr Postfach oder deaktivieren Sie "Confirm email" im Supabase-Dashboard.'
            : error.message;
      setAuthError(msg);
      throw new Error(msg);
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (
      email: string,
      password: string,
      displayName: string
    ): Promise<{ needsConfirmation: boolean }> => {
      setAuthError(null);
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            display_name: displayName.trim() || email.split('@')[0],
          },
        },
      });
      if (error) {
        setAuthError(error.message);
        throw new Error(error.message);
      }
      return { needsConfirmation: !data.session };
    },
    []
  );

  const logout = useCallback(async () => {
    await supabase.auth.signOut();
    setCurrentUser(null);
  }, []);

  const saveStationConfig = useCallback(
    async (cfg: StationConfig) => {
      if (!sbUser) throw new Error('Nicht angemeldet.');
      const { error } = await supabase.from('station_config').upsert({
        id: 'main',
        station_name: cfg.stationName.trim(),
        station_code: cfg.stationCode.trim(),
        platform_count: Math.max(1, Math.min(60, Math.round(cfg.platformCount))),
        default_language: cfg.defaultLanguage,
        operators: cfg.operators.slice(0, 25),
        train_types: cfg.trainTypes.slice(0, 20),
        announcement_defaults: cfg.announcementDefaults,
        updated_at: new Date().toISOString(),
        updated_by: sbUser.id,
      });
      if (error) throw new Error(error.message);
      setStationConfig(cfg);
      await appendAuditLog('system', 'Bahnhofseinstellungen gespeichert', cfg.stationName);
      notifyLocalTabs();
    },
    [sbUser, appendAuditLog, notifyLocalTabs]
  );

  const saveTrain = useCallback(
    async (train: Omit<TrainService, 'updatedAt' | 'updatedBy'>) => {
      if (!sbUser) throw new Error('Nicht angemeldet.');
      const row = {
        id: train.id,
        train_number: train.trainNumber.trim(),
        line_id: train.lineId || null,
        line_code: train.lineCode || null,
        line_color: train.lineColor || null,
        train_type: train.trainType.trim(),
        operator: train.operator.trim(),
        origin: train.origin.trim(),
        destination: train.destination.trim(),
        via_stops: train.viaStops.slice(0, 30),
        direction: train.direction,
        scheduled_platform: train.scheduledPlatform.trim(),
        actual_platform: train.actualPlatform.trim(),
        scheduled_departure: train.scheduledDeparture,
        scheduled_arrival: train.scheduledArrival,
        actual_departure: train.actualDeparture,
        actual_arrival: train.actualArrival,
        delay_minutes: Math.max(0, Math.min(600, Math.round(train.delayMinutes))),
        status: train.status,
        info_text: train.infoText ? train.infoText.slice(0, 240) : null,
        coach_sequence: train.coachSequence ? train.coachSequence.slice(0, 200) : null,
        published: train.published,
        last_published_event_id: train.lastPublishedEventId || null,
        published_at: train.published ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
        updated_by: sbUser.id,
      };
      const { error } = await supabase.from('trains').upsert(row);
      if (error) throw new Error(error.message);
      await fetchPublicData();
      await appendAuditLog(
        'train',
        `Zug ${train.trainNumber} gespeichert`,
        `${train.origin} -> ${train.destination} · Gleis ${train.actualPlatform} · Status: ${train.status}`
      );
      notifyLocalTabs();
    },
    [sbUser, fetchPublicData, appendAuditLog, notifyLocalTabs]
  );

  const deleteTrain = useCallback(
    async (trainId: string) => {
      const { error } = await supabase.from('trains').delete().eq('id', trainId);
      if (error) throw new Error(error.message);
      await fetchPublicData();
      await appendAuditLog('train', 'Zug gelöscht', `ID: ${trainId}`);
      notifyLocalTabs();
    },
    [fetchPublicData, appendAuditLog, notifyLocalTabs]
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
      if (!sbUser) throw new Error('Nicht angemeldet.');
      const id = makeId('ann');
      const eventId = makeId('evt');
      const nowIso = new Date().toISOString();

      const row = {
        id,
        event_id: eventId,
        train_id: params.trainId || null,
        train_number: params.trainNumber || null,
        type: params.type,
        title: params.title.trim().slice(0, 140),
        message_text: params.messageText.trim().slice(0, 1000),
        play_gong: params.playGong,
        priority: params.priority,
        target_display_ids: params.targetDisplayIds.length > 0 ? params.targetDisplayIds : ['ALL'],
        volume_override:
          typeof params.volumeOverride === 'number'
            ? Math.max(0, Math.min(100, Math.round(params.volumeOverride)))
            : null,
        created_by: sbUser.id,
        created_by_name: authUser?.displayName || sbUser.email || 'Leitstelle',
        published_at: nowIso,
      };

      const { error } = await supabase.from('announcements').insert(row);
      if (error) throw new Error(error.message);

      await fetchPublicData();
      await appendAuditLog('announcement', `Durchsage veröffentlicht: ${params.title}`, params.messageText);
      notifyLocalTabs();

      return mapAnnouncement(row as unknown as Record<string, unknown>);
    },
    [sbUser, authUser?.displayName, fetchPublicData, appendAuditLog, notifyLocalTabs]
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
      if (!sbUser) throw new Error('Nicht angemeldet.');
      const { train } = params;
      const delay = params.delayMinutes ?? train.delayMinutes;
      const nextPlatform = params.actualPlatform ?? train.actualPlatform;
      const nextDeparture = addMinutesToTime(train.scheduledDeparture, delay);
      const nextArrival = addMinutesToTime(train.scheduledArrival, delay);
      const nextStatus: TrainService['status'] =
        params.status ??
        (nextPlatform !== train.scheduledPlatform
          ? 'Geändertes Gleis'
          : delay >= 10
            ? 'Verspätet'
            : delay > 0
              ? 'Wenige Minuten verspätet'
              : 'Pünktlich');

      const eventId = makeId('evt');
      const updatedTrain: Omit<TrainService, 'updatedAt' | 'updatedBy'> = {
        ...train,
        delayMinutes: delay,
        actualPlatform: nextPlatform,
        actualDeparture: nextDeparture,
        actualArrival: nextArrival,
        status: nextStatus,
        infoText: params.infoText ?? train.infoText,
        published: true,
        lastPublishedEventId: eventId,
      };

      await saveTrain(updatedTrain);

      if (params.publishAnnouncementFlag) {
        const annType: AnnouncementType =
          params.announcementType ??
          (nextStatus === 'Entfällt'
            ? 'cancellation'
            : nextStatus === 'Ersatzverkehr'
              ? 'replacement'
              : nextPlatform !== train.scheduledPlatform
                ? 'platform_change'
                : delay > 0
                  ? 'delay'
                  : 'boarding');

        const generated = generateAnnouncementText({
          type: annType,
          train: { ...updatedTrain },
        });

        await publishAnnouncement({
          type: annType,
          title: generated.title,
          messageText: params.customAnnouncementText?.trim() || generated.messageText,
          playGong: params.playGong ?? true,
          priority: nextStatus === 'Entfällt' ? 'urgent' : 'high',
          targetDisplayIds: params.targetDisplayIds ?? ['ALL'],
          trainId: train.id,
          trainNumber: train.trainNumber,
        });
      }
    },
    [sbUser, saveTrain, publishAnnouncement]
  );

  const deleteAnnouncement = useCallback(
    async (id: string) => {
      const { error } = await supabase.from('announcements').delete().eq('id', id);
      if (error) throw new Error(error.message);
      await fetchPublicData();
      notifyLocalTabs();
    },
    [fetchPublicData, notifyLocalTabs]
  );

  const saveLine = useCallback(
    async (line: Omit<RailwayLine, 'createdAt' | 'updatedAt'> & { createdAt?: unknown }) => {
      const { error } = await supabase.from('railway_lines').upsert({
        id: line.id,
        code: line.code.trim(),
        name: line.name.trim(),
        train_type: line.trainType.trim(),
        operator: line.operator.trim(),
        color: line.color,
        text_color: line.textColor,
        stops: line.stops.slice(0, 50),
        active: line.active,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      await fetchPublicData();
      await appendAuditLog(
        'line',
        `Linie ${line.code} gespeichert`,
        `${line.name} (${line.stops.length} Halte)`
      );
      notifyLocalTabs();
    },
    [fetchPublicData, appendAuditLog, notifyLocalTabs]
  );

  const deleteLine = useCallback(
    async (lineId: string) => {
      const { error } = await supabase.from('railway_lines').delete().eq('id', lineId);
      if (error) throw new Error(error.message);
      await fetchPublicData();
      await appendAuditLog('line', 'Linie gelöscht', `ID: ${lineId}`);
      notifyLocalTabs();
    },
    [fetchPublicData, appendAuditLog, notifyLocalTabs]
  );

  const saveDisplay = useCallback(
    async (display: Omit<DisplayBoard, 'updatedAt'>) => {
      const { error } = await supabase.from('display_boards').upsert({
        id: display.id,
        name: display.name.trim(),
        mode: display.mode,
        auto_switch_seconds: display.autoSwitchSeconds,
        theme: display.theme,
        font_size: display.fontSize,
        platform_filter: display.platformFilter || '',
        max_rows: display.maxRows,
        audio_enabled: display.audioEnabled,
        volume: display.volume,
        show_clock: display.showClock !== false,
        ticker_text: display.tickerText || '',
        active: display.active,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      await fetchPublicData();
      await appendAuditLog('display', `Anzeigetafel ${display.name} gespeichert`, `Modus: ${display.mode}`);
      notifyLocalTabs();
    },
    [fetchPublicData, appendAuditLog, notifyLocalTabs]
  );

  const deleteDisplay = useCallback(
    async (displayId: string) => {
      const { error } = await supabase.from('display_boards').delete().eq('id', displayId);
      if (error) throw new Error(error.message);
      await fetchPublicData();
      await appendAuditLog('display', 'Anzeigetafel gelöscht', `ID: ${displayId}`);
      notifyLocalTabs();
    },
    [fetchPublicData, appendAuditLog, notifyLocalTabs]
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
      if (!sbUser) throw new Error('Bitte melden Sie sich am Mitarbeiter-PC an.');
      const id = makeId('tkt');
      const seq = String(Math.floor(100000 + Math.random() * 899999));
      const ticketNumber = `${stationConfig.stationCode || 'DB'}-${new Date().getFullYear()}-${seq}`;
      const nowIso = new Date().toISOString();

      const row = {
        id,
        ticket_number: ticketNumber,
        origin: payload.origin.trim(),
        destination: payload.destination.trim(),
        travel_date: payload.travelDate,
        departure_time: payload.departureTime,
        arrival_time: payload.arrivalTime || null,
        train_number: payload.trainNumber || null,
        travel_class: payload.travelClass,
        adults: Math.max(0, Math.round(payload.adults)),
        children: Math.max(0, Math.round(payload.children)),
        trip_type: payload.tripType,
        price_cents: Math.max(0, Math.round(payload.priceCents)),
        currency: 'EUR',
        train_binding: payload.trainBinding,
        coach: payload.coach || null,
        seat: payload.seat || null,
        ticket_type: payload.ticketType.trim(),
        notes: payload.notes ? payload.notes.slice(0, 300) : null,
        operator_name: payload.operatorName || null,
        template_id: payload.templateId || null,
        status: 'active',
        reprint_count: 0,
        sold_by_uid: sbUser.id,
        sold_by_name: authUser?.displayName || sbUser.email || 'Mitarbeiter',
        terminal_name: currentUser?.terminalName || 'Schalter 1',
        created_at: nowIso,
        updated_at: nowIso,
      };

      const { error } = await supabase.from('tickets').insert(row);
      if (error) throw new Error(error.message);

      await fetchStaffData();
      await appendAuditLog(
        'ticket',
        `Fahrkarte ${ticketNumber} verkauft`,
        `${payload.origin} -> ${payload.destination} · ${(payload.priceCents / 100).toFixed(2)} EUR`
      );
      notifyLocalTabs();

      return mapTicketSale(row as unknown as Record<string, unknown>);
    },
    [sbUser, authUser?.displayName, currentUser?.terminalName, stationConfig.stationCode, fetchStaffData, appendAuditLog, notifyLocalTabs]
  );

  const reprintTicket = useCallback(
    async (ticket: TicketSale) => {
      const nextCount = (ticket.reprintCount || 0) + 1;
      const { error } = await supabase
        .from('tickets')
        .update({ reprint_count: nextCount, updated_at: new Date().toISOString() })
        .eq('id', ticket.id);
      if (error) throw new Error(error.message);
      await fetchStaffData();
      await appendAuditLog(
        'ticket',
        `Fahrkarte ${ticket.ticketNumber} nachgedruckt`,
        `Kopie #${nextCount}`
      );
      notifyLocalTabs();
    },
    [fetchStaffData, appendAuditLog, notifyLocalTabs]
  );

  const cancelTicket = useCallback(
    async (ticket: TicketSale, nextStatus: 'cancelled' | 'refunded' = 'cancelled') => {
      const { error } = await supabase
        .from('tickets')
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq('id', ticket.id);
      if (error) throw new Error(error.message);
      await fetchStaffData();
      await appendAuditLog('ticket', `Fahrkarte ${ticket.ticketNumber} storniert`, `Status: ${nextStatus}`);
      notifyLocalTabs();
    },
    [fetchStaffData, appendAuditLog, notifyLocalTabs]
  );

  const saveTicketTemplate = useCallback(
    async (tpl: Omit<TicketTemplate, 'createdBy' | 'updatedAt'> & { createdBy?: string }) => {
      if (!sbUser) throw new Error('Nicht angemeldet.');
      const { error } = await supabase.from('ticket_templates').upsert({
        id: tpl.id,
        name: tpl.name.trim(),
        paper_format: tpl.paperFormat,
        width_mm: tpl.widthMm,
        height_mm: tpl.heightMm,
        background_color: tpl.backgroundColor,
        accent_color: tpl.accentColor,
        elements: tpl.elements,
        is_default: tpl.isDefault,
        created_by: tpl.createdBy || sbUser.id,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      await fetchStaffData();
      await appendAuditLog('ticket', `Ticketvorlage "${tpl.name}" gespeichert`, `Format: ${tpl.paperFormat}`);
      notifyLocalTabs();
    },
    [sbUser, fetchStaffData, appendAuditLog, notifyLocalTabs]
  );

  const deleteTicketTemplate = useCallback(
    async (templateId: string) => {
      const { error } = await supabase.from('ticket_templates').delete().eq('id', templateId);
      if (error) throw new Error(error.message);
      await fetchStaffData();
      notifyLocalTabs();
    },
    [fetchStaffData, notifyLocalTabs]
  );

  const savePrinter = useCallback(
    async (printer: Omit<PrinterProfile, 'updatedBy' | 'updatedAt'>) => {
      if (!sbUser) throw new Error('Nicht angemeldet.');
      const { error } = await supabase.from('printers').upsert({
        id: printer.id,
        name: printer.name.trim(),
        connection_type: printer.connectionType,
        paper_format: printer.paperFormat,
        dpi: Math.max(72, Math.min(1200, Math.round(printer.dpi))),
        quality: printer.quality,
        is_default: printer.isDefault,
        bluetooth_device_name: printer.bluetoothDeviceName || null,
        last_tested_at: printer.lastTestedAt || null,
        updated_by: sbUser.id,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      await fetchStaffData();
      await appendAuditLog('system', `Drucker "${printer.name}" konfiguriert`, printer.connectionType);
      notifyLocalTabs();
    },
    [sbUser, fetchStaffData, appendAuditLog, notifyLocalTabs]
  );

  const deletePrinter = useCallback(
    async (printerId: string) => {
      const { error } = await supabase.from('printers').delete().eq('id', printerId);
      if (error) throw new Error(error.message);
      await fetchStaffData();
      notifyLocalTabs();
    },
    [fetchStaffData, notifyLocalTabs]
  );

  const upsertRoleGrant = useCallback(
    async (params: { email: string; role: UserRole; displayName?: string; terminalName?: string }) => {
      if (!sbUser) throw new Error('Nicht angemeldet.');
      const emailLower = params.email.trim().toLowerCase();
      const key = sanitizeEmailKey(emailLower);
      const { error } = await supabase.from('role_grants').upsert({
        id: key,
        email: emailLower,
        role: params.role,
        display_name: params.displayName?.trim() || null,
        terminal_name: params.terminalName?.trim() || null,
        granted_by: sbUser.id,
      });
      if (error) throw new Error(error.message);
      await fetchAdminData();
      await appendAuditLog('user', `Rolle vorab freigegeben`, `${params.email} -> ${params.role}`);
      notifyLocalTabs();
    },
    [sbUser, fetchAdminData, appendAuditLog, notifyLocalTabs]
  );

  const deleteRoleGrant = useCallback(
    async (grantId: string) => {
      const { error } = await supabase.from('role_grants').delete().eq('id', grantId);
      if (error) throw new Error(error.message);
      await fetchAdminData();
      notifyLocalTabs();
    },
    [fetchAdminData, notifyLocalTabs]
  );

  const updateUserAccount = useCallback(
    async (
      uid: string,
      patch: { role: UserRole; active: boolean; displayName: string; terminalName?: string }
    ) => {
      const { error } = await supabase
        .from('station_users')
        .update({
          role: patch.role,
          active: patch.active,
          display_name: patch.displayName.trim(),
          terminal_name: patch.terminalName?.trim() || '',
          updated_at: new Date().toISOString(),
        })
        .eq('uid', uid);
      if (error) throw new Error(error.message);
      await fetchAdminData();
      await appendAuditLog(
        'user',
        `Benutzerrechte geändert`,
        `${patch.displayName} -> ${patch.role} (${patch.active ? 'aktiv' : 'gesperrt'})`
      );
      notifyLocalTabs();
    },
    [fetchAdminData, appendAuditLog, notifyLocalTabs]
  );

  const loadSampleData = useCallback(async () => {
    if (!sbUser) throw new Error('Bitte als Administrator anmelden.');
    const uid = sbUser.id;
    const nowIso = new Date().toISOString();

    const cfgErr = (
      await supabase.from('station_config').upsert({
        id: 'main',
        station_name: DEFAULT_STATION_CONFIG.stationName,
        station_code: DEFAULT_STATION_CONFIG.stationCode,
        platform_count: DEFAULT_STATION_CONFIG.platformCount,
        default_language: DEFAULT_STATION_CONFIG.defaultLanguage,
        operators: DEFAULT_STATION_CONFIG.operators,
        train_types: DEFAULT_STATION_CONFIG.trainTypes,
        announcement_defaults: DEFAULT_STATION_CONFIG.announcementDefaults,
        updated_at: nowIso,
        updated_by: uid,
      })
    ).error;
    if (cfgErr) throw new Error(cfgErr.message);

    const linesRows = buildSampleLines().map((l) => ({
      id: l.id,
      code: l.code,
      name: l.name,
      train_type: l.trainType,
      operator: l.operator,
      color: l.color,
      text_color: l.textColor,
      stops: l.stops,
      active: l.active,
      updated_at: nowIso,
    }));
    const linesErr = (await supabase.from('railway_lines').upsert(linesRows)).error;
    if (linesErr) throw new Error(linesErr.message);

    const trainRows = buildSampleTrains(uid).map((t) => ({
      id: t.id,
      train_number: t.trainNumber,
      line_id: t.lineId || null,
      line_code: t.lineCode || null,
      line_color: t.lineColor || null,
      train_type: t.trainType,
      operator: t.operator,
      origin: t.origin,
      destination: t.destination,
      via_stops: t.viaStops,
      direction: t.direction,
      scheduled_platform: t.scheduledPlatform,
      actual_platform: t.actualPlatform,
      scheduled_departure: t.scheduledDeparture,
      scheduled_arrival: t.scheduledArrival,
      actual_departure: t.actualDeparture,
      actual_arrival: t.actualArrival,
      delay_minutes: t.delayMinutes,
      status: t.status,
      info_text: t.infoText || null,
      coach_sequence: t.coachSequence || null,
      published: t.published,
      published_at: nowIso,
      updated_at: nowIso,
      updated_by: uid,
    }));
    const trErr = (await supabase.from('trains').upsert(trainRows)).error;
    if (trErr) throw new Error(trErr.message);

    const dispRows = buildSampleDisplays().map((d) => ({
      id: d.id,
      name: d.name,
      mode: d.mode,
      auto_switch_seconds: d.autoSwitchSeconds,
      theme: d.theme,
      font_size: d.fontSize,
      platform_filter: d.platformFilter || '',
      max_rows: d.maxRows,
      audio_enabled: d.audioEnabled,
      volume: d.volume,
      show_clock: d.showClock !== false,
      ticker_text: d.tickerText || '',
      active: d.active,
      updated_at: nowIso,
    }));
    const dispErr = (await supabase.from('display_boards').upsert(dispRows)).error;
    if (dispErr) throw new Error(dispErr.message);

    const tplRows = buildDefaultTicketTemplates(uid).map((t) => ({
      id: t.id,
      name: t.name,
      paper_format: t.paperFormat,
      width_mm: t.widthMm,
      height_mm: t.heightMm,
      background_color: t.backgroundColor,
      accent_color: t.accentColor,
      elements: t.elements,
      is_default: t.isDefault,
      created_by: uid,
      updated_at: nowIso,
    }));
    const tplErr = (await supabase.from('ticket_templates').upsert(tplRows)).error;
    if (tplErr) throw new Error(tplErr.message);

    const prnRows = buildDefaultPrinters(uid).map((p) => ({
      id: p.id,
      name: p.name,
      connection_type: p.connectionType,
      paper_format: p.paperFormat,
      dpi: p.dpi,
      quality: p.quality,
      is_default: p.isDefault,
      updated_by: uid,
      updated_at: nowIso,
    }));
    const prnErr = (await supabase.from('printers').upsert(prnRows)).error;
    if (prnErr) throw new Error(prnErr.message);

    await Promise.all([fetchPublicData(), fetchStaffData(), fetchAdminData()]);
    await appendAuditLog(
      'system',
      'Testmodus-Beispieldaten geladen',
      'Linien, Züge, Anzeigetafeln, Vorlagen und Drucker in Supabase initialisiert.'
    );
    notifyLocalTabs();
  }, [sbUser, fetchPublicData, fetchStaffData, fetchAdminData, appendAuditLog, notifyLocalTabs]);

  const exportBackupJson = useCallback((): string => {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        stationConfig,
        lines,
        trains,
        displays,
        ticketTemplates,
        printers,
      },
      null,
      2
    );
  }, [stationConfig, lines, trains, displays, ticketTemplates, printers]);

  const importScheduleJson = useCallback(
    async (rawJson: string): Promise<number> => {
      if (!sbUser) throw new Error('Nicht angemeldet.');
      const parsed = JSON.parse(rawJson);
      const items: unknown[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.trains)
          ? parsed.trains
          : [];
      if (items.length === 0) {
        throw new Error('Keine gültigen Zugdatensätze im Import gefunden.');
      }

      const nowIso = new Date().toISOString();
      const rows = items
        .slice(0, 50)
        .map((raw) => raw as Partial<TrainService>)
        .filter((item) => Boolean(item.trainNumber && item.destination))
        .map((item) => {
          const id = item.id && /^[a-zA-Z0-9_-]+$/.test(item.id) ? item.id : makeId('train');
          const schedDep = item.scheduledDeparture || '12:00';
          const schedArr = item.scheduledArrival || schedDep;
          const delay =
            typeof item.delayMinutes === 'number' ? Math.max(0, Math.round(item.delayMinutes)) : 0;
          return {
            id,
            train_number: String(item.trainNumber).slice(0, 32),
            train_type: String(item.trainType || 'RE').slice(0, 24),
            operator: String(item.operator || 'DB Regio').slice(0, 100),
            origin: String(item.origin || stationConfig.stationName).slice(0, 120),
            destination: String(item.destination).slice(0, 120),
            via_stops: Array.isArray(item.viaStops) ? item.viaStops.slice(0, 30).map(String) : [],
            direction:
              item.direction === 'arrival' || item.direction === 'through'
                ? item.direction
                : 'departure',
            scheduled_platform: String(item.scheduledPlatform || '1').slice(0, 16),
            actual_platform: String(item.actualPlatform || item.scheduledPlatform || '1').slice(0, 16),
            scheduled_departure: schedDep,
            scheduled_arrival: schedArr,
            actual_departure: addMinutesToTime(schedDep, delay),
            actual_arrival: addMinutesToTime(schedArr, delay),
            delay_minutes: delay,
            status: item.status || (delay > 0 ? 'Verspätet' : 'Pünktlich'),
            published: item.published !== false,
            published_at: nowIso,
            updated_at: nowIso,
            updated_by: sbUser.id,
          };
        });

      const { error } = await supabase.from('trains').upsert(rows);
      if (error) throw new Error(error.message);

      await fetchPublicData();
      await appendAuditLog('system', 'Fahrplan importiert', `${rows.length} Züge importiert.`);
      notifyLocalTabs();
      return rows.length;
    },
    [sbUser, stationConfig.stationName, fetchPublicData, appendAuditLog, notifyLocalTabs]
  );

  const value: StationContextValue = {
    authReady,
    authUser,
    currentUser,
    userRole,
    isAdmin,
    isStaffOrAdmin,
    authError,
    supabaseSchemaMissing,
    supabaseError,
    retrySupabaseConnection,
    signInWithEmail,
    signUpWithEmail,
    logout,
    stationConfig,
    trains,
    lines,
    announcements,
    displays,
    tickets,
    ticketTemplates,
    printers,
    users,
    roleGrants,
    auditLogs,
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
