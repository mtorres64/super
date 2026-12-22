import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ShoppingBag,
  Plus,
  RotateCcw,
  Edit,
  Trash2,
  Save,
  X,
  Building2,
  FileText,
  Package,
  Truck,
  Calendar,
  Hash,
  GitBranch,
  ChevronDown,
  Printer,
  MoreVertical,
  SlidersHorizontal
} from 'lucide-react';
import SortIcon from '../ui/SortIcon';
import DatePickerInput from '../ui/DatePickerInput';
import SearchInput from '../ui/SearchInput';
import DropdownSelect from '../ui/DropdownSelect';

const DATE_FILTER_OPTIONS = [
  { value: 'today', label: 'Hoy', icon: Calendar },
  { value: 'week', label: 'Última semana', icon: Calendar },
  { value: 'month', label: 'Último mes', icon: Calendar },
  { value: 'all', label: 'Todas', icon: Calendar },
  { value: 'custom', label: 'Rango personalizado', icon: Calendar },
];
import DistribuirModal from './DistribuirModal';
import DistribuirPedidosYaModal from './DistribuirPedidosYaModal';
import RemitoModal from './RemitoModal';
import NuevoProductoModal from '../ProductManagement/NuevoProductoModal';
import Pagination from '../Pagination';
import { useFormValidation } from '../../hooks/useFormValidation';
import FieldError from '../ui/FieldError';

// Foto del catálogo de PedidosYa junto al resultado de búsqueda de productos (autocomplete de ítems
// de la factura); el badge queda en color si el producto está publicado en PedidosYa para la sucursal
// elegida, y en gris si no, igual que en el resto de las pantallas que usan esta misma convención.
function AutocompletePedidosyaAvatar({ imageUrl, activo }) {
  const [errored, setErrored] = useState(false);
  if (imageUrl && !errored) {
    return (
      <div className="relative w-7 h-7 flex-shrink-0">
        <img
          src={imageUrl}
          alt=""
          className="w-7 h-7 rounded-full object-cover bg-gray-100"
          onError={() => setErrored(true)}
        />
        {activo !== undefined && activo !== null && (
          <img
            src="/pedidosya-icon.png"
            alt="PedidosYa"
            title={activo ? 'Publicado en PedidosYa' : 'No publicado en PedidosYa'}
            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-1 ring-white bg-white${activo ? '' : ' grayscale opacity-60'}`}
          />
        )}
      </div>
    );
  }
  return (
    <div className="w-7 h-7 rounded-full bg-gray-100 flex-shrink-0 flex items-center justify-center">
      <Package className="w-3.5 h-3.5 text-gray-400" />
    </div>
  );
}

const COMPRA_RULES = {
  fecha: { required: true, message: 'La fecha es obligatoria' },
};
const PROVEEDOR_RULES = {
  nombre: { required: true, message: 'El nombre es obligatorio' },
};

const ComprasView = ({
  pedidosyaEnabled,
  activeTab,
  setActiveTab,
  compras,
  loadingCompras,
  showCompraModal,
  editingCompra,
  compraForm,
  setCompraForm,
  searchCompra,
  setSearchCompra,
  branches,
  categories,
  branchProducts,
  openAutocompleteIndex,
  setOpenAutocompleteIndex,
  dropdownPos,
  descInputRefs,
  cantidadInputRefs,
  costoInputRefs,
  autoUpdatePrices,
  proveedores,
  loadingProveedores,
  showProveedorModal,
  editingProveedor,
  proveedorForm,
  setProveedorForm,
  searchProveedor,
  setSearchProveedor,
  filteredCompras,
  filteredProveedores,
  comprasSortConfig,
  comprasRequestSort,
  proveedoresSortConfig,
  proveedoresRequestSort,
  compraModalClosing,
  proveedorModalClosing,
  openCompraModal,
  closeCompraModalAnim,
  openProveedorModal,
  closeProveedorModalAnim,
  handleCompraSubmit,
  handleDeleteCompra,
  showDeleteModal,
  deleteTarget,
  deleteModalClosing,
  closeDeleteModalAnim,
  confirmDeleteCompra,
  autocompleteHighlight,
  handleItemChange,
  handleSelectProduct,
  handleDescriptionFocus,
  handleDescriptionKeyDown,
  handleCantidadKeyDown,
  handleCostoKeyDown,
  handleImpuestosChange,
  handleProveedorSubmit,
  handleToggleProveedor,
  handleToggleAllPrices,
  addItem,
  removeItem,
  getAutocompleteOptions,
  handleSucursalChange,
  formatDate,
  formatTime,
  formatMoney,
  distribuirModal,
  distribuirForm,
  distribuirLoading,
  distribuirModalClosing,
  handleOpenDistribuirModal,
  closeDistribuirModalAnim,
  handleSucursalDistribuirChange,
  handleDistribuirOpcionChange,
  handleDistribuirItemChange,
  handleDistribuirSubmit,
  pedidosyaModal,
  pedidosyaApplying,
  pedidosyaModalClosing,
  closePedidosyaModalAnim,
  handlePedidosyaItemChange,
  handlePedidosyaItemToggle,
  handlePedidosyaToggleAll,
  handlePedidosyaSubmit,
  remitoModal,
  remitoModalClosing,
  handleOpenRemitoModal,
  closeRemitoModalAnim,
  comprasConfig,
  globalProducts,
  totalComprasItems,
  currentComprasPage,
  totalComprasPages,
  comprasPerPage,
  onComprasPageChange,
  totalProveedoresItems,
  currentProveedoresPage,
  totalProveedoresPages,
  onProveedoresPageChange,
  showNuevoProductoModal,
  nuevoProductoInitialNombre,
  openNuevoProductoModal,
  closeNuevoProductoModal,
  handleNuevoProductoCreated,
  newlyCreatedIndices,
  dateFilter,
  onSetDateFilter,
  customDateFrom,
  onSetCustomDateFrom,
  customDateTo,
  onSetCustomDateTo,
  onResetFilters,
}) => {
  const compraV = useFormValidation(COMPRA_RULES);
  const proveedorV = useFormValidation(PROVEEDOR_RULES);

  const [expandedRows, setExpandedRows] = React.useState(new Set());
  const toggleRowExpanded = (id) => setExpandedRows(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  return (
    <div className="h-full flex flex-col" onClick={() => setShowMobileMenu(false)}>
      {/* Tabs */}
      <div className="bg-white border-b border-gray-200 px-6">
        <div className="flex gap-0">
          <button
            onClick={() => setActiveTab('facturas')}
            className={`flex items-center gap-2 px-5 py-4 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'facturas'
                ? 'border-primary text-primary'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            <FileText className="w-4 h-4" />
            Facturas
          </button>
          <button
            onClick={() => setActiveTab('proveedores')}
            className={`flex items-center gap-2 px-5 py-4 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'proveedores'
                ? 'border-primary text-primary'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            <Building2 className="w-4 h-4" />
            Proveedores
          </button>
        </div>
      </div>

      <div className="p-6 flex-1 min-h-0 flex flex-col">
      {/* Header */}
      <div className="mb-6">
        {/* Mobile: título + menú desplegable */}
        <div className="flex items-center justify-between md:hidden">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Compras</h1>
          </div>
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setShowMobileMenu(v => !v)}
              className="btn btn-secondary p-2"
            >
              <MoreVertical className="w-5 h-5" />
            </button>
            {showMobileMenu && (
              <div className="absolute right-0 mt-1 w-48 bg-white border border-gray-200 rounded-lg shadow-lg z-20 py-1">
                {activeTab === 'facturas' ? (
                  <button
                    onClick={() => { openCompraModal(); setShowMobileMenu(false); }}
                    className="flex items-center gap-2 w-full px-4 py-2.5 text-sm font-medium hover:bg-gray-50 text-green-700"
                  >
                    <Plus className="w-4 h-4" />Nueva Factura
                  </button>
                ) : (
                  <button
                    onClick={() => { openProveedorModal(); setShowMobileMenu(false); }}
                    className="flex items-center gap-2 w-full px-4 py-2.5 text-sm font-medium hover:bg-gray-50 text-green-700"
                  >
                    <Plus className="w-4 h-4" />Nuevo Proveedor
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Desktop: layout original */}
        <div className="hidden md:flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 mb-1">Compras</h1>
            <p className="text-gray-600">Gestión de facturas de compra y proveedores</p>
          </div>
          <div>
            {activeTab === 'facturas' ? (
              <button onClick={() => openCompraModal()} className="btn btn-primary">
                <Plus className="w-4 h-4" />
                Nueva Factura
              </button>
            ) : (
              <button onClick={() => openProveedorModal()} className="btn btn-primary">
                <Plus className="w-4 h-4" />
                Nuevo Proveedor
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── TAB: FACTURAS ── */}
      {activeTab === 'facturas' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="bg-white rounded-2xl shadow p-4 mb-6">
            <div className="flex gap-3 items-center">
              <SearchInput
                value={searchCompra}
                onChange={setSearchCompra}
                placeholder="Buscar por N° factura, proveedor o producto..."
                wrapperClassName="flex-1 min-w-[150px]"
              />

              {/* Botón filtros — solo mobile */}
              <button
                type="button"
                onClick={() => setShowMobileFilters(v => !v)}
                className="md:!hidden btn btn-secondary relative flex-shrink-0"
              >
                <SlidersHorizontal className="w-4 h-4" />
                {(dateFilter !== 'all' || customDateFrom || customDateTo) && (
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-blue-500 rounded-full border-2 border-white" />
                )}
              </button>

              {/* Filtros inline — solo desktop */}
              <div className="hidden md:flex items-center gap-2 flex-shrink-0 flex-wrap sm:flex-nowrap">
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

              {(searchCompra || dateFilter !== 'all' || customDateFrom || customDateTo) && (
                <button onClick={onResetFilters} className="hidden md:flex btn btn-secondary btn-sm items-center gap-1.5 flex-shrink-0 ml-auto" title="Restablecer filtros">
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restablecer
                </button>
              )}
            </div>

            {/* Panel filtros móvil */}
            {showMobileFilters && (
              <div className="md:hidden mt-3 pt-3 border-t border-gray-100 flex flex-col gap-2">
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
                {(searchCompra || dateFilter !== 'all' || customDateFrom || customDateTo) && (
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

          {loadingCompras ? (
            <div className="flex items-center justify-center h-40">
              <div className="spinner w-8 h-8" />
            </div>
          ) : filteredCompras.length === 0 ? (
            <div className="text-center py-16 text-gray-400">
              <ShoppingBag className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>No hay facturas registradas</p>
            </div>
          ) : (
            <div className="table-container flex-1 min-h-0 flex flex-col">
            <div className="overflow-y-auto flex-1 min-h-0">
              <table className="table table-collapsible table-sticky-head">
                <thead>
                  <tr>
                    <th onClick={() => comprasRequestSort('created_at')} className="cursor-pointer select-none hover:bg-gray-50">Fecha <SortIcon columnKey="created_at" sortConfig={comprasSortConfig} /></th>
                    <th onClick={() => comprasRequestSort('numero_factura')} className="cursor-pointer select-none hover:bg-gray-50">N° Factura <SortIcon columnKey="numero_factura" sortConfig={comprasSortConfig} /></th>
                    <th onClick={() => comprasRequestSort('proveedor_nombre')} className="cursor-pointer select-none hover:bg-gray-50">Proveedor <SortIcon columnKey="proveedor_nombre" sortConfig={comprasSortConfig} /></th>
                    <th>Productos</th>
                    <th style={{ textAlign: 'right' }} onClick={() => comprasRequestSort('total')} className="cursor-pointer select-none hover:bg-gray-50">Total <SortIcon columnKey="total" sortConfig={comprasSortConfig} /></th>
                    <th style={{ textAlign: 'right' }}>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCompras.map(compra => (
                    <tr key={compra.id} data-expanded={expandedRows.has(compra.id) ? 'true' : undefined}>
                      <td data-label="Fecha" className="text-sm text-gray-600">
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-gray-300 flex-shrink-0" />
                          <div>
                            <div>{formatDate(compra.fecha)}</div>
                            {compra.created_at && <div className="text-xs text-gray-400">{formatTime(compra.created_at)}</div>}
                          </div>
                        </div>
                      </td>
                      <td data-mobile="title" className="font-medium md:cursor-default cursor-pointer" onClick={() => toggleRowExpanded(compra.id)}>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-bold text-gray-700 md:hidden">{formatDate(compra.fecha)}{compra.created_at ? ` ${formatTime(compra.created_at)}` : ''}</div>
                          <span className="truncate">{compra.numero_factura}</span>
                          {!expandedRows.has(compra.id) && compra.items && compra.items.length > 0 && (
                            <div className="text-xs text-gray-400 truncate md:hidden mt-0.5">
                              {compra.items.map(i => i.descripcion).filter(Boolean).join(', ')}
                            </div>
                          )}
                        </div>
                        <ChevronDown className={`md:hidden w-4 h-4 text-gray-400 flex-shrink-0 transition-transform duration-200 ${expandedRows.has(compra.id) ? 'rotate-180' : ''}`} />
                      </td>
                      <td data-label="Proveedor" className="text-gray-700">{compra.proveedor_nombre || '—'}</td>
                      <td data-label="Productos" className="text-gray-700 text-sm">
                        {(() => {
                          const nombres = (compra.items || []).map(i => i.descripcion).filter(Boolean);
                          if (!nombres.length) return <span className="text-gray-400">—</span>;
                          const visibles = nombres.slice(0, 3);
                          const resto = nombres.length - visibles.length;
                          return (
                            <div className="flex flex-wrap gap-1">
                              {visibles.map((n, i) => (
                                <span key={i} className="bg-gray-100 text-gray-600 rounded px-1.5 py-0.5 text-xs truncate max-w-[140px]">{n}</span>
                              ))}
                              {resto > 0 && <span className="text-xs text-gray-400 self-center">+{resto}</span>}
                            </div>
                          );
                        })()}
                      </td>
                      <td data-label="Total" className="text-right font-semibold text-gray-900">{formatMoney(compra.total)}</td>
                      <td data-mobile="actions">
                        <div className="flex gap-2 justify-end">
                          <button
                            onClick={() => openCompraModal(compra)}
                            className="btn-edit"
                            title="Editar"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleOpenRemitoModal(compra)}
                            className="btn btn-primary btn-icon-sm"
                            title="Ver remito"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleOpenDistribuirModal(compra)}
                            className="btn btn-color-secondary btn-icon-sm"
                            title="Aplicar a sucursal"
                          >
                            <GitBranch className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteCompra(compra)}
                            className="btn btn-tertiary btn-icon-sm"
                            title="Eliminar"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {totalComprasPages > 1 && (
              <Pagination
                currentPage={currentComprasPage}
                totalPages={totalComprasPages}
                totalItems={totalComprasItems}
                itemsPerPage={comprasPerPage}
                onPageChange={onComprasPageChange}
                itemName="facturas"
              />
            )}
            </div>
          )}
        </div>
      )}

      {/* ── TAB: PROVEEDORES ── */}
      {activeTab === 'proveedores' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="bg-white rounded-2xl shadow p-4 mb-6">
            <div className="flex items-center gap-3">
              <SearchInput
                value={searchProveedor}
                onChange={setSearchProveedor}
                placeholder="Buscar proveedor o RUC/CUIT..."
                wrapperClassName="flex-1 min-w-[150px]"
              />
            </div>
          </div>

          {loadingProveedores ? (
            <div className="flex items-center justify-center h-40">
              <div className="spinner w-8 h-8" />
            </div>
          ) : filteredProveedores.length === 0 ? (
            <div className="text-center py-16 text-gray-400">
              <Building2 className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>No hay proveedores registrados</p>
            </div>
          ) : (
            <div className="table-container flex-1 min-h-0 flex flex-col">
            <div className="overflow-y-auto flex-1 min-h-0">
              <table className="table table-collapsible table-sticky-head">
                <thead>
                  <tr>
                    <th onClick={() => proveedoresRequestSort('nombre')} className="cursor-pointer select-none hover:bg-gray-50">Nombre <SortIcon columnKey="nombre" sortConfig={proveedoresSortConfig} /></th>
                    <th onClick={() => proveedoresRequestSort('ruc_cuit')} className="cursor-pointer select-none hover:bg-gray-50">RUC / CUIT <SortIcon columnKey="ruc_cuit" sortConfig={proveedoresSortConfig} /></th>
                    <th>Email</th>
                    <th>Teléfono</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProveedores.map(prov => (
                    <tr key={prov.id} data-expanded={expandedRows.has(prov.id) ? 'true' : undefined}>
                      <td data-mobile="title" className="font-medium text-gray-900 md:cursor-default cursor-pointer" onClick={() => toggleRowExpanded(prov.id)}>
                        <div className="flex-1 min-w-0">
                          <span className="truncate">{prov.nombre}</span>
                        </div>
                        <ChevronDown className={`md:hidden w-4 h-4 text-gray-400 flex-shrink-0 transition-transform duration-200 ${expandedRows.has(prov.id) ? 'rotate-180' : ''}`} />
                      </td>
                      <td data-label="RUC / CUIT" className="text-gray-600">{prov.ruc_cuit || '—'}</td>
                      <td data-label="Email" className="text-gray-600">{prov.email || '—'}</td>
                      <td data-label="Teléfono" className="text-gray-600">{prov.telefono || '—'}</td>
                      <td data-label="Estado">
                        <span className={`badge ${prov.activo ? 'badge-success' : 'badge-danger'}`}>
                          {prov.activo ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <td data-mobile="actions">
                        <div className="flex gap-2 justify-end">
                          <button
                            onClick={() => openProveedorModal(prov)}
                            className="btn-edit"
                            title="Editar"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleToggleProveedor(prov)}
                            className={`btn btn-icon-sm ${prov.activo ? 'btn-danger' : 'btn-secondary'}`}
                            title={prov.activo ? 'Desactivar' : 'Activar'}
                          >
                            {prov.activo ? <X className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {totalProveedoresPages > 1 && (
              <Pagination
                currentPage={currentProveedoresPage}
                totalPages={totalProveedoresPages}
                totalItems={totalProveedoresItems}
                itemsPerPage={comprasPerPage}
                onPageChange={onProveedoresPageChange}
                itemName="proveedores"
              />
            )}
            </div>
          )}
        </div>
      )}

      </div>{/* end p-6 */}

      {/* ── MODAL FACTURA (incluye confirmación de precios en el mismo overlay) ── */}
      {showCompraModal && (
        <div className={`modal-overlay${compraModalClosing ? ' closing' : ''}`}>
          <div
            className={`modal-content modal-content-bounce${compraModalClosing ? ' closing' : ''}`}
            style={{ maxWidth: '1400px', width: '98vw', height: '98vh', maxHeight: '98vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title flex items-center gap-2">
                {editingCompra ? 'Editar Factura' : 'Nueva Factura de Compra'}
              </h2>
              <button
                onClick={closeCompraModalAnim}
                className="modal-close"
                title="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form noValidate onSubmit={(e) => { e.preventDefault(); if (compraV.validate({ fecha: compraForm.fecha })) handleCompraSubmit(e); }} className="modal-body" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: 0 }}>
              <div style={{ padding: '1.25rem 1.5rem 0' }}>
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-4 items-start">
                <div>
                  <label className="form-label"><Truck className="w-4 h-4 inline mr-1 text-gray-400" />Proveedor</label>
                  <select
                    className="form-input h-10"
                    value={compraForm.proveedor_id}
                    onChange={e => setCompraForm(prev => ({ ...prev, proveedor_id: e.target.value }))}
                  >
                    <option value="">— Sin proveedor —</option>
                    {proveedores.filter(p => p.activo).map(p => (
                      <option key={p.id} value={p.id}>{p.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="form-label"><Calendar className="w-4 h-4 inline mr-1 text-gray-400" />Fecha *</label>
                  <input
                    type="date"
                    className="form-input h-10"
                    value={compraForm.fecha}
                    onChange={e => { setCompraForm(prev => ({ ...prev, fecha: e.target.value })); compraV.clearError('fecha'); }}
                    required
                  />
                  <FieldError error={compraV.errors.fecha} />
                </div>
                <div>
                  <label className="form-label"><Hash className="w-4 h-4 inline mr-1 text-gray-400" />N° de Factura</label>
                  <input
                    type="text"
                    className="form-input h-10"
                    value={compraForm.numero_factura}
                    onChange={e => setCompraForm(prev => ({ ...prev, numero_factura: e.target.value }))}
                    placeholder="Ej: 0001-00001234"
                  />
                </div>
              </div>

              </div>{/* end header fields */}

              {/* Items table — scrollable */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '0 1.5rem' }}>
              <div className="mb-4">
                <div className="flex justify-between items-center mb-2">
                  <label className="form-label mb-0">Ítems</label>
                  <button type="button" onClick={addItem} className="btn btn-color-secondary btn-sm">
                    <Plus className="w-3 h-3" /> Agregar ítem
                  </button>
                </div>
                <div className="border border-gray-200 rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium text-gray-600">Descripción</th>
                        <th className="px-3 py-2 text-right font-medium text-gray-600 w-32">Cantidad</th>
                        <th className="px-3 py-2 text-right font-medium text-gray-600 w-40">Costo Unit.</th>
                        <th className="px-3 py-2 text-right font-medium text-gray-600 w-40">Subtotal</th>
                        <th className="px-2 py-2 w-8"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {compraForm.items.map((item, idx) => {
                        return (
                          <React.Fragment key={idx}>
                            <tr className={`border-t border-gray-100 align-top ${newlyCreatedIndices.has(idx) ? 'bg-green-50' : ''}`}>
                              {/* Description with autocomplete */}
                              <td className="px-2 py-1">
                                <input
                                  ref={el => { descInputRefs.current[idx] = el; }}
                                  type="text"
                                  className="form-input py-1 text-sm"
                                  value={item.descripcion}
                                  onChange={e => handleItemChange(idx, 'descripcion', e.target.value)}
                                  onFocus={e => handleDescriptionFocus(idx, e)}
                                  onKeyDown={e => handleDescriptionKeyDown(idx, e)}
                                  onBlur={() => setTimeout(() => setOpenAutocompleteIndex(null), 180)}
                                  placeholder={compraForm.sucursal_id ? 'Buscar producto...' : 'Descripción del artículo'}
                                />
                                {item.product_id && (
                                  <div className={`flex flex-wrap gap-3 mt-1 text-xs items-center ${newlyCreatedIndices.has(idx) ? 'text-green-700' : 'text-blue-700'}`}>
                                    <span className="flex items-center gap-1">
                                      <Package className="w-3 h-3" />
                                      Costo anterior: {item.costo_actual != null ? `$${formatMoney(item.costo_actual)}` : 'sin datos'}
                                    </span>
                                    <span>Precio venta: ${formatMoney(item.precio_actual)}</span>
                                    {item.margen_actual != null && (
                                      <span>Margen: {item.margen_actual}%</span>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="px-2 py-1">
                                <input
                                  ref={el => { cantidadInputRefs.current[idx] = el; }}
                                  type="number"
                                  min="0"
                                  step="any"
                                  className="form-input py-1 text-sm text-right"
                                  value={item.cantidad}
                                  onChange={e => handleItemChange(idx, 'cantidad', e.target.value)}
                                  onKeyDown={e => handleCantidadKeyDown(idx, e)}
                                  onClick={e => e.target.select()}
                                  placeholder="0"
                                />
                              </td>
                              <td className="px-2 py-1">
                                <div className="relative">
                                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs">$</span>
                                  <input
                                    ref={el => { costoInputRefs.current[idx] = el; }}
                                    type="text"
                                    inputMode="decimal"
                                    className="form-input py-1 text-sm text-right pl-5"
                                    value={item.precio_unitario}
                                    onChange={e => handleItemChange(idx, 'precio_unitario', e.target.value.replace(',', '.'))}
                                    onKeyDown={e => handleCostoKeyDown(idx, e)}
                                    onClick={e => e.target.select()}
                                    onFocus={e => e.target.select()}
                                    placeholder="0.00"
                                  />
                                </div>
                              </td>
                              <td className="px-2 py-1">
                                <div className="relative">
                                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs">$</span>
                                  <input
                                    type="text"
                                    readOnly
                                    value={formatMoney(item.subtotal)}
                                    className="form-input py-1 text-sm text-right pl-5 bg-transparent border-transparent shadow-none cursor-default select-none"
                                    tabIndex={-1}
                                  />
                                </div>
                              </td>
                              <td className="px-2 py-1 text-center">
                                {compraForm.items.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeItem(idx)}
                                    className="text-red-400 hover:text-red-600"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              </div>{/* end scrollable */}

              {/* Bottom: totals + notas + footer — sticky */}
              <div className="modal-sticky-bottom">
              <div className="grid grid-cols-12 gap-3 mb-4 items-end">
                <div className="col-span-2">
                  <label className="form-label">Subtotal</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                    <input type="text" className="form-input bg-gray-50 pl-8" value={formatMoney(compraForm.subtotal)} readOnly />
                  </div>
                </div>
                <div className="col-span-2">
                  <label className="form-label">Impuestos / IVA</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                    <input type="number" min="0" step="any" className="form-input pl-8" value={compraForm.impuestos} onChange={e => handleImpuestosChange(e.target.value)} placeholder="0.00" />
                  </div>
                </div>
                <div className="col-span-2">
                  <label className="form-label">Total</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                    <input type="text" className="form-input bg-gray-50 font-semibold pl-8" value={formatMoney(compraForm.total)} readOnly />
                  </div>
                </div>
                <div className="col-span-6">
                  <label className="form-label">Notas</label>
                  <input
                    type="text"
                    className="form-input"
                    value={compraForm.notas}
                    onChange={e => setCompraForm(prev => ({ ...prev, notas: e.target.value }))}
                    placeholder="Observaciones opcionales..."
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" onClick={closeCompraModalAnim} className="btn btn-secondary">
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!editingCompra && !compraForm.items.some(it => it.descripcion?.trim() && parseInt(it.cantidad) > 0 && parseFloat(it.precio_unitario) > 0)}
                >
                  <Save className="w-4 h-4" />
                  {editingCompra ? 'Guardar Cambios' : 'Registrar Factura'}
                </button>
              </div>
              </div>{/* end bottom sticky */}
            </form>

          </div>
        </div>
      )}

      {/* ── AUTOCOMPLETE PORTAL (fuera del overflow del modal) ── */}
      {openAutocompleteIndex !== null && (() => {
        const query = compraForm.items[openAutocompleteIndex]?.descripcion || '';
        if (!query) return null;
        const options = getAutocompleteOptions(query);
        return createPortal(
          <div
            style={{
              position: 'fixed',
              top: dropdownPos.top,
              left: dropdownPos.left,
              width: dropdownPos.width,
              zIndex: 9999
            }}
            className="bg-white border border-gray-200 rounded-lg shadow-xl max-h-56 overflow-y-auto"
            onMouseDown={e => e.preventDefault()}
          >
            {options.length === 0 && (
              <div className="px-3 py-2 text-sm text-gray-400 border-b border-gray-100">Sin resultados</div>
            )}
            {options.map((prod, optIdx) => (
              <button
                key={prod.product_id}
                type="button"
                data-autocomplete-item={optIdx}
                onMouseDown={() => handleSelectProduct(openAutocompleteIndex, prod)}
                className={`w-full text-left px-3 py-2 border-b border-gray-100 last:border-0 flex items-center gap-2 ${optIdx === autocompleteHighlight ? 'bg-green-100' : 'hover:bg-green-50'}`}
              >
                {pedidosyaEnabled && (
                  <AutocompletePedidosyaAvatar imageUrl={prod.imagen_pedidosya} activo={prod.activo_pedidosya} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-gray-800 text-sm">{prod.nombre}</div>
                  <div className="text-xs text-gray-500 flex gap-3 mt-0.5">
                    {prod.codigo_barras && <span>Cod: {prod.codigo_barras}</span>}
                    <span>Precio: ${formatMoney(prod.precio_sucursal ?? prod.precio_global)}</span>
                    {prod.margen_sucursal != null && <span>Margen: {prod.margen_sucursal}%</span>}
                    {comprasConfig?.ubicacion_enabled && prod.ubicacion_sucursal && (
                      <span className="text-amber-700 font-medium">Ubicación: {prod.ubicacion_sucursal}</span>
                    )}
                  </div>
                </div>
              </button>
            ))}
            <button
              type="button"
              onMouseDown={() => openNuevoProductoModal(openAutocompleteIndex, query)}
              className="w-full text-left px-3 py-2 border-t border-gray-200 hover:bg-green-50"
            >
              <div className="font-medium text-sm flex items-center gap-1.5" style={{ color: 'var(--primary)' }}>
                <Plus className="w-3.5 h-3.5 flex-shrink-0" />
                Crear nuevo producto
              </div>
              <div className="text-xs text-gray-500 mt-0.5 pl-5">&ldquo;{query.length > 30 ? query.slice(0, 30) + '…' : query}&rdquo;</div>
            </button>
          </div>,
          document.body
        );
      })()}

      {/* ── MODAL CONFIRMAR ELIMINACIÓN ── */}
      {showDeleteModal && (
        <div className={`modal-overlay${deleteModalClosing ? ' closing' : ''}`} onClick={closeDeleteModalAnim}>
          <div
            className={`modal-content modal-content-bounce${deleteModalClosing ? ' closing' : ''}`}
            style={{ maxWidth: '420px' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title flex items-center gap-2">
                <Trash2 className="w-5 h-5 text-red-500" />
                Eliminar factura
              </h2>
              <button onClick={closeDeleteModalAnim} className="modal-close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="modal-body">
              <p className="text-sm text-gray-600 mb-6">
                ¿Estás seguro que querés eliminar la factura{' '}
                <strong className="text-gray-800">{deleteTarget?.numero_factura}</strong>?
                Esta acción no se puede deshacer.
              </p>
              <div className="modal-footer">
                <button type="button" onClick={closeDeleteModalAnim} className="btn btn-secondary">
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={confirmDeleteCompra}
                  className="btn btn-danger"
                >
                  <Trash2 className="w-4 h-4" />
                  Eliminar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL PROVEEDOR ── */}
      {showProveedorModal && (
        <div className={`modal-overlay${proveedorModalClosing ? ' closing' : ''}`} onClick={closeProveedorModalAnim}>
          <div
            className={`modal-content modal-content-bounce${proveedorModalClosing ? ' closing' : ''}`}
            style={{ maxWidth: '480px' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title">
                {editingProveedor ? 'Editar Proveedor' : 'Nuevo Proveedor'}
              </h2>
              <button onClick={closeProveedorModalAnim} className="modal-close">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form noValidate onSubmit={(e) => { e.preventDefault(); if (proveedorV.validate({ nombre: proveedorForm.nombre })) handleProveedorSubmit(e); }} className="modal-body">
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <label className="form-label">Nombre *</label>
                  <input
                    type="text"
                    className="form-input"
                    value={proveedorForm.nombre}
                    onChange={e => { setProveedorForm(prev => ({ ...prev, nombre: e.target.value })); proveedorV.clearError('nombre'); }}
                    placeholder="Nombre o razón social"
                    required
                  />
                  <FieldError error={proveedorV.errors.nombre} />
                </div>
                <div>
                  <label className="form-label">RUC / CUIT</label>
                  <input
                    type="text"
                    className="form-input"
                    value={proveedorForm.ruc_cuit}
                    onChange={e => setProveedorForm(prev => ({ ...prev, ruc_cuit: e.target.value }))}
                    placeholder="Número de identificación fiscal"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="form-label">Email</label>
                    <input
                      type="email"
                      className="form-input"
                      value={proveedorForm.email}
                      onChange={e => setProveedorForm(prev => ({ ...prev, email: e.target.value }))}
                      placeholder="correo@proveedor.com"
                    />
                  </div>
                  <div>
                    <label className="form-label">Teléfono</label>
                    <input
                      type="text"
                      className="form-input"
                      value={proveedorForm.telefono}
                      onChange={e => setProveedorForm(prev => ({ ...prev, telefono: e.target.value }))}
                      placeholder="+54 11 1234-5678"
                    />
                  </div>
                </div>
                <div>
                  <label className="form-label">Dirección</label>
                  <input
                    type="text"
                    className="form-input"
                    value={proveedorForm.direccion}
                    onChange={e => setProveedorForm(prev => ({ ...prev, direccion: e.target.value }))}
                    placeholder="Calle, número, ciudad"
                  />
                </div>
              </div>

              <div className="modal-footer mt-4">
                <button type="button" onClick={closeProveedorModalAnim} className="btn btn-secondary">
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary">
                  <Save className="w-4 h-4" />
                  {editingProveedor ? 'Guardar Cambios' : 'Crear Proveedor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL DISTRIBUIR A SUCURSAL ── */}
      {distribuirModal && (
        <DistribuirModal
          compra={distribuirModal.compra}
          branches={branches}
          categories={categories}
          pedidosyaEnabled={pedidosyaEnabled}
          form={distribuirForm}
          onSucursalChange={handleSucursalDistribuirChange}
          onOpcionChange={handleDistribuirOpcionChange}
          onItemChange={handleDistribuirItemChange}
          onClose={closeDistribuirModalAnim}
          onSubmit={handleDistribuirSubmit}
          loading={distribuirLoading}
          closing={distribuirModalClosing}
          formatMoney={formatMoney}
        />
      )}

      {/* ── MODAL ACTUALIZAR PRECIOS EN PEDIDOSYA (tras aplicar una compra) ── */}
      {pedidosyaModal && (
        <DistribuirPedidosYaModal
          categories={categories}
          items={pedidosyaModal.items}
          loading={pedidosyaApplying}
          closing={pedidosyaModalClosing}
          onClose={closePedidosyaModalAnim}
          onItemChange={handlePedidosyaItemChange}
          onItemToggle={handlePedidosyaItemToggle}
          onToggleAll={handlePedidosyaToggleAll}
          onSubmit={handlePedidosyaSubmit}
          formatMoney={formatMoney}
        />
      )}

      {/* ── MODAL REMITO ── */}
      {remitoModal && (
        <RemitoModal
          compra={remitoModal}
          branches={branches}
          closing={remitoModalClosing}
          onClose={closeRemitoModalAnim}
          formatDate={formatDate}
          formatMoney={formatMoney}
          config={comprasConfig}
          products={globalProducts}
        />
      )}

      {showNuevoProductoModal && (
        <NuevoProductoModal
          initialNombre={nuevoProductoInitialNombre}
          onClose={closeNuevoProductoModal}
          onProductCreated={handleNuevoProductoCreated}
        />
      )}
    </div>
  );
};

export default ComprasView;
