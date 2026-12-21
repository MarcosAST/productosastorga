import { Ticket } from '../types/business';
import { formatCurrency, formatDateShort } from './formatters';
import { getTicketPaymentSummary } from './paymentHelpers';
import { getTicketItemTag, getTicketItemTipo, getTicketSummary } from './ticketAdjustments';
import { BUSINESS_BRANDING, drawCrispImage, resolveLogoDataUrl } from './ticketShare';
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
const HEADER_BITMAP_WIDTH = 384; // Standard 58mm printhead dots (must be divisible by 8)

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
  let chunkSize = char.properties.writeWithoutResponse ? 60 : 20;
  let offset = 0;

  while (offset < data.length) {
    const slice = data.subarray(offset, Math.min(offset + chunkSize, data.length));
    try {
      await writeBleChunk(char, slice);
      offset += slice.length;
      await delay(chunkSize > 20 ? 18 : 14);
    } catch (err) {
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

async function buildHeaderRasterEscPos(logoUrl?: string): Promise<number[]> {
  if (typeof document === 'undefined') return [];

  const targetSrc = logoUrl || THERMAL_LOGO_PATH;
  const resolvedSrc = await resolveLogoDataUrl(targetSrc);
  let img = await loadBitmapImage(resolvedSrc);
  if (!img && resolvedSrc !== THERMAL_LOGO_PATH) {
    img = await loadBitmapImage(THERMAL_LOGO_PATH);
  }
  if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
    return [];
  }

  // 58mm printhead = 384 dots total width:
  // Left 2/3 (256 dots) = Crisp sketch logo
  // Right 1/3 (128 dots) = Larger bold "Productos Astorga"
  const width = HEADER_BITMAP_WIDTH; // 384 dots (48 bytes wide)
  const leftZoneWidth = Math.round((width * 2) / 3); // 256 dots
  const gap = 6;
  const logoMaxW = leftZoneWidth - gap; // 250 dots
  const logoMaxH = 190;
  const scale = Math.min(logoMaxW / img.naturalWidth, logoMaxH / img.naturalHeight);
  const dw = Math.max(48, Math.round(img.naturalWidth * scale));
  const dh = Math.max(48, Math.round(img.naturalHeight * scale));

  // Right 1/3 text sizing: maximize bold font size within 124px column
  const textX = leftZoneWidth + 4;
  const textMaxW = width - textX - 2; // 122 dots
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  let fontSize = 26;
  if (mCtx) {
    while (fontSize > 16) {
      mCtx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
      const w1 = mCtx.measureText('Productos').width;
      const w2 = mCtx.measureText('Astorga').width;
      if (w1 <= textMaxW && w2 <= textMaxW) break;
      fontSize -= 1;
    }
  }
  const lineStep = Math.round(fontSize * 1.18);
  const textBlockHeight = lineStep * 2;
  const height = Math.max(dh + 8, textBlockHeight + 16);

  // 1) Progressive multi-step downsampling of logo onto white background (prevents pixelation)
  const logoCanvas = document.createElement('canvas');
  logoCanvas.width = dw;
  logoCanvas.height = dh;
  const logoCtx = logoCanvas.getContext('2d');
  if (!logoCtx) return [];
  logoCtx.fillStyle = '#FFFFFF';
  logoCtx.fillRect(0, 0, dw, dh);
  drawCrispImage(logoCtx, img, 0, 0, dw, dh, 1);

  const logoRgba = logoCtx.getImageData(0, 0, dw, dh).data;
  const logoGray = new Float32Array(dw * dh);
  for (let i = 0; i < dw * dh; i++) {
    const idx = i * 4;
    const a = logoRgba[idx + 3] / 255;
    const r = 255 * (1 - a) + logoRgba[idx] * a;
    const g = 255 * (1 - a) + logoRgba[idx + 1] * a;
    const b = 255 * (1 - a) + logoRgba[idx + 2] * a;
    let lum = 0.299 * r + 0.587 * g + 0.114 * b;
    // Clean white background & slightly boost mid-dark sketch strokes for crisp thermal print
    if (lum >= 238) {
      lum = 255;
    } else {
      lum = Math.max(0, Math.min(255, (lum - 18) * 1.06));
    }
    logoGray[i] = lum;
  }

  // Floyd-Steinberg error-diffusion dithering on logo region (zero blockiness, sharp sketch lines)
  const logoBits = new Uint8Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      const i = y * dw + x;
      const oldVal = logoGray[i];
      const newVal = oldVal < 160 ? 0 : 255;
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

  // 2) Crisp 1-bit vector text canvas for right 1/3 ("Productos Astorga")
  const textCanvas = document.createElement('canvas');
  textCanvas.width = width;
  textCanvas.height = height;
  const textCtx = textCanvas.getContext('2d');
  if (!textCtx) return [];
  textCtx.fillStyle = '#FFFFFF';
  textCtx.fillRect(0, 0, width, height);
  textCtx.fillStyle = '#000000';
  textCtx.textAlign = 'left';
  textCtx.textBaseline = 'middle';
  textCtx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
  const centerY = height / 2;
  textCtx.fillText('Productos', textX, centerY - lineStep * 0.5);
  textCtx.fillText('Astorga', textX, centerY + lineStep * 0.5);
  const textRgba = textCtx.getImageData(0, 0, width, height).data;

  // 3) Combine left 2/3 dithered logo + right 1/3 sharp text into ESC/POS raster bytes
  const logoOffsetX = Math.max(0, Math.floor((leftZoneWidth - gap - dw) / 2));
  const logoOffsetY = Math.max(0, Math.floor((height - dh) / 2));
  const bytesPerRow = width / 8; // 48
  const rasterBytes: number[] = [];

  for (let y = 0; y < height; y++) {
    for (let bx = 0; bx < bytesPerRow; bx++) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit++) {
        const x = bx * 8 + bit;
        let isBlack = false;

        const lx = x - logoOffsetX;
        const ly = y - logoOffsetY;
        if (lx >= 0 && lx < dw && ly >= 0 && ly < dh) {
          isBlack = logoBits[ly * dw + lx] === 1;
        } else if (x >= leftZoneWidth) {
          const idx = (y * width + x) * 4;
          const lum = 0.299 * textRgba[idx] + 0.587 * textRgba[idx + 1] + 0.114 * textRgba[idx + 2];
          isBlack = lum < 150;
        }

        if (isBlack) {
          byte |= 1 << (7 - bit);
        }
      }
      rasterBytes.push(byte);
    }
  }

  // GS v 0: 1D 76 30 m xL xH yL yH [data]
  const xL = bytesPerRow & 0xff;
  const xH = (bytesPerRow >> 8) & 0xff;
  const yL = height & 0xff;
  const yH = (height >> 8) & 0xff;

  return [0x1b, 0x61, 0x01, 0x1d, 0x76, 0x30, 0x00, xL, xH, yL, yH, ...rasterBytes, 0x0a];
}

export async function buildTicketEscPosBytes(
  ticket: Ticket,
  logoUrl?: string
): Promise<Uint8Array> {
  const payment = getTicketPaymentSummary(ticket);
  const summary = getTicketSummary(ticket);
  const showClient = ticket.mostrarClienteEnTicket !== false;

  const bytes: number[] = [];
  const pushLine = (text = '') => {
    bytes.push(...encodeCp850(text), 0x0a);
  };
  const setAlign = (align: 0 | 1 | 2) => bytes.push(0x1b, 0x61, align);
  const setBold = (on: boolean) => bytes.push(0x1b, 0x45, on ? 1 : 0);
  const setDoubleHeight = (on: boolean) => bytes.push(0x1d, 0x21, on ? 0x01 : 0x00);

  // Initialize printer & select CP850 codepage
  bytes.push(0x1b, 0x40); // ESC @
  bytes.push(0x1b, 0x74, 0x02); // ESC t 2 (PC850 Multilingual)

  // Raster logo + "Productos Astorga" lockup (or plain text fallback)
  const headerRaster = await buildHeaderRasterEscPos(logoUrl);
  if (headerRaster.length > 0) {
    bytes.push(...headerRaster);
  } else {
    setAlign(1);
    setBold(true);
    pushLine(BUSINESS_BRANDING.name);
    setBold(false);
  }

  setAlign(1);
  setBold(false);
  pushLine(BUSINESS_BRANDING.location);
  pushLine(`IG: ${BUSINESS_BRANDING.instagram}`);
  pushLine(`Cel/WA: ${BUSINESS_BRANDING.phone}`);

  setAlign(0);
  pushLine('-'.repeat(PAPER_COLS));

  setBold(true);
  pushLine(formatTwoColumns('Folio:', ticket.folio));
  setBold(false);
  pushLine(formatTwoColumns('Fecha:', formatDateShort(ticket.fecha)));
  if (showClient) {
    for (const line of wrapColumns(`Cliente: ${ticket.clienteNombre}`)) {
      pushLine(line);
    }
  }
  for (const line of wrapColumns(`Ruta: ${ticket.ruta}`)) {
    pushLine(line);
  }

  pushLine('-'.repeat(PAPER_COLS));

  for (const it of ticket.items) {
    const tipo = getTicketItemTipo(it);
    const title =
      tipo !== 'Venta' ? `${it.productoNombre} [${getTicketItemTag(it)}]` : it.productoNombre;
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
      for (const line of wrapColumns(`  (${it.motivo})`)) {
        pushLine(line);
      }
    }
  }

  pushLine('-'.repeat(PAPER_COLS));

  if (summary.devolucionesMonto > 0 || summary.descuentoMonto > 0) {
    pushLine(formatTwoColumns('Subtotal:', formatCurrency(summary.subtotalBruto)));
    if (summary.devolucionesMonto > 0) {
      pushLine(
        formatTwoColumns('Devoluciones:', `-${formatCurrency(summary.devolucionesMonto)}`)
      );
    }
    if (summary.descuentoMonto > 0) {
      const descLabel =
        summary.descuentoTipo === 'porcentaje' && summary.descuentoValor > 0
          ? `Desc. (${summary.descuentoValor}%):`
          : 'Descuento:';
      pushLine(formatTwoColumns(descLabel, `-${formatCurrency(summary.descuentoMonto)}`));
    }
  }

  pushLine(formatTwoColumns('Piezas:', String(ticket.totalPiezas)));
  setBold(true);
  setDoubleHeight(true);
  pushLine(formatTwoColumns('TOTAL:', formatCurrency(ticket.totalImporte)));
  setDoubleHeight(false);
  setBold(false);

  pushLine(`Pago: ${payment.estadoPago} (${payment.metodoPago})`);
  if (payment.saldoPendiente > 0) {
    pushLine(formatTwoColumns('Abonado:', formatCurrency(payment.montoPagado)));
    setBold(true);
    pushLine(
      formatTwoColumns('Saldo pend.:', formatCurrency(payment.saldoPendiente))
    );
    setBold(false);
  }

  pushLine('-'.repeat(PAPER_COLS));
  setAlign(1);
  pushLine('¡Gracias por su preferencia!');

  // Feed paper & partial cut (safe no-op on mini printers without cutter)
  bytes.push(0x1b, 0x64, 0x04); // ESC d 4
  bytes.push(0x1d, 0x56, 0x42, 0x00); // GS V 66 0

  return new Uint8Array(bytes);
}

export async function printTicketBluetooth(
  ticket: Ticket,
  logoUrl?: string,
  options?: { forceSelectDevice?: boolean }
): Promise<string> {
  const printerName = await connectBluetoothPrinter(Boolean(options?.forceSelectDevice));
  if (!activeCharacteristic) {
    throw new Error('No se pudo abrir el canal de escritura hacia la impresora Bluetooth.');
  }

  const escPosBytes = await buildTicketEscPosBytes(ticket, logoUrl);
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
