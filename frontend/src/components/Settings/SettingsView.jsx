import React from 'react';
import { API } from '../../App';
import { formatAmount } from '../../lib/utils';
import LogoUploader from '../LogoUploader';
import UserManagement from '../UserManagement';
import AuditLogs from '../AuditLogs';
import {
  Settings as SettingsIcon,
  Save,
  Building2,
  Users,
  Calculator,
  ShoppingCart,
  Archive,
  Globe,
  Receipt,
  Volume2,
  VolumeX,
  Grid3X3,
  List,
  Palette,
  Check,
  Wifi,
  Zap,
  ZapOff,
  Moon,
  Sun,
  FileText,
  Search,
  ScrollText,
  X,
  Store,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { COLOR_THEMES, getContrastColor } from './index';

const SettingsView = ({
  config,
  loading,
  saving,
  activeTab,
  setActiveTab,
  taxInput,
  setTaxInput,
  afipConfig,
  setAfipConfig,
  afipStatus,
  afipSaving,
  afipTesting,
  afipTestResult,
  certFile,
  setCertFile,
  keyFile,
  setKeyFile,
  p12File,
  setP12File,
  p12Password,
  setP12Password,
  activeTheme,
  handleRestoreDefaults,
  updateConfig,
  handleLogoUpdate,
  handleThemeSelect,
  handleCustomColor,
  handleCustomSecondary,
  handleCustomTertiary,
  handleSaveAfip,
  handleTestAfip,
  darkMode,
  onDarkModeToggle,
  showSkuEnableModal,
  skuEnableModalClosing,
  pendingSkuCount,
  skuEnableBusy,
  skuEnableModalPrefix,
  setSkuEnableModalPrefix,
  onToggleSkuEnabled,
  onCancelSkuEnable,
  onConfirmSkuEnableOnly,
  onConfirmSkuEnableAndGenerate,
  showPedidosYaTab,
  loadingPyConfig,
  pyConfigInfo,
  pyForm,
  updatePyForm,
  updatePyVendorRow,
  pySaving,
  onSavePyConfig,
  pyTesting,
  pyTestResult,
  onTestPyConnection,
  showPySaveModal,
  pySaveModalClosing,
  onCancelPySave,
  onConfirmPySave,
}) => {
  const tabs = [
    { id: 'company', label: 'Empresa', icon: Building2 },
    { id: 'users', label: 'Usuarios', icon: Users },
    { id: 'financial', label: 'Finanzas', icon: Calculator },
    { id: 'pos', label: 'Punto de Venta', icon: ShoppingCart },
    { id: 'inventory', label: 'Inventario', icon: Archive },
    { id: 'interface', label: 'Interfaz', icon: Grid3X3 },
    { id: 'receipt', label: 'Recibos', icon: Receipt },
    { id: 'afip', label: 'ARCA / AFIP', icon: FileText },
    ...(showPedidosYaTab ? [{ id: 'pedidosya', label: 'PedidosYa', icon: Store }] : []),
    { id: 'logs', label: 'Logs', icon: ScrollText },
  ];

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
    <div>
      {/* Tabs */}
      <div className="bg-white border-b border-gray-200 overflow-x-auto px-6">
        <nav className="flex min-w-max">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-5 py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'border-primary text-primary'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      <div className="p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center mb-6 gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-2">
              <SettingsIcon className="w-6 h-6 sm:w-8 sm:h-8 inline mr-3" />
              Configuración del Sistema
            </h1>
            <p className="text-gray-600">
              Personaliza la configuración de tu negocio
            </p>
          </div>
          {saving && (
            <div className="flex items-center gap-2 text-sm text-gray-400">
              <div className="spinner w-4 h-4" />
              <span>Guardando...</span>
            </div>
          )}
        </div>

        {/* Tab Content */}
        <div className="bg-white rounded-2xl shadow p-4 sm:p-6">
          {/* Company Information */}
          {activeTab === 'company' && (
            <div className="space-y-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                Información de la Empresa
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="form-group">
                  <label className="form-label">Nombre de la Empresa *</label>
                  <input
                    type="text"
                    className="form-input"
                    value={config?.company_name || ''}
                    onChange={(e) => updateConfig('company_name', e.target.value)}
                    placeholder="Mi Supermercado"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">RUC/NIT</label>
                  <input
                    type="text"
                    className="form-input"
                    value={config?.company_tax_id || ''}
                    onChange={(e) => updateConfig('company_tax_id', e.target.value)}
                    placeholder="1234567890001"
                  />
                </div>

                <div className="form-group md:col-span-2">
                  <label className="form-label">Dirección</label>
                  <input
                    type="text"
                    className="form-input"
                    value={config?.company_address || ''}
                    onChange={(e) => updateConfig('company_address', e.target.value)}
                    placeholder="Calle Principal 123, Ciudad"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Teléfono</label>
                  <input
                    type="tel"
                    className="form-input"
                    value={config?.company_phone || ''}
                    onChange={(e) => updateConfig('company_phone', e.target.value)}
                    placeholder="+593 99 123 4567"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Email</label>
                  <input
                    type="email"
                    className="form-input"
                    value={config?.company_email || ''}
                    onChange={(e) => updateConfig('company_email', e.target.value)}
                    placeholder="contacto@misupermercado.com"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Usuarios */}
          {activeTab === 'users' && (
            <div className="-m-4 sm:-m-6">
              <UserManagement />
            </div>
          )}

          {/* Logs del sistema */}
          {activeTab === 'logs' && <AuditLogs />}

          {/* Financial Settings */}
          {activeTab === 'financial' && (
            <div className="space-y-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                Configuración Financiera
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="form-group">
                  <label className="form-label">Impuesto (%) *</label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      className="form-input pr-8"
                      value={taxInput}
                      onChange={(e) => setTaxInput(e.target.value)}
                      onBlur={(e) => {
                        const val = parseFloat(e.target.value.replace(',', '.'));
                        if (!isNaN(val) && val >= 0 && val <= 100) {
                          updateConfig('tax_rate', val / 100);
                          setTaxInput(String(val));
                        } else {
                          setTaxInput(config?.tax_rate != null ? String(config.tax_rate * 100) : '');
                        }
                      }}
                      placeholder="12"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500">%</span>
                  </div>
                  <p className="text-sm text-gray-500 mt-1">
                    Impuesto aplicado a todas las ventas
                  </p>
                </div>

                <div className="form-group">
                  <label className="form-label">Símbolo de Moneda</label>
                  <input
                    type="text"
                    className="form-input"
                    value={config?.currency_symbol || ''}
                    onChange={(e) => updateConfig('currency_symbol', e.target.value)}
                    placeholder="$"
                    maxLength="3"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Código de Moneda</label>
                  <select
                    className="form-select"
                    value={config?.currency_code || ''}
                    onChange={(e) => updateConfig('currency_code', e.target.value)}
                  >
                    <option value="USD">USD - Dólar Americano</option>
                    <option value="EUR">EUR - Euro</option>
                    <option value="COP">COP - Peso Colombiano</option>
                    <option value="MXN">MXN - Peso Mexicano</option>
                    <option value="PEN">PEN - Sol Peruano</option>
                    <option value="ARS">ARS - Peso Argentino</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Redondeo de Precios</label>
                  <select
                    className="form-select"
                    value={config?.redondeo_precio ?? 100}
                    onChange={(e) => updateConfig('redondeo_precio', parseInt(e.target.value))}
                  >
                    <option value="0">Sin redondeo</option>
                    <option value="10">$10</option>
                    <option value="50">$50</option>
                    <option value="100">$100</option>
                    <option value="200">$200</option>
                    <option value="500">$500</option>
                  </select>
                  <p className="text-sm text-gray-500 mt-1">
                    Aplica al importar productos y al actualizar precios desde compras
                  </p>
                </div>
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                <h4 className="font-medium text-blue-900 mb-2">Vista previa de precio</h4>
                <div className="text-lg">
                  Producto: <span className="font-semibold">{config?.currency_symbol}10.00</span>
                  <br />
                  Impuesto ({((config?.tax_rate ?? 0.12) * 100).toFixed(2)}%): <span className="font-semibold">{config?.currency_symbol}{formatAmount(10 * (config?.tax_rate ?? 0.12))}</span>
                  <br />
                  Total: <span className="font-semibold text-green-600">{config?.currency_symbol}{formatAmount(10 * (1 + (config?.tax_rate ?? 0.12)))}</span>
                </div>
              </div>

              {/* Pago Dividido */}
              <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg border border-gray-200">
                <div>
                  <h4 className="font-medium text-gray-900">Pago Dividido</h4>
                  <p className="text-sm text-gray-500">Permite pagar una venta con múltiples métodos de pago simultáneamente</p>
                </div>
                <button
                  type="button"
                  onClick={() => updateConfig('pago_dividido_habilitado', !config?.pago_dividido_habilitado)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${config?.pago_dividido_habilitado ? 'bg-green-500' : 'bg-gray-300'}`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${config?.pago_dividido_habilitado ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>

              {/* Payment Method Adjustments */}
              <div>
                <h4 className="text-base font-semibold text-gray-900 mb-1">Ajustes por Método de Pago</h4>
                <p className="text-sm text-gray-500 mb-3">
                  Ingresá un porcentaje negativo para descuento (ej: -5) o positivo para recargo (ej: 3). Se aplica sobre el total.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    { key: 'efectivo', label: 'Efectivo' },
                    { key: 'tarjeta', label: 'Tarjeta' },
                    { key: 'transferencia', label: 'Transferencia' },
                  ].map(({ key, label }) => {
                    const adjustments = config?.payment_method_adjustments || {};
                    const val = adjustments[key] ?? 0;
                    return (
                      <div key={key} className="form-group">
                        <label className="form-label">{label}</label>
                        <div className="relative">
                          <input
                            type="number"
                            step="0.01"
                            className="form-input pr-8"
                            value={val}
                            onChange={(e) => {
                              const pct = parseFloat(e.target.value) || 0;
                              updateConfig('payment_method_adjustments', {
                                ...adjustments,
                                [key]: pct,
                              });
                            }}
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500">%</span>
                        </div>
                        <p className="text-xs text-gray-400 mt-1">
                          {val < 0 ? `Descuento de ${Math.abs(val)}%` : val > 0 ? `Recargo de ${val}%` : 'Sin ajuste'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* POS Settings */}
          {activeTab === 'pos' && (
            <div className="space-y-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                Configuración del Punto de Venta
              </h3>

              <div className="space-y-4">
                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <div className="flex items-center">
                    {config?.sounds_enabled ? (
                      <Volume2 className="w-5 h-5 text-green-600 mr-3" />
                    ) : (
                      <VolumeX className="w-5 h-5 text-gray-400 mr-3" />
                    )}
                    <div>
                      <h4 className="font-medium text-gray-900">Sonidos del Sistema</h4>
                      <p className="text-sm text-gray-500">Activar sonidos de confirmación y error</p>
                    </div>
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={config?.sounds_enabled || false}
                      onChange={(e) => updateConfig('sounds_enabled', e.target.checked)}
                    />
                    <span className="slider"></span>
                  </label>
                </div>

                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <div>
                    <h4 className="font-medium text-gray-900">Auto-focus en Código de Barras</h4>
                    <p className="text-sm text-gray-500">Mantener el foco en el campo de código de barras</p>
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={config?.auto_focus_barcode || false}
                      onChange={(e) => updateConfig('auto_focus_barcode', e.target.checked)}
                    />
                    <span className="slider"></span>
                  </label>
                </div>

                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <div>
                    <h4 className="font-medium text-gray-900">Búsqueda y escáner unificados</h4>
                    <p className="text-sm text-gray-500">Un solo campo detecta tanto texto como código de barras automáticamente</p>
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={config?.unified_barcode_search || false}
                      onChange={(e) => updateConfig('unified_barcode_search', e.target.checked)}
                    />
                    <span className="slider"></span>
                  </label>
                </div>

                <div className="form-group">
                  <label className="form-label">Tiempo de espera para escáner automático (ms)</label>
                  <input
                    type="number"
                    min="50"
                    max="1000"
                    step="10"
                    className="form-input"
                    value={config?.barcode_scan_timeout || 100}
                    onChange={(e) => updateConfig('barcode_scan_timeout', parseInt(e.target.value))}
                  />
                  <p className="text-sm text-gray-500 mt-1">
                    Tiempo entre caracteres para detectar escáner automático
                  </p>
                </div>
              </div>

              {/* Product View Mode */}
              <div className="bg-gray-50 rounded-lg p-6">
                <h4 className="font-medium text-gray-900 mb-4">Vista de Productos</h4>
                <p className="text-sm text-gray-500 mb-4">Elige cómo se muestran los productos en el punto de venta</p>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => updateConfig('product_view_mode', 'cards')}
                    className={`flex-1 flex flex-col items-center gap-2 p-4 rounded-lg border-2 transition-all cursor-pointer ${(config?.product_view_mode || 'cards') === 'cards' ? 'border-green-500 bg-green-50' : 'border-gray-200 bg-white hover:border-gray-300'}`}
                  >
                    <Grid3X3 className={`w-6 h-6 ${(config?.product_view_mode || 'cards') === 'cards' ? 'text-green-600' : 'text-gray-400'}`} />
                    <span className={`text-sm font-medium ${(config?.product_view_mode || 'cards') === 'cards' ? 'text-green-700' : 'text-gray-600'}`}>Tarjetas</span>
                    <span className="text-xs text-gray-400 text-center">Cuadrícula con tarjetas grandes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateConfig('product_view_mode', 'rows')}
                    className={`flex-1 flex flex-col items-center gap-2 p-4 rounded-lg border-2 transition-all cursor-pointer ${config?.product_view_mode === 'rows' ? 'border-green-500 bg-green-50' : 'border-gray-200 bg-white hover:border-gray-300'}`}
                  >
                    <List className={`w-6 h-6 ${config?.product_view_mode === 'rows' ? 'text-green-600' : 'text-gray-400'}`} />
                    <span className={`text-sm font-medium ${config?.product_view_mode === 'rows' ? 'text-green-700' : 'text-gray-600'}`}>Filas</span>
                    <span className="text-xs text-gray-400 text-center">Lista compacta en filas</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Inventory Settings */}
          {activeTab === 'inventory' && (
            <div className="space-y-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                Configuración de Inventario
              </h3>

              <div className="space-y-4">
                <div className="form-group">
                  <label className="form-label">Stock Mínimo por Defecto</label>
                  <input
                    type="number"
                    min="1"
                    className="form-input"
                    value={config?.default_minimum_stock || 10}
                    onChange={(e) => updateConfig('default_minimum_stock', parseInt(e.target.value))}
                  />
                  <p className="text-sm text-gray-500 mt-1">
                    Stock mínimo asignado automáticamente a nuevos productos
                  </p>
                </div>

                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <div>
                    <h4 className="font-medium text-gray-900">Utilizar SKU</h4>
                    <p className="text-sm text-gray-500">Asigna un código interno correlativo a cada producto, además del código de barras</p>
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={config?.sku_enabled ?? true}
                      onChange={(e) => onToggleSkuEnabled(e.target.checked)}
                    />
                    <span className="slider"></span>
                  </label>
                </div>

                {(config?.sku_enabled ?? true) && (
                  <div className="form-group">
                    <label className="form-label">Prefijo de SKU</label>
                    <input
                      type="text"
                      maxLength={10}
                      className="form-input"
                      style={{ maxWidth: '200px' }}
                      value={config?.sku_prefix ?? 'PLS'}
                      onChange={(e) => updateConfig('sku_prefix', e.target.value.toUpperCase())}
                    />
                    <p className="text-sm text-gray-500 mt-1">
                      Se antepone al número correlativo de cada producto nuevo (ej: {(config?.sku_prefix || 'PLS')}000001). Cambiarlo solo afecta a los productos que se creen de ahora en más.
                    </p>
                  </div>
                )}

                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <div>
                    <h4 className="font-medium text-gray-900">Alertas de Stock Bajo</h4>
                    <p className="text-sm text-gray-500">Mostrar notificaciones cuando el stock esté bajo</p>
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={config?.low_stock_alert_enabled || false}
                      onChange={(e) => updateConfig('low_stock_alert_enabled', e.target.checked)}
                    />
                    <span className="slider"></span>
                  </label>
                </div>

                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <div>
                    <h4 className="font-medium text-gray-900">Actualización Automática de Inventario</h4>
                    <p className="text-sm text-gray-500">Descontar automáticamente del stock al realizar ventas</p>
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={config?.auto_update_inventory || false}
                      onChange={(e) => updateConfig('auto_update_inventory', e.target.checked)}
                    />
                    <span className="slider"></span>
                  </label>
                </div>

                {config?.auto_update_inventory && (
                  <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg ml-6 border-l-4 border-gray-200">
                    <div>
                      <h4 className="font-medium text-gray-900">Permitir Venta sin Stock</h4>
                      <p className="text-sm text-gray-500">
                        Si no hay stock suficiente, el producto se puede vender igual pero no se descuenta del inventario
                      </p>
                    </div>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={config?.allow_negative_stock || false}
                        onChange={(e) => updateConfig('allow_negative_stock', e.target.checked)}
                      />
                      <span className="slider"></span>
                    </label>
                  </div>
                )}

                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <div>
                    <h4 className="font-medium text-gray-900">Actualizar precios al registrar compras</h4>
                    <p className="text-sm text-gray-500">Pre-seleccionar la actualización de precio de venta en todas las líneas de una nueva compra</p>
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={config?.auto_update_prices ?? true}
                      onChange={(e) => updateConfig('auto_update_prices', e.target.checked)}
                    />
                    <span className="slider"></span>
                  </label>
                </div>

                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <div>
                    <h4 className="font-medium text-gray-900">Utilizar Ubicación</h4>
                    <p className="text-sm text-gray-500">
                      Permite asignar a cada producto una ubicación física (armario, estante o casillero) por sucursal, ej: DES00123
                    </p>
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={config?.ubicacion_enabled ?? false}
                      onChange={(e) => updateConfig('ubicacion_enabled', e.target.checked)}
                    />
                    <span className="slider"></span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Interface Settings */}
          {activeTab === 'interface' && (
            <div className="space-y-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                Configuración de Interfaz
              </h3>

              <div className="space-y-6">

                {/* Logo Upload */}
                <div className="bg-gray-50 rounded-lg p-6">
                  <LogoUploader
                    currentLogo={config?.company_logo}
                    onLogoUpdate={handleLogoUpdate}
                  />
                </div>

                {/* ── Color Theme ── */}
                <div className="bg-gray-50 rounded-lg p-6">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <Palette className="w-5 h-5 text-gray-600" />
                      <h4 className="font-medium text-gray-900">Esquema de Colores</h4>
                    </div>
                    <button
                      onClick={handleRestoreDefaults}
                      className="text-xs text-gray-500 hover:text-gray-700 underline"
                    >
                      Restaurar predeterminados
                    </button>
                  </div>
                  <p className="text-sm text-gray-500 mb-6">
                    Personaliza los tres colores del sistema. Los cambios se aplican de forma inmediata.
                  </p>

                  {/* ── Primary ── */}
                  <div className="mb-6 pb-6 border-b border-gray-200">
                    <h5 className="text-sm font-semibold text-gray-700 mb-1">Color Primario</h5>
                    <p className="text-xs text-gray-500 mb-4">Botón principal, navegación activa, elementos destacados.</p>

                    {/* Preset swatches */}
                    <div className="flex flex-wrap gap-3 mb-4">
                      {COLOR_THEMES.map(theme => {
                        const isActive = config?.primary_color === theme.primary;
                        return (
                          <button
                            key={theme.id}
                            onClick={() => handleThemeSelect(theme)}
                            title={theme.name}
                            className={`relative flex flex-col items-center gap-2 p-3 rounded-xl border-2 transition-all w-20 ${
                              isActive
                                ? 'border-gray-700 shadow-md bg-white'
                                : 'border-gray-200 hover:border-gray-400 bg-white'
                            }`}
                          >
                            <div
                              className="w-9 h-9 rounded-full shadow-sm flex items-center justify-center"
                              style={{ background: `linear-gradient(135deg, ${theme.primary}, ${theme.dark})` }}
                            >
                              {isActive && <Check className="w-4 h-4 text-white" strokeWidth={3} />}
                            </div>
                            <span className="text-xs text-gray-600 text-center leading-tight">
                              {theme.name}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-3">
                      <label className="text-sm font-medium text-gray-700 whitespace-nowrap">
                        Personalizado:
                      </label>
                      <input
                        type="color"
                        value={config?.primary_color || '#10b981'}
                        onChange={(e) => handleCustomColor(e.target.value)}
                        className="w-10 h-10 rounded-lg cursor-pointer border border-gray-300 p-0.5"
                      />
                      <span className="text-sm text-gray-500 font-mono">
                        {config?.primary_color || '#10b981'}
                      </span>
                    </div>
                  </div>

                  {/* ── Secondary ── */}
                  <div className="mb-6 pb-6 border-b border-gray-200">
                    <h5 className="text-sm font-semibold text-gray-700 mb-1">Color Secundario</h5>
                    <p className="text-xs text-gray-500 mb-4">Botones de importar, etiquetas de categoría, tags informativos.</p>
                    <div className="flex items-center gap-3">
                      <input
                        type="color"
                        value={config?.secondary_color || '#60a5fa'}
                        onChange={(e) => handleCustomSecondary(e.target.value)}
                        className="w-10 h-10 rounded-lg cursor-pointer border border-gray-300 p-0.5"
                      />
                      <span className="text-sm text-gray-500 font-mono">
                        {config?.secondary_color || '#60a5fa'}
                      </span>
                      <span
                        className="px-3 py-1.5 text-sm font-medium rounded-lg"
                        style={{ background: config?.secondary_color || '#60a5fa', color: getContrastColor(config?.secondary_color || '#60a5fa') }}
                      >
                        Vista previa
                      </span>
                    </div>
                  </div>

                  {/* ── Tertiary ── */}
                  <div className="mb-6">
                    <h5 className="text-sm font-semibold text-gray-700 mb-1">Color Terciario</h5>
                    <p className="text-xs text-gray-500 mb-4">Botones de nueva categoría, etiquetas especiales, acciones complementarias.</p>
                    <div className="flex items-center gap-3">
                      <input
                        type="color"
                        value={config?.tertiary_color || '#c084fc'}
                        onChange={(e) => handleCustomTertiary(e.target.value)}
                        className="w-10 h-10 rounded-lg cursor-pointer border border-gray-300 p-0.5"
                      />
                      <span className="text-sm text-gray-500 font-mono">
                        {config?.tertiary_color || '#c084fc'}
                      </span>
                      <span
                        className="px-3 py-1.5 text-sm font-medium rounded-lg"
                        style={{ background: config?.tertiary_color || '#c084fc', color: getContrastColor(config?.tertiary_color || '#c084fc') }}
                      >
                        Vista previa
                      </span>
                    </div>
                  </div>

                  {/* Live preview */}
                  <div className="bg-white rounded-lg border border-gray-200 p-4">
                    <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-3">
                      Vista previa del esquema completo
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        className="px-4 py-2 text-sm font-medium rounded-lg shadow-sm"
                        style={{ background: `linear-gradient(135deg, ${activeTheme.primary}, ${activeTheme.dark})`, color: getContrastColor(activeTheme.primary) }}
                      >
                        Primario
                      </button>
                      <button
                        className="px-4 py-2 text-sm font-medium rounded-lg shadow-sm"
                        style={{ background: config?.secondary_color || '#60a5fa', color: getContrastColor(config?.secondary_color || '#60a5fa') }}
                      >
                        Secundario
                      </button>
                      <button
                        className="px-4 py-2 text-sm font-medium rounded-lg shadow-sm"
                        style={{ background: config?.tertiary_color || '#c084fc', color: getContrastColor(config?.tertiary_color || '#c084fc') }}
                      >
                        Terciario
                      </button>
                      <span
                        className="px-3 py-1.5 text-sm font-medium rounded-lg border badge-preview"
                        style={{ background: activeTheme.bg, color: activeTheme.primary, borderColor: activeTheme.primary }}
                      >
                        Badge activo
                      </span>
                      <div
                        className="w-3 h-8 rounded-sm"
                        style={{ background: activeTheme.primary }}
                        title="Borde activo del menú"
                      />
                    </div>
                  </div>
                </div>

                {/* Appearance & Animation Settings */}
                <div className="bg-gray-50 rounded-lg p-6">
                  <h4 className="font-medium text-gray-900 mb-4">Apariencia</h4>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between p-4 bg-white rounded-lg border border-gray-200">
                      <div className="flex items-center">
                        {darkMode ? (
                          <Moon className="w-5 h-5 text-indigo-500 mr-3" />
                        ) : (
                          <Sun className="w-5 h-5 text-yellow-500 mr-3" />
                        )}
                        <div>
                          <h4 className="font-medium text-gray-900">Modo oscuro</h4>
                          <p className="text-sm text-gray-500">Cambia la interfaz a un tema de colores oscuros</p>
                        </div>
                      </div>
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={darkMode}
                          onChange={(e) => onDarkModeToggle(e.target.checked)}
                        />
                        <span className="slider"></span>
                      </label>
                    </div>

                    <div className="flex items-center justify-between p-4 bg-white rounded-lg border border-gray-200">
                      <div className="flex items-center">
                        {config?.modal_animations !== false ? (
                          <Zap className="w-5 h-5 text-yellow-500 mr-3" />
                        ) : (
                          <ZapOff className="w-5 h-5 text-gray-400 mr-3" />
                        )}
                        <div>
                          <h4 className="font-medium text-gray-900">Animaciones</h4>
                          <p className="text-sm text-gray-500">Efectos de entrada/salida en modales y animaciones de interfaz</p>
                        </div>
                      </div>
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={config?.modal_animations !== false}
                          onChange={(e) => updateConfig('modal_animations', e.target.checked)}
                        />
                        <span className="slider"></span>
                      </label>
                    </div>

                    <div className="flex items-center justify-between p-4 bg-white rounded-lg border border-gray-200">
                      <div className="flex items-center">
                        <Search className="w-5 h-5 text-gray-400 mr-3" />
                        <div>
                          <h4 className="font-medium text-gray-900">Historial de búsquedas</h4>
                          <p className="text-sm text-gray-500">Búsquedas recientes accesibles en todos los campos de búsqueda</p>
                        </div>
                      </div>
                      <select
                        className="form-select w-32 text-sm"
                        value={config?.search_history_count ?? 3}
                        onChange={(e) => updateConfig('search_history_count', parseInt(e.target.value))}
                      >
                        <option value="0">Apagado</option>
                        <option value="1">1 búsqueda</option>
                        <option value="2">2 búsquedas</option>
                        <option value="3">3 búsquedas</option>
                        <option value="5">5 búsquedas</option>
                        <option value="8">8 búsquedas</option>
                        <option value="10">10 búsquedas</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Pagination Settings */}
                <div className="bg-gray-50 rounded-lg p-6">
                  <h4 className="font-medium text-gray-900 mb-4">Configuración de Paginación</h4>

                  <div className="form-group">
                    <label className="form-label">Elementos por página</label>
                    <select
                      className="form-select"
                      value={config?.items_per_page || 10}
                      onChange={(e) => updateConfig('items_per_page', parseInt(e.target.value))}
                    >
                      <option value="5">5 elementos</option>
                      <option value="10">10 elementos</option>
                      <option value="15">15 elementos</option>
                      <option value="20">20 elementos</option>
                      <option value="25">25 elementos</option>
                      <option value="50">50 elementos</option>
                    </select>
                    <p className="text-sm text-gray-500 mt-1">
                      Número máximo de elementos mostrados en las tablas
                    </p>
                  </div>

                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mt-4">
                    <h5 className="font-medium text-blue-900 text-sm mb-2">Afecta a:</h5>
                    <ul className="text-sm text-blue-800 space-y-1">
                      <li>• Lista de productos en gestión de inventario</li>
                      <li>• Histórico de ventas en reportes</li>
                      <li>• Lista de usuarios</li>
                      <li>• Productos en el punto de venta</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* System Settings */}
          {activeTab === 'system' && (
            <div className="space-y-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                Configuración del Sistema
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="form-group">
                  <label className="form-label">Formato de Fecha</label>
                  <select
                    className="form-select"
                    value={config?.date_format || ''}
                    onChange={(e) => updateConfig('date_format', e.target.value)}
                  >
                    <option value="DD/MM/YYYY">DD/MM/YYYY (25/12/2024)</option>
                    <option value="MM/DD/YYYY">MM/DD/YYYY (12/25/2024)</option>
                    <option value="YYYY-MM-DD">YYYY-MM-DD (2024-12-25)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Formato de Hora</label>
                  <select
                    className="form-select"
                    value={config?.time_format || ''}
                    onChange={(e) => updateConfig('time_format', e.target.value)}
                  >
                    <option value="24h">24 Horas (14:30)</option>
                    <option value="12h">12 Horas (2:30 PM)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Idioma</label>
                  <select
                    className="form-select"
                    value="es"
                    disabled
                  >
                    <option value="es">Español</option>
                  </select>
                  <p className="text-sm text-gray-400 mt-1">
                    Actualmente solo está disponible el español. Soporte multiidioma próximamente.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Receipt Settings */}
          {activeTab === 'receipt' && (
            <div className="space-y-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                Configuración de Recibos
              </h3>

              <div className="space-y-4">
                <div className="form-group">
                  <label className="form-label">Formato de impresión de documentos</label>
                  <p className="text-sm text-gray-500 mb-3">
                    Aplica a comprobantes, recibos, facturas, presupuestos y remitos
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => updateConfig('receipt_format', 'ticket')}
                      className={`flex flex-col items-center gap-2 p-4 rounded-lg border-2 transition-all ${
                        (config?.receipt_format || 'ticket') === 'ticket'
                          ? 'border-green-500 bg-green-50 text-green-700'
                          : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                      }`}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 2h12a1 1 0 011 1v1H5V3a1 1 0 011-1zM5 4h14v15l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5V4z"/>
                        <line x1="8" y1="8" x2="16" y2="8" strokeLinecap="round"/>
                        <line x1="8" y1="11" x2="16" y2="11" strokeLinecap="round"/>
                        <line x1="8" y1="14" x2="13" y2="14" strokeLinecap="round"/>
                      </svg>
                      <div className="text-center">
                        <div className="font-semibold text-sm">Ticket</div>
                        <div className="text-xs opacity-75">Impresora térmica</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => updateConfig('receipt_format', 'a4')}
                      className={`flex flex-col items-center gap-2 p-4 rounded-lg border-2 transition-all ${
                        config?.receipt_format === 'a4'
                          ? 'border-green-500 bg-green-50 text-green-700'
                          : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                      }`}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <rect x="4" y="2" width="16" height="20" rx="1" ry="1"/>
                        <line x1="7" y1="7" x2="17" y2="7" strokeLinecap="round"/>
                        <line x1="7" y1="10" x2="17" y2="10" strokeLinecap="round"/>
                        <line x1="7" y1="13" x2="17" y2="13" strokeLinecap="round"/>
                        <line x1="7" y1="16" x2="13" y2="16" strokeLinecap="round"/>
                      </svg>
                      <div className="text-center">
                        <div className="font-semibold text-sm">A4</div>
                        <div className="text-xs opacity-75">Hoja tamaño carta</div>
                      </div>
                    </button>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Texto del pie de recibo</label>
                  <textarea
                    className="form-input"
                    rows="3"
                    value={config?.receipt_footer_text || ''}
                    onChange={(e) => updateConfig('receipt_footer_text', e.target.value)}
                    placeholder="¡Gracias por su compra! Vuelva pronto."
                  />
                </div>

                {(config?.receipt_format || 'ticket') === 'ticket' && (
                <div className="form-group">
                  <label className="form-label">Ancho del recibo (caracteres)</label>
                  <input
                    type="number"
                    min="40"
                    max="120"
                    className="form-input"
                    value={config?.receipt_width || 80}
                    onChange={(e) => updateConfig('receipt_width', parseInt(e.target.value))}
                  />
                  <p className="text-sm text-gray-500 mt-1">
                    Ancho en caracteres para impresoras térmicas
                  </p>
                </div>
                )}

                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <div>
                    <h4 className="font-medium text-gray-900">Imprimir Recibo Automáticamente</h4>
                    <p className="text-sm text-gray-500">Enviar automáticamente a impresión después de cada venta</p>
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={config?.print_receipt_auto || false}
                      onChange={(e) => updateConfig('print_receipt_auto', e.target.checked)}
                    />
                    <span className="slider"></span>
                  </label>
                </div>

                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <div>
                    <h4 className="font-medium text-gray-900">Mostrar Recibo al Finalizar Venta</h4>
                    <p className="text-sm text-gray-500">Mostrar el recibo en pantalla después de cada venta</p>
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={config?.show_receipt_after_sale ?? true}
                      onChange={(e) => updateConfig('show_receipt_after_sale', e.target.checked)}
                    />
                    <span className="slider"></span>
                  </label>
                </div>
              </div>

              {/* Receipt Preview */}
              <div className="bg-gray-50 border rounded-lg p-4">
                <h4 className="font-medium text-gray-900 mb-3">Vista previa del recibo</h4>
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <div id="ticket-print-area" style={{ width: '100%', maxWidth: '320px', background: 'white', padding: '16px', border: '1px solid #e5e7eb', borderRadius: '4px' }}>
                    {config?.company_logo && (
                      <img src={config.company_logo} alt="logo" className="ticket-logo" />
                    )}
                    <div className="ticket-company-name">{config?.company_name || 'Mi Empresa'}</div>
                    {config?.company_address && <div className="ticket-line">{config.company_address}</div>}
                    {config?.company_phone && <div className="ticket-line">Tel: {config.company_phone}</div>}
                    {config?.company_tax_id && <div className="ticket-line">CUIT: {config.company_tax_id}</div>}

                    <div className="ticket-separator">{'- '.repeat(16)}</div>

                    <div className="ticket-info-row">
                      <span>Comprobante:</span>
                      <span>FAC-000123</span>
                    </div>
                    <div className="ticket-info-row">
                      <span>Cliente:</span>
                      <span>Juan García</span>
                    </div>
                    <div className="ticket-info-row">
                      <span>DNI:</span>
                      <span>28.456.789</span>
                    </div>
                    <div className="ticket-info-row">
                      <span>Fecha:</span>
                      <span>{new Date().toLocaleString('es-AR')}</span>
                    </div>
                    <div className="ticket-info-row">
                      <span>Cajero:</span>
                      <span>Admin</span>
                    </div>
                    <div className="ticket-info-row">
                      <span>Pago:</span>
                      <span>Efectivo</span>
                    </div>

                    <div className="ticket-separator">{'- '.repeat(16)}</div>

                    <div className="ticket-items-header">
                      <span>PRODUCTO</span>
                      <span>TOTAL</span>
                    </div>

                    <div className="ticket-item">
                      <div className="ticket-item-name">Leche Entera 1L</div>
                      <div className="ticket-item-detail">
                        <span>1 x {config?.currency_symbol || '$'}1.25</span>
                        <span>{config?.currency_symbol || '$'}1.25</span>
                      </div>
                    </div>
                    <div className="ticket-item">
                      <div className="ticket-item-name">Pan Integral</div>
                      <div className="ticket-item-detail">
                        <span>2 x {config?.currency_symbol || '$'}0.75</span>
                        <span>{config?.currency_symbol || '$'}1.50</span>
                      </div>
                    </div>

                    <div className="ticket-separator">{'- '.repeat(16)}</div>

                    <div className="ticket-total-row">
                      <span>Subtotal:</span>
                      <span>{config?.currency_symbol || '$'}2.75</span>
                    </div>
                    {(config?.tax_rate ?? 0.12) > 0 && (
                      <div className="ticket-total-row">
                        <span>Impuestos ({((config?.tax_rate ?? 0.12) * 100).toFixed(0)}%):</span>
                        <span>{config?.currency_symbol || '$'}{formatAmount(2.75 * (config?.tax_rate ?? 0.12))}</span>
                      </div>
                    )}
                    <div className="ticket-total-row ticket-total-final">
                      <span>TOTAL:</span>
                      <span>{config?.currency_symbol || '$'}{formatAmount(2.75 * (1 + (config?.tax_rate ?? 0.12)))}</span>
                    </div>

                    <div className="ticket-separator">{'- '.repeat(16)}</div>
                    <div className="ticket-footer">
                      {config?.receipt_footer_text || '¡Gracias por su compra!'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ARCA / AFIP */}
          {activeTab === 'afip' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-lg font-semibold text-gray-900">Factura Electrónica — ARCA / AFIP</h3>
                {afipStatus?.configurado && (
                  <span className={`px-3 py-1 text-xs font-medium rounded-full ${afipStatus.ambiente === 'produccion' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}`}>
                    {afipStatus.ambiente === 'produccion' ? 'Producción' : 'Homologación'}
                  </span>
                )}
              </div>

              {/* Estado actual */}
              {afipStatus?.configurado && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-800 space-y-1">
                  <div className="font-medium mb-1">Estado actual</div>
                  <div>CUIT: <strong>{afipStatus.cuit}</strong> — Punto de Venta: <strong>{afipStatus.punto_venta}</strong></div>
                  <div>Certificado: {afipStatus.tiene_certificado ? '✅ Cargado' : '⚠️ No cargado'} — Clave privada: {afipStatus.tiene_clave ? '✅ Cargada' : '⚠️ No cargada'}</div>
                </div>
              )}

              {/* Datos básicos */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="form-group">
                  <label className="form-label">CUIT del comercio (sin guiones)</label>
                  <input type="text" className="form-input" placeholder="20123456789" maxLength={11}
                    value={afipConfig.cuit} onChange={e => setAfipConfig(p => ({ ...p, cuit: e.target.value.replace(/\D/g, '') }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Número de Punto de Venta</label>
                  <input type="number" min={1} className="form-input"
                    value={afipConfig.punto_venta} onChange={e => setAfipConfig(p => ({ ...p, punto_venta: parseInt(e.target.value) || 1 }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Razón Social</label>
                  <input type="text" className="form-input" placeholder="Mi Empresa S.A."
                    value={afipConfig.razon_social} onChange={e => setAfipConfig(p => ({ ...p, razon_social: e.target.value }))} />
                </div>
                <div className="form-group md:col-span-2">
                  <label className="form-label">Domicilio Fiscal</label>
                  <input type="text" className="form-input" placeholder="Av. Corrientes 1234, CABA"
                    value={afipConfig.domicilio_fiscal} onChange={e => setAfipConfig(p => ({ ...p, domicilio_fiscal: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Condición frente al IVA</label>
                  <select className="form-select" value={afipConfig.condicion_iva_emisor}
                    onChange={e => setAfipConfig(p => ({ ...p, condicion_iva_emisor: e.target.value }))}>
                    <option value="RI">Responsable Inscripto</option>
                    <option value="MO">Monotributista</option>
                    <option value="EX">Exento</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Inicio de Actividades</label>
                  <input type="text" className="form-input" placeholder="01/01/2020"
                    value={afipConfig.inicio_actividades} onChange={e => setAfipConfig(p => ({ ...p, inicio_actividades: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Ingresos Brutos</label>
                  <input type="text" className="form-input" placeholder="Nro. o CM (Conv. Multilateral)"
                    value={afipConfig.iibb} onChange={e => setAfipConfig(p => ({ ...p, iibb: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Concepto por defecto</label>
                  <select className="form-select" value={afipConfig.concepto_default}
                    onChange={e => setAfipConfig(p => ({ ...p, concepto_default: parseInt(e.target.value) }))}>
                    <option value={1}>Productos</option>
                    <option value={2}>Servicios</option>
                    <option value={3}>Productos y Servicios</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Ambiente</label>
                  <select className="form-select" value={afipConfig.ambiente}
                    onChange={e => setAfipConfig(p => ({ ...p, ambiente: e.target.value }))}>
                    <option value="homologacion">Homologación (pruebas)</option>
                    <option value="produccion">Producción</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Tipo de comprobante por defecto</label>
                  <select className="form-select" value={afipConfig.tipo_comprobante_default}
                    onChange={e => setAfipConfig(p => ({ ...p, tipo_comprobante_default: parseInt(e.target.value) }))}>
                    <option value={6}>Factura B — Resp. Inscripto a Consumidor Final</option>
                    <option value={11}>Factura C — Monotributista</option>
                    <option value={1}>Factura A — Entre Responsables Inscriptos</option>
                  </select>
                </div>
              </div>

              {/* Certificados */}
              <div className="border-t pt-4">
                <h4 className="font-medium text-gray-900 mb-3">Certificado Digital</h4>
                <p className="text-sm text-gray-500 mb-4">
                  Subí el archivo <strong>.p12</strong> (recomendado) o bien el certificado <strong>.pem</strong> y la clave privada <strong>.pem</strong> por separado.
                </p>

                <div className="space-y-3">
                  <div className="form-group">
                    <label className="form-label">Archivo .p12 (certificado + clave)</label>
                    <input type="file" accept=".p12,.pfx" className="form-input"
                      onChange={e => { setP12File(e.target.files[0]); setCertFile(null); setKeyFile(null); }} />
                    {!p12File && afipStatus?.tiene_certificado && afipStatus?.tiene_clave && (
                      <p className="text-xs text-green-700 mt-1">✅ Certificado y clave ya cargados — subir nuevo archivo para reemplazar</p>
                    )}
                    {p12File && (
                      <p className="text-xs text-blue-700 mt-1">📄 {p12File.name} — listo para guardar</p>
                    )}
                  </div>
                  {p12File && (
                    <div className="form-group">
                      <label className="form-label">Contraseña del .p12 (si tiene)</label>
                      <input type="password" className="form-input" placeholder="Dejar vacío si no tiene contraseña"
                        value={p12Password} onChange={e => setP12Password(e.target.value)} />
                    </div>
                  )}
                  {!p12File && (
                    <>
                      <div className="form-group">
                        <label className="form-label">Certificado .pem (alternativa)</label>
                        <input type="file" accept=".pem,.crt,.cer" className="form-input"
                          onChange={e => setCertFile(e.target.files[0])} />
                        {!certFile && afipStatus?.tiene_certificado && (
                          <p className="text-xs text-green-700 mt-1">✅ Certificado .pem ya cargado — subir nuevo para reemplazar</p>
                        )}
                        {certFile && <p className="text-xs text-blue-700 mt-1">📄 {certFile.name}</p>}
                      </div>
                      <div className="form-group">
                        <label className="form-label">Clave privada .pem (alternativa)</label>
                        <input type="file" accept=".pem,.key" className="form-input"
                          onChange={e => setKeyFile(e.target.files[0])} />
                        {!keyFile && afipStatus?.tiene_clave && (
                          <p className="text-xs text-green-700 mt-1">✅ Clave privada ya cargada — subir nuevo para reemplazar</p>
                        )}
                        {keyFile && <p className="text-xs text-blue-700 mt-1">📄 {keyFile.name}</p>}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Botones */}
              <div className="flex flex-wrap gap-3 pt-2">
                <button onClick={handleSaveAfip} disabled={afipSaving} className="btn btn-primary">
                  {afipSaving ? <><div className="spinner w-4 h-4" /> Guardando...</> : <><Save className="w-4 h-4" /> Guardar config AFIP</>}
                </button>
                {afipStatus?.configurado && afipStatus?.tiene_certificado && afipStatus?.tiene_clave && (
                  <button onClick={handleTestAfip} disabled={afipTesting} className="btn btn-secondary">
                    {afipTesting ? <><div className="spinner w-4 h-4" /> Probando...</> : <><Wifi className="w-4 h-4" /> Probar conexión con ARCA</>}
                  </button>
                )}
              </div>

              {/* Resultado del test */}
              {afipTestResult && (
                <div className={`rounded-lg p-4 text-sm ${afipTestResult.ok ? 'bg-green-50 border border-green-200 text-green-800' : 'bg-red-50 border border-red-200 text-red-800'}`}>
                  {afipTestResult.ok ? (
                    <>
                      <div className="font-medium mb-1">✅ Conexión exitosa con ARCA</div>
                      <div>AppServer: {afipTestResult.data?.AppServer} | DbServer: {afipTestResult.data?.DbServer}</div>
                    </>
                  ) : (
                    <>
                      <div className="font-medium mb-1">❌ Error de conexión</div>
                      <div>{afipTestResult.error}</div>
                    </>
                  )}
                </div>
              )}

              {/* Ayuda */}
              <div className="bg-gray-50 rounded-lg p-4 text-sm text-gray-600 space-y-1">
                <div className="font-medium text-gray-700 mb-2">Para obtener tu certificado de homologación:</div>
                <div>1. Ingresar a ARCA con CUIT y clave fiscal</div>
                <div>2. Administrador de Relaciones → Gestión de Claves → Nuevo Certificado</div>
                <div>3. Seleccionar "wsfe" como servicio</div>
                <div>4. Descargar el .p12 generado y subirlo aquí</div>
              </div>
            </div>
          )}

          {/* PedidosYa */}
          {activeTab === 'pedidosya' && (
            loadingPyConfig ? (
              <div className="flex items-center justify-center h-40">
                <div className="spinner w-8 h-8" />
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                    Catálogo <span className="pedidosya-brand">PedidosYa</span>
                    <img src="/pedidosya-icon.png" alt="PedidosYa" className="pedidosya-icon-inline" />
                  </h3>
                  <span className={`px-3 py-1 text-xs font-medium rounded-full ${pyConfigInfo?.configurado ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}`}>
                    {pyConfigInfo?.configurado ? 'Configurado' : 'Falta completar'}
                  </span>
                </div>

                <p className="text-sm text-gray-500">
                  Estos datos se obtienen en el Partner Portal de PedidosYa: pestaña "API" (Gestión de Secretos) y pestaña "Identificador de la tienda", dentro de Shops Integrations.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="form-group">
                    <label className="form-label">Chain ID</label>
                    <input type="text" className="form-input" placeholder="UUID de la cadena"
                      value={pyForm.chain_id} onChange={e => updatePyForm('chain_id', e.target.value)} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Ambiente</label>
                    <select className="form-select" value={pyForm.environment}
                      onChange={e => updatePyForm('environment', e.target.value)}>
                      <option value="production">Producción</option>
                      <option value="sandbox">Sandbox (pruebas)</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Client ID</label>
                    <input type="text" className="form-input" placeholder="Nombre del cliente / client_id"
                      value={pyForm.client_id} onChange={e => updatePyForm('client_id', e.target.value)} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Client Secret</label>
                    <input type="password" className="form-input"
                      placeholder={pyConfigInfo?.tiene_client_secret ? 'Ya configurado — dejar vacío para no cambiarlo' : 'Secreto del cliente'}
                      value={pyForm.client_secret} onChange={e => updatePyForm('client_secret', e.target.value)} />
                  </div>
                  <div className="form-group md:col-span-2">
                    <label className="form-label">Webhook Secret</label>
                    <input type="password" className="form-input"
                      placeholder={pyConfigInfo?.tiene_webhook_secret ? 'Ya configurado — dejar vacío para no cambiarlo' : 'Secreto configurado en "Webhook de catálogo" del portal'}
                      value={pyForm.webhook_secret} onChange={e => updatePyForm('webhook_secret', e.target.value)} />
                    <p className="text-xs text-gray-400 mt-1">Debe coincidir exactamente con el que cargues en el portal de PedidosYa, en Configuración del webhook de catálogo.</p>
                  </div>
                </div>

                <div className="border-t pt-4">
                  <label className="flex items-start gap-3 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      className="w-4 h-4 mt-0.5 accent-green-600"
                      checked={config?.pedidosya_mostrar_fotos_pos ?? true}
                      onChange={e => updateConfig('pedidosya_mostrar_fotos_pos', e.target.checked)}
                    />
                    <span>
                      <span className="font-medium text-gray-900 block">Mostrar fotos de PedidosYa en el Punto de Venta</span>
                      <span className="text-sm text-gray-500">Si está activo, las cards de producto del POS muestran de fondo la foto traída del catálogo de PedidosYa (cuando el producto tiene una). Desactivalo si preferís que el POS se vea solo con los íconos de categoría. Se guarda solo, como el resto de la configuración.</span>
                    </span>
                  </label>
                </div>

                {pyConfigInfo?.empresa_id && (
                  <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 text-sm">
                    <p className="font-medium text-gray-700 mb-1">URL del webhook para cargar en el portal de PedidosYa</p>
                    <code className="block bg-white border border-gray-200 rounded px-3 py-2 text-xs text-gray-600 break-all select-all">
                      {`${API}/pedidosya/webhook/${pyConfigInfo.empresa_id}`}
                    </code>
                  </div>
                )}

                <div className="border-t pt-4">
                  <h4 className="font-medium text-gray-900 mb-1">Vendor ID por sucursal</h4>
                  <p className="text-sm text-gray-500 mb-4">
                    Cada sucursal que vendas por PedidosYa necesita su Vendor ID (lo ves en el portal, en "Identificador de la tienda").
                  </p>
                  {(pyConfigInfo?.sucursales || []).length === 0 ? (
                    <p className="text-sm text-gray-500">No hay sucursales activas todavía.</p>
                  ) : (
                    <div className="space-y-3">
                      {pyConfigInfo.sucursales.map(s => (
                        <div key={s.id} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                          <div className="sm:w-56 text-sm font-medium text-gray-700">{s.nombre}</div>
                          <input
                            type="text"
                            className="form-input flex-1"
                            placeholder="Vendor ID de PedidosYa para esta sucursal"
                            value={(pyForm.vendors || []).find(v => v.branch_id === s.id)?.vendor_id || ''}
                            onChange={e => updatePyVendorRow(s.id, e.target.value)}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-3 pt-2">
                  <button onClick={onSavePyConfig} disabled={pySaving} className="btn btn-primary">
                    {pySaving ? <><div className="spinner w-4 h-4" /> Guardando...</> : <><Save className="w-4 h-4" /> Guardar configuración</>}
                  </button>
                  {pyConfigInfo?.configurado && (
                    <button onClick={onTestPyConnection} disabled={pyTesting} className="btn btn-secondary">
                      {pyTesting ? <><div className="spinner w-4 h-4" /> Probando...</> : <><Wifi className="w-4 h-4" /> Probar conexión</>}
                    </button>
                  )}
                </div>

                {pyTestResult && (
                  <div className={`rounded-lg p-4 text-sm flex items-start gap-2 ${pyTestResult.ok ? 'bg-green-50 border border-green-200 text-green-800' : 'bg-red-50 border border-red-200 text-red-800'}`}>
                    {pyTestResult.ok ? <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
                    <span>{pyTestResult.mensaje}</span>
                  </div>
                )}
              </div>
            )
          )}

        </div>
      </div>

      {showSkuEnableModal && (
        <div className={`modal-overlay${skuEnableModalClosing ? ' closing' : ''}`}>
          <div className={`modal-content modal-content-bounce max-w-md${skuEnableModalClosing ? ' closing' : ''}`}>
            <div className="modal-header">
              <h3 className="modal-title">Activar SKU</h3>
              <button onClick={onCancelSkuEnable} className="modal-close">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="form-group">
              <label className="form-label">Prefijo de SKU</label>
              <input
                type="text"
                maxLength={10}
                className="form-input"
                style={{ maxWidth: '200px' }}
                value={skuEnableModalPrefix}
                onChange={(e) => setSkuEnableModalPrefix(e.target.value.toUpperCase())}
                autoFocus
              />
            </div>

            {pendingSkuCount > 0 ? (
              <div className="mb-4 bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-800">
                Hay <strong>{pendingSkuCount}</strong> producto{pendingSkuCount !== 1 ? 's' : ''} sin SKU asignado.
                ¿Querés generarles un SKU correlativo ahora (con el prefijo <strong>{(skuEnableModalPrefix || 'PLS')}</strong>), o solo activar la función para los productos nuevos?
              </div>
            ) : (
              <p className="text-sm text-gray-500 mb-4">
                A partir de ahora, cada producto nuevo se creará con un SKU correlativo con este prefijo.
              </p>
            )}

            <div className="flex flex-col gap-2 mt-6">
              {pendingSkuCount > 0 && (
                <button
                  type="button"
                  onClick={onConfirmSkuEnableAndGenerate}
                  disabled={skuEnableBusy}
                  className="btn btn-primary w-full"
                >
                  {skuEnableBusy ? <div className="spinner w-4 h-4" /> : null}
                  Activar y generar SKUs
                </button>
              )}
              <button
                type="button"
                onClick={onConfirmSkuEnableOnly}
                disabled={skuEnableBusy}
                className={pendingSkuCount > 0 ? 'btn btn-secondary w-full' : 'btn btn-primary w-full'}
              >
                {pendingSkuCount > 0 ? 'Solo activar' : 'Activar'}
              </button>
              <button
                type="button"
                onClick={onCancelSkuEnable}
                disabled={skuEnableBusy}
                className="btn w-full text-gray-500 hover:bg-gray-100"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {showPySaveModal && (
        <div className={`modal-overlay${pySaveModalClosing ? ' closing' : ''}`}>
          <div className={`modal-content modal-content-bounce max-w-md${pySaveModalClosing ? ' closing' : ''}`}>
            <div className="modal-header">
              <h3 className="modal-title">Guardar configuración de PedidosYa</h3>
              <button onClick={onCancelPySave} className="modal-close">
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-gray-500 mb-4">
              Vas a actualizar la configuración de conexión con PedidosYa (Chain ID, credenciales y Vendor ID por sucursal). Esto puede afectar la sincronización del catálogo. ¿Confirmás los cambios?
            </p>

            <div className="flex flex-col gap-2 mt-6">
              <button
                type="button"
                onClick={onConfirmPySave}
                disabled={pySaving}
                className="btn btn-primary w-full"
              >
                {pySaving ? <div className="spinner w-4 h-4" /> : null}
                Confirmar y guardar
              </button>
              <button
                type="button"
                onClick={onCancelPySave}
                disabled={pySaving}
                className="btn w-full text-gray-500 hover:bg-gray-100"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CSS for switch */}
      <style jsx>{`
        .switch {
          position: relative;
          display: inline-block;
          width: 48px;
          height: 24px;
        }

        .switch input {
          opacity: 0;
          width: 0;
          height: 0;
        }

        .slider {
          position: absolute;
          cursor: pointer;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background-color: #ccc;
          transition: .4s;
          border-radius: 24px;
        }

        .slider:before {
          position: absolute;
          content: "";
          height: 18px;
          width: 18px;
          left: 3px;
          bottom: 3px;
          background-color: white;
          transition: .4s;
          border-radius: 50%;
        }

        input:checked + .slider {
          background-color: var(--primary);
        }

        input:focus + .slider {
          box-shadow: 0 0 1px var(--primary);
        }

        input:checked + .slider:before {
          transform: translateX(24px);
        }
      `}</style>
    </div>
  );
};

export default SettingsView;
