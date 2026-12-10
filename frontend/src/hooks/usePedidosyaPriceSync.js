import { useState, useContext } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { API, AuthContext } from '../App';
import useModalClose from '../useModalClose';

/**
 * Tras cambiar precios de venta en una sucursal (aplicar una compra, edición en línea o masiva),
 * ofrece actualizar también el precio en PedidosYa de los productos publicados cuyo margen
 * guardado (margen_pedidosya) quedó desalineado con el nuevo precio de venta.
 * @param onAfterClose  se ejecuta cuando este modal se cierra (saltado o confirmado), por si el
 *                       que lo abrió necesita cerrar algo propio a su vez.
 */
const usePedidosyaPriceSync = (onAfterClose) => {
  const { modulosActivos } = useContext(AuthContext);
  const pedidosyaEnabled = modulosActivos.length === 0 || modulosActivos.includes('pedidosya');

  const [pedidosyaModal, setPedidosyaModal] = useState(null); // { branchId, items }
  const [pedidosyaApplying, setPedidosyaApplying] = useState(false);

  const checkPedidosyaSugerencias = async (branchId, itemsAplicados) => {
    if (!pedidosyaEnabled) return;
    const candidatos = itemsAplicados
      .filter(it => {
        const nuevoPrecio = parseFloat(it.nuevo_precio);
        if (!it.activo_pedidosya || !(nuevoPrecio > 0)) return false;
        // Si el precio de venta en la sucursal no cambió, el margen guardado contra PedidosYa
        // tampoco se desalineó por esto: no hay nada que sugerir.
        return Math.abs(nuevoPrecio - (it.precio_sucursal ?? 0)) >= 1;
      })
      .map(it => ({ product_id: it.product_id, precio_nuevo: parseFloat(it.nuevo_precio) }));
    if (candidatos.length === 0) return;
    try {
      const res = await axios.post(`${API}/pedidosya/catalogo/precio-sugerido`, {
        branch_id: branchId,
        items: candidatos,
      });
      const sugeridos = res.data.items || [];
      if (sugeridos.length === 0) return;
      const porId = Object.fromEntries(itemsAplicados.map(it => [it.product_id, it]));
      setPedidosyaModal({
        branchId,
        items: sugeridos.map(s => {
          const base = porId[s.product_id] || {};
          return {
            ...s,
            precio_venta_anterior: base.precio_sucursal ?? null,
            precio_venta_nuevo: base.nuevo_precio ?? null,
            margen_venta: s.margen_pedidosya,
            precio_pedidosya_final: s.precio_pedidosya_sugerido,
            seleccionado: true,
          };
        }),
      });
    } catch {
      // Paso informativo posterior a un cambio ya confirmado: si falla (módulo sin permisos,
      // PedidosYa no configurado, etc.) simplemente no se ofrece, sin interrumpir.
    }
  };

  const closePedidosyaModalFn = () => {
    setPedidosyaModal(null);
    onAfterClose?.();
  };

  const [pedidosyaModalClosing, closePedidosyaModalAnim] = useModalClose(closePedidosyaModalFn);

  const handlePedidosyaItemChange = (productId, value) => {
    setPedidosyaModal(prev => prev ? {
      ...prev,
      items: prev.items.map(it => it.product_id === productId ? { ...it, precio_pedidosya_final: value } : it),
    } : prev);
  };

  const handlePedidosyaItemToggle = (productId, checked) => {
    setPedidosyaModal(prev => prev ? {
      ...prev,
      items: prev.items.map(it => it.product_id === productId ? { ...it, seleccionado: checked } : it),
    } : prev);
  };

  const handlePedidosyaToggleAll = (checked) => {
    setPedidosyaModal(prev => prev ? {
      ...prev,
      items: prev.items.map(it => ({ ...it, seleccionado: checked })),
    } : prev);
  };

  const handlePedidosyaSubmit = async () => {
    if (!pedidosyaModal) return;
    const seleccionados = pedidosyaModal.items.filter(it => it.seleccionado);
    if (seleccionados.length === 0) {
      closePedidosyaModalAnim();
      return;
    }
    setPedidosyaApplying(true);
    try {
      await axios.put(`${API}/pedidosya/catalogo/precio-absoluto-bulk`, {
        branch_id: pedidosyaModal.branchId,
        items: seleccionados.map(it => ({
          product_id: it.product_id,
          precio: parseFloat(it.precio_pedidosya_final) || 0,
        })),
      });
      toast.success('Precios enviados a PedidosYa');
      closePedidosyaModalAnim();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Error al actualizar los precios en PedidosYa');
    } finally {
      setPedidosyaApplying(false);
    }
  };

  return {
    pedidosyaModal, pedidosyaApplying, pedidosyaModalClosing,
    checkPedidosyaSugerencias, closePedidosyaModalAnim,
    handlePedidosyaItemChange, handlePedidosyaItemToggle, handlePedidosyaToggleAll, handlePedidosyaSubmit,
  };
};

export default usePedidosyaPriceSync;
