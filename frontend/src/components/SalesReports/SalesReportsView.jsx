import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Download,
  RotateCcw,
  DollarSign,
  ShoppingBag,
  TrendingUp,
  Filter,
  Building2,
  Printer,
  RefreshCw,
  X,
  User,
  FileText,
  Store,
  SlidersHorizontal,
  MoreVertical,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend
} from 'recharts';
import Pagination from '../Pagination';
import ReturnModal from '../ReturnModal';
import TicketModal from '../TicketModal';
import SortIcon from '../ui/SortIcon';
import DatePickerInput from '../ui/DatePickerInput';
import SearchInput from '../ui/SearchInput';
import DropdownSelect from '../ui/DropdownSelect';

const DATE_FILTER_OPTIONS = [
  { value: 'today', label: 'Hoy', icon: Calendar },
  { value: 'week', label: 'Última semana', icon: Calendar },
  { value: 'month', label: 'Último mes', icon: Calendar },
  { value: 'all', label: 'Todas (último año)', icon: Calendar },
  { value: 'custom', label: 'Rango personalizado', icon: Calendar },
];

// Ícono de marca de PedidosYa con la misma forma (className) que un ícono de lucide, para poder
// usarlo como `icon` de un DropdownSelect/opción igual que cualquier otro.
const PedidosyaIcon = ({ className }) => (
  <img src="/pedidosya-icon.png" alt="" className={className} style={{ borderRadius: '2px' }} />
);

const CANAL_FILTER_OPTIONS = [
  { value: 'all', label: 'Todos los canales', isDefault: true, triggerLabel: 'Canal', icon: Store },
  { value: 'local', label: 'Local', icon: Store },
  { value: 'pedidosya', label: 'PedidosYa', icon: PedidosyaIcon },
];

const SalesReportsView = ({
  loading,
  refreshing,
  branches,
  users,
  config,
  afipConfig,
  generatingPdf,
  dateFilter,
  branchFilter,
  userFilter,
  showCanalFilter,
  canalFilter,
  onSetCanalFilter,
  page,
  customDateFrom,
  customDateTo,
  returnModal,
  reprintSale,
  reprintReturns,
  retryingAfip,
  fromCaja,
  canFilterByUser,
  currentUser,
  totalCount,
  itemsPerPage,
  totalPages,
  pagedSales,
  stats,
  dailyData,
  topProducts,
  paymentPieData,
  creditNotes,
  saleCreditNotesMap,
  onSetDateFilter,
  onSetBranchFilter,
  onSetUserFilter,
  onSetPage,
  onSetCustomDateFrom,
  onSetCustomDateTo,
  onResetFilters,
  onSetReturnModal,
  onHandleReprintSale,
  onHandleReprintSaleById,
  reprintModalClosing,
  onCloseReprintModal,
  onHandleExportPDF,
  onExportToXLSX,
  onOpenReturnModal,
  onHandleRetryAfip,
  retryingAfipNc,
  onHandleRetryAfipNc,
  onFetchSales,
  onPrintReprintTicket,
  onSetReprintSale,
  onSetReprintReturns,
  getBranchName,
  getCajeroName,
  getPaymentMethodLabel,
  formatDate,
  formatAmount,
  sortConfig,
  requestSort,
  searchQuery,
  onSetSearchQuery,
}) => {
  const [activeSubTab, setActiveSubTab] = useState('ventas');
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const hasActiveFilters = userFilter !== 'all' || branchFilter !== 'all' || (showCanalFilter && canalFilter !== 'all') || dateFilter !== 'all' || customDateFrom || customDateTo;

  // Card "Total Pedidos Ya": igual que un modal con useModalClose, se queda montada durante la
  // animación de salida en vez de desaparecer de golpe apenas showCanalFilter pasa a false.
  const [pedidosyaCardMounted, setPedidosyaCardMounted] = useState(showCanalFilter);
  const [pedidosyaCardClosing, setPedidosyaCardClosing] = useState(false);
  useEffect(() => {
    if (showCanalFilter) {
      setPedidosyaCardClosing(false);
      setPedidosyaCardMounted(true);
    } else if (pedidosyaCardMounted) {
      setPedidosyaCardClosing(true);
      const delay = document.body.classList.contains('no-animations') ? 0 : 300;
      const t = setTimeout(() => {
        setPedidosyaCardMounted(false);
        setPedidosyaCardClosing(false);
      }, delay);
      return () => clearTimeout(t);
    }
  }, [showCanalFilter]);

  // Paginado client-side: `creditNotes` llega completo (acotado por el
  // backend al rango de fechas filtrado), no por página como `pagedSales`.
  // La búsqueda también es client-side (no dispara un fetch al servidor como
  // la de Ventas), ya que acá ya tenemos todo el listado en memoria.
  const [creditNotesPage, setCreditNotesPage] = useState(1);
  const [creditNotesSearch, setCreditNotesSearch] = useState('');
  useEffect(() => { setCreditNotesPage(1); }, [creditNotes, creditNotesSearch]);
  const filteredCreditNotes = useMemo(() => {
    const term = creditNotesSearch.trim().toLowerCase();
    if (!term) return creditNotes || [];
    return (creditNotes || []).filter(nc =>
      nc.numero_nota_credito?.toLowerCase().includes(term) ||
      nc.numero_factura_original?.toLowerCase().includes(term) ||
      nc.motivo?.toLowerCase().includes(term)
    );
  }, [creditNotes, creditNotesSearch]);
  const creditNotesTotalPages = Math.max(1, Math.ceil(filteredCreditNotes.length / itemsPerPage));
  const pagedCreditNotes = filteredCreditNotes.slice(
    (creditNotesPage - 1) * itemsPerPage,
    creditNotesPage * itemsPerPage
  );

  if (loading) {
    return (
      <div className="p-6">
        <div className="flex items-center justify-center h-64">
          <div className="spinner w-8 h-8"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6" onClick={() => setShowMobileMenu(false)}>
      <div className="mb-6">
        {/* Mobile: título + menú desplegable */}
        <div className="flex items-center justify-between md:hidden">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Reportes de Ventas</h1>
            <p className="text-gray-600">Análisis y estadísticas de ventas</p>
          </div>
          <div className="relative flex-shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setShowMobileMenu(v => !v)}
              className="btn btn-secondary p-2"
            >
              <MoreVertical className="w-5 h-5" />
            </button>
            {showMobileMenu && (
              <div className="absolute right-0 mt-1 w-56 bg-white border border-gray-200 rounded-lg shadow-lg z-20 py-1">
                <button
                  onClick={() => { onHandleExportPDF(); setShowMobileMenu(false); }}
                  className="flex items-center gap-2 w-full px-4 py-2.5 text-sm hover:bg-gray-50 text-gray-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={totalCount === 0 || generatingPdf}
                >
                  <Printer className="w-4 h-4" />
                  {generatingPdf ? 'Generando PDF...' : 'Descargar PDF'}
                </button>
                <button
                  onClick={() => { onExportToXLSX(); setShowMobileMenu(false); }}
                  className="flex items-center gap-2 w-full px-4 py-2.5 text-sm hover:bg-gray-50 text-gray-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={totalCount === 0}
                >
                  <Download className="w-4 h-4" />
                  Exportar Excel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Desktop: layout original */}
        <div className="hidden md:flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 mb-2">Reportes de Ventas</h1>
            <p className="text-gray-600">Análisis y estadísticas de ventas</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={onHandleExportPDF}
              className="btn btn-secondary flex items-center gap-2"
              disabled={totalCount === 0 || generatingPdf}
            >
              <Printer className="w-4 h-4" />
              {generatingPdf ? 'Generando PDF...' : 'Descargar PDF'}
            </button>
            <button
              onClick={onExportToXLSX}
              className="btn btn-secondary"
              disabled={totalCount === 0}
            >
              <Download className="w-4 h-4" />
              Exportar Excel
            </button>
          </div>
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-white rounded-2xl shadow p-6 mb-6">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-gray-500" />
            <span className="font-medium text-gray-700">Filtrar por:</span>
          </div>

          {/* Botón filtros — solo mobile */}
          <button
            type="button"
            onClick={() => setShowMobileFilters(v => !v)}
            className="md:!hidden btn btn-secondary relative flex-shrink-0 ml-auto"
          >
            <SlidersHorizontal className="w-4 h-4" />
            {hasActiveFilters && (
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-blue-500 rounded-full border-2 border-white" />
            )}
          </button>

          {/* Filtros inline — solo desktop */}
          <div className="hidden md:flex items-center gap-4 flex-wrap flex-1">
            {/* Filtro usuario */}
            {fromCaja && !canFilterByUser ? (
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-gray-400" />
                <span className="form-select bg-gray-50 cursor-default text-gray-700">
                  {currentUser?.nombre || 'Mi usuario'}
                </span>
              </div>
            ) : canFilterByUser && users.length > 0 && (
              <DropdownSelect
                icon={User}
                value={userFilter}
                onChange={onSetUserFilter}
                minWidth="12rem"
                options={[
                  { value: 'all', label: 'Todos los usuarios', isDefault: true, triggerLabel: 'Usuario', icon: User },
                  ...users.map(u => ({ value: u.id, label: u.nombre, icon: User })),
                ]}
              />
            )}

            {/* Filtro sucursal */}
            {!canFilterByUser ? (
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-gray-400" />
                <span className="form-select bg-gray-50 cursor-default text-gray-700">
                  {branchFilter && branchFilter !== 'all' ? (branches.find(b => b.id === branchFilter)?.nombre || 'Mi sucursal') : 'Sin sucursal'}
                </span>
              </div>
            ) : (
              <DropdownSelect
                icon={Building2}
                value={branchFilter}
                onChange={onSetBranchFilter}
                minWidth="12rem"
                options={[
                  { value: 'all', label: 'Todas las sucursales', isDefault: true, triggerLabel: 'Sucursal', icon: Building2 },
                  { value: 'global', label: 'Sin sucursal', icon: Building2 },
                  ...branches.map(branch => ({ value: branch.id, label: branch.nombre, icon: Building2 })),
                ]}
              />
            )}

            {/* Filtro canal (Local/PedidosYa) — solo si el módulo está activo y la sucursal elegida
                (o alguna, si está en "todas") tiene tienda PedidosYa propia configurada. Misma
                animación de aparición/desaparición que el filtro "En catálogo" del Catálogo de
                PedidosYa (max-width + opacity, no se desmonta ni empuja el layout de golpe). */}
            <div
              className={`transition-all duration-300 ease-in-out ${showCanalFilter ? 'max-w-[12rem] opacity-100 overflow-visible' : 'max-w-0 opacity-0 overflow-hidden'}`}
            >
              <DropdownSelect
                icon={Store}
                value={canalFilter}
                onChange={onSetCanalFilter}
                className="w-[12rem]"
                options={CANAL_FILTER_OPTIONS}
              />
            </div>

            {/* Filtro fecha */}
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <DropdownSelect
                icon={Calendar}
                value={dateFilter}
                onChange={onSetDateFilter}
                options={DATE_FILTER_OPTIONS}
                minWidth="13rem"
                className="flex-shrink-0"
              />
              {dateFilter === 'custom' && (
                <>
                  <DatePickerInput value={customDateFrom} onChange={onSetCustomDateFrom} style={{ width: '9rem' }} />
                  <DatePickerInput value={customDateTo} onChange={onSetCustomDateTo} style={{ width: '9rem' }} />
                </>
              )}
            </div>
            <button onClick={onResetFilters} className="btn btn-secondary btn-sm flex items-center gap-1.5 flex-shrink-0 ml-auto" title="Restablecer filtros">
              <RotateCcw className="w-3.5 h-3.5" />
              Restablecer
            </button>
          </div>
        </div>

        {/* Panel filtros móvil */}
        {showMobileFilters && (
          <div className="md:hidden mt-3 pt-3 border-t border-gray-100 flex flex-col gap-2">
            {/* Filtro usuario */}
            {fromCaja && !canFilterByUser ? (
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-gray-400" />
                <span className="form-select bg-gray-50 cursor-default text-gray-700">
                  {currentUser?.nombre || 'Mi usuario'}
                </span>
              </div>
            ) : canFilterByUser && users.length > 0 && (
              <DropdownSelect
                icon={User}
                value={userFilter}
                onChange={onSetUserFilter}
                options={[
                  { value: 'all', label: 'Todos los usuarios', isDefault: true, triggerLabel: 'Usuario', icon: User },
                  ...users.map(u => ({ value: u.id, label: u.nombre, icon: User })),
                ]}
                onSelect={() => setShowMobileFilters(false)}
              />
            )}

            {/* Filtro sucursal */}
            {!canFilterByUser ? (
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-gray-400" />
                <span className="form-select bg-gray-50 cursor-default text-gray-700">
                  {branchFilter && branchFilter !== 'all' ? (branches.find(b => b.id === branchFilter)?.nombre || 'Mi sucursal') : 'Sin sucursal'}
                </span>
              </div>
            ) : (
              <DropdownSelect
                icon={Building2}
                value={branchFilter}
                onChange={onSetBranchFilter}
                options={[
                  { value: 'all', label: 'Todas las sucursales', isDefault: true, triggerLabel: 'Sucursal', icon: Building2 },
                  { value: 'global', label: 'Sin sucursal', icon: Building2 },
                  ...branches.map(branch => ({ value: branch.id, label: branch.nombre, icon: Building2 })),
                ]}
                onSelect={() => setShowMobileFilters(false)}
              />
            )}

            {/* Filtro canal */}
            {showCanalFilter && (
              <DropdownSelect
                icon={Store}
                value={canalFilter}
                onChange={onSetCanalFilter}
                options={CANAL_FILTER_OPTIONS}
                onSelect={() => setShowMobileFilters(false)}
              />
            )}

            {/* Filtro fecha */}
            <DropdownSelect
              icon={Calendar}
              value={dateFilter}
              onChange={onSetDateFilter}
              options={DATE_FILTER_OPTIONS}
              onSelect={() => setShowMobileFilters(false)}
            />
            {dateFilter === 'custom' && (
              <div className="flex gap-2">
                <DatePickerInput value={customDateFrom} onChange={onSetCustomDateFrom} style={{ width: '100%' }} />
                <DatePickerInput value={customDateTo} onChange={onSetCustomDateTo} style={{ width: '100%' }} />
              </div>
            )}

            {hasActiveFilters && (
              <button
                onClick={() => { onResetFilters(); setShowMobileFilters(false); }}
                className="btn btn-secondary btn-sm flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restablecer
              </button>
            )}
          </div>
        )}
      </div>

      {/* Tarjetas de estadísticas */}
      <div className="dashboard-grid mb-6">
        <div className="stat-card relative">
          {refreshing && (
            <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-[inherit]">
              <div className="spinner w-6 h-6"></div>
            </div>
          )}
          <div className="stat-header">
            <div className="stat-title">Total Ventas</div>
            <div className="stat-icon"><ShoppingBag className="w-6 h-6" /></div>
          </div>
          <div className="stat-value">{stats.totalSales}</div>
          <p className="text-sm text-gray-500 mt-2">Transacciones procesadas</p>
        </div>

        <div className="stat-card relative">
          {refreshing && (
            <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-[inherit]">
              <div className="spinner w-6 h-6"></div>
            </div>
          )}
          <div className="stat-header">
            <div className="stat-title">Ingresos Totales</div>
            <div className="stat-icon"><DollarSign className="w-6 h-6" /></div>
          </div>
          <div className="stat-value">${formatAmount(stats.totalRevenue)}</div>
          <p className="text-sm text-gray-500 mt-2">Revenue generado</p>
        </div>

        {pedidosyaCardMounted && (
          <div className={`stat-card relative ${pedidosyaCardClosing ? 'stat-card-out' : 'stat-card-in'}`}>
            {refreshing && (
              <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-[inherit]">
                <div className="spinner w-6 h-6"></div>
              </div>
            )}
            <div className="stat-header">
              <div className="stat-title">Total Pedidos Ya</div>
              <div className="stat-icon"><PedidosyaIcon className="w-6 h-6" /></div>
            </div>
            <div className="stat-value">${formatAmount(stats.totalPedidosyaRevenue || 0)}</div>
            <p className="text-sm text-gray-500 mt-2">
              {stats.totalPedidosya || 0} ventas
              {stats.totalSales > 0 && ` — ${((stats.totalPedidosya || 0) / stats.totalSales * 100).toFixed(1)}% del total`}
            </p>
          </div>
        )}

        <div className="stat-card relative">
          {refreshing && (
            <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-[inherit]">
              <div className="spinner w-6 h-6"></div>
            </div>
          )}
          <div className="stat-header">
            <div className="stat-title">Venta Promedio</div>
            <div className="stat-icon"><TrendingUp className="w-6 h-6" /></div>
          </div>
          <div className="stat-value">${formatAmount(stats.averageSale)}</div>
          <p className="text-sm text-gray-500 mt-2">Por transacción</p>
        </div>
      </div>

      {/* Gráficos */}
      {totalCount > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          {/* Ventas por día */}
          <div className="bg-white rounded-2xl shadow p-6 relative">
            {refreshing && (
              <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-2xl">
                <div className="spinner w-6 h-6"></div>
              </div>
            )}
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Ventas por Día</h3>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={dailyData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="fecha" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${v}`} width={60} />
                <Tooltip formatter={(value) => [`$${formatAmount(value)}`, 'Total']} labelFormatter={(l) => `Fecha: ${l}`} />
                <Bar dataKey="total" fill="#16a34a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Métodos de pago */}
          {paymentPieData.length > 0 && (
            <div className="bg-white rounded-2xl shadow p-6 relative">
              {refreshing && (
                <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-2xl">
                  <div className="spinner w-6 h-6"></div>
                </div>
              )}
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Distribución por Método de Pago</h3>
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie
                    data={paymentPieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    dataKey="value"
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                    labelLine={false}
                  >
                    {paymentPieData.map((entry, i) => (
                      <Cell key={i} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => `$${formatAmount(value)}`} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Top 5 productos más vendidos */}
          {topProducts.length > 0 && (
            <div className="bg-white rounded-2xl shadow p-6 relative">
              {refreshing && (
                <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-2xl">
                  <div className="spinner w-6 h-6"></div>
                </div>
              )}
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Top 5 Productos Más Vendidos</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={topProducts} layout="vertical" margin={{ top: 5, right: 40, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v) => `${v} u.`} />
                  <YAxis type="category" dataKey="nombre" tick={{ fontSize: 11 }} width={115} />
                  <Tooltip formatter={(value) => [`${value} unidades`, 'Cantidad vendida']} />
                  <Bar dataKey="cantidad" fill="#2563eb" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {/* Desglose por sucursal (solo cuando no hay filtro de sucursal) */}
      {branchFilter === 'all' && Object.keys(stats.branchStats).length > 1 && (
        <div className="bg-white rounded-2xl shadow p-6 mb-6 relative">
          {refreshing && (
            <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-2xl">
              <div className="spinner w-6 h-6"></div>
            </div>
          )}
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-gray-500" />
            Ventas por Sucursal
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {Object.entries(stats.branchStats).map(([branchId, data]) => (
              <div key={branchId} className="bg-gray-50 rounded-lg p-4">
                <div className="flex justify-between items-center mb-2">
                  <span className="font-medium text-gray-700">{data.nombre}</span>
                  <span className="text-sm text-gray-500">{data.count} ventas</span>
                </div>
                <div className="text-2xl font-bold text-green-600">${formatAmount(data.total)}</div>
                <div className="text-sm text-gray-500">
                  {stats.totalRevenue > 0 ? ((data.total / stats.totalRevenue) * 100).toFixed(1) : 0}% del total
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Métodos de pago */}
      {Object.keys(stats.paymentMethods).length > 0 && (
        <div className="bg-white rounded-2xl shadow p-6 mb-6 relative">
          {refreshing && (
            <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-2xl">
              <div className="spinner w-6 h-6"></div>
            </div>
          )}
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Métodos de Pago</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {Object.entries(stats.paymentMethods).map(([method, data]) => (
              <div key={method} className="bg-gray-50 rounded-lg p-4">
                <div className="flex justify-between items-center mb-2">
                  <span className="font-medium text-gray-700">{getPaymentMethodLabel(method)}</span>
                  <span className="text-sm text-gray-500">{data.count} ventas</span>
                </div>
                <div className="text-2xl font-bold text-green-600">${formatAmount(data.total)}</div>
                <div className="text-sm text-gray-500">
                  {stats.totalRevenue > 0 ? ((data.total / stats.totalRevenue) * 100).toFixed(1) : 0}% del total
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabla de ventas */}
      <div className="table-container flex flex-col sticky relative" style={{ top: '1.5rem', height: 'calc(100vh - 3rem)' }}>
        {refreshing && (
          <div className="absolute inset-0 bg-white/60 flex items-start justify-center pt-24 z-10 rounded-lg">
            <div className="spinner w-8 h-8"></div>
          </div>
        )}
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 p-4 border-b border-gray-200">
          <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1 overflow-x-auto">
            <button
              onClick={() => setActiveSubTab('ventas')}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                activeSubTab === 'ventas' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              Ventas ({totalCount})
              {branchFilter !== 'all' && (
                <span className="ml-2 text-xs font-normal text-gray-500">
                  — {getBranchName(branchFilter)}
                </span>
              )}
            </button>
            {creditNotes && creditNotes.length > 0 && (
              <button
                onClick={() => setActiveSubTab('notas')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                  activeSubTab === 'notas' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Notas de Crédito ({creditNotes.length})
              </button>
            )}
          </div>
          {activeSubTab === 'ventas' ? (
            <SearchInput
              value={searchQuery}
              onChange={onSetSearchQuery}
              placeholder="Factura o producto..."
              wrapperClassName="w-full sm:w-80"
              inputClassName="pl-9 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-full"
            />
          ) : (
            <SearchInput
              value={creditNotesSearch}
              onChange={setCreditNotesSearch}
              placeholder="N° nota, factura o motivo..."
              wrapperClassName="w-full sm:w-80"
              inputClassName="pl-9 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-full"
            />
          )}
        </div>

        {activeSubTab === 'ventas' || !creditNotes || creditNotes.length === 0 ? (
        <>
        <div className="overflow-y-auto flex-1 min-h-0">
            {pagedSales.length === 0 ? (
              <div className="text-center py-12">
                <ShoppingBag className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                <p className="text-gray-500">No hay ventas en el periodo seleccionado</p>
              </div>
            ) : (
          <table className="table table-sticky-head">
            <thead>
              <tr>
                <th onClick={() => requestSort('numero_factura')} className="cursor-pointer select-none hover:bg-gray-50">Factura <SortIcon columnKey="numero_factura" sortConfig={sortConfig} /></th>
                <th className="hidden lg:table-cell cursor-pointer select-none hover:bg-gray-50" onClick={() => requestSort('fecha')}>Fecha <SortIcon columnKey="fecha" sortConfig={sortConfig} /></th>
                <th className="hidden lg:table-cell">Sucursal</th>
                {showCanalFilter && <th className="hidden lg:table-cell">Lugar</th>}
                <th className="hidden lg:table-cell" style={{ textAlign: 'center' }}>Items</th>
                <th className="hidden lg:table-cell" style={{ textAlign: 'right' }}>Subtotal</th>
                <th className="hidden lg:table-cell" style={{ textAlign: 'right' }}>Descuento/Recargo</th>
                <th style={{ textAlign: 'right' }} onClick={() => requestSort('total')} className="cursor-pointer select-none hover:bg-gray-50">Total <SortIcon columnKey="total" sortConfig={sortConfig} /></th>
                <th style={{ textAlign: 'center' }} onClick={() => requestSort('metodo_pago')} className="cursor-pointer select-none hover:bg-gray-50">Método de Pago <SortIcon columnKey="metodo_pago" sortConfig={sortConfig} /></th>
                <th className="hidden md:table-cell">Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {pagedSales.map(sale => (
                <tr key={sale.id}>
                  <td data-mobile="title">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-medium text-blue-600">{sale.numero_factura}</span>
                      {sale.tipo_comprobante
                        ? <span className="text-xs px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 font-medium w-fit">{{ 1: 'Factura A', 6: 'Factura B', 11: 'Factura C' }[sale.tipo_comprobante] || 'Factura'}</span>
                        : <span className="text-xs px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 font-medium w-fit">Ticket</span>
                      }
                      {(saleCreditNotesMap?.[sale.id] || []).map(nc => (
                        <span key={nc.id} className="text-xs px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 font-medium w-fit flex items-center gap-1">
                          <FileText className="w-3 h-3" />{nc.numero_nota_credito}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="hidden lg:table-cell" data-label="Fecha">{formatDate(sale.fecha)}</td>
                  <td className="hidden lg:table-cell" data-label="Sucursal">
                    <span className="flex items-center gap-1 text-sm text-gray-600">
                      <Building2 className="w-3 h-3" />
                      {getBranchName(sale.branch_id)}
                    </span>
                  </td>
                  {showCanalFilter && (
                    <td className="hidden lg:table-cell" data-label="Lugar">
                      {sale.vendido_pedidosya ? (
                        <span className="flex items-center gap-1 text-sm font-medium" style={{ color: '#F70050' }}>
                          <PedidosyaIcon className="w-3.5 h-3.5" />
                          PedidosYa
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-sm text-gray-600">
                          <Store className="w-3 h-3" />
                          Local
                        </span>
                      )}
                    </td>
                  )}
                  <td className="text-center" data-label="Items">
                    <span className="bg-gray-100 text-gray-800 px-2 py-1 rounded-full text-sm">
                      {sale.items.length} productos
                    </span>
                  </td>
                  <td className="hidden lg:table-cell text-right" data-label="Subtotal">${formatAmount(sale.subtotal + (sale.descuento_items || 0))}</td>
                  <td className="hidden lg:table-cell text-right" data-label="Desc./Recargo">
                    {(() => {
                      const originalSubtotal = sale.subtotal + (sale.descuento_items || 0);
                      const adj = sale.total - originalSubtotal - (sale.impuestos || 0);
                      if (Math.abs(adj) < 0.01) return <span className="text-gray-300">—</span>;
                      return (
                        <span className={adj < 0 ? 'text-green-600' : 'text-red-600'}>
                          {adj < 0 ? '-' : '+'} ${formatAmount(Math.abs(adj))}
                        </span>
                      );
                    })()}
                  </td>
                  <td className="text-right" data-label="Total">
                    <span className="font-semibold text-green-600">
                      ${formatAmount(sale.net_total ?? sale.total)}
                    </span>
                  </td>
                  <td className="text-center" data-label="Pago">
                    <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                      sale.pagos?.length > 1
                        ? 'bg-orange-100 text-orange-800'
                        : sale.metodo_pago === 'efectivo'
                        ? 'bg-green-100 text-green-800'
                        : sale.metodo_pago === 'tarjeta'
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-purple-100 text-purple-800'
                    }`}>
                      {sale.pagos?.length > 1 ? 'Dividido' : getPaymentMethodLabel(sale.metodo_pago)}
                    </span>
                  </td>
                  <td className="hidden md:table-cell" data-label="Estado">
                    <div className="flex flex-col gap-1">
                      {sale.estado === 'cancelado' ? (
                        <span className="px-2 py-1 text-xs font-medium rounded-full bg-red-100 text-red-800">Cancelada</span>
                      ) : sale.estado === 'devolucion_parcial' ? (
                        <span className="px-2 py-1 text-xs font-medium rounded-full bg-orange-100 text-orange-800">Dev. parcial</span>
                      ) : (
                        <span className="px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800">Activa</span>
                      )}
                      {sale.afip_estado === 'autorizado' && (
                        <span className="px-2 py-1 text-xs font-medium rounded-full bg-blue-100 text-blue-800">CAE ✓</span>
                      )}
                      {(sale.afip_estado === 'contingencia' || sale.afip_estado === 'error') && (
                        <span className="px-2 py-1 text-xs font-medium rounded-full bg-amber-100 text-amber-800">
                          {sale.afip_estado === 'contingencia' ? 'Contingencia' : 'Error AFIP'}
                        </span>
                      )}
                    </div>
                  </td>
                  <td data-mobile="actions">
                    <div className="flex gap-2 justify-end">
                      <button
                        onClick={() => onHandleReprintSale(sale)}
                        className="btn btn-color-secondary btn-icon-sm"
                        title="Reimprimir ticket"
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                      {sale.estado !== 'cancelado' && (
                        <button
                          onClick={() => onOpenReturnModal(sale)}
                          className="btn btn-tertiary btn-icon-sm"
                          title="Procesar devolución"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                      )}
                      {(sale.afip_estado === 'contingencia' || sale.afip_estado === 'error') && currentUser?.rol === 'admin' && (
                        <button
                          onClick={() => onHandleRetryAfip(sale.id)}
                          disabled={retryingAfip === sale.id}
                          className="btn btn-icon-sm"
                          style={{ background: '#d97706', color: '#fff' }}
                          title="Reintentar obtener CAE"
                        >
                          <RefreshCw className={`w-4 h-4 ${retryingAfip === sale.id ? 'animate-spin' : ''}`} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
            )}
          </div>
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={totalCount}
            itemsPerPage={itemsPerPage}
            onPageChange={onSetPage}
            itemName="ventas"
          />
        </>
        ) : (
          <>
            <div className="overflow-y-auto flex-1 min-h-0">
            {pagedCreditNotes.length === 0 ? (
              <div className="text-center py-12">
                <FileText className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                <p className="text-gray-500">No hay notas de crédito que coincidan con la búsqueda</p>
              </div>
            ) : (
            <table className="table table-sticky-head">
              <thead>
                <tr>
                  <th>N° Nota de Crédito</th>
                  <th>Factura Original</th>
                  <th className="hidden lg:table-cell">Fecha</th>
                  <th className="hidden lg:table-cell">Motivo</th>
                  <th style={{ textAlign: 'right' }}>Total</th>
                  <th style={{ textAlign: 'center' }}>Tipo</th>
                  <th style={{ textAlign: 'center' }}>AFIP</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {pagedCreditNotes.map(nc => (
                  <tr key={nc.id}>
                    <td>
                      <div className="flex flex-col gap-0.5">
                        <span className="font-medium text-amber-700 flex items-center gap-1">
                          <FileText className="w-3.5 h-3.5" />{nc.numero_nota_credito}
                        </span>
                        {nc.nro_comprobante_afip && (
                          <span className="text-xs text-gray-500">
                            Nº {String(nc.nro_comprobante_afip).padStart(8, '0')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => onHandleReprintSaleById(nc.sale_id)}
                        className="text-blue-600 font-medium hover:underline cursor-pointer"
                        title="Ver ticket de la venta"
                      >
                        {nc.numero_factura_original}
                      </button>
                    </td>
                    <td className="hidden lg:table-cell">{formatDate(nc.fecha)}</td>
                    <td className="hidden lg:table-cell text-gray-500 text-sm">
                      {nc.motivo || <span className="text-gray-300">—</span>}
                    </td>
                    <td className="text-right">
                      <span className="font-semibold text-red-600">${formatAmount(nc.total)}</span>
                    </td>
                    <td className="text-center">
                      {nc.tipo === 'total'
                        ? <span className="px-2 py-1 text-xs font-medium rounded-full bg-red-100 text-red-800">Total</span>
                        : <span className="px-2 py-1 text-xs font-medium rounded-full bg-amber-100 text-amber-800">Parcial</span>
                      }
                    </td>
                    <td className="text-center">
                      {nc.afip_estado === 'autorizado' ? (
                        <div className="flex flex-col items-center gap-0.5">
                          <span className="px-2 py-1 text-xs font-medium rounded-full bg-blue-100 text-blue-800">CAE ✓</span>
                          {nc.cae_vencimiento && (
                            <span className="text-xs text-gray-500">
                              Vto: {nc.cae_vencimiento.slice(6,8)}/{nc.cae_vencimiento.slice(4,6)}/{nc.cae_vencimiento.slice(0,4)}
                            </span>
                          )}
                        </div>
                      ) : nc.afip_estado === 'contingencia' ? (
                        <div className="flex flex-col items-center gap-1">
                          <div className="flex items-center gap-1">
                            <span className="px-2 py-1 text-xs font-medium rounded-full bg-amber-100 text-amber-800">Contingencia</span>
                            {currentUser?.rol === 'admin' && (
                              <button
                                onClick={() => onHandleRetryAfipNc(nc.id, nc.tipo_comprobante_nc)}
                                disabled={retryingAfipNc === nc.id}
                                className="btn btn-sm"
                                style={{ background: '#d97706', color: '#fff', padding: '2px 6px' }}
                                title="Reintentar obtener CAE para esta nota de crédito"
                              >
                                <RefreshCw className={`w-3 h-3 ${retryingAfipNc === nc.id ? 'animate-spin' : ''}`} />
                              </button>
                            )}
                          </div>
                          {nc.afip_error && (
                            <span className="text-xs text-red-500 max-w-[160px] text-center leading-tight" title={nc.afip_error}>
                              {nc.afip_error.length > 60 ? nc.afip_error.slice(0, 60) + '…' : nc.afip_error}
                            </span>
                          )}
                        </div>
                      ) : nc.afip_estado === 'no_aplica' ? (
                        <span className="text-gray-300 text-xs">—</span>
                      ) : null}
                    </td>
                    <td>
                      <div className="flex justify-end">
                        <button
                          onClick={() => onHandleReprintSaleById(nc.sale_id)}
                          className="btn btn-color-secondary btn-icon-sm"
                          title="Ver ticket de la venta"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            )}
            </div>
            <Pagination
              currentPage={creditNotesPage}
              totalPages={creditNotesTotalPages}
              totalItems={filteredCreditNotes.length}
              itemsPerPage={itemsPerPage}
              onPageChange={setCreditNotesPage}
              itemName="notas de crédito"
            />
          </>
        )}
      </div>

      {/* Reprint Ticket Modal */}
      <TicketModal
        sale={reprintSale}
        returns={reprintReturns}
        config={config}
        afipConfig={afipConfig}
        cajeroName={getCajeroName(reprintSale?.cajero_id)}
        title="Reimprimir Ticket"
        closing={reprintModalClosing}
        onClose={onCloseReprintModal}
        onPrint={onPrintReprintTicket}
      />

      {/* Return Modal */}
      {returnModal && (
        <ReturnModal
          sale={returnModal.sale}
          returnedQty={returnModal.returnedQty}
          onClose={() => onSetReturnModal(null)}
          onSuccess={onFetchSales}
        />
      )}
    </div>
  );
};

export default SalesReportsView;
