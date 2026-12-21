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
  const contrast = Math.max(105, Math.min(220, Math.round(options?.contrast ?? 198)));
  const mode = options?.mode ?? 'auto';
  const cacheKey = `${src}::${targetWidth}::${mode}::${contrast}::v3`;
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
      // Preserves thin delicate grid lines while keeping lettering & outlines jet-black on pure white
      const sharp = applyUnsharpMask(gray, outW, outH, 0.3);
      const low = Math.max(0, contrast - 30);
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

export async function renderThermal58mmPngBlob(
  ticket: Ticket,
  logoUrl = THERMAL_LOGO_PATH
): Promise<Blob> {
  const payment = getTicketPaymentSummary(ticket);
  const summary = getTicketSummary(ticket);
  const showClientOnTicket = ticket.mostrarClienteEnTicket !== false;
  const dpr = 3;
  const width = 384; // Exact 58mm printer head width (203 DPI)
  const padX = 14;
  const contentW = width - padX * 2;

  let logoImg: HTMLImageElement | null = null;
  if (logoUrl) {
    const resolvedSrc = await prepareCrispThermalLogoDataUrl(logoUrl, 960, {
      contrast: 198,
      mode: 'auto',
    });
    logoImg =
      (await loadImageElement(resolvedSrc, false)) ||
      (await loadImageElement(THERMAL_LOGO_PATH, false));
  }

  const mCanvas = document.createElement('canvas');
  const mCtx = mCanvas.getContext('2d')!;
  mCtx.font = '700 15px monospace';

  const itemLayouts = ticket.items.map((it) => {
    const tipo = getTicketItemTipo(it);
    const badge = getTicketItemBadgeLabel(it);
    const label = tipo !== 'Venta' ? `${it.productoNombre} [${badge}]` : it.productoNombre;
    return {
      item: it,
      tipo,
      lines: wrapTextLines(mCtx, label, contentW),
    };
  });

  const logoTrimmed = logoImg ? getTrimmedLogoCanvas(logoImg, 2) : null;
  let logoDw = 0;
  let logoDh = 0;
  if (logoTrimmed) {
    const scale = Math.min(182 / logoTrimmed.width, 124 / logoTrimmed.height);
    logoDw = Math.max(24, Math.round(logoTrimmed.width * scale));
    logoDh = Math.max(24, Math.round(logoTrimmed.height * scale));
  }
  const contactLines = [
    BUSINESS_BRANDING.name,
    BUSINESS_BRANDING.location,
    `IG: ${BUSINESS_BRANDING.instagram}`,
    `Tel: ${BUSINESS_BRANDING.phone}`,
  ];
  const headerLineStep = 17;
  const headerTextH = contactLines.length * headerLineStep;
  const headerH = logoTrimmed ? Math.max(logoDh, headerTextH) + 8 : headerTextH + 8;
  const metaRowsCount = showClientOnTicket ? 4 : 3;
  const metaH = metaRowsCount * 20 + 18;
  const itemsH = Math.max(
    36,
    itemLayouts.reduce(
      (sum, l) => sum + l.lines.length * 19 + 22 + (l.item.motivo ? 16 : 0),
      0
    )
  );
  const adjH =
    (summary.devolucionesMonto > 0 || summary.descuentoMonto > 0 ? 19 : 0) +
    (summary.devolucionesMonto > 0 ? 19 : 0) +
    (summary.descuentoMonto > 0 ? 19 : 0);
  const payH = 22 + (payment.saldoPendiente > 0 ? 36 : 0);
  const totalHeight = 16 + headerH + 14 + metaH + 14 + itemsH + 16 + adjH + 60 + payH + 54;

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = totalHeight * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, totalHeight);
  ctx.fillStyle = '#000000';

  const drawDashed = (yy: number) => {
    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(padX, yy);
    ctx.lineTo(width - padX, yy);
    ctx.stroke();
    ctx.restore();
  };

  let y = 14;
  const blockH = headerH - 8;
  if (logoTrimmed) {
    const logoX = padX;
    const logoY = y + Math.round((blockH - logoDh) / 2);
    drawCrispImage(ctx, logoTrimmed, logoX, logoY, logoDw, logoDh, dpr);

    const textX = logoX + logoDw + 12;
    const maxTextW = Math.max(80, width - padX - textX);
    let fontSize = 13;
    const fontStack = 'system-ui, -apple-system, Arial, sans-serif';
    while (fontSize > 10.5) {
      ctx.font = `600 ${fontSize}px ${fontStack}`;
      const widest = Math.max(...contactLines.map((l) => ctx.measureText(l).width));
      if (widest <= maxTextW) break;
      fontSize -= 0.5;
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const textStartY = y + Math.round((blockH - headerTextH) / 2);
    contactLines.forEach((line, idx) => {
      ctx.font = `${idx === 0 ? 700 : 600} ${fontSize}px ${fontStack}`;
      ctx.fillText(line, textX, textStartY + idx * headerLineStep);
    });
    ctx.textBaseline = 'alphabetic';
  } else {
    ctx.textAlign = 'center';
    ctx.font = '600 12px monospace';
    contactLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, y + 12 + idx * headerLineStep);
    });
  }
  y += headerH + 6;

  drawDashed(y);
  y += 16;

  const metaRows: Array<[string, string, boolean]> = [
    ['Folio:', ticket.folio, true],
    ['Fecha:', formatDateShort(ticket.fecha), false],
    ...(showClientOnTicket ? [['Cliente:', ticket.clienteNombre, false] as [string, string, boolean]] : []),
    ['Ruta:', ticket.ruta, false],
  ];
  for (const [label, value, bold] of metaRows) {
    ctx.textAlign = 'left';
    ctx.font = '700 13px monospace';
    ctx.fillText(label, padX, y + 12);
    ctx.textAlign = 'right';
    ctx.font = bold ? '800 13px monospace' : '600 13px monospace';
    ctx.fillText(value.slice(0, 28), width - padX, y + 12);
    y += 20;
  }

  y += 6;
  drawDashed(y);
  y += 16;

  for (const layout of itemLayouts) {
    const it = layout.item;
    ctx.textAlign = 'left';
    ctx.font = '700 14px monospace';
    for (const line of layout.lines) {
      ctx.fillText(line, padX, y + 13);
      y += 19;
    }
    const unitStr =
      layout.tipo === 'Cortesía' || layout.tipo === 'Cambio'
        ? '$0.00'
        : formatCurrency(it.precioUnitario);
    const subStr =
      layout.tipo === 'Devolución'
        ? `-${formatCurrency(Math.abs(it.subtotal))}`
        : formatCurrency(it.subtotal);
    ctx.font = '600 13px monospace';
    ctx.fillText(`${it.cantidad} x ${unitStr}`, padX, y + 12);
    ctx.textAlign = 'right';
    ctx.font = '700 14px monospace';
    ctx.fillText(subStr, width - padX, y + 12);
    y += 22;
    if (it.motivo) {
      ctx.textAlign = 'left';
      ctx.font = '500 12px monospace';
      ctx.fillText(`(${it.motivo.slice(0, 32)})`, padX + 4, y + 8);
      y += 16;
    }
  }

  y += 4;
  drawDashed(y);
  y += 16;

  if (summary.devolucionesMonto > 0 || summary.descuentoMonto > 0) {
    ctx.textAlign = 'left';
    ctx.font = '600 13px monospace';
    ctx.fillText('Subtotal:', padX, y + 12);
    ctx.textAlign = 'right';
    ctx.fillText(formatCurrency(summary.subtotalBruto), width - padX, y + 12);
    y += 19;
    if (summary.devolucionesMonto > 0) {
      ctx.textAlign = 'left';
      ctx.fillText('Devoluciones:', padX, y + 12);
      ctx.textAlign = 'right';
      ctx.fillText(`-${formatCurrency(summary.devolucionesMonto)}`, width - padX, y + 12);
      y += 19;
    }
    if (summary.descuentoMonto > 0) {
      const dLabel =
        summary.descuentoTipo === 'porcentaje' && summary.descuentoValor > 0
          ? `Desc. (${summary.descuentoValor}%):`
          : 'Descuento:';
      ctx.textAlign = 'left';
      ctx.fillText(dLabel, padX, y + 12);
      ctx.textAlign = 'right';
      ctx.fillText(`-${formatCurrency(summary.descuentoMonto)}`, width - padX, y + 12);
      y += 19;
    }
  }

  ctx.textAlign = 'left';
  ctx.font = '600 13px monospace';
  ctx.fillText('Piezas:', padX, y + 12);
  ctx.textAlign = 'right';
  ctx.font = '700 13px monospace';
  ctx.fillText(String(ticket.totalPiezas), width - padX, y + 12);
  y += 22;

  ctx.textAlign = 'left';
  ctx.font = '800 19px monospace';
  ctx.fillText('TOTAL:', padX, y + 16);
  ctx.textAlign = 'right';
  ctx.fillText(formatCurrency(ticket.totalImporte), width - padX, y + 16);
  y += 28;

  ctx.textAlign = 'left';
  ctx.font = '700 12.5px monospace';
  ctx.fillText(`Pago: ${payment.estadoPago} (${payment.metodoPago})`, padX, y + 12);
  y += 20;
  if (payment.saldoPendiente > 0) {
    ctx.font = '600 12.5px monospace';
    ctx.fillText(`Abonado: ${formatCurrency(payment.montoPagado)}`, padX, y + 11);
    y += 18;
    ctx.font = '800 12.5px monospace';
    ctx.fillText(`Saldo pend.: ${formatCurrency(payment.saldoPendiente)}`, padX, y + 11);
    y += 18;
  }

  y += 14;
  ctx.textAlign = 'center';
  ctx.font = '700 13px monospace';
  ctx.fillText('¡Gracias por su compra!', width / 2, y + 12);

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
  logoUrl = THERMAL_LOGO_PATH
): Promise<'shared' | 'downloaded'> {
  const blob = await renderThermal58mmPngBlob(ticket, logoUrl);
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
  };
}
