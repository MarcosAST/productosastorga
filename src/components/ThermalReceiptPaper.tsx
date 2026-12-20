import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Ticket } from '../types/business';
import { formatCurrency, formatDateShort } from '../utils/formatters';
import { getTicketPaymentSummary } from '../utils/paymentHelpers';
import {
  getTicketItemBadgeLabel,
  getTicketItemTipo,
  getTicketSummary,
} from '../utils/ticketAdjustments';
import {
  computeThermalRenderLayout,
  getThermalElementLabel,
  getThermalFontCssStack,
  getThermalLineHeight,
  getVisibleFreeElements,
  isTextThermalElement,
  resolveElementTypography,
  THERMAL_CANVAS_WIDTH,
  THERMAL_MAX_CANVAS_HEIGHT,
  THERMAL_MIN_CANVAS_HEIGHT,
  THERMAL_PX_PER_CM,
  ThermalFreeElement,
  ThermalReceiptConfig,
} from '../utils/thermalTemplate';

interface ThermalReceiptPaperProps {
  /** Optional in 'structure' mode, required for 'print' and 'preview' modes */
  ticket?: Ticket | null;
  config: ThermalReceiptConfig;
  logoSrc: string;
  /**
   * 'structure': renders only the note skeleton/layout with slot placeholders (no order info).
   * 'print': exact 58mm thermal print output.
   * 'preview': scaled on-screen rendering of a real ticket.
   */
  mode?: 'structure' | 'preview' | 'print';
  /** Display width in CSS pixels (overrides defaults: 300 structure, 196 print, 276 preview) */
  displayWidth?: number;
  /** Direct freeform pixel manipulation callbacks (active only in 'structure' mode) */
  canvasTool?: 'elements' | 'note';
  selectedElementId?: string | null;
  onSelectElement?: (elementId: string | null) => void;
  onUpdateElement?: (elementId: string, partial: Partial<ThermalFreeElement>) => void;
  onChangeCanvasHeight?: (nextHeight: number) => void;
  onChangeBrandFontSize?: (nextSize: number) => void;
  onChangeNoteTransform?: (partial: {
    noteScale?: number;
    noteOffsetX?: number;
    noteOffsetY?: number;
    canvasHeight?: number;
    autoTrimBottom?: boolean;
    autoFitToLength?: boolean;
    targetLengthCm?: number;
  }) => void;
  onMeasuredHeights?: (heights: Record<string, number>) => void;
  onMeasuredContentBottom?: (bottomPx: number) => void;
}

const slotBoxStyle: React.CSSProperties = {
  display: 'inline-block',
  backgroundColor: '#F3F4F6',
  border: '1px dashed #9CA3AF',
  color: '#374151',
  padding: '0 3px',
  borderRadius: 2,
  fontStyle: 'normal',
};

type DragMode =
  | {
      type: 'move';
      id: string;
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      w: number;
      pointerId: number;
      moved: boolean;
    }
  | {
      type: 'resize-right';
      id: string;
      startClientX: number;
      origX: number;
      origW: number;
      pointerId: number;
    }
  | {
      type: 'resize-left';
      id: string;
      startClientX: number;
      origX: number;
      origW: number;
      pointerId: number;
    }
  | {
      type: 'resize-corner';
      id: string;
      kind: ThermalFreeElement['kind'];
      startClientX: number;
      startClientY: number;
      origX: number;
      origW: number;
      origH: number;
      origFontSize: number;
      pointerId: number;
    }
  | {
      type: 'resize-canvas';
      startClientY: number;
      origCanvasH: number;
      pointerId: number;
    }
  | {
      type: 'move-note';
      startClientX: number;
      startClientY: number;
      origOffsetX: number;
      origOffsetY: number;
      pointerId: number;
    }
  | {
      type: 'scale-note';
      startClientX: number;
      startClientY: number;
      origScale: number;
      pointerId: number;
    };

export const ThermalReceiptPaper: React.FC<ThermalReceiptPaperProps> = ({
  ticket,
  config,
  logoSrc,
  mode = 'preview',
  displayWidth,
  canvasTool = 'elements',
  selectedElementId = null,
  onSelectElement,
  onUpdateElement,
  onChangeCanvasHeight,
  onChangeBrandFontSize,
  onChangeNoteTransform,
  onMeasuredHeights,
  onMeasuredContentBottom,
}) => {
  const isStructure = mode === 'structure' || !ticket;
  const isPrint = mode === 'print';
  const isInteractive = isStructure && !isPrint && Boolean(onUpdateElement);
  const isWholeNoteTool = isInteractive && canvasTool === 'note';
  const noteScale = config.noteScale || 1;
  const noteOffsetX = config.noteOffsetX || 0;
  const noteOffsetY = config.noteOffsetY || 0;

  const targetWidth = displayWidth ?? (isPrint ? 196 : isStructure ? 300 : 276);
  const scale = targetWidth / THERMAL_CANVAS_WIDTH;

  const elementRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dragStateRef = useRef<DragMode | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [isDraggingCanvasH, setIsDraggingCanvasH] = useState(false);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [liveBadge, setLiveBadge] = useState<string | null>(null);
  const [guides, setGuides] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] });
  const [measuredHeights, setMeasuredHeights] = useState<Record<string, number>>({});
  const frozenOffsetsRef = useRef<Record<string, number> | null>(null);
  const frozenHeightsRef = useRef<{ unscaledHeight: number; finalHeightPx: number } | null>(null);

  // Keep latest values in refs for smooth global pointer events
  const latestConfigRef = useRef(config);
  latestConfigRef.current = config;
  const latestScaleRef = useRef(scale);
  latestScaleRef.current = scale;
  const latestEffectiveScaleRef = useRef(noteScale);
  const onUpdateRef = useRef(onUpdateElement);
  onUpdateRef.current = onUpdateElement;
  const onSelectRef = useRef(onSelectElement);
  onSelectRef.current = onSelectElement;
  const onCanvasHRef = useRef(onChangeCanvasHeight);
  onCanvasHRef.current = onChangeCanvasHeight;
  const onBrandSizeRef = useRef(onChangeBrandFontSize);
  onBrandSizeRef.current = onChangeBrandFontSize;
  const onNoteTransformRef = useRef(onChangeNoteTransform);
  onNoteTransformRef.current = onChangeNoteTransform;
  const onMeasuredRef = useRef(onMeasuredHeights);
  onMeasuredRef.current = onMeasuredHeights;
  const onContentBottomRef = useRef(onMeasuredContentBottom);
  onContentBottomRef.current = onMeasuredContentBottom;

  const payment = !isStructure && ticket ? getTicketPaymentSummary(ticket) : null;
  const summary = !isStructure && ticket ? getTicketSummary(ticket) : null;
  const showClientOnTicket = isStructure
    ? config.showCliente
    : config.showCliente && ticket?.mostrarClienteEnTicket !== false;
  const hasLogo = Boolean(logoSrc) && config.logoSource !== 'none';

  const visibleElements = useMemo(
    () => getVisibleFreeElements(config, hasLogo, showClientOnTicket),
    [config, hasLogo, showClientOnTicket]
  );

  // Measure rendered element heights for accurate auto-trim & dynamic downward push
  useLayoutEffect(() => {
    const next: Record<string, number> = {};
    let changed = false;
    for (const el of visibleElements) {
      const node = elementRefs.current[el.id];
      if (!node) continue;
      const h = Math.ceil(node.offsetHeight);
      next[el.id] = h;
      if (Math.abs((measuredHeights[el.id] ?? 0) - h) >= 2) {
        changed = true;
      }
    }
    if (changed) {
      setMeasuredHeights(next);
      if (isStructure && onMeasuredRef.current) {
        onMeasuredRef.current(next);
      }
    }
  }, [
    visibleElements,
    isStructure,
    ticket?.folio,
    ticket?.items?.length,
    config.bodyFontSize,
    config.brandFontSize,
    config.brandTitle,
    config.locationText,
    config.instagramText,
    config.phoneText,
    config.customHeaderNote,
    config.footerText,
    config.footerSubtext,
    config.lineSpacing,
    config.totalsScale,
    config.showPaymentDetails,
  ]);

  const computedLayout = useMemo(
    () =>
      computeThermalRenderLayout(visibleElements, measuredHeights, config, isStructure, {
        suspendAutoPack: Boolean(activeDragId),
      }),
    [visibleElements, measuredHeights, config, isStructure, activeDragId]
  );

  // While dragging an element with auto-fill/auto-fit active, keep siblings frozen at
  // their pre-drag visual positions and keep the dragged element's offset at 0 so it
  // tracks the pointer 1:1 with zero jump; packing snaps smoothly on pointer release.
  const yOffsets = useMemo(() => {
    if (activeDragId && frozenOffsetsRef.current) {
      return { ...frozenOffsetsRef.current, [activeDragId]: 0 };
    }
    return computedLayout.yOffsets;
  }, [activeDragId, computedLayout.yOffsets]);

  const effectiveScale = computedLayout.effectiveScale;
  latestEffectiveScaleRef.current = effectiveScale;

  const contentBottom = computedLayout.contentBottom;
  const unscaledCanvasHeight =
    activeDragId && frozenHeightsRef.current
      ? frozenHeightsRef.current.unscaledHeight
      : computedLayout.unscaledHeight;
  const effectiveCanvasHeight =
    activeDragId && frozenHeightsRef.current
      ? frozenHeightsRef.current.finalHeightPx
      : computedLayout.finalHeightPx;
  const finalLengthCm = Math.round((effectiveCanvasHeight / THERMAL_PX_PER_CM) * 10) / 10;

  useEffect(() => {
    if (isStructure && onContentBottomRef.current) {
      onContentBottomRef.current(contentBottom);
    }
  }, [isStructure, contentBottom]);

  // Stop inline text edit if selection changes
  useEffect(() => {
    if (editingTextId && editingTextId !== selectedElementId) {
      setEditingTextId(null);
    }
  }, [selectedElementId, editingTextId]);

  // Global pointer handlers for freeform drag & resize
  useEffect(() => {
    if (!activeDragId && !isDraggingCanvasH) return;

    const handleMove = (e: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st || e.pointerId !== st.pointerId) return;
      e.preventDefault();
      const baseScale = Math.max(0.2, latestScaleRef.current);
      const cfg = latestConfigRef.current;
      const s = Math.max(0.15, baseScale * (latestEffectiveScaleRef.current || 1));

      if (st.type === 'move-note') {
        const dx = (e.clientX - st.startClientX) / baseScale;
        const dy = (e.clientY - st.startClientY) / baseScale;
        const nx = Math.round(Math.max(-100, Math.min(100, st.origOffsetX + dx)));
        const ny = Math.round(Math.max(-100, Math.min(100, st.origOffsetY + dy)));
        onNoteTransformRef.current?.({ noteOffsetX: nx, noteOffsetY: ny });
        setLiveBadge(`Nota x:${nx} · y:${ny}`);
        return;
      }

      if (st.type === 'scale-note') {
        const dx = (e.clientX - st.startClientX) / baseScale;
        const dy = (e.clientY - st.startClientY) / baseScale;
        const factor = (dx * 0.55 + dy * 0.45) / THERMAL_CANVAS_WIDTH;
        const nextScale =
          Math.round(Math.max(0.55, Math.min(1.25, st.origScale + factor)) * 100) / 100;
        onNoteTransformRef.current?.({ noteScale: nextScale });
        setLiveBadge(`Tamaño: ${Math.round(nextScale * 100)}%`);
        return;
      }

      if (st.type === 'resize-canvas') {
        const dy = (e.clientY - st.startClientY) / s;
        const nextH = Math.round(
          Math.min(
            THERMAL_MAX_CANVAS_HEIGHT,
            Math.max(THERMAL_MIN_CANVAS_HEIGHT, st.origCanvasH + dy)
          )
        );
        if (onNoteTransformRef.current) {
          onNoteTransformRef.current({
            canvasHeight: nextH,
            autoTrimBottom: false,
            autoFitToLength: false,
          });
        } else {
          onCanvasHRef.current?.(nextH);
        }
        const nextCm = (nextH / THERMAL_PX_PER_CM).toFixed(1);
        setLiveBadge(`Largo: ${nextCm} cm · ${nextH} px`);
        return;
      }

      if (st.type === 'move') {
        const dx = (e.clientX - st.startClientX) / s;
        const dy = (e.clientY - st.startClientY) / s;
        if (!st.moved && Math.hypot(dx, dy) < 2) return;
        st.moved = true;

        let nx = Math.round(st.origX + dx);
        let ny = Math.round(st.origY + dy);

        const guideX: number[] = [];
        const guideY: number[] = [];

        if (cfg.snapToGuides) {
          const threshold = 5;
          // Horizontal snap points: left margin, center, right margin, other elements' edges
          const snapTargetsX = [0, 8, Math.round((THERMAL_CANVAS_WIDTH - st.w) / 2), THERMAL_CANVAS_WIDTH - st.w - 8, THERMAL_CANVAS_WIDTH - st.w];
          for (const other of cfg.freeElements) {
            if (other.id === st.id || !other.visible) continue;
            snapTargetsX.push(other.x, other.x + other.w - st.w, other.x + other.w + 6, other.x - st.w - 6);
          }
          for (const tx of snapTargetsX) {
            if (Math.abs(nx - tx) <= threshold) {
              nx = tx;
              guideX.push(tx === Math.round((THERMAL_CANVAS_WIDTH - st.w) / 2) ? THERMAL_CANVAS_WIDTH / 2 : tx);
              break;
            }
          }

          // Vertical snap points: top margin and other elements' top
          const snapTargetsY = [8, 12];
          for (const other of cfg.freeElements) {
            if (other.id === st.id || !other.visible) continue;
            snapTargetsY.push(other.y);
          }
          for (const ty of snapTargetsY) {
            if (Math.abs(ny - ty) <= threshold) {
              ny = ty;
              guideY.push(ty);
              break;
            }
          }
        }

        nx = Math.max(0, Math.min(THERMAL_CANVAS_WIDTH - Math.min(24, st.w), nx));
        ny = Math.max(0, Math.min(THERMAL_MAX_CANVAS_HEIGHT - 16, ny));

        setGuides({ x: guideX, y: guideY });
        setLiveBadge(`x: ${nx} · y: ${ny}`);
        onUpdateRef.current?.(st.id, { x: nx, y: ny });
        return;
      }

      if (st.type === 'resize-right') {
        const dx = (e.clientX - st.startClientX) / s;
        const maxW = THERMAL_CANVAS_WIDTH - st.origX;
        const nw = Math.round(Math.max(24, Math.min(maxW, st.origW + dx)));
        setLiveBadge(`Ancho: ${nw} px`);
        onUpdateRef.current?.(st.id, { w: nw });
        return;
      }

      if (st.type === 'resize-left') {
        const dx = (e.clientX - st.startClientX) / s;
        const rightEdge = st.origX + st.origW;
        const nx = Math.round(Math.max(0, Math.min(rightEdge - 24, st.origX + dx)));
        const nw = Math.round(rightEdge - nx);
        setLiveBadge(`x: ${nx} · ${nw} px`);
        onUpdateRef.current?.(st.id, { x: nx, w: nw });
        return;
      }

      if (st.type === 'resize-corner') {
        const dx = (e.clientX - st.startClientX) / s;
        const dy = (e.clientY - st.startClientY) / s;
        const maxW = THERMAL_CANVAS_WIDTH - st.origX;
        const nw = Math.round(Math.max(28, Math.min(maxW, st.origW + dx)));

        if (st.kind === 'logo') {
          const nh = Math.round(Math.max(32, Math.min(320, st.origH + dy)));
          setLiveBadge(`${nw} × ${nh} px`);
          onUpdateRef.current?.(st.id, { w: nw, h: nh });
        } else if (isTextThermalElement(st.kind)) {
          const factor = st.kind === 'brand' ? 0.16 : 0.14;
          const deltaSize = dy * factor;
          const nSize =
            Math.round(Math.max(6.5, Math.min(40, st.origFontSize + deltaSize)) * 2) / 2;
          setLiveBadge(`${nw} px · ${nSize} pt`);
          onUpdateRef.current?.(st.id, { w: nw, fontSize: nSize });
          if (st.kind === 'brand') {
            onBrandSizeRef.current?.(Math.round(Math.max(9, Math.min(34, nSize))));
          }
        } else {
          setLiveBadge(`Ancho: ${nw} px`);
          onUpdateRef.current?.(st.id, { w: nw });
        }
      }
    };

    const handleUp = (e: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st || e.pointerId !== st.pointerId) return;
      dragStateRef.current = null;
      frozenOffsetsRef.current = null;
      frozenHeightsRef.current = null;
      setActiveDragId(null);
      setIsDraggingCanvasH(false);
      setLiveBadge(null);
      setGuides({ x: [], y: [] });
    };

    window.addEventListener('pointermove', handleMove, { passive: false });
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [activeDragId, isDraggingCanvasH]);

  const startMove = (el: ThermalFreeElement, e: React.PointerEvent) => {
    if (!isInteractive || editingTextId === el.id) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    onSelectElement?.(el.id);
    const visualY = el.y + (computedLayout.yOffsets[el.id] ?? 0);
    frozenOffsetsRef.current = { ...computedLayout.yOffsets };
    frozenHeightsRef.current = {
      unscaledHeight: computedLayout.unscaledHeight,
      finalHeightPx: computedLayout.finalHeightPx,
    };
    if (visualY !== el.y) {
      onUpdateElement?.(el.id, { y: visualY });
    }
    dragStateRef.current = {
      type: 'move',
      id: el.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: el.x,
      origY: visualY,
      w: el.w,
      pointerId: e.pointerId,
      moved: false,
    };
    setActiveDragId(el.id);
  };

  const startResizeSide = (
    el: ThermalFreeElement,
    side: 'left' | 'right',
    e: React.PointerEvent
  ) => {
    if (!isInteractive) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    onSelectElement?.(el.id);
    dragStateRef.current = {
      type: side === 'left' ? 'resize-left' : 'resize-right',
      id: el.id,
      startClientX: e.clientX,
      origX: el.x,
      origW: el.w,
      pointerId: e.pointerId,
    };
    setActiveDragId(el.id);
  };

  const startResizeCorner = (el: ThermalFreeElement, e: React.PointerEvent) => {
    if (!isInteractive) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    onSelectElement?.(el.id);
    dragStateRef.current = {
      type: 'resize-corner',
      id: el.id,
      kind: el.kind,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: el.x,
      origW: el.w,
      origH: el.h ?? 130,
      origFontSize: resolveElementTypography(el, config).fontSizePt,
      pointerId: e.pointerId,
    };
    setActiveDragId(el.id);
  };

  const startCanvasHeightResize = (e: React.PointerEvent) => {
    if (!isInteractive || (!onChangeCanvasHeight && !onChangeNoteTransform)) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    dragStateRef.current = {
      type: 'resize-canvas',
      startClientY: e.clientY,
      origCanvasH: unscaledCanvasHeight,
      pointerId: e.pointerId,
    };
    setIsDraggingCanvasH(true);
  };

  const startWholeNoteMove = (e: React.PointerEvent) => {
    if (!isInteractive || !onChangeNoteTransform) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    dragStateRef.current = {
      type: 'move-note',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origOffsetX: noteOffsetX,
      origOffsetY: noteOffsetY,
      pointerId: e.pointerId,
    };
    setIsDraggingCanvasH(true);
  };

  const startWholeNoteScale = (e: React.PointerEvent) => {
    if (!isInteractive || !onChangeNoteTransform) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    dragStateRef.current = {
      type: 'scale-note',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origScale: noteScale,
      pointerId: e.pointerId,
    };
    setIsDraggingCanvasH(true);
  };

  // Typography defaults for root container
  const bodyFontFamily = getThermalFontCssStack(config.fontFamily);
  const lineHeight = getThermalLineHeight(config.lineSpacing);
  const rowGap =
    config.lineSpacing === 'compact' ? 3 : config.lineSpacing === 'relaxed' ? 8 : 5;

  const renderElementContent = (el: ThermalFreeElement) => {
    const isNarrow = el.w < 210;
    const typo = resolveElementTypography(el, config);
    const elFontFamily = getThermalFontCssStack(typo.fontFamily);
    const elBaseStyle: React.CSSProperties = {
      fontFamily: elFontFamily,
      fontSize: typo.fontPx,
      fontWeight: typo.fontWeightNum,
      fontStyle: typo.fontStyleCss,
      textDecoration: typo.underline ? 'underline' : 'none',
      textTransform: typo.uppercase ? 'uppercase' : 'none',
      letterSpacing: typo.letterSpacingPx !== 0 ? `${typo.letterSpacingPx}px` : undefined,
      lineHeight: typo.lineHeight,
      textAlign: typo.align,
      color: '#000000',
      wordBreak: 'break-word',
    };
    const effSmall = Math.max(9, Math.round((typo.fontPx - 1) * 10) / 10);
    const totalPx = Math.round(
      typo.fontPx * (config.totalsScale === 'large' ? 1.55 : 1.3)
    );

    switch (el.kind) {
      case 'logo': {
        if (!hasLogo) return null;
        const maxH = el.h ?? Math.round(config.logoMaxHeightPx * 1.25);
        return (
          <div
            style={{
              width: '100%',
              height: maxH,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <img
              src={logoSrc}
              alt={config.brandTitle || 'Logo'}
              draggable={false}
              style={{
                maxWidth: '100%',
                maxHeight: '100%',
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                display: 'block',
                pointerEvents: 'none',
                userSelect: 'none',
              }}
            />
          </div>
        );
      }

      case 'brand': {
        const text = isNarrow
          ? config.brandTitle.trim().replace(/\s+/g, '\n')
          : config.brandTitle.trim();
        return (
          <div
            style={{
              ...elBaseStyle,
              whiteSpace: 'pre-line',
            }}
          >
            {text}
          </div>
        );
      }

      case 'contact': {
        return (
          <div style={elBaseStyle}>
            {config.locationText.trim() && <div>{config.locationText}</div>}
            {config.instagramText.trim() && <div>{config.instagramText}</div>}
            {config.phoneText.trim() && <div>{config.phoneText}</div>}
          </div>
        );
      }

      case 'customNote': {
        return (
          <div
            style={{
              ...elBaseStyle,
              whiteSpace: 'pre-line',
            }}
          >
            {config.customHeaderNote.trim()}
          </div>
        );
      }

      case 'text': {
        const isEditing = isInteractive && editingTextId === el.id;

        if (isEditing) {
          return (
            <textarea
              autoFocus
              value={el.text ?? ''}
              rows={Math.max(1, (el.text ?? '').split('\n').length)}
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => onUpdateElement?.(el.id, { text: e.target.value })}
              onBlur={() => setEditingTextId(null)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setEditingTextId(null);
                }
              }}
              style={{
                ...elBaseStyle,
                width: '100%',
                background: 'rgba(255,255,255,0.95)',
                border: '1px solid #D98218',
                borderRadius: 2,
                outline: 'none',
                resize: 'none',
                padding: '1px 2px',
              }}
            />
          );
        }

        return (
          <div
            style={{
              ...elBaseStyle,
              whiteSpace: 'pre-wrap',
              minHeight: Math.round(typo.fontPx * typo.lineHeight),
            }}
          >
            {(el.text || '').trim() || (isInteractive ? '[Doble clic para escribir]' : '')}
          </div>
        );
      }

      case 'line': {
        const style = el.lineStyle || 'dashed';
        const boxH = el.h ?? 10;
        return (
          <div
            style={{
              width: '100%',
              height: boxH,
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <div
              style={{
                width: '100%',
                borderTop:
                  style === 'solid'
                    ? '2px solid #000000'
                    : style === 'double'
                    ? '4px double #000000'
                    : '1.5px dashed #000000',
              }}
            />
          </div>
        );
      }

      case 'metadata': {
        const labelWeight = el.fontWeight === 'normal' ? 500 : 700;
        const valWeight = el.fontWeight === 'bold' ? 700 : 500;
        const renderRow = (label: string, val: React.ReactNode, key: string) => {
          if (config.metadataLayout === 'two-columns' && !isNarrow) {
            return (
              <div
                key={key}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  gap: 6,
                }}
              >
                <span style={{ fontWeight: labelWeight }}>{label}</span>
                <span style={{ textAlign: 'right', fontWeight: valWeight }}>{val}</span>
              </div>
            );
          }
          return (
            <div key={key} style={{ textAlign: typo.align, wordBreak: 'break-word' }}>
              <span style={{ fontWeight: labelWeight }}>{label}</span>{' '}
              <span style={{ fontWeight: valWeight }}>{val}</span>
            </div>
          );
        };

        return (
          <div style={elBaseStyle}>
            {config.showFolio &&
              renderRow(
                config.labelFolio || 'Folio:',
                isStructure ? <span style={slotBoxStyle}>[Folio]</span> : ticket!.folio,
                'folio'
              )}
            {config.showFecha &&
              renderRow(
                config.labelFecha || 'Fecha:',
                isStructure ? (
                  <span style={slotBoxStyle}>[Fecha]</span>
                ) : (
                  formatDateShort(ticket!.fecha)
                ),
                'fecha'
              )}
            {showClientOnTicket &&
              renderRow(
                config.labelCliente || 'Cliente:',
                isStructure ? (
                  <span style={slotBoxStyle}>[Cliente]</span>
                ) : (
                  ticket!.clienteNombre
                ),
                'cliente'
              )}
            {config.showRuta &&
              renderRow(
                config.labelRuta || 'Ruta:',
                isStructure ? <span style={slotBoxStyle}>[Ruta]</span> : ticket!.ruta,
                'ruta'
              )}
          </div>
        );
      }

      case 'items': {
        const titleWeight = el.fontWeight === 'normal' ? 500 : 700;
        const detailWeight = el.fontWeight === 'bold' ? 700 : 500;
        if (isStructure) {
          return (
            <div style={elBaseStyle}>
              <div style={{ marginBottom: rowGap }}>
                <div style={{ fontWeight: titleWeight }}>
                  <span style={slotBoxStyle}>[Producto]</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 4,
                    marginTop: 2,
                    fontWeight: detailWeight,
                  }}
                >
                  <span style={slotBoxStyle}>[Cant × $]</span>
                  <span style={{ ...slotBoxStyle, fontWeight: titleWeight }}>[Importe]</span>
                </div>
              </div>
              {!isNarrow && (
                <div style={{ opacity: 0.72 }}>
                  <div style={{ fontWeight: el.fontWeight === 'normal' ? 500 : 600 }}>
                    <span style={slotBoxStyle}>[Otro producto / cambio]</span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      marginTop: 2,
                      fontWeight: detailWeight,
                    }}
                  >
                    <span style={slotBoxStyle}>[Cant × $]</span>
                    <span style={{ ...slotBoxStyle, fontWeight: titleWeight }}>[Importe]</span>
                  </div>
                </div>
              )}
            </div>
          );
        }
        return (
          <div style={elBaseStyle}>
            {ticket!.items.map((it, idx) => {
              const tipo = getTicketItemTipo(it);
              const badge = getTicketItemBadgeLabel(it);
              return (
                <div key={idx} style={{ marginBottom: Math.max(3, rowGap) }}>
                  <div style={{ fontWeight: titleWeight, wordBreak: 'break-word' }}>
                    {it.productoNombre}
                    {tipo !== 'Venta' ? ` [${badge}]` : ''}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                    <span style={{ fontWeight: detailWeight }}>
                      {it.cantidad} x{' '}
                      {tipo === 'Cortesía' || tipo === 'Cambio'
                        ? '$0.00'
                        : formatCurrency(it.precioUnitario)}
                    </span>
                    <span style={{ fontWeight: titleWeight }}>
                      {tipo === 'Devolución'
                        ? `-${formatCurrency(Math.abs(it.subtotal))}`
                        : formatCurrency(it.subtotal)}
                    </span>
                  </div>
                  {it.motivo && (
                    <div
                      style={{
                        fontSize: Math.max(9, effSmall - 0.5),
                        fontWeight: detailWeight,
                        opacity: 0.85,
                      }}
                    >
                      ({it.motivo})
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      }

      case 'totals': {
        const regularW = el.fontWeight === 'bold' ? 700 : 500;
        const totalW = el.fontWeight === 'normal' ? 600 : 800;
        if (isStructure) {
          return (
            <div style={elBaseStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                <span style={{ fontWeight: regularW }}>{config.labelPiezas || 'Piezas:'}</span>
                <span style={{ ...slotBoxStyle, fontWeight: el.fontWeight === 'normal' ? 500 : 700 }}>
                  [Pzs]
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  gap: 4,
                  fontSize: isNarrow ? Math.max(13, totalPx - 3) : totalPx,
                  fontWeight: totalW,
                  marginTop: 2,
                }}
              >
                <span>{config.labelTotal || 'TOTAL:'}</span>
                <span style={{ ...slotBoxStyle, fontSize: Math.max(11, totalPx - 4) }}>
                  [Total]
                </span>
              </div>
              {config.showPaymentDetails && (
                <div style={{ marginTop: 4, fontSize: effSmall, fontWeight: regularW }}>
                  Pago: <span style={slotBoxStyle}>[Método]</span>
                </div>
              )}
            </div>
          );
        }
        return (
          <div style={elBaseStyle}>
            {summary && (summary.devolucionesMonto > 0 || summary.descuentoMonto > 0) && (
              <div style={{ fontSize: effSmall, fontWeight: regularW, marginBottom: 3 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                  <span>Subtotal:</span>
                  <span>{formatCurrency(summary.subtotalBruto)}</span>
                </div>
                {summary.devolucionesMonto > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                    <span>Devoluciones:</span>
                    <span>-{formatCurrency(summary.devolucionesMonto)}</span>
                  </div>
                )}
                {summary.descuentoMonto > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                    <span>
                      Desc.
                      {summary.descuentoTipo === 'porcentaje' && summary.descuentoValor > 0
                        ? ` (${summary.descuentoValor}%)`
                        : ''}
                      :
                    </span>
                    <span>-{formatCurrency(summary.descuentoMonto)}</span>
                  </div>
                )}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
              <span style={{ fontWeight: regularW }}>{config.labelPiezas || 'Piezas:'}</span>
              <span style={{ fontWeight: el.fontWeight === 'normal' ? 500 : 700 }}>
                {ticket!.totalPiezas}
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                gap: 4,
                fontSize: isNarrow ? Math.max(13, totalPx - 3) : totalPx,
                fontWeight: totalW,
                marginTop: 2,
              }}
            >
              <span>{config.labelTotal || 'TOTAL:'}</span>
              <span>{formatCurrency(ticket!.totalImporte)}</span>
            </div>
            {config.showPaymentDetails && payment && (
              <>
                <div style={{ marginTop: 4, fontSize: effSmall, fontWeight: regularW }}>
                  Pago: {payment.estadoPago} ({payment.metodoPago})
                </div>
                {payment.saldoPendiente > 0 && (
                  <div style={{ fontSize: effSmall, fontWeight: regularW }}>
                    <div>Abonado: {formatCurrency(payment.montoPagado)}</div>
                    <div style={{ fontWeight: el.fontWeight === 'normal' ? 500 : 700 }}>
                      Saldo pend.: {formatCurrency(payment.saldoPendiente)}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        );
      }

      case 'footer': {
        return (
          <div
            style={{
              ...elBaseStyle,
              whiteSpace: 'pre-line',
            }}
          >
            {config.footerText.trim() && (
              <div style={{ fontWeight: el.fontWeight === 'normal' ? 500 : el.fontWeight === 'bold' ? 700 : 600 }}>
                {config.footerText}
              </div>
            )}
            {config.footerSubtext.trim() && (
              <div
                style={{
                  marginTop: 2,
                  fontSize: Math.max(9, effSmall - 1),
                  fontWeight: el.fontWeight === 'bold' ? 700 : 400,
                }}
              >
                {config.footerSubtext}
              </div>
            )}
          </div>
        );
      }
    }
  };

  return (
    <div
      style={{
        width: targetWidth,
        height: Math.ceil(effectiveCanvasHeight * scale),
        position: 'relative',
        backgroundColor: '#FFFFFF',
        overflow: isInteractive ? 'visible' : 'hidden',
      }}
    >
      {/* Scaled canonical 384px 58mm sheet */}
      <div
        onPointerDown={(e) => {
          if (!isInteractive) return;
          if (isWholeNoteTool) {
            startWholeNoteMove(e);
            return;
          }
          onSelectElement?.(null);
          setEditingTextId(null);
        }}
        style={{
          width: THERMAL_CANVAS_WIDTH,
          height: effectiveCanvasHeight,
          position: 'absolute',
          top: 0,
          left: 0,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          backgroundColor: '#FFFFFF',
          color: '#000000',
          fontFamily: bodyFontFamily,
          lineHeight,
          userSelect: isInteractive ? 'none' : 'auto',
          cursor: isWholeNoteTool ? 'move' : 'default',
          outline: isWholeNoteTool ? '2px dashed #D98218' : 'none',
          overflow: isInteractive ? 'visible' : 'hidden',
          ...(isInteractive
            ? {
                backgroundImage:
                  'radial-gradient(rgba(140, 126, 115, 0.22) 1px, transparent 1px)',
                backgroundSize: '16px 16px',
              }
            : {}),
        }}
      >
        {/* Whole-note transform layer (moves & scales the entire note proportionally) */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: THERMAL_CANVAS_WIDTH,
            height: unscaledCanvasHeight,
            transform: `translate(${noteOffsetX}px, ${noteOffsetY}px) scale(${effectiveScale})`,
            transformOrigin: 'top center',
            pointerEvents: isWholeNoteTool ? 'none' : 'auto',
          }}
        >
        {/* Optional alignment guides when snapToGuides is active */}
        {isInteractive &&
          guides.x.map((gx, i) => (
            <div
              key={`gx-${i}`}
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: gx,
                width: 1,
                backgroundColor: '#D98218',
                pointerEvents: 'none',
                zIndex: 9998,
                opacity: 0.75,
              }}
            />
          ))}
        {isInteractive &&
          guides.y.map((gy, i) => (
            <div
              key={`gy-${i}`}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: gy,
                height: 1,
                backgroundColor: '#D98218',
                pointerEvents: 'none',
                zIndex: 9998,
                opacity: 0.75,
              }}
            />
          ))}

        {visibleElements.length === 0 && (
          <div
            style={{
              position: 'absolute',
              inset: 20,
              border: '2px dashed #D8D1C7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              padding: 20,
              fontSize: 14,
              color: '#6E6259',
              fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
            }}
          >
            Todos los elementos están ocultos. Activa alguno o agrega un texto nuevo.
          </div>
        )}

        {visibleElements.map((el) => {
          const yShift = yOffsets[el.id] ?? 0;
          const isSelected = isInteractive && selectedElementId === el.id;
          const isDraggingThis = isInteractive && activeDragId === el.id;
          const showCornerHandle =
            isInteractive &&
            isSelected &&
            (el.kind === 'logo' || isTextThermalElement(el.kind));

          return (
            <div
              key={el.id}
              ref={(node) => {
                elementRefs.current[el.id] = node;
              }}
              onPointerDown={(e) => startMove(el, e)}
              onDoubleClick={(e) => {
                if (!isInteractive) return;
                if (el.kind === 'text') {
                  e.stopPropagation();
                  onSelectElement?.(el.id);
                  setEditingTextId(el.id);
                }
              }}
              style={{
                position: 'absolute',
                left: el.x,
                top: el.y + yShift,
                width: el.w,
                zIndex: isDraggingThis ? 9000 : isSelected ? 8900 : el.z,
                cursor: isInteractive
                  ? isDraggingThis
                    ? 'grabbing'
                    : editingTextId === el.id
                    ? 'text'
                    : 'grab'
                  : 'default',
                touchAction: isInteractive ? 'none' : 'auto',
                outline: isInteractive
                  ? isSelected
                    ? '2px solid #D98218'
                    : '1px solid transparent'
                  : 'none',
                outlineOffset: 1,
                borderRadius: 2,
              }}
              className={
                isInteractive && !isSelected
                  ? 'hover:!outline-1 hover:!outline-dashed hover:!outline-[#8C7E73]'
                  : undefined
              }
            >
              {/* Selected / Hover Element Tag */}
              {isInteractive && isSelected && (
                <div
                  style={{
                    position: 'absolute',
                    top: -22,
                    left: 0,
                    backgroundColor: '#4A2511',
                    color: '#FFFFFF',
                    fontSize: 12,
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: 4,
                    whiteSpace: 'nowrap',
                    pointerEvents: 'none',
                    fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
                    lineHeight: 1.2,
                    boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
                  }}
                >
                  {liveBadge && isDraggingThis
                    ? liveBadge
                    : getThermalElementLabel(el)}
                </div>
              )}

              {renderElementContent(el)}

              {/* Left edge width resize handle */}
              {isInteractive && isSelected && (
                <button
                  type="button"
                  onPointerDown={(e) => startResizeSide(el, 'left', e)}
                  aria-label="Cambiar ancho por la izquierda"
                  style={{
                    position: 'absolute',
                    left: -8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: 12,
                    height: 28,
                    backgroundColor: '#FFFFFF',
                    border: '2px solid #D98218',
                    borderRadius: 99,
                    cursor: 'ew-resize',
                    padding: 0,
                    touchAction: 'none',
                  }}
                />
              )}

              {/* Right edge width resize handle */}
              {isInteractive && isSelected && (
                <button
                  type="button"
                  onPointerDown={(e) => startResizeSide(el, 'right', e)}
                  aria-label="Cambiar ancho por la derecha"
                  style={{
                    position: 'absolute',
                    right: -8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: 12,
                    height: 28,
                    backgroundColor: '#FFFFFF',
                    border: '2px solid #D98218',
                    borderRadius: 99,
                    cursor: 'ew-resize',
                    padding: 0,
                    touchAction: 'none',
                  }}
                />
              )}

              {/* Bottom-right corner handle (logo w/h, text/brand size + width) */}
              {showCornerHandle && (
                <button
                  type="button"
                  onPointerDown={(e) => startResizeCorner(el, e)}
                  aria-label="Arrastrar esquina para cambiar tamaño"
                  title="Arrastra para redimensionar"
                  style={{
                    position: 'absolute',
                    right: -9,
                    bottom: -9,
                    width: 20,
                    height: 20,
                    backgroundColor: '#D98218',
                    border: '2.5px solid #FFFFFF',
                    borderRadius: 99,
                    cursor: 'nwse-resize',
                    padding: 0,
                    boxShadow: '0 1px 4px rgba(0,0,0,0.25)',
                    touchAction: 'none',
                  }}
                />
              )}
            </div>
          );
        })}

        </div>

        {/* Floating badge when moving/scaling whole note */}
        {isInteractive && isDraggingCanvasH && liveBadge && (
          <div
            style={{
              position: 'absolute',
              top: 8,
              left: '50%',
              transform: 'translateX(-50%)',
              backgroundColor: '#4A2511',
              color: '#FFFFFF',
              fontSize: 12,
              fontWeight: 700,
              padding: '3px 10px',
              borderRadius: 99,
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
              zIndex: 9999,
              fontFamily: '"JetBrains Mono", monospace',
              boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
            }}
          >
            {liveBadge}
          </div>
        )}

        {/* Bottom paper height drag handle in editor mode */}
        {isInteractive && (onChangeCanvasHeight || onChangeNoteTransform) && (
          <button
            type="button"
            onPointerDown={startCanvasHeightResize}
            title="Arrastra hacia arriba o abajo para ajustar el largo del papel"
            style={{
              position: 'absolute',
              left: 0,
              right: 26,
              bottom: -14,
              height: 22,
              backgroundColor: isDraggingCanvasH ? '#FAF6F0' : 'transparent',
              border: 'none',
              borderTop: isDraggingCanvasH ? '2px solid #D98218' : '2px dashed #C7BEB3',
              cursor: 'ns-resize',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 0,
              zIndex: 9500,
              touchAction: 'none',
            }}
          >
            <span
              style={{
                backgroundColor: isDraggingCanvasH ? '#D98218' : '#8C7E73',
                color: '#FFFFFF',
                fontSize: 11,
                fontWeight: 700,
                padding: '1px 10px',
                borderRadius: 99,
                fontFamily: '"JetBrains Mono", monospace',
              }}
            >
              {config.autoFitToLength
                ? `Fijo ${finalLengthCm.toFixed(1)} cm · ${effectiveCanvasHeight} px ↕`
                : config.autoTrimBottom
                ? `Auto ${finalLengthCm.toFixed(1)} cm · ${effectiveCanvasHeight} px ↕`
                : `Largo ${finalLengthCm.toFixed(1)} cm · ${effectiveCanvasHeight} px ↕`}
            </span>
          </button>
        )}

        {/* Bottom-right corner handle to scale the ENTIRE note smaller or larger */}
        {isInteractive && onChangeNoteTransform && (
          <button
            type="button"
            onPointerDown={startWholeNoteScale}
            aria-label="Arrastrar esquina para hacer la nota más chica o más grande"
            title="Arrastra esta esquina para hacer toda la nota más chica o más grande"
            style={{
              position: 'absolute',
              right: -11,
              bottom: -11,
              width: 24,
              height: 24,
              backgroundColor: '#4A2511',
              border: '2.5px solid #FFFFFF',
              borderRadius: 6,
              cursor: 'nwse-resize',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 0,
              zIndex: 9600,
              boxShadow: '0 2px 6px rgba(0,0,0,0.28)',
              touchAction: 'none',
            }}
          >
            <span
              style={{
                display: 'block',
                width: 8,
                height: 8,
                borderRight: '2.5px solid #FFFFFF',
                borderBottom: '2.5px solid #FFFFFF',
              }}
            />
          </button>
        )}
      </div>
    </div>
  );
};
