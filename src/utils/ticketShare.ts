import { Ticket } from '../types/business';
import { CustomChartConfig } from './customCharts';
import { formatCurrency, formatDateShort } from './formatters';
import { getTicketPaymentSummary } from './paymentHelpers';
import { AppTheme, DEFAULT_LOGO_PATH, SurfaceMode, THERMAL_LOGO_PATH } from './themeManager';
import {
  getTicketItemBadgeLabel,
  getTicketItemTipo,
  getTicketSummary,
} from './ticketAdjustments';
import {
  computeThermalRenderLayout,
  getThermalFontCanvasStack,
  getVisibleFreeElements,
  loadThermalTemplate,
  normalizeThermalTemplate,
  resolveElementTypography,
  resolveThermalLogoPath,
  THERMAL_CANVAS_WIDTH,
  ThermalAlign,
  ThermalFreeElement,
  ThermalReceiptConfig,
} from './thermalTemplate';

export const BUSINESS_BRANDING = {
  name: 'Productos Astorga',
  location: 'Guamúchil, Sinaloa.',
  instagram: '@productos_astorga',
  phone: '673 147 5446',
} as const;

export function sanitizePhoneDigits(phone: string): string {
  return (phone || '').replace(/\D+/g, '');
}

export function formatWhatsAppPhone(phone: string): string {
  const digits = sanitizePhoneDigits(phone);
  if (!digits) return '';
  // Default MX country code (+52) for 10-digit numbers
  if (digits.length === 10) return `52${digits}`;
  return digits;
}

export function buildWhatsAppClientUrl(phone: string, text?: string): string {
  const waPhone = formatWhatsAppPhone(phone);
  const query = text ? `?text=${encodeURIComponent(text)}` : '';
  return waPhone ? `https://wa.me/${waPhone}${query}` : `https://wa.me/${query}`;
}

export function extractLatLngFromText(
  address: string
): { lat: number; lng: number } | null {
  const clean = (address || '').trim();
  if (!clean) return null;
  const match = clean.match(/(-?\d{1,2}\.\d{4,})\s*,\s*(-?\d{1,3}\.\d{4,})/);
  if (!match) return null;
  const lat = parseFloat(match[1]);
  const lng = parseFloat(match[2]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return { lat, lng };
}

export function buildGoogleMapsUrl(address: string): string {
  const clean = (address || '').trim();
  if (!clean) return 'https://www.google.com/maps';
  const coords = extractLatLngFromText(clean);
  if (coords) {
    return `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}`;
}

export function buildWhatsAppTicketMessage(ticket: Ticket): string {
  const payment = getTicketPaymentSummary(ticket);
  const summary = getTicketSummary(ticket);
  const lines: string[] = [
    `*${BUSINESS_BRANDING.name}*`,
    BUSINESS_BRANDING.location,
    `Instagram: ${BUSINESS_BRANDING.instagram} · Cel/WhatsApp: ${BUSINESS_BRANDING.phone}`,
    '',
    `Comprobante de pedido *${ticket.folio}*`,
    `Fecha: ${formatDateShort(ticket.fecha)}`,
    ...(ticket.mostrarClienteEnTicket !== false
      ? [`Cliente: ${ticket.clienteNombre}`]
      : []),
    `Ruta: ${ticket.ruta}`,
    '',
    '*Productos:*',
  ];

  ticket.items.forEach((it) => {
    const tipo = getTicketItemTipo(it);
    const badge = getTicketItemBadgeLabel(it);
    const tag = tipo !== 'Venta' ? ` [${badge}]` : '';
    const motivoStr = it.motivo ? ` (${it.motivo})` : '';
    const amountStr =
      tipo === 'Cortesía' || tipo === 'Cambio'
        ? '$0.00'
        : tipo === 'Devolución'
        ? `-${formatCurrency(Math.abs(it.subtotal))}`
        : formatCurrency(it.subtotal);
    lines.push(`• ${it.cantidad}x ${it.productoNombre}${tag}${motivoStr} — ${amountStr}`);
  });

  lines.push('');
  if (summary.devolucionesMonto > 0 || summary.descuentoMonto > 0) {
    lines.push(`Subtotal: ${formatCurrency(summary.subtotalBruto)}`);
    if (summary.devolucionesMonto > 0) {
      lines.push(`Devoluciones: -${formatCurrency(summary.devolucionesMonto)}`);
    }
    if (summary.descuentoMonto > 0) {
      const descPct =
        summary.descuentoTipo === 'porcentaje' && summary.descuentoValor > 0
          ? ` (${summary.descuentoValor}%)`
          : '';
      const descMotivo = summary.descuentoMotivo ? ` · ${summary.descuentoMotivo}` : '';
      lines.push(
        `Descuento${descPct}${descMotivo}: -${formatCurrency(summary.descuentoMonto)}`
      );
    }
  }
  lines.push(
    `*Total:* ${formatCurrency(ticket.totalImporte)} (${ticket.totalPiezas} pzas${
      summary.piezasCortesia > 0 ? ` · ${summary.piezasCortesia} cortesía` : ''
    }${summary.piezasCambio > 0 ? ` · ${summary.piezasCambio} cambio` : ''})`
  );
  lines.push(`Estado de pago: *${payment.estadoPago}* (${payment.metodoPago})`);
  if (payment.saldoPendiente > 0) {
    lines.push(`Abonado: ${formatCurrency(payment.montoPagado)}`);
    lines.push(`*Saldo pendiente:* ${formatCurrency(payment.saldoPendiente)}`);
  }
  lines.push('');
  lines.push('¡Gracias por su preferencia!');

  return lines.join('\n');
}

export function buildWhatsAppTicketUrl(
  ticket: Ticket,
  clienteTelefono?: string
): string {
  const text = buildWhatsAppTicketMessage(ticket);
  return buildWhatsAppClientUrl(clienteTelefono || '', text);
}

const logoDataUrlCache = new Map<string, string>();

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
        resolve(reader.result);
      } else {
        reject(new Error('No se pudo convertir la imagen.'));
      }
    };
    reader.onerror = () => reject(new Error('Error leyendo imagen.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(src: string, useCrossOrigin: boolean): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    if (useCrossOrigin && !src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function fetchAsDataUrl(src: string): Promise<string | null> {
  if (!src) return null;
  if (src.startsWith('data:')) return src;
  try {
    const absoluteUrl = src.startsWith('/')
      ? `${window.location.origin}${src}`
      : src;
    const isSameOrigin = absoluteUrl.startsWith(window.location.origin);
    const res = await fetch(absoluteUrl, {
      mode: isSameOrigin ? 'same-origin' : 'cors',
      cache: 'force-cache',
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size === 0) return null;
    return await blobToDataUrl(blob);
  } catch {
    return null;
  }
}

export async function resolveLogoDataUrl(logoUrl?: string): Promise<string> {
  const candidates = Array.from(
    new Set([logoUrl?.trim() || '', DEFAULT_LOGO_PATH].filter(Boolean))
  );

  for (const src of candidates) {
    const cached = logoDataUrlCache.get(src);
    if (cached) return cached;

    const fetched = await fetchAsDataUrl(src);
    if (fetched) {
      logoDataUrlCache.set(src, fetched);
      return fetched;
    }

    // Fallback via Image -> Canvas (handles cases where Image works even if fetch fails)
    const img =
      (await loadImageElement(src, true)) ||
      (src.startsWith('/') ? await loadImageElement(src, false) : null);
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      try {
        const tmp = document.createElement('canvas');
        tmp.width = img.naturalWidth;
        tmp.height = img.naturalHeight;
        const tCtx = tmp.getContext('2d');
        if (tCtx) {
          tCtx.drawImage(img, 0, 0);
          const dataUrl = tmp.toDataURL('image/png');
          if (dataUrl.startsWith('data:')) {
            logoDataUrlCache.set(src, dataUrl);
            return dataUrl;
          }
        }
      } catch {
        // Canvas tainted by cross-origin URL without CORS; continue to fallback candidate
      }
    }
  }

  return DEFAULT_LOGO_PATH;
}

async function loadImageSafe(src?: string): Promise<HTMLImageElement | null> {
  const resolved = await resolveLogoDataUrl(src);
  const img = await loadImageElement(resolved, false);
  if (img) return img;
  if (resolved !== DEFAULT_LOGO_PATH) {
    return await loadImageElement(DEFAULT_LOGO_PATH, false);
  }
  return null;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

const trimmedLogoCache = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
const thermalLogoDataUrlCache = new Map<string, string>();

/**
 * Automatically trims outer white / transparent padding from a logo image so the
 * actual artwork uses every available thermal dot (203 DPI / 384 dots wide).
 */
export function getTrimmedLogoCanvas(
  img: HTMLImageElement,
  padPx = 2
): HTMLCanvasElement {
  const cached = trimmedLogoCache.get(img);
  if (cached) return cached;

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const fallback = document.createElement('canvas');
  fallback.width = Math.max(1, w);
  fallback.height = Math.max(1, h);
  const fCtx = fallback.getContext('2d');
  if (!fCtx || w <= 0 || h <= 0) return fallback;

  fCtx.fillStyle = '#FFFFFF';
  fCtx.fillRect(0, 0, w, h);
  fCtx.drawImage(img, 0, 0, w, h);

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  try {
    const data = fCtx.getImageData(0, 0, w, h).data;
    // Sample every pixel on normal logos, step on ultra-huge images for instant response
    const step = w * h > 4_000_000 ? 2 : 1;
    for (let y = 0; y < h; y += step) {
      const rowBase = y * w;
      for (let x = 0; x < w; x += step) {
        const idx = (rowBase + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum < 244) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  } catch {
    trimmedLogoCache.set(img, fallback);
    return fallback;
  }

  if (maxX < minX || maxY < minY) {
    trimmedLogoCache.set(img, fallback);
    return fallback;
  }

  const cropX = Math.max(0, minX - padPx);
  const cropY = Math.max(0, minY - padPx);
  const cropRight = Math.min(w, maxX + 1 + padPx);
  const cropBottom = Math.min(h, maxY + 1 + padPx);
  const cw = Math.max(1, cropRight - cropX);
  const ch = Math.max(1, cropBottom - cropY);

  // Skip copy only if almost zero margin exists
  if (cw >= w - 4 && ch >= h - 4) {
    trimmedLogoCache.set(img, fallback);
    return fallback;
  }

  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  const oCtx = out.getContext('2d');
  if (!oCtx) {
    trimmedLogoCache.set(img, fallback);
    return fallback;
  }
  oCtx.fillStyle = '#FFFFFF';
  oCtx.fillRect(0, 0, cw, ch);
  oCtx.drawImage(fallback, cropX, cropY, cw, ch, 0, 0, cw, ch);

  trimmedLogoCache.set(img, out);
  return out;
}

/**
 * Fast 3x3 unsharp mask on a grayscale luminance buffer so fine logo outlines
 * and lettering stay razor-sharp after downscaling for thermal printing.
 */
export function applyUnsharpMask(
  gray: Float32Array,
  w: number,
  h: number,
  amount = 0.55
): Float32Array {
  if (w < 3 || h < 3 || amount <= 0) return gray;
  const out = new Float32Array(gray.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      if (y === 0 || y === h - 1 || x === 0 || x === w - 1) {
        out[i] = gray[i];
        continue;
      }
      const avg =
        (gray[i - w - 1] +
          gray[i - w] +
          gray[i - w + 1] +
          gray[i - 1] +
          gray[i] +
          gray[i + 1] +
          gray[i + w - 1] +
          gray[i + w] +
          gray[i + w + 1]) /
        9;
      const val = gray[i] + amount * (gray[i] - avg);
      out[i] = val < 0 ? 0 : val > 255 ? 255 : val;
    }
  }
  return out;
}

export interface ThermalLogoEnhanceOptions {
  contrast?: number;
  mode?: 'auto' | 'sharp' | 'dither';
}

export async function prepareCrispThermalLogoDataUrl(
  src = THERMAL_LOGO_PATH,
  targetWidth = 960,
  options?: ThermalLogoEnhanceOptions
): Promise<string> {
  const contrast = Math.max(105, Math.min(210, Math.round(options?.contrast ?? 150)));
  const mode = options?.mode ?? 'auto';
  const cacheKey = `${src}::${targetWidth}::${mode}::${contrast}::v2`;
  const cached = thermalLogoDataUrlCache.get(cacheKey);
  if (cached) return cached;

  const resolved = await resolveLogoDataUrl(src);
  const img = await loadImageElement(resolved, false);
  if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
    return resolved || src;
  }

  const trimmed = getTrimmedLogoCanvas(img, 2);
  const outW = Math.min(targetWidth, trimmed.width);
  const outH = Math.max(1, Math.round((trimmed.height / trimmed.width) * outW));
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return resolved || src;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, outW, outH);
  drawCrispImage(ctx, trimmed, 0, 0, outW, outH, 1);

  try {
    const imgData = ctx.getImageData(0, 0, outW, outH);
    const data = imgData.data;
    const total = outW * outH;
    const gray = new Float32Array(total);
    let chromaticCount = 0;
    let nonWhiteCount = 0;

    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      gray[i] = lum;
      if (lum < 238) {
        nonWhiteCount++;
        if (Math.max(r, g, b) - Math.min(r, g, b) > 38) {
          chromaticCount++;
        }
      }
    }

    const isLineArt = nonWhiteCount === 0 || chromaticCount / nonWhiteCount < 0.08;
    const useSharp = mode === 'sharp' || (mode === 'auto' && isLineArt);

    if (useSharp) {
      // Smooth anti-aliased high-contrast curve centered on `contrast`
      // Drops faint gray background crosshatching cleanly to white while keeping strokes jet-black
      const sharp = applyUnsharpMask(gray, outW, outH, 0.55);
      const low = Math.max(0, contrast - 28);
      const high = Math.min(255, contrast + 18);
      const span = Math.max(1, high - low);
      for (let i = 0; i < total; i++) {
        const lum = sharp[i];
        let v: number;
        if (lum <= low) {
          v = 0;
        } else if (lum >= high) {
          v = 255;
        } else {
          v = Math.round(((lum - low) / span) * 255);
        }
        const idx = i * 4;
        data[idx] = v;
        data[idx + 1] = v;
        data[idx + 2] = v;
        data[idx + 3] = 255;
      }
      ctx.putImageData(imgData, 0, 0);
    } else if (mode === 'dither') {
      // Crisp grayscale halftone preview aligned with thermal dither output
      const sharp = applyUnsharpMask(gray, outW, outH, 0.45);
      const bias = (210 - contrast) * 0.25;
      for (let i = 0; i < total; i++) {
        const lum = sharp[i];
        const v =
          lum >= 236 ? 255 : Math.max(0, Math.min(255, Math.round((lum - bias) * 1.12)));
        const idx = i * 4;
        data[idx] = v;
        data[idx + 1] = v;
        data[idx + 2] = v;
        data[idx + 3] = 255;
      }
      ctx.putImageData(imgData, 0, 0);
    }
  } catch {
    // Ignore pixel-read restrictions on tainted images
  }

  try {
    const dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.startsWith('data:')) {
      if (thermalLogoDataUrlCache.size > 24) {
        thermalLogoDataUrlCache.clear();
      }
      thermalLogoDataUrlCache.set(cacheKey, dataUrl);
      return dataUrl;
    }
  } catch {
    // fallback to resolved data URL
  }
  return resolved || src;
}

export function drawCrispImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement,
  x: number,
  y: number,
  dw: number,
  dh: number,
  dpr = 2
): void {
  const targetW = Math.max(1, Math.round(dw * dpr));
  const targetH = Math.max(1, Math.round(dh * dpr));
  let curW = 'naturalWidth' in img ? img.naturalWidth || img.width : img.width;
  let curH = 'naturalHeight' in img ? img.naturalHeight || img.height : img.height;

  if (curW <= targetW * 2 && curH <= targetH * 2) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, x, y, dw, dh);
    ctx.restore();
    return;
  }

  // Multi-step halving avoids browser single-pass aliasing when scaling large 3000px+ logos down
  let source: CanvasImageSource = img;
  while (curW * 0.5 > targetW && curH * 0.5 > targetH) {
    const nextW = Math.max(targetW, Math.round(curW * 0.5));
    const nextH = Math.max(targetH, Math.round(curH * 0.5));
    const stepCanvas = document.createElement('canvas');
    stepCanvas.width = nextW;
    stepCanvas.height = nextH;
    const stepCtx = stepCanvas.getContext('2d');
    if (!stepCtx) break;
    stepCtx.imageSmoothingEnabled = true;
    stepCtx.imageSmoothingQuality = 'high';
    stepCtx.drawImage(source, 0, 0, nextW, nextH);
    source = stepCanvas;
    curW = nextW;
    curH = nextH;
  }

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, x, y, dw, dh);
  ctx.restore();
}

export async function renderTicketReceiptBlob(
  ticket: Ticket,
  logoUrl?: string
): Promise<Blob> {
  const payment = getTicketPaymentSummary(ticket);
  const summary = getTicketSummary(ticket);
  const dpr = 2;
  const width = 560;
  const padX = 34;
  const contentW = width - padX * 2;

  // Measure height dynamically
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;
  mCtx.font = '600 16px system-ui, sans-serif';

  const itemLayouts = ticket.items.map((it) => {
    const tipo = getTicketItemTipo(it);
    const badge = getTicketItemBadgeLabel(it);
    const label =
      tipo !== 'Venta'
        ? `${it.cantidad} × ${it.productoNombre} [${badge}]`
        : `${it.cantidad} × ${it.productoNombre}`;
    return {
      item: it,
      tipo,
      lines: wrapTextLines(mCtx, label, contentW - 135),
    };
  });

  const logoImg = await loadImageSafe(logoUrl);
  const headerBlockHeight = logoImg ? 136 : 94;

  const itemsHeight = itemLayouts.reduce(
    (sum, l) => sum + Math.max(1, l.lines.length) * 22 + 18,
    0
  );
  const adjustmentsExtraHeight =
    (summary.devolucionesMonto > 0 || summary.descuentoMonto > 0 ? 26 : 0) +
    (summary.devolucionesMonto > 0 ? 22 : 0) +
    (summary.descuentoMonto > 0 ? 22 : 0) +
    (summary.piezasCortesia > 0 || summary.piezasCambio > 0 ? 18 : 0);
  const showClientOnTicket = ticket.mostrarClienteEnTicket !== false;
  const paymentExtraHeight = payment.saldoPendiente > 0 ? 54 : 0;
  const totalHeight =
    46 + // top margin
    headerBlockHeight + // horizontal logo + brand info
    (showClientOnTicket ? 140 : 118) + // metadata block
    40 + // items header
    Math.max(40, itemsHeight) +
    adjustmentsExtraHeight +
    130 + // totals & payment box
    paymentExtraHeight +
    70; // footer

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = totalHeight * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Clean paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, totalHeight);

  // Subtle top accent bar
  ctx.fillStyle = '#4A2511';
  ctx.fillRect(0, 0, width, 10);

  let y = 30;

  // Header: Noticeable crisp Logo on the LEFT beside compact "Productos Astorga"
  const brandTitle = BUSINESS_BRANDING.name;
  const locLine = BUSINESS_BRANDING.location;
  const igLine = `Instagram: ${BUSINESS_BRANDING.instagram}`;
  const phoneLine = `Cel / WhatsApp: ${BUSINESS_BRANDING.phone}`;

  ctx.font = '700 15px system-ui, sans-serif';
  const titleW = ctx.measureText(brandTitle).width;
  ctx.font = '600 12px system-ui, sans-serif';
  const locW = ctx.measureText(locLine).width;
  ctx.font = '500 11.5px system-ui, sans-serif';
  const igW = ctx.measureText(igLine).width;
  const phoneW = ctx.measureText(phoneLine).width;
  const textBlockW = Math.max(titleW, locW, igW, phoneW);

  if (logoImg) {
    const scale = Math.min(164 / logoImg.width, 114 / logoImg.height);
    const dw = Math.round(logoImg.width * scale);
    const dh = Math.round(logoImg.height * scale);
    const gap = 16;
    const totalLockupW = dw + gap + textBlockW;
    const startX = Math.max(padX, Math.round((width - totalLockupW) / 2));
    const textX = startX + dw + gap;
    const textBlockH = 68;
    const lockupH = Math.max(dh, textBlockH);
    const imgY = y + Math.round((lockupH - dh) / 2);
    const textStartY = y + Math.round((lockupH - textBlockH) / 2);

    drawCrispImage(ctx, logoImg, startX, imgY, dw, dh, dpr);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1F1A17';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(brandTitle, textX, textStartY + 15);

    ctx.fillStyle = '#49403A';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText(locLine, textX, textStartY + 33);

    ctx.fillStyle = '#6E6259';
    ctx.font = '500 11.5px system-ui, sans-serif';
    ctx.fillText(igLine, textX, textStartY + 49);
    ctx.fillText(phoneLine, textX, textStartY + 65);

    y += lockupH + 18;
  } else {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#1F1A17';
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillText(brandTitle, width / 2, y + 18);

    ctx.fillStyle = '#49403A';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText(locLine, width / 2, y + 36);

    ctx.fillStyle = '#6E6259';
    ctx.font = '500 11.5px system-ui, sans-serif';
    ctx.fillText(igLine, width / 2, y + 53);
    ctx.fillText(phoneLine, width / 2, y + 69);
    y += 92;
  }

  // Dashed divider
  ctx.strokeStyle = '#D8D1C7';
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();
  ctx.setLineDash([]);
  y += 24;

  // Metadata
  ctx.textAlign = 'left';
  ctx.fillStyle = '#6E6259';
  ctx.font = '500 13px system-ui, sans-serif';
  ctx.fillText('Folio:', padX, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#4A2511';
  ctx.font = '700 15px monospace';
  ctx.fillText(ticket.folio, width - padX, y);
  y += 24;

  const metaRows: [string, string][] = [
    ['Fecha:', formatDateShort(ticket.fecha)],
    ...(showClientOnTicket ? [['Cliente:', ticket.clienteNombre] as [string, string]] : []),
    ['Ruta:', ticket.ruta],
  ];
  for (const [label, value] of metaRows) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6E6259';
    ctx.font = '500 13px system-ui, sans-serif';
    ctx.fillText(label, padX, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#1F1A17';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(value.slice(0, 38), width - padX, y);
    y += 22;
  }

  y += 8;
  ctx.strokeStyle = '#E7E3DC';
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();
  y += 24;

  // Table header
  ctx.textAlign = 'left';
  ctx.fillStyle = '#6E6259';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText('PRODUCTO', padX, y);
  ctx.textAlign = 'right';
  ctx.fillText('SUBTOTAL', width - padX, y);
  y += 18;

  for (const layout of itemLayouts) {
    const isDevolucion = layout.tipo === 'Devolución';
    const isFree = layout.tipo === 'Cortesía' || layout.tipo === 'Cambio';

    ctx.textAlign = 'left';
    ctx.fillStyle = isDevolucion ? '#B91C1C' : '#1F1A17';
    ctx.font = '600 15px system-ui, sans-serif';
    layout.lines.forEach((line, idx) => {
      ctx.fillText(line, padX, y + idx * 20);
    });

    ctx.textAlign = 'right';
    ctx.fillStyle = isDevolucion ? '#B91C1C' : isFree ? '#047857' : '#1F1A17';
    ctx.font = '700 15px monospace';
    const amountLabel = isFree
      ? '$0.00'
      : isDevolucion
      ? `-${formatCurrency(Math.abs(layout.item.subtotal))}`
      : formatCurrency(layout.item.subtotal);
    ctx.fillText(amountLabel, width - padX, y);

    const nextY = y + Math.max(1, layout.lines.length) * 20;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8C7E73';
    ctx.font = '400 12px system-ui, sans-serif';
    const subDetail =
      layout.tipo === 'Cortesía'
        ? `Cortesía sin costo${layout.item.motivo ? ` · ${layout.item.motivo}` : ''}`
        : layout.tipo === 'Cambio'
        ? `Cambio físico sin costo${layout.item.motivo ? ` · ${layout.item.motivo}` : ''}`
        : isDevolucion
        ? `Bonificación: ${formatCurrency(layout.item.precioUnitario)} c/u${
            layout.item.motivo ? ` · ${layout.item.motivo}` : ''
          }`
        : `P. unitario: ${formatCurrency(layout.item.precioUnitario)}`;
    ctx.fillText(subDetail, padX, nextY);
    y = nextY + 18;
  }

  y += 6;
  ctx.strokeStyle = '#4A2511';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();
  ctx.lineWidth = 1;
  y += 22;

  if (summary.devolucionesMonto > 0 || summary.descuentoMonto > 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6E6259';
    ctx.font = '500 13px system-ui, sans-serif';
    ctx.fillText('Subtotal:', padX, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#1F1A17';
    ctx.font = '600 13px monospace';
    ctx.fillText(formatCurrency(summary.subtotalBruto), width - padX, y);
    y += 20;

    if (summary.devolucionesMonto > 0) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#B91C1C';
      ctx.font = '500 13px system-ui, sans-serif';
      ctx.fillText(`Devoluciones (${summary.piezasDevolucion} pzas):`, padX, y);
      ctx.textAlign = 'right';
      ctx.font = '600 13px monospace';
      ctx.fillText(`-${formatCurrency(summary.devolucionesMonto)}`, width - padX, y);
      y += 20;
    }

    if (summary.descuentoMonto > 0) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#047857';
      ctx.font = '500 13px system-ui, sans-serif';
      const descLabel =
        summary.descuentoTipo === 'porcentaje' && summary.descuentoValor > 0
          ? `Descuento (${summary.descuentoValor}%)${
              summary.descuentoMotivo ? ` · ${summary.descuentoMotivo}` : ''
            }:`
          : `Descuento${summary.descuentoMotivo ? ` (${summary.descuentoMotivo})` : ''}:`;
      ctx.fillText(descLabel.slice(0, 42), padX, y);
      ctx.textAlign = 'right';
      ctx.font = '600 13px monospace';
      ctx.fillText(`-${formatCurrency(summary.descuentoMonto)}`, width - padX, y);
      y += 20;
    }
    y += 6;
  }

  // Total & pieces
  ctx.textAlign = 'left';
  ctx.fillStyle = '#49403A';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText(`Total piezas: ${ticket.totalPiezas}`, padX, y);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#4A2511';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillText(formatCurrency(ticket.totalImporte), width - padX, y + 2);
  y += 22;

  if (summary.piezasCortesia > 0 || summary.piezasCambio > 0) {
    const parts: string[] = [];
    if (summary.piezasCortesia > 0) parts.push(`${summary.piezasCortesia} cortesía`);
    if (summary.piezasCambio > 0) parts.push(`${summary.piezasCambio} cambio`);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6E6259';
    ctx.font = '500 12px system-ui, sans-serif';
    ctx.fillText(`Incluye: ${parts.join(' · ')}`, padX, y);
    y += 18;
  } else {
    y += 6;
  }

  // Payment status box
  ctx.fillStyle = '#FAF6F0';
  const boxH = payment.saldoPendiente > 0 ? 74 : 44;
  ctx.fillRect(padX, y, contentW, boxH);
  ctx.strokeStyle = '#E7E3DC';
  ctx.strokeRect(padX, y, contentW, boxH);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1F1A17';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(`Pago: ${payment.estadoPago} (${payment.metodoPago})`, padX + 12, y + 26);

  if (payment.saldoPendiente > 0) {
    ctx.fillStyle = '#6E6259';
    ctx.font = '500 12px system-ui, sans-serif';
    ctx.fillText(`Abonado: ${formatCurrency(payment.montoPagado)}`, padX + 12, y + 52);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#B91C1C';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillText(
      `Pendiente: ${formatCurrency(payment.saldoPendiente)}`,
      width - padX - 12,
      y + 52
    );
  }

  y += boxH + 30;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8C7E73';
  ctx.font = '500 12px system-ui, sans-serif';
  ctx.fillText('¡Gracias por su compra en Productos Astorga!', width / 2, y);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('No se pudo generar la imagen del comprobante.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

export async function downloadTicketReceiptPng(
  ticket: Ticket,
  logoUrl?: string
): Promise<void> {
  const blob = await renderTicketReceiptBlob(ticket, logoUrl);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Ticket-${ticket.folio}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function shareTicketReceiptPng(
  ticket: Ticket,
  logoUrl?: string
): Promise<'shared' | 'downloaded'> {
  const blob = await renderTicketReceiptBlob(ticket, logoUrl);
  const file = new File([blob], `Ticket-${ticket.folio}.png`, {
    type: 'image/png',
  });
  const nav: any = navigator;
  if (nav && typeof nav.share === 'function' && typeof nav.canShare === 'function') {
    try {
      if (nav.canShare({ files: [file] })) {
        await nav.share({
          title: `Ticket ${ticket.folio} - Productos Astorga`,
          text: buildWhatsAppTicketMessage(ticket),
          files: [file],
        });
        return 'shared';
      }
    } catch {
      // User cancelled or share unsupported; fall back to download
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Ticket-${ticket.folio}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return 'downloaded';
}

interface ElementRenderPlan {
  element: ThermalFreeElement;
  height: number;
  logoBox?: { x: number; y: number; w: number; h: number };
  draw: (ctx: CanvasRenderingContext2D, x0: number, y0: number, colW: number, dpr: number) => void;
}

function buildElementRenderPlan(
  mCtx: CanvasRenderingContext2D,
  ticket: Ticket,
  config: ThermalReceiptConfig,
  logoImg: HTMLImageElement | null,
  el: ThermalFreeElement
): ElementRenderPlan {
  const payment = getTicketPaymentSummary(ticket);
  const summary = getTicketSummary(ticket);
  const showClientOnTicket =
    config.showCliente && ticket.mostrarClienteEnTicket !== false;

  const isNarrow = el.w < 210;
  const typo = resolveElementTypography(el, config);
  const elFont = getThermalFontCanvasStack(typo.fontFamily);
  const elPx = typo.fontPx;
  const smallPx = Math.max(9, Math.round((elPx - 1) * 10) / 10);
  const totalPx = Math.round(elPx * (config.totalsScale === 'large' ? 1.55 : 1.3));
  const rowStep = Math.round(elPx * typo.lineHeight * 1.08);
  const smallStep = Math.round(smallPx * typo.lineHeight * 1.06);

  const fontStr = (weight: number, px: number = elPx) =>
    `${typo.fontStyleCss === 'italic' ? 'italic ' : ''}${weight} ${px}px ${elFont}`;

  const fmtText = (s: string) => (typo.uppercase ? s.toUpperCase() : s);

  const applySpacing = (ctx: CanvasRenderingContext2D) => {
    const anyCtx = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
    if ('letterSpacing' in anyCtx) {
      anyCtx.letterSpacing =
        typo.letterSpacingPx !== 0 ? `${typo.letterSpacingPx}px` : '0px';
    }
  };

  const drawText = (
    ctx: CanvasRenderingContext2D,
    rawText: string,
    x: number,
    y: number,
    textAlign: CanvasTextAlign,
    px: number = elPx
  ) => {
    const text = fmtText(rawText);
    ctx.textAlign = textAlign;
    applySpacing(ctx);
    ctx.fillText(text, x, y);
    if (typo.underline && text.trim()) {
      const m = ctx.measureText(text);
      const lineW = m.width;
      const startX =
        textAlign === 'center' ? x - lineW / 2 : textAlign === 'right' ? x - lineW : x;
      const lineY = y + Math.max(1.5, px * 0.14);
      ctx.save();
      ctx.lineWidth = Math.max(1, px * 0.075);
      ctx.strokeStyle = '#000000';
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(startX, lineY);
      ctx.lineTo(startX + lineW, lineY);
      ctx.stroke();
      ctx.restore();
    }
  };

  const alignOffset = (
    align: ThermalAlign,
    x0: number,
    w: number
  ): { textAlign: CanvasTextAlign; x: number } => {
    if (align === 'left') return { textAlign: 'left', x: x0 };
    if (align === 'right') return { textAlign: 'right', x: x0 + w };
    return { textAlign: 'center', x: x0 + w / 2 };
  };

  switch (el.kind) {
    case 'logo': {
      if (!logoImg || logoImg.naturalWidth <= 0 || logoImg.naturalHeight <= 0) {
        return { element: el, height: 0, draw: () => {} };
      }
      const trimmed = getTrimmedLogoCanvas(logoImg, 2);
      const maxH = el.h ?? Math.round(config.logoMaxHeightPx * 1.25);
      const scale = Math.min(el.w / trimmed.width, maxH / trimmed.height);
      const dw = Math.max(20, Math.round(trimmed.width * scale));
      const dh = Math.max(20, Math.round(trimmed.height * scale));
      const ox = Math.round((el.w - dw) / 2);
      const oy = Math.round((maxH - dh) / 2);
      return {
        element: el,
        height: maxH,
        logoBox: { x: el.x + ox, y: el.y + oy, w: dw, h: dh },
        draw: (ctx, x0, y0, w, dpr) => {
          const lx = x0 + Math.round((w - dw) / 2);
          const ly = y0 + Math.round((maxH - dh) / 2);
          drawCrispImage(ctx, trimmed, lx, ly, dw, dh, dpr);
        },
      };
    }

    case 'brand': {
      const text = fmtText(config.brandTitle.trim());
      if (!text) return { element: el, height: 0, draw: () => {} };
      const step = Math.round(elPx * typo.lineHeight);
      mCtx.font = fontStr(typo.fontWeightNum, elPx);
      applySpacing(mCtx);
      const lines = isNarrow
        ? text.split(/\s+/).filter(Boolean)
        : wrapTextLines(mCtx, text, el.w);
      return {
        element: el,
        height: Math.max(18, lines.length * step + 2),
        draw: (ctx, x0, y0, w) => {
          const { textAlign, x } = alignOffset(typo.align, x0, w);
          ctx.fillStyle = '#000000';
          ctx.font = fontStr(typo.fontWeightNum, elPx);
          let yy = y0 + elPx * 0.9;
          for (const line of lines) {
            drawText(ctx, line, x, yy, textAlign, elPx);
            yy += step;
          }
          applySpacing(ctx);
        },
      };
    }

    case 'contact': {
      const step = Math.round(elPx * typo.lineHeight * 1.06);
      mCtx.font = fontStr(typo.fontWeightNum, elPx);
      applySpacing(mCtx);
      const lines = [
        config.locationText.trim(),
        config.instagramText.trim(),
        config.phoneText.trim(),
      ]
        .filter(Boolean)
        .flatMap((line) => wrapTextLines(mCtx, fmtText(line), el.w));
      return {
        element: el,
        height: Math.max(12, lines.length * step + 2),
        draw: (ctx, x0, y0, w) => {
          const { textAlign, x } = alignOffset(typo.align, x0, w);
          ctx.fillStyle = '#000000';
          ctx.font = fontStr(typo.fontWeightNum, elPx);
          let yy = y0 + elPx * 0.9;
          for (const line of lines) {
            drawText(ctx, line, x, yy, textAlign, elPx);
            yy += step;
          }
        },
      };
    }

    case 'customNote': {
      const step = Math.round(elPx * typo.lineHeight * 1.06);
      mCtx.font = fontStr(typo.fontWeightNum, elPx);
      applySpacing(mCtx);
      const lines = config.customHeaderNote.trim()
        ? fmtText(config.customHeaderNote.trim())
            .split(/\r?\n/)
            .flatMap((line) => wrapTextLines(mCtx, line, el.w))
        : [];
      return {
        element: el,
        height: Math.max(12, lines.length * step + 2),
        draw: (ctx, x0, y0, w) => {
          const { textAlign, x } = alignOffset(typo.align, x0, w);
          ctx.fillStyle = '#000000';
          ctx.font = fontStr(typo.fontWeightNum, elPx);
          let yy = y0 + elPx * 0.9;
          for (const line of lines) {
            drawText(ctx, line, x, yy, textAlign, elPx);
            yy += step;
          }
        },
      };
    }

    case 'text': {
      const text = fmtText((el.text || '').trim());
      if (!text) return { element: el, height: 0, draw: () => {} };
      const step = Math.round(elPx * typo.lineHeight);
      mCtx.font = fontStr(typo.fontWeightNum, elPx);
      applySpacing(mCtx);
      const lines = text
        .split(/\r?\n/)
        .flatMap((raw) => (raw.trim() ? wrapTextLines(mCtx, raw, el.w) : ['']));
      return {
        element: el,
        height: Math.max(step, lines.length * step + 2),
        draw: (ctx, x0, y0, w) => {
          const { textAlign, x } = alignOffset(typo.align, x0, w);
          ctx.fillStyle = '#000000';
          ctx.font = fontStr(typo.fontWeightNum, elPx);
          let yy = y0 + elPx * 0.9;
          for (const line of lines) {
            drawText(ctx, line, x, yy, textAlign, elPx);
            yy += step;
          }
        },
      };
    }

    case 'line': {
      const boxH = el.h ?? 10;
      const lineStyle = el.lineStyle || 'dashed';
      return {
        element: el,
        height: boxH,
        draw: (ctx, x0, y0, w) => {
          const midY = y0 + boxH / 2;
          ctx.strokeStyle = '#000000';
          if (lineStyle === 'solid') {
            ctx.lineWidth = 2;
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.moveTo(x0, midY);
            ctx.lineTo(x0 + w, midY);
            ctx.stroke();
          } else if (lineStyle === 'double') {
            ctx.lineWidth = 1.2;
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.moveTo(x0, midY - 2);
            ctx.lineTo(x0 + w, midY - 2);
            ctx.moveTo(x0, midY + 2);
            ctx.lineTo(x0 + w, midY + 2);
            ctx.stroke();
          } else {
            ctx.lineWidth = 1.5;
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            ctx.moveTo(x0, midY);
            ctx.lineTo(x0 + w, midY);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        },
      };
    }

    case 'metadata': {
      const labelW = el.fontWeight === 'normal' ? 500 : 700;
      const valW = el.fontWeight === 'bold' ? 700 : 500;
      const metaRows: Array<[string, string, boolean]> = [
        ...(config.showFolio
          ? [[config.labelFolio || 'Folio:', ticket.folio, true] as [string, string, boolean]]
          : []),
        ...(config.showFecha
          ? [[config.labelFecha || 'Fecha:', formatDateShort(ticket.fecha), false] as [string, string, boolean]]
          : []),
        ...(showClientOnTicket
          ? [[config.labelCliente || 'Cliente:', ticket.clienteNombre, false] as [string, string, boolean]]
          : []),
        ...(config.showRuta
          ? [[config.labelRuta || 'Ruta:', ticket.ruta, false] as [string, string, boolean]]
          : []),
      ];

      if (config.metadataLayout === 'two-columns' && !isNarrow) {
        return {
          element: el,
          height: metaRows.length * rowStep + 2,
          draw: (ctx, x0, y0, w) => {
            ctx.fillStyle = '#000000';
            let yy = y0 + elPx * 0.85;
            for (const [k, v, bold] of metaRows) {
              ctx.font = fontStr(labelW, elPx);
              drawText(ctx, k, x0, yy, 'left', elPx);
              ctx.font = fontStr(el.fontWeight ? valW : bold ? 700 : 500, elPx);
              drawText(ctx, v.slice(0, 32), x0 + w, yy, 'right', elPx);
              yy += rowStep;
            }
          },
        };
      }

      mCtx.font = fontStr(labelW, elPx);
      applySpacing(mCtx);
      const wrapped = metaRows.flatMap(([k, v, bold]) =>
        wrapTextLines(mCtx, fmtText(`${k} ${v}`), el.w).map((line) => ({ line, bold }))
      );
      return {
        element: el,
        height: wrapped.length * rowStep + 2,
        draw: (ctx, x0, y0, w) => {
          const { textAlign, x } = alignOffset(typo.align, x0, w);
          ctx.fillStyle = '#000000';
          let yy = y0 + elPx * 0.85;
          for (const item of wrapped) {
            ctx.font = fontStr(el.fontWeight ? valW : item.bold ? 700 : 500, elPx);
            drawText(ctx, item.line, x, yy, textAlign, elPx);
            yy += rowStep;
          }
        },
      };
    }

    case 'items': {
      const titleW = el.fontWeight === 'normal' ? 500 : 700;
      const detailW = el.fontWeight === 'bold' ? 700 : 500;
      mCtx.font = fontStr(titleW, elPx);
      applySpacing(mCtx);
      const layouts = ticket.items.map((it) => {
        const tipo = getTicketItemTipo(it);
        const badge = getTicketItemBadgeLabel(it);
        const title = tipo !== 'Venta' ? `${it.productoNombre} [${badge}]` : it.productoNombre;
        return { item: it, tipo, lines: wrapTextLines(mCtx, fmtText(title), el.w) };
      });
      const height = Math.max(
        20,
        layouts.reduce(
          (sum, l) =>
            sum + l.lines.length * rowStep + rowStep + 5 + (l.item.motivo ? smallStep : 0),
          0
        )
      );
      return {
        element: el,
        height,
        draw: (ctx, x0, y0, w) => {
          ctx.fillStyle = '#000000';
          let yy = y0;
          for (const layout of layouts) {
            const it = layout.item;
            ctx.font = fontStr(titleW, elPx);
            for (const line of layout.lines) {
              drawText(ctx, line, x0, yy + elPx * 0.85, 'left', elPx);
              yy += rowStep;
            }
            const unitStr =
              layout.tipo === 'Cortesía' || layout.tipo === 'Cambio'
                ? '$0.00'
                : formatCurrency(it.precioUnitario);
            const subStr =
              layout.tipo === 'Devolución'
                ? `-${formatCurrency(Math.abs(it.subtotal))}`
                : formatCurrency(it.subtotal);
            ctx.font = fontStr(detailW, smallPx);
            drawText(ctx, `${it.cantidad} x ${unitStr}`, x0, yy + elPx * 0.82, 'left', smallPx);
            ctx.font = fontStr(titleW, elPx);
            drawText(ctx, subStr, x0 + w, yy + elPx * 0.82, 'right', elPx);
            yy += rowStep + 5;
            if (it.motivo) {
              const mPx = Math.max(9, smallPx - 1);
              ctx.font = fontStr(detailW, mPx);
              drawText(ctx, `(${it.motivo.slice(0, 34)})`, x0 + 4, yy + 6, 'left', mPx);
              yy += smallStep;
            }
          }
        },
      };
    }

    case 'totals': {
      const regularW = el.fontWeight === 'bold' ? 700 : 500;
      const strongW = el.fontWeight === 'normal' ? 500 : 700;
      const totalW = el.fontWeight === 'normal' ? 600 : 800;
      const adjH =
        (summary.devolucionesMonto > 0 || summary.descuentoMonto > 0 ? rowStep : 0) +
        (summary.devolucionesMonto > 0 ? rowStep : 0) +
        (summary.descuentoMonto > 0 ? rowStep : 0);
      const payH = config.showPaymentDetails
        ? rowStep + 4 + (payment.saldoPendiente > 0 ? smallStep * 2 + 2 : 0)
        : 0;
      return {
        element: el,
        height: adjH + rowStep + 4 + Math.round(totalPx * 1.4) + payH,
        draw: (ctx, x0, y0, w) => {
          ctx.fillStyle = '#000000';
          let yy = y0;
          if (summary.devolucionesMonto > 0 || summary.descuentoMonto > 0) {
            ctx.font = fontStr(regularW, smallPx);
            drawText(ctx, 'Subtotal:', x0, yy + elPx * 0.82, 'left', smallPx);
            drawText(ctx, formatCurrency(summary.subtotalBruto), x0 + w, yy + elPx * 0.82, 'right', smallPx);
            yy += rowStep;
            if (summary.devolucionesMonto > 0) {
              drawText(ctx, 'Devoluciones:', x0, yy + elPx * 0.82, 'left', smallPx);
              drawText(ctx, `-${formatCurrency(summary.devolucionesMonto)}`, x0 + w, yy + elPx * 0.82, 'right', smallPx);
              yy += rowStep;
            }
            if (summary.descuentoMonto > 0) {
              const dLabel =
                summary.descuentoTipo === 'porcentaje' && summary.descuentoValor > 0
                  ? `Desc. (${summary.descuentoValor}%):`
                  : 'Descuento:';
              drawText(ctx, dLabel, x0, yy + elPx * 0.82, 'left', smallPx);
              drawText(ctx, `-${formatCurrency(summary.descuentoMonto)}`, x0 + w, yy + elPx * 0.82, 'right', smallPx);
              yy += rowStep;
            }
          }
          ctx.font = fontStr(regularW, elPx);
          drawText(ctx, config.labelPiezas || 'Piezas:', x0, yy + elPx * 0.85, 'left', elPx);
          ctx.font = fontStr(strongW, elPx);
          drawText(ctx, String(ticket.totalPiezas), x0 + w, yy + elPx * 0.85, 'right', elPx);
          yy += rowStep + 4;
          ctx.font = fontStr(totalW, totalPx);
          drawText(ctx, config.labelTotal || 'TOTAL:', x0, yy + totalPx * 0.85, 'left', totalPx);
          drawText(ctx, formatCurrency(ticket.totalImporte), x0 + w, yy + totalPx * 0.85, 'right', totalPx);
          yy += Math.round(totalPx * 1.38);
          if (config.showPaymentDetails) {
            ctx.font = fontStr(el.fontWeight === 'normal' ? 500 : 600, smallPx);
            drawText(ctx, `Pago: ${payment.estadoPago} (${payment.metodoPago})`, x0, yy + smallPx * 0.85, 'left', smallPx);
            yy += rowStep;
            if (payment.saldoPendiente > 0) {
              ctx.font = fontStr(regularW, smallPx);
              drawText(ctx, `Abonado: ${formatCurrency(payment.montoPagado)}`, x0, yy + smallPx * 0.85, 'left', smallPx);
              yy += smallStep;
              ctx.font = fontStr(strongW, smallPx);
              drawText(ctx, `Saldo pend.: ${formatCurrency(payment.saldoPendiente)}`, x0, yy + smallPx * 0.85, 'left', smallPx);
            }
          }
        },
      };
    }

    case 'footer': {
      const mainW = el.fontWeight === 'normal' ? 500 : el.fontWeight === 'bold' ? 700 : 600;
      const subW = el.fontWeight === 'bold' ? 700 : 400;
      const step = Math.round(elPx * typo.lineHeight * 1.06);
      const subPx = Math.max(9, elPx - 1);
      const subStep = Math.max(13, step - 2);
      mCtx.font = fontStr(mainW, elPx);
      applySpacing(mCtx);
      const mainLines = config.footerText.trim()
        ? wrapTextLines(mCtx, fmtText(config.footerText.trim()), el.w)
        : [];
      mCtx.font = fontStr(subW, subPx);
      const subLines = config.footerSubtext.trim()
        ? fmtText(config.footerSubtext.trim())
            .split(/\r?\n/)
            .flatMap((l) => wrapTextLines(mCtx, l, el.w))
        : [];
      return {
        element: el,
        height: Math.max(16, mainLines.length * step + subLines.length * subStep + 4),
        draw: (ctx, x0, y0, w) => {
          const { textAlign, x } = alignOffset(typo.align, x0, w);
          ctx.fillStyle = '#000000';
          let yy = y0 + elPx * 0.9;
          ctx.font = fontStr(mainW, elPx);
          for (const line of mainLines) {
            drawText(ctx, line, x, yy, textAlign, elPx);
            yy += step;
          }
          ctx.font = fontStr(subW, subPx);
          for (const line of subLines) {
            drawText(ctx, line, x, yy, textAlign, subPx);
            yy += subStep;
          }
        },
      };
    }
  }
}

/**
 * Shared 384-dot full-ticket raster renderer reused by direct Bluetooth ESC/POS printing.
 * Renders all freely positioned elements (including overlapping text, custom notes, and lines)
 * pixel-identically to the 58mm designer canvas, keeping logos dithered and text razor sharp.
 */
export function renderThermalFreeformForEscPos(
  ticket: Ticket,
  config: ThermalReceiptConfig,
  logoImg: HTMLImageElement | null
): {
  width: number;
  height: number;
  textRgba: Uint8ClampedArray;
  logoPlacement: { img: HTMLImageElement; x: number; y: number; w: number; h: number; z: number } | null;
} | null {
  if (typeof document === 'undefined') return null;
  const width = THERMAL_CANVAS_WIDTH;
  const showClientOnTicket =
    config.showCliente && ticket.mostrarClienteEnTicket !== false;
  const hasLogo = Boolean(logoImg) && config.logoSource !== 'none';
  const visible = getVisibleFreeElements(config, hasLogo, showClientOnTicket);

  const mCanvas = document.createElement('canvas');
  const mCtx = mCanvas.getContext('2d')!;
  const plans = visible.map((el) => buildElementRenderPlan(mCtx, ticket, config, logoImg, el));

  const measured: Record<string, number> = {};
  for (const p of plans) {
    measured[p.element.id] = p.height;
  }
  const layout = computeThermalRenderLayout(visible, measured, config, false);
  const { yOffsets, effectiveScale, finalHeightPx: height } = layout;

  const noteOffsetX = config.noteOffsetX || 0;
  const noteOffsetY = config.noteOffsetY || 0;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  // Transparent background for text overlay so we know exact non-white text/line pixels above logo
  ctx.clearRect(0, 0, width, height);

  let logoPlacement: { img: HTMLImageElement; x: number; y: number; w: number; h: number; z: number } | null = null;

  ctx.save();
  ctx.translate(width / 2 + noteOffsetX, noteOffsetY);
  ctx.scale(effectiveScale, effectiveScale);
  ctx.translate(-width / 2, 0);

  for (const p of plans) {
    const yDraw = p.element.y + (yOffsets[p.element.id] ?? 0);
    if (p.element.kind === 'logo' && p.logoBox && logoImg) {
      const lx = p.logoBox.x;
      const ly = yDraw + (p.logoBox.y - p.element.y);
      const tx = width / 2 + noteOffsetX + (lx - width / 2) * effectiveScale;
      const ty = noteOffsetY + ly * effectiveScale;
      logoPlacement = {
        img: logoImg,
        x: Math.round(tx),
        y: Math.round(ty),
        w: Math.max(12, Math.round(p.logoBox.w * effectiveScale)),
        h: Math.max(12, Math.round(p.logoBox.h * effectiveScale)),
        z: p.element.z,
      };
    } else {
      p.draw(ctx, p.element.x, yDraw, p.element.w, 1);
    }
  }
  ctx.restore();

  return {
    width,
    height,
    textRgba: ctx.getImageData(0, 0, width, height).data,
    logoPlacement,
  };
}

export async function renderThermal58mmPngBlob(
  ticket: Ticket,
  configOrLogo: ThermalReceiptConfig | string = THERMAL_LOGO_PATH,
  appLogoUrl?: string
): Promise<Blob> {
  const config: ThermalReceiptConfig =
    typeof configOrLogo === 'object' && configOrLogo
      ? normalizeThermalTemplate(configOrLogo)
      : loadThermalTemplate();
  const fallbackAppLogo =
    typeof configOrLogo === 'string' && configOrLogo !== THERMAL_LOGO_PATH
      ? configOrLogo
      : appLogoUrl;
  const targetLogoPath = resolveThermalLogoPath(config, fallbackAppLogo);

  const showClientOnTicket =
    config.showCliente && ticket.mostrarClienteEnTicket !== false;
  const dpr = 3;
  const width = THERMAL_CANVAS_WIDTH;

  let logoImg: HTMLImageElement | null = null;
  if (targetLogoPath) {
    const resolvedSrc = await prepareCrispThermalLogoDataUrl(targetLogoPath, 960, {
      contrast: config.logoContrast,
      mode: config.logoRenderMode,
    });
    logoImg =
      (await loadImageElement(resolvedSrc, false)) ||
      (await loadImageElement(THERMAL_LOGO_PATH, false));
  }

  const hasLogo = Boolean(logoImg) && config.logoSource !== 'none';
  const visible = getVisibleFreeElements(config, hasLogo, showClientOnTicket);

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;
  const plans = visible.map((el) => buildElementRenderPlan(mCtx, ticket, config, logoImg, el));

  const measured: Record<string, number> = {};
  for (const p of plans) {
    measured[p.element.id] = p.height;
  }
  const layout = computeThermalRenderLayout(visible, measured, config, false);
  const { yOffsets, effectiveScale, finalHeightPx: totalHeight } = layout;

  const noteOffsetX = config.noteOffsetX || 0;
  const noteOffsetY = config.noteOffsetY || 0;

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = totalHeight * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, totalHeight);

  ctx.save();
  ctx.translate(width / 2 + noteOffsetX, noteOffsetY);
  ctx.scale(effectiveScale, effectiveScale);
  ctx.translate(-width / 2, 0);
  for (const p of plans) {
    const yDraw = p.element.y + (yOffsets[p.element.id] ?? 0);
    p.draw(ctx, p.element.x, yDraw, p.element.w, dpr);
  }
  ctx.restore();

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('No se pudo generar la imagen térmica 58mm.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

export async function shareThermal58mmPng(
  ticket: Ticket,
  config?: ThermalReceiptConfig,
  appLogoUrl?: string
): Promise<'shared' | 'downloaded'> {
  const blob = await renderThermal58mmPngBlob(
    ticket,
    config || loadThermalTemplate(),
    appLogoUrl
  );
  const file = new File([blob], `Ticket-${ticket.folio}-58mm.png`, {
    type: 'image/png',
  });
  const nav: any = navigator;
  if (nav && typeof nav.share === 'function' && typeof nav.canShare === 'function') {
    try {
      if (nav.canShare({ files: [file] })) {
        await nav.share({
          title: `Ticket 58mm ${ticket.folio}`,
          files: [file],
        });
        return 'shared';
      }
    } catch {
      // User cancelled or share unsupported; fall back to download
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Ticket-${ticket.folio}-58mm.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return 'downloaded';
}

export interface AppSettingsBackupPayload {
  version: 1;
  updatedAt: string;
  activeThemeId: string;
  surfaceMode: SurfaceMode;
  customThemes: AppTheme[];
  customCharts: CustomChartConfig[];
  logoUrl?: string;
  thermalTemplate?: ThermalReceiptConfig;
}

export function downloadSettingsBackupJson(payload: AppSettingsBackupPayload): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `astorga-respaldo-ajustes-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseSettingsBackupJson(rawText: string): AppSettingsBackupPayload {
  const parsed = JSON.parse(rawText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('El archivo no tiene un formato JSON válido.');
  }
  const surface: SurfaceMode =
    parsed.surfaceMode === 'oscuro' || parsed.surfaceMode === 'nitido'
      ? parsed.surfaceMode
      : 'claro';
  return {
    version: 1,
    updatedAt: String(parsed.updatedAt || new Date().toISOString()),
    activeThemeId: String(parsed.activeThemeId || 'cacao-clasico'),
    surfaceMode: surface,
    customThemes: Array.isArray(parsed.customThemes) ? parsed.customThemes : [],
    customCharts: Array.isArray(parsed.customCharts) ? parsed.customCharts : [],
    logoUrl: typeof parsed.logoUrl === 'string' ? parsed.logoUrl : undefined,
    thermalTemplate:
      parsed.thermalTemplate && typeof parsed.thermalTemplate === 'object'
        ? normalizeThermalTemplate(parsed.thermalTemplate)
        : undefined,
  };
}
