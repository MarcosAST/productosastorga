import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Plus,
  Trash2,
  Flame,
  Users,
  Clock,
  Package,
  Edit2,
  Copy,
  Save,
  RotateCcw,
  Search,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
} from 'lucide-react';
import {
  BusinessDataset,
  CostoGasConfig,
  CostoManoObraConfig,
  CostoMaterialItem,
  CostoProducto,
  Producto,
} from '../types/business';
import {
  formatCurrency,
  formatDateShort,
  formatNumber,
  getTodayISO,
  normalizeText,
} from '../utils/formatters';
import { roundMoney } from '../utils/paymentHelpers';
import { PendingMutation } from '../components/ConfirmMutationModal';

interface CostosViewProps {
  dataset: BusinessDataset;
  costosTabName: string;
  productosTabName?: string;
  onRequestMutation: (mutation: PendingMutation) => void;
  onSaveCostoProducto: (draft: Omit<CostoProducto, 'id'>) => Promise<void>;
  onUpdateCostoProducto: (costo: CostoProducto) => Promise<void>;
  onDeleteCostoProducto: (costo: CostoProducto) => Promise<void>;
  onUpdateProducto?: (prod: Producto) => Promise<void>;
}

function formatDurationLabel(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) return `${mins} min`;
  if (mins === 0) return `${hrs} h`;
  return `${hrs} h ${mins} min`;
}

export const CostosView: React.FC<CostosViewProps> = ({
  dataset,
  costosTabName,
  productosTabName = 'Productos',
  onRequestMutation,
  onSaveCostoProducto,
  onUpdateCostoProducto,
  onDeleteCostoProducto,
  onUpdateProducto,
}) => {
  const [editingCosto, setEditingCosto] = useState<CostoProducto | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  // 1. Product & Batch Yield
  const [selectedProductoId, setSelectedProductoId] = useState<string>('');
  const [customProductoNombre, setCustomProductoNombre] = useState<string>('');
  const [piezasPorLote, setPiezasPorLote] = useState<string>('1');
  const [elabHoras, setElabHoras] = useState<string>('1');
  const [elabMinutos, setElabMinutos] = useState<string>('0');

  // 2. Materials list
  const [materiales, setMateriales] = useState<CostoMaterialItem[]>([]);
  const [matNombre, setMatNombre] = useState('');
  const [matCantidad, setMatCantidad] = useState('');
  const [matCosto, setMatCosto] = useState('');

  // 3. Gas calculation
  const [gasModo, setGasModo] = useState<'tanque' | 'tarifa_hora'>('tanque');
  const [precioTanque, setPrecioTanque] = useState<string>('600');
  const [capacidadTanque, setCapacidadTanque] = useState<string>('20');
  const [unidadTanque, setUnidadTanque] = useState<'kg' | 'L'>('kg');
  const [rendimientoHorasTanque, setRendimientoHorasTanque] = useState<string>('25');
  const [tiempoGasMinutos, setTiempoGasMinutos] = useState<string>('60');
  const [tarifaHoraGas, setTarifaHoraGas] = useState<string>('24');

  // 4. Labor calculation
  const [trabajadores, setTrabajadores] = useState<string>('1');
  const [moModo, setMoModo] = useState<'hora' | 'dia' | 'fijo'>('hora');
  const [moTarifaValor, setMoTarifaValor] = useState<string>('50');
  const [moHorasPorDia, setMoHorasPorDia] = useState<string>('8');
  const [moTiempoMinutos, setMoTiempoMinutos] = useState<string>('60');

  // 5. Other indirect costs & notes
  const [otrosCostos, setOtrosCostos] = useState<string>('0');
  const [notas, setNotas] = useState<string>('');
  const [margenDeseadoPct, setMargenDeseadoPct] = useState<string>('35');

  const sortedCatalogProducts = useMemo(() => {
    return [...dataset.productos].sort((a, b) => {
      if (a.activo !== b.activo) return a.activo ? -1 : 1;
      return a.nombre.localeCompare(b.nombre);
    });
  }, [dataset.productos]);

  const selectedProducto = useMemo(
    () =>
      selectedProductoId && selectedProductoId !== '__custom__'
        ? dataset.productos.find((p) => p.id === selectedProductoId) || null
        : null,
    [dataset.productos, selectedProductoId]
  );

  const effectiveProductoNombre = useMemo(() => {
    if (selectedProducto) return selectedProducto.nombre;
    return customProductoNombre.trim();
  }, [selectedProducto, customProductoNombre]);

  const suggestedMaterials = useMemo(() => {
    const map = new Map<string, { nombre: string; cantidad?: string; costo: number }>();
    for (const c of dataset.costosProductos || []) {
      for (const m of c.materiales || []) {
        const key = normalizeText(m.nombre);
        if (key && !map.has(key)) {
          map.set(key, { nombre: m.nombre, cantidad: m.cantidad, costo: m.costo });
        }
      }
    }
    for (const cg of dataset.conceptosGasto || []) {
      const catNorm = normalizeText(cg.categoria);
      if (catNorm.includes('materia') || catNorm.includes('empaque') || catNorm.includes('insumo')) {
        const key = normalizeText(cg.concepto);
        if (key && !map.has(key)) {
          map.set(key, { nombre: cg.concepto, costo: cg.montoSugerido || 0 });
        }
      }
    }
    return Array.from(map.values()).slice(0, 12);
  }, [dataset.costosProductos, dataset.conceptosGasto]);

  // Real-time math
  const parsedPiezas = Math.max(1, parseFloat(piezasPorLote) || 1);
  const totalElabMin = Math.max(
    0,
    Math.round((parseFloat(elabHoras) || 0) * 60 + (parseFloat(elabMinutos) || 0))
  );

  const costoMateriales = useMemo(
    () => roundMoney(materiales.reduce((sum, m) => sum + Math.max(0, m.costo || 0), 0)),
    [materiales]
  );

  const gasRatePerHour = useMemo(() => {
    if (gasModo === 'tarifa_hora') {
      return Math.max(0, parseFloat(tarifaHoraGas) || 0);
    }
    const precio = Math.max(0, parseFloat(precioTanque) || 0);
    const rend = Math.max(0.1, parseFloat(rendimientoHorasTanque) || 1);
    return precio / rend;
  }, [gasModo, tarifaHoraGas, precioTanque, rendimientoHorasTanque]);

  const parsedGasMin = Math.max(0, parseFloat(tiempoGasMinutos) || 0);
  const costoGas = useMemo(
    () => roundMoney(gasRatePerHour * (parsedGasMin / 60)),
    [gasRatePerHour, parsedGasMin]
  );

  const parsedTrabajadores = Math.max(1, parseFloat(trabajadores) || 1);
  const parsedMoTarifa = Math.max(0, parseFloat(moTarifaValor) || 0);
  const parsedMoHorasDia = Math.max(1, parseFloat(moHorasPorDia) || 8);
  const parsedMoMin = Math.max(0, parseFloat(moTiempoMinutos) || 0);

  const costoManoObra = useMemo(() => {
    if (moModo === 'fijo') {
      return roundMoney(parsedTrabajadores * parsedMoTarifa);
    }
    const hourlyRate =
      moModo === 'dia' ? parsedMoTarifa / parsedMoHorasDia : parsedMoTarifa;
    return roundMoney(parsedTrabajadores * hourlyRate * (parsedMoMin / 60));
  }, [moModo, parsedTrabajadores, parsedMoTarifa, parsedMoHorasDia, parsedMoMin]);

  const parsedOtrosCostos = Math.max(0, roundMoney(parseFloat(otrosCostos) || 0));

  const costoTotalLote = useMemo(
    () => roundMoney(costoMateriales + costoGas + costoManoObra + parsedOtrosCostos),
    [costoMateriales, costoGas, costoManoObra, parsedOtrosCostos]
  );

  const costoUnitario = useMemo(
    () => roundMoney(costoTotalLote / parsedPiezas),
    [costoTotalLote, parsedPiezas]
  );

  const mayoreoAnalysis = useMemo(() => {
    if (!selectedProducto) return null;
    const precio = selectedProducto.precioMayoreo || 0;
    const gananciaUnit = roundMoney(precio - costoUnitario);
    const margenVentaPct = precio > 0 ? (gananciaUnit / precio) * 100 : 0;
    const gananciaLote = roundMoney(gananciaUnit * parsedPiezas);
    return { precio, gananciaUnit, margenVentaPct, gananciaLote };
  }, [selectedProducto, costoUnitario, parsedPiezas]);

  const menudeoAnalysis = useMemo(() => {
    if (!selectedProducto) return null;
    const precio = selectedProducto.precioMenudeo || 0;
    const gananciaUnit = roundMoney(precio - costoUnitario);
    const margenVentaPct = precio > 0 ? (gananciaUnit / precio) * 100 : 0;
    const gananciaLote = roundMoney(gananciaUnit * parsedPiezas);
    return { precio, gananciaUnit, margenVentaPct, gananciaLote };
  }, [selectedProducto, costoUnitario, parsedPiezas]);

  const precioSugerido = useMemo(() => {
    const pct = Math.max(0, parseFloat(margenDeseadoPct) || 0);
    return roundMoney(costoUnitario * (1 + pct / 100));
  }, [costoUnitario, margenDeseadoPct]);

  const resetCalculator = () => {
    setEditingCosto(null);
    setSelectedProductoId('');
    setCustomProductoNombre('');
    setPiezasPorLote('1');
    setElabHoras('1');
    setElabMinutos('0');
    setMateriales([]);
    setMatNombre('');
    setMatCantidad('');
    setMatCosto('');
    setGasModo('tanque');
    setPrecioTanque('600');
    setCapacidadTanque('20');
    setUnidadTanque('kg');
    setRendimientoHorasTanque('25');
    setTiempoGasMinutos('60');
    setTarifaHoraGas('24');
    setTrabajadores('1');
    setMoModo('hora');
    setMoTarifaValor('50');
    setMoHorasPorDia('8');
    setMoTiempoMinutos('60');
    setOtrosCostos('0');
    setNotas('');
  };

  const loadCostoIntoEditor = (costo: CostoProducto, asDuplicate = false) => {
    setEditingCosto(asDuplicate ? null : costo);
    const matchedProd = dataset.productos.find(
      (p) =>
        (costo.productoId && p.id === costo.productoId) ||
        normalizeText(p.nombre) === normalizeText(costo.productoNombre)
    );
    if (matchedProd) {
      setSelectedProductoId(matchedProd.id);
      setCustomProductoNombre('');
    } else {
      setSelectedProductoId('__custom__');
      setCustomProductoNombre(costo.productoNombre);
    }
    setPiezasPorLote(String(Math.max(1, costo.piezasPorLote || 1)));
    const totalMin = Math.max(0, Math.round(costo.tiempoElaboracionMin || 0));
    setElabHoras(String(Math.floor(totalMin / 60)));
    setElabMinutos(String(totalMin % 60));
    setMateriales(
      (costo.materiales || []).map((m, idx) => ({
        id: m.id || `mat-${Date.now()}-${idx}`,
        nombre: m.nombre,
        ...(m.cantidad ? { cantidad: m.cantidad } : {}),
        costo: m.costo,
      }))
    );

    const g = costo.gasConfig;
    setGasModo(g?.modo === 'tarifa_hora' ? 'tarifa_hora' : 'tanque');
    setPrecioTanque(String(g?.precioTanque ?? 600));
    setCapacidadTanque(String(g?.capacidadTanque ?? 20));
    setUnidadTanque(g?.unidadTanque === 'L' ? 'L' : 'kg');
    setRendimientoHorasTanque(String(g?.rendimientoHorasTanque ?? 25));
    setTiempoGasMinutos(String(g?.tiempoGasMinutos ?? totalMin));
    setTarifaHoraGas(String(g?.tarifaHoraGas ?? 24));

    const mo = costo.manoObraConfig;
    setTrabajadores(String(mo?.trabajadores ?? 1));
    setMoModo(mo?.modoTarifa || 'hora');
    setMoTarifaValor(String(mo?.tarifaValor ?? 50));
    setMoHorasPorDia(String(mo?.horasPorDia ?? 8));
    setMoTiempoMinutos(String(mo?.tiempoMinutos ?? totalMin));

    setOtrosCostos(String(costo.otrosCostos || 0));
    setNotas(asDuplicate ? `${costo.notas ? costo.notas + ' ' : ''}(Copia)`.trim() : costo.notas || '');
  };

  const handleAddMaterial = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const nombre = matNombre.trim();
    const costoVal = roundMoney(Math.max(0, parseFloat(matCosto) || 0));
    if (!nombre) return;
    setMateriales((prev) => [
      ...prev,
      {
        id: `mat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        nombre,
        ...(matCantidad.trim() ? { cantidad: matCantidad.trim() } : {}),
        costo: costoVal,
      },
    ]);
    setMatNombre('');
    setMatCantidad('');
    setMatCosto('');
  };

  const handleUpdateMaterial = (
    id: string,
    patch: Partial<Pick<CostoMaterialItem, 'nombre' | 'cantidad' | 'costo'>>
  ) => {
    setMateriales((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const handleRemoveMaterial = (id: string) => {
    setMateriales((prev) => prev.filter((m) => m.id !== id));
  };

  const syncGasTimeWithElab = () => {
    setTiempoGasMinutos(String(totalElabMin));
  };

  const syncLaborTimeWithElab = () => {
    setMoTiempoMinutos(String(totalElabMin));
  };

  const handleSubmitCosto = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveProductoNombre) return;

    const gasConfig: CostoGasConfig = {
      modo: gasModo,
      precioTanque: Math.max(0, parseFloat(precioTanque) || 0),
      capacidadTanque: Math.max(0, parseFloat(capacidadTanque) || 0),
      unidadTanque,
      rendimientoHorasTanque: Math.max(0.1, parseFloat(rendimientoHorasTanque) || 1),
      tiempoGasMinutos: parsedGasMin,
      tarifaHoraGas: Math.max(0, parseFloat(tarifaHoraGas) || 0),
      costoGasCalculado: costoGas,
    };

    const manoObraConfig: CostoManoObraConfig = {
      trabajadores: parsedTrabajadores,
      modoTarifa: moModo,
      tarifaValor: parsedMoTarifa,
      horasPorDia: parsedMoHorasDia,
      tiempoMinutos: parsedMoMin,
      costoManoObraCalculado: costoManoObra,
    };

    const draft: Omit<CostoProducto, 'id'> = {
      fechaActualizacion: getTodayISO(),
      productoId: selectedProducto?.id || '',
      productoNombre: effectiveProductoNombre,
      piezasPorLote: parsedPiezas,
      tiempoElaboracionMin: totalElabMin,
      materiales: materiales.map((m) => ({
        ...m,
        costo: roundMoney(Math.max(0, m.costo || 0)),
      })),
      costoMateriales,
      gasConfig,
      costoGas,
      manoObraConfig,
      costoManoObra,
      otrosCostos: parsedOtrosCostos,
      costoTotalLote,
      costoUnitario,
      notas: notas.trim(),
    };

    if (editingCosto) {
      const updated: CostoProducto = {
        ...editingCosto,
        ...draft,
      };
      onRequestMutation({
        title: `Actualizar costeo de ${effectiveProductoNombre}`,
        description:
          'Se actualizará el cálculo de costo por producto en Google Sheets.',
        sheetTab: costosTabName,
        details: [
          { label: 'Producto', value: effectiveProductoNombre },
          { label: 'Lote / Tanda', value: `${formatNumber(parsedPiezas)} pzas` },
          { label: 'Costo total lote', value: formatCurrency(costoTotalLote) },
          { label: 'Costo por producto', value: formatCurrency(costoUnitario) },
        ],
        confirmLabel: 'Actualizar costeo',
        onConfirm: async () => {
          await onUpdateCostoProducto(updated);
          resetCalculator();
        },
      });
    } else {
      onRequestMutation({
        title: `Guardar costeo de ${effectiveProductoNombre}`,
        description:
          'Se registrará el desglose de materiales, gas, mano de obra y costo unitario en Google Sheets.',
        sheetTab: costosTabName,
        details: [
          { label: 'Producto', value: effectiveProductoNombre },
          { label: 'Lote / Tanda', value: `${formatNumber(parsedPiezas)} pzas` },
          { label: 'Tiempo elaboración', value: formatDurationLabel(totalElabMin) },
          { label: 'Materiales / Gas / MO', value: `${formatCurrency(costoMateriales)} / ${formatCurrency(costoGas)} / ${formatCurrency(costoManoObra)}` },
          { label: 'Costo por producto', value: formatCurrency(costoUnitario) },
        ],
        confirmLabel: 'Guardar costeo',
        onConfirm: async () => {
          await onSaveCostoProducto(draft);
          resetCalculator();
        },
      });
    }
  };

  const handleConfirmDeleteCosto = (costo: CostoProducto) => {
    onRequestMutation({
      title: `Eliminar costeo de ${costo.productoNombre}`,
      description: 'Se eliminará este cálculo de costos guardado en Google Sheets.',
      sheetTab: costosTabName,
      details: [
        { label: 'Producto', value: costo.productoNombre },
        { label: 'Costo unitario', value: formatCurrency(costo.costoUnitario) },
        { label: 'Lote', value: `${formatNumber(costo.piezasPorLote)} pzas` },
      ],
      confirmLabel: 'Eliminar costeo',
      onConfirm: async () => {
        await onDeleteCostoProducto(costo);
        if (editingCosto?.id === costo.id) {
          resetCalculator();
        }
      },
    });
  };

  const handleApplySuggestedPrice = (target: 'Mayoreo' | 'Menudeo') => {
    if (!selectedProducto || !onUpdateProducto) return;
    const nextProd: Producto = {
      ...selectedProducto,
      precioMayoreo: target === 'Mayoreo' ? precioSugerido : selectedProducto.precioMayoreo,
      precioMenudeo: target === 'Menudeo' ? precioSugerido : selectedProducto.precioMenudeo,
    };
    onRequestMutation({
      title: `Actualizar precio ${target} de ${selectedProducto.nombre}`,
      description: `Se actualizará el precio de catálogo usando el costo unitario (${formatCurrency(costoUnitario)}) + ${margenDeseadoPct || '0'}% de ganancia.`,
      sheetTab: productosTabName,
      details: [
        { label: 'Producto', value: selectedProducto.nombre },
        {
          label: `Precio ${target} actual`,
          value: formatCurrency(
            target === 'Mayoreo'
              ? selectedProducto.precioMayoreo
              : selectedProducto.precioMenudeo
          ),
        },
        { label: `Nuevo precio ${target}`, value: formatCurrency(precioSugerido) },
      ],
      confirmLabel: 'Actualizar precio',
      onConfirm: async () => {
        await onUpdateProducto(nextProd);
      },
    });
  };

  // Saved costeos KPIs & filtered list
  const savedCostos = useMemo(() => {
    const q = normalizeText(searchTerm);
    return [...(dataset.costosProductos || [])]
      .filter((c) => {
        if (!q) return true;
        return (
          normalizeText(c.productoNombre).includes(q) ||
          normalizeText(c.notas).includes(q) ||
          (c.materiales || []).some((m) => normalizeText(m.nombre).includes(q))
        );
      })
      .sort(
        (a, b) =>
          b.fechaActualizacion.localeCompare(a.fechaActualizacion) ||
          a.productoNombre.localeCompare(b.productoNombre)
      );
  }, [dataset.costosProductos, searchTerm]);

  const kpis = useMemo(() => {
    const list = dataset.costosProductos || [];
    if (list.length === 0) {
      return {
        count: 0,
        avgUnitCost: 0,
        avgMayoreoMargin: null as number | null,
        avgMenudeoMargin: null as number | null,
      };
    }
    const avgUnitCost = list.reduce((s, c) => s + c.costoUnitario, 0) / list.length;
    const mayMargins: number[] = [];
    const menMargins: number[] = [];
    for (const c of list) {
      const prod = dataset.productos.find(
        (p) =>
          (c.productoId && p.id === c.productoId) ||
          normalizeText(p.nombre) === normalizeText(c.productoNombre)
      );
      if (prod) {
        if (prod.precioMayoreo > 0) {
          mayMargins.push(((prod.precioMayoreo - c.costoUnitario) / prod.precioMayoreo) * 100);
        }
        if (prod.precioMenudeo > 0) {
          menMargins.push(((prod.precioMenudeo - c.costoUnitario) / prod.precioMenudeo) * 100);
        }
      }
    }
    return {
      count: list.length,
      avgUnitCost: roundMoney(avgUnitCost),
      avgMayoreoMargin:
        mayMargins.length > 0
          ? mayMargins.reduce((s, m) => s + m, 0) / mayMargins.length
          : null,
      avgMenudeoMargin:
        menMargins.length > 0
          ? menMargins.reduce((s, m) => s + m, 0) / menMargins.length
          : null,
    };
  }, [dataset.costosProductos, dataset.productos]);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-white border border-[#E7E3DC] p-4">
          <p className="text-xs font-semibold text-[#6E6259]">Productos costeados</p>
          <p className="mt-1 text-2xl font-bold text-[#1F1A17] tabular-nums">
            {formatNumber(kpis.count)}
          </p>
          <p className="text-[11px] text-[#8C7E73] mt-0.5">
            De {formatNumber(dataset.productos.length)} en catálogo
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-[#E7E3DC] p-4">
          <p className="text-xs font-semibold text-[#6E6259]">Costo unitario promedio</p>
          <p className="mt-1 text-2xl font-bold text-[var(--theme-primary)] tabular-nums">
            {formatCurrency(kpis.avgUnitCost)}
          </p>
          <p className="text-[11px] text-[#8C7E73] mt-0.5">Promedio de recetas guardadas</p>
        </div>
        <div className="rounded-2xl bg-white border border-[#E7E3DC] p-4">
          <p className="text-xs font-semibold text-[#6E6259]">Margen prom. Mayoreo</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
            {kpis.avgMayoreoMargin !== null ? `${kpis.avgMayoreoMargin.toFixed(1)}%` : '—'}
          </p>
          <p className="text-[11px] text-[#8C7E73] mt-0.5">Utilidad sobre precio mayoreo</p>
        </div>
        <div className="rounded-2xl bg-white border border-[#E7E3DC] p-4">
          <p className="text-xs font-semibold text-[#6E6259]">Margen prom. Menudeo</p>
          <p className="mt-1 text-2xl font-bold text-[var(--theme-accent)] tabular-nums">
            {kpis.avgMenudeoMargin !== null ? `${kpis.avgMenudeoMargin.toFixed(1)}%` : '—'}
          </p>
          <p className="text-[11px] text-[#8C7E73] mt-0.5">Utilidad sobre precio menudeo</p>
        </div>
      </div>

      {/* Main Workspace: Calculator (7 cols) + Saved List (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Interactive Cost Calculator */}
        <form
          onSubmit={handleSubmitCosto}
          className="lg:col-span-7 rounded-2xl bg-white border border-[#E7E3DC] p-5 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
            <div className="flex items-center gap-2.5">
              <Calculator className="w-5 h-5 text-[var(--theme-primary)] shrink-0" />
              <div>
                <h2 className="text-base font-bold text-[#1F1A17]">
                  {editingCosto
                    ? `Editando costeo: ${editingCosto.productoNombre}`
                    : 'Calculadora de costo por producto'}
                </h2>
                <p className="text-xs text-[#6E6259]">
                  Calcula costo unitario sumando materiales, gas, mano de obra y tiempo de elaboración
                </p>
              </div>
            </div>
            {(editingCosto || materiales.length > 0 || effectiveProductoNombre) && (
              <button
                type="button"
                onClick={resetCalculator}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-[#D8D1C7] px-3 text-xs font-semibold text-[#49403A] hover:bg-[#FAF8F5]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>
            )}
          </div>

          {/* 1. Product, Batch Yield & Time */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#1F1A17]">
              <Package className="w-4 h-4 text-[var(--theme-primary)]" />
              <span>1. Producto, rendimiento y tiempo de elaboración</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#6E6259] mb-1">
                  Elegir producto
                </label>
                <select
                  value={selectedProductoId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedProductoId(val);
                    if (val && val !== '__custom__') {
                      const existingCost = (dataset.costosProductos || []).find(
                        (c) => c.productoId === val
                      );
                      if (existingCost && !editingCosto && materiales.length === 0) {
                        // Offer seamless load only when form is empty
                        loadCostoIntoEditor(existingCost, false);
                      }
                    }
                  }}
                  className="w-full h-11 rounded-xl border border-[#D8D1C7] bg-white px-3.5 text-sm font-medium text-[#1F1A17] focus:outline-none focus:border-[var(--theme-primary)]"
                >
                  <option value="">Selecciona un producto del catálogo...</option>
                  {sortedCatalogProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre} · May {formatCurrency(p.precioMayoreo)} / Men{' '}
                      {formatCurrency(p.precioMenudeo)}
                      {!p.activo ? ' (Inactivo)' : ''}
                    </option>
                  ))}
                  <option value="__custom__">+ Escribir nombre personalizado</option>
                </select>
              </div>

              {selectedProductoId === '__custom__' && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#6E6259] mb-1">
                    Nombre del producto personalizado
                  </label>
                  <input
                    type="text"
                    required
                    value={customProductoNombre}
                    onChange={(e) => setCustomProductoNombre(e.target.value)}
                    placeholder="Ej. Cocada horneada nueva presentación"
                    className="w-full h-11 rounded-xl border border-[#D8D1C7] bg-white px-3.5 text-sm text-[#1F1A17] focus:outline-none focus:border-[var(--theme-primary)]"
                  />
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-[#6E6259]">
                    Piezas producidas por tanda / lote
                  </label>
                  <span className="text-[11px] text-[#8C7E73]">
                    Divide el total entre estas piezas
                  </span>
                </div>
                <input
                  type="number"
                  min={1}
                  step="1"
                  inputMode="numeric"
                  value={piezasPorLote}
                  onChange={(e) => setPiezasPorLote(e.target.value)}
                  className="w-full h-11 rounded-xl border border-[#D8D1C7] bg-white px-3.5 text-sm font-bold text-[#1F1A17] tabular-nums focus:outline-none focus:border-[var(--theme-primary)]"
                />
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {['1', '10', '20', '50', '100'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setPiezasPorLote(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors tabular-nums ${
                        piezasPorLote === preset
                          ? 'bg-[var(--theme-primary)] text-white border-[var(--theme-primary)]'
                          : 'bg-[#FAF8F5] text-[#49403A] border-[#E7E3DC] hover:bg-[var(--theme-tint)]'
                      }`}
                    >
                      {preset} pzas
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-[#6E6259] inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
                    <span>Tiempo de elaboración</span>
                  </label>
                  <span className="text-[11px] font-semibold text-[var(--theme-primary)] tabular-nums">
                    Total: {totalElabMin} min
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={elabHoras}
                      onChange={(e) => setElabHoras(e.target.value)}
                      className="w-full h-11 rounded-xl border border-[#D8D1C7] bg-white pl-3 pr-10 text-sm font-bold text-[#1F1A17] tabular-nums focus:outline-none focus:border-[var(--theme-primary)]"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#6E6259]">
                      hrs
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={elabMinutos}
                      onChange={(e) => setElabMinutos(e.target.value)}
                      className="w-full h-11 rounded-xl border border-[#D8D1C7] bg-white pl-3 pr-10 text-sm font-bold text-[#1F1A17] tabular-nums focus:outline-none focus:border-[var(--theme-primary)]"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#6E6259]">
                      min
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    syncGasTimeWithElab();
                    syncLaborTimeWithElab();
                  }}
                  className="mt-1.5 text-[11px] font-semibold text-[var(--theme-primary)] hover:underline"
                >
                  Aplicar {totalElabMin} min a gas y mano de obra
                </button>
              </div>
            </div>
          </div>

          {/* 2. Materials & Ingredients */}
          <div className="pt-4 border-t border-[#EFECE6] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#1F1A17]">
                2. Materiales e insumos de la tanda
              </span>
              <span className="text-xs font-bold text-[var(--theme-primary)] tabular-nums">
                Subtotal: {formatCurrency(costoMateriales)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                  Material / ingrediente
                </label>
                <input
                  type="text"
                  value={matNombre}
                  onChange={(e) => setMatNombre(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddMaterial();
                    }
                  }}
                  placeholder="Ej. Azúcar, Cacahuate, Bolsa"
                  className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs text-[#1F1A17] focus:outline-none focus:border-[var(--theme-primary)]"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                  Cantidad (opc.)
                </label>
                <input
                  type="text"
                  value={matCantidad}
                  onChange={(e) => setMatCantidad(e.target.value)}
                  placeholder="Ej. 2 kg / 50 pzas"
                  className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs text-[#1F1A17] focus:outline-none focus:border-[var(--theme-primary)]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                  Costo ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  inputMode="decimal"
                  value={matCosto}
                  onChange={(e) => setMatCosto(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddMaterial();
                    }
                  }}
                  placeholder="0.00"
                  className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-2.5 text-xs font-bold text-[#1F1A17] tabular-nums focus:outline-none focus:border-[var(--theme-primary)]"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={() => handleAddMaterial()}
                  disabled={!matNombre.trim()}
                  className="w-full h-10 inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--theme-primary)] px-3 text-xs font-bold text-white disabled:opacity-40 hover:bg-[var(--theme-primary-hover)]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar</span>
                </button>
              </div>
            </div>

            {suggestedMaterials.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#8C7E73]">Reutilizar:</span>
                {suggestedMaterials.map((s) => (
                  <button
                    key={s.nombre}
                    type="button"
                    onClick={() => {
                      setMateriales((prev) => [
                        ...prev,
                        {
                          id: `mat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                          nombre: s.nombre,
                          ...(s.cantidad ? { cantidad: s.cantidad } : {}),
                          costo: s.costo,
                        },
                      ]);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-[#E7E3DC] bg-[#FAF8F5] text-[11px] font-medium text-[#49403A] hover:bg-[var(--theme-tint)]"
                  >
                    + {s.nombre} {s.costo > 0 ? `(${formatCurrency(s.costo)})` : ''}
                  </button>
                ))}
              </div>
            )}

            {materiales.length === 0 ? (
              <p className="text-xs text-[#8C7E73] py-2">
                Aún no agregas materiales. Captura cada ingrediente o empaque y su costo para la tanda.
              </p>
            ) : (
              <div className="divide-y divide-[#EFECE6] rounded-xl border border-[#E7E3DC] bg-[#FAF8F5] overflow-hidden">
                {materiales.map((m) => (
                  <div
                    key={m.id}
                    className="px-3 py-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2"
                  >
                    <div className="flex-1 min-w-[140px] flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={m.nombre}
                        onChange={(e) => handleUpdateMaterial(m.id, { nombre: e.target.value })}
                        aria-label="Nombre del material"
                        className="flex-1 min-w-[110px] h-8 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs font-semibold text-[#1F1A17]"
                      />
                      <input
                        type="text"
                        value={m.cantidad || ''}
                        onChange={(e) => handleUpdateMaterial(m.id, { cantidad: e.target.value })}
                        placeholder="Cant."
                        aria-label="Cantidad del material"
                        className="w-24 h-8 rounded-lg border border-[#D8D1C7] bg-white px-2 text-xs text-[#49403A]"
                      />
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="relative">
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-[#6E6259]">
                          $
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          inputMode="decimal"
                          value={m.costo}
                          onChange={(e) =>
                            handleUpdateMaterial(m.id, {
                              costo: Math.max(0, parseFloat(e.target.value) || 0),
                            })
                          }
                          aria-label={`Costo de ${m.nombre}`}
                          className="w-24 h-8 rounded-lg border border-[#D8D1C7] bg-white pl-5 pr-2 text-xs font-bold text-[#1F1A17] tabular-nums text-right"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveMaterial(m.id)}
                        aria-label={`Quitar ${m.nombre}`}
                        className="h-8 w-8 flex items-center justify-center rounded-lg text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. Gas Usage Calculator */}
          <div className="pt-4 border-t border-[#EFECE6] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#1F1A17] inline-flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-[var(--theme-accent)]" />
                <span>3. Cálculo de uso de gas</span>
              </span>
              <span className="text-xs font-bold text-[var(--theme-primary)] tabular-nums">
                Gas: {formatCurrency(costoGas)} ({formatCurrency(gasRatePerHour)}/hr)
              </span>
            </div>

            <div className="inline-flex rounded-xl bg-[#FAF8F5] border border-[#E7E3DC] p-1 gap-1">
              <button
                type="button"
                onClick={() => setGasModo('tanque')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  gasModo === 'tanque'
                    ? 'bg-white text-[#1F1A17] shadow-xs border border-[#E7E3DC]'
                    : 'text-[#6E6259] hover:text-[#1F1A17]'
                }`}
              >
                Por tanque y tiempo
              </button>
              <button
                type="button"
                onClick={() => setGasModo('tarifa_hora')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  gasModo === 'tarifa_hora'
                    ? 'bg-white text-[#1F1A17] shadow-xs border border-[#E7E3DC]'
                    : 'text-[#6E6259] hover:text-[#1F1A17]'
                }`}
              >
                Por costo por hora ($/hr)
              </button>
            </div>

            {gasModo === 'tanque' ? (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                    Precio del tanque ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    inputMode="decimal"
                    value={precioTanque}
                    onChange={(e) => setPrecioTanque(e.target.value)}
                    className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs font-bold text-[#1F1A17] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                    Capacidad tanque
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      min={1}
                      inputMode="decimal"
                      value={capacidadTanque}
                      onChange={(e) => setCapacidadTanque(e.target.value)}
                      className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-2.5 text-xs font-bold text-[#1F1A17] tabular-nums"
                    />
                    <select
                      value={unidadTanque}
                      onChange={(e) => setUnidadTanque(e.target.value as 'kg' | 'L')}
                      className="h-10 rounded-xl border border-[#D8D1C7] bg-white px-2 text-xs font-semibold text-[#1F1A17]"
                    >
                      <option value="kg">kg</option>
                      <option value="L">L</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                    Horas que rinde el tanque
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    inputMode="decimal"
                    value={rendimientoHorasTanque}
                    onChange={(e) => setRendimientoHorasTanque(e.target.value)}
                    className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs font-bold text-[#1F1A17] tabular-nums"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-[#6E6259]">
                      Minutos con gas
                    </label>
                    <button
                      type="button"
                      onClick={syncGasTimeWithElab}
                      className="text-[10px] font-semibold text-[var(--theme-primary)] hover:underline"
                    >
                      Usar {totalElabMin}m
                    </button>
                  </div>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={tiempoGasMinutos}
                    onChange={(e) => setTiempoGasMinutos(e.target.value)}
                    className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs font-bold text-[#1F1A17] tabular-nums"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                    Costo de gas por hora ($/hr)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    inputMode="decimal"
                    value={tarifaHoraGas}
                    onChange={(e) => setTarifaHoraGas(e.target.value)}
                    className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs font-bold text-[#1F1A17] tabular-nums"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-[#6E6259]">
                      Minutos usando gas
                    </label>
                    <button
                      type="button"
                      onClick={syncGasTimeWithElab}
                      className="text-[10px] font-semibold text-[var(--theme-primary)] hover:underline"
                    >
                      Usar elaboración ({totalElabMin} min)
                    </button>
                  </div>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={tiempoGasMinutos}
                    onChange={(e) => setTiempoGasMinutos(e.target.value)}
                    className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs font-bold text-[#1F1A17] tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 4. Labor Cost Calculator */}
          <div className="pt-4 border-t border-[#EFECE6] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#1F1A17] inline-flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[var(--theme-primary)]" />
                <span>4. Cálculo de mano de obra</span>
              </span>
              <span className="text-xs font-bold text-[var(--theme-primary)] tabular-nums">
                Mano de obra: {formatCurrency(costoManoObra)}
              </span>
            </div>

            <div className="inline-flex rounded-xl bg-[#FAF8F5] border border-[#E7E3DC] p-1 gap-1">
              {(
                [
                  { id: 'hora', label: 'Por hora' },
                  { id: 'dia', label: 'Por día / jornada' },
                  { id: 'fijo', label: 'Pago fijo por tanda' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMoModo(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    moModo === opt.id
                      ? 'bg-white text-[#1F1A17] shadow-xs border border-[#E7E3DC]'
                      : 'text-[#6E6259] hover:text-[#1F1A17]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                  Trabajadores
                </label>
                <input
                  type="number"
                  min={1}
                  step="1"
                  inputMode="numeric"
                  value={trabajadores}
                  onChange={(e) => setTrabajadores(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs font-bold text-[#1F1A17] tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                  {moModo === 'hora'
                    ? 'Pago por hora ($)'
                    : moModo === 'dia'
                    ? 'Sueldo por día ($)'
                    : 'Pago fijo por persona ($)'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  inputMode="decimal"
                  value={moTarifaValor}
                  onChange={(e) => setMoTarifaValor(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs font-bold text-[#1F1A17] tabular-nums"
                />
              </div>

              {moModo !== 'fijo' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-[#6E6259]">
                      Minutos trabajados
                    </label>
                    <button
                      type="button"
                      onClick={syncLaborTimeWithElab}
                      className="text-[10px] font-semibold text-[var(--theme-primary)] hover:underline"
                    >
                      Usar {totalElabMin}m
                    </button>
                  </div>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={moTiempoMinutos}
                    onChange={(e) => setMoTiempoMinutos(e.target.value)}
                    className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs font-bold text-[#1F1A17] tabular-nums"
                  />
                </div>
              )}

              {moModo === 'dia' && (
                <div>
                  <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                    Horas de la jornada diaria
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    inputMode="decimal"
                    value={moHorasPorDia}
                    onChange={(e) => setMoHorasPorDia(e.target.value)}
                    className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs font-bold text-[#1F1A17] tabular-nums"
                  />
                </div>
              )}
            </div>
          </div>

          {/* 5. Other indirect costs & notes */}
          <div className="pt-4 border-t border-[#EFECE6] grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#6E6259] mb-1">
                Otros costos indirectos ($)
              </label>
              <input
                type="number"
                step="0.01"
                min={0}
                inputMode="decimal"
                value={otrosCostos}
                onChange={(e) => setOtrosCostos(e.target.value)}
                placeholder="0.00"
                className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs font-bold text-[#1F1A17] tabular-nums"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#6E6259] mb-1">
                Notas o detalles de receta (opcional)
              </label>
              <input
                type="text"
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej. Cazo grande, rendimiento aproximado 50 bolsitas de 100g"
                className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs text-[#1F1A17]"
              />
            </div>
          </div>

          {/* 6. Result Breakdown & Profitability */}
          <div className="pt-4 border-t border-[#EFECE6] space-y-4">
            <div className="rounded-2xl border border-[#E7E3DC] bg-[#FAF8F5] p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <p className="text-[#6E6259]">Materiales</p>
                  <p className="font-bold text-[#1F1A17] tabular-nums">
                    {formatCurrency(costoMateriales)}
                  </p>
                </div>
                <div>
                  <p className="text-[#6E6259]">Gas</p>
                  <p className="font-bold text-[#1F1A17] tabular-nums">
                    {formatCurrency(costoGas)}
                  </p>
                </div>
                <div>
                  <p className="text-[#6E6259]">Mano de obra</p>
                  <p className="font-bold text-[#1F1A17] tabular-nums">
                    {formatCurrency(costoManoObra)}
                  </p>
                </div>
                <div>
                  <p className="text-[#6E6259]">Otros costos</p>
                  <p className="font-bold text-[#1F1A17] tabular-nums">
                    {formatCurrency(parsedOtrosCostos)}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E7E3DC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-[#6E6259]">
                    Costo total de la tanda ({formatNumber(parsedPiezas)} pzas ·{' '}
                    {formatDurationLabel(totalElabMin)})
                  </p>
                  <p className="text-lg font-bold text-[#1F1A17] tabular-nums">
                    {formatCurrency(costoTotalLote)}
                  </p>
                </div>
                <div className="sm:text-right rounded-xl bg-white border border-[var(--theme-primary)]/35 px-4 py-2.5">
                  <p className="text-[11px] font-semibold text-[#6E6259]">
                    Costo por producto (unitario)
                  </p>
                  <p className="text-2xl font-bold text-[var(--theme-primary)] tabular-nums">
                    {formatCurrency(costoUnitario)}
                  </p>
                </div>
              </div>
            </div>

            {/* Catalog margin analysis & suggested price */}
            <div className="rounded-2xl border border-[#E7E3DC] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1F1A17] inline-flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-emerald-700" />
                  <span>Utilidad estimada y precio sugerido</span>
                </span>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-[#6E6259]">Ganancia meta (%):</span>
                  <input
                    type="number"
                    min={0}
                    step="5"
                    inputMode="numeric"
                    value={margenDeseadoPct}
                    onChange={(e) => setMargenDeseadoPct(e.target.value)}
                    className="w-16 h-8 rounded-lg border border-[#D8D1C7] bg-white px-2 text-xs font-bold text-[#1F1A17] tabular-nums text-center"
                  />
                  <span className="font-bold text-[var(--theme-primary)] tabular-nums">
                    → {formatCurrency(precioSugerido)}
                  </span>
                </div>
              </div>

              {selectedProducto && mayoreoAnalysis && menudeoAnalysis ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-[#FAF8F5] border border-[#E7E3DC] p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#6E6259]">Precio Mayoreo</span>
                      <span className="font-bold text-[#1F1A17] tabular-nums">
                        {formatCurrency(mayoreoAnalysis.precio)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#6E6259]">Ganancia por pieza</span>
                      <span
                        className={`font-bold tabular-nums inline-flex items-center gap-1 ${
                          mayoreoAnalysis.gananciaUnit >= 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                        }`}
                      >
                        {mayoreoAnalysis.gananciaUnit < 0 ? (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        {formatCurrency(mayoreoAnalysis.gananciaUnit)} (
                        {mayoreoAnalysis.margenVentaPct.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#6E6259]">
                      <span>Ganancia por lote ({formatNumber(parsedPiezas)} pzas)</span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(mayoreoAnalysis.gananciaLote)}
                      </span>
                    </div>
                    {onUpdateProducto && (
                      <button
                        type="button"
                        onClick={() => handleApplySuggestedPrice('Mayoreo')}
                        className="mt-1.5 text-[11px] font-semibold text-[var(--theme-primary)] hover:underline"
                      >
                        Aplicar sugerido ({formatCurrency(precioSugerido)}) a Mayoreo
                      </button>
                    )}
                  </div>

                  <div className="rounded-xl bg-[#FAF8F5] border border-[#E7E3DC] p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#6E6259]">Precio Menudeo</span>
                      <span className="font-bold text-[#1F1A17] tabular-nums">
                        {formatCurrency(menudeoAnalysis.precio)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#6E6259]">Ganancia por pieza</span>
                      <span
                        className={`font-bold tabular-nums inline-flex items-center gap-1 ${
                          menudeoAnalysis.gananciaUnit >= 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                        }`}
                      >
                        {menudeoAnalysis.gananciaUnit < 0 ? (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        {formatCurrency(menudeoAnalysis.gananciaUnit)} (
                        {menudeoAnalysis.margenVentaPct.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#6E6259]">
                      <span>Ganancia por lote ({formatNumber(parsedPiezas)} pzas)</span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(menudeoAnalysis.gananciaLote)}
                      </span>
                    </div>
                    {onUpdateProducto && (
                      <button
                        type="button"
                        onClick={() => handleApplySuggestedPrice('Menudeo')}
                        className="mt-1.5 text-[11px] font-semibold text-[var(--theme-primary)] hover:underline"
                      >
                        Aplicar sugerido ({formatCurrency(precioSugerido)}) a Menudeo
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#6E6259]">
                  Elige un producto de tu catálogo arriba para comparar automáticamente tu costo unitario contra su precio de mayoreo y menudeo.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={!effectiveProductoNombre}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--theme-primary)] px-5 py-3 text-sm font-bold text-white disabled:opacity-40 hover:bg-[var(--theme-primary-hover)] transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>
                {editingCosto
                  ? 'Actualizar costeo en Google Sheets'
                  : 'Guardar costeo en Google Sheets'}
              </span>
            </button>
          </div>
        </form>

        {/* Right: Saved Costeos List */}
        <section className="lg:col-span-5 rounded-2xl bg-white border border-[#E7E3DC] overflow-hidden">
          <div className="p-4 border-b border-[#EFECE6] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#1F1A17]">
                Costos guardados ({savedCostos.length})
              </h2>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-[#8C7E73] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar producto, material o nota..."
                className="w-full h-10 rounded-xl border border-[#D8D1C7] pl-9 pr-3 text-sm text-[#1F1A17] placeholder:text-[#9E9187] focus:outline-none focus:border-[var(--theme-primary)]"
              />
            </div>
          </div>

          {savedCostos.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Calculator className="w-8 h-8 text-[#8C7E73] mx-auto" />
              <p className="text-sm font-semibold text-[#1F1A17]">
                {searchTerm
                  ? 'Sin resultados para tu búsqueda'
                  : 'Aún no hay costeos guardados'}
              </p>
              <p className="text-xs text-[#6E6259]">
                Selecciona un producto en la calculadora, agrega materiales, gas y mano de obra y guarda el cálculo para consultarlo cuando quieras.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#EFECE6] max-h-[820px] overflow-y-auto">
              {savedCostos.map((c) => {
                const catalogProd = dataset.productos.find(
                  (p) =>
                    (c.productoId && p.id === c.productoId) ||
                    normalizeText(p.nombre) === normalizeText(c.productoNombre)
                );
                const isEditingThis = editingCosto?.id === c.id;
                const mayDiff = catalogProd
                  ? catalogProd.precioMayoreo - c.costoUnitario
                  : null;
                return (
                  <div
                    key={c.id}
                    className={`p-4 space-y-2 transition-colors ${
                      isEditingThis ? 'bg-[var(--theme-tint)]' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#1F1A17] truncate">
                          {c.productoNombre}
                        </p>
                        <p className="text-xs text-[#6E6259] tabular-nums">
                          {formatDateShort(c.fechaActualizacion)} · Lote:{' '}
                          {formatNumber(c.piezasPorLote)} pzas ·{' '}
                          {formatDurationLabel(c.tiempoElaboracionMin)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-[11px] text-[#6E6259]">Costo p/pza</p>
                        <p className="text-base font-bold text-[var(--theme-primary)] tabular-nums">
                          {formatCurrency(c.costoUnitario)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#6E6259] tabular-nums">
                      <span>Mat: {formatCurrency(c.costoMateriales)}</span>
                      <span aria-hidden="true">·</span>
                      <span>Gas: {formatCurrency(c.costoGas)}</span>
                      <span aria-hidden="true">·</span>
                      <span>MO: {formatCurrency(c.costoManoObra)}</span>
                      {c.otrosCostos > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Otros: {formatCurrency(c.otrosCostos)}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#1F1A17]">
                        Lote: {formatCurrency(c.costoTotalLote)}
                      </span>
                    </div>

                    {catalogProd && mayDiff !== null && (
                      <div className="text-[11px] tabular-nums flex flex-wrap items-center gap-x-2">
                        <span className="text-[#6E6259]">
                          Mayoreo {formatCurrency(catalogProd.precioMayoreo)}
                        </span>
                        <span
                          className={`font-semibold ${
                            mayDiff >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          ({mayDiff >= 0 ? '+' : ''}
                          {formatCurrency(mayDiff)} / pza)
                        </span>
                        <span className="text-[#6E6259]">·</span>
                        <span className="text-[#6E6259]">
                          Menudeo {formatCurrency(catalogProd.precioMenudeo)}
                        </span>
                      </div>
                    )}

                    {c.notas && (
                      <p className="text-[11px] text-[#6E6259] italic">{c.notas}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => loadCostoIntoEditor(c, false)}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs font-semibold text-[#1F1A17] hover:bg-[#FAF8F5]"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => loadCostoIntoEditor(c, true)}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs font-semibold text-[#49403A] hover:bg-[#FAF8F5]"
                      >
                        <Copy className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
                        <span>Duplicar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmDeleteCosto(c)}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 ml-auto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Eliminar</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
