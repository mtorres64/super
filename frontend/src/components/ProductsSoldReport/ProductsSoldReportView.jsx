import React, { useState } from 'react';
import DatePickerInput from '../ui/DatePickerInput';
import {
  Calendar,
  Download,
  DollarSign,
  Package,
  Hash,
  Filter,
  Tag,
  Printer,
  ShoppingCart,
  Building2,
  RotateCcw,
  TrendingUp,
  MoreVertical,
  SlidersHorizontal,
} from 'lucide-react';
import SortIcon from '../ui/SortIcon';
import PaginationView from '../Pagination/PaginationView';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer
} from 'recharts';
import ProductMovementsModal from './ProductMovementsModal';
import AutocompleteSelect from '../ui/AutocompleteSelect';
import DropdownSelect from '../ui/DropdownSelect';

const DATE_FILTER_OPTIONS = [
  { value: 'today', label: 'Hoy', icon: Calendar },
  { value: 'week', label: 'Última semana', icon: Calendar },
  { value: 'month', label: 'Último mes', icon: Calendar },
  { value: 'all', label: 'Todas las fechas', icon: Calendar },
  { value: 'custom', label: 'Rango personalizado', icon: Calendar },
];

const ProductsSoldReportView = ({
  refreshing,
  pagedItems,
  sortedItems,
  sortConfig,
  requestSort,
  stats,
  topProductos,
  branches,
  categorias,
  productosParaFiltro,
  dateFilter,
  setDateFilter,
  branchFilter,
  setBranchFilter,
  categoriaFilter,
  setCategoriaFilter,
  productoFilter,
  setProductoFilter,
  customDateFrom,
  setCustomDateFrom,
  customDateTo,
  setCustomDateTo,
  onResetFilters,
  generatingPdf,
  handleExportPDF,
  exportToXLSX,
  formatAmount,
  page,
  setPage,
  totalPages,
  itemsPerPage,
  selectedProductoNombre,
  movimientosRange,
  config,
  afipConfig,
  movimientosProducto,
  movimientosBranchId,
  onVerMovimientos,
  movimientosClosing,
  onCloseMovimientos,
}) => {
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const hasActiveFilters = dateFilter !== 'all' || customDateFrom || customDateTo || branchFilter !== 'all' || categoriaFilter !== 'all' || productoFilter !== 'all';

  return (
    <div className="p-6" onClick={() => setShowMobileMenu(false)}>
      <div className="mb-6">
        {/* Mobile: título + menú desplegable */}
        <div className="flex items-center justify-between md:hidden">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Productos Vendidos</h1>
            <p className="text-gray-600">Cantidad de unidades vendidas por producto en el período</p>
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
                  disabled={sortedItems.length === 0 || generatingPdf}
                >
                  <Printer className="w-4 h-4" />
                  {generatingPdf ? 'Generando PDF...' : 'Descargar PDF'}
                </button>
                <button
                  onClick={() => { exportToXLSX(); setShowMobileMenu(false); }}
                  className="flex items-center gap-2 w-full px-4 py-2.5 text-sm hover:bg-gray-50 text-gray-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={sortedItems.length === 0}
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
            <h1 className="text-3xl font-bold text-gray-900 mb-2">Productos Vendidos</h1>
            <p className="text-gray-600">Cantidad de unidades vendidas por producto en el período</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleExportPDF}
              className="btn btn-secondary flex items-center gap-2"
              disabled={sortedItems.length === 0 || generatingPdf}
            >
              <Printer className="w-4 h-4" />
              {generatingPdf ? 'Generando PDF...' : 'Descargar PDF'}
            </button>
            <button
              onClick={exportToXLSX}
              className="btn btn-secondary flex items-center gap-2"
              disabled={sortedItems.length === 0}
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
            {/* Período */}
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

            {/* Sucursal */}
            {branches.length > 1 && (
              <DropdownSelect
                icon={Building2}
                value={branchFilter}
                onChange={setBranchFilter}
                minWidth="12rem"
                options={[
                  { value: 'all', label: 'Todas las sucursales', isDefault: true, triggerLabel: 'Sucursal', icon: Building2 },
                  ...branches.map(b => ({ value: b.id, label: b.nombre, icon: Building2 })),
                ]}
              />
            )}

            {/* Categoría */}
            <DropdownSelect
              icon={Tag}
              value={categoriaFilter}
              onChange={setCategoriaFilter}
              minWidth="16rem"
              options={[
                { value: 'all', label: 'Todas las categorías', isDefault: true, triggerLabel: 'Categoría', icon: Tag },
                ...categorias.map(c => ({ value: c.id, label: c.nombre, icon: Tag })),
              ]}
            />

            {/* Producto */}
            <AutocompleteSelect
              icon={Package}
              wrapperClassName="flex-shrink-0"
              style={{ width: '30rem' }}
              inputClassName="form-select"
              options={productosParaFiltro.map(p => p.nombre)}
              value={selectedProductoNombre || ''}
              onSelect={(label) => setProductoFilter(label.toLowerCase())}
              onClear={() => setProductoFilter('all')}
              placeholder="Todos los productos"
              historyKey="productos_vendidos_producto"
            />
            <button onClick={onResetFilters} className="btn btn-secondary btn-sm flex items-center gap-1.5 flex-shrink-0 ml-auto" title="Restablecer filtros">
              <RotateCcw className="w-3.5 h-3.5" />
              Restablecer
            </button>
          </div>
        </div>

        {/* Panel filtros móvil */}
        {showMobileFilters && (
          <div className="md:hidden mt-3 pt-3 border-t border-gray-100 flex flex-col gap-2">
            {/* Período */}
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

            {/* Sucursal */}
            {branches.length > 1 && (
              <DropdownSelect
                icon={Building2}
                value={branchFilter}
                onChange={setBranchFilter}
                options={[
                  { value: 'all', label: 'Todas las sucursales', isDefault: true, triggerLabel: 'Sucursal', icon: Building2 },
                  ...branches.map(b => ({ value: b.id, label: b.nombre, icon: Building2 })),
                ]}
                onSelect={() => setShowMobileFilters(false)}
              />
            )}

            {/* Categoría */}
            <DropdownSelect
              icon={Tag}
              value={categoriaFilter}
              onChange={setCategoriaFilter}
              options={[
                { value: 'all', label: 'Todas las categorías', isDefault: true, triggerLabel: 'Categoría', icon: Tag },
                ...categorias.map(c => ({ value: c.id, label: c.nombre, icon: Tag })),
              ]}
              onSelect={() => setShowMobileFilters(false)}
            />

            {/* Producto */}
            <AutocompleteSelect
              icon={Package}
              wrapperClassName="w-full"
              style={{ width: '100%' }}
              inputClassName="form-input"
              options={productosParaFiltro.map(p => p.nombre)}
              value={selectedProductoNombre || ''}
              onSelect={(label) => { setProductoFilter(label.toLowerCase()); setShowMobileFilters(false); }}
              onClear={() => setProductoFilter('all')}
              placeholder="Todos los productos"
              historyKey="productos_vendidos_producto"
            />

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

      {/* KPIs */}
      <div className="dashboard-grid mb-6">
        <div className="stat-card relative">
          {refreshing && (
            <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-[inherit]">
              <div className="spinner w-6 h-6"></div>
            </div>
          )}
          <div className="stat-header">
            <div className="stat-title">Productos Distintos</div>
            <div className="stat-icon"><Package className="w-6 h-6" /></div>
          </div>
          <div className="stat-value">{stats.totalProductos}</div>
          <p className="text-sm text-gray-500 mt-2">Referencias vendidas</p>
        </div>

        <div className="stat-card relative">
          {refreshing && (
            <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-[inherit]">
              <div className="spinner w-6 h-6"></div>
            </div>
          )}
          <div className="stat-header">
            <div className="stat-title">Total Unidades</div>
            <div className="stat-icon"><Hash className="w-6 h-6" /></div>
          </div>
          <div className="stat-value">{stats.totalUnidades.toFixed(0)}</div>
          <p className="text-sm text-gray-500 mt-2">Unidades vendidas</p>
        </div>

        <div className="stat-card relative">
          {refreshing && (
            <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-[inherit]">
              <div className="spinner w-6 h-6"></div>
            </div>
          )}
          <div className="stat-header">
            <div className="stat-title">Total Recaudado</div>
            <div className="stat-icon"><DollarSign className="w-6 h-6" /></div>
          </div>
          <div className="stat-value">${formatAmount(stats.totalRecaudado)}</div>
          <p className="text-sm text-gray-500 mt-2">Por productos filtrados</p>
        </div>
      </div>

      {/* Gráfico top 10 */}
      {topProductos.length > 0 && (
        <div className="bg-white rounded-2xl shadow p-6 mb-6 relative">
          {refreshing && (
            <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-2xl">
              <div className="spinner w-6 h-6"></div>
            </div>
          )}
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Top 10 — Más vendidos (unidades)</h3>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart
              data={topProductos}
              layout="vertical"
              margin={{ top: 5, right: 30, left: 10, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="nombre" tick={{ fontSize: 11 }} width={120} />
              <Tooltip formatter={(v) => [v, 'Unidades']} />
              <Bar dataKey="cantidad" fill="#16a34a" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Tabla */}
      <div className="table-container relative">
        {refreshing && (
          <div className="absolute inset-0 bg-white/60 flex items-start justify-center pt-24 z-10 rounded-lg">
            <div className="spinner w-8 h-8"></div>
          </div>
        )}
        <div className="flex justify-between items-center p-4 border-b border-gray-200">
          <h3 className="text-lg font-semibold text-gray-900">
            Detalle por Producto ({sortedItems.length})
          </h3>
          {productoFilter !== 'all' && selectedProductoNombre && (
            <button
              onClick={() => onVerMovimientos(selectedProductoNombre, branchFilter)}
              className="btn btn-secondary btn-sm flex items-center gap-1.5"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Ver movimientos
            </button>
          )}
        </div>

        {sortedItems.length === 0 ? (
          <div className="text-center py-12">
            <ShoppingCart className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500">No hay ventas en el período seleccionado</p>
          </div>
        ) : (
          <>
            <table className="table">
              <thead>
                <tr>
                  <th
                    onClick={() => requestSort('nombre')}
                    className="cursor-pointer select-none hover:bg-gray-50"
                  >
                    Producto <SortIcon columnKey="nombre" sortConfig={sortConfig} />
                  </th>
                  <th
                    onClick={() => requestSort('branch_nombre')}
                    className="cursor-pointer select-none hover:bg-gray-50"
                  >
                    Sucursal <SortIcon columnKey="branch_nombre" sortConfig={sortConfig} />
                  </th>
                  <th
                    onClick={() => requestSort('categoria_nombre')}
                    className="cursor-pointer select-none hover:bg-gray-50"
                  >
                    Categoría <SortIcon columnKey="categoria_nombre" sortConfig={sortConfig} />
                  </th>
                  <th
                    style={{ textAlign: 'center' }}
                    onClick={() => requestSort('cantidad_vendida')}
                    className="cursor-pointer select-none hover:bg-gray-50"
                  >
                    Cant. Vendida <SortIcon columnKey="cantidad_vendida" sortConfig={sortConfig} />
                  </th>
                  <th
                    style={{ textAlign: 'center' }}
                    onClick={() => requestSort('stock_actual')}
                    className="cursor-pointer select-none hover:bg-gray-50"
                  >
                    Stock Actual <SortIcon columnKey="stock_actual" sortConfig={sortConfig} />
                  </th>
                  <th
                    style={{ textAlign: 'right' }}
                    onClick={() => requestSort('precio_promedio')}
                    className="cursor-pointer select-none hover:bg-gray-50"
                  >
                    Precio Prom. <SortIcon columnKey="precio_promedio" sortConfig={sortConfig} />
                  </th>
                  <th
                    style={{ textAlign: 'center' }}
                    onClick={() => requestSort('num_ventas')}
                    className="cursor-pointer select-none hover:bg-gray-50"
                  >
                    N° Ventas <SortIcon columnKey="num_ventas" sortConfig={sortConfig} />
                  </th>
                  <th
                    style={{ textAlign: 'right' }}
                    onClick={() => requestSort('total_recaudado')}
                    className="cursor-pointer select-none hover:bg-gray-50"
                  >
                    Total <SortIcon columnKey="total_recaudado" sortConfig={sortConfig} />
                  </th>
                  <th style={{ width: '1rem' }}></th>
                </tr>
              </thead>
              <tbody>
                {pagedItems.map((p, i) => (
                  <tr key={`${p.nombre}-${p.branch_id}-${i}`}>
                    <td data-mobile="title">
                      <span className="font-medium text-gray-900">{p.nombre}</span>
                    </td>
                    <td data-label="Sucursal">
                      <span className="flex items-center gap-1 text-sm text-gray-600">
                        <Building2 className="w-3 h-3" />
                        {p.branch_nombre}
                      </span>
                    </td>
                    <td data-label="Categoría">
                      <span className="flex items-center gap-1 text-sm text-gray-600">
                        <Tag className="w-3 h-3" />
                        {p.categoria_nombre}
                      </span>
                    </td>
                    <td data-label="Cant. Vendida" className="text-center">
                      <span className="font-semibold text-gray-800">
                        {Number.isInteger(p.cantidad_vendida) ? p.cantidad_vendida : p.cantidad_vendida.toFixed(2)}
                      </span>
                    </td>
                    <td data-label="Stock Actual" className="text-center">
                      <span className={`font-semibold ${p.stock_actual <= 0 ? 'text-red-600' : p.stock_actual <= 5 ? 'text-yellow-600' : 'text-gray-800'}`}>
                        {p.stock_actual}
                      </span>
                    </td>
                    <td data-label="Precio Prom." className="text-right text-gray-600">
                      ${formatAmount(p.precio_promedio)}
                    </td>
                    <td data-label="N° Ventas" className="text-center">
                      <span className="bg-gray-100 text-gray-800 px-2 py-1 rounded-full text-sm">
                        {p.num_ventas}
                      </span>
                    </td>
                    <td data-label="Total" className="text-right">
                      <span className="font-semibold text-green-700">
                        ${formatAmount(p.total_recaudado)}
                      </span>
                    </td>
                    <td className="text-center">
                      <button
                        onClick={() => onVerMovimientos(p.nombre, p.branch_id)}
                        className="btn btn-color-secondary btn-icon-sm"
                        title="Ver movimientos"
                      >
                        <TrendingUp className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <PaginationView
              currentPage={page}
              totalPages={totalPages}
              totalItems={sortedItems.length}
              itemsPerPage={itemsPerPage}
              onPageChange={setPage}
              itemName="productos"
            />
          </>
        )}
      </div>

      {(movimientosProducto || movimientosClosing) && (
        <ProductMovementsModal
          producto={movimientosProducto}
          fechaDesde={movimientosRange?.desde}
          fechaHasta={movimientosRange?.hasta}
          branchId={movimientosBranchId}
          branches={branches}
          closing={movimientosClosing}
          onClose={onCloseMovimientos}
          config={config}
          afipConfig={afipConfig}
        />
      )}
    </div>
  );
};

export default ProductsSoldReportView;
