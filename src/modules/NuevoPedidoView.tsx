import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  Minus,
  Trash2,
  Search,
  ShoppingCart,
  CheckCircle2,
  MapPin,
  Printer,
  X,
  RotateCcw,
  Eye,
  Edit2,
  Receipt,
  Truck,
  MessageCircle,
  Download,
  Wallet,
  BookmarkCheck,
  ListFilter,
  Gift,
  Undo2,
  RefreshCw,
  Percent,
  History,
  ChevronDown,
  ChevronUp,
  Copy,
  Bluetooth,
  Loader2,
} from 'lucide-react';
import {
  BusinessDataset,
  DescuentoTipo,
  EstadoPago,
  MetodoPago,
  Producto,
  Ticket,
  TicketAbono,
  TicketItem,
  TicketItemTipo,
  TipoVenta,
} from '../types/business';
import {
  formatCurrency,
  formatDateShort,
  formatNumber,
  generateNextFolio,
  getTodayISO,
  normalizeText,
} from '../utils/formatters';
import { getTicketPaymentSummary, roundMoney } from '../utils/paymentHelpers';
import {
  computeTicketItemPricing,
  computeTicketTotals,
  getTicketItemBadgeLabel,
  getTicketItemTipo,
  getTicketJornadaSoldDelta,
  getTicketSummary,
  normalizeTicketItem,
} from '../utils/ticketAdjustments';
import {
  buildWhatsAppTicketUrl,
  BUSINESS_BRANDING,
  downloadTicketReceiptPng,
  resolveLogoDataUrl,
  shareThermal58mmPng,
} from '../utils/ticketShare';
import {
  disconnectBluetoothPrinter,
  getConnectedBluetoothPrinterName,
  isAppleWebKitOrSafari,
  isBluetoothPrintSupported,
  printTicketBluetooth,
  subscribeBluetoothPrinterState,
} from '../utils/bluetoothPrinter';
import { DEFAULT_LOGO_PATH, THERMAL_LOGO_PATH } from '../utils/themeManager';
import { PendingMutation } from '../components/ConfirmMutationModal';

const CLIENT_PRODUCTS_STORAGE_KEY = 'astorga_client_products_v1';

function loadClientProductsMemory(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(CLIENT_PRODUCTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveClientProductsMemory(data: Record<string, string[]>): void {
  try {
    localStorage.setItem(CLIENT_PRODUCTS_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

interface NuevoPedidoViewProps {
  dataset: BusinessDataset;
  logoUrl?: string;
  ticketsTabName: string;
  rutasTabName: string;
  preselectedJornadaId?: string;
  preselectedClienteId?: string;
  onClearPreselectedJornada?: () => void;
  onRequestMutation: (mutation: PendingMutation) => void;
  onCreateRuta: (nombre: string, descripcion: string) => Promise<void>;
  onSaveTicket: (
    draft: Omit<Ticket, 'folio' | 'detalleTexto'>,
    options?: { deductGeneralInventory?: boolean }
  ) => Promise<Ticket>;
  onViewTicket: (ticket: Ticket, editMode?: boolean) => void;
  onDeleteTicket: (ticket: Ticket) => Promise<void>;
  onNavigateToAddCliente: () => void;
  onNavigateToJornadas?: () => void;
}

export const NuevoPedidoView: React.FC<NuevoPedidoViewProps> = ({
  dataset,
  logoUrl,
  ticketsTabName,
  rutasTabName,
  preselectedJornadaId,
  preselectedClienteId,
  onClearPreselectedJornada,
  onRequestMutation,
  onCreateRuta,
  onSaveTicket,
  onViewTicket,
  onDeleteTicket,
  onNavigateToAddCliente,
  onNavigateToJornadas,
}) => {
  const [viewMode, setViewMode] = useState<'crear' | 'tickets'>('crear');
  const [ticketSearch, setTicketSearch] = useState('');
  const [fecha, setFecha] = useState(getTodayISO());
  const [selectedRuta, setSelectedRuta] = useState(dataset.rutas[0]?.nombre || '');
  const [selectedClienteId, setSelectedClienteId] = useState('');
  const [mostrarClienteEnTicket, setMostrarClienteEnTicket] = useState(true);
  const [selectedJornadaId, setSelectedJornadaId] = useState('');
  const [deductGeneralStock, setDeductGeneralStock] = useState(true);
  const [tipoVenta, setTipoVenta] = useState<TipoVenta>('Mayoreo');
  const [searchProduct, setSearchProduct] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [customPrices, setCustomPrices] = useState<Record<string, string>>({});
  const [adjustmentLines, setAdjustmentLines] = useState<TicketItem[]>([]);
  const [adjMode, setAdjMode] = useState<'Cortesía' | 'Devolución' | 'Cambio' | null>(null);
  const [adjProductId, setAdjProductId] = useState('');
  const [adjQty, setAdjQty] = useState('1');
  const [adjUnitPrice, setAdjUnitPrice] = useState('');
  const [adjRegresarInv, setAdjRegresarInv] = useState(true);
  const [adjMotivo, setAdjMotivo] = useState('');
  const [cambioRecibidos, setCambioRecibidos] = useState<
    Array<{
      productoId: string;
      productoNombre: string;
      cantidad: number;
      valorUnitario: number;
      regresarInventario: boolean;
    }>
  >([]);
  const [cambioEntregados, setCambioEntregados] = useState<
    Array<{
      productoId: string;
      productoNombre: string;
      cantidad: number;
      valorUnitario: number;
    }>
  >([]);
  const [cambioRecProductId, setCambioRecProductId] = useState('');
  const [cambioRecQty, setCambioRecQty] = useState('1');
  const [cambioRecPrice, setCambioRecPrice] = useState('');
  const [cambioRecApta, setCambioRecApta] = useState(false);
  const [cambioEntProductId, setCambioEntProductId] = useState('');
  const [cambioEntQty, setCambioEntQty] = useState('1');
  const [cambioEntPrice, setCambioEntPrice] = useState('');

  const [showDiscountForm, setShowDiscountForm] = useState(false);
  const [descuentoTipo, setDescuentoTipo] = useState<DescuentoTipo>('monto');
  const [descuentoValor, setDescuentoValor] = useState('');
  const [descuentoMotivo, setDescuentoMotivo] = useState('');

  const [paymentMode, setPaymentMode] = useState<'Pagado' | 'Parcial' | 'Crédito'>('Pagado');
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('Efectivo');
  const [abonoInicial, setAbonoInicial] = useState('');
  const [lastSavedTicket, setLastSavedTicket] = useState<Ticket | null>(null);
  const [btPrinterName, setBtPrinterName] = useState<string | null>(() =>
    getConnectedBluetoothPrinterName()
  );
  const [isPrintingBt, setIsPrintingBt] = useState(false);
  const [showSafariBtHelper, setShowSafariBtHelper] = useState(false);
  const [btFeedback, setBtFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(
    null
  );

  useEffect(() => {
    return subscribeBluetoothPrinterState(setBtPrinterName);
  }, []);

  // Per-client remembered products & inline catalog picker
  const [clientProductsMem, setClientProductsMem] = useState<Record<string, string[]>>(() =>
    loadClientProductsMemory()
  );
  const [extraProductIds, setExtraProductIds] = useState<string[]>([]);
  const [showExtraPicker, setShowExtraPicker] = useState(false);
  const [extraSearch, setExtraSearch] = useState('');
  const [showFullCatalogOverride, setShowFullCatalogOverride] = useState(false);
  const [showClientRecentTickets, setShowClientRecentTickets] = useState(true);
  const [showAllClientTickets, setShowAllClientTickets] = useState(false);

  useEffect(() => {
    setExtraProductIds([]);
    setShowExtraPicker(false);
    setExtraSearch('');
    setShowFullCatalogOverride(false);
    setShowAllClientTickets(false);
  }, [selectedClienteId]);

  useEffect(() => {
    if (!preselectedJornadaId) return;
    const j = dataset.jornadas.find((item) => item.id === preselectedJornadaId);
    if (j) {
      setViewMode('crear');
      setSelectedJornadaId(j.id);
      if (j.ruta) {
        setSelectedRuta(j.ruta);
        setSelectedClienteId(preselectedClienteId || '');
      } else if (preselectedClienteId) {
        setSelectedClienteId(preselectedClienteId);
      }
      if (j.fecha) setFecha(j.fecha);
    }
    onClearPreselectedJornada?.();
  }, [preselectedJornadaId, preselectedClienteId, dataset.jornadas, onClearPreselectedJornada]);

  // Inline create route state
  const [showNewRouteForm, setShowNewRouteForm] = useState(false);
  const [newRouteName, setNewRouteName] = useState('');
  const [newRouteDesc, setNewRouteDesc] = useState('');

  const filteredTicketList = useMemo(() => {
    const q = normalizeText(ticketSearch);
    return [...dataset.tickets]
      .filter((t) => {
        if (!q) return true;
        return (
          normalizeText(t.folio).includes(q) ||
          normalizeText(t.clienteNombre).includes(q) ||
          normalizeText(t.ruta).includes(q) ||
          normalizeText(t.detalleTexto).includes(q)
        );
      })
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.folio.localeCompare(a.folio));
  }, [dataset.tickets, ticketSearch]);

  const confirmDeleteTicket = (ticket: Ticket) => {
    onRequestMutation({
      title: `Eliminar ticket ${ticket.folio}`,
      description:
        'Esta acción eliminará permanentemente la fila del ticket en Google Sheets.',
      sheetTab: ticketsTabName,
      details: [
        { label: 'Folio', value: ticket.folio },
        { label: 'Cliente', value: ticket.clienteNombre },
        { label: 'Fecha', value: formatDateShort(ticket.fecha) },
        { label: 'Importe', value: formatCurrency(ticket.totalImporte) },
      ],
      confirmLabel: 'Eliminar ticket',
      onConfirm: async () => {
        await onDeleteTicket(ticket);
        if (lastSavedTicket?.folio === ticket.folio) {
          setLastSavedTicket(null);
        }
      },
    });
  };

  const filteredClientes = useMemo(() => {
    if (!selectedRuta) return [];
    return dataset.clientes.filter(
      (c) => normalizeText(c.ruta) === normalizeText(selectedRuta)
    );
  }, [dataset.clientes, selectedRuta]);

  const activeClient = useMemo(
    () => filteredClientes.find((c) => c.id === selectedClienteId) || null,
    [filteredClientes, selectedClienteId]
  );

  const selectedJornada = useMemo(
    () => dataset.jornadas.find((j) => j.id === selectedJornadaId) || null,
    [dataset.jornadas, selectedJornadaId]
  );

  const openJornadas = useMemo(
    () => dataset.jornadas.filter((j) => j.estado === 'Abierta'),
    [dataset.jornadas]
  );

  const closedJornadas = useMemo(
    () => dataset.jornadas.filter((j) => j.estado === 'Cerrada'),
    [dataset.jornadas]
  );

  // Remaining stock inside the selected jornada (loaded - already sold in jornada tickets)
  const jornadaRemainingMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!selectedJornada) return map;
    const folioSet = new Set(selectedJornada.ticketFolios);
    const linkedTickets = dataset.tickets.filter(
      (t) => t.jornadaId === selectedJornada.id || folioSet.has(t.folio)
    );
    const soldById = new Map<string, number>();
    const soldByName = new Map<string, number>();
    for (const t of linkedTickets) {
      for (const it of t.items) {
        const delta = getTicketJornadaSoldDelta(it);
        if (delta === 0) continue;
        if (it.productoId) {
          soldById.set(it.productoId, (soldById.get(it.productoId) || 0) + delta);
        }
        if (it.productoNombre) {
          const n = normalizeText(it.productoNombre);
          soldByName.set(n, (soldByName.get(n) || 0) + delta);
        }
      }
    }
    for (const item of selectedJornada.inventario || []) {
      const sold =
        (item.productoId && soldById.get(item.productoId)) ||
        soldByName.get(normalizeText(item.productoNombre)) ||
        0;
      const rem = Math.max(0, item.cantidadInicial - sold);
      if (item.productoId) map.set(item.productoId, rem);
      if (item.productoNombre) map.set(normalizeText(item.productoNombre), rem);
    }
    return map;
  }, [selectedJornada, dataset.tickets]);

  const activeProducts = useMemo(
    () => dataset.productos.filter((p) => p.activo),
    [dataset.productos]
  );

  const clientRecentTickets = useMemo(() => {
    if (!activeClient) return [];
    const normClientName = normalizeText(activeClient.nombre);
    return dataset.tickets
      .filter(
        (t) =>
          (activeClient.id && t.clienteId === activeClient.id) ||
          normalizeText(t.clienteNombre) === normClientName
      )
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.folio.localeCompare(a.folio));
  }, [activeClient, dataset.tickets]);

  const clientPendingDebt = useMemo(
    () =>
      clientRecentTickets.reduce(
        (sum, t) => sum + getTicketPaymentSummary(t).saldoPendiente,
        0
      ),
    [clientRecentTickets]
  );

  // Habitual/remembered product IDs for activeClient (localStorage memory + historical tickets)
  const rememberedClientProductIds = useMemo(() => {
    if (!activeClient) return [];
    const activeIdSet = new Set(activeProducts.map((p) => p.id));
    const nameToProdId = new Map<string, string>();
    activeProducts.forEach((p) => nameToProdId.set(normalizeText(p.nombre), p.id));

    const orderedIds: string[] = [];
    const seen = new Set<string>();
    const addId = (id?: string) => {
      if (!id || !activeIdSet.has(id) || seen.has(id)) return;
      seen.add(id);
      orderedIds.push(id);
    };

    const idKey = `id:${activeClient.id}`;
    const nameKey = `name:${normalizeText(activeClient.nombre)}`;
    (clientProductsMem[idKey] || []).forEach(addId);
    (clientProductsMem[nameKey] || []).forEach(addId);

    const clientTickets = dataset.tickets.filter(
      (t) =>
        (activeClient.id && t.clienteId === activeClient.id) ||
        normalizeText(t.clienteNombre) === normalizeText(activeClient.nombre)
    );
    for (const t of clientTickets) {
      for (const it of t.items) {
        if (it.productoId && activeIdSet.has(it.productoId)) {
          addId(it.productoId);
        } else if (it.productoNombre) {
          addId(nameToProdId.get(normalizeText(it.productoNombre)));
        }
      }
    }

    return orderedIds;
  }, [activeClient, activeProducts, clientProductsMem, dataset.tickets]);

  const clientScopedProductIdSet = useMemo(() => {
    const set = new Set<string>(rememberedClientProductIds);
    extraProductIds.forEach((id) => set.add(id));
    Object.entries(cart).forEach(([id, qty]) => {
      if ((qty || 0) > 0) set.add(id);
    });
    return set;
  }, [rememberedClientProductIds, extraProductIds, cart]);

  const filteredProducts = useMemo(() => {
    const q = normalizeText(searchProduct);
    return activeProducts.filter((p) => {
      if (activeClient && !showFullCatalogOverride && !clientScopedProductIdSet.has(p.id)) {
        return false;
      }
      if (!activeClient && !showFullCatalogOverride) {
        return false;
      }
      if (!q) return true;
      return (
        normalizeText(p.nombre).includes(q) ||
        normalizeText(p.categoria).includes(q)
      );
    });
  }, [
    activeProducts,
    activeClient,
    showFullCatalogOverride,
    clientScopedProductIdSet,
    searchProduct,
  ]);

  const extraCatalogProducts = useMemo(() => {
    const q = normalizeText(extraSearch);
    return activeProducts.filter((p) => {
      if (clientScopedProductIdSet.has(p.id)) return false;
      if (!q) return true;
      return (
        normalizeText(p.nombre).includes(q) ||
        normalizeText(p.categoria).includes(q)
      );
    });
  }, [activeProducts, clientScopedProductIdSet, extraSearch]);

  const getCatalogPrice = (prod: Producto): number =>
    tipoVenta === 'Mayoreo' ? prod.precioMayoreo : prod.precioMenudeo;

  const getEffectivePrice = (prod: Producto): number => {
    const raw = customPrices[prod.id];
    if (raw !== undefined) {
      const parsed = parseFloat(raw);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    }
    return getCatalogPrice(prod);
  };

  const setProductPrice = (prodId: string, rawVal: string) => {
    setCustomPrices((prev) => ({ ...prev, [prodId]: rawVal }));
  };

  const resetProductPrice = (prodId: string) => {
    setCustomPrices((prev) => {
      const copy = { ...prev };
      delete copy[prodId];
      return copy;
    });
  };

  const cartItems: TicketItem[] = useMemo(() => {
    const list: TicketItem[] = [];
    for (const [prodId, qty] of Object.entries(cart) as [string, number][]) {
      if (qty <= 0) continue;
      const prod = dataset.productos.find((p) => p.id === prodId);
      if (!prod) continue;
      const raw = customPrices[prod.id];
      const basePrice =
        tipoVenta === 'Mayoreo' ? prod.precioMayoreo : prod.precioMenudeo;
      const precioUnitario =
        raw !== undefined
          ? Number.isFinite(parseFloat(raw)) && parseFloat(raw) >= 0
            ? parseFloat(raw)
            : 0
          : basePrice;
      list.push({
        productoId: prod.id,
        productoNombre: prod.nombre,
        cantidad: qty,
        precioUnitario,
        subtotal: roundMoney(qty * precioUnitario),
      });
    }
    for (const adj of adjustmentLines) {
      if (adj.cantidad > 0) {
        list.push(normalizeTicketItem(adj));
      }
    }
    return list;
  }, [cart, customPrices, dataset.productos, tipoVenta, adjustmentLines]);

  const ticketTotals = useMemo(
    () =>
      computeTicketTotals(cartItems, {
        descuentoTipo,
        descuentoValor: parseFloat(descuentoValor) || 0,
        descuentoMotivo,
      }),
    [cartItems, descuentoTipo, descuentoValor, descuentoMotivo]
  );

  const totalPiezas = ticketTotals.totalPiezas;
  const totalImporte = ticketTotals.totalImporte;

  const openAdjustmentForm = (mode: 'Cortesía' | 'Devolución' | 'Cambio') => {
    setAdjMode(mode);
    const defaultProdId =
      rememberedClientProductIds[0] || activeProducts[0]?.id || '';
    const secondProdId = activeProducts.find((p) => p.id !== defaultProdId)?.id || defaultProdId;
    setAdjProductId(defaultProdId);
    setAdjQty('1');
    const prod = activeProducts.find((p) => p.id === defaultProdId);
    const secondProd = activeProducts.find((p) => p.id === secondProdId);
    setAdjUnitPrice(
      mode === 'Devolución' && prod ? String(getCatalogPrice(prod)) : '0'
    );
    setAdjRegresarInv(mode === 'Devolución');
    setAdjMotivo('');
    if (mode === 'Cambio') {
      setCambioRecibidos([]);
      setCambioEntregados([]);
      setCambioRecProductId(defaultProdId);
      setCambioRecQty('1');
      setCambioRecPrice(prod ? String(getCatalogPrice(prod)) : '0');
      setCambioRecApta(false);
      setCambioEntProductId(secondProdId);
      setCambioEntQty('1');
      setCambioEntPrice(secondProd ? String(getCatalogPrice(secondProd)) : '0');
    }
  };

  const handleSelectAdjProduct = (prodId: string) => {
    setAdjProductId(prodId);
    const prod = activeProducts.find((p) => p.id === prodId);
    if (adjMode === 'Devolución' && prod) {
      setAdjUnitPrice(String(getCatalogPrice(prod)));
    }
  };

  const cambioRecibidoTotal = useMemo(
    () =>
      roundMoney(
        cambioRecibidos.reduce(
          (sum, item) => sum + item.cantidad * item.valorUnitario,
          0
        )
      ),
    [cambioRecibidos]
  );

  const cambioEntregadoTotal = useMemo(
    () =>
      roundMoney(
        cambioEntregados.reduce(
          (sum, item) => sum + item.cantidad * item.valorUnitario,
          0
        )
      ),
    [cambioEntregados]
  );

  const cambioDiff = roundMoney(cambioRecibidoTotal - cambioEntregadoTotal);
  const isCambioEquivalente =
    cambioRecibidos.length > 0 &&
    cambioEntregados.length > 0 &&
    Math.abs(cambioDiff) <= 0.01;

  const handleAddCambioRecibido = () => {
    const prod = activeProducts.find((p) => p.id === cambioRecProductId);
    if (!prod) return;
    const qty = Math.max(1, parseInt(cambioRecQty, 10) || 1);
    const unit = roundMoney(Math.max(0, parseFloat(cambioRecPrice) || 0));
    setCambioRecibidos((prev) => {
      const idx = prev.findIndex(
        (x) =>
          x.productoId === prod.id &&
          Math.abs(x.valorUnitario - unit) < 0.005 &&
          x.regresarInventario === cambioRecApta
      );
      if (idx >= 0) {
        return prev.map((x, i) =>
          i === idx ? { ...x, cantidad: x.cantidad + qty } : x
        );
      }
      return [
        ...prev,
        {
          productoId: prod.id,
          productoNombre: prod.nombre,
          cantidad: qty,
          valorUnitario: unit,
          regresarInventario: cambioRecApta,
        },
      ];
    });
    setCambioRecQty('1');
  };

  const handleAddCambioEntregado = () => {
    const prod = activeProducts.find((p) => p.id === cambioEntProductId);
    if (!prod) return;
    const qty = Math.max(1, parseInt(cambioEntQty, 10) || 1);
    const unit = roundMoney(Math.max(0, parseFloat(cambioEntPrice) || 0));
    setCambioEntregados((prev) => {
      const idx = prev.findIndex(
        (x) => x.productoId === prod.id && Math.abs(x.valorUnitario - unit) < 0.005
      );
      if (idx >= 0) {
        return prev.map((x, i) =>
          i === idx ? { ...x, cantidad: x.cantidad + qty } : x
        );
      }
      return [
        ...prev,
        {
          productoId: prod.id,
          productoNombre: prod.nombre,
          cantidad: qty,
          valorUnitario: unit,
        },
      ];
    });
    setCambioEntQty('1');
  };

  const handleMatchCambioOneToOne = () => {
    if (cambioRecibidos.length === 0) return;
    setCambioEntregados(
      cambioRecibidos.map((item) => ({
        productoId: item.productoId,
        productoNombre: item.productoNombre,
        cantidad: item.cantidad,
        valorUnitario: item.valorUnitario,
      }))
    );
  };

  const handleConfirmCambioEquivalente = () => {
    if (!isCambioEquivalente) return;
    const motivoClean = adjMotivo.trim();
    const newItems: TicketItem[] = [
      ...cambioRecibidos.map((rec) =>
        normalizeTicketItem({
          productoId: rec.productoId,
          productoNombre: rec.productoNombre,
          cantidad: rec.cantidad,
          precioUnitario: 0,
          subtotal: 0,
          tipoItem: 'Cambio',
          cambioRol: 'recibido',
          cambioValorUnitario: rec.valorUnitario,
          regresarInventario: rec.regresarInventario,
          ...(motivoClean ? { motivo: motivoClean } : {}),
        })
      ),
      ...cambioEntregados.map((ent) =>
        normalizeTicketItem({
          productoId: ent.productoId,
          productoNombre: ent.productoNombre,
          cantidad: ent.cantidad,
          precioUnitario: 0,
          subtotal: 0,
          tipoItem: 'Cambio',
          cambioRol: 'entregado',
          cambioValorUnitario: ent.valorUnitario,
          ...(motivoClean ? { motivo: motivoClean } : {}),
        })
      ),
    ];
    setAdjustmentLines((prev) => [...prev, ...newItems]);
    setCambioRecibidos([]);
    setCambioEntregados([]);
    setAdjMotivo('');
    setAdjMode(null);
  };

  const handleAddAdjustmentLine = () => {
    if (!adjMode || adjMode === 'Cambio' || !adjProductId) return;
    const prod = activeProducts.find((p) => p.id === adjProductId);
    if (!prod) return;
    const qty = Math.max(1, parseInt(adjQty, 10) || 1);
    const rawPrice =
      adjMode === 'Devolución'
        ? Math.max(0, parseFloat(adjUnitPrice) || 0)
        : 0;
    const { precioUnitario, subtotal } = computeTicketItemPricing(
      qty,
      rawPrice,
      adjMode
    );
    const newItem: TicketItem = normalizeTicketItem({
      productoId: prod.id,
      productoNombre: prod.nombre,
      cantidad: qty,
      precioUnitario,
      subtotal,
      tipoItem: adjMode,
      ...(adjMode === 'Devolución' ? { regresarInventario: adjRegresarInv } : {}),
      ...(adjMotivo.trim() ? { motivo: adjMotivo.trim() } : {}),
    });
    setAdjustmentLines((prev) => [...prev, newItem]);
    setAdjMode(null);
    setAdjMotivo('');
  };

  const removeAdjustmentLine = (index: number) => {
    setAdjustmentLines((prev) => prev.filter((_, i) => i !== index));
  };

  const estimatedNextFolio = useMemo(
    () => generateNextFolio(dataset.tickets.map((t) => t.folio), 'AST'),
    [dataset.tickets]
  );

  const updateQty = (prod: Producto, delta: number) => {
    setCart((prev) => {
      const next = Math.max(0, (prev[prod.id] || 0) + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[prod.id];
        return copy;
      }
      return { ...prev, [prod.id]: next };
    });
  };

  const setExactQty = (prodId: string, rawVal: string) => {
    const parsed = parseInt(rawVal, 10);
    setCart((prev) => {
      if (!rawVal || Number.isNaN(parsed) || parsed <= 0) {
        const copy = { ...prev };
        delete copy[prodId];
        return copy;
      }
      return { ...prev, [prodId]: parsed };
    });
  };

  const handleRouteChange = (rutaNombre: string) => {
    setSelectedRuta(rutaNombre);
    setSelectedClienteId('');
  };

  const handleConfirmNewRoute = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newRouteName.trim();
    if (!trimmed) return;

    onRequestMutation({
      title: 'Crear nueva ruta',
      description: 'Se agregará esta nueva ruta a tu hoja de cálculo y quedará seleccionada para el pedido.',
      sheetTab: rutasTabName,
      details: [
        { label: 'Nombre de ruta', value: trimmed },
        { label: 'Descripción', value: newRouteDesc.trim() || 'Sin descripción' },
      ],
      confirmLabel: 'Guardar ruta',
      onConfirm: async () => {
        await onCreateRuta(trimmed, newRouteDesc.trim());
        setSelectedRuta(trimmed);
        setSelectedClienteId('');
        setNewRouteName('');
        setNewRouteDesc('');
        setShowNewRouteForm(false);
      },
    });
  };

  const handleSelectJornada = (nextJornadaId: string) => {
    setSelectedJornadaId(nextJornadaId);
    if (nextJornadaId) {
      const j = dataset.jornadas.find((item) => item.id === nextJornadaId);
      if (j && j.ruta && !selectedClienteId) {
        const matchedRoute = dataset.rutas.find(
          (r) => normalizeText(r.nombre) === normalizeText(j.ruta)
        );
        if (matchedRoute) {
          setSelectedRuta(matchedRoute.nombre);
        }
      }
    }
  };

  const handleRepeatClientTicket = (ticket: Ticket) => {
    const nextCart: Record<string, number> = {};
    const nextPrices: Record<string, string> = {};
    const addedExtraIds: string[] = [];

    for (const item of ticket.items || []) {
      const itemTipo = getTicketItemTipo(item);
      if (itemTipo !== 'Venta' || item.cantidad <= 0) continue;
      const matchedProd =
        activeProducts.find((p) => item.productoId && p.id === item.productoId) ||
        activeProducts.find(
          (p) => normalizeText(p.nombre) === normalizeText(item.productoNombre)
        );
      if (!matchedProd) continue;

      nextCart[matchedProd.id] = (nextCart[matchedProd.id] || 0) + item.cantidad;
      addedExtraIds.push(matchedProd.id);

      const catalogPrice =
        ticket.tipoVenta === 'Mayoreo'
          ? matchedProd.precioMayoreo
          : matchedProd.precioMenudeo;
      if (
        Number.isFinite(item.precioUnitario) &&
        item.precioUnitario >= 0 &&
        Math.abs(item.precioUnitario - catalogPrice) > 0.009
      ) {
        nextPrices[matchedProd.id] = String(item.precioUnitario);
      }
    }

    setTipoVenta(ticket.tipoVenta);
    setCart(nextCart);
    setCustomPrices(nextPrices);
    setAdjustmentLines([]);
    setExtraProductIds((prev) => Array.from(new Set([...prev, ...addedExtraIds])));
  };

  const handleSubmitTicket = () => {
    if (!selectedRuta || !activeClient || cartItems.length === 0) return;

    const shouldDeductGeneral = !selectedJornadaId && deductGeneralStock;
    const total = roundMoney(totalImporte);

    let finalMetodo: MetodoPago = metodoPago === 'Crédito' ? 'Efectivo' : metodoPago;
    let estadoPago: EstadoPago = 'Pagado';
    let montoPagado = total;
    let saldoPendiente = 0;
    let abonos: TicketAbono[] = [];

    if (paymentMode === 'Crédito') {
      finalMetodo = 'Crédito';
      estadoPago = 'Pendiente';
      montoPagado = 0;
      saldoPendiente = total;
    } else if (paymentMode === 'Parcial') {
      const rawAbono = roundMoney(Math.max(0, parseFloat(abonoInicial) || 0));
      const clampedAbono = Math.min(total, rawAbono);
      if (clampedAbono >= total - 0.01) {
        estadoPago = 'Pagado';
        montoPagado = total;
        saldoPendiente = 0;
      } else if (clampedAbono <= 0) {
        estadoPago = 'Pendiente';
        montoPagado = 0;
        saldoPendiente = total;
      } else {
        estadoPago = 'Parcial';
        montoPagado = clampedAbono;
        saldoPendiente = roundMoney(total - clampedAbono);
        abonos = [
          {
            id: `abn-${Date.now()}`,
            fecha,
            monto: clampedAbono,
            metodoPago: finalMetodo,
            notas: 'Abono inicial',
          },
        ];
      }
    }

    onRequestMutation({
      title: 'Guardar ticket de venta',
      description: selectedJornada
        ? `Se guardará el ticket en Google Sheets y se asignará directamente a la jornada "${selectedJornada.nombre}".`
        : shouldDeductGeneral
        ? 'Se guardará el ticket en Google Sheets y se descontarán las piezas vendidas del inventario general.'
        : 'Se verificará el último folio en Google Sheets para asignar un folio consecutivo único y guardar el ticket.',
      sheetTab: ticketsTabName,
      details: [
        { label: 'Folio estimado', value: estimatedNextFolio },
        { label: 'Fecha', value: formatDateShort(fecha) },
        { label: 'Ruta', value: selectedRuta },
        { label: 'Cliente', value: activeClient.nombre },
        {
          label: 'Nombre en ticket',
          value: mostrarClienteEnTicket ? 'Visible' : 'Oculto',
        },
        {
          label: 'Jornada',
          value: selectedJornada ? selectedJornada.nombre : 'Sin asignar (venta directa)',
        },
        { label: 'Total piezas', value: String(totalPiezas) },
        ...(ticketTotals.descuentoMonto > 0
          ? [
              {
                label: 'Descuento aplicado',
                value: `-${formatCurrency(ticketTotals.descuentoMonto)}${
                  ticketTotals.descuentoMotivo ? ` (${ticketTotals.descuentoMotivo})` : ''
                }`,
              },
            ]
          : []),
        ...(ticketTotals.devolucionesMonto > 0
          ? [
              {
                label: 'Devoluciones',
                value: `-${formatCurrency(ticketTotals.devolucionesMonto)}`,
              },
            ]
          : []),
        { label: 'Total a pagar', value: formatCurrency(totalImporte) },
        {
          label: 'Estado de pago',
          value:
            saldoPendiente > 0
              ? `${estadoPago} (${finalMetodo}) · Saldo: ${formatCurrency(saldoPendiente)}`
              : `${estadoPago} (${finalMetodo})`,
        },
      ],
      confirmLabel: 'Guardar ticket',
      onConfirm: async () => {
        const saved = await onSaveTicket(
          {
            fecha,
            ruta: selectedRuta,
            clienteId: activeClient.id,
            clienteNombre: activeClient.nombre,
            mostrarClienteEnTicket,
            tipoVenta,
            totalPiezas,
            totalImporte,
            subtotalBruto: ticketTotals.subtotalBruto,
            ...(ticketTotals.descuentoMonto > 0
              ? {
                  descuentoTipo: ticketTotals.descuentoTipo,
                  descuentoValor: ticketTotals.descuentoValor,
                  descuentoMonto: ticketTotals.descuentoMonto,
                  ...(ticketTotals.descuentoMotivo
                    ? { descuentoMotivo: ticketTotals.descuentoMotivo }
                    : {}),
                }
              : {}),
            jornadaId: selectedJornadaId,
            items: cartItems,
            metodoPago: finalMetodo,
            estadoPago,
            montoPagado,
            saldoPendiente,
            abonos,
          },
          { deductGeneralInventory: shouldDeductGeneral }
        );
        // Remember ordered products for this client
        const orderedIds = cartItems
          .filter((it) => getTicketItemTipo(it) === 'Venta')
          .map((it) => it.productoId)
          .filter(Boolean);
        if (orderedIds.length > 0) {
          const idKey = `id:${activeClient.id}`;
          const nameKey = `name:${normalizeText(activeClient.nombre)}`;
          setClientProductsMem((prev) => {
            const mergedForClient = Array.from(
              new Set([...(prev[idKey] || []), ...(prev[nameKey] || []), ...orderedIds])
            );
            const next = {
              ...prev,
              [idKey]: mergedForClient,
              [nameKey]: mergedForClient,
            };
            saveClientProductsMemory(next);
            return next;
          });
        }
        setLastSavedTicket(saved);
        setBtFeedback(null);
        setShowSafariBtHelper(false);
        setMostrarClienteEnTicket(true);
        setCart({});
        setCustomPrices({});
        setAdjustmentLines([]);
        setAdjMode(null);
        setShowDiscountForm(false);
        setDescuentoValor('');
        setDescuentoMotivo('');
        setExtraProductIds([]);
        setShowExtraPicker(false);
        setPaymentMode('Pagado');
        setMetodoPago('Efectivo');
        setAbonoInicial('');
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1F1A17]">Nuevo pedido · Tickets</h1>
          <p className="text-sm text-[#6E6259]">
            Próximo folio consecutivo:{' '}
            <span className="font-mono font-semibold text-[var(--theme-primary)]">{estimatedNextFolio}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode((m) => (m === 'crear' ? 'tickets' : 'crear'))}
            className={`min-h-[42px] inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              viewMode === 'tickets'
                ? 'bg-[var(--theme-primary)] text-white border-[var(--theme-primary)]'
                : 'bg-white text-[var(--theme-primary)] border-[#D8D1C7] hover:bg-[var(--theme-tint)]'
            }`}
          >
            <Receipt className="w-4 h-4" />
            <span>
              {viewMode === 'tickets'
                ? 'Volver a crear pedido'
                : `Ver tickets (${dataset.tickets.length})`}
            </span>
          </button>

          {viewMode === 'crear' && (
            <div className="inline-flex items-center p-1 rounded-xl bg-[#EFECE6]">
              {(['Mayoreo', 'Menudeo'] as TipoVenta[]).map((tipo) => (
                <button
                  key={tipo}
                  type="button"
                  onClick={() => {
                    setTipoVenta(tipo);
                    setCustomPrices({});
                  }}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                    tipoVenta === tipo
                      ? 'bg-[var(--theme-primary)] text-white shadow-xs'
                      : 'text-[#6E6259] hover:text-[#1F1A17]'
                  }`}
                >
                  {tipo}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {viewMode === 'tickets' ? (
        <section className="rounded-2xl bg-white border border-[#E7E3DC] overflow-hidden">
          <div className="p-4 border-b border-[#EFECE6] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1F1A17]">
                Tickets registrados ({filteredTicketList.length})
              </h2>
              <p className="text-xs text-[#6E6259]">
                Abre cualquier ticket para ver el detalle, editar productos o precios, imprimir o eliminar.
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#8C7E73] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ticketSearch}
                onChange={(e) => setTicketSearch(e.target.value)}
                placeholder="Buscar folio, cliente, ruta..."
                className="w-full h-10 rounded-xl border border-[#D8D1C7] pl-9 pr-3 text-sm text-[#1F1A17] focus:outline-none focus:border-[var(--theme-primary)]"
              />
            </div>
          </div>

          {filteredTicketList.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#6E6259]">
              No hay tickets que coincidan con tu búsqueda.
            </div>
          ) : (
            <div className="divide-y divide-[#EFECE6]">
              {filteredTicketList.map((ticket) => {
                const pay = getTicketPaymentSummary(ticket);
                const badgeClass =
                  pay.estadoPago === 'Pagado'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : pay.estadoPago === 'Parcial'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-red-50 text-red-700 border-red-200';
                return (
                <div
                  key={ticket.folio}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF8F5]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-mono text-sm font-bold text-[var(--theme-primary)]">
                        {ticket.folio}
                      </span>
                      <span className="text-sm font-bold text-[#1F1A17] truncate">
                        {ticket.clienteNombre}
                      </span>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${badgeClass}`}>
                        {pay.estadoPago}
                        {pay.saldoPendiente > 0 ? ` · Debe ${formatCurrency(pay.saldoPendiente)}` : ''}
                      </span>
                    </div>
                    <p className="text-xs text-[#6E6259] mt-0.5 tabular-nums">
                      {formatDateShort(ticket.fecha)} · {ticket.ruta} ·{' '}
                      {formatNumber(ticket.totalPiezas)} pzas · {pay.metodoPago}
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <span className="text-base font-bold text-[#1F1A17] tabular-nums mr-1">
                      {formatCurrency(ticket.totalImporte)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onViewTicket(ticket, false)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#D8D1C7] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--theme-primary)] hover:bg-[var(--theme-tint)]"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver ticket</span>
                    </button>
                    {ticket.rowNumber && (
                      <>
                        <button
                          type="button"
                          onClick={() => onViewTicket(ticket, true)}
                          title={`Editar ticket ${ticket.folio}`}
                          aria-label={`Editar ticket ${ticket.folio}`}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#D8D1C7] bg-white text-[#49403A] hover:bg-[var(--theme-tint)]"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => confirmDeleteTicket(ticket)}
                          title={`Eliminar ticket ${ticket.folio}`}
                          aria-label={`Eliminar ticket ${ticket.folio}`}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-red-200 bg-white text-red-700 hover:bg-red-50"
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
          )}
        </section>
      ) : (
        <>
      {/* Saved ticket confirmation banner */}
      {lastSavedTicket && (() => {
        const synced =
          dataset.tickets.find((t) => t.folio === lastSavedTicket.folio) ||
          lastSavedTicket;
        const clientTel = dataset.clientes.find(
          (c) =>
            c.id === synced.clienteId ||
            normalizeText(c.nombre) === normalizeText(synced.clienteNombre)
        )?.telefono;
        return (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-bold text-emerald-950">
                Ticket {synced.folio} guardado
              </h3>
              <p className="text-sm text-emerald-800 mt-0.5 tabular-nums">
                {synced.clienteNombre}
                {synced.mostrarClienteEnTicket === false ? ' (oculto en ticket)' : ''} ·{' '}
                {synced.ruta} · {synced.totalPiezas} piezas ·{' '}
                <strong>{formatCurrency(synced.totalImporte)}</strong>
                {synced.saldoPendiente && synced.saldoPendiente > 0
                  ? ` · Saldo pendiente: ${formatCurrency(synced.saldoPendiente)}`
                  : ''}
              </p>
              {btFeedback && (
                <p
                  className={`text-xs font-semibold mt-1.5 ${
                    btFeedback.type === 'err' ? 'text-red-700' : 'text-emerald-900'
                  }`}
                >
                  {btFeedback.msg}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onViewTicket(synced, false)}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Eye className="w-4 h-4" />
              <span>Ver ticket</span>
            </button>
            <a
              href={buildWhatsAppTicketUrl(synced, clientTel)}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-700/30 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100/50"
            >
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={() => void downloadTicketReceiptPng(synced, logoUrl)}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-700/30 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100/50"
            >
              <Download className="w-4 h-4" />
              <span>PNG</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const resolved = await resolveLogoDataUrl(logoUrl);
                const imgEl = document.querySelector<HTMLImageElement>('.quick-receipt-only img');
                if (imgEl && resolved) imgEl.src = resolved;
                const html = document.documentElement;
                html.setAttribute('data-print-mode', 'quick');
                let cleaned = false;
                const cleanup = () => {
                  if (cleaned) return;
                  cleaned = true;
                  html.removeAttribute('data-print-mode');
                };
                window.addEventListener('afterprint', cleanup, { once: true });
                setTimeout(() => window.print(), 100);
                setTimeout(cleanup, 3500);
              }}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-700/30 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100/50"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir</span>
            </button>
            <button
              type="button"
              disabled={isPrintingBt}
              onClick={async () => {
                if (!isBluetoothPrintSupported()) {
                  setShowSafariBtHelper(true);
                  setBtFeedback(null);
                  return;
                }
                setShowSafariBtHelper(false);
                setIsPrintingBt(true);
                setBtFeedback(null);
                try {
                  const name = await printTicketBluetooth(synced, logoUrl);
                  setBtFeedback({
                    type: 'ok',
                    msg: `Ticket enviado por Bluetooth a ${name}.`,
                  });
                } catch (err: any) {
                  const msg =
                    err?.name === 'NotFoundError' || err?.name === 'AbortError'
                      ? 'Selección de impresora Bluetooth cancelada.'
                      : err?.message || 'No se pudo imprimir por Bluetooth.';
                  setBtFeedback({ type: 'err', msg });
                } finally {
                  setIsPrintingBt(false);
                }
              }}
              title={btPrinterName ? `Imprimir en ${btPrinterName}` : 'Conectar e imprimir en térmica 58mm'}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--theme-primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--theme-primary-hover)] disabled:opacity-50"
            >
              {isPrintingBt ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Bluetooth className="w-4 h-4" />
              )}
              <span>{isPrintingBt ? 'Imprimiendo...' : 'BT 58mm'}</span>
            </button>
            {btPrinterName && (
              <button
                type="button"
                onClick={() => disconnectBluetoothPrinter()}
                title={`Desconectar ${btPrinterName}`}
                className="min-h-[42px] inline-flex items-center rounded-xl border border-emerald-700/30 bg-white px-2.5 py-2 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100/50"
              >
                Cambiar BT
              </button>
            )}
            {showSafariBtHelper && (
              <div className="w-full basis-full mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2 text-xs text-amber-950">
                <p>
                  {isAppleWebKitOrSafari()
                    ? 'Safari de Apple bloquea Web Bluetooth por política del sistema. Para imprimir directo en 58 mm desde iPhone/iPad o Mac:'
                    : 'Este navegador no soporta Web Bluetooth directo. Usa esta alternativa para 58 mm:'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const mode = await shareThermal58mmPng(synced, undefined, logoUrl);
                        setBtFeedback({
                          type: 'ok',
                          msg:
                            mode === 'shared'
                              ? 'Ticket 58mm compartido: elige la app de tu impresora Bluetooth.'
                              : 'Ticket 58mm descargado en PNG listo para tu app Bluetooth.',
                        });
                      } catch (err: any) {
                        setBtFeedback({
                          type: 'err',
                          msg: err?.message || 'No se pudo generar la imagen 58mm.',
                        });
                      }
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-[var(--theme-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--theme-primary-hover)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Enviar imagen 58mm a app BT</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onViewTicket(synced, false)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Abrir vista Térmica 58mm</span>
                  </button>
                </div>
                <p className="text-[11px] text-amber-900">
                  Tip: para Bluetooth 100% directo desde iPhone/iPad abre esta web en <strong>Bluefy</strong> (App Store); en Android/Mac usa <strong>Chrome</strong> o <strong>Edge</strong>.
                </p>
              </div>
            )}
            {createPortal(
              <div className="quick-receipt-only" aria-hidden="true">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 16,
                    paddingBottom: 12,
                    borderBottom: '2px solid #4A2511',
                    marginBottom: 14,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <img
                      src={logoUrl || DEFAULT_LOGO_PATH}
                      alt={BUSINESS_BRANDING.name}
                      style={{
                        width: 96,
                        height: 68,
                        objectFit: 'contain',
                        flexShrink: 0,
                        imageRendering: 'auto',
                      }}
                    />
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: '#1F1A17' }}>
                        Productos Astorga
                      </div>
                      <div style={{ fontSize: 11, color: '#49403A' }}>
                        {BUSINESS_BRANDING.location}
                      </div>
                      <div style={{ fontSize: 11, color: '#6E6259' }}>
                        IG: {BUSINESS_BRANDING.instagram} · Cel/WA: {BUSINESS_BRANDING.phone}
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div
                      style={{
                        fontSize: 15,
                        fontWeight: 700,
                        fontFamily: 'monospace',
                        color: '#4A2511',
                      }}
                    >
                      {synced.folio}
                    </div>
                    <div style={{ fontSize: 11, color: '#6E6259' }}>
                      {formatDateShort(synced.fecha)}
                    </div>
                  </div>
                </div>
                <div style={{ marginBottom: 12, fontSize: 12 }}>
                  {synced.mostrarClienteEnTicket !== false && (
                    <div>
                      <strong>Cliente:</strong> {synced.clienteNombre}
                    </div>
                  )}
                  <div>
                    <strong>Ruta:</strong> {synced.ruta}
                  </div>
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 14 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #D8D1C7', fontSize: 11, color: '#6E6259' }}>
                      <th style={{ textAlign: 'left', padding: '6px 4px' }}>Producto</th>
                      <th style={{ textAlign: 'center', padding: '6px 4px' }}>Cant.</th>
                      <th style={{ textAlign: 'right', padding: '6px 4px' }}>Precio</th>
                      <th style={{ textAlign: 'right', padding: '6px 4px' }}>Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {synced.items.map((it, idx) => {
                      const tipo = getTicketItemTipo(it);
                      return (
                        <tr key={idx} style={{ borderBottom: '1px solid #EFECE6', fontSize: 12 }}>
                          <td style={{ padding: '6px 4px', fontWeight: 600 }}>
                            {it.productoNombre}
                            {tipo !== 'Venta' && (
                              <span style={{ fontSize: 10, fontWeight: 700, marginLeft: 4 }}>
                                [{getTicketItemBadgeLabel(it)}]
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '6px 4px', textAlign: 'center' }}>{it.cantidad}</td>
                          <td style={{ padding: '6px 4px', textAlign: 'right' }}>
                            {tipo === 'Cortesía' || tipo === 'Cambio'
                              ? '$0.00'
                              : formatCurrency(it.precioUnitario)}
                          </td>
                          <td style={{ padding: '6px 4px', textAlign: 'right', fontWeight: 700 }}>
                            {tipo === 'Devolución'
                              ? `-${formatCurrency(Math.abs(it.subtotal))}`
                              : formatCurrency(it.subtotal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {(() => {
                  const syncedSummary = getTicketSummary(synced);
                  return (
                    <>
                      {(syncedSummary.devolucionesMonto > 0 || syncedSummary.descuentoMonto > 0) && (
                        <div style={{ fontSize: 11, marginBottom: 6, color: '#49403A' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>Subtotal:</span>
                            <span>{formatCurrency(syncedSummary.subtotalBruto)}</span>
                          </div>
                          {syncedSummary.devolucionesMonto > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#B91C1C' }}>
                              <span>Devoluciones:</span>
                              <span>-{formatCurrency(syncedSummary.devolucionesMonto)}</span>
                            </div>
                          )}
                          {syncedSummary.descuentoMonto > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#047857' }}>
                              <span>
                                Descuento
                                {syncedSummary.descuentoTipo === 'porcentaje' &&
                                syncedSummary.descuentoValor > 0
                                  ? ` (${syncedSummary.descuentoValor}%)`
                                  : ''}
                                :
                              </span>
                              <span>-{formatCurrency(syncedSummary.descuentoMonto)}</span>
                            </div>
                          )}
                        </div>
                      )}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          paddingTop: 10,
                          borderTop: '1.5px solid #4A2511',
                          marginBottom: 10,
                        }}
                      >
                        <span style={{ fontSize: 12 }}>
                          Total piezas: <strong>{synced.totalPiezas}</strong>
                        </span>
                        <span style={{ fontSize: 18, fontWeight: 700, color: '#4A2511' }}>
                          TOTAL: {formatCurrency(synced.totalImporte)}
                        </span>
                      </div>
                    </>
                  );
                })()}
                <div style={{ textAlign: 'center', fontSize: 11, color: '#6E6259' }}>
                  ¡Gracias por su compra en Productos Astorga!
                </div>
              </div>,
              document.body
            )}
            <button
              type="button"
              onClick={() => setLastSavedTicket(null)}
              aria-label="Cerrar aviso"
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-emerald-800 hover:bg-emerald-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        );
      })()}

      {/* Order header fields */}
      <section className="rounded-2xl bg-white border border-[#E7E3DC] p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#6E6259] mb-1.5">
              Fecha del pedido
            </label>
            <input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="w-full h-11 rounded-xl border border-[#D8D1C7] px-3.5 text-sm font-medium text-[#1F1A17] focus:outline-none focus:border-[#4A2511]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-[#6E6259]">Ruta</label>
              <button
                type="button"
                onClick={() => setShowNewRouteForm((v) => !v)}
                className="text-xs font-semibold text-[var(--theme-accent)] hover:underline"
              >
                + Nueva ruta
              </button>
            </div>
            <select
              value={selectedRuta}
              onChange={(e) => handleRouteChange(e.target.value)}
              className="w-full h-11 rounded-xl border border-[#D8D1C7] bg-white px-3.5 text-sm font-medium text-[#1F1A17] focus:outline-none focus:border-[var(--theme-primary)]"
            >
              <option value="">Selecciona una ruta...</option>
              {dataset.rutas.map((r) => (
                <option key={r.id} value={r.nombre}>
                  {r.nombre}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-[#6E6259]">
                Cliente ({filteredClientes.length} en ruta)
              </label>
              <button
                type="button"
                onClick={onNavigateToAddCliente}
                className="text-xs font-semibold text-[var(--theme-primary)] hover:underline"
              >
                + Registrar cliente
              </button>
            </div>
            <select
              value={selectedClienteId}
              onChange={(e) => setSelectedClienteId(e.target.value)}
              disabled={!selectedRuta}
              className="w-full h-11 rounded-xl border border-[#D8D1C7] bg-white px-3.5 text-sm font-medium text-[#1F1A17] disabled:bg-[#FAF8F5] focus:outline-none focus:border-[#4A2511]"
            >
              <option value="">
                {!selectedRuta
                  ? 'Primero elige una ruta'
                  : filteredClientes.length === 0
                  ? 'Sin clientes en esta ruta'
                  : 'Selecciona un cliente...'}
              </option>
              {filteredClientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
            <label className="mt-2 inline-flex items-center gap-2 text-xs font-medium text-[#49403A] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={mostrarClienteEnTicket}
                onChange={(e) => setMostrarClienteEnTicket(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--theme-primary)]"
              />
              <span>Mostrar nombre del cliente en el ticket</span>
            </label>
          </div>
        </div>

        {/* Jornada Assignment Row */}
        <div className="pt-3 border-t border-[#EFECE6] grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-[#6E6259] inline-flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-[var(--theme-primary)]" />
                <span>Mandar ticket directamente a jornada</span>
              </label>
              {onNavigateToJornadas && (
                <button
                  type="button"
                  onClick={onNavigateToJornadas}
                  className="text-xs font-semibold text-[var(--theme-accent)] hover:underline"
                >
                  Ir a Jornadas
                </button>
              )}
            </div>
            <select
              value={selectedJornadaId}
              onChange={(e) => handleSelectJornada(e.target.value)}
              className="w-full h-11 rounded-xl border border-[#D8D1C7] bg-white px-3.5 text-sm font-medium text-[#1F1A17] focus:outline-none focus:border-[var(--theme-primary)]"
            >
              <option value="">Sin asignar a jornada (venta directa)</option>
              {openJornadas.length > 0 && (
                <optgroup label="Jornadas en curso (Abiertas)">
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
          </div>

          <div className="text-xs text-[#6E6259]">
            {selectedJornada ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-emerald-900">
                <strong>Jornada activa:</strong> {selectedJornada.nombre}. Las piezas vendidas se controlarán con el inventario cargado de esta jornada.
              </div>
            ) : (
              <label className="flex items-center gap-2.5 rounded-xl bg-[#FAF8F5] border border-[#E7E3DC] px-3.5 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deductGeneralStock}
                  onChange={(e) => setDeductGeneralStock(e.target.checked)}
                  className="h-4 w-4 accent-[var(--theme-primary)]"
                />
                <span className="text-xs font-medium text-[#1F1A17]">
                  Descontar piezas vendidas del inventario general al guardar
                </span>
              </label>
            )}
          </div>
        </div>

        {/* Client recent tickets panel */}
        {activeClient && (
          <div className="pt-3 border-t border-[#EFECE6] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowClientRecentTickets((v) => !v)}
                className="inline-flex items-center gap-2 text-left text-xs font-bold text-[#1F1A17] hover:text-[var(--theme-primary)]"
              >
                <History className="w-4 h-4 text-[var(--theme-primary)] shrink-0" />
                <span>
                  Últimos tickets de {activeClient.nombre} ({clientRecentTickets.length})
                </span>
                {clientPendingDebt > 0.01 && (
                  <span className="text-red-700 font-semibold tabular-nums">
                    · Debe {formatCurrency(clientPendingDebt)}
                  </span>
                )}
                {showClientRecentTickets ? (
                  <ChevronUp className="w-4 h-4 text-[#6E6259]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#6E6259]" />
                )}
              </button>

              {clientRecentTickets.length > 5 && showClientRecentTickets && (
                <button
                  type="button"
                  onClick={() => setShowAllClientTickets((v) => !v)}
                  className="text-xs font-semibold text-[var(--theme-primary)] hover:underline"
                >
                  {showAllClientTickets
                    ? 'Ver solo últimos 5'
                    : `Ver todos (${clientRecentTickets.length})`}
                </button>
              )}
            </div>

            {showClientRecentTickets &&
              (clientRecentTickets.length === 0 ? (
                <p className="text-xs text-[#6E6259]">
                  Este cliente aún no tiene tickets registrados en el historial.
                </p>
              ) : (
                <div className="divide-y divide-[#EFECE6] rounded-xl border border-[#E7E3DC] bg-[#FAF8F5] overflow-hidden">
                  {(showAllClientTickets
                    ? clientRecentTickets
                    : clientRecentTickets.slice(0, 5)
                  ).map((t) => {
                    const pay = getTicketPaymentSummary(t);
                    const itemsPreview =
                      t.items && t.items.length > 0
                        ? t.items
                            .slice(0, 3)
                            .map((it) => `${it.cantidad}x ${it.productoNombre}`)
                            .join(', ') +
                          (t.items.length > 3 ? ` +${t.items.length - 3} más` : '')
                        : t.detalleTexto || 'Sin detalle';
                    return (
                      <div
                        key={t.folio}
                        className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-mono font-bold text-[#1F1A17]">
                              {t.folio}
                            </span>
                            <span className="text-[#6E6259]">·</span>
                            <span className="text-[#6E6259]">{formatDateShort(t.fecha)}</span>
                            <span className="text-[#6E6259]">·</span>
                            <span className="font-semibold text-[#1F1A17] tabular-nums">
                              {formatNumber(t.totalPiezas)} pzas
                            </span>
                            <span className="text-[#6E6259]">·</span>
                            <span className="font-bold text-[var(--theme-primary)] tabular-nums">
                              {formatCurrency(t.totalImporte)}
                            </span>
                            <span className="text-[#6E6259]">·</span>
                            <span
                              className={`font-semibold ${
                                pay.estadoPago === 'Pagado'
                                  ? 'text-emerald-700'
                                  : pay.estadoPago === 'Parcial'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                              }`}
                            >
                              {pay.estadoPago === 'Pagado'
                                ? 'Pagado'
                                : pay.estadoPago === 'Parcial'
                                ? `Parcial · Debe ${formatCurrency(pay.saldoPendiente)}`
                                : `Pendiente · ${formatCurrency(pay.saldoPendiente)}`}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#6E6259] truncate">
                            {itemsPreview}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                          <button
                            type="button"
                            onClick={() => handleRepeatClientTicket(t)}
                            title="Cargar productos de este ticket en el carrito"
                            className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-[11px] font-semibold text-[#1F1A17] hover:bg-[var(--theme-tint)]"
                          >
                            <Copy className="w-3 h-3 text-[var(--theme-accent)]" />
                            <span>Repetir</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onViewTicket(t, false)}
                            className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-[11px] font-semibold text-[var(--theme-primary)] hover:bg-[var(--theme-tint)]"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Ver</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
          </div>
        )}

        {/* Inline new route creation */}
        {showNewRouteForm && (
          <form
            onSubmit={handleConfirmNewRoute}
            className="pt-4 mt-1 border-t border-[#EFECE6] flex flex-col sm:flex-row gap-3 items-end"
          >
            <div className="w-full sm:flex-1">
              <label className="block text-xs font-semibold text-[#6E6259] mb-1">
                Nombre de la nueva ruta
              </label>
              <input
                type="text"
                required
                value={newRouteName}
                onChange={(e) => setNewRouteName(e.target.value)}
                placeholder="Ej. Ruta Norte / Tepeaca"
                className="w-full h-11 rounded-xl border border-[#D8D1C7] px-3.5 text-sm text-[#1F1A17] focus:outline-none focus:border-[#4A2511]"
              />
            </div>
            <div className="w-full sm:flex-1">
              <label className="block text-xs font-semibold text-[#6E6259] mb-1">
                Descripción (opcional)
              </label>
              <input
                type="text"
                value={newRouteDesc}
                onChange={(e) => setNewRouteDesc(e.target.value)}
                placeholder="Municipios o días de reparto"
                className="w-full h-11 rounded-xl border border-[#D8D1C7] px-3.5 text-sm text-[#1F1A17] focus:outline-none focus:border-[#4A2511]"
              />
            </div>
            <div className="flex gap-2 w-full sm:w-auto">
              <button
                type="submit"
                className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--theme-accent)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
              >
                <MapPin className="w-4 h-4" />
                <span>Guardar ruta</span>
              </button>
              <button
                type="button"
                onClick={() => setShowNewRouteForm(false)}
                className="min-h-[44px] px-3 rounded-xl border border-[#D8D1C7] text-sm font-medium text-[#6E6259]"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Main split: Products catalog & Cart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Product search & picker */}
        <section className="lg:col-span-7 rounded-2xl bg-white border border-[#E7E3DC] overflow-hidden">
          <div className="p-4 border-b border-[#EFECE6] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#1F1A17] flex items-center gap-2">
                  {activeClient && !showFullCatalogOverride && (
                    <BookmarkCheck className="w-4 h-4 text-[var(--theme-primary)] shrink-0" />
                  )}
                  <span>
                    {activeClient
                      ? showFullCatalogOverride
                        ? `Todo el catálogo (${filteredProducts.length})`
                        : `Productos de ${activeClient.nombre} (${filteredProducts.length})`
                      : showFullCatalogOverride
                      ? `Catálogo completo (${filteredProducts.length})`
                      : 'Productos del cliente'}
                  </span>
                </h2>
                {activeClient && !showFullCatalogOverride && (
                  <p className="text-[11px] text-[#6E6259] mt-0.5">
                    Mostrando solo los productos que suele pedir este cliente (precios {tipoVenta}).
                  </p>
                )}
              </div>

              {(activeClient || showFullCatalogOverride) && (
                <div className="relative w-full sm:w-56">
                  <Search className="w-4 h-4 text-[#8C7E73] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchProduct}
                    onChange={(e) => setSearchProduct(e.target.value)}
                    placeholder="Filtrar producto..."
                    className="w-full h-10 rounded-xl border border-[#D8D1C7] pl-9 pr-3 text-sm text-[#1F1A17] placeholder:text-[#9E9187] focus:outline-none focus:border-[#4A2511]"
                  />
                </div>
              )}
            </div>

            {activeClient && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowExtraPicker((v) => !v)}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--theme-primary)] px-3.5 text-xs font-bold text-white hover:bg-[var(--theme-primary-hover)]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{showExtraPicker ? 'Cerrar buscador de productos' : 'Agregar otro producto'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowFullCatalogOverride((v) => !v)}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-[#D8D1C7] bg-[#FAF8F5] px-3 text-xs font-semibold text-[#49403A] hover:bg-[var(--theme-tint)]"
                >
                  <ListFilter className="w-3.5 h-3.5" />
                  <span>
                    {showFullCatalogOverride
                      ? 'Ver solo productos del cliente'
                      : 'Ver todo el catálogo'}
                  </span>
                </button>
              </div>
            )}

            {activeClient && showExtraPicker && (
              <div className="rounded-xl border border-[#D8D1C7] bg-[#FAF8F5] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#1F1A17]">
                    Agregar otro producto del catálogo ({extraCatalogProducts.length} disponibles)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowExtraPicker(false)}
                    className="text-xs font-semibold text-[#6E6259] hover:text-[#1F1A17]"
                  >
                    Cerrar
                  </button>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#8C7E73] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={extraSearch}
                    onChange={(e) => setExtraSearch(e.target.value)}
                    placeholder="Buscar producto para agregar..."
                    className="w-full h-9 rounded-lg border border-[#D8D1C7] bg-white pl-8 pr-3 text-xs text-[#1F1A17]"
                  />
                </div>
                {extraCatalogProducts.length === 0 ? (
                  <p className="text-xs text-[#6E6259] py-2 text-center">
                    No hay más productos disponibles o ya están agregados en la lista del cliente.
                  </p>
                ) : (
                  <div className="max-h-48 overflow-y-auto divide-y divide-[#EFECE6] rounded-lg border border-[#E7E3DC] bg-white">
                    {extraCatalogProducts.map((p) => (
                      <div
                        key={p.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#1F1A17] truncate">{p.nombre}</p>
                          <p className="text-[11px] text-[#6E6259] tabular-nums">
                            {p.categoria} · {formatCurrency(getCatalogPrice(p))}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setExtraProductIds((prev) =>
                              prev.includes(p.id) ? prev : [...prev, p.id]
                            );
                            setCart((prev) => ({
                              ...prev,
                              [p.id]: Math.max(1, prev[p.id] || 0),
                            }));
                          }}
                          className="min-h-[32px] px-2.5 rounded-lg bg-[var(--theme-primary)] text-white font-semibold shrink-0 hover:bg-[var(--theme-primary-hover)]"
                        >
                          + Agregar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {!activeClient && !showFullCatalogOverride ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-[#1F1A17]">
                Selecciona una ruta y un cliente arriba
              </p>
              <p className="text-xs text-[#6E6259] max-w-md mx-auto">
                Al elegir al cliente se mostrarán automáticamente solo los productos que suele pedir, evitando desplegar todo el catálogo.
              </p>
              <button
                type="button"
                onClick={() => setShowFullCatalogOverride(true)}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-[#D8D1C7] bg-[#FAF8F5] px-3.5 text-xs font-semibold text-[#49403A] hover:bg-[var(--theme-tint)]"
              >
                <ListFilter className="w-3.5 h-3.5" />
                <span>Explorar todo el catálogo</span>
              </button>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-[#6E6259]">
                {activeClient && !searchProduct && !showFullCatalogOverride
                  ? `${activeClient.nombre} aún no tiene productos guardados de pedidos anteriores.`
                  : 'No hay productos activos que coincidan con tu búsqueda.'}
              </p>
              {activeClient && !showFullCatalogOverride && (
                <button
                  type="button"
                  onClick={() => setShowExtraPicker(true)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--theme-primary)] px-4 text-xs font-bold text-white hover:bg-[var(--theme-primary-hover)]"
                >
                  <Plus className="w-4 h-4" />
                  <span>Agregar producto para {activeClient.nombre}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#EFECE6] max-h-[520px] overflow-y-auto">
              {filteredProducts.map((prod) => {
                const catalogPrice = getCatalogPrice(prod);
                const priceInputVal =
                  customPrices[prod.id] !== undefined
                    ? customPrices[prod.id]
                    : String(catalogPrice);
                const isEdited =
                  customPrices[prod.id] !== undefined &&
                  getEffectivePrice(prod) !== catalogPrice;
                const qty = cart[prod.id] || 0;
                const generalStock = prod.inventario ?? 0;
                const jornadaAvail = selectedJornada
                  ? jornadaRemainingMap.get(prod.id) ??
                    jornadaRemainingMap.get(normalizeText(prod.nombre))
                  : undefined;
                return (
                  <div
                    key={prod.id}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 transition-colors ${
                      qty > 0 ? 'bg-[var(--theme-tint)]' : 'bg-white'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <p className="text-sm font-bold text-[#1F1A17] truncate">
                          {prod.nombre}
                        </p>
                        {jornadaAvail !== undefined ? (
                          <span className="text-[11px] font-semibold text-emerald-700 tabular-nums">
                            · En jornada: {formatNumber(Math.max(0, jornadaAvail - qty))}
                          </span>
                        ) : (
                          <span
                            className={`text-[11px] font-semibold tabular-nums ${
                              generalStock <= 5 ? 'text-amber-700' : 'text-[#6E6259]'
                            }`}
                          >
                            · Stock: {formatNumber(generalStock)}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-[#6E6259]">
                        <span>
                          {prod.categoria} · {prod.unidad}
                        </span>
                        <span aria-hidden="true">·</span>
                        <label className="inline-flex items-center gap-1">
                          <span>$</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            inputMode="decimal"
                            value={priceInputVal}
                            onChange={(e) => setProductPrice(prod.id, e.target.value)}
                            aria-label={`Precio unitario de ${prod.nombre}`}
                            className={`w-20 h-8 rounded-lg border px-2 text-xs font-mono font-bold tabular-nums focus:outline-none focus:border-[var(--theme-primary)] ${
                              isEdited
                                ? 'border-[var(--theme-accent)] bg-[var(--theme-tint)] text-[var(--theme-primary)]'
                                : 'border-[#D8D1C7] bg-white text-[var(--theme-primary)]'
                            }`}
                          />
                        </label>
                        {isEdited && (
                          <button
                            type="button"
                            onClick={() => resetProductPrice(prod.id)}
                            title="Restaurar precio de catálogo"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--theme-accent)] hover:underline"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Catálogo ({formatCurrency(catalogPrice)})</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => updateQty(prod, -5)}
                        disabled={qty === 0}
                        aria-label={`Restar 5 de ${prod.nombre}`}
                        title="Restar 5 piezas"
                        className="h-10 min-w-[38px] px-2 flex items-center justify-center rounded-xl border border-[#D8D1C7] bg-white text-xs font-bold text-[#6E6259] disabled:opacity-35 hover:bg-[#FAF8F5] tabular-nums"
                      >
                        -5
                      </button>
                      <button
                        type="button"
                        onClick={() => updateQty(prod, -1)}
                        disabled={qty === 0}
                        aria-label={`Restar 1 de ${prod.nombre}`}
                        className="h-10 w-10 flex items-center justify-center rounded-xl border border-[#D8D1C7] bg-white text-[var(--theme-primary)] disabled:opacity-35 hover:bg-[#FAF8F5]"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        value={qty || ''}
                        placeholder="0"
                        onChange={(e) => setExactQty(prod.id, e.target.value)}
                        aria-label={`Cantidad de ${prod.nombre}`}
                        className="w-12 sm:w-14 h-10 rounded-xl border border-[#D8D1C7] bg-white text-center text-sm font-bold text-[#1F1A17] tabular-nums focus:outline-none focus:border-[var(--theme-primary)]"
                      />
                      <button
                        type="button"
                        onClick={() => updateQty(prod, 1)}
                        aria-label={`Agregar 1 de ${prod.nombre}`}
                        className="h-10 w-10 flex items-center justify-center rounded-xl bg-[var(--theme-primary)] text-white hover:bg-[var(--theme-primary-hover)]"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateQty(prod, 5)}
                        aria-label={`Agregar 5 de ${prod.nombre}`}
                        title="Agregar 5 piezas"
                        className="h-10 min-w-[40px] px-2.5 flex items-center justify-center rounded-xl bg-[var(--theme-accent)] text-white text-xs font-bold hover:opacity-90 tabular-nums"
                      >
                        +5
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Cart & Ticket summary */}
        <section className="lg:col-span-5 rounded-2xl bg-white border border-[#E7E3DC] p-5 space-y-4 lg:sticky lg:top-20">
          <div className="flex items-center justify-between pb-3 border-b border-[#EFECE6]">
            <div className="flex items-center gap-2.5">
              <ShoppingCart className="w-5 h-5 text-[var(--theme-primary)]" />
              <h2 className="text-base font-bold text-[#1F1A17]">Carrito del ticket</h2>
            </div>
            <span className="text-xs font-semibold text-[#6E6259] tabular-nums">
              {totalPiezas} piezas
            </span>
          </div>

          {cartItems.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#6E6259]">
              Agrega productos desde el listado para armar el ticket, o registra una cortesía/devolución abajo.
            </div>
          ) : (
            <div className="divide-y divide-[#EFECE6] max-h-[360px] overflow-y-auto">
              {(Object.entries(cart) as [string, number][]).map(([prodId, qty]) => {
                if (qty <= 0) return null;
                const prod = dataset.productos.find((p) => p.id === prodId);
                if (!prod) return null;
                const catalogPrice = getCatalogPrice(prod);
                const priceInputVal =
                  customPrices[prod.id] !== undefined
                    ? customPrices[prod.id]
                    : String(getEffectivePrice(prod));
                const effectivePrice = getEffectivePrice(prod);
                const isEdited =
                  customPrices[prod.id] !== undefined &&
                  effectivePrice !== catalogPrice;
                return (
                  <div key={`venta-${prod.id}`} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#1F1A17] truncate">
                        {prod.nombre}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs text-[#6E6259] tabular-nums">
                        <span>{qty} pza(s) × $</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          inputMode="decimal"
                          value={priceInputVal}
                          onChange={(e) => setProductPrice(prod.id, e.target.value)}
                          aria-label={`Editar precio en carrito de ${prod.nombre}`}
                          className={`w-20 h-8 rounded-lg border px-2 text-xs font-mono font-bold tabular-nums focus:outline-none focus:border-[var(--theme-primary)] ${
                            isEdited
                              ? 'border-[var(--theme-accent)] bg-[var(--theme-tint)] text-[var(--theme-primary)]'
                              : 'border-[#D8D1C7] bg-white text-[#1F1A17]'
                          }`}
                        />
                        {isEdited && (
                          <button
                            type="button"
                            onClick={() => resetProductPrice(prod.id)}
                            title="Restaurar precio de catálogo"
                            aria-label={`Restaurar precio de ${prod.nombre}`}
                            className="p-1 text-[var(--theme-accent)] hover:text-[var(--theme-primary)]"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-bold text-[#1F1A17] tabular-nums">
                        {formatCurrency(roundMoney(qty * effectivePrice))}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExactQty(prod.id, '0')}
                        aria-label={`Quitar ${prod.nombre}`}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#8C7E73] hover:text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {adjustmentLines.map((adj, idx) => {
                const tipo = getTicketItemTipo(adj);
                const badgeLabel = getTicketItemBadgeLabel(adj);
                const cambioValTotal =
                  tipo === 'Cambio' && adj.cambioValorUnitario
                    ? roundMoney(adj.cantidad * adj.cambioValorUnitario)
                    : 0;
                return (
                  <div
                    key={`adj-${idx}-${adj.productoId}`}
                    className="py-3 flex items-center justify-between gap-3 bg-[#FAF8F5]/70 px-2 rounded-lg my-1"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            tipo === 'Devolución'
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : tipo === 'Cortesía'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : adj.cambioRol === 'recibido'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-sky-50 text-sky-700 border border-sky-200'
                          }`}
                        >
                          {badgeLabel}
                        </span>
                        <p className="text-sm font-semibold text-[#1F1A17] truncate">
                          {adj.productoNombre}
                        </p>
                      </div>
                      <p className="text-[11px] text-[#6E6259] mt-0.5 tabular-nums">
                        {adj.cantidad} pza(s)
                        {tipo === 'Devolución'
                          ? ` × ${formatCurrency(adj.precioUnitario)} · ${
                              adj.regresarInventario !== false ? 'Reingresa a stock' : 'Merma/dañado'
                            }`
                          : tipo === 'Cambio'
                          ? adj.cambioRol === 'recibido'
                            ? `${cambioValTotal > 0 ? ` · Valor ref. ${formatCurrency(cambioValTotal)}` : ''} · ${
                                adj.regresarInventario ? 'Apta (reingresa)' : 'Dañada/merma'
                              }`
                            : adj.cambioRol === 'entregado'
                            ? `${cambioValTotal > 0 ? ` · Valor ref. ${formatCurrency(cambioValTotal)}` : ''} · Sale de stock`
                            : ` · ${adj.regresarInventario ? 'Pieza apta' : 'Pieza dañada (sale reemplazo)'}`
                          : ' · Sin costo'}
                        {adj.motivo ? ` · ${adj.motivo}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-sm font-bold tabular-nums ${
                          tipo === 'Devolución' ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {tipo === 'Devolución'
                          ? `-${formatCurrency(Math.abs(adj.subtotal))}`
                          : '$0.00'}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeAdjustmentLine(idx)}
                        aria-label={`Quitar ${tipo} de ${adj.productoNombre}`}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#8C7E73] hover:text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Quick buttons for Cortesia, Devolucion, Cambio & Descuento */}
          <div className="pt-2 border-t border-[#EFECE6] space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => openAdjustmentForm('Cortesía')}
                className={`min-h-[36px] inline-flex items-center justify-center gap-1 rounded-xl border px-2 text-xs font-semibold transition-colors ${
                  adjMode === 'Cortesía'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-[#FAF8F5] border-[#D8D1C7] text-[#1F1A17] hover:bg-emerald-50'
                }`}
              >
                <Gift className="w-3.5 h-3.5" />
                <span>Cortesía</span>
              </button>
              <button
                type="button"
                onClick={() => openAdjustmentForm('Devolución')}
                className={`min-h-[36px] inline-flex items-center justify-center gap-1 rounded-xl border px-2 text-xs font-semibold transition-colors ${
                  adjMode === 'Devolución'
                    ? 'bg-red-700 text-white border-red-700'
                    : 'bg-[#FAF8F5] border-[#D8D1C7] text-[#1F1A17] hover:bg-red-50'
                }`}
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Devolución</span>
              </button>
              <button
                type="button"
                onClick={() => openAdjustmentForm('Cambio')}
                className={`min-h-[36px] inline-flex items-center justify-center gap-1 rounded-xl border px-2 text-xs font-semibold transition-colors ${
                  adjMode === 'Cambio'
                    ? 'bg-sky-700 text-white border-sky-700'
                    : 'bg-[#FAF8F5] border-[#D8D1C7] text-[#1F1A17] hover:bg-sky-50'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Cambio</span>
              </button>
              <button
                type="button"
                onClick={() => setShowDiscountForm((v) => !v)}
                className={`min-h-[36px] inline-flex items-center justify-center gap-1 rounded-xl border px-2 text-xs font-semibold transition-colors ${
                  showDiscountForm || ticketTotals.descuentoMonto > 0
                    ? 'bg-[var(--theme-primary)] text-white border-[var(--theme-primary)]'
                    : 'bg-[#FAF8F5] border-[#D8D1C7] text-[#1F1A17] hover:bg-[var(--theme-tint)]'
                }`}
              >
                <Percent className="w-3.5 h-3.5" />
                <span>Descuento</span>
              </button>
            </div>

            {adjMode && adjMode !== 'Cambio' && (
              <div className="rounded-xl border border-[#D8D1C7] bg-[#FAF8F5] p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#1F1A17]">
                    Agregar {adjMode} al ticket
                  </span>
                  <button
                    type="button"
                    onClick={() => setAdjMode(null)}
                    className="text-xs font-semibold text-[#6E6259] hover:text-[#1F1A17]"
                  >
                    Cerrar
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                    Producto
                  </label>
                  <select
                    value={adjProductId}
                    onChange={(e) => handleSelectAdjProduct(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs text-[#1F1A17]"
                  >
                    {activeProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre} ({formatCurrency(getCatalogPrice(p))})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                      Piezas
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={adjQty}
                      onChange={(e) => setAdjQty(e.target.value)}
                      className="w-full h-9 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs font-bold text-[#1F1A17]"
                    />
                  </div>
                  {adjMode === 'Devolución' ? (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                        Precio bonificado ($)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={adjUnitPrice}
                        onChange={(e) => setAdjUnitPrice(e.target.value)}
                        className="w-full h-9 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs font-mono font-bold text-[#1F1A17]"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#6E6259] mb-1">
                        Motivo (opcional)
                      </label>
                      <input
                        type="text"
                        value={adjMotivo}
                        onChange={(e) => setAdjMotivo(e.target.value)}
                        placeholder="Ej. Promoción"
                        className="w-full h-9 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs text-[#1F1A17]"
                      />
                    </div>
                  )}
                </div>

                {adjMode === 'Devolución' && (
                  <input
                    type="text"
                    value={adjMotivo}
                    onChange={(e) => setAdjMotivo(e.target.value)}
                    placeholder="Motivo opcional (ej. Caducado, mal estado...)"
                    className="w-full h-9 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs text-[#1F1A17]"
                  />
                )}

                {adjMode === 'Devolución' && (
                  <label className="flex items-center gap-2 text-xs text-[#49403A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={adjRegresarInv}
                      onChange={(e) => setAdjRegresarInv(e.target.checked)}
                      className="h-4 w-4 accent-[var(--theme-primary)]"
                    />
                    <span>Mercancía en buen estado (reingresar a inventario vendible)</span>
                  </label>
                )}

                <button
                  type="button"
                  disabled={!adjProductId}
                  onClick={handleAddAdjustmentLine}
                  className="w-full min-h-[38px] rounded-lg bg-[var(--theme-primary)] text-white text-xs font-bold hover:bg-[var(--theme-primary-hover)] disabled:opacity-40"
                >
                  Agregar {adjMode}
                </button>
              </div>
            )}

            {adjMode === 'Cambio' && (
              <div className="rounded-xl border border-sky-200 bg-[#FAF8F5] p-3.5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-[#1F1A17] block">
                      Cambio por equivalencia de precio
                    </span>
                    <span className="text-[11px] text-[#6E6259]">
                      Combina productos recibidos y entregados hasta igualar su valor.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAdjMode(null)}
                    className="text-xs font-semibold text-[#6E6259] hover:text-[#1F1A17] shrink-0"
                  >
                    Cerrar
                  </button>
                </div>

                {/* 1. Productos recibidos del cliente */}
                <div className="rounded-lg border border-[#E7E3DC] bg-white p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-amber-800">
                      1. Entrega el cliente (Recibido)
                    </span>
                    <span className="text-xs font-bold text-amber-800 tabular-nums">
                      {formatCurrency(cambioRecibidoTotal)}
                    </span>
                  </div>

                  <select
                    value={cambioRecProductId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setCambioRecProductId(nextId);
                      const found = activeProducts.find((p) => p.id === nextId);
                      if (found) setCambioRecPrice(String(getCatalogPrice(found)));
                    }}
                    className="w-full h-9 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs text-[#1F1A17]"
                  >
                    {activeProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre} ({formatCurrency(getCatalogPrice(p))})
                      </option>
                    ))}
                  </select>

                  <div className="grid grid-cols-12 gap-1.5 items-end">
                    <div className="col-span-4">
                      <label className="block text-[10px] font-semibold text-[#6E6259] mb-0.5">
                        Piezas
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={cambioRecQty}
                        onChange={(e) => setCambioRecQty(e.target.value)}
                        className="w-full h-8 rounded-lg border border-[#D8D1C7] bg-white px-2 text-xs font-bold text-[#1F1A17] tabular-nums"
                      />
                    </div>
                    <div className="col-span-4">
                      <label className="block text-[10px] font-semibold text-[#6E6259] mb-0.5">
                        Valor c/u ($)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={cambioRecPrice}
                        onChange={(e) => setCambioRecPrice(e.target.value)}
                        className="w-full h-8 rounded-lg border border-[#D8D1C7] bg-white px-2 text-xs font-mono font-bold text-[#1F1A17] tabular-nums"
                      />
                    </div>
                    <div className="col-span-4">
                      <button
                        type="button"
                        disabled={!cambioRecProductId}
                        onClick={handleAddCambioRecibido}
                        className="w-full h-8 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 disabled:opacity-40"
                      >
                        + Recibir
                      </button>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-[11px] text-[#49403A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cambioRecApta}
                      onChange={(e) => setCambioRecApta(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[var(--theme-primary)]"
                    />
                    <span>Pieza apta para reingresar a inventario vendible</span>
                  </label>

                  {cambioRecibidos.length > 0 && (
                    <div className="divide-y divide-[#EFECE6] border-t border-[#EFECE6] pt-1.5 space-y-1">
                      {cambioRecibidos.map((rec, i) => (
                        <div
                          key={`rec-${rec.productoId}-${i}`}
                          className="pt-1 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-[#1F1A17] truncate">
                              {rec.cantidad} × {rec.productoNombre}
                            </p>
                            <p className="text-[10px] text-[#6E6259] tabular-nums">
                              {formatCurrency(rec.valorUnitario)} c/u ={' '}
                              <strong>
                                {formatCurrency(roundMoney(rec.cantidad * rec.valorUnitario))}
                              </strong>{' '}
                              · {rec.regresarInventario ? 'Apta' : 'Merma'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setCambioRecibidos((prev) =>
                                  prev.map((item, idx) =>
                                    idx === i
                                      ? { ...item, cantidad: Math.max(1, item.cantidad - 1) }
                                      : item
                                  )
                                )
                              }
                              className="w-6 h-6 rounded border border-[#D8D1C7] text-xs font-bold text-[#49403A]"
                              aria-label="Restar 1 recibido"
                            >
                              -
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCambioRecibidos((prev) =>
                                  prev.map((item, idx) =>
                                    idx === i ? { ...item, cantidad: item.cantidad + 1 } : item
                                  )
                                )
                              }
                              className="w-6 h-6 rounded border border-[#D8D1C7] text-xs font-bold text-[#49403A]"
                              aria-label="Sumar 1 recibido"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCambioRecibidos((prev) => prev.filter((_, idx) => idx !== i))
                              }
                              className="w-6 h-6 flex items-center justify-center text-red-700 hover:bg-red-50 rounded"
                              aria-label={`Quitar ${rec.productoNombre}`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2. Productos entregados a cambio */}
                <div className="rounded-lg border border-[#E7E3DC] bg-white p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-sky-800">
                      2. Entregas a cambio (Equivalente)
                    </span>
                    <span className="text-xs font-bold text-sky-800 tabular-nums">
                      {formatCurrency(cambioEntregadoTotal)}
                    </span>
                  </div>

                  {cambioRecibidos.length > 0 && cambioEntregados.length === 0 && (
                    <button
                      type="button"
                      onClick={handleMatchCambioOneToOne}
                      className="w-full min-h-[30px] rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-[11px] font-semibold text-sky-800 hover:bg-sky-100"
                    >
                      Mismo producto (1 a 1 rápido)
                    </button>
                  )}

                  <select
                    value={cambioEntProductId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setCambioEntProductId(nextId);
                      const found = activeProducts.find((p) => p.id === nextId);
                      if (found) setCambioEntPrice(String(getCatalogPrice(found)));
                    }}
                    className="w-full h-9 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs text-[#1F1A17]"
                  >
                    {activeProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre} ({formatCurrency(getCatalogPrice(p))})
                      </option>
                    ))}
                  </select>

                  <div className="grid grid-cols-12 gap-1.5 items-end">
                    <div className="col-span-4">
                      <label className="block text-[10px] font-semibold text-[#6E6259] mb-0.5">
                        Piezas
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={cambioEntQty}
                        onChange={(e) => setCambioEntQty(e.target.value)}
                        className="w-full h-8 rounded-lg border border-[#D8D1C7] bg-white px-2 text-xs font-bold text-[#1F1A17] tabular-nums"
                      />
                    </div>
                    <div className="col-span-4">
                      <label className="block text-[10px] font-semibold text-[#6E6259] mb-0.5">
                        Valor c/u ($)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={cambioEntPrice}
                        onChange={(e) => setCambioEntPrice(e.target.value)}
                        className="w-full h-8 rounded-lg border border-[#D8D1C7] bg-white px-2 text-xs font-mono font-bold text-[#1F1A17] tabular-nums"
                      />
                    </div>
                    <div className="col-span-4">
                      <button
                        type="button"
                        disabled={!cambioEntProductId}
                        onClick={handleAddCambioEntregado}
                        className="w-full h-8 rounded-lg bg-sky-700 text-white text-xs font-bold hover:bg-sky-800 disabled:opacity-40"
                      >
                        + Entregar
                      </button>
                    </div>
                  </div>

                  {cambioEntregados.length > 0 && (
                    <div className="divide-y divide-[#EFECE6] border-t border-[#EFECE6] pt-1.5 space-y-1">
                      {cambioEntregados.map((ent, i) => (
                        <div
                          key={`ent-${ent.productoId}-${i}`}
                          className="pt-1 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-[#1F1A17] truncate">
                              {ent.cantidad} × {ent.productoNombre}
                            </p>
                            <p className="text-[10px] text-[#6E6259] tabular-nums">
                              {formatCurrency(ent.valorUnitario)} c/u ={' '}
                              <strong>
                                {formatCurrency(roundMoney(ent.cantidad * ent.valorUnitario))}
                              </strong>
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setCambioEntregados((prev) =>
                                  prev.map((item, idx) =>
                                    idx === i
                                      ? { ...item, cantidad: Math.max(1, item.cantidad - 1) }
                                      : item
                                  )
                                )
                              }
                              className="w-6 h-6 rounded border border-[#D8D1C7] text-xs font-bold text-[#49403A]"
                              aria-label="Restar 1 entregado"
                            >
                              -
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCambioEntregados((prev) =>
                                  prev.map((item, idx) =>
                                    idx === i ? { ...item, cantidad: item.cantidad + 1 } : item
                                  )
                                )
                              }
                              className="w-6 h-6 rounded border border-[#D8D1C7] text-xs font-bold text-[#49403A]"
                              aria-label="Sumar 1 entregado"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCambioEntregados((prev) => prev.filter((_, idx) => idx !== i))
                              }
                              className="w-6 h-6 flex items-center justify-center text-red-700 hover:bg-red-50 rounded"
                              aria-label={`Quitar ${ent.productoNombre}`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Equivalence Status */}
                <div
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold tabular-nums ${
                    isCambioEquivalente
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : cambioDiff > 0.01
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : cambioDiff < -0.01
                      ? 'border-red-300 bg-red-50 text-red-800'
                      : 'border-[#E7E3DC] bg-white text-[#6E6259]'
                  }`}
                >
                  {cambioRecibidos.length === 0 || cambioEntregados.length === 0 ? (
                    <span>
                      Agrega al menos un producto recibido y uno entregado para validar equivalencia.
                    </span>
                  ) : isCambioEquivalente ? (
                    <span>
                      Equivalencia exacta ({formatCurrency(cambioRecibidoTotal)} ={' '}
                      {formatCurrency(cambioEntregadoTotal)}) · Listo para agregar al ticket
                    </span>
                  ) : cambioDiff > 0.01 ? (
                    <span>
                      Falta cubrir {formatCurrency(cambioDiff)} en productos entregados a cambio
                    </span>
                  ) : (
                    <span>
                      Excede por {formatCurrency(Math.abs(cambioDiff))} el valor recibido del cliente
                    </span>
                  )}
                </div>

                <input
                  type="text"
                  value={adjMotivo}
                  onChange={(e) => setAdjMotivo(e.target.value)}
                  placeholder="Motivo del cambio (opcional, ej. Cambio por otro sabor/presentación)"
                  className="w-full h-9 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs text-[#1F1A17]"
                />

                <button
                  type="button"
                  disabled={!isCambioEquivalente}
                  onClick={handleConfirmCambioEquivalente}
                  className="w-full min-h-[38px] rounded-lg bg-sky-700 text-white text-xs font-bold hover:bg-sky-800 disabled:opacity-40"
                >
                  Agregar cambio equivalente al carrito ($0.00)
                </button>
              </div>
            )}

            {showDiscountForm && (
              <div className="rounded-xl border border-[#D8D1C7] bg-[#FAF8F5] p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#1F1A17]">Descuento en ticket</span>
                  {ticketTotals.descuentoMonto > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setDescuentoValor('');
                        setDescuentoMotivo('');
                        setShowDiscountForm(false);
                      }}
                      className="text-xs font-semibold text-red-700 hover:underline"
                    >
                      Quitar descuento
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[#EFECE6]">
                    <button
                      type="button"
                      onClick={() => setDescuentoTipo('monto')}
                      className={`rounded-md text-xs font-bold ${
                        descuentoTipo === 'monto'
                          ? 'bg-[var(--theme-primary)] text-white'
                          : 'text-[#6E6259]'
                      }`}
                    >
                      $
                    </button>
                    <button
                      type="button"
                      onClick={() => setDescuentoTipo('porcentaje')}
                      className={`rounded-md text-xs font-bold ${
                        descuentoTipo === 'porcentaje'
                          ? 'bg-[var(--theme-primary)] text-white'
                          : 'text-[#6E6259]'
                      }`}
                    >
                      %
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={descuentoTipo === 'porcentaje' ? 100 : undefined}
                    value={descuentoValor}
                    onChange={(e) => setDescuentoValor(e.target.value)}
                    placeholder={descuentoTipo === 'porcentaje' ? 'Ej. 10%' : 'Ej. 25.00'}
                    className="col-span-2 h-9 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs font-mono font-bold text-[#1F1A17]"
                  />
                </div>
                <input
                  type="text"
                  value={descuentoMotivo}
                  onChange={(e) => setDescuentoMotivo(e.target.value)}
                  placeholder="Motivo del descuento (opcional, ej. Cliente frecuente)"
                  className="w-full h-9 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-xs text-[#1F1A17]"
                />
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-[#EFECE6] space-y-1.5">
            {(ticketTotals.devolucionesMonto > 0 || ticketTotals.descuentoMonto > 0) && (
              <>
                <div className="flex items-center justify-between text-xs text-[#6E6259]">
                  <span>Subtotal ventas</span>
                  <span className="font-semibold text-[#1F1A17] tabular-nums">
                    {formatCurrency(ticketTotals.subtotalBruto)}
                  </span>
                </div>
                {ticketTotals.devolucionesMonto > 0 && (
                  <div className="flex items-center justify-between text-xs text-red-700">
                    <span>Devoluciones ({ticketTotals.piezasDevolucion} pzas)</span>
                    <span className="font-semibold tabular-nums">
                      -{formatCurrency(ticketTotals.devolucionesMonto)}
                    </span>
                  </div>
                )}
                {ticketTotals.descuentoMonto > 0 && (
                  <div className="flex items-center justify-between text-xs text-emerald-700">
                    <span>
                      Descuento
                      {ticketTotals.descuentoTipo === 'porcentaje' &&
                      ticketTotals.descuentoValor > 0
                        ? ` (${ticketTotals.descuentoValor}%)`
                        : ''}
                    </span>
                    <span className="font-semibold tabular-nums">
                      -{formatCurrency(ticketTotals.descuentoMonto)}
                    </span>
                  </div>
                )}
              </>
            )}
            <div className="flex items-center justify-between text-sm text-[#6E6259]">
              <span>Total de piezas</span>
              <span className="font-semibold text-[#1F1A17] tabular-nums">
                {totalPiezas}
                {ticketTotals.piezasCortesia > 0 ? ` (${ticketTotals.piezasCortesia} cort.)` : ''}
                {ticketTotals.piezasCambio > 0 ? ` (${ticketTotals.piezasCambio} camb.)` : ''}
              </span>
            </div>
            <div className="flex items-center justify-between text-lg font-bold text-[#1F1A17]">
              <span>Total del ticket</span>
              <span className="text-[var(--theme-primary)] tabular-nums">{formatCurrency(totalImporte)}</span>
            </div>
          </div>

          {/* Payment condition & method */}
          <div className="pt-3 border-t border-[#EFECE6] space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#1F1A17]">
              <Wallet className="w-4 h-4 text-[var(--theme-primary)]" />
              <span>Condición y método de pago</span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(['Pagado', 'Parcial', 'Crédito'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setPaymentMode(mode);
                    if (mode !== 'Crédito' && metodoPago === 'Crédito') {
                      setMetodoPago('Efectivo');
                    }
                  }}
                  className={`min-h-[38px] rounded-xl border text-xs font-semibold transition-colors ${
                    paymentMode === mode
                      ? mode === 'Crédito'
                        ? 'bg-red-700 text-white border-red-700'
                        : mode === 'Parcial'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-[var(--theme-primary)] text-white border-[var(--theme-primary)]'
                      : 'bg-white border-[#D8D1C7] text-[#49403A] hover:bg-[#FAF8F5]'
                  }`}
                >
                  {mode === 'Parcial' ? 'Abono inicial' : mode}
                </button>
              ))}
            </div>

            {paymentMode !== 'Crédito' && (
              <div className="grid grid-cols-3 gap-1.5">
                {(['Efectivo', 'Transferencia', 'Tarjeta'] as MetodoPago[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMetodoPago(m)}
                    className={`min-h-[36px] rounded-lg border text-xs font-semibold transition-colors ${
                      metodoPago === m
                        ? 'bg-[var(--theme-tint)] border-[var(--theme-primary)] text-[var(--theme-primary)]'
                        : 'bg-white border-[#E7E3DC] text-[#6E6259]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}

            {paymentMode === 'Parcial' && (
              <div className="rounded-xl bg-[#FAF8F5] border border-[#E7E3DC] p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#49403A]">
                    Abono recibido ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={totalImporte || undefined}
                    value={abonoInicial}
                    onChange={(e) => setAbonoInicial(e.target.value)}
                    placeholder="0.00"
                    className="w-28 h-9 rounded-lg border border-[#D8D1C7] bg-white px-2.5 text-right text-sm font-mono font-bold text-[#1F1A17]"
                  />
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#6E6259]">Saldo pendiente por cobrar:</span>
                  <span className="font-bold text-red-700 tabular-nums">
                    {formatCurrency(
                      Math.max(
                        0,
                        roundMoney(
                          totalImporte - Math.min(totalImporte, Math.max(0, parseFloat(abonoInicial) || 0))
                        )
                      )
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!selectedRuta || !activeClient || cartItems.length === 0}
            onClick={handleSubmitTicket}
            className="w-full min-h-[48px] rounded-xl bg-[var(--theme-primary)] text-white text-sm font-bold hover:bg-[var(--theme-primary-hover)] disabled:opacity-45 transition-colors"
          >
            Guardar ticket {estimatedNextFolio} en Google Sheets
          </button>

          {(!selectedRuta || !activeClient) && (
            <p className="text-xs text-center text-[#8C7E73]">
              Selecciona fecha, ruta y cliente para habilitar el guardado del ticket.
            </p>
          )}
        </section>
      </div>
        </>
      )}
    </div>
  );
};
