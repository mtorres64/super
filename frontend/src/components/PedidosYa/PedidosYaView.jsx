import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Package, CheckCircle2, XCircle, AlertTriangle, Layers, Tag, CircleDot, SlidersHorizontal, X, Building2, ChevronDown, Percent, Trash2, UploadCloud, FlaskConical, Download, FileText, MoreVertical, Link2 } from 'lucide-react';
import SearchInput from '../ui/SearchInput';
import Pagination from '../Pagination';
import SortIcon from '../ui/SortIcon';
import CopyableText from '../ui/CopyableText';
import DropdownSelect from '../ui/DropdownSelect';
import { getCategoryIcon } from '../../utils/categoryIcons';

function PrecioPedidosYaInput({ value, disabled, onCommit }) {
  const [localValue, setLocalValue] = useState(value ?? '');
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setLocalValue(value ?? '');
  }, [value]);

  return (
    <div className="relative inline-block">
      <input
        type="number"
        step="0.01"
        min="0"
        disabled={disabled}
        className="w-24 text-center border border-gray-200 rounded px-2 py-1 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-300 disabled:bg-gray-100 disabled:text-gray-400"
        value={localValue}
        placeholder="—"
        onChange={(e) => setLocalValue(e.target.value)}
        onFocus={() => { focused.current = true; }}
        onBlur={(e) => {
          focused.current = false;
          const parsed = parseFloat(e.target.value);
          if (!isNaN(parsed) && parsed >= 0 && parsed !== value) {
            onCommit(parsed);
          } else {
            setLocalValue(value ?? '');
          }
        }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }}
      />
      {disabled && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-100/70 rounded">
          <div className="spinner spinner-on-light w-3.5 h-3.5 text-gray-500" />
        </div>
      )}
    </div>
  );
}

function MargenPedidosYaInput({ value, disabled, onCommit }) {
  const [localValue, setLocalValue] = useState(value ?? '');
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setLocalValue(value ?? '');
  }, [value]);

  return (
    <div className="relative inline-block">
      <input
        type="number"
        step="1"
        disabled={disabled}
        className="w-20 text-center border border-gray-200 rounded pl-2 pr-5 py-1 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-300 disabled:bg-gray-100 disabled:text-gray-400"
        value={localValue}
        placeholder="—"
        onChange={(e) => setLocalValue(e.target.value)}
        onFocus={() => { focused.current = true; }}
        onBlur={(e) => {
          focused.current = false;
          const parsed = parseFloat(e.target.value);
          if (!isNaN(parsed) && parsed !== value) {
            onCommit(parsed);
          } else {
            setLocalValue(value ?? '');
          }
        }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }}
      />
      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 pointer-events-none">%</span>
      {disabled && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-100/70 rounded">
          <div className="spinner spinner-on-light w-3.5 h-3.5 text-gray-500" />
        </div>
      )}
    </div>
  );
}

// Mismo criterio que index.js (calcMargenPedidosYa / backend _calc_margen_pedidosya): % entre el
// precio de venta del candidato local y el precio que tendría en PedidosYa.
function calcMargenSugerencia(precioSucursal, precioPedidosya) {
  const base = Number(precioSucursal);
  const destino = Number(precioPedidosya);
  if (!isFinite(base) || !base || !isFinite(destino)) return '';
  return Math.round((destino - base) / base * 100);
}

function calcPrecioSugerencia(precioSucursal, margen) {
  const base = Number(precioSucursal);
  const m = Number(margen);
  if (!isFinite(base) || !base || !isFinite(m)) return '';
  return Math.round(base * (1 + m / 100) * 100) / 100;
}

function formatHaceTiempo(fechaIso) {
  if (!fechaIso) return null;
  const minutos = Math.max(0, Math.round((Date.now() - new Date(fechaIso).getTime()) / 60000));
  if (minutos < 1) return 'recién';
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.round(minutos / 60);
  if (horas < 24) return `hace ${horas} h`;
  return `hace ${Math.round(horas / 24)} d`;
}

// Celdas (<td>) de la mejor coincidencia para una fila de la tabla de "sin coincidencia": se arman
// como celdas sueltas (no un <div>/grid aparte) para que el navegador alinee las columnas con el
// resto de la tabla de forma nativa, en vez de tener que sincronizar anchos a mano entre el header
// y cada fila.
function SugerenciaCells({ sugerencia, precioPedidosyaActual }) {
  const precioSucursal = sugerencia?.precio_sucursal;
  const [margen, setMargen] = useState(() => calcMargenSugerencia(precioSucursal, precioPedidosyaActual));
  const [precio, setPrecio] = useState(() => (precioPedidosyaActual != null ? Number(precioPedidosyaActual) : ''));

  if (!sugerencia) {
    return (
      <>
        <td className="text-sm text-gray-400 italic">Sin coincidencia sugerida</td>
        <td className="text-right text-gray-300">—</td>
        <td className="text-center text-gray-300">—</td>
        <td className="text-center text-gray-300">—</td>
        <td className="text-center text-gray-300">—</td>
      </>
    );
  }

  return (
    <>
      <td>
        <CopyableText value={sugerencia.nombre} label="Copiar nombre" className="font-medium text-gray-900" />
        {sugerencia.sku && (
          <div className="text-xs text-gray-400">
            SKU: <CopyableText value={sugerencia.sku} label="Copiar SKU" iconClassName="w-3 h-3" />
          </div>
        )}
        {sugerencia.codigo_barras && (
          <div className="text-xs text-gray-400">
            Código: <CopyableText value={sugerencia.codigo_barras} label="Copiar código" iconClassName="w-3 h-3" />
          </div>
        )}
      </td>
      <td className="text-right text-gray-600 text-xs">
        {precioSucursal != null ? `$${Number(precioSucursal).toFixed(2)}` : '—'}
      </td>
      <td className="text-center">
        {precioSucursal != null ? (
          <MargenPedidosYaInput
            value={margen}
            onCommit={(nuevoMargen) => {
              setMargen(nuevoMargen);
              setPrecio(calcPrecioSugerencia(precioSucursal, nuevoMargen));
            }}
          />
        ) : (
          <span className="text-xs text-gray-300" title="Sin precio de venta en esta sucursal">—</span>
        )}
      </td>
      <td className="text-center">
        {precioSucursal != null ? (
          <PrecioPedidosYaInput
            value={precio}
            onCommit={(nuevoPrecio) => {
              setPrecio(nuevoPrecio);
              setMargen(calcMargenSugerencia(precioSucursal, nuevoPrecio));
            }}
          />
        ) : (
          <span className="text-xs text-gray-300">—</span>
        )}
      </td>
      <td className="text-center">
        <span
          className={`inline-flex px-1.5 py-0.5 rounded-full text-xs font-semibold ${
            sugerencia.score >= 80 ? 'bg-green-100 text-green-700' : sugerencia.score >= 60 ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-200 text-gray-600'
          }`}
        >
          {sugerencia.score}%
        </span>
      </td>
    </>
  );
}

function ProductAvatar({ imageUrl, CatIcon, onPreview }) {
  const [errored, setErrored] = useState(false);

  if (imageUrl && !errored) {
    return (
      <img
        src={imageUrl}
        alt=""
        className="w-9 h-9 rounded-full object-cover flex-shrink-0 bg-gray-100 cursor-zoom-in"
        onError={() => setErrored(true)}
        onClick={() => onPreview(imageUrl)}
      />
    );
  }
  return (
    <div className="w-9 h-9 rounded-full bg-gray-100 flex-shrink-0 flex items-center justify-center">
      <CatIcon className="w-4 h-4 text-gray-500" />
    </div>
  );
}

function ImagePreviewOverlay({ imageUrl, onClose }) {
  useEffect(() => {
    const handleKeyDown = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!imageUrl) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-6"
      onClick={onClose}
    >
      <div className="relative" onClick={(e) => e.stopPropagation()}>
        <img
          src={imageUrl}
          alt=""
          className="max-w-[90vw] max-h-[70vh] rounded-lg shadow-2xl object-contain block"
        />
        <button
          type="button"
          onClick={onClose}
          className="absolute -top-3 -right-3 w-9 h-9 rounded-full bg-white text-gray-700 hover:bg-gray-100 shadow-md flex items-center justify-center transition-colors"
          aria-label="Cerrar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}

const SIN_COINCIDENCIA_BANNER_KEY = 'pedidosya_sin_coincidencia_banner_dismissed';

const CLASE_OPTIONS = [
  { value: '', isDefault: true, label: 'Todas las clases', triggerLabel: 'Clase', icon: Layers },
  { value: 'normal', label: 'Normal', icon: CircleDot },
  { value: 'combo', label: 'Combo', icon: Layers },
];

const ESTADO_OPTIONS = [
  { value: '', isDefault: true, label: 'Todos', triggerLabel: 'Estado', icon: CircleDot },
  { value: 'publicado', label: 'Publicados', icon: CheckCircle2 },
  { value: 'no_publicado', label: 'No publicados', icon: XCircle },
];

const EN_CATALOGO_OPTIONS = [
  { value: '', isDefault: true, label: 'En catálogo o no', triggerLabel: 'Catálogo', icon: Package },
  { value: 'si', label: 'En catálogo', icon: CheckCircle2 },
  { value: 'no', label: 'No en catálogo', icon: XCircle },
];

const ALERTA_OPTIONS = [
  { value: '', isDefault: true, label: 'Sin filtrar', triggerLabel: 'Alertas', icon: AlertTriangle },
  { value: 'cualquiera', label: 'Con alguna alerta', icon: AlertTriangle },
  { value: 'precio', label: 'Precio desactualizado', icon: AlertTriangle },
  { value: 'margen', label: 'Margen desactualizado', icon: AlertTriangle },
];

const PedidosYaView = ({
  configInfo, appConfig,
  selectedBranchId, setSelectedBranchId,
  productos, sortConfig, requestSort, loadingProductos, productosError, prefetchingNext,
  search, setSearch, selectedCategory, setSelectedCategory, selectedKind, setSelectedKind, selectedEstado, setSelectedEstado,
  selectedEnCatalogo, setSelectedEnCatalogo,
  selectedAlerta, setSelectedAlerta,
  page, setPage, totalPages, total, perPage,
  preciosActualizadoEn, refrescandoPrecios, onRefrescarPrecios,
  togglingId, onToggleProducto, updatingPrecioId, onUpdatePrecioPedidosYa, categories,
  updatingPrecioAltaId, onUpdatePrecioAlta, onUpdateMargen,
  exportingProductos, onExportProductos,
  selectedRows, selectAllGlobal, onToggleRowSelection, onToggleSelectAll, onSelectAllGlobal, onClearSelection,
  showBulkPrecioModal, onSetShowBulkPrecioModal, bulkPrecioTipo, onSetBulkPrecioTipo,
  bulkPrecioValor, onSetBulkPrecioValor, bulkApplying, bulkPrecioModalClosing,
  onCloseBulkPrecioModal, onApplyBulkPrecio,
  bulkTogglingOff, onRequestBulkQuitar, bulkMostrarQuitar, bulkMostrarAlta,
  altaId, onAltaProducto, bulkAltaApplying, onBulkAlta,
  onRequestQuitar, quitarTarget, quitarModalClosing, onCloseQuitarModal, onConfirmQuitar, quitarConfirmLoading,
  showSinCoincidenciaModal, sinCoincidenciaModalClosing, onOpenSinCoincidencia, onCloseSinCoincidenciaModal,
  loadingSinCoincidencia, sinCoincidenciaError, sinCoincidenciaItems, sinCoincidenciaTotalRemoto,
  sinCoincidenciaPage, sinCoincidenciaTotal, sinCoincidenciaTotalPages, sinCoincidenciaPerPage, onChangeSinCoincidenciaPage,
  sinCoincidenciaSearch, onChangeSinCoincidenciaSearch,
  sinCoincidenciaSelectedRows, sinCoincidenciaSelectAllGlobal, onToggleSinCoincidenciaRowSelection,
  onToggleSinCoincidenciaSelectAll, onSelectAllSinCoincidenciaGlobal, onClearSinCoincidenciaSelection,
}) => {
  const [showCategoryFilter, setShowCategoryFilter] = useState(false);
  const [categoryQuery, setCategoryQuery] = useState('');
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [showBranchSwitcher, setShowBranchSwitcher] = useState(false);
  const [branchSwitcherPos, setBranchSwitcherPos] = useState(null);
  const [showExportMenuDesktop, setShowExportMenuDesktop] = useState(false);
  const [showExportMenuMobile, setShowExportMenuMobile] = useState(false);
  const [exportMenuPos, setExportMenuPos] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);
  const [expandedRows, setExpandedRows] = useState(new Set());
  const [sinCoincidenciaBannerDismissed, setSinCoincidenciaBannerDismissed] = useState(
    () => localStorage.getItem(SIN_COINCIDENCIA_BANNER_KEY) === '1'
  );
  const categoryFilterRef = useRef(null);
  const branchSwitcherRef = useRef(null);
  const exportMenuRef = useRef(null);
  const exportMenuRefMobile = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (categoryFilterRef.current && !categoryFilterRef.current.contains(e.target)) {
        setShowCategoryFilter(false);
      }
      if (
        branchSwitcherRef.current &&
        !branchSwitcherRef.current.contains(e.target) &&
        !e.target.closest('[data-branch-switcher-menu]')
      ) {
        setShowBranchSwitcher(false);
      }
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target) &&
        !e.target.closest('[data-export-menu-desktop]')
      ) {
        setShowExportMenuDesktop(false);
      }
      if (
        exportMenuRefMobile.current &&
        !exportMenuRefMobile.current.contains(e.target) &&
        !e.target.closest('[data-export-menu-mobile]')
      ) {
        setShowExportMenuMobile(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const configCompleta = configInfo?.configurado;
  const sucursales = configInfo?.sucursales || [];
  const sucursalSeleccionada = sucursales.find(s => s.id === selectedBranchId);
  const vendorDeSucursal = (branchId) => (configInfo?.vendors || []).find(v => v.branch_id === branchId)?.vendor_id || '';
  const vendorSeleccionado = vendorDeSucursal(selectedBranchId);
  const selCat = categories.find(c => c.id === selectedCategory);
  const SelCatIcon = selCat ? getCategoryIcon(selCat.nombre, selCat.icono) : Tag;

  const toggleRowExpanded = (id) => setExpandedRows(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  return (
    <div className="h-full flex flex-col">
      <div className="p-4 sm:p-6 flex-1 min-h-0 flex flex-col">
        <div className="mb-6 flex-shrink-0 flex flex-col gap-3 md:flex-row md:items-center md:gap-4 md:flex-wrap">
          <div className="flex items-start justify-between gap-3 md:items-center md:contents">
          <div className="flex flex-col md:flex-row md:items-center gap-1 md:gap-4">
            <h1 className="text-lg sm:text-xl font-bold text-gray-900 flex items-center flex-shrink-0">
              <span className="hidden md:inline">Catálogo </span><span className="pedidosya-brand">PedidosYa</span>
              <img src="/pedidosya-icon.png" alt="PedidosYa" className="pedidosya-icon-inline" />
            </h1>
            {configCompleta && sucursales.length > 0 && (
              <div className="relative flex-shrink-0" ref={branchSwitcherRef}>
                <button
                  type="button"
                  onClick={() => {
                    if (!showBranchSwitcher && branchSwitcherRef.current) {
                      const rect = branchSwitcherRef.current.getBoundingClientRect();
                      setBranchSwitcherPos({ top: rect.bottom + 4, left: rect.left, width: Math.max(rect.width, 256) });
                    }
                    setShowBranchSwitcher(v => !v);
                  }}
                  className="text-lg sm:text-xl font-bold text-gray-900 flex items-center gap-2 min-w-0 hover:text-green-700"
                >
                  <Building2 className="w-5 h-5 text-green-600 flex-shrink-0" />
                  <span className="truncate max-w-[12rem]">{sucursalSeleccionada?.nombre || 'Sucursal'}</span>
                  <ChevronDown className="w-5 h-5 text-gray-400 flex-shrink-0" />
                </button>
                {showBranchSwitcher && branchSwitcherPos && createPortal(
                  <div
                    data-branch-switcher-menu
                    className="fixed bg-white border border-gray-200 rounded-lg shadow-lg z-50 max-h-80 overflow-y-auto"
                    style={{ top: branchSwitcherPos.top, left: branchSwitcherPos.left, width: branchSwitcherPos.width }}
                  >
                    {sucursales.map(s => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => { setSelectedBranchId(s.id); setShowBranchSwitcher(false); }}
                        className={`flex items-center gap-2 w-full px-4 py-2 text-sm text-left hover:bg-gray-50 ${s.id === selectedBranchId ? 'bg-green-50 text-green-700 font-semibold' : 'text-gray-700'}`}
                      >
                        <Building2 className="w-4 h-4 flex-shrink-0" />
                        <span className="truncate">{s.nombre}</span>
                      </button>
                    ))}
                  </div>,
                  document.body
                )}
              </div>
            )}
          </div>
          {/* Exportar — mobile: un solo botón con las opciones */}
          {configCompleta && selectedBranchId && (
            <div className="relative flex-shrink-0 md:hidden" onClick={(e) => e.stopPropagation()} ref={exportMenuRefMobile}>
              <button
                type="button"
                onClick={() => {
                  if (!showExportMenuMobile && exportMenuRefMobile.current) {
                    const rect = exportMenuRefMobile.current.getBoundingClientRect();
                    setExportMenuPos({ top: rect.bottom + 4, left: rect.right - 192 });
                  }
                  setShowExportMenuMobile(v => !v);
                }}
                className="btn btn-secondary p-2"
                disabled={exportingProductos}
              >
                {exportingProductos ? <div className="spinner w-5 h-5" /> : <MoreVertical className="w-5 h-5" />}
              </button>
              {showExportMenuMobile && !exportingProductos && exportMenuPos && createPortal(
                <div
                  data-export-menu-mobile
                  className="fixed w-52 bg-white border border-gray-200 rounded-lg shadow-lg z-50 py-1"
                  style={{ top: exportMenuPos.top, left: exportMenuPos.left }}
                >
                  <button
                    onClick={() => { setShowExportMenuMobile(false); onExportProductos(false); }}
                    className="flex items-center gap-2 w-full px-4 py-2.5 text-sm hover:bg-gray-50 text-gray-700"
                  >
                    <FileText className="w-4 h-4 text-green-600" />Exportar filtrados
                  </button>
                  <button
                    onClick={() => { setShowExportMenuMobile(false); onExportProductos(true); }}
                    className="flex items-center gap-2 w-full px-4 py-2.5 text-sm hover:bg-gray-50 text-gray-700"
                  >
                    <FileText className="w-4 h-4 text-blue-600" />Exportar todo
                  </button>
                  <button
                    onClick={() => { setShowExportMenuMobile(false); onOpenSinCoincidencia(); }}
                    className="flex items-center gap-2 w-full px-4 py-2.5 text-sm hover:bg-gray-50 text-gray-700 border-t border-gray-100"
                  >
                    <Link2 className="w-4 h-4 text-purple-600" />Sin coincidencia
                  </button>
                </div>,
                document.body
              )}
            </div>
          )}
          </div>
          {(() => {
            const productosConAlerta = productos.filter(p => p.precio_pedidosya_discrepancia || p.margen_pedidosya_desactualizado).length;
            if (productosConAlerta === 0) return null;
            return (
              <div className="flex-1 min-w-[220px] flex items-center gap-2 bg-amber-50 border border-amber-200 text-amber-800 text-xs sm:text-sm rounded-lg px-3 py-2">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                <span>
                  {productosConAlerta} producto{productosConAlerta !== 1 ? 's' : ''} en esta página con precio o margen de PedidosYa desactualizado (promo activa en PedidosYa, cambio manual en su portal, o reprecio en la sucursal sin sincronizar). Pasá el mouse sobre cada <AlertTriangle className="w-3.5 h-3.5 inline-block align-text-bottom" /> de la fila para el detalle.
                </span>
              </div>
            );
          })()}
          {configCompleta && selectedBranchId && (
            <div className="flex items-center gap-1.5 text-xs text-gray-400" title="Precio de lista de PedidosYa, independiente de promociones activas; se refresca solo cada algunas horas">
              <span>Precios {formatHaceTiempo(preciosActualizadoEn) || 'sin refrescar aún'}</span>
              <button
                type="button"
                onClick={onRefrescarPrecios}
                disabled={refrescandoPrecios}
                className="underline hover:text-gray-600 disabled:opacity-50"
              >
                {refrescandoPrecios ? 'refrescando…' : 'refrescar'}
              </button>
            </div>
          )}
          {configCompleta && selectedBranchId && (
            <div className="flex items-center gap-2 md:ml-auto hidden md:flex">
              <button
                type="button"
                onClick={onOpenSinCoincidencia}
                className="btn btn-secondary"
                title="Productos del catálogo de PedidosYa que no matchean por código con ningún producto del sistema"
              >
                <Link2 className="w-4 h-4" /> Sin coincidencia
              </button>
              <div className="relative flex-shrink-0" onClick={(e) => e.stopPropagation()} ref={exportMenuRef}>
              <button
                onClick={() => {
                  if (!showExportMenuDesktop && exportMenuRef.current) {
                    const rect = exportMenuRef.current.getBoundingClientRect();
                    setExportMenuPos({ top: rect.bottom + 4, left: rect.right - 192 });
                  }
                  setShowExportMenuDesktop(v => !v);
                }}
                className="btn btn-secondary"
                disabled={exportingProductos}
              >
                {exportingProductos ? (
                  <><div className="spinner w-4 h-4" /> Exportando...</>
                ) : (
                  <><Download className="w-4 h-4" /> Exportar <ChevronDown className="w-3 h-3 ml-1" /></>
                )}
              </button>
              {showExportMenuDesktop && !exportingProductos && exportMenuPos && createPortal(
                <div
                  data-export-menu-desktop
                  className="fixed w-48 bg-white border border-gray-200 rounded-lg shadow-lg z-50"
                  style={{ top: exportMenuPos.top, left: exportMenuPos.left }}
                >
                  <button
                    onClick={() => { setShowExportMenuDesktop(false); onExportProductos(false); }}
                    className="flex items-center gap-2 w-full px-4 py-2 text-sm hover:bg-gray-50 rounded-t-lg"
                  >
                    <FileText className="w-4 h-4 text-green-600" />
                    Filtrados
                  </button>
                  <button
                    onClick={() => { setShowExportMenuDesktop(false); onExportProductos(true); }}
                    className="flex items-center gap-2 w-full px-4 py-2 text-sm hover:bg-gray-50 rounded-b-lg"
                  >
                    <FileText className="w-4 h-4 text-blue-600" />
                    Todos
                  </button>
                </div>,
                document.body
              )}
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 flex flex-col space-y-4">
              {!configCompleta ? (
                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 text-sm text-yellow-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span>Completá la configuración de PedidosYa en <Link to="/settings" className="font-semibold underline">Configuración → PedidosYa</Link> antes de gestionar productos.</span>
                </div>
              ) : (
                <>
                  <div className="flex-shrink-0 bg-white rounded-2xl shadow p-4">
                    <div className="flex gap-3 items-center">
                      <SearchInput
                        value={search}
                        onChange={setSearch}
                        placeholder="Buscar productos..."
                        wrapperClassName="flex-1 min-w-0 transition-all duration-300 ease-in-out"
                      />

                      {/* Botón filtros — solo mobile */}
                      <button
                        type="button"
                        onClick={() => setShowMobileFilters(v => !v)}
                        className="lg:!hidden btn btn-secondary relative flex-shrink-0"
                      >
                        <SlidersHorizontal className="w-4 h-4" />
                        {(selectedCategory || selectedKind || selectedEstado || selectedEnCatalogo || selectedAlerta) && (
                          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-blue-500 rounded-full border-2 border-white" />
                        )}
                      </button>

                      {/* Filtros inline — solo desktop */}
                      <div className="hidden lg:flex gap-3 items-center">
                        <div className="relative" style={{ minWidth: '14rem' }} ref={categoryFilterRef}>
                          <SelCatIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none z-10" />
                          <input
                            type="text"
                            className="form-input pl-9 pr-8 w-full"
                            placeholder="Categoría"
                            value={showCategoryFilter ? categoryQuery : (selCat ? selCat.nombre : '')}
                            onFocus={() => { setShowCategoryFilter(true); setCategoryQuery(''); }}
                            onChange={(e) => setCategoryQuery(e.target.value)}
                          />
                          {selCat && !showCategoryFilter && (
                            <X
                              className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 hover:text-gray-600 cursor-pointer"
                              onClick={(e) => { e.stopPropagation(); setSelectedCategory(''); setCategoryQuery(''); setShowCategoryFilter(false); }}
                            />
                          )}
                          {showCategoryFilter && (
                            <div className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-64 overflow-y-auto">
                              <button type="button" onClick={() => { setSelectedCategory(''); setCategoryQuery(''); setShowCategoryFilter(false); }} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-500 hover:bg-gray-50">
                                <Tag className="h-4 w-4" />Todas las categorías
                              </button>
                              {categories
                                .filter(cat => cat.nombre.toLowerCase().includes(categoryQuery.toLowerCase()))
                                .map(cat => {
                                  const CatIcon = getCategoryIcon(cat.nombre, cat.icono);
                                  return (
                                    <button key={cat.id} type="button" onClick={() => { setSelectedCategory(cat.id); setCategoryQuery(cat.nombre); setShowCategoryFilter(false); }}
                                      className={`w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 ${selectedCategory === cat.id ? 'bg-[var(--primary-light)] text-[var(--primary)] font-medium' : 'text-gray-700'}`}>
                                      <CatIcon className="h-4 w-4 flex-shrink-0" />{cat.nombre}
                                    </button>
                                  );
                                })}
                              {categories.filter(cat => cat.nombre.toLowerCase().includes(categoryQuery.toLowerCase())).length === 0 && (
                                <div className="px-3 py-2 text-sm text-gray-400">Sin resultados</div>
                              )}
                            </div>
                          )}
                        </div>
                        <DropdownSelect
                          icon={Layers}
                          value={selectedKind}
                          onChange={setSelectedKind}
                          options={CLASE_OPTIONS}
                          minWidth="11rem"
                        />
                        <DropdownSelect
                          icon={AlertTriangle}
                          value={selectedAlerta}
                          onChange={setSelectedAlerta}
                          options={ALERTA_OPTIONS}
                          minWidth="16rem"
                        />
                        <DropdownSelect
                          icon={CircleDot}
                          value={selectedEstado}
                          onChange={setSelectedEstado}
                          options={ESTADO_OPTIONS}
                          minWidth="10rem"
                        />
                        <div
                          className={`transition-all duration-300 ease-in-out ${selectedEstado === '' ? 'max-w-[11rem] opacity-100 overflow-visible' : 'max-w-0 opacity-0 overflow-hidden'}`}
                        >
                          <DropdownSelect
                            icon={Package}
                            value={selectedEnCatalogo}
                            onChange={setSelectedEnCatalogo}
                            options={EN_CATALOGO_OPTIONS}
                            className="w-[11rem]"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Panel filtros móvil */}
                    {showMobileFilters && (
                      <div className="lg:hidden mt-3 pt-3 border-t border-gray-100 flex flex-col gap-2">
                        <div className="relative" ref={categoryFilterRef}>
                          <SelCatIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none z-10" />
                          <input
                            type="text"
                            className="form-input pl-9 pr-8 w-full"
                            placeholder="Categoría"
                            value={showCategoryFilter ? categoryQuery : (selCat ? selCat.nombre : '')}
                            onFocus={() => { setShowCategoryFilter(true); setCategoryQuery(''); }}
                            onChange={(e) => setCategoryQuery(e.target.value)}
                          />
                          {selCat && !showCategoryFilter && (
                            <X className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 hover:text-gray-600 cursor-pointer"
                              onClick={(e) => { e.stopPropagation(); setSelectedCategory(''); setCategoryQuery(''); setShowCategoryFilter(false); }} />
                          )}
                          {showCategoryFilter && (
                            <div className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-64 overflow-y-auto">
                              <button type="button" onClick={() => { setSelectedCategory(''); setCategoryQuery(''); setShowCategoryFilter(false); setShowMobileFilters(false); }} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-500 hover:bg-gray-50">
                                <Tag className="h-4 w-4" />Todas las categorías
                              </button>
                              {categories
                                .filter(cat => cat.nombre.toLowerCase().includes(categoryQuery.toLowerCase()))
                                .map(cat => {
                                  const CatIcon = getCategoryIcon(cat.nombre, cat.icono);
                                  return (
                                    <button key={cat.id} type="button" onClick={() => { setSelectedCategory(cat.id); setCategoryQuery(cat.nombre); setShowCategoryFilter(false); setShowMobileFilters(false); }}
                                      className={`w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 ${selectedCategory === cat.id ? 'bg-[var(--primary-light)] text-[var(--primary)] font-medium' : 'text-gray-700'}`}>
                                      <CatIcon className="h-4 w-4 flex-shrink-0" />{cat.nombre}
                                    </button>
                                  );
                                })}
                              {categories.filter(cat => cat.nombre.toLowerCase().includes(categoryQuery.toLowerCase())).length === 0 && (
                                <div className="px-3 py-2 text-sm text-gray-400">Sin resultados</div>
                              )}
                            </div>
                          )}
                        </div>
                        <DropdownSelect
                          icon={Layers}
                          value={selectedKind}
                          onChange={setSelectedKind}
                          options={CLASE_OPTIONS}
                          onSelect={() => setShowMobileFilters(false)}
                        />
                        <DropdownSelect
                          icon={AlertTriangle}
                          value={selectedAlerta}
                          onChange={setSelectedAlerta}
                          options={ALERTA_OPTIONS}
                          onSelect={() => setShowMobileFilters(false)}
                        />
                        <DropdownSelect
                          icon={CircleDot}
                          value={selectedEstado}
                          onChange={setSelectedEstado}
                          options={ESTADO_OPTIONS}
                          onSelect={() => setShowMobileFilters(false)}
                        />
                        {selectedEstado === '' && (
                          <DropdownSelect
                            icon={Package}
                            value={selectedEnCatalogo}
                            onChange={setSelectedEnCatalogo}
                            options={EN_CATALOGO_OPTIONS}
                            onSelect={() => setShowMobileFilters(false)}
                          />
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-h-0 flex flex-col">
                    {!vendorSeleccionado ? (
                      <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 text-sm text-yellow-800 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                        <span>Esta sucursal no tiene un Vendor ID configurado. Cargalo en <Link to="/settings" className="font-semibold underline">Configuración → PedidosYa</Link>.</span>
                      </div>
                    ) : productosError ? (
                      <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800">{productosError}</div>
                    ) : loadingProductos ? (
                      <div className="flex items-center justify-center h-40">
                        <div className="spinner w-8 h-8" />
                      </div>
                    ) : (
                      <>
                        {(selectedRows.size > 0 || selectAllGlobal) && (
                          <div className="flex flex-col gap-2 mb-3 flex-shrink-0">
                            <div className="flex flex-wrap items-center gap-2 px-4 py-2 bg-blue-50 border border-blue-200 rounded-lg">
                              <span className="text-sm text-blue-700 font-medium">
                                {selectAllGlobal ? `${total} seleccionado(s) (todos)` : `${selectedRows.size} seleccionado(s)`}
                              </span>
                              <button
                                type="button"
                                onClick={() => { onSetBulkPrecioTipo('incrementar'); onSetBulkPrecioValor(''); onSetShowBulkPrecioModal(true); }}
                                className="btn btn-secondary btn-sm"
                              >
                                <Percent className="w-4 h-4" />
                                Precio PedidosYa
                              </button>
                              {bulkMostrarAlta && (
                                <button
                                  type="button"
                                  onClick={onBulkAlta}
                                  disabled={bulkAltaApplying}
                                  className="btn btn-secondary btn-sm disabled:opacity-50"
                                  title="Dar de alta (función beta, puede fallar)"
                                >
                                  {bulkAltaApplying ? <div className="spinner w-4 h-4" /> : <UploadCloud className="w-4 h-4" />}
                                  Dar de alta
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide bg-purple-100 text-purple-700 rounded">
                                    <FlaskConical className="w-2.5 h-2.5" />Beta
                                  </span>
                                </button>
                              )}
                              {bulkMostrarQuitar && (
                                <button
                                  type="button"
                                  onClick={onRequestBulkQuitar}
                                  disabled={bulkTogglingOff}
                                  className="btn btn-sm bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 disabled:opacity-50"
                                >
                                  {bulkTogglingOff ? <div className="spinner spinner-on-light w-4 h-4" /> : <Trash2 className="w-4 h-4" />}
                                  Quitar de PedidosYa
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={onClearSelection}
                                className="btn btn-sm ml-auto text-gray-500 border border-gray-300 hover:bg-gray-100"
                              >
                                <X className="w-4 h-4" />
                                Limpiar selección
                              </button>
                            </div>
                            {!selectAllGlobal && productos.length > 0 && productos.every(p => selectedRows.has(p.product_id)) && total > productos.length && (
                              <div className="px-4 py-2 bg-yellow-50 border border-yellow-200 rounded-lg text-sm text-yellow-800 flex items-center gap-3">
                                <span>Solo están seleccionados los {productos.length} productos de esta página.</span>
                                <button
                                  type="button"
                                  onClick={onSelectAllGlobal}
                                  className="font-semibold text-yellow-900 underline hover:text-yellow-700 whitespace-nowrap"
                                >
                                  Seleccionar los {total} productos
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      <div className="table-container flex-1 min-h-0 flex flex-col">
                        <div className="overflow-auto flex-1 min-h-0">
                          <table className="table table-collapsible table-sticky-head pedidosya-table">
                            <thead>
                              <tr>
                                <th style={{ width: '2.5rem' }}>
                                  <input
                                    type="checkbox"
                                    className="w-4 h-4 rounded border-gray-300 text-green-600 focus:ring-green-500 cursor-pointer"
                                    checked={selectAllGlobal || (productos.length > 0 && productos.every(p => selectedRows.has(p.product_id)))}
                                    onChange={onToggleSelectAll}
                                  />
                                </th>
                                <th onClick={() => requestSort('nombre')} className="cursor-pointer select-none hover:bg-gray-50">
                                  Producto <SortIcon columnKey="nombre" sortConfig={sortConfig} />
                                </th>
                                <th style={{ textAlign: 'center' }} onClick={() => requestSort('codigo_barras')} className="cursor-pointer select-none hover:bg-gray-50">
                                  Código <SortIcon columnKey="codigo_barras" sortConfig={sortConfig} />
                                </th>
                                <th style={{ textAlign: 'center' }}>Categoría</th>
                                <th style={{ textAlign: 'center' }}>Clase</th>
                                <th style={{ textAlign: 'center' }} onClick={() => requestSort('precio_sucursal')} className="cursor-pointer select-none bg-yellow-100 hover:bg-yellow-200">
                                  Precio Sucursal <SortIcon columnKey="precio_sucursal" sortConfig={sortConfig} />
                                </th>
                                <th style={{ textAlign: 'center' }} onClick={() => requestSort('margen_pedidosya')} className="cursor-pointer select-none bg-yellow-100 hover:bg-yellow-200">
                                  Margen PedidosYa <SortIcon columnKey="margen_pedidosya" sortConfig={sortConfig} />
                                </th>
                                <th style={{ textAlign: 'center' }} onClick={() => requestSort('precio_pedidosya')} className="cursor-pointer select-none bg-yellow-100 hover:bg-yellow-200">
                                  Precio PedidosYa <SortIcon columnKey="precio_pedidosya" sortConfig={sortConfig} />
                                </th>
                                <th style={{ textAlign: 'center' }}>En PedidosYa</th>
                                <th style={{ textAlign: 'center' }}>Acción</th>
                              </tr>
                            </thead>
                            <tbody>
                              {productos.length === 0 ? (
                                <tr>
                                  <td colSpan={10} className="text-center text-gray-400">No hay productos para mostrar.</td>
                                </tr>
                              ) : productos.map(p => {
                                const cat = categories.find(c => c.id === p.categoria_id);
                                const CatIcon = getCategoryIcon(cat?.nombre, cat?.icono);
                                return (
                                <tr key={p.product_id} className="group" data-expanded={expandedRows.has(p.product_id) ? 'true' : undefined}>
                                  <td data-mobile="hide">
                                    <input
                                      type="checkbox"
                                      className="w-4 h-4 rounded border-gray-300 text-green-600 focus:ring-green-500 cursor-pointer"
                                      checked={selectedRows.has(p.product_id)}
                                      onChange={() => onToggleRowSelection(p.product_id)}
                                    />
                                  </td>
                                  <td data-mobile="title" onClick={() => toggleRowExpanded(p.product_id)} className="md:cursor-default cursor-pointer">
                                    <div className="flex items-center gap-3 min-w-0">
                                      <ProductAvatar imageUrl={p.imagen_pedidosya} CatIcon={CatIcon} onPreview={setPreviewImage} />
                                      <div className="min-w-0">
                                        <CopyableText value={p.nombre} label="Copiar nombre" className="font-medium text-gray-900" />
                                        {p.tipo && (
                                          <div className="text-sm text-gray-500 capitalize">{p.tipo.replace('_', ' ')}</div>
                                        )}
                                      </div>
                                    </div>
                                    <ChevronDown className={`md:hidden w-4 h-4 text-gray-400 flex-shrink-0 transition-transform duration-200 ${expandedRows.has(p.product_id) ? 'rotate-180' : ''}`} />
                                  </td>
                                  <td className="text-center" data-label="Código">
                                    <div>
                                      {p.codigo_barras ? (
                                        <CopyableText value={p.codigo_barras} label="Copiar código" className="text-sm text-blue-600 justify-center" />
                                      ) : (
                                        <span className="text-sm text-blue-600">N/A</span>
                                      )}
                                    </div>
                                    {(appConfig?.sku_enabled ?? true) && p.sku && (
                                      <div>
                                        <CopyableText value={p.sku} label="Copiar SKU" className="text-xs text-gray-400 justify-center" iconClassName="w-3 h-3" />
                                      </div>
                                    )}
                                  </td>
                                  <td className="text-center" data-label="Categoría">
                                    <span className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-blue-100 text-blue-800 rounded-full">
                                      <CatIcon className="w-3 h-3" />
                                      {cat?.nombre || 'Sin categoría'}
                                    </span>
                                  </td>
                                  <td className="text-center" data-label="Clase">
                                    {p.kind === 'combo' ? (
                                      <span className="px-2 py-1 text-xs font-medium bg-purple-100 text-purple-800 rounded-full inline-flex items-center gap-1 w-fit mx-auto">
                                        <Layers className="w-3 h-3" /> Combo
                                      </span>
                                    ) : (
                                      <span className="px-2 py-1 text-xs font-medium bg-gray-100 text-gray-700 rounded-full w-fit mx-auto block">Normal</span>
                                    )}
                                  </td>
                                  <td className="text-center bg-yellow-50 group-hover:bg-[#fefbd6]" data-label="Precio">
                                    {p.precio_sucursal != null ? `$${Number(p.precio_sucursal).toFixed(2)}` : '—'}
                                  </td>
                                  <td className="text-center bg-yellow-50 group-hover:bg-[#fefbd6]" data-label="Margen %">
                                    {p.precio_sucursal != null ? (
                                      <div className="flex items-center justify-center gap-1">
                                        <MargenPedidosYaInput
                                          value={p.margen_pedidosya != null ? Number(p.margen_pedidosya) : ''}
                                          disabled={p.existe_en_pedidosya ? updatingPrecioId === p.product_id : updatingPrecioAltaId === p.product_id}
                                          onCommit={(margen) => onUpdateMargen(p, margen)}
                                        />
                                        {p.margen_pedidosya_desactualizado && (
                                          <span
                                            className="shrink-0"
                                            title={`El precio de sucursal cambió desde la última vez que se guardó este margen: \nel margen real hoy es ${p.margen_pedidosya_actual}% (no ${p.margen_pedidosya}%)\nGuardá un nuevo margen o precio para actualizarlo en PedidosYa.`}
                                          >
                                            <AlertTriangle className="w-4 h-4 text-amber-600" />
                                          </span>
                                        )}
                                      </div>
                                    ) : (
                                      <span className="text-sm text-gray-400" title="Configurá el precio de venta en la sucursal para poder editar el margen">—</span>
                                    )}
                                  </td>
                                  <td className="text-center bg-yellow-50 group-hover:bg-[#fefbd6]" data-label="Precio PedidosYa">
                                    {p.existe_en_pedidosya ? (
                                      <div className="flex items-center justify-center gap-1">
                                        <PrecioPedidosYaInput
                                          value={p.precio_pedidosya != null ? Number(p.precio_pedidosya) : ''}
                                          disabled={updatingPrecioId === p.product_id}
                                          onCommit={(precio) => onUpdatePrecioPedidosYa(p, precio)}
                                        />
                                        {p.precio_pedidosya_discrepancia && (
                                          <span
                                            className="shrink-0"
                                            title={`Precio distinto al configurado en MarketApp (${p.precio_pedidosya_configurado != null ? `$${Number(p.precio_pedidosya_configurado).toFixed(2)}` : '—'})\nPuede ser una promo activa en PedidosYa o un cambio manual en su portal\nrevisalo ahí.`}
                                          >
                                            <AlertTriangle className="w-4 h-4 text-amber-600" />
                                          </span>
                                        )}
                                      </div>
                                    ) : (
                                      <div title="Precio con el que se va a dar de alta (función beta). Todavía no se envía a PedidosYa.">
                                        <PrecioPedidosYaInput
                                          value={p.precio_pedidosya_alta != null ? Number(p.precio_pedidosya_alta) : ''}
                                          disabled={updatingPrecioAltaId === p.product_id}
                                          onCommit={(precio) => onUpdatePrecioAlta(p, precio)}
                                        />
                                      </div>
                                    )}
                                  </td>
                                  <td className="text-center" data-label="Estado">
                                    {p.activo_pedidosya ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-green-100 text-green-800 rounded-full">
                                        <CheckCircle2 className="w-3 h-3" /> Publicado
                                      </span>
                                    ) : (
                                      <span className="px-2 py-1 text-xs font-medium bg-gray-100 text-gray-600 rounded-full">
                                        No publicado
                                      </span>
                                    )}
                                  </td>
                                  <td data-mobile="actions">
                                    <div className="flex justify-end">
                                      {!p.codigo_barras ? (
                                        <span className="text-xs text-gray-400" title="El producto necesita código de barras para sincronizar con PedidosYa">
                                          Sin código de barras
                                        </span>
                                      ) : !p.existe_en_pedidosya ? (
                                        <span title={!p.precio_pedidosya_alta
                                          ? 'Falta definir el precio'
                                          : 'Dar de alta (función beta, puede fallar)'}
                                        >
                                          <button
                                            onClick={() => onAltaProducto(p)}
                                            disabled={altaId === p.product_id || !p.precio_pedidosya_alta}
                                            className="btn btn-sm btn-secondary disabled:opacity-50"
                                          >
                                            {altaId === p.product_id
                                              ? <div className="spinner w-3.5 h-3.5" />
                                              : <UploadCloud className="w-3.5 h-3.5" />}
                                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide bg-purple-100 text-purple-700 rounded">
                                              <FlaskConical className="w-2.5 h-2.5" />Beta
                                            </span>
                                          </button>
                                        </span>
                                      ) : p.activo_pedidosya ? (
                                        <button
                                          onClick={() => onRequestQuitar(p)}
                                          disabled={togglingId === p.product_id}
                                          className="btn-delete-light"
                                          title="Quitar de PedidosYa"
                                        >
                                          {togglingId === p.product_id
                                            ? <div className="spinner spinner-on-light w-3.5 h-3.5" />
                                            : <Trash2 className="w-4 h-4" />}
                                        </button>
                                      ) : (
                                        <button
                                          onClick={() => onToggleProducto(p)}
                                          disabled={togglingId === p.product_id}
                                          className="btn btn-sm btn-primary"
                                        >
                                          {togglingId === p.product_id
                                            ? <div className="spinner w-3.5 h-3.5" />
                                            : 'Publicar'}
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );})}
                            </tbody>
                          </table>
                        </div>
                        <Pagination
                          currentPage={page}
                          totalPages={totalPages}
                          totalItems={total}
                          itemsPerPage={perPage}
                          onPageChange={setPage}
                          itemName="productos"
                          isPrefetching={prefetchingNext}
                        />
                      </div>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
        </div>
      </div>

      {showBulkPrecioModal && (
        <div className={`modal-overlay${bulkPrecioModalClosing ? ' closing' : ''}`}>
          <div className={`modal-content modal-content-bounce max-w-md${bulkPrecioModalClosing ? ' closing' : ''}`}>
            <div className="modal-header">
              <h3 className="modal-title flex items-center gap-2">
                <Percent className="w-5 h-5 text-pink-600" />
                Cambio masivo de Precio PedidosYa
              </h3>
              <button onClick={onCloseBulkPrecioModal} className="modal-close">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mb-4 bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-800">
              Aplicar a <strong>{selectAllGlobal ? `${total} producto(s)` : `${selectedRows.size} producto(s)`}</strong> seleccionado(s)
            </div>

            <div className="space-y-4">
              <div className="form-group">
                <label className="form-label">Tipo de cambio</label>
                <div className="flex gap-2 mt-1">
                  {[
                    { value: 'incrementar', label: 'Incrementar' },
                    { value: 'decrementar', label: 'Decrementar' },
                  ].map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onSetBulkPrecioTipo(opt.value)}
                      className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium border transition-colors ${
                        bulkPrecioTipo === opt.value
                          ? 'bg-pink-600 text-white border-pink-600'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-pink-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">{bulkPrecioTipo === 'incrementar' ? 'Incremento' : 'Decremento'}</label>
                <div className="flex items-center gap-2 mt-1">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="form-input w-32 text-center"
                    value={bulkPrecioValor}
                    onChange={(e) => onSetBulkPrecioValor(e.target.value)}
                    placeholder="0.00"
                    autoFocus
                  />
                  <span className="text-gray-500 font-medium">%</span>
                </div>
              </div>

              <div className="bg-gray-50 rounded-lg p-3 text-xs text-gray-600">
                {bulkPrecioTipo === 'incrementar' ? (
                  <span>Al precio actual en PedidosYa de cada producto seleccionado se le sumará <strong>{bulkPrecioValor || '0'}%</strong>. Los productos sin precio en PedidosYa se omiten.</span>
                ) : (
                  <span>Al precio actual en PedidosYa de cada producto seleccionado se le restará <strong>{bulkPrecioValor || '0'}%</strong>. Los productos sin precio en PedidosYa se omiten.</span>
                )}
              </div>
            </div>

            <div className="flex justify-end space-x-3 mt-6">
              <button type="button" onClick={onCloseBulkPrecioModal} className="btn btn-secondary">
                Cancelar
              </button>
              <button
                type="button"
                onClick={onApplyBulkPrecio}
                disabled={bulkPrecioValor === '' || bulkApplying}
                className="btn btn-primary disabled:opacity-50"
              >
                {bulkApplying ? <div className="spinner w-4 h-4" /> : <Percent className="w-4 h-4" />}
                Aplicar
              </button>
            </div>
          </div>
        </div>
      )}

      {(quitarTarget || quitarModalClosing) && (
        <div className={`modal-overlay${quitarModalClosing ? ' closing' : ''}`}>
          <div className={`modal-content modal-content-bounce max-w-md${quitarModalClosing ? ' closing' : ''}`}>
            <div className="modal-header">
              <h3 className="modal-title flex items-center gap-2">
                <Trash2 className="w-5 h-5 text-red-600" />
                Quitar de PedidosYa
              </h3>
              <button onClick={onCloseQuitarModal} className="modal-close">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mb-4 bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-800">
              {quitarTarget === 'bulk' ? (
                <span>
                  Estás por quitar <strong>{selectAllGlobal ? `${total} producto(s)` : `${selectedRows.size} producto(s)`}</strong> de PedidosYa.
                </span>
              ) : (
                <span>
                  Estás por quitar <strong>{quitarTarget?.nombre}</strong> de PedidosYa.
                </span>
              )}
              <br />El o los productos dejarán de estar disponibles para pedidos a través de PedidosYa.
            </div>

            <div className="flex justify-end space-x-3 mt-6">
              <button type="button" onClick={onCloseQuitarModal} disabled={quitarConfirmLoading} className="btn btn-secondary">
                Cancelar
              </button>
              <button
                type="button"
                onClick={onConfirmQuitar}
                disabled={quitarConfirmLoading}
                className="btn bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
              >
                {quitarConfirmLoading ? (
                  <><div className="spinner w-4 h-4" /> Quitando...</>
                ) : (
                  <><Trash2 className="w-4 h-4" /> Quitar</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {(showSinCoincidenciaModal || sinCoincidenciaModalClosing) && (
        <div className={`modal-overlay${sinCoincidenciaModalClosing ? ' closing' : ''}`}>
          <div className={`modal-content modal-content-bounce !max-w-[90vw] !w-[90vw] !h-[95vh] !max-h-[95vh] !flex !flex-col !overflow-hidden${sinCoincidenciaModalClosing ? ' closing' : ''}`}>
            <div className="modal-header flex-shrink-0">
              <h3 className="modal-title flex items-center gap-2">
                <Link2 className="w-5 h-5 text-purple-600" />
                Productos de PedidosYa sin coincidencia
              </h3>
              <button onClick={onCloseSinCoincidenciaModal} className="modal-close">
                <X className="w-5 h-5" />
              </button>
            </div>

            {!sinCoincidenciaBannerDismissed && (
              <div className="mb-4 bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-800 flex-shrink-0 flex items-start gap-2">
                <div className="flex-1">
                  Productos que PedidosYa ya tiene cargados para esta sucursal pero que no se pudieron asociar a ningún producto del sistema por código de barras. A la derecha te mostramos la mejor coincidencia posible entre los productos del sistema que todavía no están vinculados a PedidosYa.
                </div>
                <button
                  type="button"
                  onClick={() => { localStorage.setItem(SIN_COINCIDENCIA_BANNER_KEY, '1'); setSinCoincidenciaBannerDismissed(true); }}
                  className="text-blue-400 hover:text-blue-600 transition-colors p-0.5 flex-shrink-0"
                  title="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="mb-3 flex-shrink-0">
              <SearchInput
                value={sinCoincidenciaSearch}
                onChange={onChangeSinCoincidenciaSearch}
                placeholder="Buscar por nombre, SKU o código..."
                wrapperClassName="max-w-sm"
              />
            </div>

            {loadingSinCoincidencia ? (
              <div className="flex items-center justify-center h-40">
                <div className="spinner w-8 h-8" />
              </div>
            ) : sinCoincidenciaError ? (
              <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800">{sinCoincidenciaError}</div>
            ) : sinCoincidenciaItems.length === 0 ? (
              <div className="text-center text-gray-400 py-10 flex flex-col items-center gap-2">
                <CheckCircle2 className="w-8 h-8 text-green-500" />
                {sinCoincidenciaSearch
                  ? 'No hay productos sin coincidencia que coincidan con esa búsqueda.'
                  : `Todos los productos del catálogo remoto de PedidosYa (${sinCoincidenciaTotalRemoto}) matchean por código con algún producto del sistema.`}
              </div>
            ) : (
              <>
                {(sinCoincidenciaSelectedRows.size > 0 || sinCoincidenciaSelectAllGlobal) && (
                  <div className="flex flex-col gap-2 mb-3 flex-shrink-0">
                    <div className="flex flex-wrap items-center gap-2 px-4 py-2 bg-blue-50 border border-blue-200 rounded-lg">
                      <span className="text-sm text-blue-700 font-medium">
                        {sinCoincidenciaSelectAllGlobal ? `${sinCoincidenciaTotal} seleccionado(s) (todos)` : `${sinCoincidenciaSelectedRows.size} seleccionado(s)`}
                      </span>
                      <button
                        type="button"
                        onClick={onClearSinCoincidenciaSelection}
                        className="btn btn-sm ml-auto text-gray-500 border border-gray-300 hover:bg-gray-100"
                      >
                        <X className="w-4 h-4" />
                        Limpiar selección
                      </button>
                    </div>
                    {!sinCoincidenciaSelectAllGlobal && sinCoincidenciaTotal > sinCoincidenciaItems.length && (
                      <div className="px-4 py-2 bg-yellow-50 border border-yellow-200 rounded-lg text-sm text-yellow-800 flex items-center gap-3">
                        <span>Solo están seleccionados {sinCoincidenciaSelectedRows.size} producto(s) de esta página.</span>
                        <button
                          type="button"
                          onClick={onSelectAllSinCoincidenciaGlobal}
                          className="font-semibold text-yellow-900 underline hover:text-yellow-700 whitespace-nowrap"
                        >
                          Seleccionar los {sinCoincidenciaTotal} productos
                        </button>
                      </div>
                    )}
                  </div>
                )}
                <div className="table-container flex-1 min-h-0 flex flex-col">
                  <div className="overflow-auto flex-1 min-h-0">
                    <table className="table table-sticky-head" style={{ tableLayout: 'fixed', width: '100%' }}>
                      <thead>
                        <tr>
                          <th style={{ width: '2.5rem' }}>
                            <input
                              type="checkbox"
                              className="w-4 h-4 rounded border-gray-300 text-green-600 focus:ring-green-500 cursor-pointer"
                              checked={sinCoincidenciaSelectAllGlobal || (sinCoincidenciaItems.length > 0 && sinCoincidenciaItems.every(it => sinCoincidenciaSelectedRows.has(it.pedidosya_sku)))}
                              onChange={onToggleSinCoincidenciaSelectAll}
                            />
                          </th>
                          <th style={{ width: '25%' }}>PedidosYa</th>
                          <th style={{ width: '25%' }}>Mejor coincidencia</th>
                          <th style={{ textAlign: 'right', width: '11%' }}>Sucursal</th>
                          <th style={{ textAlign: 'center', width: '11%' }}>Margen PY</th>
                          <th style={{ textAlign: 'center', width: '13%' }}>Precio PY</th>
                          <th style={{ textAlign: 'center', width: '9%' }}>%</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sinCoincidenciaItems.map((it, idx) => (
                          <tr key={it.pedidosya_sku || idx}>
                            <td>
                              <input
                                type="checkbox"
                                className="w-4 h-4 rounded border-gray-300 text-green-600 focus:ring-green-500 cursor-pointer"
                                checked={sinCoincidenciaSelectAllGlobal || sinCoincidenciaSelectedRows.has(it.pedidosya_sku)}
                                onChange={() => onToggleSinCoincidenciaRowSelection(it.pedidosya_sku)}
                              />
                            </td>
                            <td>
                              <div className="flex items-center gap-3 min-w-0">
                                {it.pedidosya_imagen ? (
                                  <img src={it.pedidosya_imagen} alt="" className="w-10 h-10 rounded-full object-cover flex-shrink-0 bg-gray-100" />
                                ) : (
                                  <div className="w-10 h-10 rounded-full bg-gray-100 flex-shrink-0 flex items-center justify-center">
                                    <Package className="w-4 h-4 text-gray-400" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="font-medium text-gray-900 truncate" title={it.pedidosya_nombre || ''}>
                                    {it.pedidosya_nombre || 'Sin nombre'}
                                  </div>
                                  <div className="text-xs text-gray-400">
                                    SKU: {it.pedidosya_sku}
                                    {it.pedidosya_precio != null && <> · ${Number(it.pedidosya_precio).toFixed(2)}</>}
                                    {!it.pedidosya_activo && <> · <span className="text-gray-400">inactivo</span></>}
                                  </div>
                                  {it.pedidosya_codigos_barras?.length > 0 && (
                                    <div className="text-xs text-gray-400">
                                      Código: <CopyableText value={it.pedidosya_codigos_barras.join(', ')} label="Copiar código" className="inline-flex text-gray-400" iconClassName="w-3 h-3" />
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <SugerenciaCells
                              sugerencia={it.sugerencias[0]}
                              precioPedidosyaActual={it.pedidosya_precio}
                            />
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    currentPage={sinCoincidenciaPage}
                    totalPages={sinCoincidenciaTotalPages}
                    totalItems={sinCoincidenciaTotal}
                    itemsPerPage={sinCoincidenciaPerPage}
                    onPageChange={onChangeSinCoincidenciaPage}
                    itemName="productos sin coincidencia"
                  />
                </div>
              </>
            )}

            <div className="flex-shrink-0 flex justify-end mt-auto pt-6">
              <button type="button" onClick={onCloseSinCoincidenciaModal} className="btn btn-secondary">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      <ImagePreviewOverlay imageUrl={previewImage} onClose={() => setPreviewImage(null)} />
    </div>
  );
};

export default PedidosYaView;
