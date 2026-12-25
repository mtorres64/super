import React, { useState } from 'react';
import DatePickerInput from '../ui/DatePickerInput';
import {
  Calendar,
  Download,
  DollarSign,
  ShoppingBag,
  TrendingDown,
  Filter,
  Building2,
  Truck,
  Printer,
  RotateCcw,
  MoreVertical,
  SlidersHorizontal,
} from 'lucide-react';
import SortIcon from '../ui/SortIcon';
import DropdownSelect from '../ui/DropdownSelect';
import Pagination from '../Pagination';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer
} from 'recharts';

const DATE_FILTER_OPTIONS = [
  { value: 'today', label: 'Hoy', icon: Calendar },
  { value: 'week', label: 'Última semana', icon: Calendar },
  { value: 'month', label: 'Último mes', icon: Calendar },
  { value: 'all', label: 'Todas', icon: Calendar },
  { value: 'custom', label: 'Rango personalizado', icon: Calendar },
];

const PurchasesReportView = ({
  loading,
  refreshing,
  pagedCompras,
  stats,
  dailyData,
  topProveedores,
  branches,
  proveedores,
  dateFilter,
  setDateFilter,
  branchFilter,
  setBranchFilter,
  proveedorFilter,
  setProveedorFilter,
  customDateFrom,
  setCustomDateFrom,
  customDateTo,
  setCustomDateTo,
  onResetFilters,
  page,
  totalPages,
  totalCount,
  itemsPerPage,
  onSetPage,
  generatingPdf,
  handleExportPDF,
  exportToXLSX,
  formatDate,
  formatTime,
  formatAmount,
  getBranchName,
  getProveedorName,
  sortConfig,
  requestSort,
}) => {
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const hasActiveFilters = branchFilter !== 'all' || proveedorFilter !== 'all' || dateFilter !== 'month' || customDateFrom || customDateTo;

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
            <h1 className="text-3xl font-bold text-gray-900">Reporte de Compras</h1>
            <p className="text-gray-600">Análisis y estadísticas de compras a proveedores</p>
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
                  onClick={() => { handleExportPDF(); setShowMobileMenu(false); }}
                  className="flex items-center gap-2 w-full px-4 py-2.5 text-sm hover:bg-gray-50 text-gray-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={totalCount === 0 || generatingPdf}
                >
                  <Printer className="w-4 h-4" />
                  {generatingPdf ? 'Generando PDF...' : 'Descargar PDF'}
                </button>
                <button
                  onClick={() => { exportToXLSX(); setShowMobileMenu(false); }}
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
            <h1 className="text-3xl font-bold text-gray-900 mb-2">Reporte de Compras</h1>
            <p className="text-gray-600">Análisis y estadísticas de compras a proveedores</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleExportPDF}
              className="btn btn-secondary flex items-center gap-2"
              disabled={totalCount === 0 || generatingPdf}
            >
              <Printer className="w-4 h-4" />
              {generatingPdf ? 'Generando PDF...' : 'Descargar PDF'}
            </button>
            <button
              onClick={exportToXLSX}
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
            {/* Filtro sucursal */}
            <DropdownSelect
              icon={Building2}
              value={branchFilter}
              onChange={setBranchFilter}
              minWidth="12rem"
              options={[
                { value: 'all', label: 'Todas las sucursales', isDefault: true, triggerLabel: 'Sucursal', icon: Building2 },
                ...branches.map(branch => ({ value: branch.id, label: branch.nombre, icon: Building2 })),
              ]}
            />

            {/* Filtro proveedor */}
            <DropdownSelect
              icon={Truck}
              value={proveedorFilter}
              onChange={setProveedorFilter}
              minWidth="12rem"
              options={[
                { value: 'all', label: 'Todos los proveedores', isDefault: true, triggerLabel: 'Proveedor', icon: Truck },
                ...proveedores.map(prov => ({ value: prov.id, label: prov.nombre, icon: Truck })),
              ]}
            />

            {/* Filtro fecha */}
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <DropdownSelect
                icon={Calendar}
                value={dateFilter}
                onChange={setDateFilter}
                options={DATE_FILTER_OPTIONS}
                minWidth="13rem"
                className="flex-shrink-0"
              />
              {dateFilter === 'custom' && (
                <>
                  <DatePickerInput value={customDateFrom} onChange={setCustomDateFrom} style={{ width: '9rem' }} />
                  <DatePickerInput value={customDateTo} onChange={setCustomDateTo} style={{ width: '9rem' }} />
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
            {/* Filtro sucursal */}
            <DropdownSelect
              icon={Building2}
              value={branchFilter}
              onChange={setBranchFilter}
              options={[
                { value: 'all', label: 'Todas las sucursales', isDefault: true, triggerLabel: 'Sucursal', icon: Building2 },
                ...branches.map(branch => ({ value: branch.id, label: branch.nombre, icon: Building2 })),
              ]}
              onSelect={() => setShowMobileFilters(false)}
            />

            {/* Filtro proveedor */}
            <DropdownSelect
              icon={Truck}
              value={proveedorFilter}
              onChange={setProveedorFilter}
              options={[
                { value: 'all', label: 'Todos los proveedores', isDefault: true, triggerLabel: 'Proveedor', icon: Truck },
                ...proveedores.map(prov => ({ value: prov.id, label: prov.nombre, icon: Truck })),
              ]}
              onSelect={() => setShowMobileFilters(false)}
            />

            {/* Filtro fecha */}
            <DropdownSelect
              icon={Calendar}
              value={dateFilter}
              onChange={setDateFilter}
              options={DATE_FILTER_OPTIONS}
              onSelect={() => setShowMobileFilters(false)}
            />
            {dateFilter === 'custom' && (
              <div className="flex gap-2">
                <DatePickerInput value={customDateFrom} onChange={setCustomDateFrom} style={{ width: '100%' }} />
                <DatePickerInput value={customDateTo} onChange={setCustomDateTo} style={{ width: '100%' }} />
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
            <div className="stat-title">Total Compras</div>
            <div className="stat-icon"><ShoppingBag className="w-6 h-6" /></div>
          </div>
          <div className="stat-value">{stats.totalCompras}</div>
          <p className="text-sm text-gray-500 mt-2">Facturas registradas</p>
        </div>

        <div className="stat-card relative">
          {refreshing && (
            <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-[inherit]">
              <div className="spinner w-6 h-6"></div>
            </div>
          )}
          <div className="stat-header">
            <div className="stat-title">Total Gastado</div>
            <div className="stat-icon"><DollarSign className="w-6 h-6" /></div>
          </div>
          <div className="stat-value">${formatAmount(stats.totalGastado)}</div>
          <p className="text-sm text-gray-500 mt-2">Inversión en compras</p>
        </div>

        <div className="stat-card relative">
          {refreshing && (
            <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-[inherit]">
              <div className="spinner w-6 h-6"></div>
            </div>
          )}
          <div className="stat-header">
            <div className="stat-title">Compra Promedio</div>
            <div className="stat-icon"><TrendingDown className="w-6 h-6" /></div>
          </div>
          <div className="stat-value">${formatAmount(stats.promedio)}</div>
          <p className="text-sm text-gray-500 mt-2">Por factura</p>
        </div>
      </div>

      {/* Gráficos */}
      {totalCount > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          {/* Compras por día */}
          <div className="bg-white rounded-2xl shadow p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Compras por Día</h3>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={dailyData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="fecha" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${v}`} width={60} />
                <Tooltip formatter={(value) => [`$${formatAmount(value)}`, 'Total']} labelFormatter={(l) => `Fecha: ${l}`} />
                <Bar dataKey="total" fill="#ea580c" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Top proveedores */}
          {topProveedores.length > 0 && (
            <div className="bg-white rounded-2xl shadow p-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Top Proveedores</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart
                  data={topProveedores}
                  layout="vertical"
                  margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v) => `$${v}`} />
                  <YAxis type="category" dataKey="nombre" tick={{ fontSize: 11 }} width={80} />
                  <Tooltip formatter={(value) => [`$${formatAmount(value)}`, 'Total']} />
                  <Bar dataKey="total" fill="#f97316" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {/* Desglose por sucursal */}
      {branchFilter === 'all' && Object.keys(stats.byBranch).length > 1 && (
        <div className="bg-white rounded-2xl shadow p-6 mb-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-gray-500" />
            Compras por Sucursal
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {Object.entries(stats.byBranch).map(([key, data]) => (
              <div key={key} className="bg-gray-50 rounded-lg p-4">
                <div className="flex justify-between items-center mb-2">
                  <span className="font-medium text-gray-700">{data.nombre}</span>
                  <span className="text-sm text-gray-500">{data.count} compras</span>
                </div>
                <div className="text-2xl font-bold text-orange-600">${formatAmount(data.total)}</div>
                <div className="text-sm text-gray-500">
                  {stats.totalGastado > 0 ? ((data.total / stats.totalGastado) * 100).toFixed(1) : 0}% del total
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Desglose por proveedor */}
      {proveedorFilter === 'all' && Object.keys(stats.byProveedor).length > 0 && (
        <div className="bg-white rounded-2xl shadow p-6 mb-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Truck className="w-5 h-5 text-gray-500" />
            Compras por Proveedor
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {Object.entries(stats.byProveedor).map(([key, data]) => (
              <div key={key} className="bg-gray-50 rounded-lg p-4">
                <div className="flex justify-between items-center mb-2">
                  <span className="font-medium text-gray-700">{data.nombre}</span>
                  <span className="text-sm text-gray-500">{data.count} facturas</span>
                </div>
                <div className="text-2xl font-bold text-orange-600">${formatAmount(data.total)}</div>
                <div className="text-sm text-gray-500">
                  {stats.totalGastado > 0 ? ((data.total / stats.totalGastado) * 100).toFixed(1) : 0}% del total
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabla de compras */}
      <div className="table-container">
        <div className="flex justify-between items-center p-4 border-b border-gray-200">
          <h3 className="text-lg font-semibold text-gray-900">
            Historial de Compras ({totalCount})
          </h3>
        </div>

        {pagedCompras.length === 0 ? (
          <div className="text-center py-12">
            <ShoppingBag className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500">No hay compras en el periodo seleccionado</p>
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th onClick={() => requestSort('numero_factura')} className="cursor-pointer select-none hover:bg-gray-50">Factura <SortIcon columnKey="numero_factura" sortConfig={sortConfig} /></th>
                <th onClick={() => requestSort('created_at')} className="cursor-pointer select-none hover:bg-gray-50">Fecha <SortIcon columnKey="created_at" sortConfig={sortConfig} /></th>
                <th onClick={() => requestSort('proveedor_nombre')} className="cursor-pointer select-none hover:bg-gray-50">Proveedor <SortIcon columnKey="proveedor_nombre" sortConfig={sortConfig} /></th>
                <th style={{ textAlign: 'center' }}>Items</th>
                <th style={{ textAlign: 'right' }}>Subtotal</th>
                <th style={{ textAlign: 'right' }}>Impuestos</th>
                <th style={{ textAlign: 'right' }} onClick={() => requestSort('total')} className="cursor-pointer select-none hover:bg-gray-50">Total <SortIcon columnKey="total" sortConfig={sortConfig} /></th>
              </tr>
            </thead>
            <tbody>
              {pagedCompras.map(compra => (
                <tr key={compra.id}>
                  <td data-mobile="title">
                    <span className="font-medium text-blue-600">{compra.numero_factura}</span>
                  </td>
                  <td data-label="Fecha">
                    <div>{formatDate(compra.fecha)}</div>
                    {compra.created_at && <div className="text-xs text-gray-400">{formatTime(compra.created_at)}</div>}
                  </td>
                  <td data-label="Proveedor">
                    <span className="flex items-center gap-1 text-sm text-gray-600">
                      <Truck className="w-3 h-3" />
                      {getProveedorName(compra.proveedor_id)}
                    </span>
                  </td>
                  <td data-label="Items" className="text-center">
                    <span className="bg-gray-100 text-gray-800 px-2 py-1 rounded-full text-sm">
                      {compra.items.length} productos
                    </span>
                  </td>
                  <td data-label="Subtotal" className="text-right">${formatAmount(compra.subtotal)}</td>
                  <td data-label="Impuestos" className="text-right">${formatAmount(compra.impuestos)}</td>
                  <td data-label="Total" className="text-right">
                    <span className="font-semibold text-orange-600">${formatAmount(compra.total)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalItems={totalCount}
          itemsPerPage={itemsPerPage}
          onPageChange={onSetPage}
          itemName="compras"
        />
      </div>
    </div>
  );
};

export default PurchasesReportView;
