import React, { useState } from 'react';
import { X, Printer, ChevronDown } from 'lucide-react';
import Label from './Label';
import LabelThumbnail from './LabelThumbnail';
import { LABEL_SIZES, getLabelSize } from './labelSizes';

const LabelPrintModal = ({ productos, onClose }) => {
  const [sizeId, setSizeId] = useState('mediano');
  const [mostrarPrecio, setMostrarPrecio] = useState(true);
  const [mostrarCodigoBarras, setMostrarCodigoBarras] = useState(true);
  const [showSizeDropdown, setShowSizeDropdown] = useState(false);

  const handlePrint = () => window.print();
  const selectedSize = getLabelSize(sizeId);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content modal-content-bounce"
        style={{ maxWidth: '900px', width: '95vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
        onClick={() => setShowSizeDropdown(false)}
      >
        <div className="modal-header" onClick={e => e.stopPropagation()}>
          <h3 className="modal-title">
            Imprimir etiqueta{productos.length !== 1 ? 's' : ''} ({productos.length})
          </h3>
          <button onClick={onClose} className="modal-close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 pr-1" onClick={e => e.stopPropagation()}>
          <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-5 pb-1">
            {/* Opciones */}
            <div className="space-y-4">
              <div className="form-group mb-0" style={{ position: 'relative' }}>
                <label className="form-label">Tamaño</label>
                <button
                  type="button"
                  className="form-select flex items-center justify-between gap-2 w-full"
                  onClick={() => setShowSizeDropdown(prev => !prev)}
                >
                  <span className="flex items-center gap-2">
                    <LabelThumbnail sizeId={sizeId} mostrarPrecio={mostrarPrecio} mostrarCodigoBarras={mostrarCodigoBarras} />
                    {selectedSize.nombre}
                  </span>
                  <ChevronDown className="w-4 h-4 text-gray-400 flex-shrink-0" />
                </button>
                {showSizeDropdown && (
                  <div className="absolute left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-20 max-h-80 overflow-y-auto">
                    {LABEL_SIZES.map(s => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => { setSizeId(s.id); setShowSizeDropdown(false); }}
                        className={`flex items-center gap-2 w-full px-2 py-1.5 text-sm text-left hover:bg-gray-50 ${s.id === sizeId ? 'bg-green-50 text-green-700 font-semibold' : 'text-gray-700'}`}
                      >
                        <LabelThumbnail sizeId={s.id} mostrarPrecio={mostrarPrecio} mostrarCodigoBarras={mostrarCodigoBarras} />
                        {s.nombre}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  className="rounded border-gray-300 text-green-600 focus:ring-green-500"
                  checked={mostrarPrecio}
                  onChange={e => setMostrarPrecio(e.target.checked)}
                />
                Mostrar precio
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  className="rounded border-gray-300 text-green-600 focus:ring-green-500"
                  checked={mostrarCodigoBarras}
                  onChange={e => setMostrarCodigoBarras(e.target.checked)}
                />
                Mostrar código de barras
              </label>
              <button onClick={handlePrint} className="btn btn-primary w-full">
                <Printer className="w-4 h-4" />
                Imprimir
              </button>
            </div>

            {/* Vista previa / área de impresión */}
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 overflow-auto">
              <div id="label-print-area" className="product-label-sheet">
                {productos.map(p => (
                  <Label
                    key={p.id}
                    producto={p}
                    sizeId={sizeId}
                    mostrarPrecio={mostrarPrecio}
                    mostrarCodigoBarras={mostrarCodigoBarras}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LabelPrintModal;
