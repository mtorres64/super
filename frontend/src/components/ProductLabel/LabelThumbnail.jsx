import React from 'react';
import Label from './Label';
import { LABEL_SIZES, getLabelSize } from './labelSizes';

// Conversión estándar de mm a px en pantalla (96dpi) + factor para que la
// miniatura del tamaño más grande entre en el recuadro fijo.
const MM_TO_PX = 3.7795275591;
const MAX_WIDTH_MM = Math.max(...LABEL_SIZES.map(s => s.widthMm));
const THUMB_SCALE = 56 / (MAX_WIDTH_MM * MM_TO_PX);

const SAMPLE_PRODUCTO = {
  nombre: 'PRODUCTO EJEMPLO',
  categoria_nombre: 'CATEGORÍA',
  codigo_barras: '7798374760011',
  precio: 999,
};

const LabelThumbnail = ({ sizeId, mostrarPrecio, mostrarCodigoBarras }) => {
  const size = getLabelSize(sizeId);
  const boxWidth = size.widthMm * MM_TO_PX * THUMB_SCALE;
  const boxHeight = size.heightMm * MM_TO_PX * THUMB_SCALE;

  return (
    <div className="product-label-thumb-slot">
      <div className="product-label-thumb-clip" style={{ width: boxWidth, height: boxHeight }}>
        <div className="product-label-thumb-scale" style={{ transform: `scale(${THUMB_SCALE})` }}>
          <Label
            producto={SAMPLE_PRODUCTO}
            sizeId={sizeId}
            mostrarPrecio={mostrarPrecio}
            mostrarCodigoBarras={mostrarCodigoBarras}
          />
        </div>
      </div>
    </div>
  );
};

export default LabelThumbnail;
