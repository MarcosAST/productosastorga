import { Ticket } from '../types/business';
import { formatCurrency, formatDateShort } from './formatters';
import { getTicketPaymentSummary } from './paymentHelpers';
import {
  getTicketItemBadgeLabel,
  getTicketItemTipo,
  getTicketSummary,
} from './ticketAdjustments';
import {
  applyUnsharpMask,
  BUSINESS_BRANDING,
  drawCrispImage,
  getTrimmedLogoCanvas,
  resolveLogoDataUrl,
  ThermalLogoEnhanceOptions,
} from './ticketShare';
import { THERMAL_LOGO_PATH } from './themeManager';

/**
 * Direct Web Bluetooth ESC/POS thermal printing utility for 58mm portable printers
 * (384 dots width / 32 Font-A columns).
 */

interface WebBluetoothCharacteristic {
  uuid: string;
  properties: {
    write: boolean;
    writeWithoutResponse: boolean;
  };
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
  writeValueWithResponse?(value: BufferSource): Promise<void>;
}

interface WebBluetoothService {
  uuid: string;
  getCharacteristic(uuid: string): Promise<WebBluetoothCharacteristic>;
  getCharacteristics(): Promise<WebBluetoothCharacteristic[]>;
}

interface WebBluetoothServer {
  connected: boolean;
  connect(): Promise<WebBluetoothServer>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<WebBluetoothService>;
  getPrimaryServices(): Promise<WebBluetoothService[]>;
}

interface WebBluetoothDevice {
  id: string;
  name?: string;
  gatt?: WebBluetoothServer;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

interface NavigatorWithBluetooth extends Navigator {
  bluetooth?: {
    requestDevice(options: {
      acceptAllDevices?: boolean;
      filters?: Array<{ namePrefix?: string; services?: string[] }>;
      optionalServices?: string[];
    }): Promise<WebBluetoothDevice>;
  };
}

const KNOWN_PRINTER_PROFILES: Array<{ service: string; characteristic: string }> = [
  // Generic Chinese 58mm BLE printers (MTP-2, GOOJPRT, Xprinter, POS-58)
  {
    service: '000018f0-0000-1000-8000-00805f9b34fb',
    characteristic: '00002af1-0000-1000-8000-00805f9b34fb',
  },
  // Star / Rongta / Zjiang / Cashino / PT-210
  {
    service: 'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    characteristic: 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
  },
  // ISSC / Microchip transparent UART
  {
    service: '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    characteristic: '49535343-8841-43f4-a8d4-ecbe34729bb3',
  },
  // Common 0xFF00 printer service
  {
    service: '0000ff00-0000-1000-8000-00805f9b34fb',
    characteristic: '0000ff02-0000-1000-8000-00805f9b34fb',
  },
  // HM-10 / transparent BLE UART
  {
    service: '0000ffe0-0000-1000-8000-00805f9b34fb',
    characteristic: '0000ffe1-0000-1000-8000-00805f9b34fb',
  },
  // Nordic UART Service
  {
    service: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
    characteristic: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
  },
  // Alternate 0xAE30 / 0x18F1 thermal profiles
  {
    service: '0000ae30-0000-1000-8000-00805f9b34fb',
    characteristic: '0000ae01-0000-1000-8000-00805f9b34fb',
  },
];

const OPTIONAL_PRINTER_SERVICES = Array.from(
  new Set([
    ...KNOWN_PRINTER_PROFILES.map((p) => p.service),
    '00001800-0000-1000-8000-00805f9b34fb',
    '00001801-0000-1000-8000-00805f9b34fb',
    '0000180a-0000-1000-8000-00805f9b34fb',
  ])
);

const PAPER_COLS = 32; // Standard 58mm Font-A line width

let activeDevice: WebBluetoothDevice | null = null;
let activeCharacteristic: WebBluetoothCharacteristic | null = null;
let activeDisconnectHandler: (() => void) | null = null;

const stateListeners = new Set<(printerName: string | null) => void>();

function notifyListeners(): void {
  const name = getConnectedBluetoothPrinterName();
  stateListeners.forEach((fn) => fn(name));
}

export function isBluetoothPrintSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as NavigatorWithBluetooth;
  return Boolean(nav.bluetooth && typeof nav.bluetooth.requestDevice === 'function');
}

export function isAppleWebKitOrSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator as any).maxTouchPoints > 1);
  const isMacSafari =
    /Safari/i.test(ua) &&
    !/Chrome|CriOS|Chromium|Edg|EdgiOS|OPR|FxiOS|Bluefy/i.test(ua);
  return (isIOS && !/Bluefy/i.test(ua)) || isMacSafari;
}

export function getConnectedBluetoothPrinterName(): string | null {
  if (!activeDevice) return null;
  if (activeDevice.gatt && activeDevice.gatt.connected) {
    return activeDevice.name || 'Impresora Bluetooth';
  }
  return activeDevice.name ? `${activeDevice.name} (en espera)` : null;
}

export function hasSelectedBluetoothPrinter(): boolean {
  return Boolean(activeDevice);
}

export function subscribeBluetoothPrinterState(
  listener: (printerName: string | null) => void
): () => void {
  stateListeners.add(listener);
  return () => {
    stateListeners.delete(listener);
  };
}

export function disconnectBluetoothPrinter(): void {
  if (activeDevice && activeDisconnectHandler) {
    try {
      activeDevice.removeEventListener('gattserverdisconnected', activeDisconnectHandler);
    } catch {
      // ignore
    }
  }
  if (activeDevice?.gatt?.connected) {
    try {
      activeDevice.gatt.disconnect();
    } catch {
      // ignore
    }
  }
  activeDevice = null;
  activeCharacteristic = null;
  activeDisconnectHandler = null;
  notifyListeners();
}

async function resolveWritableCharacteristic(
  device: WebBluetoothDevice
): Promise<WebBluetoothCharacteristic> {
  if (!device.gatt) {
    throw new Error('La impresora seleccionada no soporta conexión GATT Bluetooth BLE.');
  }
  const server = device.gatt.connected ? device.gatt : await device.gatt.connect();

  // 1. Try known 58mm thermal printer profiles first
  for (const profile of KNOWN_PRINTER_PROFILES) {
    try {
      const service = await server.getPrimaryService(profile.service);
      const char = await service.getCharacteristic(profile.characteristic);
      if (char && (char.properties.writeWithoutResponse || char.properties.write)) {
        return char;
      }
    } catch {
      // Service or characteristic not present on this device; continue searching
    }
  }

  // 2. Fallback: inspect all advertised primary services for a writable characteristic
  try {
    const services = await server.getPrimaryServices();
    for (const service of services) {
      try {
        const chars = await service.getCharacteristics();
        const writableNoResp = chars.find((c) => c.properties.writeWithoutResponse);
        if (writableNoResp) return writableNoResp;
        const writable = chars.find((c) => c.properties.write);
        if (writable) return writable;
      } catch {
        // ignore unreadable service
      }
    }
  } catch {
    // ignore primary service enumeration failure
  }

  throw new Error(
    'No se encontró un canal de impresión BLE compatible en este dispositivo. Si tu impresora es Bluetooth clásico (solo SPP), usa "Térmica 58mm".'
  );
}

export async function connectBluetoothPrinter(forceNewSelection = false): Promise<string> {
  if (!isBluetoothPrintSupported()) {
    throw new Error(
      isAppleWebKitOrSafari()
        ? 'Apple Safari no incluye Web Bluetooth en su motor. Usa las opciones 58mm para Safari o abre la app en Bluefy (iPhone/iPad) o Chrome/Edge (Android/Mac).'
        : 'Este navegador no soporta Web Bluetooth directo. Usa Chrome o Edge, o utiliza "Térmica 58mm".'
    );
  }

  if (forceNewSelection) {
    disconnectBluetoothPrinter();
  }

  const nav = navigator as NavigatorWithBluetooth;
  if (!activeDevice) {
    const device = await nav.bluetooth!.requestDevice({
      acceptAllDevices: true,
      optionalServices: OPTIONAL_PRINTER_SERVICES,
    });
    activeDevice = device;
    activeDisconnectHandler = () => {
      activeCharacteristic = null;
      notifyListeners();
    };
    device.addEventListener('gattserverdisconnected', activeDisconnectHandler);
  }

  if (!activeDevice.gatt?.connected || !activeCharacteristic) {
    activeCharacteristic = await resolveWritableCharacteristic(activeDevice);
  }

  notifyListeners();
  return activeDevice.name || 'Impresora Bluetooth';
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function writeBleChunk(
  char: WebBluetoothCharacteristic,
  chunk: Uint8Array
): Promise<void> {
  const copy = new Uint8Array(chunk.byteLength);
  copy.set(chunk);
  if (char.properties.writeWithoutResponse && typeof char.writeValueWithoutResponse === 'function') {
    await char.writeValueWithoutResponse(copy);
    return;
  }
  if (typeof char.writeValueWithResponse === 'function') {
    await char.writeValueWithResponse(copy);
    return;
  }
  await char.writeValue(copy);
}

async function sendEscPosBuffer(
  char: WebBluetoothCharacteristic,
  data: Uint8Array
): Promise<void> {
  let chunkSize = char.properties.writeWithoutResponse ? 100 : 20;
  let offset = 0;

  while (offset < data.length) {
    const slice = data.subarray(offset, Math.min(offset + chunkSize, data.length));
    try {
      await writeBleChunk(char, slice);
      offset += slice.length;
      await delay(chunkSize >= 100 ? 8 : chunkSize > 20 ? 10 : 6);
    } catch (err) {
      if (chunkSize > 60) {
        chunkSize = 60;
        continue;
      }
      if (chunkSize > 20) {
        // Retry with conservative 20-byte BLE minimum MTU
        chunkSize = 20;
        continue;
      }
      throw err;
    }
  }
}

// CP850 mapping for common Spanish & receipt symbols
const CP850_MAP: Record<string, number> = {
  'Ç': 0x80,
  'ü': 0x81,
  'é': 0x82,
  'â': 0x83,
  'ä': 0x84,
  'à': 0x85,
  'ç': 0x87,
  'ê': 0x88,
  'ë': 0x89,
  'è': 0x8a,
  'ï': 0x8b,
  'î': 0x8c,
  'ì': 0x8d,
  'Ä': 0x8e,
  'É': 0x90,
  'ô': 0x93,
  'ö': 0x94,
  'ò': 0x95,
  'û': 0x96,
  'ù': 0x97,
  'Ö': 0x99,
  'Ü': 0x9a,
  'á': 0xa0,
  'í': 0xa1,
  'ó': 0xa2,
  'ú': 0xa3,
  'ñ': 0xa4,
  'Ñ': 0xa5,
  'ª': 0xa6,
  'º': 0xa7,
  '¿': 0xa8,
  '¡': 0xad,
  'Á': 0xb5,
  'Â': 0xb6,
  'À': 0xb7,
  'Í': 0xd6,
  'Ó': 0xe0,
  'Ú': 0xe9,
  '°': 0xf8,
  '×': 0x78, // 'x'
  '·': 0x2d, // '-'
  '•': 0x2a, // '*'
  '—': 0x2d, // '-'
  '–': 0x2d, // '-'
  '−': 0x2d, // '-'
};

function sanitizePrintableText(text: string): string {
  return text
    .replace(/\r?\n/g, ' ')
    .replace(/\u00a0/g, ' ')
    .trim();
}

function encodeCp850(text: string): number[] {
  const bytes: number[] = [];
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code >= 0x20 && code <= 0x7e) {
      bytes.push(code);
    } else if (CP850_MAP[ch] !== undefined) {
      bytes.push(CP850_MAP[ch]);
    } else {
      // Strip diacritics fallback
      const plain = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (plain.length > 0 && plain.charCodeAt(0) >= 0x20 && plain.charCodeAt(0) <= 0x7e) {
        bytes.push(plain.charCodeAt(0));
      } else {
        bytes.push(0x20);
      }
    }
  }
  return bytes;
}

function wrapColumns(text: string, width = PAPER_COLS): string[] {
  const clean = sanitizePrintableText(text);
  if (!clean) return [''];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const w of words) {
    if (w.length > width) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < w.length; i += width) {
        lines.push(w.slice(i, i + width));
      }
      continue;
    }
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= width) {
      current = candidate;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatTwoColumns(left: string, right: string, width = PAPER_COLS): string {
  const l = sanitizePrintableText(left);
  const r = sanitizePrintableText(right);
  if (l.length + r.length + 1 <= width) {
    return `${l}${' '.repeat(width - l.length - r.length)}${r}`;
  }
  const maxLeft = Math.max(4, width - r.length - 1);
  const truncatedLeft = l.slice(0, maxLeft);
  const spaces = Math.max(1, width - truncatedLeft.length - r.length);
  return `${truncatedLeft}${' '.repeat(spaces)}${r}`;
}

function loadBitmapImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Convert logo image to crisp 1-bit thermal dots:
 * - Auto-trims outer empty margins so every dot carries real logo detail
 * - Applies a gentle 3x3 unsharp mask so outlines & lettering stay unbroken
 * - Uses clean sharp B/W threshold + despeckle for line-art/sketch logos
 * - Uses contrast-boosted Floyd-Steinberg dithering for color/photo logos
 */
function logoToMonoBits(
  img: HTMLImageElement,
  dw: number,
  dh: number,
  options?: ThermalLogoEnhanceOptions
): Uint8Array | null {
  const contrast = Math.max(105, Math.min(225, Math.round(options?.contrast ?? 208)));
  const mode = options?.mode ?? 'auto';
  const trimmed = getTrimmedLogoCanvas(img, 2);

  const logoCanvas = document.createElement('canvas');
  logoCanvas.width = dw;
  logoCanvas.height = dh;
  const logoCtx = logoCanvas.getContext('2d');
  if (!logoCtx) return null;
  logoCtx.fillStyle = '#FFFFFF';
  logoCtx.fillRect(0, 0, dw, dh);
  drawCrispImage(logoCtx, trimmed, 0, 0, dw, dh, 1);

  const logoRgba = logoCtx.getImageData(0, 0, dw, dh).data;
  const total = dw * dh;
  const rawGray = new Float32Array(total);
  let chromaticCount = 0;
  let nonWhiteCount = 0;

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const a = logoRgba[idx + 3] / 255;
    const r = 255 * (1 - a) + logoRgba[idx] * a;
    const g = 255 * (1 - a) + logoRgba[idx + 1] * a;
    const b = 255 * (1 - a) + logoRgba[idx + 2] * a;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    rawGray[i] = lum;
    if (lum < 238) {
      nonWhiteCount++;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      if (maxC - minC > 38) {
        chromaticCount++;
      }
    }
  }

  const logoGray = applyUnsharpMask(rawGray, dw, dh, 0.45);
  const isLineArt = nonWhiteCount === 0 || chromaticCount / nonWhiteCount < 0.08;
  const useSharp = mode === 'sharp' || (mode === 'auto' && isLineArt);
  const logoBits = new Uint8Array(total);

  if (useSharp) {
    // Crisp solid threshold preserves thin peanut grid lines, double borders & bold lettering
    for (let i = 0; i < total; i++) {
      logoBits[i] = logoGray[i] < contrast ? 1 : 0;
    }
    return logoBits;
  }

  // Photographic / colored logo: contrast-adjusted Floyd-Steinberg halftone dithering
  const bias = (210 - contrast) * 0.25;
  for (let i = 0; i < total; i++) {
    logoGray[i] =
      logoGray[i] >= 236 ? 255 : Math.max(0, Math.min(255, (logoGray[i] - bias) * 1.12));
  }
  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      const i = y * dw + x;
      const oldVal = logoGray[i];
      const newVal = oldVal < 165 ? 0 : 255;
      logoBits[i] = newVal === 0 ? 1 : 0;
      const err = oldVal - newVal;
      if (x + 1 < dw) logoGray[i + 1] += err * (7 / 16);
      if (y + 1 < dh) {
        if (x - 1 >= 0) logoGray[(y + 1) * dw + (x - 1)] += err * (3 / 16);
        logoGray[(y + 1) * dw + x] += err * (5 / 16);
        if (x + 1 < dw) logoGray[(y + 1) * dw + (x + 1)] += err * (1 / 16);
      }
    }
  }
  return logoBits;
}

/**
 * Encode a 1-bit bitmap into compact ESC/POS bands, trimming empty top/bottom
 * margins and replacing blank vertical runs (>= 8 dots) with fast ESC J feeds.
 */
function encodeMonoBitsToEscPos(
  bits: Uint8Array,
  width: number,
  height: number,
  bandHeight = 128
): number[] {
  const bytesPerRow = Math.ceil(width / 8);

  const rowHasInk = (y: number): boolean => {
    const base = y * width;
    for (let x = 0; x < width; x++) {
      if (bits[base + x]) return true;
    }
    return false;
  };

  let firstInk = -1;
  let lastInk = -1;
  for (let y = 0; y < height; y++) {
    if (rowHasInk(y)) {
      if (firstInk === -1) firstInk = y;
      lastInk = y;
    }
  }
  if (firstInk === -1) return [];

  const out: number[] = [0x1b, 0x61, 0x01]; // center alignment
  let y = firstInk;

  while (y <= lastInk) {
    // Skip runs of 8+ pure-white rows using fast hardware paper feed (ESC J n)
    let blankRun = 0;
    while (y + blankRun <= lastInk && !rowHasInk(y + blankRun)) {
      blankRun++;
    }
    if (blankRun >= 8) {
      let rem = blankRun;
      while (rem > 0) {
        const step = Math.min(255, rem);
        out.push(0x1b, 0x4a, step);
        rem -= step;
      }
      y += blankRun;
      continue;
    }

    // Collect inked band (stop early if a large blank gap appears)
    const maxEnd = Math.min(lastInk + 1, y + bandHeight);
    let bandEnd = y;
    while (bandEnd < maxEnd) {
      let gap = 0;
      while (bandEnd + gap < maxEnd && !rowHasInk(bandEnd + gap)) gap++;
      if (gap >= 8 && bandEnd > y) break;
      bandEnd += Math.max(1, gap);
    }
    const sliceH = bandEnd - y;
    out.push(
      0x1d,
      0x76,
      0x30,
      0x00,
      bytesPerRow & 0xff,
      (bytesPerRow >> 8) & 0xff,
      sliceH & 0xff,
      (sliceH >> 8) & 0xff
    );

    for (let dy = 0; dy < sliceH; dy++) {
      const rowOffset = (y + dy) * width;
      for (let bx = 0; bx < bytesPerRow; bx++) {
        let byte = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = bx * 8 + bit;
          if (x < width && bits[rowOffset + x]) {
            byte |= 1 << (7 - bit);
          }
        }
        out.push(byte);
      }
    }
    y = bandEnd;
  }

  return out;
}

/**
 * Classic, ultra-fast native ESC/POS 58mm ticket builder:
 * Prints the auto-trimmed sharpened logo as a compact 1-bit bitmap and all text
 * using the printer's razor-sharp native hardware fonts.
 */
export async function buildTicketEscPosBytes(
  ticket: Ticket,
  logoUrl = THERMAL_LOGO_PATH
): Promise<Uint8Array> {
  const bytes: number[] = [];
  const payment = getTicketPaymentSummary(ticket);
  const summary = getTicketSummary(ticket);
  const showClient = ticket.mostrarClienteEnTicket !== false;

  const setAlign = (align: 'left' | 'center' | 'right') => {
    bytes.push(0x1b, 0x61, align === 'center' ? 0x01 : align === 'right' ? 0x02 : 0x00);
  };
  const setBold = (on: boolean) => bytes.push(0x1b, 0x45, on ? 0x01 : 0x00);
  const setSize = (n: number) => bytes.push(0x1d, 0x21, n); // 0x00 normal, 0x01 2xH, 0x11 2xWH
  const pushLine = (text = '') => {
    bytes.push(...encodeCp850(text), 0x0a);
  };
  const pushDivider = () => pushLine('-'.repeat(PAPER_COLS));

  // Initialize printer & CP850
  bytes.push(0x1b, 0x40); // ESC @
  bytes.push(0x1b, 0x74, 0x02); // ESC t 2 (CP850)

  // 50/50 side-by-side header band (384 dots wide):
  // Left half = clear, bold auto-trimmed logo (~180 dots); Right half = contact lines matching native Font-A monospace
  const headerW = 384;
  const headerLogoImg =
    typeof document !== 'undefined' && logoUrl
      ? await (async () => {
          const resolvedSrc = await resolveLogoDataUrl(logoUrl);
          return (
            (await loadBitmapImage(resolvedSrc)) ||
            (resolvedSrc !== THERMAL_LOGO_PATH ? await loadBitmapImage(THERMAL_LOGO_PATH) : null)
          );
        })()
      : null;

  const rawContactLines = [
    BUSINESS_BRANDING.name,
    BUSINESS_BRANDING.location,
    `IG: ${BUSINESS_BRANDING.instagram}`,
    `Tel: ${BUSINESS_BRANDING.phone}`,
  ];

  if (headerLogoImg && headerLogoImg.naturalWidth > 0 && headerLogoImg.naturalHeight > 0) {
    const trimmed = getTrimmedLogoCanvas(headerLogoImg, 2);
    const maxLogoW = 180; // ~half of 384-dot 58mm printhead
    const maxLogoH = 140;
    const scale = Math.min(maxLogoW / trimmed.width, maxLogoH / trimmed.height);
    const dw = Math.max(24, Math.round(trimmed.width * scale));
    const dh = Math.max(24, Math.round(trimmed.height * scale));
    const gap = 8;
    const textX = dw + gap;
    const maxTextW = Math.max(80, headerW - textX - 2);

    const headerCanvas = document.createElement('canvas');
    const hCtx = headerCanvas.getContext('2d');

    if (hCtx) {
      // Match native 58mm ESC/POS Font-A monospace proportions & weight (no shrinking!)
      const fontSpec = '400 16px "Courier New", ui-monospace, monospace';
      const lineStep = 20;
      hCtx.font = fontSpec;

      const wrappedLines: string[] = [];
      for (const raw of rawContactLines) {
        if (hCtx.measureText(raw).width <= maxTextW) {
          wrappedLines.push(raw);
          continue;
        }
        const words = raw.split(/\s+/);
        let cur = '';
        for (const w of words) {
          const candidate = cur ? `${cur} ${w}` : w;
          if (hCtx.measureText(candidate).width <= maxTextW || !cur) {
            cur = candidate;
          } else {
            wrappedLines.push(cur);
            cur = w;
          }
        }
        if (cur) wrappedLines.push(cur);
      }

      const textBlockH = wrappedLines.length * lineStep;
      const headerH = Math.max(dh, textBlockH) + 6;
      headerCanvas.width = headerW;
      headerCanvas.height = headerH;
      hCtx.clearRect(0, 0, headerW, headerH);

      hCtx.font = fontSpec;
      hCtx.fillStyle = '#000000';
      hCtx.textAlign = 'left';
      hCtx.textBaseline = 'top';
      const textStartY = Math.round((headerH - textBlockH) / 2);
      wrappedLines.forEach((line, idx) => {
        hCtx.fillText(line, textX, textStartY + idx * lineStep);
      });

      const textRgba = hCtx.getImageData(0, 0, headerW, headerH).data;
      const logoBits = logoToMonoBits(headerLogoImg, dw, dh, { contrast: 208, mode: 'auto' });
      const logoY = Math.round((headerH - dh) / 2);

      const bits = new Uint8Array(headerW * headerH);
      for (let y = 0; y < headerH; y++) {
        for (let x = 0; x < headerW; x++) {
          const p = y * headerW + x;
          const idx = p * 4;
          if (textRgba[idx + 3] > 64) {
            const lum =
              0.299 * textRgba[idx] + 0.587 * textRgba[idx + 1] + 0.114 * textRgba[idx + 2];
            bits[p] = lum < 200 ? 1 : 0;
          } else if (logoBits) {
            const ly = y - logoY;
            if (x >= 0 && x < dw && ly >= 0 && ly < dh) {
              bits[p] = logoBits[ly * dw + x];
            }
          }
        }
      }

      bytes.push(...encodeMonoBitsToEscPos(bits, headerW, headerH, 128));
    }
  } else {
    setAlign('center');
    setSize(0x00);
    setBold(false);
    for (const line of rawContactLines) {
      pushLine(line);
    }
  }

  setAlign('left');
  pushDivider();

  // Metadata
  setBold(true);
  pushLine(formatTwoColumns('Folio:', ticket.folio));
  setBold(false);
  pushLine(formatTwoColumns('Fecha:', formatDateShort(ticket.fecha)));
  if (showClient) {
    pushLine(formatTwoColumns('Cliente:', ticket.clienteNombre));
  }
  pushLine(formatTwoColumns('Ruta:', ticket.ruta));
  pushDivider();

  // Line items
  for (const it of ticket.items) {
    const tipo = getTicketItemTipo(it);
    const badge = getTicketItemBadgeLabel(it);
    const title = tipo !== 'Venta' ? `${it.productoNombre} [${badge}]` : it.productoNombre;
    setBold(true);
    for (const line of wrapColumns(title)) {
      pushLine(line);
    }
    setBold(false);
    const unitStr =
      tipo === 'Cortesía' || tipo === 'Cambio'
        ? '$0.00'
        : formatCurrency(it.precioUnitario);
    const subStr =
      tipo === 'Devolución'
        ? `-${formatCurrency(Math.abs(it.subtotal))}`
        : formatCurrency(it.subtotal);
    pushLine(formatTwoColumns(`${it.cantidad} x ${unitStr}`, subStr));
    if (it.motivo) {
      for (const line of wrapColumns(`(${it.motivo})`)) {
        pushLine(line);
      }
    }
  }
  pushDivider();

  // Adjustments & totals
  if (summary.devolucionesMonto > 0 || summary.descuentoMonto > 0) {
    pushLine(formatTwoColumns('Subtotal:', formatCurrency(summary.subtotalBruto)));
    if (summary.devolucionesMonto > 0) {
      pushLine(
        formatTwoColumns('Devoluciones:', `-${formatCurrency(summary.devolucionesMonto)}`)
      );
    }
    if (summary.descuentoMonto > 0) {
      const dLabel =
        summary.descuentoTipo === 'porcentaje' && summary.descuentoValor > 0
          ? `Desc. (${summary.descuentoValor}%):`
          : 'Descuento:';
      pushLine(formatTwoColumns(dLabel, `-${formatCurrency(summary.descuentoMonto)}`));
    }
  }
  pushLine(formatTwoColumns('Piezas:', String(ticket.totalPiezas)));

  setBold(true);
  setSize(0x01);
  pushLine(formatTwoColumns('TOTAL:', formatCurrency(ticket.totalImporte)));
  setSize(0x00);

  pushLine(`Pago: ${payment.estadoPago} (${payment.metodoPago})`);
  if (payment.saldoPendiente > 0) {
    setBold(false);
    pushLine(`Abonado: ${formatCurrency(payment.montoPagado)}`);
    setBold(true);
    pushLine(`Saldo pend.: ${formatCurrency(payment.saldoPendiente)}`);
  }
  setBold(false);

  pushDivider();
  setAlign('center');
  setBold(true);
  pushLine('Gracias por su compra!');
  setBold(false);
  setAlign('left');

  bytes.push(0x0a, 0x1b, 0x64, 0x04); // feed 4 lines
  bytes.push(0x1d, 0x56, 0x42, 0x00); // partial cut (safe no-op if unsupported)
  return new Uint8Array(bytes);
}

export async function printTicketBluetooth(
  ticket: Ticket,
  logoUrl = THERMAL_LOGO_PATH,
  options?: { forceSelectDevice?: boolean }
): Promise<string> {
  const printerName = await connectBluetoothPrinter(Boolean(options?.forceSelectDevice));
  if (!activeCharacteristic) {
    throw new Error('No se pudo abrir el canal de escritura hacia la impresora Bluetooth.');
  }

  const escPosBytes = await buildTicketEscPosBytes(ticket, logoUrl || THERMAL_LOGO_PATH);
  try {
    await sendEscPosBuffer(activeCharacteristic, escPosBytes);
  } catch (err) {
    // Reconnect once automatically if GATT link dropped right before sending
    if (activeDevice) {
      activeCharacteristic = await resolveWritableCharacteristic(activeDevice);
      await sendEscPosBuffer(activeCharacteristic, escPosBytes);
    } else {
      throw err;
    }
  }

  return printerName;
}
