import React, { useState } from 'react';
import { X, Image as ImageIcon } from 'lucide-react';
import { getCategoryIcon } from '../../utils/categoryIcons';

// Mismo avatar (foto de PedidosYa o ícono de categoría) que en DistribuirModal, acá siempre "activo"
// porque esta grilla solo lista productos que ya están publicados en PedidosYa.
function ProductAvatar({ imageUrl, CatIcon }) {
  const [errored, setErrored] = useState(false);
  if (imageUrl && !errored) {
    return (
      <img
        src={imageUrl}
        alt=""
        className="w-8 h-8 rounded-full object-cover bg-gray-100 flex-shrink-0"
        onError={() => setErrored(true)}
      />
    );
  }
  return (
    <div className="w-8 h-8 rounded-full bg-gray-100 flex-shrink-0 flex items-center justify-center">
      <CatIcon className="w-4 h-4 text-gray-500" />
    </div>
  );
}

const DistribuirPedidosYaModal = ({
  categories,
  items,
  loading,
  closing,
  onClose,
  onItemChange,
  onItemToggle,
  onToggleAll,
  onSubmit,
  formatMoney,
}) => {
  const todosSeleccionados = items.length > 0 && items.every(it => it.seleccionado);
  return (
    <div className={`modal-overlay${closing ? ' closing' : ''}`} onClick={onClose}>
      <div
        className={`modal-content modal-content-bounce${closing ? ' closing' : ''}`}
        style={{ maxWidth: '1150px', width: '95vw', maxHeight: '85vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 className="modal-title flex items-center gap-2">
            <img src="/pedidosya-icon.png" alt="PedidosYa" className="w-5 h-5 rounded-full" />
            Actualizar precios en PedidosYa
          </h2>
          <button onClick={onClose} className="modal-close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-gray-500 mb-4">
          Estos productos están publicados en PedidosYa y su precio ahí quedó desactualizado respecto
          al margen configurado. Revisá el precio a publicar y confirmá para enviarlo.
        </p>

        <div style={{ flex: 1, overflowY: 'auto' }} className="border border-gray-200 rounded-lg mb-4">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200 sticky top-0 z-10">
              <tr>
                <th className="px-3 py-2 text-center w-8">
                  <input
                    type="checkbox"
                    className="w-4 h-4 accent-green-600"
                    checked={todosSeleccionados}
                    onChange={e => onToggleAll(e.target.checked)}
                  />
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold text-gray-500 uppercase">Producto</th>
                <th className="px-3 py-2 text-right text-xs font-semibold text-gray-500 uppercase">Precio sucursal anterior</th>
                <th className="px-3 py-2 text-right text-xs font-semibold text-gray-500 uppercase">Precio sucursal nuevo</th>
                <th className="px-3 py-2 text-right text-xs font-semibold text-gray-500 uppercase">Margen</th>
                <th className="px-3 py-2 text-right text-xs font-semibold text-gray-500 uppercase">PedidosYa hoy</th>
                <th className="px-3 py-2 text-right text-xs font-semibold text-gray-500 uppercase">Precio a modificar</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, i) => {
                const cat = categories?.find(c => c.id === item.categoria_id);
                const CatIcon = getCategoryIcon(cat?.nombre, cat?.icono);
                return (
                  <tr key={item.product_id} className={`border-b border-gray-100 ${i % 2 === 0 ? '' : 'bg-gray-50/40'}${!item.seleccionado ? ' opacity-50' : ''}`}>
                    <td className="px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        className="w-4 h-4 accent-green-600"
                        checked={!!item.seleccionado}
                        onChange={e => onItemToggle(item.product_id, e.target.checked)}
                      />
                    </td>
                    <td className="px-3 py-2 font-medium text-gray-800">
                      <div className="flex items-center gap-2">
                        <ProductAvatar imageUrl={item.imagen_pedidosya} CatIcon={CatIcon} />
                        {item.nombre}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right text-gray-500">
                      {item.precio_venta_anterior != null ? `$${formatMoney(item.precio_venta_anterior)}` : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-blue-700">
                      {item.precio_venta_nuevo != null ? `$${formatMoney(item.precio_venta_nuevo)}` : '—'}
                    </td>
                    <td className="px-3 py-2 text-right text-gray-600">
                      {item.margen_venta != null && item.margen_venta !== '' ? `${item.margen_venta}%` : '—'}
                    </td>
                    <td className="px-3 py-2 text-right text-gray-500">
                      {item.precio_pedidosya_actual != null ? `$${formatMoney(item.precio_pedidosya_actual)}` : '—'}
                    </td>
                    <td className="px-3 py-2">
                      <div className="relative">
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs pointer-events-none">$</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          className="form-input py-0.5 text-xs text-right pl-4 w-24 ml-auto"
                          style={{ borderColor: '#22c55e', backgroundColor: '#f0fdf4' }}
                          value={item.precio_pedidosya_final}
                          onChange={e => onItemChange(item.product_id, e.target.value.replace(',', '.'))}
                          onClick={e => e.target.select()}
                          onFocus={e => e.target.select()}
                          disabled={!item.seleccionado}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="modal-footer flex-shrink-0 pb-5">
          <button type="button" onClick={onClose} className="btn btn-secondary">
            Ahora no
          </button>
          <button type="button" onClick={onSubmit} className="btn btn-primary" disabled={loading || !items.some(it => it.seleccionado)}>
            {loading ? <span className="spinner w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
            Actualizar en PedidosYa
          </button>
        </div>
      </div>
    </div>
  );
};

export default DistribuirPedidosYaModal;
