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
  const [activeTab, setActiveTab] = useState('productos');

  // ─── Configuración ───
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [configInfo, setConfigInfo] = useState(null);
  const [form, setForm] = useState({
    chain_id: '',
    environment: 'production',
    client_id: '',
    client_secret: '',
    webhook_secret: '',
    vendors: [],
  });
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    axios.get(`${API}/categories`).then(res => setCategories(res.data)).catch(() => {});
  }, []);

  const fetchConfig = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const res = await axios.get(`${API}/pedidosya/config`);
      setConfigInfo(res.data);
      setForm(prev => ({
        ...prev,
        chain_id: res.data.chain_id || '',
        environment: res.data.environment || 'production',
        client_id: res.data.client_id || '',
        client_secret: '',
        webhook_secret: '',
        vendors: res.data.vendors || [],
      }));
      setSelectedBranchId(prevBranch => prevBranch || (res.data.sucursales?.[0]?.id || ''));
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Error al cargar la configuración de PedidosYa');
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  useEffect(() => { fetchConfig(); }, [fetchConfig]);

  const updateForm = (field, value) => setForm(prev => ({ ...prev, [field]: value }));

  const updateVendorRow = (branchId, vendorId) => {
    setForm(prev => {
      const exists = prev.vendors.some(v => v.branch_id === branchId);
      const vendors = exists
        ? prev.vendors.map(v => (v.branch_id === branchId ? { ...v, vendor_id: vendorId } : v))
        : [...prev.vendors, { branch_id: branchId, vendor_id: vendorId }];
      return { ...prev, vendors };
    });
  };

  const handleSaveConfig = async () => {
    if (!form.chain_id.trim()) { toast.error('Ingresá el Chain ID'); return; }
    if (!form.client_id.trim()) { toast.error('Ingresá el Client ID'); return; }
    setSaving(true);
    try {
      const payload = {
        chain_id: form.chain_id.trim(),
        environment: form.environment,
        client_id: form.client_id.trim(),
        vendors: form.vendors.filter(v => v.vendor_id && v.vendor_id.trim()),
      };
      if (form.client_secret) payload.client_secret = form.client_secret;
      if (form.webhook_secret) payload.webhook_secret = form.webhook_secret;
      await axios.put(`${API}/pedidosya/config`, payload);
      toast.success('Configuración guardada');
      await fetchConfig();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Error al guardar la configuración');
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await axios.post(`${API}/pedidosya/test`);
      setTestResult({ ok: true, mensaje: res.data.mensaje });
    } catch (err) {
      setTestResult({ ok: false, mensaje: err.response?.data?.detail || 'Error de conexión' });
    } finally {
      setTesting(false);
    }
  };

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
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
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

  const buildPageCacheKey = (branchId, pageNum, searchVal, categoryId, kindVal, estadoVal, enCatalogoVal) =>
    JSON.stringify([branchId, pageNum, searchVal || '', categoryId || '', kindVal || '', estadoVal || '', enCatalogoVal || '']);

  const fetchPedidosYaPageData = useCallback(async (branchId, pageNum, searchVal, categoryId, kindVal, estadoVal, enCatalogoVal) => {
    const res = await axios.get(`${API}/pedidosya/productos`, {
      params: {
        branch_id: branchId, page: pageNum, per_page: perPage,
        search: searchVal || undefined,
        category_id: categoryId || undefined,
        kind: kindVal || undefined,
        estado: estadoVal || undefined,
        en_catalogo: enCatalogoVal || undefined,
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
  }, []);

  // Prefetch en 2do plano de la página siguiente. Guarda a lo sumo una, pisando cualquier otra pendiente.
  const prefetchNextPage = useCallback((branchId, currentPage, totalPagesVal, searchVal, categoryId, kindVal, estadoVal, enCatalogoVal) => {
    const nextPage = currentPage + 1;
    if (nextPage > totalPagesVal) return;
    const key = buildPageCacheKey(branchId, nextPage, searchVal, categoryId, kindVal, estadoVal, enCatalogoVal);
    if ((prefetchedRef.current && prefetchedRef.current.key === key) || prefetchInFlightKeyRef.current === key) return;
    prefetchInFlightKeyRef.current = key;
    setPrefetchingNext(true);
    fetchPedidosYaPageData(branchId, nextPage, searchVal, categoryId, kindVal, estadoVal, enCatalogoVal)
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
    const cacheKey = buildPageCacheKey(selectedBranchId, page, search, selectedCategory, selectedKind, selectedEstado, selectedEnCatalogo);
    const prefetched = prefetchedRef.current && prefetchedRef.current.key === cacheKey ? prefetchedRef.current.data : null;
    // Se consume una sola vez: si no es lo que pedimos, o si la usamos, se descarta igual (nunca se acumula).
    prefetchedRef.current = null;
    if (prefetched) {
      setProductosError(null);
      applyProductosData(prefetched);
      prefetchNextPage(selectedBranchId, page, prefetched.total_pages, search, selectedCategory, selectedKind, selectedEstado, selectedEnCatalogo);
      return;
    }
    setLoadingProductos(true);
    setProductosError(null);
    try {
      const data = await fetchPedidosYaPageData(selectedBranchId, page, search, selectedCategory, selectedKind, selectedEstado, selectedEnCatalogo);
      // Si mientras esperábamos ya se disparó una petición más nueva (otra página/filtro), descartamos esta.
      if (requestIdRef.current !== requestId) return;
      applyProductosData(data);
      if (data.total === 0 && search.trim() && selectedEstado) {
        setSelectedEstado('');
      }
      prefetchNextPage(selectedBranchId, page, data.total_pages, search, selectedCategory, selectedKind, selectedEstado, selectedEnCatalogo);
    } catch (err) {
      if (requestIdRef.current !== requestId) return;
      setProductos([]);
      setProductosError(err.response?.data?.detail || 'Error al cargar los productos');
    } finally {
      if (requestIdRef.current === requestId) setLoadingProductos(false);
    }
  }, [selectedBranchId, page, search, selectedCategory, selectedKind, selectedEstado, selectedEnCatalogo, applyProductosData, fetchPedidosYaPageData, prefetchNextPage]);

  useEffect(() => {
    if (activeTab === 'productos') fetchProductos();
  }, [activeTab, fetchProductos]);

  useEffect(() => { setPage(1); }, [selectedBranchId, search, selectedCategory, selectedKind, selectedEstado, selectedEnCatalogo]);
  // La selección manual (selectedRows) se acumula entre páginas y filtros, como en Gestión de Productos.
  // Solo se resetea al cambiar de sucursal (el set de productos/precios es otro) o al limpiarla a mano.
  useEffect(() => { setSelectedRows(new Set()); setSelectAllGlobal(false); }, [selectedBranchId]);
  // selectAllGlobal está atado al filtro actual: si cambian los filtros, "todos" deja de tener sentido.
  useEffect(() => { setSelectAllGlobal(false); }, [search, selectedCategory, selectedKind, selectedEstado, selectedEnCatalogo]);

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
        p.product_id === producto.product_id ? { ...p, precio_pedidosya: nuevoPrecio, margen_pedidosya: nuevoMargen } : p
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
        p.product_id === producto.product_id ? { ...p, precio_pedidosya_alta: nuevoPrecio, margen_pedidosya: nuevoMargen } : p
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
        precioPorProducto.has(p.product_id) ? { ...p, precio_pedidosya: precioPorProducto.get(p.product_id) } : p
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
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      loadingConfig={loadingConfig}
      configInfo={configInfo}
      form={form}
      updateForm={updateForm}
      updateVendorRow={updateVendorRow}
      saving={saving}
      onSaveConfig={handleSaveConfig}
      testing={testing}
      testResult={testResult}
      onTestConnection={handleTestConnection}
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
      page={page}
      setPage={setPage}
      totalPages={totalPages}
      total={total}
      perPage={perPage}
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
    />
  );
};

export default PedidosYa;
