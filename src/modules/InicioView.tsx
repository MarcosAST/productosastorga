import React, { useMemo, useState } from 'react';
import {
  ShoppingBag,
  Users,
  UserPlus,
  Package,
  TrendingUp,
  Receipt,
  Wallet,
  BarChart3,
  ArrowRight,
  RefreshCw,
  Palette,
  Truck,
  AlertTriangle,
  Calculator,
  Calendar,
  LayoutTemplate,
} from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { AppModule, BusinessDataset } from '../types/business';
import {
  formatCurrency,
  formatMonthLabel,
  formatNumber,
  getClientInactivityInfo,
  getCurrentMonthISO,
  getTodayISO,
} from '../utils/formatters';
import {
  computeIncomeSummaryForPeriod,
  getGeneralEgresos,
} from '../utils/incomeConsolidation';
import {
  computeEgresosSaldoPendiente,
  getTicketPaymentSummary,
} from '../utils/paymentHelpers';

interface InicioViewProps {
  dataset: BusinessDataset;
  logoUrl: string;
  spreadsheetTitle?: string;
  onNavigate: (module: AppModule) => void;
  onOpenInactiveClients?: () => void;
  onOpenSheetSetup: () => void;
  onOpenAppearance: () => void;
  onRefreshData: () => void;
  isRefreshing: boolean;
}

const MENU_ITEMS: {
  id: AppModule;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}[] = [
  {
    id: 'nuevo-pedido',
    title: 'Nuevo pedido y ticket',
    description: 'Genera folios consecutivos, asigna a jornada o venta directa',
    icon: ShoppingBag,
    accent: 'bg-[#4A2511] text-white',
  },
  {
    id: 'jornadas',
    title: 'Jornadas e inventario',
    description: 'Abre jornadas con inventario cargado y actualiza al finalizar',
    icon: Truck,
    accent: 'bg-[#FAF6F0] text-[#4A2511]',
  },
  {
    id: 'clientes',
    title: 'Clientes e historial',
    description: 'Consulta clientes por ruta y todos sus tickets',
    icon: Users,
    accent: 'bg-[#FAF6F0] text-[#4A2511]',
  },
  {
    id: 'agregar-cliente',
    title: 'Agregar clientes',
    description: 'Registra clientes nuevos y asigna o crea rutas',
    icon: UserPlus,
    accent: 'bg-[#FAF6F0] text-[#4A2511]',
  },
  {
    id: 'catalogo',
    title: 'Catálogo e inventario',
    description: 'Precios, inventario general, piezas vendidas y Top 10',
    icon: Package,
    accent: 'bg-[#FAF6F0] text-[#4A2511]',
  },
  {
    id: 'ingresos',
    title: 'Ingresos y otros conceptos',
    description: 'Jornadas consolidadas, ventas directas por ruta y otros ingresos',
    icon: TrendingUp,
    accent: 'bg-[#FAF6F0] text-[#4A2511]',
  },
  {
    id: 'egresos',
    title: 'Egresos y gastos',
    description: 'Materia prima, gasolina, insumos y conceptos reutilizables',
    icon: Receipt,
    accent: 'bg-[#FAF6F0] text-[#4A2511]',
  },
  {
    id: 'finanzas',
    title: 'Finanzas y sueldos',
    description: 'Utilidad preliminar, sueldos, fondo base y cierre mensual',
    icon: Wallet,
    accent: 'bg-[#FAF6F0] text-[#4A2511]',
  },
  {
    id: 'costos',
    title: 'Costos por producto',
    description: 'Calcula materiales, gas, tiempo de elaboración y mano de obra',
    icon: Calculator,
    accent: 'bg-[#FAF6F0] text-[#4A2511]',
  },
  {
    id: 'plantilla-nota',
    title: 'Diseño de nota 58mm',
    description: 'Personaliza tipo y tamaño de letra, imagen, textos fijos y acomodo base',
    icon: LayoutTemplate,
    accent: 'bg-[#FAF6F0] text-[#4A2511]',
  },
  {
    id: 'reportes',
    title: 'Reportes y gráficas',
    description: 'Estado de resultados, tablas y constructor de gráficas propias',
    icon: BarChart3,
    accent: 'bg-[#FAF6F0] text-[#4A2511]',
  },
];

export const InicioView: React.FC<InicioViewProps> = ({
  dataset,
  logoUrl,
  spreadsheetTitle,
  onNavigate,
  onOpenInactiveClients,
  onOpenSheetSetup,
  onOpenAppearance,
  onRefreshData,
  isRefreshing,
}) => {
  const [periodMode, setPeriodMode] = useState<'mes' | 'todos'>('mes');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthISO());
  const todayISO = getTodayISO();

  const activeMonthPrefix = periodMode === 'mes' ? selectedMonth : undefined;

  const incomeSummary = useMemo(
    () => computeIncomeSummaryForPeriod(dataset, activeMonthPrefix),
    [dataset, activeMonthPrefix]
  );
  const ingresosPeriodo = incomeSummary.totalIngresos;
  const egresosPeriodo = useMemo(
    () =>
      getGeneralEgresos(dataset, activeMonthPrefix).reduce(
        (acc, e) => acc + e.monto,
        0
      ),
    [dataset, activeMonthPrefix]
  );
  const sueldosPeriodo = useMemo(
    () =>
      dataset.sueldos
        .filter((s) => !activeMonthPrefix || s.fecha.startsWith(activeMonthPrefix))
        .reduce((acc, s) => acc + s.monto, 0),
    [dataset.sueldos, activeMonthPrefix]
  );
  const fondoBase = useMemo(() => {
    if (periodMode === 'mes') {
      return dataset.finanzasMensuales.find((f) => f.mes === selectedMonth)?.fondoBase ?? 0;
    }
    const ordered = [...dataset.finanzasMensuales]
      .filter((f) => Boolean(f.mes))
      .sort((a, b) => a.mes.localeCompare(b.mes));
    return ordered[0]?.fondoBase ?? 0;
  }, [dataset.finanzasMensuales, periodMode, selectedMonth]);

  // Solo se restan egresos para la utilidad; los sueldos se muestran separados porque salen de la utilidad
  const utilidadNeta = ingresosPeriodo - egresosPeriodo;
  // El fondo total actual sí descuenta también los sueldos pagados
  const fondoTotal = fondoBase + ingresosPeriodo - egresosPeriodo - sueldosPeriodo;
  const periodLabel =
    periodMode === 'mes' ? formatMonthLabel(selectedMonth) : 'Todos los meses';
  const porCobrar = dataset.tickets.reduce(
    (acc, t) => {
      const pay = getTicketPaymentSummary(t);
      if (pay.saldoPendiente > 0.01) {
        return { total: acc.total + pay.saldoPendiente, count: acc.count + 1 };
      }
      return acc;
    },
    { total: 0, count: 0 }
  );
  const porPagar = computeEgresosSaldoPendiente(dataset.egresos || []);
  const clientesSinCompra15 = dataset.clientes
    .map((cliente) => ({
      cliente,
      info: getClientInactivityInfo(cliente, dataset.tickets, todayISO),
    }))
    .filter((entry) => entry.info.isInactiveOver15Days)
    .sort(
      (a, b) =>
        (b.info.daysSinceLastPurchase ?? 0) - (a.info.daysSinceLastPurchase ?? 0)
    );

  return (
    <div className="space-y-8">
      {/* Hero brand panel */}
      <section className="rounded-2xl bg-white border border-[#E7E3DC] p-5 sm:p-7">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="w-40 sm:w-44 shrink-0 rounded-2xl bg-[#FFFCF7] border border-[#EFECE6] p-2.5 flex items-center justify-center">
              <img
                src={logoUrl}
                alt="Logotipo Productos Astorga"
                referrerPolicy="no-referrer"
                className="w-full h-auto max-h-32 object-contain"
              />
            </div>
            <div>
              <p className="text-xs font-medium text-[#8C7E73]">
                Panel de control · {periodLabel}
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#1F1A17] mt-1">
                Productos Astorga
              </h1>
              <p className="text-sm text-[#6E6259] mt-1 max-w-xl">
                Administración de dulces típicos, control de rutas, emisión de tickets y cierre financiero conectado en tiempo real a Google Sheets.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6E6259]">
                {spreadsheetTitle && (
                  <>
                    <span>
                      Base activa:{' '}
                      <strong className="text-[var(--theme-primary)]">{spreadsheetTitle}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={onOpenSheetSetup}
                      className="font-semibold text-[var(--theme-accent)] hover:underline"
                    >
                      Cambiar hoja
                    </button>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <button
                  type="button"
                  onClick={onOpenAppearance}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--theme-primary)] hover:underline"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>Cambiar logo y colores</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onRefreshData}
              disabled={isRefreshing}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#D8D1C7] bg-white px-4 py-2 text-sm font-semibold text-[#49403A] hover:bg-[#FAF8F5] transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Sincronizar</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('nuevo-pedido')}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[var(--theme-primary)] px-5 py-2 text-sm font-semibold text-white hover:bg-[var(--theme-primary-hover)] transition-colors whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Nuevo pedido</span>
            </button>
          </div>
        </div>

        {/* Period selector + 5-column summary strip (Egresos and Sueldos separated) */}
        <div className="mt-6 pt-5 border-t border-[#EFECE6] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#6E6259]">
              <Calendar className="w-4 h-4 text-[var(--theme-primary)] shrink-0" />
              <span>
                {periodMode === 'mes'
                  ? `Resumen de ${formatMonthLabel(selectedMonth)}`
                  : 'Resumen histórico · Todos los meses'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Periodo de ingresos y egresos"
                className="inline-flex items-center p-1 rounded-xl bg-[#EFECE6]"
              >
                <button
                  type="button"
                  onClick={() => setPeriodMode('mes')}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                    periodMode === 'mes'
                      ? 'bg-white text-[#1F1A17] shadow-xs'
                      : 'text-[#6E6259] hover:text-[#1F1A17]'
                  }`}
                >
                  Por mes
                </button>
                <button
                  type="button"
                  onClick={() => setPeriodMode('todos')}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                    periodMode === 'todos'
                      ? 'bg-white text-[#1F1A17] shadow-xs'
                      : 'text-[#6E6259] hover:text-[#1F1A17]'
                  }`}
                >
                  Todos los meses
                </button>
              </div>

              {periodMode === 'mes' && (
                <input
                  type="month"
                  aria-label="Seleccionar mes"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value || getCurrentMonthISO())}
                  className="h-10 rounded-xl border border-[#D8D1C7] bg-white px-3 text-xs font-semibold text-[#1F1A17] focus:outline-none focus:border-[var(--theme-primary)]"
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            <div>
              <p className="text-xs font-medium text-[#6E6259]">
                {periodMode === 'mes' ? 'Ingresos del mes' : 'Ingresos totales'}
              </p>
              <p className="text-xl sm:text-2xl font-bold text-[#1F1A17] tabular-nums mt-1">
                {formatCurrency(ingresosPeriodo)}
              </p>
              <p className="text-xs text-[#8C7E73] mt-0.5 tabular-nums">
                {incomeSummary.countJornadas} jor. · {incomeSummary.countTicketsDirectos} dir. · {incomeSummary.countOtros} otros
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-[#6E6259]">
                {periodMode === 'mes' ? 'Egresos del mes' : 'Egresos totales'}
              </p>
              <p className="text-xl sm:text-2xl font-bold text-[#B91C1C] tabular-nums mt-1">
                {formatCurrency(egresosPeriodo)}
              </p>
              <p className="text-xs text-[#8C7E73] mt-0.5">Gastos operativos (restan)</p>
            </div>
            <div>
              <p className="text-xs font-medium text-[#6E6259]">Utilidad neta</p>
              <p
                className={`text-xl sm:text-2xl font-bold tabular-nums mt-1 ${
                  utilidadNeta >= 0 ? 'text-emerald-700' : 'text-[#B91C1C]'
                }`}
              >
                {formatCurrency(utilidadNeta)}
              </p>
              <p className="text-xs text-[#8C7E73] mt-0.5">Ingresos − Egresos</p>
            </div>
            <div>
              <p className="text-xs font-medium text-[#6E6259]">Fondo total actual</p>
              <p className="text-xl sm:text-2xl font-bold text-[#4A2511] tabular-nums mt-1">
                {formatCurrency(fondoTotal)}
              </p>
              <p className="text-xs text-[#8C7E73] mt-0.5 tabular-nums">
                Base {formatCurrency(fondoBase)} (+Ing −Egr −Sue)
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-xl bg-[#FAF8F5] border border-[#EFECE6] px-3.5 py-2.5">
              <p className="text-xs font-medium text-[#6E6259]">Sueldos (separado)</p>
              <p className="text-xl sm:text-2xl font-bold text-[var(--theme-accent)] tabular-nums mt-0.5">
                {formatCurrency(sueldosPeriodo)}
              </p>
              <p className="text-[11px] text-[#8C7E73] mt-0.5">
                Salen de utilidad (no restan)
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Visual alert for clients with > 15 days without purchase */}
      {clientesSinCompra15.length > 0 && (
        <section className="rounded-2xl bg-amber-50 border border-amber-200 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5 text-amber-800" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-amber-950">
                Aviso: {clientesSinCompra15.length}{' '}
                {clientesSinCompra15.length === 1
                  ? 'cliente lleva más de 15 días sin comprar'
                  : 'clientes llevan más de 15 días sin comprar'}
              </h2>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {clientesSinCompra15.slice(0, 4).map(({ cliente, info }) => (
                  <span
                    key={cliente.id}
                    className="inline-flex items-center gap-1 rounded-lg bg-white border border-amber-200 px-2.5 py-1 text-xs font-semibold text-amber-900"
                  >
                    <span className="truncate max-w-[160px]">{cliente.nombre}</span>
                    <span className="text-amber-700 font-bold tabular-nums">
                      · {info.daysSinceLastPurchase} días
                    </span>
                  </span>
                ))}
                {clientesSinCompra15.length > 4 && (
                  <span className="inline-flex items-center rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">
                    +{clientesSinCompra15.length - 4} más
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onOpenInactiveClients ? onOpenInactiveClients() : onNavigate('clientes')
            }
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-700 px-4 py-2 text-xs font-bold text-white hover:bg-amber-800 shrink-0 self-start md:self-auto"
          >
            <span>Ver clientes (&gt;15 días)</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* Quick access modules */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h2 className="text-lg font-bold text-[#1F1A17]">Módulos de operación</h2>
          <p className="text-xs text-[#6E6259] tabular-nums">
            {dataset.productos.length} productos (
            {formatNumber(dataset.productos.reduce((s, p) => s + (p.inventario || 0), 0))} pzas en stock) ·{' '}
            {dataset.jornadas.filter((j) => j.estado === 'Abierta').length} jornadas abiertas ·{' '}
            {porCobrar.count > 0 ? (
              <button
                type="button"
                onClick={() => onNavigate('clientes')}
                className="font-bold text-[#B91C1C] hover:underline"
              >
                Por cobrar: {formatCurrency(porCobrar.total)} ({porCobrar.count})
              </button>
            ) : (
              <span className="text-emerald-700 font-semibold">Sin saldos por cobrar</span>
            )}
            {porPagar.pendientesCount > 0 && (
              <>
                {' · '}
                <button
                  type="button"
                  onClick={() => onNavigate('egresos')}
                  className="font-bold text-amber-800 hover:underline"
                >
                  Por pagar: {formatCurrency(porPagar.saldoPendiente)} ({porPagar.pendientesCount})
                </button>
              </>
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {MENU_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className="group text-left rounded-2xl bg-white border border-[#E7E3DC] p-5 hover:border-[#4A2511]/40 transition-colors flex flex-col justify-between gap-4 min-h-[140px]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${item.accent}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#9E9187] group-hover:text-[#4A2511] group-hover:translate-x-0.5 transition-all" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#1F1A17]">{item.title}</h3>
                  <p className="text-xs text-[#6E6259] mt-1 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
