import React, { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { API } from '../../App';
import { useSortableData } from '../../hooks/useSortableData';
import useModalClose from '../../useModalClose';
import PedidosYaView from './PedidosYaView';

// Mismo criterio que el backend (_calc_margen_pedidosya): % entre el precio de venta en la
// sucursal y el precio en PedidosYa, (destino - base) / base * 100.
const calcMargenPedidosYa = (precioSucursal, precioPedidosya) => {
  const base = Number(precioSucursal);
  const destino = Number(precioPedidosya);
  if (!isFinite(base) || !base || !isFinite(destino)) return null;
  return Math.round((destino - base) / base * 100);
};

const PedidosYa = () => {
  // ─── Configuración (de solo lectura acá; se edita en Configuración → PedidosYa) ───
  const [configInfo, setConfigInfo] = useState(null);
  const [categories, setCategories] = useState([]);
  const [appConfig, setAppConfig] = useState(null);

  useEffect(() => {
    axios.get(`${API}/categories`).then(res => setCategories(res.data)).catch(() => {});
    axios.get(`${API}/config`).then(res => setAppConfig(res.data)).catch(() => {});
  }, []);

  const fetchConfig = useCallback(async () => {
    try {
      const res = await axios.get(`${API}/pedidosya/config`);
      setConfigInfo(res.data);
      setSelectedBranchId(prevBranch => prevBranch || (res.data.sucursales?.[0]?.id || ''));
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Error al cargar la configuración de PedidosYa');
    }
  }, []);

  useEffect(() => { fetchConfig(); }, [fetchConfig]);

  // ─── Productos ───
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [productos, setProductos] = useState([]);
  const [loadingProductos, setLoadingProductos] = useState(false);
  const [productosError, setProductosError] = useState(null);
  const [prefetchingNext, setPrefetchingNext] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedKind, setSelectedKind] = useState('');
  const [selectedEstado, setSelectedEstado] = useState('publicado');
  const [selectedEnCatalogo, setSelectedEnCatalogo] = useState('');
  const [selectedAlerta, setSelectedAlerta] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [preciosActualizadoEn, setPreciosActualizadoEn] = useState(null);
  const [refrescandoPrecios, setRefrescandoPrecios] = useState(false);
  const perPage = 15;
  const [togglingId, setTogglingId] = useState(null);
  const [updatingPrecioId, setUpdatingPrecioId] = useState(null);
  const [selectedRows, setSelectedRows] = useState(new Set());
  const [selectAllGlobal, setSelectAllGlobal] = useState(false);
  const [showBulkPrecioModal, setShowBulkPrecioModal] = useState(false);
  const [bulkPrecioTipo, setBulkPrecioTipo] = useState('incrementar');
  const [bulkPrecioValor, setBulkPrecioValor] = useState('');
  const [bulkApplying, setBulkApplying] = useState(false);
  const [bulkTogglingOff, setBulkTogglingOff] = useState(false);
  const [bulkPrecioModalClosing, closeBulkPrecioModal] = useModalClose(() => setShowBulkPrecioModal(false));
  const { sortedItems: sortedProductos, sortConfig, requestSort } = useSortableData(productos);
  const productInfoRef = useRef(new Map());
  // Como mucho UNA página adelantada en memoria (la siguiente a la visible), nunca un historial:
  // se descarta apenas se consume o queda obsoleta (cambian filtros/página/sucursal o hay una mutación).
  const prefetchedRef = useRef(null); // { key, data } | null
  const prefetchInFlightKeyRef = useRef(null); // key que se está pidiendo ahora mismo en 2do plano, o null
  // Evita que una petición vieja (ej. página/filtro ya reemplazados) pise el resultado de una más nueva.
  const requestIdRef = useRef(0);
  const [quitarTarget, setQuitarTarget] = useState(null); // null | 'bulk' | producto
  const [quitarModalClosing, closeQuitarModal] = useModalClose(() => setQuitarTarget(null));

  // ─── Productos de PedidosYa sin coincidencia por código (posible carga manual por nombre) ───
  const [showSinCoincidenciaModal, setShowSinCoincidenciaModal] = useState(false);
  const [sinCoincidenciaModalClosing, closeSinCoincidenciaModal] = useModalClose(() => setShowSinCoincidenciaModal(false));
  const [loadingSinCoincidencia, setLoadingSinCoincidencia] = useState(false);
  const [sinCoincidenciaError, setSinCoincidenciaError] = useState(null);
  const [sinCoincidenciaItems, setSinCoincidenciaItems] = useState([]);
  const [sinCoincidenciaTotalRemoto, setSinCoincidenciaTotalRemoto] = useState(0);
  const [sinCoincidenciaPage, setSinCoincidenciaPage] = useState(1);
  const [sinCoincidenciaTotal, setSinCoincidenciaTotal] = useState(0);
  const [sinCoincidenciaTotalPages, setSinCoincidenciaTotalPages] = useState(1);
  const [sinCoincidenciaSearch, setSinCoincidenciaSearch] = useState('');
  const sinCoincidenciaSearchTimeoutRef = useRef(null);
  const [sinCoincidenciaSelectedRows, setSinCoincidenciaSelectedRows] = useState(new Set());
  const [sinCoincidenciaSelectAllGlobal, setSinCoincidenciaSelectAllGlobal] = useState(false);
  const SIN_COINCIDENCIA_PER_PAGE = 50;

  const toggleSinCoincidenciaRowSelection = (sku) => {
    setSinCoincidenciaSelectAllGlobal(false);
    setSinCoincidenciaSelectedRows(prev => {
      const next = new Set(prev);
      if (next.has(sku)) next.delete(sku);
      else next.add(sku);
      return next;
    });
  };

  const toggleSinCoincidenciaSelectAll = () => {
    setSinCoincidenciaSelectAllGlobal(false);
    setSinCoincidenciaSelectedRows(prev => {
      const next = new Set(prev);
      if (sinCoincidenciaItems.length > 0 && sinCoincidenciaItems.every(it => next.has(it.pedidosya_sku))) {
        sinCoincidenciaItems.forEach(it => next.delete(it.pedidosya_sku));
      } else {
        sinCoincidenciaItems.forEach(it => next.add(it.pedidosya_sku));
      }
      return next;
    });
  };

  const handleSinCoincidenciaSelectAllGlobal = () => setSinCoincidenciaSelectAllGlobal(true);

  const clearSinCoincidenciaSelection = () => {
    setSinCoincidenciaSelectAllGlobal(false);
    setSinCoincidenciaSelectedRows(new Set());
  };

  const fetchSinCoincidencia = async (pagina, searchTerm = sinCoincidenciaSearch) => {
    setLoadingSinCoincidencia(true);
    setSinCoincidenciaError(null);
    try {
      const res = await axios.get(`${API}/pedidosya/sin-coincidencia`, {
        params: { branch_id: selectedBranchId, page: pagina, per_page: SIN_COINCIDENCIA_PER_PAGE, search: searchTerm || undefined },
      });
      setSinCoincidenciaItems(res.data.items);
      setSinCoincidenciaTotalRemoto(res.data.total_catalogo_remoto);
      setSinCoincidenciaTotal(res.data.total);
      setSinCoincidenciaTotalPages(res.data.total_pages);
      setSinCoincidenciaPage(pagina);
    } catch (err) {
      setSinCoincidenciaError(err.response?.data?.detail || 'Error al buscar productos sin coincidencia');
    } finally {
      setLoadingSinCoincidencia(false);
    }
  };

  const handleSinCoincidenciaSearchChange = (value) => {
    setSinCoincidenciaSearch(value);
    setSinCoincidenciaSelectAllGlobal(false);
    clearTimeout(sinCoincidenciaSearchTimeoutRef.current);
    sinCoincidenciaSearchTimeoutRef.current = setTimeout(() => {
      fetchSinCoincidencia(1, value);
    }, 400);
  };

  const handleOpenSinCoincidencia = () => {
    if (!selectedBranchId) return;
    setShowSinCoincidenciaModal(true);
    setSinCoincidenciaSearch('');
    setSinCoincidenciaSelectedRows(new Set());
    setSinCoincidenciaSelectAllGlobal(false);
    fetchSinCoincidencia(1, '');
  };

  const handleSearchChange = (value) => {
    setSearch(value);
    if (!value.trim() && selectedEstado !== 'publicado') {
      setSelectedEstado('publicado');
    }
  };

  // El filtro "En catálogo" solo tiene sentido con Estado = Todos (con un estado puntual ya queda
  // implícito o no aplica), así que se resetea apenas se elige un estado específico.
  useEffect(() => {
    if (selectedEstado !== '') setSelectedEnCatalogo('');
  }, [selectedEstado]);

  const buildPageCacheKey = (branchId, pageNum, searchVal, categoryId, kindVal, estadoVal, enCatalogoVal, alertaVal) =>
    JSON.stringify([branchId, pageNum, searchVal || '', categoryId || '', kindVal || '', estadoVal || '', enCatalogoVal || '', alertaVal || '']);

  const fetchPedidosYaPageData = useCallback(async (branchId, pageNum, searchVal, categoryId, kindVal, estadoVal, enCatalogoVal, alertaVal) => {
    const res = await axios.get(`${API}/pedidosya/productos`, {
      params: {
        branch_id: branchId, page: pageNum, per_page: perPage,
        search: searchVal || undefined,
        category_id: categoryId || undefined,
        kind: kindVal || undefined,
        estado: estadoVal || undefined,
        en_catalogo: enCatalogoVal || undefined,
        alerta: alertaVal || undefined,
      },
    });
    return res.data;
  }, []);

  const applyProductosData = useCallback((data) => {
    setProductos(data.items);
    data.items.forEach(p => productInfoRef.current.set(p.product_id, {
      existe_en_pedidosya: p.existe_en_pedidosya,
      activo_pedidosya: p.activo_pedidosya,
      precio_pedidosya_alta: p.precio_pedidosya_alta,
    }));
    setTotal(data.total);
    setTotalPages(data.total_pages);
    setPreciosActualizadoEn(data.precios_actualizado_en || null);
  }, []);

  const handleRefrescarPrecios = useCallback(async () => {
    if (!selectedBranchId) return;
    setRefrescandoPrecios(true);
    try {
      const res = await axios.post(`${API}/pedidosya/catalogo/refrescar-precios`, null, { params: { branch_id: selectedBranchId } });
      toast.success(res.data.mensaje || 'Refresco de precios solicitado.');
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Error al pedir el refresco de precios');
    } finally {
      setRefrescandoPrecios(false);
    }
  }, [selectedBranchId]);

  // Prefetch en 2do plano de la página siguiente. Guarda a lo sumo una, pisando cualquier otra pendiente.
  const prefetchNextPage = useCallback((branchId, currentPage, totalPagesVal, searchVal, categoryId, kindVal, estadoVal, enCatalogoVal, alertaVal) => {
    const nextPage = currentPage + 1;
    if (nextPage > totalPagesVal) return;
    const key = buildPageCacheKey(branchId, nextPage, searchVal, categoryId, kindVal, estadoVal, enCatalogoVal, alertaVal);
    if ((prefetchedRef.current && prefetchedRef.current.key === key) || prefetchInFlightKeyRef.current === key) return;
    prefetchInFlightKeyRef.current = key;
    setPrefetchingNext(true);
    fetchPedidosYaPageData(branchId, nextPage, searchVal, categoryId, kindVal, estadoVal, enCatalogoVal, alertaVal)
      .then(data => {
        // Solo la guardamos si nadie pidió otra cosa mientras tanto (si no, ya no sirve: se descarta).
        if (prefetchInFlightKeyRef.current === key) prefetchedRef.current = { key, data };
      })
      .catch(() => {})
      .finally(() => {
        if (prefetchInFlightKeyRef.current === key) {
          prefetchInFlightKeyRef.current = null;
          setPrefetchingNext(false);
        }
      });
  }, [fetchPedidosYaPageData]);

  const fetchProductos = useCallback(async () => {
    if (!selectedBranchId) return;
    const requestId = ++requestIdRef.current;
    const cacheKey = buildPageCacheKey(selectedBranchId, page, search, selectedCategory, selectedKind, selectedEstado, selectedEnCatalogo, selectedAlerta);
    const prefetched = prefetchedRef.current && prefetchedRef.current.key === cacheKey ? prefetchedRef.current.data : null;
    // Se consume una sola vez: si no es lo que pedimos, o si la usamos, se descarta igual (nunca se acumula).
    prefetchedRef.current = null;
    if (prefetched) {
      setProductosError(null);
      applyProductosData(prefetched);
      prefetchNextPage(selectedBranchId, page, prefetched.total_pages, search, selectedCategory, selectedKind, selectedEstado, selectedEnCatalogo, selectedAlerta);
      return;
    }
    setLoadingProductos(true);
    setProductosError(null);
    try {
      const data = await fetchPedidosYaPageData(selectedBranchId, page, search, selectedCategory, selectedKind, selectedEstado, selectedEnCatalogo, selectedAlerta);
      // Si mientras esperábamos ya se disparó una petición más nueva (otra página/filtro), descartamos esta.
      if (requestIdRef.current !== requestId) return;
      applyProductosData(data);
      if (data.total === 0 && search.trim() && selectedEstado) {
        setSelectedEstado('');
      }
      prefetchNextPage(selectedBranchId, page, data.total_pages, search, selectedCategory, selectedKind, selectedEstado, selectedEnCatalogo, selectedAlerta);
    } catch (err) {
      if (requestIdRef.current !== requestId) return;
      setProductos([]);
      setProductosError(err.response?.data?.detail || 'Error al cargar los productos');
    } finally {
      if (requestIdRef.current === requestId) setLoadingProductos(false);
    }
  }, [selectedBranchId, page, search, selectedCategory, selectedKind, selectedEstado, selectedEnCatalogo, selectedAlerta, applyProductosData, fetchPedidosYaPageData, prefetchNextPage]);

  useEffect(() => { fetchProductos(); }, [fetchProductos]);

  useEffect(() => { setPage(1); }, [selectedBranchId, search, selectedCategory, selectedKind, selectedEstado, selectedEnCatalogo, selectedAlerta]);
  // La selección manual (selectedRows) se acumula entre páginas y filtros, como en Gestión de Productos.
  // Solo se resetea al cambiar de sucursal (el set de productos/precios es otro) o al limpiarla a mano.
  useEffect(() => { setSelectedRows(new Set()); setSelectAllGlobal(false); }, [selectedBranchId]);
  // selectAllGlobal está atado al filtro actual: si cambian los filtros, "todos" deja de tener sentido.
  useEffect(() => { setSelectAllGlobal(false); }, [search, selectedCategory, selectedKind, selectedEstado, selectedEnCatalogo, selectedAlerta]);

  const toggleRowSelection = (productId) => {
    setSelectAllGlobal(false);
    setSelectedRows(prev => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectAllGlobal(false);
    setSelectedRows(prev => {
      const next = new Set(prev);
      if (productos.length > 0 && productos.every(p => next.has(p.product_id))) {
        productos.forEach(p => next.delete(p.product_id));
      } else {
        productos.forEach(p => next.add(p.product_id));
      }
      return next;
    });
  };

  const handleSelectAllGlobal = () => setSelectAllGlobal(true);

  const clearSelection = () => {
    setSelectAllGlobal(false);
    setSelectedRows(new Set());
  };

  const handleToggleProducto = async (producto) => {
    setTogglingId(producto.product_id);
    const nuevoEstado = !producto.activo_pedidosya;
    try {
      await axios.put(`${API}/pedidosya/catalogo/toggle`, {
        branch_id: selectedBranchId,
        product_id: producto.product_id,
        activo: nuevoEstado,
      });
      setProductos(prev => prev.map(p => (
        p.product_id === producto.product_id ? { ...p, activo_pedidosya: nuevoEstado } : p
      )));
      prefetchedRef.current = null;
      toast.success(nuevoEstado ? 'Producto enviado para publicar en PedidosYa' : 'Producto enviado para quitar de PedidosYa');
      return true;
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Error al actualizar el producto en PedidosYa');
      return false;
    } finally {
      setTogglingId(null);
    }
  };

  const [altaId, setAltaId] = useState(null);
  const handleAltaProducto = async (producto) => {
    if (!producto.precio_pedidosya_alta) {
      toast.error('Primero configurá el precio de PedidosYa con el que se va a publicar.');
      return;
    }
    setAltaId(producto.product_id);
    try {
      const res = await axios.post(`${API}/pedidosya/catalogo/alta`, {
        branch_id: selectedBranchId,
        product_id: producto.product_id,
      });
      prefetchedRef.current = null;
      toast.success(`Alta enviada a PedidosYa (función beta) — estado: ${res.data.job_status || 'en cola'}. Puede tardar en reflejarse.`);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Error al dar de alta el producto en PedidosYa');
    } finally {
      setAltaId(null);
    }
  };

  const handlePrecioProducto = async (producto, nuevoPrecio) => {
    if (!producto.existe_en_pedidosya) {
      toast.error('Este producto todavía no existe en el catálogo de PedidosYa.');
      return;
    }
    setUpdatingPrecioId(producto.product_id);
    try {
      await axios.put(`${API}/pedidosya/catalogo/precio`, {
        branch_id: selectedBranchId,
        product_id: producto.product_id,
        precio: nuevoPrecio,
      });
      const nuevoMargen = calcMargenPedidosYa(producto.precio_sucursal, nuevoPrecio);
      setProductos(prev => prev.map(p => (
        p.product_id === producto.product_id
          ? {
              ...p,
              precio_pedidosya: nuevoPrecio,
              margen_pedidosya: nuevoMargen,
              margen_pedidosya_actual: nuevoMargen,
              margen_pedidosya_desactualizado: false,
              precio_pedidosya_configurado: nuevoPrecio,
              precio_pedidosya_discrepancia: false,
            }
          : p
      )));
      prefetchedRef.current = null;
      toast.success('Precio enviado para actualizar en PedidosYa');
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Error al actualizar el precio en PedidosYa');
    } finally {
      setUpdatingPrecioId(null);
    }
  };

  const [updatingPrecioAltaId, setUpdatingPrecioAltaId] = useState(null);
  const handlePrecioAltaProducto = async (producto, nuevoPrecio) => {
    setUpdatingPrecioAltaId(producto.product_id);
    try {
      await axios.put(`${API}/pedidosya/catalogo/precio-alta`, {
        branch_id: selectedBranchId,
        product_id: producto.product_id,
        precio: nuevoPrecio,
      });
      const nuevoMargen = calcMargenPedidosYa(producto.precio_sucursal, nuevoPrecio);
      setProductos(prev => prev.map(p => (
        p.product_id === producto.product_id
          ? { ...p, precio_pedidosya_alta: nuevoPrecio, margen_pedidosya: nuevoMargen, margen_pedidosya_actual: nuevoMargen, margen_pedidosya_desactualizado: false }
          : p
      )));
      const info = productInfoRef.current.get(producto.product_id);
      productInfoRef.current.set(producto.product_id, { ...(info || {}), precio_pedidosya_alta: nuevoPrecio });
      prefetchedRef.current = null;
      toast.success('Precio de alta guardado');
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Error al guardar el precio de alta');
    } finally {
      setUpdatingPrecioAltaId(null);
    }
  };

  // Editar el margen es lo mismo que editar el precio de PedidosYa, pero despejando el precio a
  // partir del margen deseado: ambos campos quedan sincronizados porque terminan llamando al mismo
  // endpoint (precio real si el producto ya existe en PedidosYa, o el precio de alta si todavía no).
  const handleMargenProducto = (producto, nuevoMargen) => {
    if (producto.precio_sucursal == null) return;
    const nuevoPrecio = Math.round(Number(producto.precio_sucursal) * (1 + nuevoMargen / 100) * 100) / 100;
    if (producto.existe_en_pedidosya) {
      return handlePrecioProducto(producto, nuevoPrecio);
    }
    return handlePrecioAltaProducto(producto, nuevoPrecio);
  };

  const [exportingProductos, setExportingProductos] = useState(false);
  const handleExportProductos = async (aplicarATodos) => {
    if (!selectedBranchId) return;
    setExportingProductos(true);
    try {
      const params = {
        branch_id: selectedBranchId,
        format: 'xlsx',
        aplicar_a_todos: aplicarATodos,
      };
      if (!aplicarATodos) {
        params.search = search || undefined;
        params.category_id = selectedCategory || undefined;
        params.kind = selectedKind || undefined;
        params.estado = selectedEstado || undefined;
        params.en_catalogo = selectedEnCatalogo || undefined;
        params.alerta = selectedAlerta || undefined;
      }
      const response = await axios.get(`${API}/pedidosya/productos/export`, {
        params,
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'catalogo_pedidosya.xlsx');
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Catálogo exportado');
    } catch (err) {
      toast.error('Error al exportar el catálogo');
    } finally {
      setExportingProductos(false);
    }
  };

  const applyBulkPrecio = async () => {
    const valor = parseFloat(bulkPrecioValor);
    if (isNaN(valor) || valor <= 0) return;
    if (!selectAllGlobal && selectedRows.size === 0) return;

    setBulkApplying(true);
    try {
      const payload = {
        branch_id: selectedBranchId,
        tipo: bulkPrecioTipo,
        valor,
        aplicar_a_todos: selectAllGlobal,
      };
      if (selectAllGlobal) {
        payload.search = search || undefined;
        payload.category_id = selectedCategory || undefined;
        payload.kind = selectedKind || undefined;
        payload.estado = selectedEstado || undefined;
      } else {
        payload.product_ids = [...selectedRows];
      }
      const res = await axios.put(`${API}/pedidosya/catalogo/precio-bulk`, payload);
      const precioPorProducto = new Map((res.data.detalle || []).map(it => [it.product_id, it.precio]));
      setProductos(prev => prev.map(p => (
        precioPorProducto.has(p.product_id)
          ? { ...p, precio_pedidosya: precioPorProducto.get(p.product_id), precio_pedidosya_configurado: precioPorProducto.get(p.product_id), precio_pedidosya_discrepancia: false }
          : p
      )));
      const omitidos = res.data.omitidos?.length || 0;
      prefetchedRef.current = null;
      toast.success(`Precio actualizado en ${res.data.actualizados} producto(s)${omitidos ? `, ${omitidos} omitido(s)` : ''}`);
      closeBulkPrecioModal();
      clearSelection();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Error al actualizar los precios en PedidosYa');
    } finally {
      setBulkApplying(false);
    }
  };

  const [bulkAltaApplying, setBulkAltaApplying] = useState(false);
  const handleBulkAlta = async () => {
    if (!selectAllGlobal && selectedRows.size === 0) return;

    setBulkAltaApplying(true);
    try {
      const payload = {
        branch_id: selectedBranchId,
        aplicar_a_todos: selectAllGlobal,
      };
      if (selectAllGlobal) {
        payload.search = search || undefined;
        payload.category_id = selectedCategory || undefined;
        payload.kind = selectedKind || undefined;
      } else {
        payload.product_ids = [...selectedRows];
      }
      const res = await axios.post(`${API}/pedidosya/catalogo/alta-bulk`, payload);
      const omitidos = res.data.omitidos?.length || 0;
      prefetchedRef.current = null;
      toast.success(`${res.data.actualizados} producto(s) enviado(s) para dar de alta en PedidosYa (función beta)${omitidos ? `, ${omitidos} omitido(s)` : ''} — estado: ${res.data.job_status || 'en cola'}`);
      clearSelection();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Error al dar de alta los productos en PedidosYa');
    } finally {
      setBulkAltaApplying(false);
    }
  };

  const handleBulkQuitar = async () => {
    if (!selectAllGlobal && selectedRows.size === 0) return false;

    setBulkTogglingOff(true);
    try {
      const payload = {
        branch_id: selectedBranchId,
        activo: false,
        aplicar_a_todos: selectAllGlobal,
      };
      if (selectAllGlobal) {
        payload.search = search || undefined;
        payload.category_id = selectedCategory || undefined;
        payload.kind = selectedKind || undefined;
        payload.estado = selectedEstado || undefined;
      } else {
        payload.product_ids = [...selectedRows];
      }
      const res = await axios.put(`${API}/pedidosya/catalogo/toggle-bulk`, payload);
      const quitados = new Set((res.data.detalle || []).map(it => it.product_id));
      setProductos(prev => prev.map(p => (
        quitados.has(p.product_id) ? { ...p, activo_pedidosya: false } : p
      )));
      const omitidos = res.data.omitidos?.length || 0;
      prefetchedRef.current = null;
      toast.success(`${res.data.actualizados} producto(s) enviado(s) para quitar de PedidosYa${omitidos ? `, ${omitidos} omitido(s)` : ''}`);
      clearSelection();
      return true;
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Error al quitar los productos de PedidosYa');
      return false;
    } finally {
      setBulkTogglingOff(false);
    }
  };

  const handleRequestQuitarRow = (producto) => setQuitarTarget(producto);
  const handleRequestQuitarBulk = () => setQuitarTarget('bulk');
  const handleConfirmQuitar = async () => {
    if (!quitarTarget) return;
    const ok = quitarTarget === 'bulk'
      ? await handleBulkQuitar()
      : await handleToggleProducto(quitarTarget);
    if (ok) closeQuitarModal();
  };
  const quitarConfirmLoading = quitarTarget === 'bulk'
    ? bulkTogglingOff
    : (quitarTarget ? togglingId === quitarTarget.product_id : false);

  // Las acciones masivas "Dar de alta" y "Quitar" solo se muestran cuando TODOS los
  // seleccionados comparten el mismo estado elegible; con una selección mixta se ocultan ambas.
  let bulkMostrarAlta = false;
  let bulkMostrarQuitar = false;
  if (selectAllGlobal) {
    bulkMostrarQuitar = selectedEstado === 'publicado';
    bulkMostrarAlta = false; // "no_publicado"/"todos" puede incluir productos existentes pero inactivos
  } else if (selectedRows.size > 0) {
    let hayNoExistente = false;
    let hayNoExistenteSinPrecio = false;
    let hayActivo = false;
    let hayExistenteInactivo = false;
    let hayDesconocido = false;
    selectedRows.forEach(id => {
      const info = productInfoRef.current.get(id);
      if (!info) { hayDesconocido = true; return; }
      if (!info.existe_en_pedidosya) {
        hayNoExistente = true;
        if (!info.precio_pedidosya_alta) hayNoExistenteSinPrecio = true;
      } else if (info.activo_pedidosya) hayActivo = true;
      else hayExistenteInactivo = true;
    });
    bulkMostrarAlta = hayNoExistente && !hayNoExistenteSinPrecio && !hayActivo && !hayExistenteInactivo && !hayDesconocido;
    bulkMostrarQuitar = hayActivo && !hayNoExistente && !hayExistenteInactivo && !hayDesconocido;
  }

  return (
    <PedidosYaView
      configInfo={configInfo}
      appConfig={appConfig}
      selectedBranchId={selectedBranchId}
      setSelectedBranchId={setSelectedBranchId}
      productos={sortedProductos}
      sortConfig={sortConfig}
      requestSort={requestSort}
      loadingProductos={loadingProductos}
      prefetchingNext={prefetchingNext}
      productosError={productosError}
      search={search}
      setSearch={handleSearchChange}
      selectedCategory={selectedCategory}
      setSelectedCategory={setSelectedCategory}
      selectedKind={selectedKind}
      setSelectedKind={setSelectedKind}
      selectedEstado={selectedEstado}
      setSelectedEstado={setSelectedEstado}
      selectedEnCatalogo={selectedEnCatalogo}
      setSelectedEnCatalogo={setSelectedEnCatalogo}
      selectedAlerta={selectedAlerta}
      setSelectedAlerta={setSelectedAlerta}
      page={page}
      setPage={setPage}
      totalPages={totalPages}
      total={total}
      perPage={perPage}
      preciosActualizadoEn={preciosActualizadoEn}
      refrescandoPrecios={refrescandoPrecios}
      onRefrescarPrecios={handleRefrescarPrecios}
      togglingId={togglingId}
      onToggleProducto={handleToggleProducto}
      updatingPrecioId={updatingPrecioId}
      onUpdatePrecioPedidosYa={handlePrecioProducto}
      updatingPrecioAltaId={updatingPrecioAltaId}
      onUpdatePrecioAlta={handlePrecioAltaProducto}
      onUpdateMargen={handleMargenProducto}
      exportingProductos={exportingProductos}
      onExportProductos={handleExportProductos}
      categories={categories}
      selectedRows={selectedRows}
      selectAllGlobal={selectAllGlobal}
      onToggleRowSelection={toggleRowSelection}
      onToggleSelectAll={toggleSelectAll}
      onSelectAllGlobal={handleSelectAllGlobal}
      onClearSelection={clearSelection}
      showBulkPrecioModal={showBulkPrecioModal}
      onSetShowBulkPrecioModal={setShowBulkPrecioModal}
      bulkPrecioTipo={bulkPrecioTipo}
      onSetBulkPrecioTipo={setBulkPrecioTipo}
      bulkPrecioValor={bulkPrecioValor}
      onSetBulkPrecioValor={setBulkPrecioValor}
      bulkApplying={bulkApplying}
      bulkPrecioModalClosing={bulkPrecioModalClosing}
      onCloseBulkPrecioModal={closeBulkPrecioModal}
      onApplyBulkPrecio={applyBulkPrecio}
      bulkTogglingOff={bulkTogglingOff}
      onRequestBulkQuitar={handleRequestQuitarBulk}
      bulkMostrarAlta={bulkMostrarAlta}
      bulkMostrarQuitar={bulkMostrarQuitar}
      altaId={altaId}
      onAltaProducto={handleAltaProducto}
      bulkAltaApplying={bulkAltaApplying}
      onBulkAlta={handleBulkAlta}
      onRequestQuitar={handleRequestQuitarRow}
      quitarTarget={quitarTarget}
      quitarModalClosing={quitarModalClosing}
      onCloseQuitarModal={closeQuitarModal}
      onConfirmQuitar={handleConfirmQuitar}
      quitarConfirmLoading={quitarConfirmLoading}
      showSinCoincidenciaModal={showSinCoincidenciaModal}
      sinCoincidenciaModalClosing={sinCoincidenciaModalClosing}
      onOpenSinCoincidencia={handleOpenSinCoincidencia}
      onCloseSinCoincidenciaModal={closeSinCoincidenciaModal}
      loadingSinCoincidencia={loadingSinCoincidencia}
      sinCoincidenciaError={sinCoincidenciaError}
      sinCoincidenciaItems={sinCoincidenciaItems}
      sinCoincidenciaTotalRemoto={sinCoincidenciaTotalRemoto}
      sinCoincidenciaPage={sinCoincidenciaPage}
      sinCoincidenciaTotal={sinCoincidenciaTotal}
      sinCoincidenciaTotalPages={sinCoincidenciaTotalPages}
      sinCoincidenciaPerPage={SIN_COINCIDENCIA_PER_PAGE}
      onChangeSinCoincidenciaPage={fetchSinCoincidencia}
      sinCoincidenciaSearch={sinCoincidenciaSearch}
      onChangeSinCoincidenciaSearch={handleSinCoincidenciaSearchChange}
      sinCoincidenciaSelectedRows={sinCoincidenciaSelectedRows}
      sinCoincidenciaSelectAllGlobal={sinCoincidenciaSelectAllGlobal}
      onToggleSinCoincidenciaRowSelection={toggleSinCoincidenciaRowSelection}
      onToggleSinCoincidenciaSelectAll={toggleSinCoincidenciaSelectAll}
      onSelectAllSinCoincidenciaGlobal={handleSinCoincidenciaSelectAllGlobal}
      onClearSinCoincidenciaSelection={clearSinCoincidenciaSelection}
    />
  );
};

export default PedidosYa;
