export type AppModule = 'start' | 'pos' | 'admin' | 'display';

export type UserRole = 'admin' | 'staff' | 'display';

export type TrainStatus =
  | 'Pünktlich'
  | 'Wenige Minuten verspätet'
  | 'Verspätet'
  | 'Einfahrt'
  | 'Am Gleis'
  | 'Abfahrt'
  | 'Abgefahren'
  | 'Entfällt'
  | 'Ersatzverkehr'
  | 'Geändertes Gleis';

export const TRAIN_STATUSES: TrainStatus[] = [
  'Pünktlich',
  'Wenige Minuten verspätet',
  'Verspätet',
  'Einfahrt',
  'Am Gleis',
  'Abfahrt',
  'Abgefahren',
  'Entfällt',
  'Ersatzverkehr',
  'Geändertes Gleis',
];

export type TrainDirection = 'departure' | 'arrival' | 'through';

export interface OperatorConfig {
  id: string;
  name: string;
  shortName: string;
  color: string;
  logoSvgType: 'db' | 'regio' | 's-bahn' | 'private' | 'custom';
}

export interface TrainTypeConfig {
  code: string;
  label: string;
  defaultColor: string;
}

export type VoicePresetId =
  | 'db-heike'
  | 'db-ingo'
  | 'db-modern'
  | 'db-regio'
  | 'db-service';

export type GongStyle = 'db-3tone' | 'regio-2tone' | 'ice-4tone';

export interface StationConfig {
  stationName: string;
  stationCode: string;
  platformCount: number;
  defaultLanguage: 'de' | 'en';
  operators: OperatorConfig[];
  trainTypes: TrainTypeConfig[];
  announcementDefaults: {
    chimeEnabled: boolean;
    voicePitch: number;
    voiceRate: number;
    defaultVolume: number;
    voiceId?: VoicePresetId;
    customVoiceStyle?: string;
    gongStyle?: GongStyle;
    hallReverb?: boolean;
  };
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface UserAccount {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  terminalName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoleGrant {
  id: string;
  email: string;
  role: UserRole;
  displayName?: string;
  terminalName?: string;
  grantedBy: string;
  createdAt?: unknown;
}

export interface LineStop {
  id: string;
  stationName: string;
  offsetMinutes: number;
  platform: string;
}

export interface RailwayLine {
  id: string;
  code: string;
  name: string;
  trainType: string;
  operator: string;
  color: string;
  textColor: string;
  stops: LineStop[];
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainService {
  id: string;
  trainNumber: string;
  lineId?: string;
  lineCode?: string;
  lineColor?: string;
  trainType: string;
  operator: string;
  origin: string;
  destination: string;
  viaStops: string[];
  direction: TrainDirection;
  scheduledPlatform: string;
  actualPlatform: string;
  scheduledDeparture: string;
  scheduledArrival: string;
  actualDeparture: string;
  actualArrival: string;
  delayMinutes: number;
  status: TrainStatus;
  infoText?: string;
  coachSequence?: string;
  published: boolean;
  lastPublishedEventId?: string;
  publishedAt?: unknown;
  updatedAt?: unknown;
  updatedBy?: string;
}

export type AnnouncementType =
  | 'delay'
  | 'cancellation'
  | 'platform_change'
  | 'boarding'
  | 'manual'
  | 'replacement';

export interface AnnouncementEvent {
  id: string;
  eventId: string;
  trainId?: string;
  trainNumber?: string;
  type: AnnouncementType;
  title: string;
  messageText: string;
  playGong: boolean;
  priority: 'normal' | 'high' | 'urgent';
  targetDisplayIds: string[];
  volumeOverride?: number;
  createdBy: string;
  createdByName?: string;
  publishedAt?: unknown;
}

export type DisplayTheme = 'db-classic' | 'db-dark-slate' | 'split-flap-retro' | 'high-contrast';
export type DisplayFontSize = 'sm' | 'md' | 'lg' | 'xl';
export type DisplayMode = 'both' | 'departure' | 'arrival';

export interface DisplayBoard {
  id: string;
  name: string;
  mode: DisplayMode;
  autoSwitchSeconds: number;
  theme: DisplayTheme;
  fontSize: DisplayFontSize;
  platformFilter?: string;
  maxRows: number;
  audioEnabled: boolean;
  volume: number;
  showClock?: boolean;
  tickerText?: string;
  active: boolean;
  updatedAt?: unknown;
}

export type TicketElementType =
  | 'logo'
  | 'image'
  | 'operatorName'
  | 'origin'
  | 'destination'
  | 'departureTime'
  | 'arrivalTime'
  | 'trainNumber'
  | 'coach'
  | 'seat'
  | 'price'
  | 'travelDate'
  | 'qrCode'
  | 'barcode'
  | 'ticketNumber'
  | 'travelClass'
  | 'notes'
  | 'footer';

export interface TicketElement {
  id: string;
  type: TicketElementType;
  label: string;
  x: number; // percentage 0..100
  y: number; // percentage 0..100
  width: number; // percentage 5..100
  height: number; // percentage 4..100
  fontSize: number; // px in base scale
  fontWeight: 'normal' | 'semibold' | 'bold';
  color: string;
  backgroundColor?: string;
  visible: boolean;
  align: 'left' | 'center' | 'right';
  customPrefix?: string;
  customText?: string;
  imageUrl?: string;
  objectFit?: 'contain' | 'cover';
}

export type PaperFormat = 'a4' | 'thermal-80mm' | 'thermal-58mm' | 'db-online-ticket' | 'custom';

export interface TicketTemplate {
  id: string;
  name: string;
  paperFormat: PaperFormat;
  widthMm: number;
  heightMm: number;
  backgroundColor: string;
  accentColor: string;
  elements: TicketElement[];
  isDefault: boolean;
  createdBy: string;
  updatedAt?: unknown;
}

export interface TicketSale {
  id: string;
  ticketNumber: string;
  origin: string;
  destination: string;
  travelDate: string;
  departureTime: string;
  arrivalTime?: string;
  trainNumber?: string;
  travelClass: '1. Klasse' | '2. Klasse';
  adults: number;
  children: number;
  tripType: 'Einfache Fahrt' | 'Hin- und Rückfahrt';
  priceCents: number;
  currency: 'EUR';
  trainBinding: boolean;
  coach?: string;
  seat?: string;
  ticketType: string;
  notes?: string;
  operatorName?: string;
  templateId?: string;
  status: 'active' | 'cancelled' | 'refunded';
  reprintCount: number;
  soldByUid: string;
  soldByName?: string;
  terminalName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PrinterConnectionType = 'bluetooth' | 'a4-printer';

export interface PrinterProfile {
  id: string;
  name: string;
  connectionType: PrinterConnectionType;
  paperFormat: 'a4' | 'thermal-80mm' | 'thermal-58mm' | 'custom';
  dpi: number;
  quality: 'draft' | 'standard' | 'high';
  isDefault: boolean;
  bluetoothDeviceName?: string;
  lastTestedAt?: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  category: 'train' | 'delay' | 'line' | 'announcement' | 'ticket' | 'system' | 'user' | 'display';
  action: string;
  details: string;
  actorUid: string;
  actorName?: string;
  createdAt?: unknown;
}
