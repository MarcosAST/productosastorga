import { Ticket } from '../types/business';
import { CustomChartConfig } from './customCharts';
import { formatCurrency, formatDateShort } from './formatters';
import { getTicketPaymentSummary } from './paymentHelpers';
import { AppTheme, DEFAULT_LOGO_PATH, SurfaceMode, THERMAL_LOGO_PATH } from './themeManager';
import { getTicketItemTag, getTicketItemTipo, getTicketSummary } from './ticketAdjustments';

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
    const tag = tipo !== 'Venta' ? ` [${getTicketItemTag(it)}]` : '';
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

const thermalLogoDataUrlCache = new Map<string, string>();

export async function prepareCrispThermalLogoDataUrl(
  src = THERMAL_LOGO_PATH,
  targetWidth = 960
): Promise<string> {
  const cacheKey = `${src}::${targetWidth}`;
  const cached = thermalLogoDataUrlCache.get(cacheKey);
  if (cached) return cached;

  const resolved = await resolveLogoDataUrl(src);
  const img = await loadImageElement(resolved, false);
  if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
    return resolved || src;
  }

  const outW = Math.min(targetWidth, img.naturalWidth);
  const outH = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * outW));
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return resolved || src;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, outW, outH);
  drawCrispImage(ctx, img, 0, 0, outW, outH, 1);

  try {
    const dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.startsWith('data:')) {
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
  img: HTMLImageElement,
  x: number,
  y: number,
  dw: number,
  dh: number,
  dpr = 2
): void {
  const targetW = Math.max(1, Math.round(dw * dpr));
  const targetH = Math.max(1, Math.round(dh * dpr));
  let curW = img.naturalWidth || img.width;
  let curH = img.naturalHeight || img.height;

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
    const label =
      tipo !== 'Venta'
        ? `${it.cantidad} × ${it.productoNombre} [${getTicketItemTag(it)}]`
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
        ? (() => {
            const ref =
              layout.item.valorReferenciaUnitario !== undefined
                ? ` · ref. ${formatCurrency(layout.item.valorReferenciaUnitario)} c/u`
                : '';
            const roleTxt =
              layout.item.cambioRol === 'Recibido'
                ? layout.item.regresarInventario !== false
                  ? 'Recibido (reingresa a stock)'
                  : 'Recibido (dañado/merma)'
                : layout.item.cambioRol === 'Entregado'
                ? 'Entregado por cambio'
                : 'Cambio físico sin costo';
            return `${roleTxt}${ref}${layout.item.motivo ? ` · ${layout.item.motivo}` : ''}`;
          })()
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
  const dpr = 2;
  const width = 384; // Exact 58mm thermal width
  const padX = 8;
  const contentW = width - padX * 2;

  const resolvedSrc = await resolveLogoDataUrl(logoUrl);
  const logoImg =
    (await loadImageElement(resolvedSrc, false)) ||
    (await loadImageElement(THERMAL_LOGO_PATH, false));

  const leftZoneW = Math.round((width * 2) / 3); // 256px (2/3)
  const logoMaxW = leftZoneW - 8;
  const logoMaxH = 190;
  let logoDw = 0;
  let logoDh = 0;
  if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
    const scale = Math.min(logoMaxW / logoImg.naturalWidth, logoMaxH / logoImg.naturalHeight);
    logoDw = Math.max(48, Math.round(logoImg.naturalWidth * scale));
    logoDh = Math.max(48, Math.round(logoImg.naturalHeight * scale));
  }

  const textX = leftZoneW + 4;
  const textMaxW = width - textX - 4;
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;
  let brandFontSize = 24;
  while (brandFontSize > 16) {
    mCtx.font = `800 ${brandFontSize}px system-ui, -apple-system, sans-serif`;
    if (
      mCtx.measureText('Productos').width <= textMaxW &&
      mCtx.measureText('Astorga').width <= textMaxW
    ) {
      break;
    }
    brandFontSize -= 1;
  }
  const headerH = Math.max(logoDh + 6, brandFontSize * 2.5);

  mCtx.font = '700 15px system-ui, -apple-system, sans-serif';
  const itemLayouts = ticket.items.map((it) => {
    const tipo = getTicketItemTipo(it);
    const title = tipo !== 'Venta' ? `${it.productoNombre} [${getTicketItemTag(it)}]` : it.productoNombre;
    return {
      item: it,
      tipo,
      lines: wrapTextLines(mCtx, title, contentW),
    };
  });

  const itemsH = itemLayouts.reduce(
    (sum, l) => sum + l.lines.length * 19 + 24 + (l.item.motivo ? 17 : 0),
    0
  );
  const adjH =
    (summary.devolucionesMonto > 0 || summary.descuentoMonto > 0 ? 22 : 0) +
    (summary.devolucionesMonto > 0 ? 20 : 0) +
    (summary.descuentoMonto > 0 ? 20 : 0);
  const metaRowsCount = 3 + (showClientOnTicket ? 1 : 0);
  const paymentExtraH = payment.saldoPendiente > 0 ? 40 : 0;

  const totalHeight =
    16 +
    headerH +
    62 + // location + IG + WA
    metaRowsCount * 20 +
    20 +
    Math.max(24, itemsH) +
    20 +
    adjH +
    82 +
    paymentExtraH +
    46;

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = totalHeight * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, totalHeight);

  let y = 12;

  // Header: 2/3 left logo + 1/3 right Productos Astorga
  if (logoImg && logoDw > 0 && logoDh > 0) {
    const logoX = Math.max(2, Math.round((leftZoneW - 6 - logoDw) / 2));
    const logoY = y + Math.round((headerH - logoDh) / 2);
    drawCrispImage(ctx, logoImg, logoX, logoY, logoDw, logoDh, dpr);
  }
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${brandFontSize}px system-ui, -apple-system, sans-serif`;
  const centerY = y + headerH / 2;
  const lineStep = Math.round(brandFontSize * 1.18);
  ctx.fillText('Productos', textX, centerY - lineStep * 0.5);
  ctx.fillText('Astorga', textX, centerY + lineStep * 0.5);
  ctx.textBaseline = 'alphabetic';
  y += headerH + 6;

  ctx.textAlign = 'center';
  ctx.font = '500 13px system-ui, -apple-system, sans-serif';
  ctx.fillText(BUSINESS_BRANDING.location, width / 2, y + 12);
  ctx.fillText(`IG: ${BUSINESS_BRANDING.instagram}`, width / 2, y + 29);
  ctx.fillText(`Cel / WA: ${BUSINESS_BRANDING.phone}`, width / 2, y + 46);
  y += 58;

  const drawDash = () => {
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(width - padX, y);
    ctx.stroke();
    ctx.setLineDash([]);
    y += 16;
  };

  drawDash();

  const meta: Array<[string, string, boolean]> = [
    ['Folio:', ticket.folio, true],
    ['Fecha:', formatDateShort(ticket.fecha), false],
    ...(showClientOnTicket ? [['Cliente:', ticket.clienteNombre, false] as [string, string, boolean]] : []),
    ['Ruta:', ticket.ruta, false],
  ];
  for (const [k, v, bold] of meta) {
    ctx.textAlign = 'left';
    ctx.font = '700 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(k, padX, y);
    ctx.textAlign = 'right';
    ctx.font = `${bold ? '700' : '500'} 14px system-ui, -apple-system, sans-serif`;
    ctx.fillText(v.slice(0, 30), width - padX, y);
    y += 20;
  }

  y -= 4;
  drawDash();

  for (const layout of itemLayouts) {
    const it = layout.item;
    ctx.textAlign = 'left';
    ctx.font = '700 14px system-ui, -apple-system, sans-serif';
    for (const line of layout.lines) {
      ctx.fillText(line, padX, y);
      y += 18;
    }
    const unitStr =
      layout.tipo === 'Cortesía' || layout.tipo === 'Cambio'
        ? '$0.00'
        : formatCurrency(it.precioUnitario);
    const subStr =
      layout.tipo === 'Devolución'
        ? `-${formatCurrency(Math.abs(it.subtotal))}`
        : formatCurrency(it.subtotal);
    ctx.font = '500 13.5px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${it.cantidad} x ${unitStr}`, padX, y);
    ctx.textAlign = 'right';
    ctx.font = '700 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(subStr, width - padX, y);
    y += 22;

    if (it.motivo) {
      ctx.textAlign = 'left';
      ctx.font = '500 12px system-ui, -apple-system, sans-serif';
      ctx.fillText(`(${it.motivo.slice(0, 36)})`, padX + 6, y - 4);
      y += 16;
    }
  }

  drawDash();

  if (summary.devolucionesMonto > 0 || summary.descuentoMonto > 0) {
    ctx.font = '500 13.5px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Subtotal:', padX, y);
    ctx.textAlign = 'right';
    ctx.fillText(formatCurrency(summary.subtotalBruto), width - padX, y);
    y += 20;

    if (summary.devolucionesMonto > 0) {
      ctx.textAlign = 'left';
      ctx.fillText('Devoluciones:', padX, y);
      ctx.textAlign = 'right';
      ctx.fillText(`-${formatCurrency(summary.devolucionesMonto)}`, width - padX, y);
      y += 20;
    }
    if (summary.descuentoMonto > 0) {
      ctx.textAlign = 'left';
      const dLabel =
        summary.descuentoTipo === 'porcentaje' && summary.descuentoValor > 0
          ? `Desc. (${summary.descuentoValor}%):`
          : 'Descuento:';
      ctx.fillText(dLabel, padX, y);
      ctx.textAlign = 'right';
      ctx.fillText(`-${formatCurrency(summary.descuentoMonto)}`, width - padX, y);
      y += 20;
    }
  }

  ctx.font = '500 14px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Piezas:', padX, y);
  ctx.textAlign = 'right';
  ctx.font = '700 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(String(ticket.totalPiezas), width - padX, y);
  y += 24;

  ctx.font = '800 18px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TOTAL:', padX, y);
  ctx.textAlign = 'right';
  ctx.fillText(formatCurrency(ticket.totalImporte), width - padX, y);
  y += 22;

  ctx.textAlign = 'left';
  ctx.font = '600 13.5px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Pago: ${payment.estadoPago} (${payment.metodoPago})`, padX, y);
  y += 19;

  if (payment.saldoPendiente > 0) {
    ctx.font = '500 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Abonado: ${formatCurrency(payment.montoPagado)}`, padX, y);
    y += 18;
    ctx.font = '700 13.5px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Saldo pendiente: ${formatCurrency(payment.saldoPendiente)}`, padX, y);
    y += 20;
  }

  y += 2;
  drawDash();

  ctx.textAlign = 'center';
  ctx.font = '600 13px system-ui, -apple-system, sans-serif';
  ctx.fillText('¡Gracias por su preferencia!', width / 2, y + 2);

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
  ticket: Ticket
): Promise<'shared' | 'downloaded'> {
  const blob = await renderThermal58mmPngBlob(ticket, THERMAL_LOGO_PATH);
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
