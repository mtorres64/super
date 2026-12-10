import React from 'react';
import Barcode from './Barcode';
import { getLabelSize } from './labelSizes';

const formatPrecio = (precio) => `$${Number(precio || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const Label = ({ producto, sizeId, mostrarPrecio, mostrarCodigoBarras, codigoBarrasFuente = 'producto', mostrarSku, nombreFontSize, precioFontSize, mostrarLineasCorte, precioColor }) => {
  const size = getLabelSize(sizeId);
  const barcodeValue = codigoBarrasFuente === 'sku' ? producto.sku : producto.codigo_barras;
  const skuYaMostradoEnBarras = mostrarCodigoBarras && codigoBarrasFuente === 'sku' && barcodeValue;

  return (
    <div
      className={`product-label${mostrarLineasCorte ? ' product-label--lineas' : ''}`}
      style={{
        width: `${size.widthMm}mm`,
        height: `${size.heightMm}mm`,
      }}
    >
      {size.categoriaFontSize > 0 && producto.categoria_nombre && (
        <div className="product-label-categoria" style={{ fontSize: size.categoriaFontSize }}>
          {producto.categoria_nombre}
        </div>
      )}
      <div
        className="product-label-nombre"
        style={{
          fontSize: nombreFontSize ?? size.nombreFontSize,
          WebkitLineClamp: size.nombreLineas,
        }}
      >
        {producto.nombre}
      </div>
      {mostrarPrecio && (
        <div
          className="product-label-precio"
          style={{
            fontSize: precioFontSize ?? size.precioFontSize,
            color: precioColor ? 'var(--primary)' : '#000',
          }}
        >
          {formatPrecio(producto.precio)}
        </div>
      )}
      {mostrarCodigoBarras && barcodeValue && (
        <Barcode value={barcodeValue} height={size.barcodeHeight} fontSize={size.codigoFontSize} />
      )}
      {mostrarSku && producto.sku && !skuYaMostradoEnBarras && (
        <div className="product-label-sku" style={{ fontSize: size.codigoFontSize }}>
          {producto.sku}
        </div>
      )}
    </div>
  );
};

export default Label;
