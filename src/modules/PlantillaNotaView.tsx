import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  ArrowDownToLine,
  Bold,
  Check,
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Italic,
  Layers,
  Magnet,
  Minus,
  Move,
  Plus,
  RotateCcw,
  Save,
  Scissors,
  Trash2,
  Type,
  Underline,
  Upload,
} from 'lucide-react';
import {
  cloneElements,
  compactElementsVertically,
  computeThermalRenderLayout,
  createFreeLineElement,
  createFreeTextElement,
  DEFAULT_FREE_ELEMENTS,
  getThermalElementFullLabel,
  getThermalElementLabel,
  getVisibleFreeElements,
  isTextThermalElement,
  loadThermalTemplate,
  makeElementId,
  normalizeThermalTemplate,
  resetThermalTemplate,
  resolveElementTypography,
  resolveThermalLogoPath,
  saveThermalTemplate,
  THERMAL_CANVAS_WIDTH,
  THERMAL_FONT_OPTIONS,
  THERMAL_LAYOUT_PRESETS,
  THERMAL_MAX_CANVAS_HEIGHT,
  THERMAL_MAX_LENGTH_CM,
  THERMAL_MIN_CANVAS_HEIGHT,
  THERMAL_MIN_LENGTH_CM,
  THERMAL_PX_PER_CM,
  ThermalAlign,
  ThermalFontFamily,
  ThermalFreeElement,
  ThermalLineSpacing,
  ThermalLineStyle,
  ThermalLogoSource,
  ThermalMetadataLayout,
  ThermalReceiptConfig,
  ThermalTotalsScale,
} from '../utils/thermalTemplate';
import { processLogoImageFile, THERMAL_LOGO_PATH } from '../utils/themeManager';
import { prepareCrispThermalLogoDataUrl } from '../utils/ticketShare';
import { ThermalReceiptPaper } from '../components/ThermalReceiptPaper';

interface PlantillaNotaViewProps {
  appLogoUrl: string;
  onTemplateSaved: (config: ThermalReceiptConfig) => void;
}

type DesignerTab = 'imagen' | 'letra' | 'textos' | 'capas';

const AlignControl: React.FC<{
  value: ThermalAlign;
  onChange: (next: ThermalAlign) => void;
  label: string;
}> = ({ value, onChange, label }) => (
  <div className="space-y-1.5">
    <span className="block text-xs font-semibold text-[#49403A]">{label}</span>
    <div className="grid grid-cols-3 gap-1.5">
      {(
        [
          { id: 'left', icon: AlignLeft, text: 'Izquierda' },
          { id: 'center', icon: AlignCenter, text: 'Centro' },
          { id: 'right', icon: AlignRight, text: 'Derecha' },
        ] as const
      ).map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`min-h-[36px] inline-flex items-center justify-center gap-1 rounded-xl border px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              active
                ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                : 'border-[#E7E3DC] bg-white text-[#49403A] hover:bg-[#FAF8F5]'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{opt.text}</span>
          </button>
        );
      })}
    </div>
  </div>
);

export const PlantillaNotaView: React.FC<PlantillaNotaViewProps> = ({
  appLogoUrl,
  onTemplateSaved,
}) => {
  const [draft, setDraft] = useState<ThermalReceiptConfig>(() => loadThermalTemplate());
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() =>
    JSON.stringify(loadThermalTemplate())
  );
  const [activeTab, setActiveTab] = useState<DesignerTab>('capas');
  const [resolvedLogoSrc, setResolvedLogoSrc] = useState<string>(() =>
    resolveThermalLogoPath(loadThermalTemplate(), appLogoUrl)
  );
  const [logoError, setLogoError] = useState('');
  const [isProcessingLogo, setIsProcessingLogo] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [canvasTool, setCanvasTool] = useState<'elements' | 'note'>('elements');
  const [contentBottom, setContentBottom] = useState<number>(600);
  const [measuredHeightsMap, setMeasuredHeightsMap] = useState<Record<string, number>>({});
  const latestMeasuredHeightsRef = useRef<Record<string, number>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const rawPath = resolveThermalLogoPath(draft, appLogoUrl);
    if (!rawPath || draft.logoSource === 'none') {
      setResolvedLogoSrc('');
      return;
    }
    let active = true;
    setResolvedLogoSrc((prev) => prev || rawPath);
    const timer = window.setTimeout(() => {
      prepareCrispThermalLogoDataUrl(rawPath, 960, {
        contrast: draft.logoContrast,
        mode: draft.logoRenderMode,
      }).then((dataUrl) => {
        if (active && dataUrl) {
          setResolvedLogoSrc(dataUrl);
        }
      });
    }, 60);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    draft.logoSource,
    draft.customLogoDataUrl,
    draft.logoContrast,
    draft.logoRenderMode,
    appLogoUrl,
  ]);

  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(draft) !== savedSnapshot,
    [draft, savedSnapshot]
  );

  const selectedElement = useMemo(
    () => draft.freeElements.find((e) => e.id === selectedId) || null,
    [draft.freeElements, selectedId]
  );

  const patch = (partial: Partial<ThermalReceiptConfig>) => {
    setFeedback('');
    setDraft((prev) => normalizeThermalTemplate({ ...prev, ...partial }));
  };

  const updateElement = (elementId: string, partial: Partial<ThermalFreeElement>) => {
    setFeedback('');
    setDraft((prev) => {
      const nextElements = prev.freeElements.map((el) =>
        el.id === elementId ? { ...el, ...partial } : el
      );
      return normalizeThermalTemplate({ ...prev, freeElements: nextElements });
    });
  };

  const handleMeasuredHeights = (heights: Record<string, number>) => {
    latestMeasuredHeightsRef.current = { ...latestMeasuredHeightsRef.current, ...heights };
    setMeasuredHeightsMap((prev) => ({ ...prev, ...heights }));
    setDraft((prev) => {
      let changed = false;
      const next = prev.freeElements.map((el) => {
        if ((el.kind === 'items' || el.kind === 'totals') && heights[el.id]) {
          if (Math.abs((el.editorHeight ?? 0) - heights[el.id]) >= 3) {
            changed = true;
            return { ...el, editorHeight: heights[el.id] };
          }
        }
        return el;
      });
      if (!changed) return prev;
      return { ...prev, freeElements: next };
    });
  };

  const handleCompactGapsNow = () => {
    const packed = compactElementsVertically(
      draft.freeElements,
      latestMeasuredHeightsRef.current,
      draft.sectionGapPx ?? 10
    );
    patch({ freeElements: packed });
    setFeedback('Espacios en blanco cerrados automáticamente.');
  };

  const liveLayoutInfo = useMemo(() => {
    const hasLogo = Boolean(resolvedLogoSrc) && draft.logoSource !== 'none';
    const visible = getVisibleFreeElements(draft, hasLogo, draft.showCliente);
    return computeThermalRenderLayout(visible, measuredHeightsMap, draft, true);
  }, [draft, resolvedLogoSrc, measuredHeightsMap]);

  // Keyboard arrow nudge (1px, Shift+Arrow = 10px) for selected element
  useEffect(() => {
    if (!selectedId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (
        e.key !== 'ArrowLeft' &&
        e.key !== 'ArrowRight' &&
        e.key !== 'ArrowUp' &&
        e.key !== 'ArrowDown' &&
        e.key !== 'Delete' &&
        e.key !== 'Backspace'
      ) {
        return;
      }

      const target = draft.freeElements.find((el) => el.id === selectedId);
      if (!target) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (target.kind === 'text' || target.kind === 'line') {
          e.preventDefault();
          removeElement(target.id);
        }
        return;
      }

      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const nx =
        e.key === 'ArrowLeft'
          ? Math.max(0, target.x - step)
          : e.key === 'ArrowRight'
          ? Math.min(THERMAL_CANVAS_WIDTH - Math.min(24, target.w), target.x + step)
          : target.x;
      const ny =
        e.key === 'ArrowUp'
          ? Math.max(0, target.y - step)
          : e.key === 'ArrowDown'
          ? Math.min(THERMAL_MAX_CANVAS_HEIGHT - 16, target.y + step)
          : target.y;
      updateElement(target.id, { x: nx, y: ny });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, draft.freeElements]);

  const handleUploadCustomLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError('');
    setIsProcessingLogo(true);
    try {
      const dataUrl = await processLogoImageFile(file);
      const nextElements = draft.freeElements.map((el) =>
        el.kind === 'logo' ? { ...el, visible: true } : el
      );
      patch({
        logoSource: 'custom',
        customLogoDataUrl: dataUrl,
        freeElements: nextElements,
      });
    } catch (err) {
      setLogoError(
        err instanceof Error ? err.message : 'No se pudo cargar la imagen seleccionada.'
      );
    } finally {
      setIsProcessingLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const addFreeText = () => {
    const nextEl = createFreeTextElement(draft.freeElements);
    patch({ freeElements: [...draft.freeElements, nextEl] });
    setSelectedId(nextEl.id);
    setFeedback('Texto agregado. Arrástralo a cualquier punto o haz doble clic sobre él para escribir.');
  };

  const addFreeLine = () => {
    const nextEl = createFreeLineElement(draft.freeElements);
    patch({ freeElements: [...draft.freeElements, nextEl] });
    setSelectedId(nextEl.id);
    setFeedback('Línea divisoria agregada. Arrástrala y ajusta su ancho como quieras.');
  };

  const duplicateElement = (elementId: string) => {
    const orig = draft.freeElements.find((e) => e.id === elementId);
    if (!orig || (orig.kind !== 'text' && orig.kind !== 'line')) return;
    const maxZ = draft.freeElements.reduce((m, e) => Math.max(m, e.z), 0);
    const copy: ThermalFreeElement = {
      ...orig,
      id: makeElementId(orig.kind),
      x: Math.min(THERMAL_CANVAS_WIDTH - orig.w, orig.x + 12),
      y: Math.min(THERMAL_MAX_CANVAS_HEIGHT - 20, orig.y + 18),
      z: maxZ + 1,
    };
    patch({ freeElements: [...draft.freeElements, copy] });
    setSelectedId(copy.id);
  };

  const removeElement = (elementId: string) => {
    const target = draft.freeElements.find((e) => e.id === elementId);
    if (!target) return;
    if (target.kind === 'text' || target.kind === 'line') {
      patch({ freeElements: draft.freeElements.filter((e) => e.id !== elementId) });
      if (selectedId === elementId) setSelectedId(null);
    } else {
      updateElement(elementId, { visible: false });
      if (selectedId === elementId) setSelectedId(null);
    }
  };

  const bringForward = (elementId: string) => {
    const maxZ = draft.freeElements.reduce((m, e) => Math.max(m, e.z), 0);
    updateElement(elementId, { z: maxZ + 1 });
  };

  const sendBackward = (elementId: string) => {
    const minZ = draft.freeElements.reduce((m, e) => Math.min(m, e.z), 999);
    const nextZ = Math.max(0, minZ - 1);
    const normalized = draft.freeElements.map((e) => {
      if (e.id === elementId) return { ...e, z: nextZ };
      return { ...e, z: e.z + 1 };
    });
    patch({ freeElements: normalized });
  };

  const toggleElementVisibility = (elementId: string) => {
    const target = draft.freeElements.find((e) => e.id === elementId);
    if (!target) return;
    updateElement(elementId, { visible: !target.visible });
  };

  const applyPreset = (presetId: string) => {
    const preset = THERMAL_LAYOUT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    // Preserve any custom free text boxes the user added
    const userTexts = draft.freeElements.filter((e) => e.kind === 'text');
    const baseMaxZ = preset.elements.reduce((m, e) => Math.max(m, e.z), 0);
    const keptTexts = userTexts.map((t, i) => ({ ...t, z: baseMaxZ + i + 1 }));
    patch({
      freeElements: [...cloneElements(preset.elements), ...keptTexts],
      canvasHeight: preset.canvasHeight,
      ...(preset.contactAlign ? { contactAlign: preset.contactAlign } : {}),
      ...(preset.headerAlign ? { headerAlign: preset.headerAlign } : {}),
      ...(preset.metadataAlign ? { metadataAlign: preset.metadataAlign } : {}),
    });
    setSelectedId(null);
    setFeedback(`Combinación «${preset.label}» aplicada. Mueve cualquier elemento libremente.`);
  };

  const handleSave = () => {
    const saved = saveThermalTemplate(draft);
    setDraft(saved);
    setSavedSnapshot(JSON.stringify(saved));
    onTemplateSaved(saved);
    setFeedback('Plantilla guardada. Los próximos pedidos saldrán exactamente como la dejaste.');
  };

  const handleReset = () => {
    const def = resetThermalTemplate();
    setDraft(def);
    setSavedSnapshot(JSON.stringify(def));
    setSelectedId(null);
    onTemplateSaved(def);
    setFeedback('Se restableció la nota predeterminada de 58mm.');
  };

  const logoElement = draft.freeElements.find((e) => e.kind === 'logo');
  const brandElement = draft.freeElements.find((e) => e.kind === 'brand');

  const sortedLayersDesc = useMemo(
    () => [...draft.freeElements].sort((a, b) => b.z - a.z),
    [draft.freeElements]
  );

  const getEditTabForElement = (el: ThermalFreeElement): DesignerTab => {
    if (el.kind === 'logo' || el.kind === 'brand') return 'imagen';
    if (el.kind === 'contact' || el.kind === 'customNote' || el.kind === 'footer') {
      return 'textos';
    }
    if (el.kind === 'metadata' || el.kind === 'totals') return 'letra';
    return 'capas';
  };

  const getElementAlign = (el: ThermalFreeElement): ThermalAlign | null => {
    if (el.kind === 'text') return el.align || 'center';
    if (el.kind === 'brand') return el.align || draft.headerAlign;
    if (el.kind === 'contact') return el.align || draft.contactAlign;
    if (el.kind === 'customNote') return el.align || draft.customNoteAlign;
    if (el.kind === 'metadata') {
      return draft.metadataLayout === 'stacked' ? el.align || draft.metadataAlign : null;
    }
    if (el.kind === 'footer') return el.align || draft.footerAlign;
    return null;
  };

  const setElementAlign = (el: ThermalFreeElement, align: ThermalAlign) => {
    updateElement(el.id, { align });
    if (el.kind === 'contact') patch({ contactAlign: align });
    else if (el.kind === 'customNote') patch({ customNoteAlign: align });
    else if (el.kind === 'metadata') patch({ metadataAlign: align });
    else if (el.kind === 'footer') patch({ footerAlign: align });
  };

  const tabs: Array<{
    id: DesignerTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'capas', label: 'Capas y textos', icon: Layers },
    { id: 'imagen', label: 'Imagen y marca', icon: ImageIcon },
    { id: 'letra', label: 'Letra y estilo', icon: Type },
    { id: 'textos', label: 'Textos fijos', icon: Save },
  ];

  const logoOptions: Array<{
    id: ThermalLogoSource;
    label: string;
    thumb?: string;
  }> = [
    { id: 'sketch', label: 'Dibujo 58mm', thumb: THERMAL_LOGO_PATH },
    { id: 'brand', label: 'Logo de la app', thumb: appLogoUrl },
    { id: 'custom', label: 'Imagen propia', thumb: draft.customLogoDataUrl },
    { id: 'none', label: 'Sin imagen' },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E7E3DC] pb-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#1F1A17]">Diseño de nota 58mm</h1>
          <p className="text-sm text-[#6E6259]">
            Posición 100% libre por píxel: coloca cualquier elemento o agrega textos y líneas donde tú quieras, incluso encimados. Nada intercambia lugar.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-[#D8D1C7] bg-white px-3.5 text-xs font-semibold text-[#49403A] hover:bg-[#FAF8F5] transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restablecer</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-[var(--theme-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--theme-primary-hover)] transition-colors whitespace-nowrap"
          >
            <Check className="w-4 h-4" />
            <span>{hasUnsavedChanges ? 'Guardar plantilla' : 'Plantilla guardada'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          {feedback}
        </div>
      )}

      {hasUnsavedChanges && !feedback && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
          Tienes cambios sin guardar. Toca «Guardar plantilla» para aplicarlos a los próximos pedidos, imagen 58mm e impresión Bluetooth.
        </div>
      )}

      {/* Main 2-column layout: Controls left, freeform 384px pixel canvas right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controls Column */}
        <div className="lg:col-span-7 xl:col-span-7 space-y-5 order-2 lg:order-1">
          {/* Segmented Tabs */}
          <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#EFECE6]">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex-1 min-w-[120px] min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-[#1F1A17] shadow-xs'
                      : 'text-[#6E6259] hover:text-[#1F1A17]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="rounded-2xl border border-[#E7E3DC] bg-white p-5 sm:p-6 space-y-6">
            {/* TAB 1: Capas y textos libres */}
            {activeTab === 'capas' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#1F1A17]">
                      Elementos en el lienzo
                    </h2>
                    <p className="text-xs text-[#6E6259]">
                      Agrega textos libres o líneas, controla qué va encima y muestra u oculta cada parte.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={addFreeText}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--theme-primary)] px-3 text-xs font-semibold text-white hover:bg-[var(--theme-primary-hover)] whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar texto</span>
                    </button>
                    <button
                      type="button"
                      onClick={addFreeLine}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs font-semibold text-[#1F1A17] hover:bg-[#FAF8F5] whitespace-nowrap"
                    >
                      <Minus className="w-3.5 h-3.5" />
                      <span>Línea</span>
                    </button>
                  </div>
                </div>

                {/* Selected layer quick coordinate + typography box when inside tab */}
                <div className="divide-y divide-[#EFECE6] rounded-xl border border-[#E7E3DC] overflow-hidden">
                  {sortedLayersDesc.map((el) => {
                    const isSelected = selectedId === el.id;
                    const isCustom = el.kind === 'text' || el.kind === 'line';
                    return (
                      <div
                        key={el.id}
                        onClick={() => setSelectedId(el.id)}
                        className={`px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          isSelected ? 'bg-[var(--theme-tint)]' : 'bg-white hover:bg-[#FAF8F5]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleElementVisibility(el.id);
                            }}
                            title={el.visible ? 'Ocultar' : 'Mostrar'}
                            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 ${
                              el.visible
                                ? 'border-[#E7E3DC] bg-white text-[#1F1A17]'
                                : 'border-[#D8D1C7] bg-[#EFECE6] text-[#8C7E73]'
                            }`}
                          >
                            {el.visible ? (
                              <Eye className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-xs font-semibold truncate ${
                                el.visible ? 'text-[#1F1A17]' : 'text-[#8C7E73] line-through'
                              }`}
                            >
                              {getThermalElementLabel(el)}
                              {el.kind === 'text' && (
                                <span className="ml-1.5 text-[10px] font-medium text-[#8C7E73]">
                                  · texto libre
                                </span>
                              )}
                            </div>
                            <div className="text-[10.5px] font-mono text-[#8C7E73] tabular-nums">
                              x:{el.x} y:{el.y} · ancho:{el.w}px
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => bringForward(el.id)}
                            title="Traer al frente"
                            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E7E3DC] bg-white text-[#49403A] hover:bg-[#FAF8F5]"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => sendBackward(el.id)}
                            title="Enviar atrás"
                            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E7E3DC] bg-white text-[#49403A] hover:bg-[#FAF8F5]"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          {isCustom && (
                            <>
                              <button
                                type="button"
                                onClick={() => duplicateElement(el.id)}
                                title="Duplicar"
                                className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E7E3DC] bg-white text-[#49403A] hover:bg-[#FAF8F5]"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeElement(el.id)}
                                title="Eliminar"
                                className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E7E3DC] bg-white text-[#B91C1C] hover:bg-red-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFECE6]">
                  <label className="flex items-center gap-3 text-xs font-semibold text-[#49403A]">
                    <span>Largo total del lienzo:</span>
                    <input
                      type="number"
                      min={THERMAL_MIN_CANVAS_HEIGHT}
                      max={THERMAL_MAX_CANVAS_HEIGHT}
                      value={draft.canvasHeight}
                      onChange={(e) =>
                        patch({
                          canvasHeight: Math.max(
                            THERMAL_MIN_CANVAS_HEIGHT,
                            Math.min(THERMAL_MAX_CANVAS_HEIGHT, Number(e.target.value) || 600)
                          ),
                        })
                      }
                      className="w-20 min-h-[34px] rounded-lg border border-[#D8D1C7] bg-white px-2 font-mono text-xs text-[#1F1A17]"
                    />
                    <span className="font-mono text-[#8C7E73]">px</span>
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      patch({
                        freeElements: cloneElements(DEFAULT_FREE_ELEMENTS),
                        canvasHeight: 620,
                      })
                    }
                    className="min-h-[34px] rounded-lg border border-[#D8D1C7] px-2.5 text-[11px] font-semibold text-[#49403A] hover:bg-[#FAF8F5]"
                  >
                    Restablecer posiciones
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2: Imagen y marca */}
            {activeTab === 'imagen' && (
              <div className="space-y-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-[#1F1A17]">Imagen / logo</h2>
                    <button
                      type="button"
                      disabled={isProcessingLogo}
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-[#D8D1C7] bg-[#FAF8F5] px-3 text-xs font-semibold text-[#1F1A17] hover:bg-[#EFECE6] disabled:opacity-60 whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isProcessingLogo ? 'Procesando...' : 'Subir imagen'}</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={handleUploadCustomLogo}
                    />
                  </div>
                  {logoError && (
                    <p className="text-xs font-medium text-red-700">{logoError}</p>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {logoOptions.map((opt) => {
                      const active = draft.logoSource === opt.id;
                      const disabled = opt.id === 'custom' && !draft.customLogoDataUrl;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            if (disabled) {
                              fileInputRef.current?.click();
                              return;
                            }
                            patch({
                              logoSource: opt.id,
                              freeElements:
                                opt.id === 'none'
                                  ? draft.freeElements
                                  : draft.freeElements.map((el) =>
                                      el.kind === 'logo' ? { ...el, visible: true } : el
                                    ),
                            });
                          }}
                          className={`rounded-xl border p-2.5 flex flex-col items-center justify-between gap-2 transition-colors ${
                            active
                              ? 'border-[var(--theme-primary)] bg-[var(--theme-tint)]'
                              : 'border-[#E7E3DC] bg-white hover:bg-[#FAF8F5]'
                          }`}
                        >
                          <div className="h-14 w-full flex items-center justify-center rounded-lg bg-white border border-[#EFECE6] overflow-hidden">
                            {opt.thumb ? (
                              <img
                                src={opt.thumb}
                                alt={opt.label}
                                className="max-h-12 max-w-full object-contain"
                              />
                            ) : (
                              <span className="text-[11px] text-[#8C7E73]">
                                {opt.id === 'custom' ? 'Subir...' : 'Ninguna'}
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-semibold text-[#1F1A17] whitespace-nowrap">
                            {opt.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {draft.logoSource !== 'none' && logoElement && (
                  <div className="border-t border-[#EFECE6] pt-5 space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <label className="space-y-2 block">
                        <div className="flex items-center justify-between text-xs font-semibold text-[#49403A]">
                          <span>Ancho de la imagen</span>
                          <span className="font-mono tabular-nums text-[#1F1A17]">
                            {logoElement.w} px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={40}
                          max={THERMAL_CANVAS_WIDTH - logoElement.x}
                          step={1}
                          value={logoElement.w}
                          onChange={(e) =>
                            updateElement(logoElement.id, { w: Number(e.target.value) })
                          }
                          className="w-full accent-[var(--theme-primary)]"
                        />
                      </label>

                      <label className="space-y-2 block">
                        <div className="flex items-center justify-between text-xs font-semibold text-[#49403A]">
                          <span>Alto máximo de la imagen</span>
                          <span className="font-mono tabular-nums text-[#1F1A17]">
                            {logoElement.h ?? 140} px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={32}
                          max={320}
                          step={2}
                          value={logoElement.h ?? 140}
                          onChange={(e) =>
                            updateElement(logoElement.id, { h: Number(e.target.value) })
                          }
                          className="w-full accent-[var(--theme-primary)]"
                        />
                      </label>
                    </div>

                    <div className="rounded-xl border border-[#E7E3DC] bg-[#FAF8F5] p-3.5 space-y-3.5">
                      <div className="space-y-1">
                        <div className="text-xs font-bold text-[#1F1A17]">
                          Calidad y nitidez del logo (58mm)
                        </div>
                        <p className="text-[11px] text-[#6E6259] leading-snug">
                          Los márgenes blancos se recortan en automático y los trazos se enfocan
                          para aprovechar todos los puntos de la impresora térmica.
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-[#49403A]">
                          Estilo de impresión del logo
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { id: 'auto', label: 'Auto' },
                              { id: 'sharp', label: 'Nítido B/N' },
                              { id: 'dither', label: 'Sombreado' },
                            ] as const
                          ).map((opt) => {
                            const active = (draft.logoRenderMode ?? 'auto') === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => patch({ logoRenderMode: opt.id })}
                                className={`min-h-[36px] rounded-lg border px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                                  active
                                    ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                                    : 'border-[#E7E3DC] bg-white text-[#49403A] hover:bg-[#F3EFE8]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <label className="space-y-2 block">
                        <div className="flex items-center justify-between text-xs font-semibold text-[#49403A]">
                          <span>Oscuridad / limpieza del logo</span>
                          <span className="font-mono tabular-nums text-[#1F1A17]">
                            {draft.logoContrast ?? 150}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={105}
                          max={210}
                          step={1}
                          value={draft.logoContrast ?? 150}
                          onChange={(e) => patch({ logoContrast: Number(e.target.value) })}
                          className="w-full accent-[var(--theme-primary)]"
                        />
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {[
                            { label: 'Limpio', value: 130 },
                            { label: 'Nítido', value: 150 },
                            { label: 'Fuerte', value: 175 },
                            { label: 'Oscuro', value: 198 },
                          ].map((preset) => {
                            const active = (draft.logoContrast ?? 150) === preset.value;
                            return (
                              <button
                                key={preset.value}
                                type="button"
                                onClick={() => patch({ logoContrast: preset.value })}
                                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                  active
                                    ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                                    : 'border-[#E7E3DC] bg-white text-[#49403A] hover:bg-[#F3EFE8]'
                                }`}
                              >
                                {preset.label} ({preset.value})
                              </button>
                            );
                          })}
                        </div>
                      </label>
                    </div>
                  </div>
                )}

                <div className="border-t border-[#EFECE6] pt-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-[#1F1A17]">Nombre del negocio</h2>
                    {brandElement && (
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-[#49403A] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={brandElement.visible}
                          onChange={() => toggleElementVisibility(brandElement.id)}
                          className="w-4 h-4 accent-[var(--theme-primary)]"
                        />
                        <span>Visible</span>
                      </label>
                    )}
                  </div>

                  <input
                    type="text"
                    value={draft.brandTitle}
                    onChange={(e) => patch({ brandTitle: e.target.value })}
                    placeholder="Productos Astorga"
                    className="w-full min-h-[42px] rounded-xl border border-[#D8D1C7] bg-white px-3.5 text-sm text-[#1F1A17] focus:outline-none focus:border-[var(--theme-primary)]"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="space-y-2 block">
                      <div className="flex items-center justify-between text-xs font-semibold text-[#49403A]">
                        <span>Tamaño del nombre</span>
                        <span className="font-mono tabular-nums text-[#1F1A17]">
                          {draft.brandFontSize} pt
                        </span>
                      </div>
                      <input
                        type="range"
                        min={9}
                        max={34}
                        step={1}
                        value={draft.brandFontSize}
                        onChange={(e) =>
                          patch({ brandFontSize: Number(e.target.value) })
                        }
                        className="w-full accent-[var(--theme-primary)]"
                      />
                    </label>

                    <label className="space-y-1.5 block">
                      <span className="block text-xs font-semibold text-[#49403A]">
                        Tipo de letra del nombre
                      </span>
                      <select
                        value={draft.headerBrandFontFamily}
                        onChange={(e) =>
                          patch({
                            headerBrandFontFamily: e.target.value as ThermalFontFamily,
                          })
                        }
                        className="w-full min-h-[40px] rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs font-medium text-[#1F1A17]"
                      >
                        {THERMAL_FONT_OPTIONS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <AlignControl
                    label="Alineación del nombre"
                    value={brandElement?.align || draft.headerAlign}
                    onChange={(align) => {
                      if (brandElement) updateElement(brandElement.id, { align });
                      patch({ headerAlign: align });
                    }}
                  />
                </div>
              </div>
            )}

            {/* TAB 3: Letra y estilo */}
            {activeTab === 'letra' && (
              <div className="space-y-6">
                <div className="space-y-3">
                  <h2 className="text-sm font-bold text-[#1F1A17]">
                    Tipo de letra general de la nota
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {THERMAL_FONT_OPTIONS.map((opt) => {
                      const active = draft.fontFamily === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => patch({ fontFamily: opt.id })}
                          className={`rounded-xl border p-3.5 text-left transition-colors ${
                            active
                              ? 'border-[var(--theme-primary)] bg-[var(--theme-tint)]'
                              : 'border-[#E7E3DC] bg-white hover:bg-[#FAF8F5]'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-xs font-bold text-[#1F1A17]">
                              {opt.label}
                            </span>
                            <span
                              className="text-sm font-semibold text-[#1F1A17]"
                              style={{ fontFamily: opt.cssFamily }}
                            >
                              {opt.sample}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-[#6E6259]">
                            {opt.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-[#EFECE6] pt-5 grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#49403A]">
                      <span>Tamaño de letra del cuerpo</span>
                      <span className="font-mono tabular-nums text-[#1F1A17]">
                        {draft.bodyFontSize} pt
                      </span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={16}
                      step={0.5}
                      value={draft.bodyFontSize}
                      onChange={(e) =>
                        patch({ bodyFontSize: Number(e.target.value) })
                      }
                      className="w-full accent-[var(--theme-primary)]"
                    />
                    <div className="flex gap-1.5">
                      {[
                        { label: 'Chica (9)', val: 9 },
                        { label: 'Normal (10)', val: 10 },
                        { label: 'Grande (12)', val: 12 },
                      ].map((preset) => (
                        <button
                          key={preset.val}
                          type="button"
                          onClick={() => patch({ bodyFontSize: preset.val })}
                          className={`flex-1 min-h-[32px] rounded-lg border text-[11px] font-semibold ${
                            draft.bodyFontSize === preset.val
                              ? 'border-[var(--theme-primary)] bg-[var(--theme-tint)] text-[var(--theme-primary)]'
                              : 'border-[#E7E3DC] bg-white text-[#6E6259]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <span className="block text-xs font-semibold text-[#49403A]">
                        Espaciado entre líneas
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'compact', label: 'Compacto' },
                            { id: 'normal', label: 'Normal' },
                            { id: 'relaxed', label: 'Amplio' },
                          ] as Array<{ id: ThermalLineSpacing; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => patch({ lineSpacing: opt.id })}
                            className={`min-h-[38px] rounded-xl border text-xs font-semibold ${
                              draft.lineSpacing === opt.id
                                ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                                : 'border-[#E7E3DC] bg-white text-[#49403A]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-xs font-semibold text-[#49403A]">
                        Tamaño del Total
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { id: 'normal', label: 'Normal' },
                            { id: 'large', label: 'Destacado' },
                          ] as Array<{ id: ThermalTotalsScale; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => patch({ totalsScale: opt.id })}
                            className={`min-h-[38px] rounded-xl border text-xs font-semibold ${
                              draft.totalsScale === opt.id
                                ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                                : 'border-[#E7E3DC] bg-white text-[#49403A]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="border-t border-[#EFECE6] pt-5 space-y-4">
                  <div className="space-y-1.5">
                    <span className="block text-xs font-semibold text-[#49403A]">
                      Formato de datos (Folio, Fecha, Cliente, Ruta)
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          {
                            id: 'stacked',
                            label: 'En línea (etiqueta + valor)',
                            desc: 'Permite alinear izq., centro o der.',
                          },
                          {
                            id: 'two-columns',
                            label: 'Dos columnas',
                            desc: 'Etiqueta izq. y dato der.',
                          },
                        ] as Array<{
                          id: ThermalMetadataLayout;
                          label: string;
                          desc: string;
                        }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => patch({ metadataLayout: opt.id })}
                          className={`rounded-xl border px-3 py-2.5 text-left ${
                            draft.metadataLayout === opt.id
                              ? 'border-[var(--theme-primary)] bg-[var(--theme-tint)]'
                              : 'border-[#E7E3DC] bg-white'
                          }`}
                        >
                          <div className="text-xs font-bold text-[#1F1A17]">
                            {opt.label}
                          </div>
                          <div className="text-[11px] text-[#6E6259]">{opt.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <AlignControl
                      label="Contacto (ubicación / tel.)"
                      value={draft.contactAlign}
                      onChange={(contactAlign) => patch({ contactAlign })}
                    />
                    <AlignControl
                      label="Aviso personalizado"
                      value={draft.customNoteAlign}
                      onChange={(customNoteAlign) => patch({ customNoteAlign })}
                    />
                    {draft.metadataLayout === 'stacked' && (
                      <AlignControl
                        label="Datos de la nota"
                        value={draft.metadataAlign}
                        onChange={(metadataAlign) => patch({ metadataAlign })}
                      />
                    )}
                    <AlignControl
                      label="Mensaje de cierre / pie"
                      value={draft.footerAlign}
                      onChange={(footerAlign) => patch({ footerAlign })}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: Textos fijos */}
            {activeTab === 'textos' && (
              <div className="space-y-6">
                <div className="space-y-3">
                  <h2 className="text-sm font-bold text-[#1F1A17]">Datos de contacto</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="space-y-1 block">
                      <span className="text-xs font-semibold text-[#49403A]">Ubicación</span>
                      <input
                        type="text"
                        value={draft.locationText}
                        onChange={(e) => patch({ locationText: e.target.value })}
                        className="w-full min-h-[40px] rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs text-[#1F1A17]"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-xs font-semibold text-[#49403A]">Instagram / red</span>
                      <input
                        type="text"
                        value={draft.instagramText}
                        onChange={(e) => patch({ instagramText: e.target.value })}
                        className="w-full min-h-[40px] rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs text-[#1F1A17]"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-xs font-semibold text-[#49403A]">Teléfono / WA</span>
                      <input
                        type="text"
                        value={draft.phoneText}
                        onChange={(e) => patch({ phoneText: e.target.value })}
                        className="w-full min-h-[40px] rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs text-[#1F1A17]"
                      />
                    </label>
                  </div>
                </div>

                <div className="border-t border-[#EFECE6] pt-5 space-y-1.5">
                  <label className="block space-y-1.5">
                    <span className="block text-sm font-bold text-[#1F1A17]">
                      Aviso o nota fija (opcional)
                    </span>
                    <textarea
                      rows={2}
                      value={draft.customHeaderNote}
                      onChange={(e) => patch({ customHeaderNote: e.target.value })}
                      placeholder="Ej. Pedidos con 24h de anticipación · No hay cambios sin nota"
                      className="w-full rounded-xl border border-[#D8D1C7] bg-white px-3.5 py-2.5 text-xs text-[#1F1A17]"
                    />
                  </label>
                </div>

                <div className="border-t border-[#EFECE6] pt-5 space-y-3">
                  <h2 className="text-sm font-bold text-[#1F1A17]">
                    Etiquetas y campos visibles
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <label className="space-y-1 block">
                      <span className="text-xs font-semibold text-[#49403A]">Etiqueta folio</span>
                      <input
                        type="text"
                        value={draft.labelFolio}
                        onChange={(e) => patch({ labelFolio: e.target.value })}
                        className="w-full min-h-[38px] rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs text-[#1F1A17]"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-xs font-semibold text-[#49403A]">Etiqueta fecha</span>
                      <input
                        type="text"
                        value={draft.labelFecha}
                        onChange={(e) => patch({ labelFecha: e.target.value })}
                        className="w-full min-h-[38px] rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs text-[#1F1A17]"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-xs font-semibold text-[#49403A]">Etiqueta cliente</span>
                      <input
                        type="text"
                        value={draft.labelCliente}
                        onChange={(e) => patch({ labelCliente: e.target.value })}
                        className="w-full min-h-[38px] rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs text-[#1F1A17]"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-xs font-semibold text-[#49403A]">Etiqueta ruta</span>
                      <input
                        type="text"
                        value={draft.labelRuta}
                        onChange={(e) => patch({ labelRuta: e.target.value })}
                        className="w-full min-h-[38px] rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs text-[#1F1A17]"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-xs font-semibold text-[#49403A]">Etiqueta piezas</span>
                      <input
                        type="text"
                        value={draft.labelPiezas}
                        onChange={(e) => patch({ labelPiezas: e.target.value })}
                        className="w-full min-h-[38px] rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs text-[#1F1A17]"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-xs font-semibold text-[#49403A]">Etiqueta total</span>
                      <input
                        type="text"
                        value={draft.labelTotal}
                        onChange={(e) => patch({ labelTotal: e.target.value })}
                        className="w-full min-h-[38px] rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs text-[#1F1A17]"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-x-5 gap-y-2 pt-2">
                    {(
                      [
                        { key: 'showFolio', label: 'Mostrar folio' },
                        { key: 'showFecha', label: 'Mostrar fecha' },
                        { key: 'showCliente', label: 'Mostrar cliente (por defecto)' },
                        { key: 'showRuta', label: 'Mostrar ruta' },
                        { key: 'showPaymentDetails', label: 'Mostrar forma de pago y saldo' },
                      ] as const
                    ).map((item) => (
                      <label
                        key={item.key}
                        className="inline-flex items-center gap-2 text-xs font-medium text-[#1F1A17] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={draft[item.key]}
                          onChange={(e) => patch({ [item.key]: e.target.checked })}
                          className="w-4 h-4 accent-[var(--theme-primary)]"
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="border-t border-[#EFECE6] pt-5 space-y-3">
                  <h2 className="text-sm font-bold text-[#1F1A17]">Mensaje de cierre</h2>
                  <label className="space-y-1 block">
                    <span className="text-xs font-semibold text-[#49403A]">Línea principal</span>
                    <input
                      type="text"
                      value={draft.footerText}
                      onChange={(e) => patch({ footerText: e.target.value })}
                      placeholder="¡Gracias por su preferencia!"
                      className="w-full min-h-[40px] rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs text-[#1F1A17]"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-xs font-semibold text-[#49403A]">
                      Texto adicional (opcional)
                    </span>
                    <textarea
                      rows={2}
                      value={draft.footerSubtext}
                      onChange={(e) => patch({ footerSubtext: e.target.value })}
                      placeholder="Ej. Conserve este comprobante para aclaraciones"
                      className="w-full rounded-xl border border-[#D8D1C7] bg-white px-3.5 py-2 text-xs text-[#1F1A17]"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Freeform 58mm Pixel Canvas Column */}
        <aside className="lg:col-span-5 xl:col-span-5 lg:sticky lg:top-20 space-y-3 order-1 lg:order-2">
          <div className="rounded-2xl border border-[#E7E3DC] bg-[#FAF8F5] p-4 flex flex-col items-center space-y-3">
            {/* Toolbar: Add text, Add line, Snap toggle */}
            <div className="w-full space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={addFreeText}
                    className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg bg-[var(--theme-primary)] px-2.5 text-xs font-semibold text-white hover:bg-[var(--theme-primary-hover)] whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Texto</span>
                  </button>
                  <button
                    type="button"
                    onClick={addFreeLine}
                    className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs font-semibold text-[#1F1A17] hover:bg-[#EFECE6] whitespace-nowrap"
                  >
                    <Minus className="w-3.5 h-3.5" />
                    <span>Línea</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => patch({ snapToGuides: !draft.snapToGuides })}
                  title="Activa o desactiva guías magnéticas al mover elementos"
                  className={`min-h-[34px] inline-flex items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    draft.snapToGuides
                      ? 'border-[var(--theme-primary)] bg-[var(--theme-tint)] text-[var(--theme-primary)]'
                      : 'border-[#D8D1C7] bg-white text-[#6E6259]'
                  }`}
                >
                  <Magnet className="w-3.5 h-3.5" />
                  <span>{draft.snapToGuides ? 'Imán: Sí' : 'Libre 1px'}</span>
                </button>
              </div>

              {/* Tool mode: move elements vs move/scale whole note */}
              <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#EFECE6]">
                <button
                  type="button"
                  onClick={() => setCanvasTool('elements')}
                  className={`min-h-[30px] inline-flex items-center justify-center gap-1 rounded-md text-[11px] font-semibold transition-colors ${
                    canvasTool === 'elements'
                      ? 'bg-white text-[#1F1A17] shadow-xs'
                      : 'text-[#6E6259] hover:text-[#1F1A17]'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  <span>Mover elementos</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(null);
                    setCanvasTool('note');
                  }}
                  className={`min-h-[30px] inline-flex items-center justify-center gap-1 rounded-md text-[11px] font-semibold transition-colors ${
                    canvasTool === 'note'
                      ? 'bg-white text-[#1F1A17] shadow-xs'
                      : 'text-[#6E6259] hover:text-[#1F1A17]'
                  }`}
                >
                  <Move className="w-3 h-3" />
                  <span>Mover / escalar nota</span>
                </button>
              </div>

              {/* Compact whole-note size, auto gap-fill & selectable length (min 8 cm) */}
              <div className="rounded-xl border border-[#E7E3DC] bg-white px-3 py-2.5 space-y-2.5">
                {/* Auto fill vertical white gaps */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#1F1A17] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.autoFillGaps}
                        onChange={(e) => patch({ autoFillGaps: e.target.checked })}
                        className="w-3.5 h-3.5 accent-[var(--theme-primary)]"
                      />
                      <span>Rellenar huecos en automático</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleCompactGapsNow}
                      title="Recorre todos los elementos hacia arriba para cerrar espacios vacíos"
                      className="inline-flex items-center gap-1 rounded-md border border-[#D8D1C7] bg-[#FAF8F5] px-2 py-0.5 text-[10.5px] font-semibold text-[#1F1A17] hover:bg-[#EFECE6] whitespace-nowrap"
                    >
                      <ArrowDownToLine className="w-3 h-3 rotate-180" />
                      <span>Cerrar huecos</span>
                    </button>
                  </div>
                  {(draft.autoFillGaps || draft.autoFitToLength) && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-medium text-[#6E6259]">
                        Separación
                      </span>
                      <div className="flex items-center gap-1">
                        {[0, 6, 10, 18, 28].map((px) => {
                          const active = (draft.sectionGapPx ?? 10) === px;
                          return (
                            <button
                              key={px}
                              type="button"
                              onClick={() => patch({ sectionGapPx: px })}
                              className={`min-h-[22px] rounded border px-1.5 font-mono text-[10px] font-semibold transition-colors ${
                                active
                                  ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                                  : 'border-[#D8D1C7] bg-white text-[#49403A] hover:bg-[#FAF8F5]'
                              }`}
                            >
                              {px}
                            </button>
                          );
                        })}
                        <span className="text-[9.5px] text-[#8C7E73] ml-0.5">px</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Selectable ticket length (minimum 8 cm) */}
                <div className="border-t border-[#EFECE6] pt-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#1F1A17]">
                      Largo del ticket (mín. {THERMAL_MIN_LENGTH_CM} cm)
                    </span>
                    <span className="font-mono text-[10.5px] font-bold text-[var(--theme-primary)] tabular-nums">
                      {liveLayoutInfo.finalLengthCm.toFixed(1)} cm · {liveLayoutInfo.finalHeightPx} px
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => patch({ autoFitToLength: false, autoTrimBottom: true })}
                      className={`min-h-[26px] rounded-md border px-2 text-[10.5px] font-semibold transition-colors ${
                        !draft.autoFitToLength
                          ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                          : 'border-[#D8D1C7] bg-white text-[#49403A] hover:bg-[#FAF8F5]'
                      }`}
                    >
                      Auto
                    </button>
                    {[8, 9, 10, 12, 15, 18].map((cm) => {
                      const active =
                        draft.autoFitToLength && Math.abs((draft.targetLengthCm || 8) - cm) < 0.05;
                      return (
                        <button
                          key={cm}
                          type="button"
                          onClick={() =>
                            patch({
                              autoFitToLength: true,
                              targetLengthCm: cm,
                              autoTrimBottom: false,
                            })
                          }
                          className={`min-h-[26px] rounded-md border px-2 font-mono text-[10.5px] font-semibold transition-colors ${
                            active
                              ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                              : 'border-[#D8D1C7] bg-white text-[#49403A] hover:bg-[#FAF8F5]'
                          }`}
                        >
                          {cm} cm
                        </button>
                      );
                    })}
                  </div>
                  {draft.autoFitToLength ? (
                    <div className="space-y-1 pt-0.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min={THERMAL_MIN_LENGTH_CM}
                          max={THERMAL_MAX_LENGTH_CM}
                          step={0.5}
                          value={draft.targetLengthCm || THERMAL_MIN_LENGTH_CM}
                          onChange={(e) =>
                            patch({
                              autoFitToLength: true,
                              targetLengthCm: Number(e.target.value),
                              autoTrimBottom: false,
                            })
                          }
                          className="flex-1 accent-[var(--theme-primary)]"
                        />
                        <label className="inline-flex items-center gap-1 shrink-0">
                          <input
                            type="number"
                            min={THERMAL_MIN_LENGTH_CM}
                            max={THERMAL_MAX_LENGTH_CM}
                            step={0.5}
                            value={draft.targetLengthCm || THERMAL_MIN_LENGTH_CM}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              if (!Number.isFinite(raw)) return;
                              const clamped = Math.max(
                                THERMAL_MIN_LENGTH_CM,
                                Math.min(THERMAL_MAX_LENGTH_CM, raw)
                              );
                              patch({
                                autoFitToLength: true,
                                targetLengthCm: clamped,
                                autoTrimBottom: false,
                              });
                            }}
                            className="w-14 min-h-[26px] rounded border border-[#D8D1C7] px-1.5 font-mono text-[10.5px] text-center text-[#1F1A17]"
                          />
                          <span className="text-[10px] font-semibold text-[#6E6259]">cm</span>
                        </label>
                      </div>
                      <p className="text-[10px] text-[#6E6259] leading-snug">
                        El contenido se adapta automáticamente a{' '}
                        <span className="font-semibold text-[#1F1A17]">
                          {(draft.targetLengthCm || THERMAL_MIN_LENGTH_CM).toFixed(1)} cm
                        </span>{' '}
                        ({Math.round((draft.targetLengthCm || THERMAL_MIN_LENGTH_CM) * THERMAL_PX_PER_CM)} px
                        {liveLayoutInfo.effectiveScale < 0.99
                          ? ` · escala ${Math.round(liveLayoutInfo.effectiveScale * 100)}%`
                          : ` · espaciado ${Math.round(liveLayoutInfo.effectiveGapPx)} px`}
                        ).
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[10.5px] font-semibold text-[#49403A]">
                          Tamaño de la nota
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10.5px] font-bold text-[#1F1A17] tabular-nums">
                            {Math.round((draft.noteScale || 1) * 100)}%
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              patch({ noteScale: 1, noteOffsetX: 0, noteOffsetY: 0 })
                            }
                            className="rounded border border-[#D8D1C7] px-1.5 py-0.5 text-[10px] font-semibold text-[#49403A] hover:bg-[#FAF8F5]"
                          >
                            100%
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={55}
                        max={125}
                        step={1}
                        value={Math.round((draft.noteScale || 1) * 100)}
                        onChange={(e) =>
                          patch({ noteScale: Number(e.target.value) / 100 })
                        }
                        className="w-full accent-[var(--theme-primary)]"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#1F1A17] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.autoTrimBottom}
                            onChange={(e) => patch({ autoTrimBottom: e.target.checked })}
                            className="w-3.5 h-3.5 accent-[var(--theme-primary)]"
                          />
                          <span>Quitar espacio blanco final</span>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            patch({
                              canvasHeight: Math.max(80, contentBottom + draft.bottomMarginPx),
                              autoTrimBottom: true,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-[#D8D1C7] bg-[#FAF8F5] px-2 py-1 text-[10.5px] font-semibold text-[#1F1A17] hover:bg-[#EFECE6]"
                        >
                          <Scissors className="w-3 h-3" />
                          <span>Ajustar alto</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1.5 border-t border-[#EFECE6] pt-2">
                  <label className="block space-y-0.5">
                    <span className="text-[9.5px] font-semibold text-[#6E6259]">Mover X</span>
                    <input
                      type="number"
                      min={-100}
                      max={100}
                      value={draft.noteOffsetX}
                      onChange={(e) =>
                        patch({ noteOffsetX: Number(e.target.value) || 0 })
                      }
                      className="w-full min-h-[26px] rounded border border-[#D8D1C7] px-1.5 font-mono text-[10.5px] text-[#1F1A17]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <span className="text-[9.5px] font-semibold text-[#6E6259]">Mover Y</span>
                    <input
                      type="number"
                      min={-100}
                      max={100}
                      value={draft.noteOffsetY}
                      onChange={(e) =>
                        patch({ noteOffsetY: Number(e.target.value) || 0 })
                      }
                      className="w-full min-h-[26px] rounded border border-[#D8D1C7] px-1.5 font-mono text-[10.5px] text-[#1F1A17]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <span className="text-[9.5px] font-semibold text-[#6E6259]">Margen fin</span>
                    <input
                      type="number"
                      min={0}
                      max={80}
                      value={draft.bottomMarginPx}
                      onChange={(e) =>
                        patch({ bottomMarginPx: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="w-full min-h-[26px] rounded border border-[#D8D1C7] px-1.5 font-mono text-[10.5px] text-[#1F1A17]"
                    />
                  </label>
                </div>

                {/* Bluetooth print speed & sharpness selector */}
                <div className="border-t border-[#EFECE6] pt-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-bold text-[#1F1A17]">
                      Impresión Bluetooth
                    </span>
                    <span className="text-[9.5px] font-semibold text-[#6E6259]">
                      {(draft.bluetoothPrintMode || 'fast') === 'fast'
                        ? 'Texto nativo nítido'
                        : 'Imagen completa'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => patch({ bluetoothPrintMode: 'fast' })}
                      className={`min-h-[28px] rounded-md border px-2 text-[10.5px] font-semibold transition-colors ${
                        (draft.bluetoothPrintMode || 'fast') === 'fast'
                          ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                          : 'border-[#D8D1C7] bg-white text-[#49403A] hover:bg-[#FAF8F5]'
                      }`}
                    >
                      Rápida y nítida
                    </button>
                    <button
                      type="button"
                      onClick={() => patch({ bluetoothPrintMode: 'design' })}
                      className={`min-h-[28px] rounded-md border px-2 text-[10.5px] font-semibold transition-colors ${
                        draft.bluetoothPrintMode === 'design'
                          ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                          : 'border-[#D8D1C7] bg-white text-[#49403A] hover:bg-[#FAF8F5]'
                      }`}
                    >
                      Gráfica exacta
                    </button>
                  </div>
                </div>
              </div>

              {/* Quick starting presets */}
              <div className="flex flex-wrap gap-1">
                {THERMAL_LAYOUT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className="min-h-[26px] rounded-md border border-[#D8D1C7] bg-white px-2 text-[10.5px] font-semibold text-[#49403A] hover:border-[var(--theme-primary)] hover:bg-[var(--theme-tint)] whitespace-nowrap"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive 384px-canonical canvas scaled cleanly to 300px */}
            <div className="pt-4 pb-6 flex justify-center w-full overflow-x-auto">
              <div
                className="rounded-sm border border-[#D8D1C7] bg-white shadow-sm shrink-0"
                style={{ width: 300 }}
              >
                <ThermalReceiptPaper
                  config={draft}
                  logoSrc={resolvedLogoSrc}
                  mode="structure"
                  displayWidth={300}
                  canvasTool={canvasTool}
                  selectedElementId={selectedId}
                  onSelectElement={setSelectedId}
                  onUpdateElement={updateElement}
                  onChangeCanvasHeight={(canvasHeight) =>
                    patch({ canvasHeight, autoTrimBottom: false })
                  }
                  onChangeNoteTransform={(next) => patch(next)}
                  onChangeBrandFontSize={(brandFontSize) => patch({ brandFontSize })}
                  onMeasuredHeights={handleMeasuredHeights}
                  onMeasuredContentBottom={setContentBottom}
                />
              </div>
            </div>

            {/* Selected Element Inspector */}
            {selectedElement ? (
              <div className="w-full rounded-xl border border-[#E7E3DC] bg-white p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#1F1A17] truncate">
                    {getThermalElementFullLabel(selectedElement)}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => bringForward(selectedElement.id)}
                      title="Traer al frente"
                      className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[#E7E3DC] text-[#49403A] hover:bg-[#FAF8F5]"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => sendBackward(selectedElement.id)}
                      title="Enviar atrás"
                      className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[#E7E3DC] text-[#49403A] hover:bg-[#FAF8F5]"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    {(selectedElement.kind === 'text' || selectedElement.kind === 'line') ? (
                      <>
                        <button
                          type="button"
                          onClick={() => duplicateElement(selectedElement.id)}
                          title="Duplicar"
                          className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[#E7E3DC] text-[#49403A] hover:bg-[#FAF8F5]"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeElement(selectedElement.id)}
                          title="Eliminar"
                          className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[#E7E3DC] text-[#B91C1C] hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setActiveTab(getEditTabForElement(selectedElement))}
                          className="h-7 rounded-md border border-[#D8D1C7] px-2 text-[11px] font-semibold text-[#49403A] hover:bg-[#FAF8F5]"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => removeElement(selectedElement.id)}
                          className="h-7 rounded-md border border-[#D8D1C7] px-2 text-[11px] font-semibold text-[#B91C1C] hover:bg-red-50"
                        >
                          Ocultar
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Exact pixel coordinates */}
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                  <label className="space-y-0.5 block">
                    <span className="text-[10px] font-semibold text-[#6E6259]">X (px)</span>
                    <input
                      type="number"
                      min={0}
                      max={THERMAL_CANVAS_WIDTH - 24}
                      value={selectedElement.x}
                      onChange={(e) =>
                        updateElement(selectedElement.id, {
                          x: Math.max(
                            0,
                            Math.min(THERMAL_CANVAS_WIDTH - 24, Number(e.target.value) || 0)
                          ),
                        })
                      }
                      className="w-full min-h-[30px] rounded-md border border-[#D8D1C7] px-1.5 font-mono text-[11px] text-[#1F1A17]"
                    />
                  </label>
                  <label className="space-y-0.5 block">
                    <span className="text-[10px] font-semibold text-[#6E6259]">Y (px)</span>
                    <input
                      type="number"
                      min={0}
                      max={THERMAL_MAX_CANVAS_HEIGHT - 16}
                      value={selectedElement.y}
                      onChange={(e) =>
                        updateElement(selectedElement.id, {
                          y: Math.max(
                            0,
                            Math.min(THERMAL_MAX_CANVAS_HEIGHT - 16, Number(e.target.value) || 0)
                          ),
                        })
                      }
                      className="w-full min-h-[30px] rounded-md border border-[#D8D1C7] px-1.5 font-mono text-[11px] text-[#1F1A17]"
                    />
                  </label>
                  <label className="space-y-0.5 block">
                    <span className="text-[10px] font-semibold text-[#6E6259]">Ancho</span>
                    <input
                      type="number"
                      min={24}
                      max={THERMAL_CANVAS_WIDTH - selectedElement.x}
                      value={selectedElement.w}
                      onChange={(e) =>
                        updateElement(selectedElement.id, {
                          w: Math.max(
                            24,
                            Math.min(
                              THERMAL_CANVAS_WIDTH - selectedElement.x,
                              Number(e.target.value) || 100
                            )
                          ),
                        })
                      }
                      className="w-full min-h-[30px] rounded-md border border-[#D8D1C7] px-1.5 font-mono text-[11px] text-[#1F1A17]"
                    />
                  </label>
                  {selectedElement.kind === 'logo' && (
                    <label className="space-y-0.5 block">
                      <span className="text-[10px] font-semibold text-[#6E6259]">Alto</span>
                      <input
                        type="number"
                        min={32}
                        max={320}
                        value={selectedElement.h ?? 140}
                        onChange={(e) =>
                          updateElement(selectedElement.id, {
                            h: Math.max(32, Math.min(320, Number(e.target.value) || 140)),
                          })
                        }
                        className="w-full min-h-[30px] rounded-md border border-[#D8D1C7] px-1.5 font-mono text-[11px] text-[#1F1A17]"
                      />
                    </label>
                  )}
                </div>

                {/* Per-element content & full individual typography controls */}
                {isTextThermalElement(selectedElement.kind) && (() => {
                  const typo = resolveElementTypography(selectedElement, draft);
                  const isCustomText = selectedElement.kind === 'text';

                  const resetElementStyle = () => {
                    updateElement(selectedElement.id, {
                      fontFamily: isCustomText ? 'sans' : undefined,
                      fontSize: isCustomText ? 13 : undefined,
                      fontWeight: isCustomText ? 'bold' : undefined,
                      fontStyle: undefined,
                      underline: undefined,
                      uppercase: undefined,
                      letterSpacing: undefined,
                      lineHeightFactor: undefined,
                    });
                  };

                  const setIndividualFontSize = (nextPt: number) => {
                    const clamped =
                      Math.round(Math.max(6.5, Math.min(40, nextPt)) * 2) / 2;
                    updateElement(selectedElement.id, { fontSize: clamped });
                    if (selectedElement.kind === 'brand') {
                      patch({
                        brandFontSize: Math.round(Math.max(9, Math.min(34, clamped))),
                      });
                    }
                  };

                  return (
                    <div className="space-y-2.5 pt-2 border-t border-[#EFECE6]">
                      {/* Quick content editor for whichever text element is selected */}
                      {selectedElement.kind === 'text' && (
                        <textarea
                          rows={2}
                          value={selectedElement.text ?? ''}
                          onChange={(e) =>
                            updateElement(selectedElement.id, { text: e.target.value })
                          }
                          placeholder="Escribe cualquier texto aquí..."
                          className="w-full rounded-lg border border-[#D8D1C7] px-2.5 py-1.5 text-xs text-[#1F1A17] focus:outline-none focus:border-[var(--theme-primary)]"
                        />
                      )}

                      {selectedElement.kind === 'brand' && (
                        <label className="block space-y-0.5">
                          <span className="text-[10px] font-semibold text-[#6E6259]">
                            Texto del nombre
                          </span>
                          <input
                            type="text"
                            value={draft.brandTitle}
                            onChange={(e) => patch({ brandTitle: e.target.value })}
                            placeholder="Productos Astorga"
                            className="w-full min-h-[30px] rounded-md border border-[#D8D1C7] px-2 text-xs text-[#1F1A17]"
                          />
                        </label>
                      )}

                      {selectedElement.kind === 'contact' && (
                        <div className="space-y-1">
                          <span className="block text-[10px] font-semibold text-[#6E6259]">
                            Líneas de contacto
                          </span>
                          <input
                            type="text"
                            value={draft.locationText}
                            onChange={(e) => patch({ locationText: e.target.value })}
                            placeholder="Ciudad / dirección"
                            className="w-full min-h-[28px] rounded-md border border-[#D8D1C7] px-2 text-[11px] text-[#1F1A17]"
                          />
                          <input
                            type="text"
                            value={draft.instagramText}
                            onChange={(e) => patch({ instagramText: e.target.value })}
                            placeholder="Instagram / red social"
                            className="w-full min-h-[28px] rounded-md border border-[#D8D1C7] px-2 text-[11px] text-[#1F1A17]"
                          />
                          <input
                            type="text"
                            value={draft.phoneText}
                            onChange={(e) => patch({ phoneText: e.target.value })}
                            placeholder="Teléfono / WhatsApp"
                            className="w-full min-h-[28px] rounded-md border border-[#D8D1C7] px-2 text-[11px] text-[#1F1A17]"
                          />
                        </div>
                      )}

                      {selectedElement.kind === 'customNote' && (
                        <label className="block space-y-0.5">
                          <span className="text-[10px] font-semibold text-[#6E6259]">
                            Texto del aviso
                          </span>
                          <textarea
                            rows={2}
                            value={draft.customHeaderNote}
                            onChange={(e) => patch({ customHeaderNote: e.target.value })}
                            placeholder="Escribe tu aviso aquí..."
                            className="w-full rounded-md border border-[#D8D1C7] px-2 py-1 text-[11px] text-[#1F1A17]"
                          />
                        </label>
                      )}

                      {selectedElement.kind === 'footer' && (
                        <div className="space-y-1">
                          <span className="block text-[10px] font-semibold text-[#6E6259]">
                            Textos de cierre
                          </span>
                          <input
                            type="text"
                            value={draft.footerText}
                            onChange={(e) => patch({ footerText: e.target.value })}
                            placeholder="¡Gracias por su preferencia!"
                            className="w-full min-h-[28px] rounded-md border border-[#D8D1C7] px-2 text-[11px] text-[#1F1A17]"
                          />
                          <input
                            type="text"
                            value={draft.footerSubtext}
                            onChange={(e) => patch({ footerSubtext: e.target.value })}
                            placeholder="Línea adicional (opcional)"
                            className="w-full min-h-[28px] rounded-md border border-[#D8D1C7] px-2 text-[11px] text-[#1F1A17]"
                          />
                        </div>
                      )}

                      {selectedElement.kind === 'metadata' && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="block space-y-0.5">
                            <span className="text-[9.5px] font-semibold text-[#6E6259]">Folio</span>
                            <input
                              type="text"
                              value={draft.labelFolio}
                              onChange={(e) => patch({ labelFolio: e.target.value })}
                              className="w-full min-h-[26px] rounded border border-[#D8D1C7] px-1.5 text-[10.5px] text-[#1F1A17]"
                            />
                          </label>
                          <label className="block space-y-0.5">
                            <span className="text-[9.5px] font-semibold text-[#6E6259]">Fecha</span>
                            <input
                              type="text"
                              value={draft.labelFecha}
                              onChange={(e) => patch({ labelFecha: e.target.value })}
                              className="w-full min-h-[26px] rounded border border-[#D8D1C7] px-1.5 text-[10.5px] text-[#1F1A17]"
                            />
                          </label>
                          <label className="block space-y-0.5">
                            <span className="text-[9.5px] font-semibold text-[#6E6259]">Cliente</span>
                            <input
                              type="text"
                              value={draft.labelCliente}
                              onChange={(e) => patch({ labelCliente: e.target.value })}
                              className="w-full min-h-[26px] rounded border border-[#D8D1C7] px-1.5 text-[10.5px] text-[#1F1A17]"
                            />
                          </label>
                          <label className="block space-y-0.5">
                            <span className="text-[9.5px] font-semibold text-[#6E6259]">Ruta</span>
                            <input
                              type="text"
                              value={draft.labelRuta}
                              onChange={(e) => patch({ labelRuta: e.target.value })}
                              className="w-full min-h-[26px] rounded border border-[#D8D1C7] px-1.5 text-[10.5px] text-[#1F1A17]"
                            />
                          </label>
                        </div>
                      )}

                      {selectedElement.kind === 'totals' && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="block space-y-0.5">
                            <span className="text-[9.5px] font-semibold text-[#6E6259]">
                              Etiqueta piezas
                            </span>
                            <input
                              type="text"
                              value={draft.labelPiezas}
                              onChange={(e) => patch({ labelPiezas: e.target.value })}
                              className="w-full min-h-[26px] rounded border border-[#D8D1C7] px-1.5 text-[10.5px] text-[#1F1A17]"
                            />
                          </label>
                          <label className="block space-y-0.5">
                            <span className="text-[9.5px] font-semibold text-[#6E6259]">
                              Etiqueta total
                            </span>
                            <input
                              type="text"
                              value={draft.labelTotal}
                              onChange={(e) => patch({ labelTotal: e.target.value })}
                              className="w-full min-h-[26px] rounded border border-[#D8D1C7] px-1.5 text-[10.5px] text-[#1F1A17]"
                            />
                          </label>
                        </div>
                      )}

                      {/* Individual Typography header */}
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[10.5px] font-bold text-[#1F1A17]">
                          Estilo individual de este texto
                        </span>
                        {typo.hasCustomStyle && !isCustomText && (
                          <button
                            type="button"
                            onClick={resetElementStyle}
                            title="Volver al estilo general de la nota"
                            className="inline-flex items-center gap-1 rounded border border-[#D8D1C7] px-1.5 py-0.5 text-[10px] font-semibold text-[#6E6259] hover:bg-[#FAF8F5] hover:text-[#1F1A17]"
                          >
                            <RotateCcw className="w-2.5 h-2.5" />
                            <span>Global</span>
                          </button>
                        )}
                      </div>

                      {/* Font selector + B / I / U / AA buttons */}
                      <div className="flex flex-wrap items-center gap-1">
                        <select
                          value={selectedElement.fontFamily || typo.fontFamily}
                          onChange={(e) =>
                            updateElement(selectedElement.id, {
                              fontFamily: e.target.value as ThermalFontFamily,
                            })
                          }
                          aria-label="Tipo de letra"
                          className="flex-1 min-w-[110px] min-h-[30px] rounded-md border border-[#D8D1C7] bg-white px-2 text-[11px] text-[#1F1A17]"
                        >
                          {THERMAL_FONT_OPTIONS.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            updateElement(selectedElement.id, {
                              fontWeight: typo.isBold ? 'normal' : 'bold',
                            })
                          }
                          title="Negrita"
                          className={`h-[30px] w-7 inline-flex items-center justify-center rounded-md border transition-colors ${
                            typo.isBold
                              ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                              : 'border-[#D8D1C7] bg-white text-[#49403A] hover:bg-[#FAF8F5]'
                          }`}
                        >
                          <Bold className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateElement(selectedElement.id, {
                              fontStyle: typo.isItalic ? 'normal' : 'italic',
                            })
                          }
                          title="Cursiva"
                          className={`h-[30px] w-7 inline-flex items-center justify-center rounded-md border transition-colors ${
                            typo.isItalic
                              ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                              : 'border-[#D8D1C7] bg-white text-[#49403A] hover:bg-[#FAF8F5]'
                          }`}
                        >
                          <Italic className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateElement(selectedElement.id, {
                              underline: !typo.underline,
                            })
                          }
                          title="Subrayado"
                          className={`h-[30px] w-7 inline-flex items-center justify-center rounded-md border transition-colors ${
                            typo.underline
                              ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                              : 'border-[#D8D1C7] bg-white text-[#49403A] hover:bg-[#FAF8F5]'
                          }`}
                        >
                          <Underline className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateElement(selectedElement.id, {
                              uppercase: !typo.uppercase,
                            })
                          }
                          title="MAYÚSCULAS"
                          className={`h-[30px] px-1.5 inline-flex items-center justify-center rounded-md border text-[10px] font-bold transition-colors ${
                            typo.uppercase
                              ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                              : 'border-[#D8D1C7] bg-white text-[#49403A] hover:bg-[#FAF8F5]'
                          }`}
                        >
                          AA
                        </button>
                      </div>

                      {/* Size slider + fine -/+ buttons + numeric pt input */}
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10.5px] font-semibold text-[#49403A] shrink-0">
                          Tamaño
                        </span>
                        <button
                          type="button"
                          onClick={() => setIndividualFontSize(typo.fontSizePt - 0.5)}
                          className="h-6 w-6 shrink-0 inline-flex items-center justify-center rounded border border-[#D8D1C7] bg-white text-xs font-bold text-[#49403A] hover:bg-[#FAF8F5]"
                          aria-label="Reducir tamaño"
                        >
                          −
                        </button>
                        <input
                          type="range"
                          min={6.5}
                          max={36}
                          step={0.5}
                          value={typo.fontSizePt}
                          onChange={(e) => setIndividualFontSize(Number(e.target.value))}
                          className="flex-1 min-w-0 accent-[var(--theme-primary)]"
                        />
                        <button
                          type="button"
                          onClick={() => setIndividualFontSize(typo.fontSizePt + 0.5)}
                          className="h-6 w-6 shrink-0 inline-flex items-center justify-center rounded border border-[#D8D1C7] bg-white text-xs font-bold text-[#49403A] hover:bg-[#FAF8F5]"
                          aria-label="Aumentar tamaño"
                        >
                          +
                        </button>
                        <input
                          type="number"
                          min={6.5}
                          max={40}
                          step={0.5}
                          value={typo.fontSizePt}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val)) setIndividualFontSize(val);
                          }}
                          className="w-12 min-h-[26px] rounded border border-[#D8D1C7] px-1 font-mono text-[10.5px] text-center text-[#1F1A17]"
                        />
                      </div>

                      {/* Line height & letter spacing */}
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block space-y-0.5">
                          <div className="flex justify-between text-[9.5px] font-semibold text-[#6E6259]">
                            <span>Interlineado</span>
                            <span className="font-mono text-[#1F1A17]">
                              {typo.lineHeight.toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.9}
                            max={2.1}
                            step={0.05}
                            value={typo.lineHeight}
                            onChange={(e) =>
                              updateElement(selectedElement.id, {
                                lineHeightFactor: Number(e.target.value),
                              })
                            }
                            className="w-full accent-[var(--theme-primary)]"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <div className="flex justify-between text-[9.5px] font-semibold text-[#6E6259]">
                            <span>Esp. letras</span>
                            <span className="font-mono text-[#1F1A17]">
                              {typo.letterSpacingPx.toFixed(1)} px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-1}
                            max={5}
                            step={0.2}
                            value={typo.letterSpacingPx}
                            onChange={(e) =>
                              updateElement(selectedElement.id, {
                                letterSpacing: Number(e.target.value),
                              })
                            }
                            className="w-full accent-[var(--theme-primary)]"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })()}

                {/* Line style picker */}
                {selectedElement.kind === 'line' && (
                  <div className="grid grid-cols-3 gap-1 pt-1 border-t border-[#EFECE6]">
                    {(
                      [
                        { id: 'dashed', label: 'Punteada' },
                        { id: 'solid', label: 'Sólida' },
                        { id: 'double', label: 'Doble' },
                      ] as Array<{ id: ThermalLineStyle; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateElement(selectedElement.id, { lineStyle: opt.id })
                        }
                        className={`min-h-[30px] rounded-md border text-[11px] font-semibold ${
                          (selectedElement.lineStyle || 'dashed') === opt.id
                            ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                            : 'border-[#E7E3DC] bg-white text-[#49403A]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Alignment buttons */}
                {getElementAlign(selectedElement) !== null && (
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'left', icon: AlignLeft, label: 'Izq.' },
                        { id: 'center', icon: AlignCenter, label: 'Centro' },
                        { id: 'right', icon: AlignRight, label: 'Der.' },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = getElementAlign(selectedElement) === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setElementAlign(selectedElement, opt.id)}
                          className={`min-h-[30px] inline-flex items-center justify-center gap-1 rounded-md border text-[11px] font-semibold ${
                            active
                              ? 'border-[var(--theme-primary)] bg-[var(--theme-primary)] text-white'
                              : 'border-[#E7E3DC] bg-white text-[#49403A]'
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-center text-[11px] leading-relaxed text-[#6E6259] max-w-[300px]">
                Toca o arrastra cualquier elemento a cualquier píxel. Usa las flechas del teclado para moverlo de 1 en 1 px (con Shift de 10 en 10). Doble clic en un texto libre para editarlo.
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
