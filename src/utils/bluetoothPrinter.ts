import { Ticket } from '../types/business';
import { formatCurrency, formatDateShort } from './formatters';
import { getTicketPaymentSummary } from './paymentHelpers';
import {
  getTicketItemBadgeLabel,
  getTicketItemTipo,
  getTicketSummary,
} from './ticketAdjustments';
import { renderThermalFreeformForEscPos, resolveLogoDataUrl, drawCrispImage } from './ticketShare';
import { THERMAL_LOGO_PATH } from './themeManager';
import {
  loadThermalTemplate,
  normalizeThermalTemplate,
  resolveThermalLogoPath,
  ThermalReceiptConfig,
} from './thermalTemplate';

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

function ditherLogoToBits(
  img: HTMLImageElement,
  dw: number,
  dh: number
): Uint8Array | null {
  const logoCanvas = document.createElement('canvas');
  logoCanvas.width = dw;
  logoCanvas.height = dh;
  const logoCtx = logoCanvas.getContext('2d');
  if (!logoCtx) return null;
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
    if (lum >= 238) {
      lum = 255;
    } else {
      lum = Math.max(0, Math.min(255, (lum - 18) * 1.06));
    }
    logoGray[i] = lum;
  }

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
  return logoBits;
}

function encodeRasterBandsEscPos(
  rendered: NonNullable<ReturnType<typeof renderThermalFreeformForEscPos>>,
  bandHeight = 128
): number[] {
  const { width, height, textRgba, logoPlacement } = rendered;
  const logoBits = logoPlacement
    ? ditherLogoToBits(logoPlacement.img, logoPlacement.w, logoPlacement.h)
    : null;

  const bytesPerRow = width / 8; // 48
  const out: number[] = [0x1b, 0x61, 0x01]; // center alignment

  for (let yStart = 0; yStart < height; yStart += bandHeight) {
    const sliceH = Math.min(bandHeight, height - yStart);
    const xL = bytesPerRow & 0xff;
    const xH = (bytesPerRow >> 8) & 0xff;
    const yL = sliceH & 0xff;
    const yH = (sliceH >> 8) & 0xff;

    out.push(0x1d, 0x76, 0x30, 0x00, xL, xH, yL, yH);

    for (let dy = 0; dy < sliceH; dy++) {
      const y = yStart + dy;
      for (let bx = 0; bx < bytesPerRow; bx++) {
        let byte = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = bx * 8 + bit;
          const idx = (y * width + x) * 4;
          const alpha = textRgba[idx + 3];

          let isBlack = false;
          // Crisp text/lines pixels (non-transparent overlay drawn at exact coordinates)
          if (alpha > 96) {
            const lum =
              0.299 * textRgba[idx] + 0.587 * textRgba[idx + 1] + 0.114 * textRgba[idx + 2];
            isBlack = lum < 165;
          } else if (logoPlacement && logoBits) {
            const lx = x - logoPlacement.x;
            const ly = y - logoPlacement.y;
            if (lx >= 0 && lx < logoPlacement.w && ly >= 0 && ly < logoPlacement.h) {
              isBlack = logoBits[ly * logoPlacement.w + lx] === 1;
            }
          }

          if (isBlack) {
            byte |= 1 << (7 - bit);
          }
        }
        out.push(byte);
      }
    }
  }

  return out;
}

export async function buildTicketEscPosBytes(
  ticket: Ticket,
  logoUrlOrConfig?: string | ThermalReceiptConfig,
  appLogoUrl?: string
): Promise<Uint8Array> {
  const config: ThermalReceiptConfig =
    typeof logoUrlOrConfig === 'object' && logoUrlOrConfig
      ? normalizeThermalTemplate(logoUrlOrConfig)
      : loadThermalTemplate();
  const fallbackAppLogo =
    typeof logoUrlOrConfig === 'string' && logoUrlOrConfig !== THERMAL_LOGO_PATH
      ? logoUrlOrConfig
      : appLogoUrl;

  const bytes: number[] = [];
  // Initialize printer & select CP850 codepage
  bytes.push(0x1b, 0x40); // ESC @
  bytes.push(0x1b, 0x74, 0x02); // ESC t 2

  let logoImg: HTMLImageElement | null = null;
  const targetLogoSrc = resolveThermalLogoPath(config, fallbackAppLogo);
  if (targetLogoSrc && typeof document !== 'undefined') {
    const resolvedSrc = await resolveLogoDataUrl(targetLogoSrc);
    logoImg =
      (await loadBitmapImage(resolvedSrc)) ||
      (resolvedSrc !== THERMAL_LOGO_PATH ? await loadBitmapImage(THERMAL_LOGO_PATH) : null);
  }

  // Primary freeform pixel-exact raster output (guarantees 1:1 parity for custom texts, lines & overlaps)
  if (typeof document !== 'undefined') {
    const rendered = renderThermalFreeformForEscPos(ticket, config, logoImg);
    if (rendered) {
      bytes.push(...encodeRasterBandsEscPos(rendered, 128));
      bytes.push(0x0a, 0x1b, 0x64, 0x04); // feed 4 lines
      bytes.push(0x1d, 0x56, 0x42, 0x00); // partial cut (safe no-op if unsupported)
      return new Uint8Array(bytes);
    }
  }

  // Minimal non-DOM fallback
  const pushLine = (text = '') => {
    bytes.push(...encodeCp850(text), 0x0a);
  };
  const payment = getTicketPaymentSummary(ticket);
  const summary = getTicketSummary(ticket);
  const showClient = config.showCliente && ticket.mostrarClienteEnTicket !== false;
  pushLine(config.brandTitle || 'Productos Astorga');
  if (config.showFolio) pushLine(`${config.labelFolio || 'Folio:'} ${ticket.folio}`);
  if (config.showFecha) pushLine(`${config.labelFecha || 'Fecha:'} ${formatDateShort(ticket.fecha)}`);
  if (showClient) pushLine(`${config.labelCliente || 'Cliente:'} ${ticket.clienteNombre}`);
  pushLine('-'.repeat(PAPER_COLS));
  for (const it of ticket.items) {
    const tipo = getTicketItemTipo(it);
    const badge = getTicketItemBadgeLabel(it);
    for (const line of wrapColumns(tipo !== 'Venta' ? `${it.productoNombre} [${badge}]` : it.productoNombre)) {
      pushLine(line);
    }
    pushLine(formatTwoColumns(`${it.cantidad} x ${formatCurrency(it.precioUnitario)}`, formatCurrency(it.subtotal)));
  }
  pushLine('-'.repeat(PAPER_COLS));
  if (summary.descuentoMonto > 0) {
    pushLine(formatTwoColumns('Descuento:', `-${formatCurrency(summary.descuentoMonto)}`));
  }
  pushLine(formatTwoColumns(config.labelTotal || 'TOTAL:', formatCurrency(ticket.totalImporte)));
  if (config.showPaymentDetails) {
    pushLine(`Pago: ${payment.estadoPago} (${payment.metodoPago})`);
  }
  bytes.push(0x1b, 0x64, 0x04);
  bytes.push(0x1d, 0x56, 0x42, 0x00);
  return new Uint8Array(bytes);
}

export async function printTicketBluetooth(
  ticket: Ticket,
  logoUrl?: string,
  options?: { forceSelectDevice?: boolean; thermalConfig?: ThermalReceiptConfig }
): Promise<string> {
  const printerName = await connectBluetoothPrinter(Boolean(options?.forceSelectDevice));
  if (!activeCharacteristic) {
    throw new Error('No se pudo abrir el canal de escritura hacia la impresora Bluetooth.');
  }

  const escPosBytes = await buildTicketEscPosBytes(
    ticket,
    options?.thermalConfig || loadThermalTemplate(),
    logoUrl
  );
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
