import React, { useMemo, useState } from 'react';
import {
  Receipt,
  Bookmark,
  Plus,
  Trash2,
  X,
  Edit2,
  Wallet,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import {
  BusinessDataset,
  ConceptoGasto,
  Egreso,
  EstadoPago,
  MetodoPago,
  TicketAbono,
} from '../types/business';
import {
  formatCurrency,
  formatDateShort,
  getCurrentMonthISO,
  getTodayISO,
} from '../utils/formatters';
import {
  applyAbonoToEgreso,
  computeEgresosSaldoPendiente,
  getEgresoPaymentSummary,
  roundMoney,
} from '../utils/paymentHelpers';
import { PendingMutation } from '../components/ConfirmMutationModal';

interface EgresosViewProps {
  dataset: BusinessDataset;
  egresosTabName: string;
  conceptosTabName: string;
  onRequestMutation: (mutation: PendingMutation) => void;
  onSaveEgreso: (
    egreso: Omit<Egreso, 'id'>,
    saveConcept?: Omit<ConceptoGasto, 'id'>
  ) => Promise<void>;
  onUpdateEgreso: (egreso: Egreso) => Promise<void>;
  onSaveConcepto: (concepto: Omit<ConceptoGasto, 'id'>) => Promise<void>;
  onDeleteEgreso: (egreso: Egreso) => Promise<void>;
  onDeleteConcepto: (concepto: ConceptoGasto) => Promise<void>;
}

const CATEGORIAS = ['Materia prima', 'Gasolina', 'Insumos', 'Mantenimiento', 'Otros'];

export const EgresosView: React.FC<EgresosViewProps> = ({
  dataset,
  egresosTabName,
  conceptosTabName,
  onRequestMutation,
  onSaveEgreso,
  onUpdateEgreso,
  onSaveConcepto,
  onDeleteEgreso,
  onDeleteConcepto,
}) => {
  const [fecha, setFecha] = useState(getTodayISO());
  const [categoria, setCategoria] = useState('Materia prima');
  const [concepto, setConcepto] = useState('');
  const [monto, setMonto] = useState('');
  const [notas, setNotas] = useState('');
  const [jornadaId, setJornadaId] = useState('');
  const [guardarConcepto, setGuardarConcepto] = useState(false);

  // Payment state for new egreso
  const [paymentMode, setPaymentMode] = useState<'Pagado' | 'Parcial' | 'Crédito'>('Pagado');
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('Efectivo');
  const [abonoInicial, setAbonoInicial] = useState('');

  // Edit egreso modal state
  const [editingEgreso, setEditingEgreso] = useState<Egreso | null>(null);
  const [editFecha, setEditFecha] = useState('');
  const [editCategoria, setEditCategoria] = useState('Materia prima');
  const [editConcepto, setEditConcepto] = useState('');
  const [editMonto, setEditMonto] = useState('');
  const [editNotas, setEditNotas] = useState('');
  const [editJornadaId, setEditJornadaId] = useState('');
  const [editEstadoPago, setEditEstadoPago] = useState<EstadoPago>('Pagado');
  const [editMetodoPago, setEditMetodoPago] = useState<MetodoPago>('Efectivo');

  // Abono / Pagos modal state
  const [payingEgresoId, setPayingEgresoId] = useState<string | null>(null);
  const [abonoMonto, setAbonoMonto] = useState('');
  const [abonoMetodo, setAbonoMetodo] = useState<MetodoPago>('Efectivo');
  const [abonoFecha, setAbonoFecha] = useState(getTodayISO());
  const [abonoNota, setAbonoNota] = useState('');

  // Quick standalone concept form
  const [showConceptForm, setShowConceptForm] = useState(false);
  const [newConceptName, setNewConceptName] = useState('');
  const [newConceptCat, setNewConceptCat] = useState('Materia prima');
  const [newConceptMonto, setNewConceptMonto] = useState('');

  const [filterMonth, setFilterMonth] = useState(getCurrentMonthISO());
  const [filterEstadoPago, setFilterEstadoPago] = useState<'todos' | 'pendientes' | 'pagados'>('todos');

  const jornadaMap = useMemo(
    () => new Map(dataset.jornadas.map((j) => [j.id, j])),
    [dataset.jornadas]
  );

  const openJornadas = useMemo(
    () => dataset.jornadas.filter((j) => j.estado === 'Abierta'),
    [dataset.jornadas]
  );

  const closedJornadas = useMemo(
    () => dataset.jornadas.filter((j) => j.estado === 'Cerrada'),
    [dataset.jornadas]
  );

  const payingEgreso = useMemo(
    () => (payingEgresoId ? dataset.egresos.find((e) => e.id === payingEgresoId) || null : null),
    [dataset.egresos, payingEgresoId]
  );

  const openPayingEgresoModal = (eg: Egreso) => {
    const pay = getEgresoPaymentSummary(eg);
    setPayingEgresoId(eg.id);
    setAbonoMonto(pay.saldoPendiente > 0 ? String(pay.saldoPendiente) : '');
    setAbonoMetodo(pay.metodoPago === 'Crédito' ? 'Efectivo' : pay.metodoPago);
    setAbonoFecha(getTodayISO());
    setAbonoNota('');
  };

  const handleSaveAbonoEgreso = (e: React.FormEvent, payFull = false) => {
    e.preventDefault();
    if (!payingEgreso) return;
    const pay = getEgresoPaymentSummary(payingEgreso);
    if (pay.saldoPendiente <= 0.01) return;

    const rawMonto = payFull ? pay.saldoPendiente : parseFloat(abonoMonto) || 0;
    const montoAbono = Math.min(pay.saldoPendiente, Math.max(0, roundMoney(rawMonto)));
    if (montoAbono <= 0) return;

    const cleanMetodo: MetodoPago = abonoMetodo === 'Crédito' ? 'Efectivo' : abonoMetodo;
    const nextSaldo = Math.max(0, roundMoney(pay.saldoPendiente - montoAbono));
    const newAbono: TicketAbono = {
      id: `AB-EG-${Date.now()}`,
      fecha: abonoFecha || getTodayISO(),
      monto: montoAbono,
      metodoPago: cleanMetodo,
      notas:
        abonoNota.trim() ||
        (nextSaldo <= 0.01 ? 'Liquidación total' : 'Abono a gasto'),
    };
    const updated = applyAbonoToEgreso(payingEgreso, newAbono);

    onRequestMutation({
      title: nextSaldo <= 0.01 ? 'Liquidar gasto por pagar' : 'Registrar abono a gasto',
      description: `Se actualizará el saldo del gasto "${payingEgreso.concepto}" en "${egresosTabName}".`,
      sheetTab: egresosTabName,
      details: [
        { label: 'Concepto', value: payingEgreso.concepto },
        { label: 'Abono', value: formatCurrency(montoAbono) },
        { label: 'Método', value: cleanMetodo },
        { label: 'Restante por pagar', value: formatCurrency(nextSaldo) },
      ],
      confirmLabel: nextSaldo <= 0.01 ? 'Liquidar gasto' : 'Guardar abono',
      onConfirm: async () => {
        await onUpdateEgreso(updated);
        setAbonoMonto(nextSaldo > 0.01 ? String(nextSaldo) : '');
        setAbonoNota('');
        if (nextSaldo <= 0.01) {
          setPayingEgresoId(null);
        }
      },
    });
  };

  const openEditEgreso = (eg: Egreso) => {
    const pay = getEgresoPaymentSummary(eg);
    setEditingEgreso(eg);
    setEditFecha(eg.fecha);
    setEditCategoria(eg.categoria || 'Materia prima');
    setEditConcepto(eg.concepto);
    setEditMonto(String(eg.monto));
    setEditNotas(eg.notas || '');
    setEditJornadaId(eg.jornadaId || '');
    setEditEstadoPago(pay.estadoPago);
    setEditMetodoPago(pay.metodoPago === 'Crédito' ? 'Efectivo' : pay.metodoPago);
  };

  const handleSaveEditEgreso = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEgreso) return;
    const montoNum = parseFloat(editMonto);
    if (!editConcepto.trim() || !montoNum || montoNum <= 0) return;

    const currentPay = getEgresoPaymentSummary(editingEgreso);
    let nextEstado: EstadoPago = editEstadoPago;
    let nextPagado = currentPay.montoPagado;
    let nextMetodo: MetodoPago = editMetodoPago;
    let nextAbonos: TicketAbono[] = currentPay.abonos;

    if (editEstadoPago === 'Pagado') {
      nextPagado = montoNum;
      nextEstado = 'Pagado';
    } else if (editEstadoPago === 'Pendiente') {
      nextPagado = 0;
      nextEstado = 'Pendiente';
      nextMetodo = 'Crédito';
      nextAbonos = [];
    } else {
      // Parcial
      nextPagado = Math.min(montoNum, Math.max(0, roundMoney(currentPay.montoPagado)));
      const rem = Math.max(0, roundMoney(montoNum - nextPagado));
      nextEstado = rem <= 0.01 ? 'Pagado' : nextPagado > 0 ? 'Parcial' : 'Pendiente';
    }
    const nextSaldo = Math.max(0, roundMoney(montoNum - nextPagado));

    const assignedJornada = editJornadaId ? jornadaMap.get(editJornadaId) : undefined;
    const updated: Egreso = {
      ...editingEgreso,
      fecha: editFecha,
      categoria: editCategoria,
      concepto: editConcepto.trim(),
      monto: montoNum,
      notas: editNotas.trim(),
      jornadaId: editJornadaId || '',
      metodoPago: nextMetodo,
      estadoPago: nextEstado,
      montoPagado: nextPagado,
      saldoPendiente: nextSaldo <= 0.01 ? 0 : nextSaldo,
      abonos: nextAbonos,
    };

    onRequestMutation({
      title: 'Actualizar egreso',
      description: assignedJornada
        ? `Se actualizará este gasto en "${egresosTabName}" y se descontará de la jornada "${assignedJornada.nombre}" (en Egresos será solo visual).`
        : `Se actualizará este gasto en "${egresosTabName}".`,
      sheetTab: egresosTabName,
      details: [
        { label: 'Fecha', value: formatDateShort(updated.fecha) },
        { label: 'Categoría', value: updated.categoria },
        { label: 'Concepto', value: updated.concepto },
        { label: 'Monto', value: formatCurrency(updated.monto) },
        {
          label: 'Estado de pago',
          value:
            nextEstado === 'Pagado'
              ? `Pagado (${nextMetodo})`
              : `${nextEstado} · Por pagar ${formatCurrency(nextSaldo)}`,
        },
        {
          label: 'Jornada',
          value: assignedJornada
            ? `${assignedJornada.nombre} (resta en jornada)`
            : 'Egreso general',
        },
      ],
      confirmLabel: 'Guardar cambios',
      onConfirm: async () => {
        await onUpdateEgreso(updated);
        setEditingEgreso(null);
      },
    });
  };

  const applySavedConcept = (c: ConceptoGasto) => {
    setConcepto(c.concepto);
    setCategoria(c.categoria || 'Materia prima');
    if (c.montoSugerido > 0) setMonto(String(c.montoSugerido));
    setGuardarConcepto(false);
  };

  const monthEgresos = useMemo(() => {
    return dataset.egresos
      .filter((e) => (!filterMonth ? true : e.fecha.startsWith(filterMonth)))
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  }, [dataset.egresos, filterMonth]);

  const filteredEgresos = useMemo(() => {
    if (filterEstadoPago === 'todos') return monthEgresos;
    return monthEgresos.filter((e) => {
      const pay = getEgresoPaymentSummary(e);
      return filterEstadoPago === 'pendientes'
        ? pay.saldoPendiente > 0.01
        : pay.saldoPendiente <= 0.01;
    });
  }, [monthEgresos, filterEstadoPago]);

  const porPagarSummary = useMemo(
    () => computeEgresosSaldoPendiente(monthEgresos),
    [monthEgresos]
  );

  const totalEgresos = useMemo(
    () =>
      monthEgresos
        .filter((e) => !e.jornadaId || !jornadaMap.has(e.jornadaId))
        .reduce((s, e) => s + e.monto, 0),
    [monthEgresos, jornadaMap]
  );

  const totalEgresosJornadaVisual = useMemo(
    () =>
      monthEgresos
        .filter((e) => Boolean(e.jornadaId && jornadaMap.has(e.jornadaId)))
        .reduce((s, e) => s + e.monto, 0),
    [monthEgresos, jornadaMap]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const montoNum = parseFloat(monto);
    if (!concepto.trim() || !montoNum || montoNum <= 0) return;

    const parsedAbono =
      paymentMode === 'Parcial'
        ? Math.max(0, Math.min(montoNum, roundMoney(parseFloat(abonoInicial) || 0)))
        : paymentMode === 'Pagado'
        ? montoNum
        : 0;
    const resolvedMetodo: MetodoPago =
      paymentMode === 'Crédito' ? 'Crédito' : metodoPago === 'Crédito' ? 'Efectivo' : metodoPago;
    const saldoPendiente = Math.max(0, roundMoney(montoNum - parsedAbono));
    const estadoPago: EstadoPago =
      saldoPendiente <= 0.01 ? 'Pagado' : parsedAbono > 0 ? 'Parcial' : 'Pendiente';
    const initialAbonos: TicketAbono[] =
      parsedAbono > 0
        ? [
            {
              id: `AB-EG-${Date.now()}`,
              fecha,
              monto: parsedAbono,
              metodoPago: resolvedMetodo,
              notas: estadoPago === 'Pagado' ? 'Pago completo' : 'Abono inicial',
            },
          ]
        : [];

    const assignedJornada = jornadaId ? jornadaMap.get(jornadaId) : undefined;
    const newConceptPayload = guardarConcepto
      ? {
          concepto: concepto.trim(),
          categoria,
          montoSugerido: montoNum,
        }
      : undefined;

    onRequestMutation({
      title: assignedJornada ? 'Registrar gasto en jornada' : 'Registrar egreso o gasto',
      description: assignedJornada
        ? `Este gasto se descontará del total de la jornada "${assignedJornada.nombre}" y se guardará en "${egresosTabName}" solo como referencia visual (sin volver a restar en Egresos).`
        : newConceptPayload
        ? `Se registrará el gasto en "${egresosTabName}" y se guardará el concepto en "${conceptosTabName}".`
        : 'Se enviará este gasto automáticamente a tu hoja de Egresos en Google Sheets.',
      sheetTab: newConceptPayload ? `${egresosTabName} + ${conceptosTabName}` : egresosTabName,
      details: [
        { label: 'Fecha', value: formatDateShort(fecha) },
        { label: 'Categoría', value: categoria },
        { label: 'Concepto', value: concepto.trim() },
        { label: 'Monto', value: formatCurrency(montoNum) },
        {
          label: 'Estado de pago',
          value:
            estadoPago === 'Pagado'
              ? `Pagado (${resolvedMetodo})`
              : estadoPago === 'Parcial'
              ? `Abono ${formatCurrency(parsedAbono)} (${resolvedMetodo}) · Por pagar ${formatCurrency(saldoPendiente)}`
              : `Pendiente por pagar (${formatCurrency(saldoPendiente)})`,
        },
        ...(assignedJornada
          ? [{ label: 'Enviar a jornada', value: `${assignedJornada.nombre} (resta en jornada)` }]
          : []),
      ],
      confirmLabel: 'Guardar egreso',
      onConfirm: async () => {
        await onSaveEgreso(
          {
            fecha,
            categoria,
            concepto: concepto.trim(),
            monto: montoNum,
            notas: notas.trim(),
            jornadaId: jornadaId || '',
            metodoPago: resolvedMetodo,
            estadoPago,
            montoPagado: parsedAbono,
            saldoPendiente: saldoPendiente <= 0.01 ? 0 : saldoPendiente,
            abonos: initialAbonos,
          },
          newConceptPayload
        );
        setConcepto('');
        setMonto('');
        setNotas('');
        setJornadaId('');
        setGuardarConcepto(false);
        setPaymentMode('Pagado');
        setMetodoPago('Efectivo');
        setAbonoInicial('');
      },
    });
  };

  const handleCreateStandaloneConcept = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newConceptName.trim()) return;
    const montoNum = parseFloat(newConceptMonto) || 0;

    onRequestMutation({
      title: 'Guardar concepto de egreso',
      description: `Se guardará este concepto reutilizable en la hoja "${conceptosTabName}".`,
      sheetTab: conceptosTabName,
      details: [
        { label: 'Concepto', value: newConceptName.trim() },
        { label: 'Categoría', value: newConceptCat },
        {
          label: 'Monto sugerido',
          value: montoNum > 0 ? formatCurrency(montoNum) : 'Sin monto fijo',
        },
      ],
      confirmLabel: 'Guardar concepto',
      onConfirm: async () => {
        await onSaveConcepto({
          concepto: newConceptName.trim(),
          categoria: newConceptCat,
          montoSugerido: montoNum,
        });
        setNewConceptName('');
        setNewConceptMonto('');
        setShowConceptForm(false);
      },
    });
  };

  const confirmDeleteEgreso = (eg: Egreso) => {
    onRequestMutation({
      title: 'Eliminar egreso',
      description:
        'Se eliminará este registro de gasto permanentemente de tu hoja de Google Sheets.',
      sheetTab: egresosTabName,
      details: [
        { label: 'Fecha', value: formatDateShort(eg.fecha) },
        { label: 'Concepto', value: eg.concepto },
        { label: 'Categoría', value: eg.categoria },
        { label: 'Monto', value: formatCurrency(eg.monto) },
      ],
      confirmLabel: 'Eliminar egreso',
      onConfirm: async () => {
        await onDeleteEgreso(eg);
      },
    });
  };

  const confirmDeleteConcepto = (c: ConceptoGasto) => {
    onRequestMutation({
      title: 'Eliminar concepto guardado',
      description: 'Se eliminará este concepto reutilizable de Google Sheets.',
      sheetTab: conceptosTabName,
      details: [
        { label: 'Concepto', value: c.concepto },
        { label: 'Categoría', value: c.categoria },
      ],
      confirmLabel: 'Eliminar concepto',
      onConfirm: async () => {
        await onDeleteConcepto(c);
      },
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1F1A17]">Egresos y gastos</h1>
        <p className="text-sm text-[#6E6259]">
          Registra gastos de materia prima, gasolina e insumos y reutiliza conceptos frecuentes.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form + saved concepts */}
        <section className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl bg-white border border-[#E7E3DC] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--theme-primary)]">
                <Bookmark className="w-4 h-4 text-[var(--theme-accent)]" />
                <span>Conceptos guardados ({dataset.conceptosGasto.length})</span>
              </div>
              <button
                type="button"
                onClick={() => setShowConceptForm((v) => !v)}
                className="min-h-[32px] px-2.5 rounded-lg bg-[var(--theme-tint)] text-xs font-semibold text-[var(--theme-primary)] hover:opacity-90 inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showConceptForm ? 'Cerrar' : 'Nuevo concepto'}</span>
              </button>
            </div>

            {showConceptForm && (
              <form
                onSubmit={handleCreateStandaloneConcept}
                className="rounded-xl border border-[#E7E3DC] bg-[#FAF8F5] p-3 space-y-2.5"
              >
                <input
                  type="text"
                  required
                  value={newConceptName}
                  onChange={(e) => setNewConceptName(e.target.value)}
                  placeholder="Nombre del concepto (ej. Gasolina ruta)"
                  className="w-full h-10 rounded-lg border border-[#D8D1C7] bg-white px-3 text-xs text-[#1F1A17]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newConceptCat}
                    onChange={(e) => setNewConceptCat(e.target.value)}
                    className="h-10 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs text-[#1F1A17]"
                  >
                    {CATEGORIAS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newConceptMonto}
                    onChange={(e) => setNewConceptMonto(e.target.value)}
                    placeholder="Monto sug. ($)"
                    className="h-10 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs font-mono text-[#1F1A17]"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full min-h-[38px] rounded-lg bg-[var(--theme-primary)] text-white text-xs font-bold hover:bg-[var(--theme-primary-hover)]"
                >
                  Guardar en {conceptosTabName}
                </button>
              </form>
            )}

            {dataset.conceptosGasto.length === 0 ? (
              <p className="text-xs text-[#6E6259]">
                Aún no hay conceptos guardados. Crea uno arriba o marca la casilla al registrar un gasto.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {dataset.conceptosGasto.map((c) => (
                  <div
                    key={c.id}
                    className="inline-flex items-center rounded-xl border border-[#D8D1C7] bg-[#FAF8F5] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => applySavedConcept(c)}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-[#1F1A17] hover:bg-[var(--theme-tint)] transition-colors"
                    >
                      {c.concepto}
                      {c.montoSugerido > 0 ? ` · ${formatCurrency(c.montoSugerido)}` : ''}
                    </button>
                    {c.rowNumber && (
                      <button
                        type="button"
                        onClick={() => confirmDeleteConcepto(c)}
                        title={`Eliminar concepto ${c.concepto}`}
                        aria-label={`Eliminar concepto ${c.concepto}`}
                        className="min-h-[38px] px-2 text-[#8C7E73] hover:text-red-700 hover:bg-red-50 border-l border-[#E7E3DC]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="rounded-2xl bg-white border border-[#E7E3DC] p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Receipt className="w-5 h-5 text-[var(--theme-primary)]" />
              <h2 className="text-base font-bold text-[#1F1A17]">Registrar nuevo gasto</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#6E6259] mb-1">
                  Fecha *
                </label>
                <input
                  type="date"
                  required
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  className="w-full h-11 rounded-xl border border-[#D8D1C7] px-3 text-sm text-[#1F1A17]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E6259] mb-1">
                  Categoría *
                </label>
                <select
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value)}
                  className="w-full h-11 rounded-xl border border-[#D8D1C7] bg-white px-3 text-sm text-[#1F1A17]"
                >
                  {CATEGORIAS.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#6E6259] mb-1">
                Concepto del gasto *
              </label>
              <input
                type="text"
                required
                value={concepto}
                onChange={(e) => setConcepto(e.target.value)}
                placeholder="Ej. Costal de cacahuate / Gasolina camioneta"
                className="w-full h-11 rounded-xl border border-[#D8D1C7] px-3.5 text-sm text-[#1F1A17]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#6E6259] mb-1">
                Monto ($) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                placeholder="0.00"
                className="w-full h-11 rounded-xl border border-[#D8D1C7] px-3.5 text-sm font-mono text-[#1F1A17]"
              />
            </div>

            {/* Payment status selector */}
            <div className="rounded-xl border border-[#E7E3DC] bg-[#FAF8F5] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1F1A17] flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                  <span>Estado de pago del gasto</span>
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'Pagado' as const, label: 'Pagado' },
                  { id: 'Parcial' as const, label: 'Abono inicial' },
                  { id: 'Crédito' as const, label: 'Pendiente' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPaymentMode(opt.id)}
                    className={`min-h-[38px] rounded-xl text-xs font-bold border transition-colors ${
                      paymentMode === opt.id
                        ? 'bg-[var(--theme-primary)] text-white border-[var(--theme-primary)]'
                        : 'bg-white text-[#49403A] border-[#D8D1C7] hover:bg-[#F5F2EC]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {paymentMode !== 'Crédito' && (
                <div>
                  <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                    Método de pago
                  </label>
                  <select
                    value={metodoPago === 'Crédito' ? 'Efectivo' : metodoPago}
                    onChange={(e) => setMetodoPago(e.target.value as MetodoPago)}
                    className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs font-semibold text-[#1F1A17]"
                  >
                    <option value="Efectivo">Efectivo</option>
                    <option value="Transferencia">Transferencia</option>
                    <option value="Tarjeta">Tarjeta</option>
                  </select>
                </div>
              )}

              {paymentMode === 'Parcial' && (
                <div>
                  <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                    Abono inicial ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={parseFloat(monto) || undefined}
                    value={abonoInicial}
                    onChange={(e) => setAbonoInicial(e.target.value)}
                    placeholder="0.00"
                    className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs font-mono font-bold text-[#1F1A17]"
                  />
                  {(parseFloat(monto) || 0) > 0 && (
                    <p className="text-[11px] text-[#6E6259] mt-1 tabular-nums">
                      Queda por pagar:{' '}
                      <strong className="text-[#B91C1C]">
                        {formatCurrency(
                          Math.max(
                            0,
                            (parseFloat(monto) || 0) -
                              Math.min(parseFloat(monto) || 0, Math.max(0, parseFloat(abonoInicial) || 0))
                          )
                        )}
                      </strong>
                    </p>
                  )}
                </div>
              )}

              {paymentMode === 'Crédito' && (
                <p className="text-[11px] text-[#B91C1C] font-semibold">
                  Se guardará como pendiente por pagar y podrás registrar abonos cuando lo pagues.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#6E6259] mb-1">
                Notas (opcional)
              </label>
              <input
                type="text"
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Proveedor, número de nota..."
                className="w-full h-11 rounded-xl border border-[#D8D1C7] px-3.5 text-sm text-[#1F1A17]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#6E6259] mb-1">
                Enviar a jornada (opcional)
              </label>
              <select
                value={jornadaId}
                onChange={(e) => setJornadaId(e.target.value)}
                className="w-full h-11 rounded-xl border border-[#D8D1C7] bg-white px-3 text-sm text-[#1F1A17]"
              >
                <option value="">Egreso general (resta en egresos)</option>
                {openJornadas.length > 0 && (
                  <optgroup label="Jornadas en curso">
                    {openJornadas.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.nombre} · {j.ruta} ({formatDateShort(j.fecha)})
                      </option>
                    ))}
                  </optgroup>
                )}
                {closedJornadas.length > 0 && (
                  <optgroup label="Jornadas finalizadas">
                    {closedJornadas.slice(0, 15).map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.nombre} · Cerrada ({formatDateShort(j.fecha)})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              {jornadaId && (
                <p className="text-[11px] text-[#6E6259] mt-1.5 rounded-lg bg-[var(--theme-tint)] border border-[#E7E3DC] px-2.5 py-1.5">
                  Este gasto se restará del total de la jornada seleccionada. Aquí en Egresos aparecerá guardado solo de forma visual.
                </p>
              )}
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={guardarConcepto}
                onChange={(e) => setGuardarConcepto(e.target.checked)}
                className="h-4 w-4 accent-[var(--theme-primary)]"
              />
              <span className="text-sm text-[#1F1A17]">
                Guardar este concepto para reutilizarlo después
              </span>
            </label>

            <button
              type="submit"
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--theme-primary)] text-white text-sm font-bold hover:bg-[var(--theme-primary-hover)]"
            >
              <Plus className="w-4 h-4" />
              <span>Guardar egreso en Google Sheets</span>
            </button>
          </form>
        </section>

        {/* Expenses list */}
        <section className="lg:col-span-7 rounded-2xl bg-white border border-[#E7E3DC] overflow-hidden">
          <div className="p-4 sm:px-5 border-b border-[#EFECE6] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#1F1A17]">Historial de egresos</h2>
                <p className="text-xs text-[#6E6259] tabular-nums">
                  Gastos generales:{' '}
                  <strong className="text-[#B91C1C]">{formatCurrency(totalEgresos)}</strong>
                  {totalEgresosJornadaVisual > 0 && (
                    <span className="ml-2 text-[#8C7E73]">
                      · En jornadas (solo visual): {formatCurrency(totalEgresosJornadaVisual)}
                    </span>
                  )}
                  {porPagarSummary.pendientesCount > 0 && (
                    <span className="ml-2 text-amber-800 font-semibold">
                      · Por pagar: {formatCurrency(porPagarSummary.saldoPendiente)} ({porPagarSummary.pendientesCount})
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="month"
                  value={filterMonth}
                  onChange={(e) => setFilterMonth(e.target.value)}
                  className="h-10 rounded-xl border border-[#D8D1C7] px-3 text-xs font-semibold text-[#1F1A17]"
                />
                {filterMonth && (
                  <button
                    type="button"
                    onClick={() => setFilterMonth('')}
                    className="text-xs font-semibold text-[var(--theme-primary)] hover:underline px-2"
                  >
                    Todos
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'todos' as const, label: `Todos (${monthEgresos.length})` },
                {
                  id: 'pendientes' as const,
                  label: `Por pagar (${porPagarSummary.pendientesCount})`,
                },
                {
                  id: 'pagados' as const,
                  label: `Pagados (${Math.max(0, monthEgresos.length - porPagarSummary.pendientesCount)})`,
                },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterEstadoPago(tab.id)}
                  className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold border transition-colors ${
                    filterEstadoPago === tab.id
                      ? 'bg-[var(--theme-primary)] text-white border-[var(--theme-primary)]'
                      : 'bg-[#FAF8F5] text-[#49403A] border-[#E7E3DC] hover:bg-[#EFECE6]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredEgresos.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#6E6259]">
              No hay egresos registrados con este filtro.
            </div>
          ) : (
            <div className="divide-y divide-[#EFECE6]">
              {filteredEgresos.map((eg) => {
                const assignedJ = eg.jornadaId ? jornadaMap.get(eg.jornadaId) : undefined;
                const pay = getEgresoPaymentSummary(eg);
                return (
                <div
                  key={eg.id}
                  className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    assignedJ ? 'bg-[#FAF8F5]/70' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-[#1F1A17] truncate">
                        {eg.concepto}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                          pay.estadoPago === 'Pagado'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : pay.estadoPago === 'Parcial'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-red-50 text-red-700 border-red-200'
                        }`}
                      >
                        {pay.estadoPago === 'Pagado' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        <span>
                          {pay.estadoPago === 'Pagado'
                            ? `Pagado${pay.metodoPago !== 'Crédito' ? ` · ${pay.metodoPago}` : ''}`
                            : pay.estadoPago === 'Parcial'
                            ? `Parcial · Falta ${formatCurrency(pay.saldoPendiente)}`
                            : `Pendiente · Por pagar ${formatCurrency(pay.saldoPendiente)}`}
                        </span>
                      </span>
                      {assignedJ && (
                        <span className="inline-flex items-center rounded-md border border-[#D8D1C7] bg-[var(--theme-tint)] px-2 py-0.5 text-[10px] font-bold text-[var(--theme-primary)]">
                          Jornada: {assignedJ.nombre} · Solo visual
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#6E6259] mt-0.5 tabular-nums">
                      {formatDateShort(eg.fecha)} · {eg.categoria}
                      {pay.estadoPago === 'Parcial'
                        ? ` · Abonado: ${formatCurrency(pay.montoPagado)}`
                        : ''}
                      {eg.notas ? ` · ${eg.notas}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    {assignedJ ? (
                      <div className="text-right mr-1">
                        <span className="block text-sm font-bold text-[#6E6259] tabular-nums">
                          {formatCurrency(eg.monto)}
                        </span>
                        <span className="block text-[10px] text-[#8C7E73]">
                          Resta en jornada
                        </span>
                      </div>
                    ) : (
                      <span className="text-sm font-bold text-[#B91C1C] tabular-nums mr-1">
                        -{formatCurrency(eg.monto)}
                      </span>
                    )}
                    {(pay.saldoPendiente > 0.01 || pay.abonos.length > 0) && (
                      <button
                        type="button"
                        onClick={() => openPayingEgresoModal(eg)}
                        className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 border ${
                          pay.saldoPendiente > 0.01
                            ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                            : 'bg-white border-[#D8D1C7] text-[#49403A] hover:bg-[#FAF8F5]'
                        }`}
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span>{pay.saldoPendiente > 0.01 ? 'Abonar' : 'Pagos'}</span>
                      </button>
                    )}
                    {eg.rowNumber && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditEgreso(eg)}
                          title={`Editar egreso ${eg.concepto}`}
                          aria-label={`Editar egreso ${eg.concepto}`}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#6E6259] hover:text-[var(--theme-primary)] hover:bg-[var(--theme-tint)]"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => confirmDeleteEgreso(eg)}
                          title={`Eliminar egreso ${eg.concepto}`}
                          aria-label={`Eliminar egreso ${eg.concepto}`}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#8C7E73] hover:text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Modal: Edit Egreso */}
      {editingEgreso && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <form
            onSubmit={handleSaveEditEgreso}
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-[#E7E3DC] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#EFECE6]">
              <h3 className="text-lg font-bold text-[#1F1A17]">Editar egreso</h3>
              <button
                type="button"
                onClick={() => setEditingEgreso(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#6E6259] hover:bg-[#F5F2EC]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#6E6259] mb-1">Fecha *</label>
                  <input
                    type="date"
                    required
                    value={editFecha}
                    onChange={(e) => setEditFecha(e.target.value)}
                    className="w-full h-11 rounded-xl border border-[#D8D1C7] px-3 text-sm text-[#1F1A17]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6E6259] mb-1">Categoría *</label>
                  <select
                    value={editCategoria}
                    onChange={(e) => setEditCategoria(e.target.value)}
                    className="w-full h-11 rounded-xl border border-[#D8D1C7] bg-white px-3 text-sm text-[#1F1A17]"
                  >
                    {CATEGORIAS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E6259] mb-1">Concepto *</label>
                <input
                  type="text"
                  required
                  value={editConcepto}
                  onChange={(e) => setEditConcepto(e.target.value)}
                  className="w-full h-11 rounded-xl border border-[#D8D1C7] px-3.5 text-sm text-[#1F1A17]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E6259] mb-1">Monto ($) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={editMonto}
                  onChange={(e) => setEditMonto(e.target.value)}
                  className="w-full h-11 rounded-xl border border-[#D8D1C7] px-3.5 text-sm font-mono text-[#1F1A17]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#6E6259] mb-1">
                    Estado de pago
                  </label>
                  <select
                    value={editEstadoPago}
                    onChange={(e) => setEditEstadoPago(e.target.value as EstadoPago)}
                    className="w-full h-11 rounded-xl border border-[#D8D1C7] bg-white px-3 text-sm text-[#1F1A17]"
                  >
                    <option value="Pagado">Pagado</option>
                    <option value="Parcial">Parcial</option>
                    <option value="Pendiente">Pendiente</option>
                  </select>
                </div>
                {editEstadoPago !== 'Pendiente' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#6E6259] mb-1">
                      Método
                    </label>
                    <select
                      value={editMetodoPago === 'Crédito' ? 'Efectivo' : editMetodoPago}
                      onChange={(e) => setEditMetodoPago(e.target.value as MetodoPago)}
                      className="w-full h-11 rounded-xl border border-[#D8D1C7] bg-white px-3 text-sm text-[#1F1A17]"
                    >
                      <option value="Efectivo">Efectivo</option>
                      <option value="Transferencia">Transferencia</option>
                      <option value="Tarjeta">Tarjeta</option>
                    </select>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E6259] mb-1">Notas</label>
                <input
                  type="text"
                  value={editNotas}
                  onChange={(e) => setEditNotas(e.target.value)}
                  className="w-full h-11 rounded-xl border border-[#D8D1C7] px-3.5 text-sm text-[#1F1A17]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6E6259] mb-1">
                  Enviar a jornada (opcional)
                </label>
                <select
                  value={editJornadaId}
                  onChange={(e) => setEditJornadaId(e.target.value)}
                  className="w-full h-11 rounded-xl border border-[#D8D1C7] bg-white px-3 text-sm text-[#1F1A17]"
                >
                  <option value="">Egreso general (resta en egresos)</option>
                  {dataset.jornadas.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.nombre} · {j.estado} ({formatDateShort(j.fecha)})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="px-6 py-4 bg-[#FAF8F5] border-t border-[#EFECE6] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingEgreso(null)}
                className="min-h-[42px] px-4 rounded-xl border border-[#D8D1C7] bg-white text-xs font-semibold text-[#49403A]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 rounded-xl bg-[var(--theme-primary)] text-xs font-bold text-white"
              >
                Guardar cambios
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Abonos / Pagos del gasto */}
      {payingEgreso && (() => {
        const pay = getEgresoPaymentSummary(payingEgreso);
        return (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
            <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-[#E7E3DC] shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between px-6 py-4 border-b border-[#EFECE6]">
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-[#1F1A17] truncate">
                    Pagos y abonos del gasto
                  </h3>
                  <p className="text-xs text-[#6E6259] truncate">
                    {payingEgreso.concepto} · {formatDateShort(payingEgreso.fecha)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPayingEgresoId(null)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#6E6259] hover:bg-[#F5F2EC]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-4">
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#FAF8F5] border border-[#E7E3DC] p-3 text-center tabular-nums">
                  <div>
                    <p className="text-[11px] text-[#6E6259]">Total</p>
                    <p className="text-sm font-bold text-[#1F1A17]">
                      {formatCurrency(payingEgreso.monto)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#6E6259]">Pagado</p>
                    <p className="text-sm font-bold text-emerald-700">
                      {formatCurrency(pay.montoPagado)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#6E6259]">Por pagar</p>
                    <p
                      className={`text-sm font-bold ${
                        pay.saldoPendiente > 0.01 ? 'text-[#B91C1C]' : 'text-emerald-700'
                      }`}
                    >
                      {formatCurrency(pay.saldoPendiente)}
                    </p>
                  </div>
                </div>

                {pay.saldoPendiente > 0.01 && (
                  <form
                    onSubmit={(ev) => handleSaveAbonoEgreso(ev, false)}
                    className="rounded-xl border border-[#E7E3DC] p-4 space-y-3 bg-white"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1F1A17]">
                        Registrar abono o pago
                      </span>
                      <button
                        type="button"
                        onClick={(ev) => handleSaveAbonoEgreso(ev, true)}
                        className="text-xs font-bold text-emerald-700 hover:underline"
                      >
                        Liquidar total ({formatCurrency(pay.saldoPendiente)})
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                          Monto ($) *
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max={pay.saldoPendiente}
                          required
                          value={abonoMonto}
                          onChange={(e) => setAbonoMonto(e.target.value)}
                          className="w-full h-10 rounded-xl border border-[#D8D1C7] px-3 text-sm font-mono font-bold text-[#1F1A17]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                          Método
                        </label>
                        <select
                          value={abonoMetodo === 'Crédito' ? 'Efectivo' : abonoMetodo}
                          onChange={(e) => setAbonoMetodo(e.target.value as MetodoPago)}
                          className="w-full h-10 rounded-xl border border-[#D8D1C7] bg-white px-2.5 text-xs font-semibold text-[#1F1A17]"
                        >
                          <option value="Efectivo">Efectivo</option>
                          <option value="Transferencia">Transferencia</option>
                          <option value="Tarjeta">Tarjeta</option>
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                          Fecha
                        </label>
                        <input
                          type="date"
                          value={abonoFecha}
                          onChange={(e) => setAbonoFecha(e.target.value)}
                          className="w-full h-10 rounded-xl border border-[#D8D1C7] px-3 text-xs text-[#1F1A17]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                          Nota (opcional)
                        </label>
                        <input
                          type="text"
                          value={abonoNota}
                          onChange={(e) => setAbonoNota(e.target.value)}
                          placeholder="Referencia, recibo..."
                          className="w-full h-10 rounded-xl border border-[#D8D1C7] px-3 text-xs text-[#1F1A17]"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="w-full min-h-[42px] rounded-xl bg-[var(--theme-primary)] text-xs font-bold text-white hover:bg-[var(--theme-primary-hover)]"
                    >
                      Guardar abono
                    </button>
                  </form>
                )}

                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-[#6E6259]">
                    Historial de abonos ({pay.abonos.length})
                  </h4>
                  {pay.abonos.length === 0 ? (
                    <p className="text-xs text-[#8C7E73]">
                      Aún no hay abonos registrados para este gasto.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#EFECE6] rounded-xl border border-[#E7E3DC] overflow-hidden">
                      {pay.abonos.map((ab) => (
                        <div
                          key={ab.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs bg-white"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[#1F1A17]">
                              {formatDateShort(ab.fecha)} · {ab.metodoPago}
                            </p>
                            {ab.notas && (
                              <p className="text-[11px] text-[#6E6259] truncate">{ab.notas}</p>
                            )}
                          </div>
                          <span className="font-mono font-bold text-emerald-700 tabular-nums shrink-0">
                            {formatCurrency(ab.monto)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="px-6 py-3.5 bg-[#FAF8F5] border-t border-[#EFECE6] flex justify-end">
                <button
                  type="button"
                  onClick={() => setPayingEgresoId(null)}
                  className="min-h-[40px] px-4 rounded-xl border border-[#D8D1C7] bg-white text-xs font-semibold text-[#49403A]"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
