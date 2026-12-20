import { DEFAULT_LOGO_PATH, THERMAL_LOGO_PATH } from './themeManager';

export const THERMAL_CANVAS_WIDTH = 384;
/** Standard 203 DPI 58mm thermal printhead density (8 dots/mm = 80 dots/cm) */
export const THERMAL_PX_PER_CM = 80;
export const THERMAL_MIN_LENGTH_CM = 8;
export const THERMAL_MAX_LENGTH_CM = 30;
export const THERMAL_DEFAULT_CANVAS_HEIGHT = 640; // 8 cm
export const THERMAL_MIN_CANVAS_HEIGHT = 80;
export const THERMAL_MAX_CANVAS_HEIGHT = 2400; // 30 cm

export type ThermalBlockId =
  | 'logo'
  | 'brand'
  | 'contact'
  | 'customNote'
  | 'metadata'
  | 'items'
  | 'totals'
  | 'footer';

export type ThermalElementKind = ThermalBlockId | 'text' | 'line';

/** Legacy block ID support for backward compatibility when migrating saved templates */
type LegacyThermalBlockId = ThermalBlockId | 'header';

export type ThermalHeaderLayout =
  | 'logo-left'
  | 'logo-right'
  | 'logo-top'
  | 'logo-only'
  | 'text-only';

export type ThermalAlign = 'left' | 'center' | 'right';
export type ThermalLogoSource = 'sketch' | 'brand' | 'custom' | 'none';
export type ThermalFontFamily = 'mono' | 'sans' | 'serif' | 'rounded';
export type ThermalLineSpacing = 'compact' | 'normal' | 'relaxed';
export type ThermalMetadataLayout = 'stacked' | 'two-columns';
export type ThermalTotalsScale = 'normal' | 'large';
export type ThermalLineStyle = 'dashed' | 'solid' | 'double';

export interface ThermalLayoutRow {
  id: string;
  blocks: ThermalBlockId[];
  splitPercent?: number;
}

/** A freely positioned element on the 384px-wide 58mm thermal canvas */
export interface ThermalFreeElement {
  id: string;
  kind: ThermalElementKind;
  /** X position in canonical 384px canvas coordinates */
  x: number;
  /** Y position in canonical 384px canvas coordinates */
  y: number;
  /** Width in canonical 384px canvas coordinates (24..384) */
  w: number;
  /** Optional explicit box height (used for 'logo' max height and 'line' thickness) */
  h?: number;
  /** Layer order — higher renders on top */
  z: number;
  visible: boolean;
  /** Custom content for 'text' elements */
  text?: string;
  /** Optional per-element typography overrides (supported on all text blocks) */
  fontFamily?: ThermalFontFamily;
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  underline?: boolean;
  uppercase?: boolean;
  letterSpacing?: number;
  lineHeightFactor?: number;
  align?: ThermalAlign;
  /** Line style for 'line' elements */
  lineStyle?: ThermalLineStyle;
  /** Snapshot of rendered height in structure mode (used so extra items push lower elements down) */
  editorHeight?: number;
}

export interface ThermalReceiptConfig {
  version: 3;
  logoSource: ThermalLogoSource;
  customLogoDataUrl?: string;
  headerLayout: ThermalHeaderLayout;
  logoWidthPercent: number;
  logoMaxHeightPx: number;
  brandTitle: string;
  brandFontSize: number;
  headerBrandFontFamily: ThermalFontFamily;
  headerAlign: ThermalAlign;
  fontFamily: ThermalFontFamily;
  bodyFontSize: number;
  lineSpacing: ThermalLineSpacing;
  locationText: string;
  instagramText: string;
  phoneText: string;
  contactAlign: ThermalAlign;
  customHeaderNote: string;
  customNoteAlign: ThermalAlign;
  showFolio: boolean;
  showFecha: boolean;
  showCliente: boolean;
  showRuta: boolean;
  metadataAlign: ThermalAlign;
  metadataLayout: ThermalMetadataLayout;
  labelFolio: string;
  labelFecha: string;
  labelCliente: string;
  labelRuta: string;
  labelPiezas: string;
  labelTotal: string;
  totalsScale: ThermalTotalsScale;
  showPaymentDetails: boolean;
  footerText: string;
  footerSubtext: string;
  footerAlign: ThermalAlign;
  /** Height of the 58mm canvas in canonical 384px-space pixels */
  canvasHeight: number;
  /** Automatically trim unused blank paper below the lowest printable element */
  autoTrimBottom: boolean;
  /** Automatically close vertical white gaps between bands of elements */
  autoFillGaps: boolean;
  /** Target spacing (px) between packed vertical bands when autoFillGaps is ON */
  sectionGapPx: number;
  /** Automatically adapt content spacing/scale to match targetLengthCm */
  autoFitToLength: boolean;
  /** Chosen printed ticket length in cm (minimum 8 cm) */
  targetLengthCm: number;
  /** Bottom padding in canonical px kept below the last element */
  bottomMarginPx: number;
  /** Proportional scale factor for the entire composed note (0.55–1.25) */
  noteScale: number;
  /** Horizontal shift of the entire note in canonical px (-100..100) */
  noteOffsetX: number;
  /** Vertical shift of the entire note in canonical px (-100..100) */
  noteOffsetY: number;
  /** Optional subtle snap-to-guides toggle (false = pure 1px raw freedom) */
  snapToGuides: boolean;
  /** Bluetooth ESC/POS mode: 'fast' uses crisp native printer fonts + cropped logo; 'design' sends full-ticket raster */
  bluetoothPrintMode: 'fast' | 'design';
  /** Logo binarization threshold for crisp thermal printing (105 = cleanest white, 210 = darkest ink) */
  logoContrast: number;
  /** Logo print rendering mode: 'auto' detects sketch vs photo; 'sharp' forces crisp B/W; 'dither' forces halftone */
  logoRenderMode: 'auto' | 'sharp' | 'dither';
  /** Free pixel-positioned elements (core blocks + custom text boxes + divider lines) */
  freeElements: ThermalFreeElement[];
  /** Kept for legacy compatibility / backup viewers */
  layoutRows: ThermalLayoutRow[];
  blockOrder: ThermalBlockId[];
  hiddenBlocks: ThermalBlockId[];
}

export const ALL_THERMAL_BLOCKS: ThermalBlockId[] = [
  'logo',
  'brand',
  'contact',
  'customNote',
  'metadata',
  'items',
  'totals',
  'footer',
];

export const THERMAL_BLOCK_LABELS: Record<ThermalBlockId, string> = {
  logo: 'Imagen / logo',
  brand: 'Nombre del negocio',
  contact: 'Datos de contacto',
  customNote: 'Aviso personalizado',
  metadata: 'Datos de la nota',
  items: 'Lista de productos y cambios',
  totals: 'Piezas, Total y pago',
  footer: 'Mensaje de cierre / pie',
};

export const THERMAL_BLOCK_SHORT_LABELS: Record<ThermalBlockId, string> = {
  logo: 'Logo',
  brand: 'Nombre',
  contact: 'Contacto',
  customNote: 'Aviso',
  metadata: 'Datos',
  items: 'Productos',
  totals: 'Totales',
  footer: 'Cierre',
};

export function getThermalElementLabel(el: ThermalFreeElement): string {
  if (el.kind === 'text') {
    const clean = (el.text || '').trim().replace(/\s+/g, ' ');
    return clean ? (clean.length > 20 ? `${clean.slice(0, 20)}…` : clean) : 'Texto libre';
  }
  if (el.kind === 'line') {
    return el.lineStyle === 'solid'
      ? 'Línea sólida'
      : el.lineStyle === 'double'
      ? 'Línea doble'
      : 'Línea punteada';
  }
  return THERMAL_BLOCK_SHORT_LABELS[el.kind];
}

export function getThermalElementFullLabel(el: ThermalFreeElement): string {
  if (el.kind === 'text') return 'Texto libre';
  if (el.kind === 'line') return 'Línea divisoria';
  return THERMAL_BLOCK_LABELS[el.kind];
}

export const THERMAL_FONT_OPTIONS: Array<{
  id: ThermalFontFamily;
  label: string;
  description: string;
  cssFamily: string;
  canvasFamily: string;
  sample: string;
}> = [
  {
    id: 'mono',
    label: 'Térmica clásica',
    description: 'Monoespaciada tipo ticket',
    cssFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    canvasFamily: '"JetBrains Mono", ui-monospace, Menlo, monospace',
    sample: 'Aa Bb 123',
  },
  {
    id: 'sans',
    label: 'Moderna limpia',
    description: 'Sans-serif fácil de leer',
    cssFamily: '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
    canvasFamily: '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
    sample: 'Aa Bb 123',
  },
  {
    id: 'rounded',
    label: 'Editorial',
    description: 'Títulos con personalidad',
    cssFamily: '"Bricolage Grotesque", system-ui, sans-serif',
    canvasFamily: '"Bricolage Grotesque", system-ui, sans-serif',
    sample: 'Aa Bb 123',
  },
  {
    id: 'serif',
    label: 'Clásica con remates',
    description: 'Estilo tradicional impreso',
    cssFamily: 'Georgia, "Times New Roman", serif',
    canvasFamily: 'Georgia, "Times New Roman", serif',
    sample: 'Aa Bb 123',
  },
];

export function getThermalFontCssStack(family?: ThermalFontFamily): string {
  return (
    THERMAL_FONT_OPTIONS.find((f) => f.id === family)?.cssFamily ||
    THERMAL_FONT_OPTIONS[0].cssFamily
  );
}

export function getThermalFontCanvasStack(family?: ThermalFontFamily): string {
  return (
    THERMAL_FONT_OPTIONS.find((f) => f.id === family)?.canvasFamily ||
    THERMAL_FONT_OPTIONS[0].canvasFamily
  );
}

export function getThermalLineHeight(spacing?: ThermalLineSpacing): number {
  if (spacing === 'compact') return 1.18;
  if (spacing === 'relaxed') return 1.5;
  return 1.32;
}

export function isTextThermalElement(kind: ThermalElementKind): boolean {
  return kind !== 'logo' && kind !== 'line';
}

export interface ResolvedElementTypography {
  fontFamily: ThermalFontFamily;
  fontSizePt: number;
  fontPx: number;
  isBold: boolean;
  isItalic: boolean;
  fontWeightNum: number;
  fontStyleCss: 'normal' | 'italic';
  underline: boolean;
  uppercase: boolean;
  letterSpacingPx: number;
  lineHeight: number;
  align: ThermalAlign;
  hasCustomStyle: boolean;
}

/**
 * Single source of truth for per-element typography across live editor,
 * browser 58mm print, Safari PNG export, and Bluetooth ESC/POS printing.
 */
export function resolveElementTypography(
  el: ThermalFreeElement,
  config: ThermalReceiptConfig
): ResolvedElementTypography {
  const isNarrow = el.w < 210;
  const globalLineH = getThermalLineHeight(config.lineSpacing);

  let defaultFamily: ThermalFontFamily = config.fontFamily;
  let defaultPt: number = config.bodyFontSize;
  let defaultBold = false;
  let defaultAlign: ThermalAlign = 'left';
  let defaultLineH: number = globalLineH;
  let scaleFactor = 1.4;

  switch (el.kind) {
    case 'brand':
      defaultFamily = config.headerBrandFontFamily;
      defaultPt = config.brandFontSize;
      defaultBold = true;
      defaultAlign = config.headerAlign;
      defaultLineH = 1.15;
      scaleFactor = 1.75;
      break;
    case 'text':
      defaultFamily = config.fontFamily;
      defaultPt = 13;
      defaultBold = true;
      defaultAlign = 'center';
      defaultLineH = 1.2;
      scaleFactor = 1.45;
      break;
    case 'contact':
      defaultPt = Math.max(6.8, Math.round((config.bodyFontSize - 0.7) * 10) / 10);
      defaultAlign = config.contactAlign;
      break;
    case 'customNote':
      defaultPt = Math.max(6.8, Math.round((config.bodyFontSize - 0.7) * 10) / 10);
      defaultBold = true;
      defaultAlign = config.customNoteAlign;
      break;
    case 'footer':
      defaultPt = Math.max(6.8, Math.round((config.bodyFontSize - 0.7) * 10) / 10);
      defaultAlign = config.footerAlign;
      break;
    case 'metadata':
      defaultPt = config.bodyFontSize;
      defaultAlign = config.metadataAlign;
      break;
    case 'items':
    case 'totals':
    default:
      defaultPt = config.bodyFontSize;
      defaultAlign = 'left';
      break;
  }

  const fontFamily = el.fontFamily || defaultFamily;
  const fontSizePt =
    typeof el.fontSize === 'number' && Number.isFinite(el.fontSize)
      ? Math.round(clamp(el.fontSize, 6.5, 40, defaultPt) * 2) / 2
      : defaultPt;

  let rawPx = Math.round(fontSizePt * scaleFactor * 10) / 10;
  // Preserve historical narrow-column scaling only when no explicit per-element fontSize is set
  if (el.fontSize === undefined && isNarrow) {
    if (el.kind === 'contact' || el.kind === 'customNote' || el.kind === 'footer') {
      rawPx = Math.max(9, Math.round((rawPx - 1) * 10) / 10);
    } else if (el.kind === 'metadata' || el.kind === 'items' || el.kind === 'totals') {
      rawPx = Math.max(10, Math.round((rawPx - 1.5) * 10) / 10);
    }
  }

  const isBold =
    el.fontWeight === 'bold' ? true : el.fontWeight === 'normal' ? false : defaultBold;
  const isItalic = el.fontStyle === 'italic';
  const underline = Boolean(el.underline);
  const uppercase = Boolean(el.uppercase);
  const letterSpacingPx =
    typeof el.letterSpacing === 'number' && Number.isFinite(el.letterSpacing)
      ? Math.round(clamp(el.letterSpacing, -1, 5, 0) * 10) / 10
      : el.kind === 'brand'
      ? -0.3
      : 0;
  const lineHeight =
    typeof el.lineHeightFactor === 'number' && Number.isFinite(el.lineHeightFactor)
      ? Math.round(clamp(el.lineHeightFactor, 0.9, 2.2, defaultLineH) * 100) / 100
      : defaultLineH;
  const align = el.align || defaultAlign;

  const hasCustomStyle =
    el.fontFamily !== undefined ||
    el.fontSize !== undefined ||
    el.fontWeight !== undefined ||
    el.fontStyle !== undefined ||
    el.underline === true ||
    el.uppercase === true ||
    el.letterSpacing !== undefined ||
    el.lineHeightFactor !== undefined;

  return {
    fontFamily,
    fontSizePt,
    fontPx: rawPx,
    isBold,
    isItalic,
    fontWeightNum: isBold
      ? el.kind === 'brand' || el.kind === 'text'
        ? 800
        : 700
      : el.kind === 'customNote'
      ? 400
      : 500,
    fontStyleCss: isItalic ? 'italic' : 'normal',
    underline,
    uppercase,
    letterSpacingPx,
    lineHeight,
    align,
    hasCustomStyle,
  };
}

export function makeRowId(seed?: string): string {
  if (seed) return `row-${seed}`;
  return `row-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function makeElementId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createFreeTextElement(
  existing: ThermalFreeElement[],
  overrides?: Partial<ThermalFreeElement>
): ThermalFreeElement {
  const maxZ = existing.reduce((m, e) => Math.max(m, e.z), 0);
  const offset = (existing.filter((e) => e.kind === 'text').length % 5) * 18;
  return {
    id: makeElementId('text'),
    kind: 'text',
    x: 24,
    y: 40 + offset,
    w: 220,
    z: maxZ + 1,
    visible: true,
    text: 'Escribe tu texto aquí',
    fontFamily: 'sans',
    fontSize: 13,
    fontWeight: 'bold',
    fontStyle: 'normal',
    align: 'center',
    ...overrides,
  };
}

export function createFreeLineElement(
  existing: ThermalFreeElement[],
  overrides?: Partial<ThermalFreeElement>
): ThermalFreeElement {
  const maxZ = existing.reduce((m, e) => Math.max(m, e.z), 0);
  const offset = (existing.filter((e) => e.kind === 'line').length % 5) * 18;
  return {
    id: makeElementId('line'),
    kind: 'line',
    x: 8,
    y: 180 + offset,
    w: 368,
    h: 12,
    z: maxZ + 1,
    visible: true,
    lineStyle: 'dashed',
    ...overrides,
  };
}

export const DEFAULT_LAYOUT_ROWS: ThermalLayoutRow[] = [
  { id: 'row-logo-brand', blocks: ['logo', 'brand'], splitPercent: 66 },
  { id: 'row-contact', blocks: ['contact'] },
  { id: 'row-note', blocks: ['customNote'] },
  { id: 'row-meta', blocks: ['metadata'] },
  { id: 'row-items', blocks: ['items'] },
  { id: 'row-totals', blocks: ['totals'] },
  { id: 'row-footer', blocks: ['footer'] },
];

export function cloneElements(elements: ThermalFreeElement[]): ThermalFreeElement[] {
  return elements.map((e) => ({ ...e }));
}

export const DEFAULT_FREE_ELEMENTS: ThermalFreeElement[] = [
  { id: 'el-logo', kind: 'logo', x: 8, y: 12, w: 238, h: 150, z: 1, visible: true },
  { id: 'el-brand', kind: 'brand', x: 254, y: 54, w: 122, z: 2, visible: true, align: 'left' },
  { id: 'el-contact', kind: 'contact', x: 8, y: 170, w: 368, z: 3, visible: true },
  { id: 'el-customNote', kind: 'customNote', x: 8, y: 232, w: 368, z: 4, visible: true },
  { id: 'el-line-1', kind: 'line', x: 8, y: 236, w: 368, h: 10, z: 5, visible: true, lineStyle: 'dashed' },
  { id: 'el-metadata', kind: 'metadata', x: 8, y: 252, w: 368, z: 6, visible: true },
  { id: 'el-line-2', kind: 'line', x: 8, y: 332, w: 368, h: 10, z: 7, visible: true, lineStyle: 'dashed' },
  { id: 'el-items', kind: 'items', x: 8, y: 348, w: 368, z: 8, visible: true, editorHeight: 96 },
  { id: 'el-line-3', kind: 'line', x: 8, y: 454, w: 368, h: 10, z: 9, visible: true, lineStyle: 'dashed' },
  { id: 'el-totals', kind: 'totals', x: 8, y: 470, w: 368, z: 10, visible: true, editorHeight: 82 },
  { id: 'el-line-4', kind: 'line', x: 8, y: 562, w: 368, h: 10, z: 11, visible: true, lineStyle: 'dashed' },
  { id: 'el-footer', kind: 'footer', x: 8, y: 576, w: 368, z: 12, visible: true },
];

export const DEFAULT_THERMAL_TEMPLATE: ThermalReceiptConfig = {
  version: 3,
  logoSource: 'sketch',
  headerLayout: 'logo-left',
  logoWidthPercent: 66,
  logoMaxHeightPx: 118,
  brandTitle: 'Productos Astorga',
  brandFontSize: 13,
  headerBrandFontFamily: 'sans',
  headerAlign: 'left',
  fontFamily: 'mono',
  bodyFontSize: 10,
  lineSpacing: 'normal',
  locationText: 'Guamúchil, Sinaloa.',
  instagramText: 'IG: @productos_astorga',
  phoneText: 'Cel / WA: 673 147 5446',
  contactAlign: 'center',
  customHeaderNote: '',
  customNoteAlign: 'center',
  showFolio: true,
  showFecha: true,
  showCliente: true,
  showRuta: true,
  metadataAlign: 'left',
  metadataLayout: 'stacked',
  labelFolio: 'Folio:',
  labelFecha: 'Fecha:',
  labelCliente: 'Cliente:',
  labelRuta: 'Ruta:',
  labelPiezas: 'Piezas:',
  labelTotal: 'TOTAL:',
  totalsScale: 'normal',
  showPaymentDetails: true,
  footerText: '¡Gracias por su preferencia!',
  footerSubtext: '',
  footerAlign: 'center',
  canvasHeight: THERMAL_DEFAULT_CANVAS_HEIGHT,
  autoTrimBottom: true,
  autoFillGaps: true,
  sectionGapPx: 10,
  autoFitToLength: false,
  targetLengthCm: 8,
  bottomMarginPx: 10,
  noteScale: 1,
  noteOffsetX: 0,
  noteOffsetY: 0,
  snapToGuides: false,
  bluetoothPrintMode: 'fast',
  logoContrast: 150,
  logoRenderMode: 'auto',
  freeElements: cloneElements(DEFAULT_FREE_ELEMENTS),
  layoutRows: DEFAULT_LAYOUT_ROWS.map((r) => ({ ...r, blocks: [...r.blocks] })),
  blockOrder: [...ALL_THERMAL_BLOCKS],
  hiddenBlocks: [],
};

/** Built-in quick freeform presets (in canonical 384px coordinates) */
export const THERMAL_LAYOUT_PRESETS: Array<{
  id: string;
  label: string;
  canvasHeight: number;
  elements: ThermalFreeElement[];
  contactAlign?: ThermalAlign;
  headerAlign?: ThermalAlign;
  metadataAlign?: ThermalAlign;
}> = [
  {
    id: 'logo-brand',
    label: 'Logo | Nombre',
    canvasHeight: 620,
    contactAlign: 'center',
    headerAlign: 'left',
    metadataAlign: 'left',
    elements: cloneElements(DEFAULT_FREE_ELEMENTS),
  },
  {
    id: 'logo-contact',
    label: 'Logo | Contacto',
    canvasHeight: 590,
    contactAlign: 'left',
    headerAlign: 'center',
    metadataAlign: 'left',
    elements: [
      { id: 'el-logo', kind: 'logo', x: 8, y: 12, w: 168, h: 132, z: 1, visible: true },
      { id: 'el-contact', kind: 'contact', x: 184, y: 38, w: 192, z: 2, visible: true },
      { id: 'el-brand', kind: 'brand', x: 8, y: 154, w: 368, z: 3, visible: true, align: 'center' },
      { id: 'el-customNote', kind: 'customNote', x: 8, y: 188, w: 368, z: 4, visible: true },
      { id: 'el-line-1', kind: 'line', x: 8, y: 196, w: 368, h: 10, z: 5, visible: true, lineStyle: 'dashed' },
      { id: 'el-metadata', kind: 'metadata', x: 8, y: 212, w: 368, z: 6, visible: true },
      { id: 'el-line-2', kind: 'line', x: 8, y: 294, w: 368, h: 10, z: 7, visible: true, lineStyle: 'dashed' },
      { id: 'el-items', kind: 'items', x: 8, y: 310, w: 368, z: 8, visible: true, editorHeight: 96 },
      { id: 'el-line-3', kind: 'line', x: 8, y: 416, w: 368, h: 10, z: 9, visible: true, lineStyle: 'dashed' },
      { id: 'el-totals', kind: 'totals', x: 8, y: 432, w: 368, z: 10, visible: true, editorHeight: 82 },
      { id: 'el-line-4', kind: 'line', x: 8, y: 524, w: 368, h: 10, z: 11, visible: true, lineStyle: 'dashed' },
      { id: 'el-footer', kind: 'footer', x: 8, y: 540, w: 368, z: 12, visible: true },
    ],
  },
  {
    id: 'logo-meta',
    label: 'Logo | Datos',
    canvasHeight: 590,
    contactAlign: 'center',
    headerAlign: 'center',
    metadataAlign: 'left',
    elements: [
      { id: 'el-logo', kind: 'logo', x: 8, y: 12, w: 164, h: 128, z: 1, visible: true },
      { id: 'el-metadata', kind: 'metadata', x: 180, y: 26, w: 196, z: 2, visible: true },
      { id: 'el-brand', kind: 'brand', x: 8, y: 148, w: 368, z: 3, visible: true, align: 'center' },
      { id: 'el-contact', kind: 'contact', x: 8, y: 182, w: 368, z: 4, visible: true },
      { id: 'el-customNote', kind: 'customNote', x: 8, y: 242, w: 368, z: 5, visible: true },
      { id: 'el-line-1', kind: 'line', x: 8, y: 252, w: 368, h: 10, z: 6, visible: true, lineStyle: 'dashed' },
      { id: 'el-items', kind: 'items', x: 8, y: 268, w: 368, z: 7, visible: true, editorHeight: 96 },
      { id: 'el-line-2', kind: 'line', x: 8, y: 374, w: 368, h: 10, z: 8, visible: true, lineStyle: 'dashed' },
      { id: 'el-totals', kind: 'totals', x: 8, y: 390, w: 368, z: 9, visible: true, editorHeight: 82 },
      { id: 'el-line-3', kind: 'line', x: 8, y: 482, w: 368, h: 10, z: 10, visible: true, lineStyle: 'dashed' },
      { id: 'el-footer', kind: 'footer', x: 8, y: 498, w: 368, z: 11, visible: true },
    ],
  },
  {
    id: 'stacked',
    label: 'Todo apilado',
    canvasHeight: 670,
    contactAlign: 'center',
    headerAlign: 'center',
    metadataAlign: 'left',
    elements: [
      { id: 'el-logo', kind: 'logo', x: 82, y: 12, w: 220, h: 144, z: 1, visible: true },
      { id: 'el-brand', kind: 'brand', x: 8, y: 164, w: 368, z: 2, visible: true, align: 'center' },
      { id: 'el-contact', kind: 'contact', x: 8, y: 202, w: 368, z: 3, visible: true },
      { id: 'el-customNote', kind: 'customNote', x: 8, y: 264, w: 368, z: 4, visible: true },
      { id: 'el-line-1', kind: 'line', x: 8, y: 274, w: 368, h: 10, z: 5, visible: true, lineStyle: 'dashed' },
      { id: 'el-metadata', kind: 'metadata', x: 8, y: 290, w: 368, z: 6, visible: true },
      { id: 'el-line-2', kind: 'line', x: 8, y: 372, w: 368, h: 10, z: 7, visible: true, lineStyle: 'dashed' },
      { id: 'el-items', kind: 'items', x: 8, y: 388, w: 368, z: 8, visible: true, editorHeight: 96 },
      { id: 'el-line-3', kind: 'line', x: 8, y: 494, w: 368, h: 10, z: 9, visible: true, lineStyle: 'dashed' },
      { id: 'el-totals', kind: 'totals', x: 8, y: 510, w: 368, z: 10, visible: true, editorHeight: 82 },
      { id: 'el-line-4', kind: 'line', x: 8, y: 602, w: 368, h: 10, z: 11, visible: true, lineStyle: 'dashed' },
      { id: 'el-footer', kind: 'footer', x: 8, y: 618, w: 368, z: 12, visible: true },
    ],
  },
];

const STORAGE_KEY = 'astorga_thermal_template_v1';
const listeners = new Set<(config: ThermalReceiptConfig) => void>();

function clamp(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function normalizeFontFamily(v: unknown, fb: ThermalFontFamily): ThermalFontFamily {
  return v === 'mono' || v === 'sans' || v === 'serif' || v === 'rounded' ? v : fb;
}

function normalizeAlign(v: unknown, fb: ThermalAlign): ThermalAlign {
  return v === 'left' || v === 'center' || v === 'right' ? v : fb;
}

function flattenLayoutRows(rows: ThermalLayoutRow[]): ThermalBlockId[] {
  const out: ThermalBlockId[] = [];
  for (const r of rows) {
    for (const b of r.blocks) {
      if (!out.includes(b)) out.push(b);
    }
  }
  return out;
}

function buildRowsFromLegacy(
  rawOrder: unknown,
  headerLayout: ThermalHeaderLayout,
  logoWidthPercent: number
): ThermalLayoutRow[] {
  const legacyOrder: LegacyThermalBlockId[] = Array.isArray(rawOrder)
    ? (rawOrder as LegacyThermalBlockId[])
    : ['header', 'contact', 'customNote', 'metadata', 'items', 'totals', 'footer'];

  const rows: ThermalLayoutRow[] = [];
  const used = new Set<ThermalBlockId>();

  const pushUnique = (blocks: ThermalBlockId[], splitPercent?: number, id?: string) => {
    const clean = blocks.filter((b) => !used.has(b));
    if (clean.length === 0) return;
    clean.forEach((b) => used.add(b));
    rows.push({
      id: id || makeRowId(clean.join('-')),
      blocks: clean.slice(0, 2),
      ...(clean.length === 2 ? { splitPercent: clamp(Number(splitPercent), 20, 80, 50) } : {}),
    });
  };

  for (const rawId of legacyOrder) {
    if (rawId === 'header') {
      if (headerLayout === 'logo-left') {
        pushUnique(['logo', 'brand'], logoWidthPercent, 'row-logo-brand');
      } else if (headerLayout === 'logo-right') {
        pushUnique(['brand', 'logo'], 100 - logoWidthPercent, 'row-brand-logo');
      } else {
        pushUnique(['logo'], undefined, 'row-logo');
        pushUnique(['brand'], undefined, 'row-brand');
      }
    } else if (ALL_THERMAL_BLOCKS.includes(rawId as ThermalBlockId)) {
      pushUnique([rawId as ThermalBlockId]);
    }
  }

  for (const id of ALL_THERMAL_BLOCKS) {
    if (!used.has(id)) pushUnique([id]);
  }
  return rows;
}

export function sanitizeLayoutRows(rawRows: unknown): ThermalLayoutRow[] {
  const validSet = new Set<ThermalBlockId>(ALL_THERMAL_BLOCKS);
  const seen = new Set<ThermalBlockId>();
  const out: ThermalLayoutRow[] = [];

  if (Array.isArray(rawRows)) {
    rawRows.forEach((rawRow, idx) => {
      if (!rawRow || typeof rawRow !== 'object') return;
      const r = rawRow as Partial<ThermalLayoutRow>;
      const rawBlocks = Array.isArray(r.blocks) ? r.blocks : [];
      const cleanBlocks: ThermalBlockId[] = [];
      for (const b of rawBlocks) {
        if (
          typeof b === 'string' &&
          validSet.has(b as ThermalBlockId) &&
          !seen.has(b as ThermalBlockId) &&
          cleanBlocks.length < 2
        ) {
          seen.add(b as ThermalBlockId);
          cleanBlocks.push(b as ThermalBlockId);
        }
      }
      if (cleanBlocks.length === 0) return;
      const id =
        typeof r.id === 'string' && r.id.trim()
          ? r.id
          : `row-${cleanBlocks.join('-')}-${idx}`;
      out.push({
        id,
        blocks: cleanBlocks,
        ...(cleanBlocks.length === 2
          ? { splitPercent: clamp(Number(r.splitPercent), 20, 80, 50) }
          : {}),
      });
    });
  }

  for (const id of ALL_THERMAL_BLOCKS) {
    if (!seen.has(id)) out.push({ id: makeRowId(id), blocks: [id] });
  }
  return out;
}

/** Estimate height of a single core block in canonical 384px coordinates (used during migration) */
function estimateCoreBlockHeight(
  kind: ThermalBlockId,
  width: number,
  cfg: {
    logoMaxHeightPx: number;
    logoSource: ThermalLogoSource;
    brandTitle: string;
    brandFontSize: number;
    locationText: string;
    instagramText: string;
    phoneText: string;
    customHeaderNote: string;
    showFolio: boolean;
    showFecha: boolean;
    showCliente: boolean;
    showRuta: boolean;
    showPaymentDetails: boolean;
    footerText: string;
    footerSubtext: string;
    bodyFontSize: number;
    lineSpacing: ThermalLineSpacing;
  }
): number {
  const lineH = getThermalLineHeight(cfg.lineSpacing);
  const bodyPx = Math.max(10, cfg.bodyFontSize * 1.4);
  const rowStep = Math.round(bodyPx * lineH * 1.08);
  const smallStep = Math.round(Math.max(9.5, bodyPx - 1) * lineH * 1.06);

  switch (kind) {
    case 'logo':
      return cfg.logoSource === 'none'
        ? 40
        : Math.max(60, Math.min(240, Math.round(cfg.logoMaxHeightPx * 1.25)));
    case 'brand': {
      const words = cfg.brandTitle.trim().split(/\s+/).filter(Boolean).length || 1;
      const isNarrow = width < 220;
      const lines = isNarrow ? Math.min(3, words) : 1;
      return Math.max(28, Math.round(cfg.brandFontSize * 1.75 * 1.2 * lines + 4));
    }
    case 'contact': {
      const lines = [cfg.locationText, cfg.instagramText, cfg.phoneText].filter((s) =>
        s.trim()
      ).length;
      return Math.max(22, lines * smallStep + 6);
    }
    case 'customNote': {
      const txt = cfg.customHeaderNote.trim();
      if (!txt) return 24;
      return Math.max(24, txt.split(/\r?\n/).length * smallStep + 6);
    }
    case 'metadata': {
      const count = [cfg.showFolio, cfg.showFecha, cfg.showCliente, cfg.showRuta].filter(
        Boolean
      ).length;
      return Math.max(26, count * rowStep + 6);
    }
    case 'items':
      return 96;
    case 'totals':
      return Math.max(62, rowStep * (cfg.showPaymentDetails ? 4 : 3) + 18);
    case 'footer': {
      const lines =
        (cfg.footerText.trim() ? 1 : 0) +
        (cfg.footerSubtext.trim() ? cfg.footerSubtext.trim().split(/\r?\n/).length : 0);
      return Math.max(24, lines * smallStep + 8);
    }
  }
}

/** Migrate legacy v1/v2 row-based layout into free pixel coordinates */
function buildFreeElementsFromRows(
  rows: ThermalLayoutRow[],
  hiddenBlocks: Set<ThermalBlockId>,
  cfg: Parameters<typeof estimateCoreBlockHeight>[2] & { logoWidthPercent: number }
): { elements: ThermalFreeElement[]; canvasHeight: number } {
  const padX = 8;
  const contentW = THERMAL_CANVAS_WIDTH - padX * 2;
  const colGap = 8;
  const elements: ThermalFreeElement[] = [];
  let y = 12;
  let z = 1;
  let prevRow: ThermalLayoutRow | null = null;
  let lineIdx = 1;

  for (const row of rows) {
    const visibleInRow = row.blocks.filter((b) => {
      if (hiddenBlocks.has(b)) return false;
      if (b === 'customNote' && !cfg.customHeaderNote.trim()) return false;
      return true;
    });
    const isRowVisible = visibleInRow.length > 0;

    if (prevRow && isRowVisible) {
      const headerish = new Set<ThermalBlockId>(['logo', 'brand', 'contact', 'customNote']);
      const bothHeaderish =
        prevRow.blocks.every((b) => headerish.has(b)) &&
        row.blocks.every((b) => headerish.has(b));
      if (!bothHeaderish) {
        elements.push({
          id: `el-line-m-${lineIdx++}`,
          kind: 'line',
          x: padX,
          y: Math.round(y),
          w: contentW,
          h: 10,
          z: z++,
          visible: true,
          lineStyle: 'dashed',
        });
        y += 14;
      } else {
        y += 8;
      }
    }

    if (row.blocks.length === 2) {
      const splitPct = clamp(Number(row.splitPercent), 20, 80, 50);
      const leftW = Math.max(48, Math.round(((contentW - colGap) * splitPct) / 100));
      const rightW = Math.max(48, contentW - colGap - leftW);
      const leftH = estimateCoreBlockHeight(row.blocks[0], leftW, cfg);
      const rightH = estimateCoreBlockHeight(row.blocks[1], rightW, cfg);
      const rowH = Math.max(leftH, rightH);

      const leftKind = row.blocks[0];
      const rightKind = row.blocks[1];
      elements.push({
        id: `el-${leftKind}`,
        kind: leftKind,
        x: padX,
        y: Math.round(y + Math.max(0, (rowH - leftH) / 2)),
        w: leftW,
        ...(leftKind === 'logo' ? { h: Math.round(leftH) } : {}),
        ...(leftKind === 'items' ? { editorHeight: leftH } : {}),
        ...(leftKind === 'totals' ? { editorHeight: leftH } : {}),
        z: z++,
        visible: !hiddenBlocks.has(leftKind),
      });
      elements.push({
        id: `el-${rightKind}`,
        kind: rightKind,
        x: padX + leftW + colGap,
        y: Math.round(y + Math.max(0, (rowH - rightH) / 2)),
        w: rightW,
        ...(rightKind === 'logo' ? { h: Math.round(rightH) } : {}),
        ...(rightKind === 'items' ? { editorHeight: rightH } : {}),
        ...(rightKind === 'totals' ? { editorHeight: rightH } : {}),
        z: z++,
        visible: !hiddenBlocks.has(rightKind),
      });
      if (isRowVisible) {
        y += rowH + 6;
        prevRow = row;
      }
    } else if (row.blocks.length === 1) {
      const kind = row.blocks[0];
      const w =
        kind === 'logo'
          ? Math.max(60, Math.round((contentW * cfg.logoWidthPercent) / 100))
          : contentW;
      const x =
        kind === 'logo'
          ? Math.round(padX + (contentW - w) / 2)
          : padX;
      const h = estimateCoreBlockHeight(kind, w, cfg);
      elements.push({
        id: `el-${kind}`,
        kind,
        x,
        y: Math.round(y),
        w,
        ...(kind === 'logo' ? { h: Math.round(h) } : {}),
        ...(kind === 'items' ? { editorHeight: h } : {}),
        ...(kind === 'totals' ? { editorHeight: h } : {}),
        z: z++,
        visible: !hiddenBlocks.has(kind),
      });
      if (isRowVisible) {
        y += h + 6;
        prevRow = row;
      }
    }
  }

  // Ensure all core blocks exist
  for (const b of ALL_THERMAL_BLOCKS) {
    if (!elements.some((e) => e.kind === b)) {
      elements.push({
        id: `el-${b}`,
        kind: b,
        x: padX,
        y: Math.round(y),
        w: contentW,
        z: z++,
        visible: !hiddenBlocks.has(b),
      });
      y += 40;
    }
  }

  return {
    elements,
    canvasHeight: clamp(
      Math.round(y + 20),
      THERMAL_MIN_CANVAS_HEIGHT,
      THERMAL_MAX_CANVAS_HEIGHT,
      THERMAL_DEFAULT_CANVAS_HEIGHT
    ),
  };
}

function sanitizeFreeElements(
  raw: unknown,
  fallbackHidden: Set<ThermalBlockId>
): ThermalFreeElement[] {
  const validKinds = new Set<ThermalElementKind>([
    ...ALL_THERMAL_BLOCKS,
    'text',
    'line',
  ]);
  const out: ThermalFreeElement[] = [];
  const seenCore = new Set<ThermalBlockId>();
  const seenIds = new Set<string>();

  if (Array.isArray(raw)) {
    raw.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const e = item as Partial<ThermalFreeElement>;
      if (typeof e.kind !== 'string' || !validKinds.has(e.kind as ThermalElementKind)) {
        return;
      }
      const kind = e.kind as ThermalElementKind;
      const isCore = ALL_THERMAL_BLOCKS.includes(kind as ThermalBlockId);
      if (isCore) {
        if (seenCore.has(kind as ThermalBlockId)) return;
        seenCore.add(kind as ThermalBlockId);
      }

      const rawId =
        typeof e.id === 'string' && e.id.trim()
          ? e.id.trim()
          : isCore
          ? `el-${kind}`
          : `el-${kind}-${idx}`;
      const id = seenIds.has(rawId) ? `${rawId}-${idx}` : rawId;
      seenIds.add(id);

      const w = clamp(Number(e.w), 24, THERMAL_CANVAS_WIDTH, kind === 'brand' ? 140 : 368);
      const x = clamp(Number(e.x), 0, Math.max(0, THERMAL_CANVAS_WIDTH - 24), 8);
      const y = clamp(Number(e.y), 0, THERMAL_MAX_CANVAS_HEIGHT - 16, idx * 40);
      const z = clamp(Number(e.z), 0, 9999, idx + 1);

      const clean: ThermalFreeElement = {
        id,
        kind,
        x: Math.round(x),
        y: Math.round(y),
        w: Math.round(w),
        z: Math.round(z),
        visible: e.visible !== undefined ? Boolean(e.visible) : true,
      };

      if (kind === 'logo') {
        clean.h = Math.round(clamp(Number(e.h), 32, 320, 140));
      } else if (kind === 'line') {
        clean.h = Math.round(clamp(Number(e.h), 4, 40, 10));
        clean.lineStyle =
          e.lineStyle === 'solid' || e.lineStyle === 'double' || e.lineStyle === 'dashed'
            ? e.lineStyle
            : 'dashed';
      } else if (kind === 'text') {
        clean.text = typeof e.text === 'string' ? e.text : '';
        clean.fontFamily = normalizeFontFamily(e.fontFamily, 'sans');
        clean.fontSize = clamp(Number(e.fontSize), 6.5, 40, 13);
        clean.fontWeight = e.fontWeight === 'normal' ? 'normal' : 'bold';
        clean.fontStyle = e.fontStyle === 'italic' ? 'italic' : 'normal';
        clean.align = normalizeAlign(e.align, 'center');
        if (e.underline) clean.underline = true;
        if (e.uppercase) clean.uppercase = true;
        if (typeof e.letterSpacing === 'number' && Number.isFinite(e.letterSpacing)) {
          clean.letterSpacing = Math.round(clamp(e.letterSpacing, -1, 5, 0) * 10) / 10;
        }
        if (typeof e.lineHeightFactor === 'number' && Number.isFinite(e.lineHeightFactor)) {
          clean.lineHeightFactor = Math.round(clamp(e.lineHeightFactor, 0.9, 2.2, 1.2) * 100) / 100;
        }
      } else {
        // Core text blocks support optional individual style overrides
        if (e.align) clean.align = normalizeAlign(e.align, 'left');
        if (
          e.fontFamily === 'mono' ||
          e.fontFamily === 'sans' ||
          e.fontFamily === 'serif' ||
          e.fontFamily === 'rounded'
        ) {
          clean.fontFamily = e.fontFamily;
        }
        if (typeof e.fontSize === 'number' && Number.isFinite(e.fontSize)) {
          clean.fontSize = Math.round(clamp(e.fontSize, 6.5, 40, 10) * 2) / 2;
        }
        if (e.fontWeight === 'normal' || e.fontWeight === 'bold') {
          clean.fontWeight = e.fontWeight;
        }
        if (e.fontStyle === 'normal' || e.fontStyle === 'italic') {
          clean.fontStyle = e.fontStyle;
        }
        if (e.underline) clean.underline = true;
        if (e.uppercase) clean.uppercase = true;
        if (typeof e.letterSpacing === 'number' && Number.isFinite(e.letterSpacing)) {
          clean.letterSpacing = Math.round(clamp(e.letterSpacing, -1, 5, 0) * 10) / 10;
        }
        if (typeof e.lineHeightFactor === 'number' && Number.isFinite(e.lineHeightFactor)) {
          clean.lineHeightFactor = Math.round(clamp(e.lineHeightFactor, 0.9, 2.2, 1.32) * 100) / 100;
        }
      }

      if (kind === 'items' || kind === 'totals') {
        if (Number.isFinite(Number(e.editorHeight)) && Number(e.editorHeight) > 20) {
          clean.editorHeight = Math.round(Number(e.editorHeight));
        } else {
          clean.editorHeight = kind === 'items' ? 96 : 82;
        }
      }

      out.push(clean);
    });
  }

  // Ensure every core block exists (even if hidden) so nothing can ever be permanently lost
  let nextZ = out.reduce((m, e) => Math.max(m, e.z), 0) + 1;
  let appendY = out.reduce((m, e) => Math.max(m, e.y + 40), 12);
  for (const kind of ALL_THERMAL_BLOCKS) {
    if (!seenCore.has(kind)) {
      const def = DEFAULT_FREE_ELEMENTS.find((d) => d.kind === kind);
      out.push({
        ...(def ? { ...def } : { id: `el-${kind}`, kind, x: 8, y: appendY, w: 368 }),
        z: nextZ++,
        visible: !fallbackHidden.has(kind),
      });
      appendY += 44;
    }
  }

  return out;
}

/** Check if an element has non-empty printable content right now */
export function isThermalElementPrintable(
  el: ThermalFreeElement,
  config: ThermalReceiptConfig,
  hasLogo: boolean,
  showClientOnTicket: boolean
): boolean {
  if (!el.visible) return false;
  switch (el.kind) {
    case 'logo':
      return hasLogo && config.logoSource !== 'none';
    case 'brand':
      return Boolean(config.brandTitle.trim());
    case 'contact':
      return Boolean(
        config.locationText.trim() || config.instagramText.trim() || config.phoneText.trim()
      );
    case 'customNote':
      return Boolean(config.customHeaderNote.trim());
    case 'metadata':
      return Boolean(
        config.showFolio || config.showFecha || showClientOnTicket || config.showRuta
      );
    case 'footer':
      return Boolean(config.footerText.trim() || config.footerSubtext.trim());
    case 'text':
      return Boolean((el.text || '').trim());
    case 'line':
    case 'items':
    case 'totals':
      return true;
  }
}

/** Sorted printable elements by z-index ascending */
export function getVisibleFreeElements(
  config: ThermalReceiptConfig,
  hasLogo: boolean,
  showClientOnTicket: boolean
): ThermalFreeElement[] {
  return [...config.freeElements]
    .filter((el) => isThermalElementPrintable(el, config, hasLogo, showClientOnTicket))
    .sort((a, b) => a.z - b.z);
}

/**
 * Given measured heights for variable-height blocks (items, totals), compute
 * Y offsets so elements placed strictly below items/totals automatically shift
 * down when a real order has more products or discount/payment lines.
 */
export function computeDynamicYShifts(
  elements: ThermalFreeElement[],
  measuredHeights: Record<string, number>
): { yOffsets: Record<string, number>; extraTotalHeight: number } {
  const yOffsets: Record<string, number> = {};
  for (const el of elements) yOffsets[el.id] = 0;

  const growable = elements
    .filter((el) => (el.kind === 'items' || el.kind === 'totals') && el.visible)
    .sort((a, b) => a.y - b.y);

  let totalExtra = 0;
  for (const g of growable) {
    const baseH = g.editorHeight ?? (g.kind === 'items' ? 96 : 82);
    const actualH = measuredHeights[g.id] ?? baseH;
    const delta = Math.max(0, Math.round(actualH - baseH));
    if (delta <= 0) continue;

    const triggerY = g.y + baseH - 6;
    for (const el of elements) {
      if (el.id === g.id) continue;
      if (el.y >= triggerY) {
        yOffsets[el.id] += delta;
      }
    }
    totalExtra += delta;
  }

  return { yOffsets, extraTotalHeight: totalExtra };
}

export interface ThermalComputedLayout {
  yOffsets: Record<string, number>;
  effectiveScale: number;
  unscaledHeight: number;
  finalHeightPx: number;
  finalLengthCm: number;
  effectiveGapPx: number;
  contentBottom: number;
}

/** Group elements whose vertical spans overlap into connected bands */
function buildVerticalBands(
  elements: ThermalFreeElement[],
  measuredHeights: Record<string, number>,
  baseShifts: Record<string, number>
): Array<{
  minY: number;
  maxY: number;
  items: Array<{ el: ThermalFreeElement; baseY: number; h: number }>;
}> {
  const heightOf = (el: ThermalFreeElement): number =>
    measuredHeights[el.id] ?? el.h ?? el.editorHeight ?? (el.kind === 'line' ? 10 : 32);

  const enriched = [...elements]
    .map((el) => {
      const baseY = el.y + (baseShifts[el.id] ?? 0);
      const h = Math.max(4, heightOf(el));
      return { el, baseY, h };
    })
    .sort((a, b) => a.baseY - b.baseY || a.el.x - b.el.x);

  const bands: Array<{
    minY: number;
    maxY: number;
    items: Array<{ el: ThermalFreeElement; baseY: number; h: number }>;
  }> = [];

  for (const item of enriched) {
    const last = bands[bands.length - 1];
    // Overlap vertically (with 2px tolerance so side-by-side or overlaid items stay grouped together)
    if (last && item.baseY < last.maxY - 2) {
      last.items.push(item);
      last.maxY = Math.max(last.maxY, item.baseY + item.h);
    } else {
      bands.push({
        minY: item.baseY,
        maxY: item.baseY + item.h,
        items: [item],
      });
    }
  }
  return bands;
}

/**
 * Shared 58mm layout solver used identically by the live designer, browser print,
 * Safari 58mm PNG export, and Bluetooth ESC/POS printing.
 *
 * - When `autoFillGaps` is ON: automatically closes vertical white gaps between bands
 *   while preserving side-by-side alignment and intentionally overlaid elements.
 * - When `autoFitToLength` is ON: adapts band spacing and/or scale to fill the
 *   chosen targetLengthCm (minimum 8 cm = 640 px at 203 DPI).
 */
export function computeThermalRenderLayout(
  elements: ThermalFreeElement[],
  measuredHeights: Record<string, number>,
  config: ThermalReceiptConfig,
  isStructure: boolean,
  options?: { suspendAutoPack?: boolean }
): ThermalComputedLayout {
  const { yOffsets: baseShifts, extraTotalHeight } = isStructure
    ? { yOffsets: {} as Record<string, number>, extraTotalHeight: 0 }
    : computeDynamicYShifts(elements, measuredHeights);

  const yOffsets: Record<string, number> = {};
  for (const el of elements) {
    yOffsets[el.id] = baseShifts[el.id] ?? 0;
  }

  const userScale = config.noteScale || 1;
  const noteOffsetY = config.noteOffsetY || 0;
  const topPad = 8;
  const bottomPad = config.bottomMarginPx ?? 10;
  const shouldPack = !options?.suspendAutoPack && (config.autoFillGaps || config.autoFitToLength);

  if (elements.length === 0) {
    const minH = config.autoFitToLength
      ? Math.round(
          clamp(config.targetLengthCm, THERMAL_MIN_LENGTH_CM, THERMAL_MAX_LENGTH_CM, 8) *
            THERMAL_PX_PER_CM
        )
      : THERMAL_MIN_CANVAS_HEIGHT;
    return {
      yOffsets,
      effectiveScale: userScale,
      unscaledHeight: minH,
      finalHeightPx: minH,
      finalLengthCm: Math.round((minH / THERMAL_PX_PER_CM) * 10) / 10,
      effectiveGapPx: config.sectionGapPx ?? 10,
      contentBottom: 64,
    };
  }

  const bands = buildVerticalBands(elements, measuredHeights, baseShifts);
  const sumBandHeights = bands.reduce((sum, b) => sum + (b.maxY - b.minY), 0);
  const gapsCount = Math.max(0, bands.length - 1);
  const baseGap = clamp(Number(config.sectionGapPx), 0, 48, 10);

  let effectiveGapPx = baseGap;
  let effectiveScale = userScale;
  let contentBottom = 64;
  let unscaledHeight = THERMAL_DEFAULT_CANVAS_HEIGHT;
  let finalHeightPx = THERMAL_DEFAULT_CANVAS_HEIGHT;

  if (config.autoFitToLength && !options?.suspendAutoPack) {
    const targetCm = clamp(
      Number(config.targetLengthCm),
      THERMAL_MIN_LENGTH_CM,
      THERMAL_MAX_LENGTH_CM,
      8
    );
    const targetHeightPx = Math.round(targetCm * THERMAL_PX_PER_CM);
    const availH = Math.max(48, targetHeightPx - topPad - bottomPad - Math.max(0, noteOffsetY));
    const naturalPackedH = sumBandHeights + gapsCount * baseGap;

    if (naturalPackedH <= availH) {
      // Content is shorter than target length: distribute extra height evenly between bands
      effectiveGapPx = gapsCount > 0 ? baseGap + (availH - naturalPackedH) / gapsCount : baseGap;
      effectiveScale = 1;
      let cursor =
        gapsCount === 0 ? topPad + Math.max(0, (availH - sumBandHeights) / 2) : topPad;
      for (const band of bands) {
        const delta = cursor - band.minY;
        for (const item of band.items) {
          yOffsets[item.el.id] = (baseShifts[item.el.id] ?? 0) + Math.round(delta);
        }
        cursor += band.maxY - band.minY + effectiveGapPx;
      }
      contentBottom = Math.ceil(cursor - (gapsCount > 0 ? effectiveGapPx : 0));
      unscaledHeight = Math.max(targetHeightPx, contentBottom + bottomPad);
      finalHeightPx = targetHeightPx;
    } else {
      // Content is taller than target length: tighten gaps, then proportionally scale to fit exactly
      effectiveGapPx = Math.min(baseGap, 3);
      const tightH = sumBandHeights + gapsCount * effectiveGapPx;
      let cursor = topPad;
      for (const band of bands) {
        const delta = cursor - band.minY;
        for (const item of band.items) {
          yOffsets[item.el.id] = (baseShifts[item.el.id] ?? 0) + Math.round(delta);
        }
        cursor += band.maxY - band.minY + effectiveGapPx;
      }
      contentBottom = Math.ceil(cursor - (gapsCount > 0 ? effectiveGapPx : 0));
      const requiredInnerH = Math.max(48, targetHeightPx - Math.max(0, noteOffsetY));
      const scaleNeeded = (requiredInnerH - bottomPad) / Math.max(1, tightH + topPad);
      effectiveScale = Math.round(clamp(scaleNeeded, 0.48, 1.0, 1) * 1000) / 1000;
      unscaledHeight = Math.max(contentBottom + bottomPad, Math.ceil(requiredInnerH / effectiveScale));
      finalHeightPx = Math.max(
        targetHeightPx,
        Math.ceil((contentBottom + bottomPad) * effectiveScale + noteOffsetY)
      );
    }
  } else if (shouldPack) {
    // Auto-fill / close blank vertical gaps seamlessly
    effectiveGapPx = baseGap;
    let cursor = topPad;
    for (const band of bands) {
      const delta = cursor - band.minY;
      for (const item of band.items) {
        yOffsets[item.el.id] = (baseShifts[item.el.id] ?? 0) + Math.round(delta);
      }
      cursor += band.maxY - band.minY + effectiveGapPx;
    }
    contentBottom = Math.ceil(cursor - (gapsCount > 0 ? effectiveGapPx : 0));
    unscaledHeight = config.autoTrimBottom
      ? Math.max(THERMAL_MIN_CANVAS_HEIGHT, contentBottom + bottomPad)
      : Math.max(
          THERMAL_MIN_CANVAS_HEIGHT,
          config.canvasHeight + extraTotalHeight,
          contentBottom + 4
        );
    finalHeightPx = Math.max(
      THERMAL_MIN_CANVAS_HEIGHT,
      Math.ceil(unscaledHeight * effectiveScale + noteOffsetY)
    );
  } else {
    // Raw manual positioning
    let maxY = 64;
    for (const b of bands) {
      if (b.maxY > maxY) maxY = b.maxY;
    }
    contentBottom = Math.ceil(maxY);
    unscaledHeight = config.autoTrimBottom
      ? Math.max(THERMAL_MIN_CANVAS_HEIGHT, contentBottom + bottomPad)
      : Math.max(
          THERMAL_MIN_CANVAS_HEIGHT,
          config.canvasHeight + extraTotalHeight,
          contentBottom + 4
        );
    finalHeightPx = Math.max(
      THERMAL_MIN_CANVAS_HEIGHT,
      Math.ceil(unscaledHeight * effectiveScale + noteOffsetY)
    );
  }

  return {
    yOffsets,
    effectiveScale,
    unscaledHeight,
    finalHeightPx,
    finalLengthCm: Math.round((finalHeightPx / THERMAL_PX_PER_CM) * 10) / 10,
    effectiveGapPx: Math.round(effectiveGapPx * 10) / 10,
    contentBottom,
  };
}

/** Bake packed Y positions directly into freeElements so gaps are permanently closed */
export function compactElementsVertically(
  elements: ThermalFreeElement[],
  measuredHeights: Record<string, number>,
  gapPx: number
): ThermalFreeElement[] {
  const visible = elements.filter((e) => e.visible);
  const bands = buildVerticalBands(visible, measuredHeights, {});
  const nextY = new Map<string, number>();
  let cursor = 8;
  for (const band of bands) {
    const delta = cursor - band.minY;
    for (const item of band.items) {
      nextY.set(item.el.id, Math.max(0, Math.round(item.baseY + delta)));
    }
    cursor += band.maxY - band.minY + Math.max(0, gapPx);
  }
  return elements.map((el) => (nextY.has(el.id) ? { ...el, y: nextY.get(el.id)! } : el));
}

export function normalizeThermalTemplate(
  raw?: Partial<ThermalReceiptConfig> | null
): ThermalReceiptConfig {
  const src: any = raw && typeof raw === 'object' ? raw : {};

  const logoSource: ThermalLogoSource =
    src.logoSource === 'sketch' ||
    src.logoSource === 'brand' ||
    src.logoSource === 'custom' ||
    src.logoSource === 'none'
      ? src.logoSource
      : DEFAULT_THERMAL_TEMPLATE.logoSource;

  const headerLayout: ThermalHeaderLayout =
    src.headerLayout === 'logo-left' ||
    src.headerLayout === 'logo-right' ||
    src.headerLayout === 'logo-top' ||
    src.headerLayout === 'logo-only' ||
    src.headerLayout === 'text-only'
      ? src.headerLayout
      : DEFAULT_THERMAL_TEMPLATE.headerLayout;

  const logoWidthPercent = clamp(
    Number(src.logoWidthPercent),
    25,
    100,
    DEFAULT_THERMAL_TEMPLATE.logoWidthPercent
  );
  const logoMaxHeightPx = clamp(
    Number(src.logoMaxHeightPx),
    40,
    240,
    DEFAULT_THERMAL_TEMPLATE.logoMaxHeightPx
  );
  const brandTitle =
    typeof src.brandTitle === 'string'
      ? src.brandTitle
      : DEFAULT_THERMAL_TEMPLATE.brandTitle;
  const brandFontSize = clamp(
    Number(src.brandFontSize),
    9,
    34,
    DEFAULT_THERMAL_TEMPLATE.brandFontSize
  );
  const bodyFontSize = clamp(
    Number(src.bodyFontSize),
    8,
    16,
    DEFAULT_THERMAL_TEMPLATE.bodyFontSize
  );
  const lineSpacing: ThermalLineSpacing =
    src.lineSpacing === 'compact' ||
    src.lineSpacing === 'normal' ||
    src.lineSpacing === 'relaxed'
      ? src.lineSpacing
      : DEFAULT_THERMAL_TEMPLATE.lineSpacing;
  const metadataLayout: ThermalMetadataLayout =
    src.metadataLayout === 'stacked' || src.metadataLayout === 'two-columns'
      ? src.metadataLayout
      : DEFAULT_THERMAL_TEMPLATE.metadataLayout;
  const totalsScale: ThermalTotalsScale =
    src.totalsScale === 'normal' || src.totalsScale === 'large'
      ? src.totalsScale
      : DEFAULT_THERMAL_TEMPLATE.totalsScale;

  const locationText =
    typeof src.locationText === 'string'
      ? src.locationText
      : DEFAULT_THERMAL_TEMPLATE.locationText;
  const instagramText =
    typeof src.instagramText === 'string'
      ? src.instagramText
      : DEFAULT_THERMAL_TEMPLATE.instagramText;
  const phoneText =
    typeof src.phoneText === 'string'
      ? src.phoneText
      : DEFAULT_THERMAL_TEMPLATE.phoneText;
  const customHeaderNote =
    typeof src.customHeaderNote === 'string'
      ? src.customHeaderNote
      : DEFAULT_THERMAL_TEMPLATE.customHeaderNote;
  const showFolio = src.showFolio !== undefined ? Boolean(src.showFolio) : true;
  const showFecha = src.showFecha !== undefined ? Boolean(src.showFecha) : true;
  const showCliente = src.showCliente !== undefined ? Boolean(src.showCliente) : true;
  const showRuta = src.showRuta !== undefined ? Boolean(src.showRuta) : true;
  const showPaymentDetails =
    src.showPaymentDetails !== undefined ? Boolean(src.showPaymentDetails) : true;
  const footerText =
    typeof src.footerText === 'string'
      ? src.footerText
      : DEFAULT_THERMAL_TEMPLATE.footerText;
  const footerSubtext =
    typeof src.footerSubtext === 'string'
      ? src.footerSubtext
      : DEFAULT_THERMAL_TEMPLATE.footerSubtext;

  // Migrate legacy hiddenBlocks ('header' -> 'logo' + 'brand')
  const hiddenSet = new Set<ThermalBlockId>();
  if (Array.isArray(src.hiddenBlocks)) {
    for (const b of src.hiddenBlocks) {
      if (b === 'header') {
        hiddenSet.add('logo');
        hiddenSet.add('brand');
      } else if (ALL_THERMAL_BLOCKS.includes(b as ThermalBlockId)) {
        hiddenSet.add(b as ThermalBlockId);
      }
    }
  }
  if (!Array.isArray(src.layoutRows) && !Array.isArray(src.freeElements)) {
    if (headerLayout === 'logo-only') hiddenSet.add('brand');
    if (headerLayout === 'text-only') hiddenSet.add('logo');
  }

  const layoutRows = Array.isArray(src.layoutRows)
    ? sanitizeLayoutRows(src.layoutRows)
    : buildRowsFromLegacy(src.blockOrder, headerLayout, logoWidthPercent);

  let freeElements: ThermalFreeElement[];
  let canvasHeight: number;

  if (Array.isArray(src.freeElements) && src.freeElements.length > 0) {
    freeElements = sanitizeFreeElements(src.freeElements, hiddenSet);
    canvasHeight = clamp(
      Number(src.canvasHeight),
      THERMAL_MIN_CANVAS_HEIGHT,
      THERMAL_MAX_CANVAS_HEIGHT,
      THERMAL_DEFAULT_CANVAS_HEIGHT
    );
  } else if (Array.isArray(src.layoutRows) || Array.isArray(src.blockOrder)) {
    // Seamless migration from v1/v2 saved template to freeform pixel canvas
    const migrated = buildFreeElementsFromRows(layoutRows, hiddenSet, {
      logoMaxHeightPx,
      logoSource,
      logoWidthPercent,
      brandTitle,
      brandFontSize,
      locationText,
      instagramText,
      phoneText,
      customHeaderNote,
      showFolio,
      showFecha,
      showCliente,
      showRuta,
      showPaymentDetails,
      footerText,
      footerSubtext,
      bodyFontSize,
      lineSpacing,
    });
    freeElements = migrated.elements;
    canvasHeight = migrated.canvasHeight;
  } else {
    freeElements = cloneElements(DEFAULT_FREE_ELEMENTS);
    canvasHeight = THERMAL_DEFAULT_CANVAS_HEIGHT;
  }

  // Keep legacy hiddenBlocks synced with core element visibility
  const syncedHidden: ThermalBlockId[] = [];
  for (const kind of ALL_THERMAL_BLOCKS) {
    const el = freeElements.find((e) => e.kind === kind);
    if (el && !el.visible) syncedHidden.push(kind);
  }

  const blockOrder = flattenLayoutRows(layoutRows);

  return {
    version: 3,
    logoSource,
    customLogoDataUrl:
      typeof src.customLogoDataUrl === 'string' &&
      src.customLogoDataUrl.startsWith('data:image')
        ? src.customLogoDataUrl
        : undefined,
    headerLayout,
    logoWidthPercent,
    logoMaxHeightPx,
    brandTitle,
    brandFontSize,
    headerBrandFontFamily: normalizeFontFamily(
      src.headerBrandFontFamily,
      DEFAULT_THERMAL_TEMPLATE.headerBrandFontFamily
    ),
    headerAlign: normalizeAlign(src.headerAlign, DEFAULT_THERMAL_TEMPLATE.headerAlign),
    fontFamily: normalizeFontFamily(src.fontFamily, DEFAULT_THERMAL_TEMPLATE.fontFamily),
    bodyFontSize,
    lineSpacing,
    locationText,
    instagramText,
    phoneText,
    contactAlign: normalizeAlign(src.contactAlign, DEFAULT_THERMAL_TEMPLATE.contactAlign),
    customHeaderNote,
    customNoteAlign: normalizeAlign(
      src.customNoteAlign,
      DEFAULT_THERMAL_TEMPLATE.customNoteAlign
    ),
    showFolio,
    showFecha,
    showCliente,
    showRuta,
    metadataAlign: normalizeAlign(
      src.metadataAlign,
      DEFAULT_THERMAL_TEMPLATE.metadataAlign
    ),
    metadataLayout,
    labelFolio:
      typeof src.labelFolio === 'string'
        ? src.labelFolio
        : DEFAULT_THERMAL_TEMPLATE.labelFolio,
    labelFecha:
      typeof src.labelFecha === 'string'
        ? src.labelFecha
        : DEFAULT_THERMAL_TEMPLATE.labelFecha,
    labelCliente:
      typeof src.labelCliente === 'string'
        ? src.labelCliente
        : DEFAULT_THERMAL_TEMPLATE.labelCliente,
    labelRuta:
      typeof src.labelRuta === 'string' ? src.labelRuta : DEFAULT_THERMAL_TEMPLATE.labelRuta,
    labelPiezas:
      typeof src.labelPiezas === 'string'
        ? src.labelPiezas
        : DEFAULT_THERMAL_TEMPLATE.labelPiezas,
    labelTotal:
      typeof src.labelTotal === 'string'
        ? src.labelTotal
        : DEFAULT_THERMAL_TEMPLATE.labelTotal,
    totalsScale,
    showPaymentDetails,
    footerText,
    footerSubtext,
    footerAlign: normalizeAlign(src.footerAlign, DEFAULT_THERMAL_TEMPLATE.footerAlign),
    canvasHeight,
    autoTrimBottom:
      src.autoTrimBottom !== undefined ? Boolean(src.autoTrimBottom) : true,
    autoFillGaps:
      src.autoFillGaps !== undefined ? Boolean(src.autoFillGaps) : true,
    sectionGapPx: Math.round(
      clamp(Number(src.sectionGapPx), 0, 48, DEFAULT_THERMAL_TEMPLATE.sectionGapPx)
    ),
    autoFitToLength:
      src.autoFitToLength !== undefined ? Boolean(src.autoFitToLength) : false,
    targetLengthCm:
      Math.round(
        clamp(
          Number(src.targetLengthCm),
          THERMAL_MIN_LENGTH_CM,
          THERMAL_MAX_LENGTH_CM,
          DEFAULT_THERMAL_TEMPLATE.targetLengthCm
        ) * 2
      ) / 2,
    bottomMarginPx: Math.round(
      clamp(Number(src.bottomMarginPx), 0, 80, DEFAULT_THERMAL_TEMPLATE.bottomMarginPx)
    ),
    noteScale:
      Math.round(
        clamp(Number(src.noteScale), 0.55, 1.25, DEFAULT_THERMAL_TEMPLATE.noteScale) * 100
      ) / 100,
    noteOffsetX: Math.round(
      clamp(Number(src.noteOffsetX), -100, 100, DEFAULT_THERMAL_TEMPLATE.noteOffsetX)
    ),
    noteOffsetY: Math.round(
      clamp(Number(src.noteOffsetY), -100, 100, DEFAULT_THERMAL_TEMPLATE.noteOffsetY)
    ),
    snapToGuides: Boolean(src.snapToGuides),
    bluetoothPrintMode: src.bluetoothPrintMode === 'design' ? 'design' : 'fast',
    logoContrast: Math.round(
      clamp(Number(src.logoContrast), 105, 210, DEFAULT_THERMAL_TEMPLATE.logoContrast)
    ),
    logoRenderMode:
      src.logoRenderMode === 'sharp' || src.logoRenderMode === 'dither'
        ? src.logoRenderMode
        : 'auto',
    freeElements,
    layoutRows,
    blockOrder,
    hiddenBlocks: syncedHidden,
  };
}

export function loadThermalTemplate(): ThermalReceiptConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_THERMAL_TEMPLATE;
    return normalizeThermalTemplate(JSON.parse(raw));
  } catch {
    return DEFAULT_THERMAL_TEMPLATE;
  }
}

export function saveThermalTemplate(config: ThermalReceiptConfig): ThermalReceiptConfig {
  const normalized = normalizeThermalTemplate(config);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // ignore quota errors
  }
  listeners.forEach((fn) => fn(normalized));
  return normalized;
}

export function resetThermalTemplate(): ThermalReceiptConfig {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  const def = normalizeThermalTemplate(DEFAULT_THERMAL_TEMPLATE);
  listeners.forEach((fn) => fn(def));
  return def;
}

export function subscribeThermalTemplate(
  listener: (config: ThermalReceiptConfig) => void
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resolveThermalLogoPath(
  config: ThermalReceiptConfig,
  appLogoUrl?: string
): string {
  if (config.logoSource === 'none') {
    return '';
  }
  if (config.logoSource === 'custom' && config.customLogoDataUrl) {
    return config.customLogoDataUrl;
  }
  if (config.logoSource === 'brand') {
    return appLogoUrl || DEFAULT_LOGO_PATH;
  }
  return THERMAL_LOGO_PATH;
}
