import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Printer, ChevronDown } from 'lucide-react';
import Label from './Label';
import LabelThumbnail from './LabelThumbnail';
import { LABEL_SIZES, getLabelSize } from './labelSizes';
import useModalClose from '../../useModalClose';

const SizeDropdown = ({ sizeId, mostrarPrecio, mostrarCodigoBarras, onSelect }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const triggerRef = useRef(null);
  const listRef = useRef(null);
  const selectedSize = getLabelSize(sizeId);

  const toggleOpen = () => {
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setPos({
        top: rect.bottom + 4,
        left: rect.left,
        width: rect.width,
        maxHeight: Math.max(160, window.innerHeight - rect.bottom - 16),
      });
    }
    setOpen(prev => !prev);
  };

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const handleOutsideClick = (e) => {
      if (triggerRef.current?.contains(e.target) || listRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [open]);

  return (
    <div className="form-group mb-0" style={{ position: 'relative' }}>
      <label className="form-label">Tamaño</label>
      <button
        ref={triggerRef}
        type="button"
        className="form-select flex items-center justify-between gap-2 w-full"
        onClick={(e) => { e.stopPropagation(); toggleOpen(); }}
      >
        <span className="flex items-center gap-2">
          <LabelThumbnail sizeId={sizeId} mostrarPrecio={mostrarPrecio} mostrarCodigoBarras={mostrarCodigoBarras} />
          {selectedSize.nombre}
        </span>
        <ChevronDown className="w-4 h-4 text-gray-400 flex-shrink-0" />
      </button>
      {open && pos && createPortal(
        <div
          ref={listRef}
          className="bg-white border border-gray-200 rounded-lg shadow-lg overflow-y-auto"
          style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxHeight, zIndex: 1000 }}
        >
          {LABEL_SIZES.map(s => (
            <button
              key={s.id}
              type="button"
              onClick={() => { onSelect(s.id); setOpen(false); }}
              className={`flex items-center gap-2 w-full px-2 py-1.5 text-sm text-left hover:bg-gray-50 ${s.id === sizeId ? 'bg-green-50 text-green-700 font-semibold' : 'text-gray-700'}`}
            >
              <LabelThumbnail sizeId={s.id} mostrarPrecio={mostrarPrecio} mostrarCodigoBarras={mostrarCodigoBarras} />
              {s.nombre}
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
};

const LabelPrintModal = ({ productos, onClose, skuEnabled = true }) => {
  const [closing, handleClose] = useModalClose(onClose);
  const [sizeId, setSizeId] = useState('mediano');
  const [mostrarPrecio, setMostrarPrecio] = useState(true);
  const [mostrarCodigoBarras, setMostrarCodigoBarras] = useState(true);
  const [codigoBarrasFuente, setCodigoBarrasFuente] = useState('producto');
  const [mostrarSku, setMostrarSku] = useState(true);
  const mostrarSkuEfectivo = skuEnabled && mostrarSku;
  const [mostrarLineasCorte, setMostrarLineasCorte] = useState(true);
  const [precioColor, setPrecioColor] = useState(false);
  const [cantidades, setCantidades] = useState(() => Object.fromEntries(productos.map(p => [p.id, 1])));
  const [nombreFontSize, setNombreFontSize] = useState(() => getLabelSize(sizeId).nombreFontSize);
  const [precioFontSize, setPrecioFontSize] = useState(() => getLabelSize(sizeId).precioFontSize);

  useEffect(() => {
    document.body.classList.add('printing-labels');
    return () => document.body.classList.remove('printing-labels');
  }, []);

  const handleSizeChange = (newSizeId) => {
    setSizeId(newSizeId);
    const preset = getLabelSize(newSizeId);
    setNombreFontSize(preset.nombreFontSize);
    setPrecioFontSize(preset.precioFontSize);
  };

  const handlePrint = () => window.print();
  const setCantidad = (id, value) => {
    const n = Math.max(1, parseInt(value, 10) || 1);
    setCantidades(prev => ({ ...prev, [id]: n }));
  };
  const itemsAImprimir = productos.flatMap(p =>
    Array.from({ length: cantidades[p.id] ?? 1 }, (_, i) => ({ ...p, _copyKey: `${p.id}-${i}` }))
  );

  // Agrupadas en filas fijas (en vez de flex-wrap) para que "break-inside: avoid"
  // funcione de forma confiable al imprimir: los navegadores suelen ignorar ese
  // corte en los items de un contenedor flex, pero sí lo respetan en una fila
  // que es un bloque propio.
  const GAP_MM = 2;
  const PAGE_CONTENT_WIDTH_MM = 190; // A4 (210mm) menos 10mm de margen a cada lado
  const selectedSize = getLabelSize(sizeId);
  const perRow = Math.max(1, Math.floor(
    (PAGE_CONTENT_WIDTH_MM + GAP_MM) / (selectedSize.widthMm + GAP_MM)
  ));
  const filas = [];
  for (let i = 0; i < itemsAImprimir.length; i += perRow) {
    filas.push(itemsAImprimir.slice(i, i + perRow));
  }

  const renderFilas = () => filas.map((fila, i) => (
    <div key={i} className="product-label-row">
      {fila.map(p => (
        <Label
          key={p._copyKey}
          producto={p}
          sizeId={sizeId}
          mostrarPrecio={mostrarPrecio}
          mostrarCodigoBarras={mostrarCodigoBarras}
          codigoBarrasFuente={codigoBarrasFuente}
          mostrarSku={mostrarSkuEfectivo}
          nombreFontSize={nombreFontSize}
          precioFontSize={precioFontSize}
          mostrarLineasCorte={mostrarLineasCorte}
          precioColor={precioColor}
        />
      ))}
    </div>
  ));

  return (
    <div className={`modal-overlay${closing ? ' closing' : ''}`}>
      <div
        className={`modal-content modal-content-bounce${closing ? ' closing' : ''}`}
        style={{ maxWidth: '1200px', width: '95vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
      >
        <div className="modal-header">
          <h3 className="modal-title">
            Imprimir etiqueta{itemsAImprimir.length !== 1 ? 's' : ''} ({itemsAImprimir.length})
          </h3>
          <button onClick={handleClose} className="modal-close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-5 flex-1 min-h-0">
          {/* Opciones */}
          <div className="space-y-4 overflow-y-auto pr-1">
            <SizeDropdown
              sizeId={sizeId}
              mostrarPrecio={mostrarPrecio}
              mostrarCodigoBarras={mostrarCodigoBarras}
              onSelect={handleSizeChange}
            />

            <div className="grid grid-cols-2 gap-2">
              <div className="form-group mb-0">
                <label className="form-label" htmlFor="label-print-font-nombre">Nombre</label>
                <input
                  id="label-print-font-nombre"
                  type="number"
                  min={5}
                  max={60}
                  className="form-input"
                  value={nombreFontSize}
                  onChange={e => setNombreFontSize(Math.max(5, parseInt(e.target.value, 10) || 5))}
                />
              </div>
              <div className="form-group mb-0">
                <label className="form-label" htmlFor="label-print-font-precio">Precio</label>
                <input
                  id="label-print-font-precio"
                  type="number"
                  min={5}
                  max={60}
                  className="form-input"
                  value={precioFontSize}
                  onChange={e => setPrecioFontSize(Math.max(5, parseInt(e.target.value, 10) || 5))}
                />
              </div>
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
            {mostrarCodigoBarras && skuEnabled && (
              <div className="pl-6 flex items-center gap-3 text-sm text-gray-600">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="codigo-barras-fuente"
                    className="border-gray-300 text-green-600 focus:ring-green-500"
                    checked={codigoBarrasFuente === 'producto'}
                    onChange={() => setCodigoBarrasFuente('producto')}
                  />
                  Producto
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="codigo-barras-fuente"
                    className="border-gray-300 text-green-600 focus:ring-green-500"
                    checked={codigoBarrasFuente === 'sku'}
                    onChange={() => setCodigoBarrasFuente('sku')}
                  />
                  SKU
                </label>
              </div>
            )}
            {skuEnabled && (
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  className="rounded border-gray-300 text-green-600 focus:ring-green-500"
                  checked={mostrarSku}
                  onChange={e => setMostrarSku(e.target.checked)}
                />
                Mostrar SKU
              </label>
            )}
            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                className="rounded border-gray-300 text-green-600 focus:ring-green-500"
                checked={mostrarLineasCorte}
                onChange={e => setMostrarLineasCorte(e.target.checked)}
              />
              Mostrar líneas de corte
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                className="rounded border-gray-300 text-green-600 focus:ring-green-500"
                checked={precioColor}
                onChange={e => setPrecioColor(e.target.checked)}
              />
              Precio en color (si no, blanco y negro)
            </label>

            {productos.length === 1 ? (
              <div className="form-group mb-0">
                <label className="form-label" htmlFor="label-print-cantidad">Cantidad de copias</label>
                <input
                  id="label-print-cantidad"
                  type="number"
                  min={1}
                  className="form-input"
                  value={cantidades[productos[0].id] ?? 1}
                  onChange={e => setCantidad(productos[0].id, e.target.value)}
                />
              </div>
            ) : (
              <div className="form-group mb-0">
                <label className="form-label">Cantidad por producto</label>
                <div className="border border-gray-200 rounded-lg divide-y divide-gray-100 max-h-48 overflow-y-auto">
                  {productos.map(p => (
                    <div key={p.id} className="flex items-center justify-between gap-2 px-2 py-1.5 text-sm">
                      <span className="truncate text-gray-700">{p.nombre}</span>
                      <input
                        type="number"
                        min={1}
                        className="form-input"
                        style={{ width: 64, padding: '0.25rem 0.5rem' }}
                        value={cantidades[p.id] ?? 1}
                        onChange={e => setCantidad(p.id, e.target.value)}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button onClick={handlePrint} className="btn btn-primary w-full">
              <Printer className="w-4 h-4" />
              Imprimir
            </button>
            <p className="text-xs text-gray-400 text-center">
              La vista previa simula una hoja A4 (210×297mm)
            </p>
          </div>

          {/* Vista previa en pantalla (puramente visual) */}
          <div className="bg-gray-100 border border-gray-200 rounded-lg p-4 overflow-auto">
            <div className="product-label-page">
              <div className="product-label-sheet">
                {renderFilas()}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Área real de impresión: un portal directo a <body>, sin ancestros con
          overflow/position que le compliquen al navegador paginar el A4 en
          varias hojas (es lo que hacía que algunas filas quedaran cortadas). */}
      {createPortal(
        <div id="label-print-area" className="label-print-root">
          {renderFilas()}
        </div>,
        document.body
      )}
    </div>
  );
};

export default LabelPrintModal;
