import type {
  AnnouncementType,
  DisplayBoard,
  PrinterProfile,
  RailwayLine,
  StationConfig,
  TicketTemplate,
  TrainService,
} from '../types/station';

export const DEFAULT_STATION_CONFIG: StationConfig = {
  stationName: 'Stuttgart Hbf',
  stationCode: 'TS',
  platformCount: 16,
  defaultLanguage: 'de',
  operators: [
    { id: 'db-fv', name: 'DB Fernverkehr AG', shortName: 'DB', color: '#EC0016', logoSvgType: 'db' },
    { id: 'db-regio', name: 'DB Regio Baden-Württemberg', shortName: 'DB Regio', color: '#DC2626', logoSvgType: 'regio' },
    { id: 's-bahn', name: 'S-Bahn Stuttgart', shortName: 'S', color: '#16A34A', logoSvgType: 's-bahn' },
    { id: 'arverio', name: 'Arverio Baden-Württemberg', shortName: 'ARV', color: '#0284C7', logoSvgType: 'private' },
    { id: 'swe', name: 'SWEG Bahn Stuttgart', shortName: 'SWEG', color: '#0D9488', logoSvgType: 'private' },
  ],
  trainTypes: [
    { code: 'ICE', label: 'Intercity-Express', defaultColor: '#EC0016' },
    { code: 'IC', label: 'Intercity', defaultColor: '#DC2626' },
    { code: 'EC', label: 'Eurocity', defaultColor: '#B91C1C' },
    { code: 'RE', label: 'Regional-Express', defaultColor: '#1E293B' },
    { code: 'IRE', label: 'Interregio-Express', defaultColor: '#334155' },
    { code: 'RB', label: 'Regionalbahn', defaultColor: '#475569' },
    { code: 'S', label: 'S-Bahn', defaultColor: '#16A34A' },
  ],
  announcementDefaults: {
    chimeEnabled: true,
    voicePitch: 1.0,
    voiceRate: 0.96,
    defaultVolume: 88,
    voiceId: 'db-heike',
    customVoiceStyle: '',
    gongStyle: 'db-3tone',
    hallReverb: true,
  },
};

export function addMinutesToTime(hhmm: string, minutes: number): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const total = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  const newH = Math.floor(total / 60);
  const newM = total % 60;
  return `${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`;
}

export function formatSpokenTimeDe(hhmm: string): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  return m === 0 ? `${h} Uhr` : `${h} Uhr ${m}`;
}

export function generateAnnouncementText(params: {
  type: AnnouncementType;
  train: Pick<
    TrainService,
    | 'trainNumber'
    | 'trainType'
    | 'origin'
    | 'destination'
    | 'scheduledPlatform'
    | 'actualPlatform'
    | 'actualDeparture'
    | 'delayMinutes'
    | 'infoText'
  >;
}): { title: string; messageText: string } {
  const { type, train } = params;
  const typeLabel =
    train.trainType === 'RE'
      ? 'Regionalexpress'
      : train.trainType === 'RB'
        ? 'Regionalbahn'
        : train.trainType === 'S'
          ? 'S-Bahn'
          : train.trainType;
  const spokenDeparture = formatSpokenTimeDe(train.actualDeparture);

  switch (type) {
    case 'delay':
      return {
        title: `Verspätung ${train.trainNumber} (+${train.delayMinutes} Min.)`,
        messageText: `Meine Damen und Herren, wir bitten um Ihre Aufmerksamkeit. Der ${train.trainNumber} nach ${train.destination} erhält heute eine Verspätung von etwa ${train.delayMinutes} Minuten. Die Abfahrt erfolgt voraussichtlich um ${spokenDeparture} von Gleis ${train.actualPlatform}. Wir bitten um Entschuldigung.`,
      };
    case 'cancellation':
      return {
        title: `Zugausfall ${train.trainNumber}`,
        messageText: `Meine Damen und Herren, der ${typeLabel} ${train.trainNumber} nach ${train.destination} entfällt heute. Bitte beachten Sie die Informationen zum Ersatzverkehr.`,
      };
    case 'platform_change':
      return {
        title: `Gleisänderung ${train.trainNumber} (Gleis ${train.actualPlatform})`,
        messageText: `Eine wichtige Information zu Ihrer Reise. Der Zug ${train.trainNumber} nach ${train.destination} fährt heute abweichend von Gleis ${train.scheduledPlatform} auf Gleis ${train.actualPlatform}.`,
      };
    case 'replacement':
      return {
        title: `Ersatzverkehr ${train.trainNumber}`,
        messageText: `Meine Damen und Herren, für den Zug ${train.trainNumber} nach ${train.destination} ist heute ein Schienenersatzverkehr mit Bussen eingerichtet. Bitte folgen Sie der Beschilderung zum Bussteig.`,
      };
    case 'boarding':
      return {
        title: `Einfahrt ${train.trainNumber} (Gleis ${train.actualPlatform})`,
        messageText: `Gleis ${train.actualPlatform}, Einfahrt ${train.trainNumber} nach ${train.destination}. Abfahrt ${spokenDeparture}. Bitte Vorsicht bei der Einfahrt.`,
      };
    default:
      return {
        title: `Durchsage ${train.trainNumber}`,
        messageText:
          train.infoText?.trim() ||
          `Meine Damen und Herren, der Zug ${train.trainNumber} nach ${train.destination} fährt heute um ${spokenDeparture} von Gleis ${train.actualPlatform}.`,
      };
  }
}

export function buildSampleLines(): Omit<RailwayLine, 'createdAt' | 'updatedAt'>[] {
  return [
    {
      id: 'line_ice_597',
      code: 'ICE 597',
      name: 'Schnellfahrstrecke Rhein–Neckar–Isar',
      trainType: 'ICE',
      operator: 'DB Fernverkehr AG',
      color: '#EC0016',
      textColor: '#FFFFFF',
      active: true,
      stops: [
        { id: 's1', stationName: 'Frankfurt (Main) Hbf', offsetMinutes: -78, platform: '7' },
        { id: 's2', stationName: 'Mannheim Hbf', offsetMinutes: -38, platform: '3' },
        { id: 's3', stationName: 'Stuttgart Hbf', offsetMinutes: 0, platform: '4' },
        { id: 's4', stationName: 'Ulm Hbf', offsetMinutes: 48, platform: '2' },
        { id: 's5', stationName: 'Augsburg Hbf', offsetMinutes: 89, platform: '4' },
        { id: 's6', stationName: 'München Hbf', offsetMinutes: 122, platform: '18' },
      ],
    },
    {
      id: 'line_re_1',
      code: 'RE 1',
      name: 'Rems-Murr-Express',
      trainType: 'RE',
      operator: 'Arverio Baden-Württemberg',
      color: '#0284C7',
      textColor: '#FFFFFF',
      active: true,
      stops: [
        { id: 'r1', stationName: 'Karlsruhe Hbf', offsetMinutes: -54, platform: '5' },
        { id: 'r2', stationName: 'Stuttgart Hbf', offsetMinutes: 0, platform: '2' },
        { id: 'r3', stationName: 'Schorndorf', offsetMinutes: 24, platform: '1' },
        { id: 'r4', stationName: 'Schwäbisch Gmünd', offsetMinutes: 41, platform: '2' },
        { id: 'r5', stationName: 'Aalen Hbf', offsetMinutes: 59, platform: '3' },
      ],
    },
    {
      id: 'line_rb_13',
      code: 'RB 13',
      name: 'Remsbahn Regional',
      trainType: 'RB',
      operator: 'DB Regio Baden-Württemberg',
      color: '#475569',
      textColor: '#FFFFFF',
      active: true,
      stops: [
        { id: 'b1', stationName: 'Stuttgart Hbf', offsetMinutes: 0, platform: '1' },
        { id: 'b2', stationName: 'Lorch (Württ)', offsetMinutes: 34, platform: '1' },
        { id: 'b3', stationName: 'Schwäbisch Gmünd', offsetMinutes: 44, platform: '3' },
        { id: 'b4', stationName: 'Aalen Hbf', offsetMinutes: 66, platform: '2' },
      ],
    },
    {
      id: 'line_s_1',
      code: 'S 1',
      name: 'S-Bahn Neckar–Alb',
      trainType: 'S',
      operator: 'S-Bahn Stuttgart',
      color: '#16A34A',
      textColor: '#FFFFFF',
      active: true,
      stops: [
        { id: 'sb1', stationName: 'Herrenberg', offsetMinutes: -42, platform: '1' },
        { id: 'sb2', stationName: 'Böblingen', offsetMinutes: -27, platform: '2' },
        { id: 'sb3', stationName: 'Stuttgart Hbf (tief)', offsetMinutes: 0, platform: '101' },
        { id: 'sb4', stationName: 'Esslingen (Neckar)', offsetMinutes: 16, platform: '4' },
        { id: 'sb5', stationName: 'Plochingen', offsetMinutes: 28, platform: '3' },
        { id: 'sb6', stationName: 'Kirchheim (Teck)', offsetMinutes: 44, platform: '1' },
      ],
    },
  ];
}

export function buildSampleTrains(uid: string): Omit<TrainService, 'updatedAt'>[] {
  return [
    {
      id: 'train_ice_597',
      trainNumber: 'ICE 597',
      lineId: 'line_ice_597',
      lineCode: 'ICE 597',
      lineColor: '#EC0016',
      trainType: 'ICE',
      operator: 'DB Fernverkehr AG',
      origin: 'Frankfurt (Main) Hbf',
      destination: 'München Hbf',
      viaStops: ['Ulm Hbf', 'Augsburg Hbf'],
      direction: 'through',
      scheduledPlatform: '4',
      actualPlatform: '4',
      scheduledDeparture: '14:32',
      scheduledArrival: '14:26',
      actualDeparture: '14:47',
      actualArrival: '14:41',
      delayMinutes: 15,
      status: 'Verspätet',
      infoText: 'Verzögerung im Betriebsablauf · Bordrestaurant in Wagen 7',
      coachSequence: '1. Kl. Abschn. A–B · Bistro C · 2. Kl. D–G',
      published: true,
      updatedBy: uid,
    },
    {
      id: 'train_re_1',
      trainNumber: 'RE 1',
      lineId: 'line_re_1',
      lineCode: 'RE 1',
      lineColor: '#0284C7',
      trainType: 'RE',
      operator: 'Arverio Baden-Württemberg',
      origin: 'Aalen Hbf',
      destination: 'Karlsruhe Hbf',
      viaStops: ['Vaihingen (Enz)', 'Pforzheim Hbf'],
      direction: 'through',
      scheduledPlatform: '2',
      actualPlatform: '2',
      scheduledDeparture: '14:45',
      scheduledArrival: '14:39',
      actualDeparture: '14:45',
      actualArrival: '14:39',
      delayMinutes: 0,
      status: 'Pünktlich',
      infoText: 'Fahrradmitnahme im Mehrzweckabteil',
      coachSequence: '1. Kl. A · 2. Kl. B–D',
      published: true,
      updatedBy: uid,
    },
    {
      id: 'train_rb_13',
      trainNumber: 'RB 13',
      lineId: 'line_rb_13',
      lineCode: 'RB 13',
      lineColor: '#475569',
      trainType: 'RB',
      operator: 'DB Regio Baden-Württemberg',
      origin: 'Stuttgart Hbf',
      destination: 'Aalen Hbf',
      viaStops: ['Schorndorf', 'Lorch (Württ)', 'Schwäbisch Gmünd'],
      direction: 'departure',
      scheduledPlatform: '1',
      actualPlatform: '1',
      scheduledDeparture: '15:02',
      scheduledArrival: '14:52',
      actualDeparture: '15:02',
      actualArrival: '14:52',
      delayMinutes: 0,
      status: 'Entfällt',
      infoText: 'Zug entfällt heute · Ersatzverkehr ab Bussteig 2',
      published: true,
      updatedBy: uid,
    },
    {
      id: 'train_re_2',
      trainNumber: 'RE 2',
      lineCode: 'RE 2',
      lineColor: '#1E293B',
      trainType: 'RE',
      operator: 'DB Regio Baden-Württemberg',
      origin: 'Stuttgart Hbf',
      destination: 'Aalen Hbf',
      viaStops: ['Waiblingen', 'Schorndorf', 'Schwäbisch Gmünd'],
      direction: 'departure',
      scheduledPlatform: '4',
      actualPlatform: '6',
      scheduledDeparture: '15:14',
      scheduledArrival: '15:05',
      actualDeparture: '15:14',
      actualArrival: '15:05',
      delayMinutes: 0,
      status: 'Geändertes Gleis',
      infoText: 'Heute abweichend von Gleis 6',
      published: true,
      updatedBy: uid,
    },
    {
      id: 'train_ic_2013',
      trainNumber: 'IC 2013',
      lineCode: 'IC',
      lineColor: '#DC2626',
      trainType: 'IC',
      operator: 'DB Fernverkehr AG',
      origin: 'Dortmund Hbf',
      destination: 'Oberstdorf',
      viaStops: ['Ulm Hbf', 'Memmingen', 'Kempten (Allgäu) Hbf'],
      direction: 'through',
      scheduledPlatform: '7',
      actualPlatform: '7',
      scheduledDeparture: '15:24',
      scheduledArrival: '15:18',
      actualDeparture: '15:29',
      actualArrival: '15:23',
      delayMinutes: 5,
      status: 'Wenige Minuten verspätet',
      infoText: 'Kurswagen Richtung Lindau-Insel',
      published: true,
      updatedBy: uid,
    },
    {
      id: 'train_s_1',
      trainNumber: 'S 1',
      lineId: 'line_s_1',
      lineCode: 'S 1',
      lineColor: '#16A34A',
      trainType: 'S',
      operator: 'S-Bahn Stuttgart',
      origin: 'Herrenberg',
      destination: 'Kirchheim (Teck)',
      viaStops: ['Bad Cannstatt', 'Esslingen (Neckar)', 'Plochingen'],
      direction: 'through',
      scheduledPlatform: '101',
      actualPlatform: '101',
      scheduledDeparture: '14:38',
      scheduledArrival: '14:37',
      actualDeparture: '14:38',
      actualArrival: '14:37',
      delayMinutes: 0,
      status: 'Am Gleis',
      infoText: 'Kurzzug · Bitte alle Türen nutzen',
      published: true,
      updatedBy: uid,
    },
  ];
}

export function buildSampleDisplays(): Omit<DisplayBoard, 'updatedAt'>[] {
  return [
    {
      id: 'display_main_hall',
      name: 'Empfangshalle Hauptanzeige',
      mode: 'both',
      autoSwitchSeconds: 18,
      theme: 'db-classic',
      fontSize: 'md',
      platformFilter: '',
      maxRows: 10,
      audioEnabled: true,
      volume: 88,
      showClock: true,
      tickerText: 'Willkommen am Hauptbahnhof. Bitte beachten Sie geänderte Gleisangaben und halten Sie Sicherheitsabstand zur Bahnsteigkante.',
      active: true,
    },
    {
      id: 'display_platform_4',
      name: 'Bahnsteig 4/5 Fernverkehr',
      mode: 'departure',
      autoSwitchSeconds: 20,
      theme: 'db-dark-slate',
      fontSize: 'lg',
      platformFilter: '4',
      maxRows: 6,
      audioEnabled: true,
      volume: 92,
      showClock: true,
      tickerText: 'Fernverkehr Gleis 4 · Wagenreihungsanzeiger beachten.',
      active: true,
    },
  ];
}

export function buildDefaultTicketTemplates(uid: string): Omit<TicketTemplate, 'updatedAt'>[] {
  return [
    {
      id: 'tpl_db_a4_standard',
      name: 'DB Online-Ticket Standard (DIN A4)',
      paperFormat: 'a4',
      widthMm: 210,
      heightMm: 148,
      backgroundColor: '#FFFFFF',
      accentColor: '#EC0016',
      isDefault: true,
      createdBy: uid,
      elements: [
        { id: 'el_logo', type: 'logo', label: 'Logo', x: 5, y: 5, width: 14, height: 12, fontSize: 16, fontWeight: 'bold', color: '#EC0016', visible: true, align: 'left' },
        { id: 'el_op', type: 'operatorName', label: 'Betreibername', x: 20, y: 6, width: 45, height: 10, fontSize: 13, fontWeight: 'bold', color: '#0F172A', visible: true, align: 'left' },
        { id: 'el_tno', type: 'ticketNumber', label: 'Ticketnummer', x: 66, y: 6, width: 29, height: 10, fontSize: 11, fontWeight: 'semibold', color: '#334155', visible: true, align: 'right', customPrefix: 'Auftrag ' },
        { id: 'el_type', type: 'travelClass', label: 'Reiseklasse', x: 5, y: 20, width: 45, height: 9, fontSize: 12, fontWeight: 'bold', color: '#EC0016', visible: true, align: 'left' },
        { id: 'el_date', type: 'travelDate', label: 'Reisedatum', x: 52, y: 20, width: 43, height: 9, fontSize: 12, fontWeight: 'semibold', color: '#0F172A', visible: true, align: 'right', customPrefix: 'Gültig am ' },
        { id: 'el_orig', type: 'origin', label: 'Startbahnhof', x: 5, y: 33, width: 42, height: 12, fontSize: 16, fontWeight: 'bold', color: '#0F172A', visible: true, align: 'left', customPrefix: 'Von: ' },
        { id: 'el_dest', type: 'destination', label: 'Zielbahnhof', x: 50, y: 33, width: 45, height: 12, fontSize: 16, fontWeight: 'bold', color: '#0F172A', visible: true, align: 'left', customPrefix: 'Nach: ' },
        { id: 'el_dep', type: 'departureTime', label: 'Abfahrtszeit', x: 5, y: 47, width: 22, height: 9, fontSize: 13, fontWeight: 'semibold', color: '#1E293B', visible: true, align: 'left', customPrefix: 'Ab ' },
        { id: 'el_arr', type: 'arrivalTime', label: 'Ankunftszeit', x: 29, y: 47, width: 22, height: 9, fontSize: 13, fontWeight: 'semibold', color: '#1E293B', visible: true, align: 'left', customPrefix: 'An ' },
        { id: 'el_train', type: 'trainNumber', label: 'Zugnummer', x: 53, y: 47, width: 22, height: 9, fontSize: 13, fontWeight: 'bold', color: '#0F172A', visible: true, align: 'left' },
        { id: 'el_coach', type: 'coach', label: 'Wagen', x: 5, y: 58, width: 22, height: 8, fontSize: 11, fontWeight: 'normal', color: '#334155', visible: true, align: 'left', customPrefix: 'Wg. ' },
        { id: 'el_seat', type: 'seat', label: 'Sitzplatz', x: 29, y: 58, width: 28, height: 8, fontSize: 11, fontWeight: 'normal', color: '#334155', visible: true, align: 'left', customPrefix: 'Pl. ' },
        { id: 'el_price', type: 'price', label: 'Preis', x: 5, y: 69, width: 35, height: 12, fontSize: 18, fontWeight: 'bold', color: '#0F172A', visible: true, align: 'left' },
        { id: 'el_notes', type: 'notes', label: 'Hinweise', x: 5, y: 82, width: 58, height: 10, fontSize: 10, fontWeight: 'normal', color: '#475569', visible: true, align: 'left' },
        { id: 'el_qr', type: 'qrCode', label: 'QR-Code', x: 70, y: 56, width: 24, height: 28, fontSize: 10, fontWeight: 'normal', color: '#0F172A', visible: true, align: 'center' },
        { id: 'el_bar', type: 'barcode', label: 'Barcode', x: 5, y: 90, width: 60, height: 7, fontSize: 9, fontWeight: 'normal', color: '#0F172A', visible: true, align: 'left' },
        { id: 'el_foot', type: 'footer', label: 'Fußzeile', x: 67, y: 90, width: 28, height: 7, fontSize: 9, fontWeight: 'normal', color: '#64748B', visible: true, align: 'right', customText: 'Gute Reise · Station OS' },
      ],
    },
    {
      id: 'tpl_thermal_80mm',
      name: 'Thermobon 80mm Schalterdruck',
      paperFormat: 'thermal-80mm',
      widthMm: 80,
      heightMm: 160,
      backgroundColor: '#FFFFFF',
      accentColor: '#0F172A',
      isDefault: false,
      createdBy: uid,
      elements: [
        { id: 't_logo', type: 'logo', label: 'Logo', x: 6, y: 3, width: 22, height: 8, fontSize: 13, fontWeight: 'bold', color: '#0F172A', visible: true, align: 'left' },
        { id: 't_op', type: 'operatorName', label: 'Betreibername', x: 30, y: 4, width: 64, height: 7, fontSize: 11, fontWeight: 'bold', color: '#0F172A', visible: true, align: 'right' },
        { id: 't_tno', type: 'ticketNumber', label: 'Ticketnummer', x: 6, y: 12, width: 88, height: 6, fontSize: 10, fontWeight: 'semibold', color: '#1E293B', visible: true, align: 'left', customPrefix: 'Nr. ' },
        { id: 't_cls', type: 'travelClass', label: 'Reiseklasse', x: 6, y: 19, width: 44, height: 6, fontSize: 11, fontWeight: 'bold', color: '#0F172A', visible: true, align: 'left' },
        { id: 't_date', type: 'travelDate', label: 'Reisedatum', x: 52, y: 19, width: 42, height: 6, fontSize: 10, fontWeight: 'normal', color: '#0F172A', visible: true, align: 'right' },
        { id: 't_orig', type: 'origin', label: 'Startbahnhof', x: 6, y: 27, width: 88, height: 7, fontSize: 13, fontWeight: 'bold', color: '#0F172A', visible: true, align: 'left', customPrefix: 'VON: ' },
        { id: 't_dest', type: 'destination', label: 'Zielbahnhof', x: 6, y: 35, width: 88, height: 7, fontSize: 13, fontWeight: 'bold', color: '#0F172A', visible: true, align: 'left', customPrefix: 'NACH: ' },
        { id: 't_dep', type: 'departureTime', label: 'Abfahrtszeit', x: 6, y: 44, width: 42, height: 6, fontSize: 11, fontWeight: 'semibold', color: '#0F172A', visible: true, align: 'left', customPrefix: 'Ab: ' },
        { id: 't_trn', type: 'trainNumber', label: 'Zugnummer', x: 50, y: 44, width: 44, height: 6, fontSize: 11, fontWeight: 'bold', color: '#0F172A', visible: true, align: 'right' },
        { id: 't_coach', type: 'coach', label: 'Wagen', x: 6, y: 51, width: 42, height: 5, fontSize: 10, fontWeight: 'normal', color: '#334155', visible: true, align: 'left', customPrefix: 'Wg. ' },
        { id: 't_seat', type: 'seat', label: 'Sitzplatz', x: 50, y: 51, width: 44, height: 5, fontSize: 10, fontWeight: 'normal', color: '#334155', visible: true, align: 'right', customPrefix: 'Pl. ' },
        { id: 't_price', type: 'price', label: 'Preis', x: 6, y: 58, width: 88, height: 8, fontSize: 16, fontWeight: 'bold', color: '#0F172A', visible: true, align: 'left' },
        { id: 't_qr', type: 'qrCode', label: 'QR-Code', x: 25, y: 68, width: 50, height: 22, fontSize: 9, fontWeight: 'normal', color: '#0F172A', visible: true, align: 'center' },
        { id: 't_foot', type: 'footer', label: 'Fußzeile', x: 6, y: 92, width: 88, height: 5, fontSize: 8, fontWeight: 'normal', color: '#475569', visible: true, align: 'center', customText: 'Beförderungsbedingungen gelten' },
      ],
    },
  ];
}

export function buildDefaultPrinters(uid: string): Omit<PrinterProfile, 'updatedAt'>[] {
  return [
    {
      id: 'printer_bt_default',
      name: 'Bluetooth-Thermodrucker',
      connectionType: 'bluetooth',
      paperFormat: 'thermal-80mm',
      dpi: 203,
      quality: 'standard',
      isDefault: true,
      updatedBy: uid,
    },
  ];
}
