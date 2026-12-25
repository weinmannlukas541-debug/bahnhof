import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import type { TicketElement, TicketSale, TicketTemplate } from '../types/station';

export function resolveElementDisplayText(
  el: TicketElement,
  ticket: Partial<TicketSale>
): string {
  const prefix = el.customPrefix ?? '';
  if (el.customText && el.type === 'footer') {
    return `${prefix}${el.customText}`;
  }

  switch (el.type) {
    case 'logo':
      return el.customText || 'DB';
    case 'image':
      return '';
    case 'operatorName':
      return `${prefix}${ticket.operatorName || 'DB Fernverkehr AG'}`;
    case 'origin':
      return `${prefix}${ticket.origin || 'Stuttgart Hbf'}`;
    case 'destination':
      return `${prefix}${ticket.destination || 'München Hbf'}`;
    case 'departureTime':
      return `${prefix}${ticket.departureTime || '14:32'} Uhr`;
    case 'arrivalTime':
      return `${prefix}${ticket.arrivalTime || '16:45'} Uhr`;
    case 'trainNumber':
      return `${prefix}${ticket.trainNumber || 'ICE 597'}`;
    case 'coach':
      return `${prefix}${ticket.coach || '24'}`;
    case 'seat':
      return `${prefix}${ticket.seat || '62 (Fenster)'}`;
    case 'price': {
      const eur = ((ticket.priceCents ?? 4990) / 100).toFixed(2).replace('.', ',');
      return `${prefix}${eur} EUR`;
    }
    case 'travelDate':
      return `${prefix}${ticket.travelDate || new Date().toISOString().slice(0, 10)}`;
    case 'ticketNumber':
      return `${prefix}${ticket.ticketNumber || 'DB-2026-000001'}`;
    case 'travelClass': {
      const cls = ticket.travelClass || '2. Klasse';
      const kind = ticket.ticketType || 'Flexpreis';
      return `${prefix}${cls} · ${kind}`;
    }
    case 'notes': {
      const pax = `${ticket.adults ?? 1} Erw.${(ticket.children ?? 0) > 0 ? `, ${ticket.children} Kind.` : ''}`;
      const bind = ticket.trainBinding ? 'Zugbindung' : 'Freie Zugwahl';
      const extra = ticket.notes ? ` · ${ticket.notes}` : '';
      return `${prefix}${ticket.tripType || 'Einfache Fahrt'} · ${pax} · ${bind}${extra}`;
    }
    case 'footer':
      return `${prefix}${el.customText || 'Gute Reise · Station OS'}`;
    case 'qrCode':
    case 'barcode':
      return ticket.ticketNumber || 'DB-2026-000001';
  }
}

export async function generateQrDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    width: 480,
    margin: 1,
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });
}

export function generateBarcodeDataUrl(code: string): string {
  const canvas = document.createElement('canvas');
  try {
    JsBarcode(canvas, code || 'DB-2026-000001', {
      format: 'CODE128',
      width: 3,
      height: 84,
      displayValue: false,
      margin: 0,
      background: '#FFFFFF',
      lineColor: '#0F172A',
    });
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

export function buildTicketQrPayload(ticket: Partial<TicketSale>): string {
  return JSON.stringify({
    nr: ticket.ticketNumber || 'DB-2026-000001',
    von: ticket.origin || '',
    nach: ticket.destination || '',
    datum: ticket.travelDate || '',
    ab: ticket.departureTime || '',
    zug: ticket.trainNumber || '',
    kl: ticket.travelClass || '2. Klasse',
    status: ticket.status || 'active',
  });
}

// ---------------- VORLAGEN-RENDERING FÜR THERMODRUCK (ESC/POS RASTER) ----------------

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawContainedOrCoveredImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  fit: 'contain' | 'cover',
  align: 'left' | 'center' | 'right' = 'center'
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih || bw <= 0 || bh <= 0) return;

  if (fit === 'cover') {
    const scale = Math.max(bw / iw, bh / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = bx + (bw - dw) / 2;
    const dy = by + (bh - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
    return;
  }

  const scale = Math.min(bw / iw, bh / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const dx =
    align === 'left' ? bx : align === 'right' ? bx + bw - dw : bx + (bw - dw) / 2;
  const dy = by + (bh - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const result: string[] = [];
  const paragraphs = text.split('\n');

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      result.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) result.push(current);
        if (ctx.measureText(word).width <= maxWidth) {
          current = word;
        } else {
          // Break very long token character by character
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              result.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) result.push(current);
  }
  return result;
}

export async function renderTicketTemplateToCanvas(
  template: TicketTemplate,
  ticket: Partial<TicketSale>,
  targetWidthOverride?: number
): Promise<HTMLCanvasElement> {
  const is58mm = template.paperFormat === 'thermal-58mm' || template.widthMm <= 62;
  const targetWidth = targetWidthOverride ?? (is58mm ? 384 : 576);

  const baseWidthPx = Math.max(80, (template.widthMm || 80) * 3.1);
  const baseHeightPx = Math.max(80, (template.heightMm || 160) * 3.1);
  const renderScale = targetWidth / baseWidthPx;
  const targetHeight = Math.max(64, Math.round(baseHeightPx * renderScale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas-Rendering wird von diesem Browser nicht unterstützt.');
  }

  // Hintergrund & Außenrahmen passend zur Vorlage
  ctx.fillStyle = template.backgroundColor || '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);

  const borderPx = Math.max(2, Math.round(2 * renderScale));
  ctx.strokeStyle = template.accentColor || '#0F172A';
  ctx.lineWidth = borderPx;
  ctx.strokeRect(
    borderPx / 2,
    borderPx / 2,
    targetWidth - borderPx,
    targetHeight - borderPx
  );

  // QR-Code & Barcode einmalig vorbereiten
  const qrPayload = buildTicketQrPayload(ticket);
  const ticketNum = ticket.ticketNumber || 'DB-2026-000001';
  const hasQr = template.elements.some((e) => e.visible && e.type === 'qrCode');
  const hasBar = template.elements.some((e) => e.visible && e.type === 'barcode');

  const [qrImg, barImg] = await Promise.all([
    hasQr ? generateQrDataUrl(qrPayload).then(loadImage) : Promise.resolve(null),
    hasBar ? loadImage(generateBarcodeDataUrl(ticketNum)) : Promise.resolve(null),
  ]);

  // Externe/hochgeladene Bilder der sichtbaren Elemente vorladen
  const imageCache = new Map<string, HTMLImageElement | null>();
  await Promise.all(
    template.elements
      .filter((e) => e.visible && e.imageUrl)
      .map(async (e) => {
        if (e.imageUrl && !imageCache.has(e.imageUrl)) {
          imageCache.set(e.imageUrl, await loadImage(e.imageUrl));
        }
      })
  );

  for (const el of template.elements) {
    if (!el.visible) continue;

    const bx = (el.x / 100) * targetWidth;
    const by = (el.y / 100) * targetHeight;
    const bw = (el.width / 100) * targetWidth;
    const bh = (el.height / 100) * targetHeight;

    ctx.save();
    ctx.beginPath();
    ctx.rect(bx, by, bw, bh);
    ctx.clip();

    if (el.backgroundColor && el.backgroundColor !== 'transparent') {
      ctx.fillStyle = el.backgroundColor;
      ctx.fillRect(bx, by, bw, bh);
    }

    const padX = 4 * renderScale;
    const padY = 2 * renderScale;
    const innerX = bx + padX;
    const innerY = by + padY;
    const innerW = Math.max(4, bw - padX * 2);
    const innerH = Math.max(4, bh - padY * 2);

    if (el.type === 'qrCode') {
      if (qrImg) {
        drawContainedOrCoveredImage(ctx, qrImg, innerX, innerY, innerW, innerH, 'contain', 'center');
      }
      ctx.restore();
      continue;
    }

    if (el.type === 'barcode') {
      if (barImg) {
        drawContainedOrCoveredImage(ctx, barImg, innerX, innerY, innerW, innerH, 'contain', 'left');
      }
      ctx.restore();
      continue;
    }

    if (el.type === 'image') {
      const customImg = el.imageUrl ? imageCache.get(el.imageUrl) : null;
      if (customImg) {
        drawContainedOrCoveredImage(
          ctx,
          customImg,
          innerX,
          innerY,
          innerW,
          innerH,
          el.objectFit || 'contain',
          el.align || 'center'
        );
      }
      ctx.restore();
      continue;
    }

    if (el.type === 'logo') {
      const logoImg = el.imageUrl ? imageCache.get(el.imageUrl) : null;
      if (logoImg) {
        drawContainedOrCoveredImage(
          ctx,
          logoImg,
          innerX,
          innerY,
          innerW,
          innerH,
          el.objectFit || 'contain',
          el.align || 'left'
        );
      } else {
        const fontPx = Math.max(8, el.fontSize) * renderScale;
        ctx.font = `800 ${fontPx}px "Inter", "Segoe UI", Arial, sans-serif`;
        const text = resolveElementDisplayText(el, ticket);
        const textW = ctx.measureText(text).width;
        const badgePadX = 6 * renderScale;
        const badgeW = Math.min(innerW, textW + badgePadX * 2);
        const badgeH = Math.min(innerH, fontPx * 1.35);
        const badgeX =
          el.align === 'right'
            ? innerX + innerW - badgeW
            : el.align === 'center'
              ? innerX + (innerW - badgeW) / 2
              : innerX;
        const badgeY = innerY + Math.max(0, (innerH - badgeH) / 2);

        const accent = template.accentColor || el.color || '#0F172A';
        ctx.strokeStyle = accent;
        ctx.lineWidth = Math.max(1.5, 2 * renderScale);
        drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 3 * renderScale);
        ctx.stroke();

        ctx.fillStyle = accent;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, badgeX + badgeW / 2, badgeY + badgeH / 2 + renderScale * 0.5);
      }
      ctx.restore();
      continue;
    }

    // Text-Elemente
    const fontWeight = el.fontWeight === 'bold' ? 700 : el.fontWeight === 'semibold' ? 600 : 400;
    const fontPx = Math.max(8, el.fontSize) * renderScale;
    ctx.font = `${fontWeight} ${fontPx}px "Inter", "Segoe UI", Arial, sans-serif`;
    ctx.fillStyle = el.color || '#0F172A';
    ctx.textBaseline = 'top';
    ctx.textAlign = el.align || 'left';

    const displayText = resolveElementDisplayText(el, ticket);
    const lines = wrapLines(ctx, displayText, innerW);
    const lineHeight = fontPx * 1.25;
    const anchorX =
      el.align === 'right'
        ? innerX + innerW
        : el.align === 'center'
          ? innerX + innerW / 2
          : innerX;

    lines.forEach((line, idx) => {
      const ly = innerY + idx * lineHeight;
      if (ly < by + bh) {
        ctx.fillText(line, anchorX, ly);
      }
    });

    ctx.restore();
  }

  return canvas;
}

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function canvasToEscPosRasterBytes(canvas: HTMLCanvasElement): Uint8Array {
  const width = canvas.width;
  const height = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas-Kontext nicht verfügbar.');

  const imageData = ctx.getImageData(0, 0, width, height).data;
  const bytesPerRow = Math.ceil(width / 8);
  const bandHeight = 32;

  const chunks: Uint8Array[] = [];
  // ESC @ (Reset) + ESC a 1 (Center)
  chunks.push(new Uint8Array([0x1b, 0x40, 0x1b, 0x61, 0x01]));

  for (let startY = 0; startY < height; startY += bandHeight) {
    const rows = Math.min(bandHeight, height - startY);
    const header = new Uint8Array([
      0x1d,
      0x76,
      0x30,
      0x00,
      bytesPerRow & 0xff,
      (bytesPerRow >> 8) & 0xff,
      rows & 0xff,
      (rows >> 8) & 0xff,
    ]);

    const bandData = new Uint8Array(bytesPerRow * rows);

    for (let ry = 0; ry < rows; ry++) {
      const y = startY + ry;
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const alpha = imageData[idx + 3] / 255;
        // Alpha gegen Weiß (255) mischen
        const r = imageData[idx] * alpha + 255 * (1 - alpha);
        const g = imageData[idx + 1] * alpha + 255 * (1 - alpha);
        const b = imageData[idx + 2] * alpha + 255 * (1 - alpha);
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;

        let isBlack: boolean;
        if (luma < 45) {
          isBlack = true;
        } else if (luma > 225) {
          isBlack = false;
        } else {
          // Geordnetes 4x4-Dithering für Fotos/Logos, während Text & QR scharf bleiben
          const threshold = ((BAYER_4X4[y & 3][x & 3] + 0.5) / 16) * 255;
          isBlack = luma < threshold;
        }

        if (isBlack) {
          bandData[ry * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
        }
      }
    }

    chunks.push(header, bandData);
  }

  // Papiervorschub + Teil-Schnitt
  chunks.push(new Uint8Array([0x1b, 0x64, 0x03, 0x1d, 0x56, 0x41, 0x10]));

  const totalLen = chunks.reduce((sum, arr) => sum + arr.length, 0);
  const combined = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of chunks) {
    combined.set(part, pos);
    pos += part.length;
  }
  return combined;
}

// ---------------- REINER BLUETOOTH-DRUCKER (WEB BLUETOOTH + ESC/POS) ----------------

export interface BluetoothPrinterSupport {
  supported: boolean;
  blockedByPolicy: boolean;
  reason: string;
}

export interface BluetoothConnectionState {
  connected: boolean;
  deviceName: string | null;
  writable: boolean;
}

interface DocumentWithPolicy extends Document {
  permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
  featurePolicy?: { allowsFeature?: (feature: string) => boolean };
}

interface BleCharacteristic {
  properties: { write?: boolean; writeWithoutResponse?: boolean };
  writeValue: (data: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
}

interface BleService {
  getCharacteristics: () => Promise<BleCharacteristic[]>;
}

interface BleDevice {
  name?: string;
  addEventListener?: (event: string, cb: () => void) => void;
  gatt?: {
    connected: boolean;
    connect: () => Promise<{
      getPrimaryServices: () => Promise<BleService[]>;
    }>;
    disconnect: () => void;
  };
}

let activeDevice: BleDevice | null = null;
let activeCharacteristic: BleCharacteristic | null = null;
const btListeners = new Set<(state: BluetoothConnectionState) => void>();

function notifyBtListeners() {
  const state = getBluetoothConnectionState();
  btListeners.forEach((cb) => cb(state));
}

export function getBluetoothConnectionState(): BluetoothConnectionState {
  const connected = Boolean(activeDevice?.gatt?.connected);
  return {
    connected,
    deviceName: connected ? activeDevice?.name || 'Bluetooth-Drucker' : null,
    writable: Boolean(connected && activeCharacteristic),
  };
}

export function subscribeBluetoothState(
  listener: (state: BluetoothConnectionState) => void
): () => void {
  btListeners.add(listener);
  listener(getBluetoothConnectionState());
  return () => {
    btListeners.delete(listener);
  };
}

export function checkWebBluetoothSupport(): BluetoothPrinterSupport {
  if (typeof navigator === 'undefined') {
    return {
      supported: false,
      blockedByPolicy: false,
      reason: 'Keine Browser-Umgebung erkannt.',
    };
  }
  const navWithBt = navigator as Navigator & { bluetooth?: unknown };
  if (!navWithBt.bluetooth) {
    return {
      supported: false,
      blockedByPolicy: false,
      reason:
        'Dieser Browser unterstützt kein Web Bluetooth. Bitte verwenden Sie Google Chrome oder Microsoft Edge.',
    };
  }

  if (typeof document !== 'undefined') {
    const doc = document as DocumentWithPolicy;
    const allowedByPermissions = doc.permissionsPolicy?.allowsFeature?.('bluetooth');
    const allowedByFeature = doc.featurePolicy?.allowsFeature?.('bluetooth');
    if (allowedByPermissions === false || allowedByFeature === false) {
      return {
        supported: false,
        blockedByPolicy: true,
        reason:
          'Web Bluetooth ist in dieser eingebetteten Vorschau durch den Browser blockiert. Öffnen Sie Station OS in einem eigenen Tab, um den Bluetooth-Drucker zu verbinden.',
      };
    }
  }

  return {
    supported: true,
    blockedByPolicy: false,
    reason: 'Bluetooth-Druckerschnittstelle bereit.',
  };
}

export async function connectBluetoothPrinter(): Promise<{
  deviceName: string;
  writable: boolean;
  message: string;
}> {
  const support = checkWebBluetoothSupport();
  if (!support.supported) {
    throw new Error(support.reason);
  }

  const navWithBt = navigator as Navigator & {
    bluetooth: {
      requestDevice: (options: Record<string, unknown>) => Promise<BleDevice>;
    };
  };

  try {
    const device = await navWithBt.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: [
        '000018f0-0000-1000-8000-00805f9b34fb',
        '49535343-fe7d-4ae5-8fa9-9fafd205e455',
        'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
        '0000ae30-0000-1000-8000-00805f9b34fb',
      ],
    });

    activeDevice = device;
    activeCharacteristic = null;

    device.addEventListener?.('gattserverdisconnected', () => {
      activeCharacteristic = null;
      notifyBtListeners();
    });

    if (device.gatt) {
      const server = await device.gatt.connect();
      try {
        const services = await server.getPrimaryServices();
        for (const svc of services) {
          const chars = await svc.getCharacteristics();
          const found = chars.find(
            (c) => c.properties.writeWithoutResponse || c.properties.write
          );
          if (found) {
            activeCharacteristic = found;
            break;
          }
        }
      } catch {
        // Manche Geräte melden ohne aktiven Print-Service nur die Verbindung
      }
    }

    notifyBtListeners();
    const deviceName = device.name || 'Bluetooth-Drucker';
    return {
      deviceName,
      writable: Boolean(activeCharacteristic),
      message: activeCharacteristic
        ? `Bluetooth-Drucker „${deviceName}“ verbunden und druckbereit.`
        : `Bluetooth-Drucker „${deviceName}“ verbunden.`,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const errName = err instanceof Error ? err.name : '';

    if (
      errName === 'SecurityError' ||
      rawMsg.toLowerCase().includes('permissions policy') ||
      rawMsg.toLowerCase().includes('disallowed')
    ) {
      throw new Error(
        'Web Bluetooth wird in dieser eingebetteten Vorschau blockiert. Bitte öffnen Sie Station OS über „In neuem Tab öffnen“.'
      );
    }

    if (errName === 'NotFoundError') {
      throw new Error('Bluetooth-Auswahl abgebrochen.');
    }

    throw new Error(rawMsg || 'Bluetooth-Verbindung fehlgeschlagen.');
  }
}

export function disconnectBluetoothPrinter(): void {
  try {
    if (activeDevice?.gatt?.connected) {
      activeDevice.gatt.disconnect();
    }
  } catch {
    // Ignore disconnect errors
  }
  activeDevice = null;
  activeCharacteristic = null;
  notifyBtListeners();
}

export function buildEscPosPayload(ticket: Partial<TicketSale>): Uint8Array {
  const encoder = new TextEncoder();
  const eur = ((ticket.priceCents ?? 0) / 100).toFixed(2).replace('.', ',');
  const lines = [
    '\x1B\x40',
    '\x1B\x61\x01',
    `${ticket.operatorName || 'DB FERNVERKEHR AG'}\n`,
    `FAHRKARTE ${(ticket.travelClass || '2. KLASSE').toUpperCase()}\n`,
    '--------------------------------\n',
    '\x1B\x61\x00',
    `Nr:    ${ticket.ticketNumber || 'STATION-OS'}\n`,
    `Von:   ${ticket.origin || '-'}\n`,
    `Nach:  ${ticket.destination || '-'}\n`,
    `Datum: ${ticket.travelDate || '-'}  Ab: ${ticket.departureTime || '-'}\n`,
    `Zug:   ${ticket.trainNumber || '-'}  Wg:${ticket.coach || '-'} Pl:${ticket.seat || '-'}\n`,
    `Tarif: ${ticket.ticketType || '-'} (${ticket.tripType || 'Einfache Fahrt'})\n`,
    `Preis: ${eur} EUR\n`,
    '--------------------------------\n',
    'Gute Reise · Station OS\n\n\n',
    '\x1D\x56\x41\x10',
  ];
  return encoder.encode(lines.join(''));
}

async function writeBleChunk(char: BleCharacteristic, data: Uint8Array): Promise<void> {
  if (char.properties.writeWithoutResponse && char.writeValueWithoutResponse) {
    await char.writeValueWithoutResponse(data as BufferSource);
  } else {
    await char.writeValue(data as BufferSource);
  }
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function printTicketViaBluetooth(
  ticket: Partial<TicketSale>,
  template?: TicketTemplate
): Promise<string> {
  if (!activeDevice?.gatt?.connected) {
    await connectBluetoothPrinter();
  }

  if (!activeDevice?.gatt?.connected) {
    throw new Error('Kein Bluetooth-Drucker verbunden.');
  }

  const deviceName = activeDevice.name || 'Bluetooth-Drucker';
  if (!activeCharacteristic) {
    throw new Error(
      `„${deviceName}“ ist verbunden, stellt aber keinen beschreibbaren ESC/POS-Druckkanal bereit.`
    );
  }

  let bytes: Uint8Array;
  if (template) {
    const canvas = await renderTicketTemplateToCanvas(template, ticket);
    bytes = canvasToEscPosRasterBytes(canvas);
  } else {
    bytes = buildEscPosPayload(ticket);
  }

  let chunkSize = 100;
  let offset = 0;
  while (offset < bytes.length) {
    const chunk = bytes.slice(offset, offset + chunkSize);
    try {
      await writeBleChunk(activeCharacteristic, chunk);
      offset += chunk.length;
      if (offset < bytes.length) {
        await delayMs(12);
      }
    } catch (err) {
      // Manche älteren BLE-Chips akzeptieren maximal 20-Byte-GATT-Pakete
      if (chunkSize > 20) {
        chunkSize = 20;
      } else {
        throw err;
      }
    }
  }

  return deviceName;
}

// ---------------- NORMALER DRUCKER (DIN A4 SYSTEMDRUCKDIALOG) ----------------

export type PrintMode = 'a4-printer' | 'bluetooth';
export type A4Orientation = 'portrait' | 'landscape';

const PRINT_MODE_KEY = 'station_os_print_mode';
const A4_ORIENTATION_KEY = 'station_os_a4_orientation';
const modeListeners = new Set<(mode: PrintMode) => void>();

export function getSavedPrintMode(): PrintMode {
  try {
    const val = localStorage.getItem(PRINT_MODE_KEY);
    if (val === 'bluetooth' || val === 'a4-printer') return val;
  } catch {
    // Ignore storage errors
  }
  return 'a4-printer';
}

export function setSavedPrintMode(mode: PrintMode): void {
  try {
    localStorage.setItem(PRINT_MODE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
  modeListeners.forEach((cb) => cb(mode));
}

export function subscribePrintMode(listener: (mode: PrintMode) => void): () => void {
  modeListeners.add(listener);
  listener(getSavedPrintMode());
  return () => {
    modeListeners.delete(listener);
  };
}

export function getSavedA4Orientation(): A4Orientation {
  try {
    const val = localStorage.getItem(A4_ORIENTATION_KEY);
    if (val === 'portrait' || val === 'landscape') return val;
  } catch {
    // Ignore storage errors
  }
  return 'portrait';
}

export function setSavedA4Orientation(orientation: A4Orientation): void {
  try {
    localStorage.setItem(A4_ORIENTATION_KEY, orientation);
  } catch {
    // Ignore storage errors
  }
}

export async function printTicketViaA4Printer(
  ticket: Partial<TicketSale>,
  template: TicketTemplate,
  orientation: A4Orientation = getSavedA4Orientation()
): Promise<void> {
  // High-resolution render matching the exact designer layout (incl. logos, images, QR, barcode)
  const targetWidthPx = Math.min(2200, Math.max(1200, Math.round((template.widthMm || 210) * 8)));
  const canvas = await renderTicketTemplateToCanvas(template, ticket, targetWidthPx);
  const dataUrl = canvas.toDataURL('image/png');

  const isLandscape = orientation === 'landscape';
  const pageMaxW = isLandscape ? 277 : 190; // mm inside 10mm margins
  const pageMaxH = isLandscape ? 190 : 277;
  const rawW = template.widthMm || 210;
  const rawH = template.heightMm || 148;
  const fitScale = Math.min(1, pageMaxW / rawW, pageMaxH / rawH);
  const printW = Math.round(rawW * fitScale * 10) / 10;
  const printH = Math.round(rawH * fitScale * 10) / 10;

  return new Promise((resolve, reject) => {
    try {
      const iframe = document.createElement('iframe');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (!doc || !iframe.contentWindow) {
        iframe.remove();
        reject(new Error('Druckvorschau konnte im Browser nicht geöffnet werden.'));
        return;
      }

      const safeTitle = (ticket.ticketNumber || 'Fahrkarte').replace(/[<>"'&]/g, '');
      const html = `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle} – DIN A4 Druck</title>
  <style>
    @page {
      size: A4 ${isLandscape ? 'landscape' : 'portrait'};
      margin: 10mm;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      width: 100%;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      padding-top: 2mm;
    }
    img {
      width: ${printW}mm;
      height: ${printH}mm;
      display: block;
      object-fit: contain;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <img id="ticket-img" src="${dataUrl}" alt="${safeTitle}" />
  </div>
</body>
</html>`;

      doc.open();
      doc.write(html);
      doc.close();

      const img = doc.getElementById('ticket-img') as HTMLImageElement | null;
      const triggerPrint = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          resolve();
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Druckdialog fehlgeschlagen.'));
        } finally {
          setTimeout(() => {
            iframe.remove();
          }, 1500);
        }
      };

      if (img && !img.complete) {
        img.onload = () => setTimeout(triggerPrint, 80);
        img.onerror = () => {
          iframe.remove();
          reject(new Error('Fahrkartengrafik konnte nicht für den A4-Druck geladen werden.'));
        };
      } else {
        setTimeout(triggerPrint, 80);
      }
    } catch (err) {
      reject(err instanceof Error ? err : new Error('A4-Druck fehlgeschlagen.'));
    }
  });
}
