import React, { useState, useEffect, useRef, useCallback, useContext } from 'react';
import useModalClose from '../../useModalClose';
import axios from 'axios';
import useDistribuirCompra from './useDistribuirCompra';
import { API, AuthContext } from '../../App';
import { useSortableData } from '../../hooks/useSortableData';
import { parseApiDate } from '../../lib/utils';
import { toast } from 'sonner';
import ComprasView from './ComprasView';

const emptyItem = {
  descripcion: '',
  cantidad: '',
  precio_unitario: '',
  subtotal: 0,
  product_id: null,
  precio_actual: null,
  margen_actual: null,
  costo_actual: null,
  actualizar_precio: true,
};

const emptyCompraForm = {
  sucursal_id: '',
  proveedor_id: '',
  numero_factura: '',
  fecha: new Date().toISOString().slice(0, 10),
  items: [{ ...emptyItem }],
  subtotal: 0,
  impuestos: '',
  total: 0,
  notas: ''
};

const emptyProveedorForm = {
  nombre: '',
  ruc_cuit: '',
  email: '',
  telefono: '',
  direccion: ''
};

const Compras = () => {
  const { modulosActivos } = useContext(AuthContext);
  const pedidosyaEnabled = modulosActivos.length === 0 || modulosActivos.includes('pedidosya');
  const [activeTab, setActiveTab] = useState('facturas');

  // Compras state
  const [compras, setCompras] = useState([]);
  const [totalCompras, setTotalCompras] = useState(0);
  const [totalComprasPages, setTotalComprasPages] = useState(1);
  const [loadingCompras, setLoadingCompras] = useState(true);
  const [showCompraModal, setShowCompraModal] = useState(false);
  const [editingCompra, setEditingCompra] = useState(null);
  const [compraForm, setCompraForm] = useState(emptyCompraForm);
  const [searchCompra, setSearchCompra] = useState('');

  // Branches & products for autocomplete
  const [branches, setBranches] = useState([]);
  const [categories, setCategories] = useState([]);
  const [branchProducts, setBranchProducts] = useState([]);
  const [globalProducts, setGlobalProducts] = useState([]);
  const [openAutocompleteIndex, setOpenAutocompleteIndex] = useState(null);
  const [autocompleteHighlight, setAutocompleteHighlight] = useState(-1);
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0, width: 240 });
  const descInputRefs = useRef({});
  const cantidadInputRefs = useRef({});
  const costoInputRefs = useRef({});

  // Config
  const [autoUpdatePrices, setAutoUpdatePrices] = useState(true);
  const [comprasConfig, setComprasConfig] = useState({});

  // Remito modal
  const [remitoModal, setRemitoModal] = useState(null); // compra object


  // Delete confirmation modal
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Nuevo producto modal (desde autocomplete de compras)
  const [showNuevoProductoModal, setShowNuevoProductoModal] = useState(false);
  const [nuevoProductoPendingIndex, setNuevoProductoPendingIndex] = useState(null);
  const [nuevoProductoInitialNombre, setNuevoProductoInitialNombre] = useState('');
  const [newlyCreatedIndices, setNewlyCreatedIndices] = useState(new Set());

  // Proveedores state
  const [proveedores, setProveedores] = useState([]);
  const [loadingProveedores, setLoadingProveedores] = useState(true);
  const [showProveedorModal, setShowProveedorModal] = useState(false);
  const [editingProveedor, setEditingProveedor] = useState(null);
  const [proveedorForm, setProveedorForm] = useState(emptyProveedorForm);
  const [searchProveedor, setSearchProveedor] = useState('');
  const [currentComprasPage, setCurrentComprasPage] = useState(1);
  const [currentProveedoresPage, setCurrentProveedoresPage] = useState(1);
  const [dateFilter, setDateFilter] = useState('all');
  const [customDateFrom, setCustomDateFrom] = useState('');
  const [customDateTo, setCustomDateTo] = useState('');
  const [debouncedSearchCompra, setDebouncedSearchCompra] = useState('');

  const resetComprasFilters = () => {
    setSearchCompra('');
    setDateFilter('all');
    setCustomDateFrom('');
    setCustomDateTo('');
  };

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearchCompra(searchCompra.trim()), 400);
    return () => clearTimeout(t);
  }, [searchCompra]);

  useEffect(() => { setCurrentProveedoresPage(1); }, [searchProveedor]);
  useEffect(() => { setCurrentComprasPage(1); }, [dateFilter, customDateFrom, customDateTo, debouncedSearchCompra]);
  useEffect(() => {
    fetchCompras();
  }, [dateFilter, customDateFrom, customDateTo, debouncedSearchCompra, currentComprasPage]);

  useEffect(() => {
    fetchProveedores();
    fetchBranches();
    fetchGlobalProducts();
    axios.get(`${API}/config`).then(res => {
      setAutoUpdatePrices(res.data.auto_update_prices ?? true);
      setComprasConfig(res.data);
    }).catch(() => {});
    axios.get(`${API}/categories`).then(res => setCategories(res.data)).catch(() => {});
  }, []);

  // ── Branches ─────────────────────────────────────────────────────────────────

  const fetchGlobalProducts = async () => {
    try {
      const res = await axios.get(`${API}/products`, { params: { per_page: 5000 } });
      const items = res.data.items || [];
      setGlobalProducts(items.map(p => ({
        product_id: p.id,
        nombre: p.nombre,
        codigo_barras: p.codigo_barras || null,
        sku: p.sku || null,
        precio_sucursal: null,
        precio_global: p.precio,
        margen_sucursal: null,
        costo_sucursal: null,
        categoria_id: p.categoria_id || null,
        imagen_pedidosya: p.imagen_pedidosya || null,
      })));
    } catch {}
  };

  const fetchBranches = async () => {
    try {
      const res = await axios.get(`${API}/branches`);
      setBranches(res.data);
    } catch {
      // branches might not be accessible to all roles
    }
  };

  const fetchBranchProducts = async (branchId) => {
    if (!branchId) { setBranchProducts([]); return []; }
    try {
      const res = await axios.get(`${API}/branches/${branchId}/products`, { params: { all: true } });
      const items = Array.isArray(res.data) ? res.data : (res.data.items || []);
      const activos = items.filter(p => p.activo_sucursal !== false);
      setBranchProducts(activos);
      if (activos.length === 0) {
        toast.info('Esta sucursal no tiene productos activos cargados');
      }
      return activos;
    } catch (err) {
      setBranchProducts([]);
      toast.error(err.response?.data?.detail || 'No se pudieron cargar los productos de la sucursal');
      return [];
    }
  };

  const distribuir = useDistribuirCompra({
    branches,
    productsMeta: globalProducts,
    onCompraUpdated: (updated) => setCompras(prev => prev.map(c => c.id === updated.id ? updated : c)),
  });
  const {
    modal: distribuirModal,
    form: distribuirForm,
    loading: distribuirLoading,
    closing: distribuirModalClosing,
    open: handleOpenDistribuirModal,
    closeAnim: closeDistribuirModalAnim,
    handleSucursalChange: handleSucursalDistribuirChange,
    handleOpcionChange: handleDistribuirOpcionChange,
    handleItemChange: handleDistribuirItemChange,
    handleSubmit: handleDistribuirSubmit,
    pedidosyaModal,
    pedidosyaApplying,
    pedidosyaModalClosing,
    closePedidosyaModalAnim,
    handlePedidosyaItemChange,
    handlePedidosyaItemToggle,
    handlePedidosyaToggleAll,
    handlePedidosyaSubmit,
  } = distribuir;

  const handleOpenRemitoModal = (compra) => setRemitoModal(compra);
  const closeRemitoModal = () => setRemitoModal(null);

  const handleSucursalChange = (branchId) => {
    setCompraForm(prev => ({
      ...prev,
      sucursal_id: branchId,
      items: prev.items.map(it => ({
        ...it,
        product_id: null,
        precio_actual: null,
        margen_actual: null,
        costo_actual: null
      }))
    }));
    fetchBranchProducts(branchId);
  };

  // ── Compras helpers ───────────────────────────────────────────────────────────

  const fetchCompras = async () => {
    try {
      const params = { page: currentComprasPage, per_page: COMPRAS_PER_PAGE };
      const arMidnight = (y, m, d) => new Date(Date.UTC(y, m, d, 0, 0, 0));
      const now = new Date();
      if (dateFilter === 'today') {
        params.fecha_desde = arMidnight(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
        params.fecha_hasta = arMidnight(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString();
      } else if (dateFilter === 'week') {
        params.fecha_desde = arMidnight(now.getFullYear(), now.getMonth(), now.getDate() - 6).toISOString();
        params.fecha_hasta = arMidnight(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString();
      } else if (dateFilter === 'month') {
        params.fecha_desde = arMidnight(now.getFullYear(), now.getMonth(), now.getDate() - 29).toISOString();
        params.fecha_hasta = arMidnight(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString();
      } else if (dateFilter === 'custom' && customDateFrom) {
        const [y1, m1, d1] = customDateFrom.split('-').map(Number);
        params.fecha_desde = arMidnight(y1, m1 - 1, d1).toISOString();
        if (customDateTo) {
          const [y2, m2, d2] = customDateTo.split('-').map(Number);
          params.fecha_hasta = arMidnight(y2, m2 - 1, d2 + 1).toISOString();
        }
      }
      if (debouncedSearchCompra) {
        params.search = debouncedSearchCompra;
      }
      const res = await axios.get(`${API}/compras`, { params });
      setCompras(res.data.items);
      setTotalCompras(res.data.total);
      setTotalComprasPages(res.data.total_pages);
    } catch {
      toast.error('Error al cargar las compras');
    } finally {
      setLoadingCompras(false);
    }
  };

  const fetchProveedores = async () => {
    try {
      const res = await axios.get(`${API}/proveedores`);
      setProveedores(res.data);
    } catch {
      toast.error('Error al cargar los proveedores');
    } finally {
      setLoadingProveedores(false);
    }
  };

  const recalcTotals = (items, impuestos) => {
    const subtotal = items.reduce((sum, it) => sum + (parseFloat(it.subtotal) || 0), 0);
    const imp = parseFloat(impuestos) || 0;
    return { subtotal, total: subtotal + imp };
  };

  const handleItemChange = (index, field, value) => {
    const updatedItems = [...compraForm.items];
    updatedItems[index] = { ...updatedItems[index], [field]: value };
    if (field === 'cantidad' || field === 'precio_unitario') {
      const qty = parseFloat(field === 'cantidad' ? value : updatedItems[index].cantidad) || 0;
      const price = parseFloat(field === 'precio_unitario' ? value : updatedItems[index].precio_unitario) || 0;
      updatedItems[index].subtotal = parseFloat((qty * price).toFixed(2));
    }
    // Clear product link if description is changed manually
    if (field === 'descripcion') {
      setAutocompleteHighlight(-1);
      updatedItems[index].product_id = null;
      updatedItems[index].precio_actual = null;
      updatedItems[index].margen_actual = null;
      updatedItems[index].costo_actual = null;
    }
    const { subtotal, total } = recalcTotals(updatedItems, compraForm.impuestos);
    setCompraForm(prev => ({ ...prev, items: updatedItems, subtotal, total }));
  };

  const handleSelectProduct = (index, product) => {
    const updatedItems = [...compraForm.items];
    const precio = product.precio_sucursal ?? product.precio_global ?? 0;
    const costoConocido = product.costo_sucursal ?? (precio > 0 && product.margen_sucursal != null
      ? parseFloat((precio / (1 + product.margen_sucursal / 100)).toFixed(2))
      : null);
    updatedItems[index] = {
      ...updatedItems[index],
      descripcion: product.nombre,
      product_id: product.product_id,
      precio_actual: precio,
      margen_actual: product.margen_sucursal ?? null,
      costo_actual: costoConocido,
      precio_unitario: costoConocido != null && costoConocido > 0
        ? String(costoConocido)
        : updatedItems[index].precio_unitario,
      actualizar_precio: autoUpdatePrices,
    };
    const qty = parseFloat(updatedItems[index].cantidad) || 0;
    const price = parseFloat(updatedItems[index].precio_unitario) || 0;
    updatedItems[index].subtotal = parseFloat((qty * price).toFixed(2));
    const { subtotal, total } = recalcTotals(updatedItems, compraForm.impuestos);
    setCompraForm(prev => ({ ...prev, items: updatedItems, subtotal, total }));
    setOpenAutocompleteIndex(null);
    setTimeout(() => {
      const el = cantidadInputRefs.current[index];
      if (el) { el.focus(); el.select(); }
    }, 0);
  };

  const addItem = () => {
    setCompraForm(prev => ({
      ...prev,
      items: [...prev.items, { ...emptyItem }]
    }));
  };

  const removeItem = (index) => {
    const updatedItems = compraForm.items.filter((_, i) => i !== index);
    const { subtotal, total } = recalcTotals(updatedItems, compraForm.impuestos);
    setCompraForm(prev => ({ ...prev, items: updatedItems, subtotal, total }));
  };

  const handleImpuestosChange = (value) => {
    const { subtotal, total } = recalcTotals(compraForm.items, value);
    setCompraForm(prev => ({ ...prev, impuestos: value, subtotal, total }));
  };

  const openCompraModal = async (compra = null) => {
    if (compra) {
      setCompraForm({
        sucursal_id: compra.sucursal_id || '',
        proveedor_id: compra.proveedor_id || '',
        numero_factura: compra.numero_factura,
        fecha: compra.fecha ? compra.fecha.slice(0, 10) : new Date().toISOString().slice(0, 10),
        items: compra.items.length > 0
          ? compra.items.map(it => ({ ...emptyItem, ...it }))
          : [{ ...emptyItem }],
        subtotal: compra.subtotal,
        impuestos: compra.impuestos?.toString() || '',
        total: compra.total,
        notas: compra.notas || ''
      });
      if (compra.sucursal_id) {
        const bps = await fetchBranchProducts(compra.sucursal_id);
        if (bps.length > 0) {
          setCompraForm(prev => ({
            ...prev,
            items: prev.items.map(it => {
              if (!it.product_id) return it;
              const bp = bps.find(p => p.product_id === it.product_id);
              const precio = bp ? (bp.precio_sucursal ?? bp.precio_global ?? null) : null;
              const margen = bp ? (bp.margen_sucursal ?? null) : null;
              // Prefer costo_anterior stored at registration time; fallback to bp or derivation
              const costo = it.costo_anterior
                ?? bp?.costo_sucursal
                ?? (precio != null && margen != null
                  ? parseFloat((precio / (1 + margen / 100)).toFixed(2))
                  : null);
              return {
                ...it,
                precio_actual: precio,
                margen_actual: margen,
                costo_actual: costo,
                actualizar_precio: autoUpdatePrices,
              };
            })
          }));
        }
      }
      setEditingCompra(compra);
    } else {
      const autoSucursal = branches.length === 1 ? branches[0].id : '';
      setCompraForm({ ...emptyCompraForm, sucursal_id: autoSucursal });
      if (autoSucursal) {
        fetchBranchProducts(autoSucursal);
      } else {
        setBranchProducts([]);
      }
      setEditingCompra(null);
    }
    setShowCompraModal(true);
  };

  const closeCompraModal = () => {
    setShowCompraModal(false);
    setEditingCompra(null);
    setCompraForm(emptyCompraForm);
    setBranchProducts([]);
    setOpenAutocompleteIndex(null);
    setNewlyCreatedIndices(new Set());
  };

  const buildPayload = () => {
    const itemsValidos = compraForm.items.filter(it => it.descripcion.trim());
    return {
      sucursal_id: compraForm.sucursal_id || null,
      proveedor_id: compraForm.proveedor_id || null,
      numero_factura: compraForm.numero_factura.trim(),
      fecha: new Date(compraForm.fecha).toISOString(),
      items: itemsValidos.map(it => {
        const costoNuevo = parseFloat(it.precio_unitario) || 0;
        const willUpdate = (it.actualizar_precio ?? autoUpdatePrices) && !!it.product_id && costoNuevo > 0 && it.margen_actual != null;
        const nuevoPrecio = willUpdate
          ? Math.ceil(costoNuevo * (1 + it.margen_actual / 100) / 100) * 100
          : null;
        return {
          descripcion: it.descripcion,
          cantidad: parseFloat(it.cantidad) || 0,
          precio_unitario: costoNuevo,
          subtotal: parseFloat(it.subtotal) || 0,
          product_id: it.product_id || null,
          actualizar_precio: willUpdate,
          nuevo_precio: nuevoPrecio,
          nuevo_margen: willUpdate ? it.margen_actual : null,
        };
      }),
      subtotal: compraForm.subtotal,
      impuestos: parseFloat(compraForm.impuestos) || 0,
      total: compraForm.total,
      notas: compraForm.notas || null
    };
  };

  const submitCompra = async (payload) => {
    try {
      if (editingCompra) {
        await axios.put(`${API}/compras/${editingCompra.id}`, payload);
        toast.success('Factura actualizada');
      } else {
        await axios.post(`${API}/compras`, payload);
        toast.success('Factura registrada');
      }
      fetchCompras();
      closeCompraModalAnim();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Error al guardar la factura');
    }
  };

  const handleCompraSubmit = async (e) => {
    e.preventDefault();
    await submitCompra(buildPayload());
  };

  const handleDeleteCompra = (compra) => {
    setDeleteTarget(compra);
    setShowDeleteModal(true);
  };

  const closeDeleteModal = () => {
    setShowDeleteModal(false);
    setDeleteTarget(null);
  };

  const openNuevoProductoModal = (itemIndex, nombre = '') => {
    setNuevoProductoPendingIndex(itemIndex);
    setNuevoProductoInitialNombre(nombre);
    setShowNuevoProductoModal(true);
    setOpenAutocompleteIndex(null);
  };

  const closeNuevoProductoModal = () => {
    setShowNuevoProductoModal(false);
    setNuevoProductoPendingIndex(null);
    setNuevoProductoInitialNombre('');
  };

  const handleNuevoProductoCreated = (createdProduct, branchPricing = {}) => {
    fetchGlobalProducts();
    if (nuevoProductoPendingIndex !== null) {
      // Usar el precio de la sucursal seleccionada en el form, o la primera sucursal activa
      const currentBranchId = compraForm.sucursal_id;
      const bp = (currentBranchId && branchPricing[currentBranchId]?.activo)
        ? branchPricing[currentBranchId]
        : Object.values(branchPricing).find(b => b.activo);

      const productForSelect = {
        product_id: createdProduct.id,
        nombre: createdProduct.nombre,
        codigo_barras: createdProduct.codigo_barras || null,
        precio_sucursal: bp ? (parseFloat(bp.precio) || null) : null,
        precio_global: createdProduct.precio || 0,
        margen_sucursal: bp && bp.margen !== '' ? parseFloat(bp.margen) : null,
        costo_sucursal: bp ? (parseFloat(bp.costo) || null) : null,
      };
      handleSelectProduct(nuevoProductoPendingIndex, productForSelect);
      setNewlyCreatedIndices(prev => new Set([...prev, nuevoProductoPendingIndex]));
    }
    closeNuevoProductoModal();
  };

  const confirmDeleteCompra = async () => {
    if (!deleteTarget) return;
    closeDeleteModalAnim();
    try {
      await axios.delete(`${API}/compras/${deleteTarget.id}`);
      toast.success('Factura eliminada');
      fetchCompras();
    } catch {
      toast.error('Error al eliminar la factura');
    }
  };

  // ── Autocomplete ──────────────────────────────────────────────────────────────

  const getAutocompleteOptions = useCallback((query) => {
    if (!query || query.length < 1) return [];
    const q = query.toLowerCase();
    const bpByProductId = new Map(branchProducts.map(bp => [bp.product_id, bp]));
    return globalProducts
      .filter(p =>
        p.nombre.toLowerCase().includes(q) ||
        (p.codigo_barras && p.codigo_barras.includes(q))
      )
      .slice(0, 10)
      .map(p => ({
        ...p,
        activo_pedidosya: bpByProductId.get(p.product_id)?.activo_pedidosya ?? null,
      }));
  }, [globalProducts, branchProducts]);

  const handleDescriptionFocus = (idx, e) => {
    const rect = e.target.getBoundingClientRect();
    setDropdownPos({
      top: rect.bottom + window.scrollY + 2,
      left: rect.left + window.scrollX,
      width: Math.max(rect.width, 280)
    });
    setAutocompleteHighlight(-1);
    setOpenAutocompleteIndex(idx);
  };

  useEffect(() => {
    if (autocompleteHighlight < 0) return;
    const el = document.querySelector(`[data-autocomplete-item="${autocompleteHighlight}"]`);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [autocompleteHighlight]);

  const handleDescriptionKeyDown = (idx, e) => {
    const options = getAutocompleteOptions(compraForm.items[idx]?.descripcion || '');
    if (!options.length || openAutocompleteIndex !== idx) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setAutocompleteHighlight(h => Math.min(h + 1, options.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setAutocompleteHighlight(h => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (autocompleteHighlight >= 0) {
        handleSelectProduct(idx, options[autocompleteHighlight]);
        setAutocompleteHighlight(-1);
        setOpenAutocompleteIndex(null);
      } else if (options.length === 1) {
        // Resultado único (típico al escanear con pistola de códigos, que dispara
        // Enter automáticamente): cargar el producto sin requerir selección manual.
        handleSelectProduct(idx, options[0]);
        setAutocompleteHighlight(-1);
        setOpenAutocompleteIndex(null);
      }
    } else if (e.key === 'Escape') {
      setOpenAutocompleteIndex(null);
      setAutocompleteHighlight(-1);
    }
  };

  const handleCantidadKeyDown = (idx, e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const el = costoInputRefs.current[idx];
      if (el) { el.focus(); el.select(); }
    }
  };

  const handleCostoKeyDown = (idx, e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const item = compraForm.items[idx];
      const isComplete = item.descripcion?.trim() && parseFloat(item.cantidad) > 0 && parseFloat(item.precio_unitario) > 0;
      if (isComplete) {
        const newIdx = compraForm.items.length;
        addItem();
        setTimeout(() => {
          const el = descInputRefs.current[newIdx];
          if (el) el.focus();
        }, 50);
      }
    }
  };

  const handleToggleAllPrices = (value) => {
    setCompraForm(prev => ({
      ...prev,
      items: prev.items.map(it => ({ ...it, actualizar_precio: value }))
    }));
  };

  // ── Proveedores helpers ───────────────────────────────────────────────────────

  const openProveedorModal = (prov = null) => {
    if (prov) {
      setProveedorForm({
        nombre: prov.nombre,
        ruc_cuit: prov.ruc_cuit || '',
        email: prov.email || '',
        telefono: prov.telefono || '',
        direccion: prov.direccion || ''
      });
      setEditingProveedor(prov);
    } else {
      setProveedorForm(emptyProveedorForm);
      setEditingProveedor(null);
    }
    setShowProveedorModal(true);
  };

  const closeProveedorModal = () => {
    setShowProveedorModal(false);
    setEditingProveedor(null);
    setProveedorForm(emptyProveedorForm);
  };

  const [compraModalClosing, closeCompraModalAnim] = useModalClose(closeCompraModal);
  const [proveedorModalClosing, closeProveedorModalAnim] = useModalClose(closeProveedorModal);
  const [deleteModalClosing, closeDeleteModalAnim] = useModalClose(closeDeleteModal);
  const [remitoModalClosing, closeRemitoModalAnim] = useModalClose(closeRemitoModal);

  const handleProveedorSubmit = async (e) => {
    e.preventDefault();
    if (!proveedorForm.nombre.trim()) {
      toast.error('El nombre del proveedor es obligatorio');
      return;
    }
    const payload = {
      nombre: proveedorForm.nombre.trim(),
      ruc_cuit: proveedorForm.ruc_cuit || null,
      email: proveedorForm.email || null,
      telefono: proveedorForm.telefono || null,
      direccion: proveedorForm.direccion || null
    };
    try {
      if (editingProveedor) {
        await axios.put(`${API}/proveedores/${editingProveedor.id}`, payload);
        toast.success('Proveedor actualizado');
      } else {
        await axios.post(`${API}/proveedores`, payload);
        toast.success('Proveedor creado');
      }
      fetchProveedores();
      closeProveedorModalAnim();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Error al guardar el proveedor');
    }
  };

  const handleToggleProveedor = async (prov) => {
    try {
      await axios.put(`${API}/proveedores/${prov.id}`, { activo: !prov.activo });
      toast.success(prov.activo ? 'Proveedor desactivado' : 'Proveedor activado');
      fetchProveedores();
    } catch {
      toast.error('Error al actualizar el proveedor');
    }
  };

  // ── Filters ───────────────────────────────────────────────────────────────────
  // `compras` ya llega filtrada (búsqueda/fechas) y paginada desde el backend
  // (ver fetchCompras); acá solo ordenamos la página actual, igual que Reportes de Ventas.

  const filteredProveedores = proveedores.filter(p =>
    p.nombre.toLowerCase().includes(searchProveedor.trim().toLowerCase()) ||
    (p.ruc_cuit && p.ruc_cuit.includes(searchProveedor.trim()))
  );

  const { sortedItems: sortedCompras, sortConfig: comprasSortConfig, requestSort: comprasRequestSort } = useSortableData(compras, { key: 'created_at', direction: 'desc' }, 'desc');
  const { sortedItems: sortedProveedores, sortConfig: proveedoresSortConfig, requestSort: proveedoresRequestSort } = useSortableData(filteredProveedores);

  const COMPRAS_PER_PAGE = comprasConfig?.items_per_page || 20;

  const totalProveedoresPages = Math.ceil(sortedProveedores.length / COMPRAS_PER_PAGE);
  const paginatedProveedores = sortedProveedores.slice((currentProveedoresPage - 1) * COMPRAS_PER_PAGE, currentProveedoresPage * COMPRAS_PER_PAGE);

  const AR_TZ = 'America/Argentina/Buenos_Aires';

  const formatDate = (iso) => {
    if (!iso) return '—';
    // fecha es solo fecha (sin hora): extraer la parte "YYYY-MM-DD" sin convertir timezone
    const datePart = String(iso).slice(0, 10);
    const [year, month, day] = datePart.split('-');
    return `${day}/${month}/${year}`;
  };

  const formatTime = (iso) => {
    if (!iso) return '';
    return parseApiDate(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', timeZone: AR_TZ });
  };

  const formatMoney = (val) => {
    if (val === null || val === undefined) return '—';
    return Number(val).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  return (
    <ComprasView
      pedidosyaEnabled={pedidosyaEnabled}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      compras={compras}
      loadingCompras={loadingCompras}
      showCompraModal={showCompraModal}
      editingCompra={editingCompra}
      compraForm={compraForm}
      setCompraForm={setCompraForm}
      searchCompra={searchCompra}
      setSearchCompra={setSearchCompra}
      branches={branches}
      categories={categories}
      branchProducts={branchProducts}
      openAutocompleteIndex={openAutocompleteIndex}
      setOpenAutocompleteIndex={setOpenAutocompleteIndex}
      dropdownPos={dropdownPos}
      descInputRefs={descInputRefs}
      cantidadInputRefs={cantidadInputRefs}
      costoInputRefs={costoInputRefs}
      autoUpdatePrices={autoUpdatePrices}
      proveedores={proveedores}
      loadingProveedores={loadingProveedores}
      showProveedorModal={showProveedorModal}
      editingProveedor={editingProveedor}
      proveedorForm={proveedorForm}
      setProveedorForm={setProveedorForm}
      searchProveedor={searchProveedor}
      setSearchProveedor={setSearchProveedor}
      filteredCompras={sortedCompras}
      totalComprasItems={totalCompras}
      currentComprasPage={currentComprasPage}
      totalComprasPages={totalComprasPages}
      comprasPerPage={COMPRAS_PER_PAGE}
      onComprasPageChange={setCurrentComprasPage}
      filteredProveedores={paginatedProveedores}
      totalProveedoresItems={sortedProveedores.length}
      currentProveedoresPage={currentProveedoresPage}
      totalProveedoresPages={totalProveedoresPages}
      onProveedoresPageChange={setCurrentProveedoresPage}
      comprasSortConfig={comprasSortConfig}
      comprasRequestSort={comprasRequestSort}
      proveedoresSortConfig={proveedoresSortConfig}
      proveedoresRequestSort={proveedoresRequestSort}
      compraModalClosing={compraModalClosing}
      proveedorModalClosing={proveedorModalClosing}
      openCompraModal={openCompraModal}
      closeCompraModalAnim={closeCompraModalAnim}
      openProveedorModal={openProveedorModal}
      closeProveedorModalAnim={closeProveedorModalAnim}
      handleCompraSubmit={handleCompraSubmit}
      handleDeleteCompra={handleDeleteCompra}
      showDeleteModal={showDeleteModal}
      deleteTarget={deleteTarget}
      deleteModalClosing={deleteModalClosing}
      closeDeleteModalAnim={closeDeleteModalAnim}
      confirmDeleteCompra={confirmDeleteCompra}
      handleItemChange={handleItemChange}
      autocompleteHighlight={autocompleteHighlight}
      handleSelectProduct={handleSelectProduct}
      handleDescriptionFocus={handleDescriptionFocus}
      handleDescriptionKeyDown={handleDescriptionKeyDown}
      handleCantidadKeyDown={handleCantidadKeyDown}
      handleCostoKeyDown={handleCostoKeyDown}
      handleImpuestosChange={handleImpuestosChange}
      handleProveedorSubmit={handleProveedorSubmit}
      handleToggleProveedor={handleToggleProveedor}
      handleToggleAllPrices={handleToggleAllPrices}
      addItem={addItem}
      removeItem={removeItem}
      getAutocompleteOptions={getAutocompleteOptions}
      handleSucursalChange={handleSucursalChange}
      formatDate={formatDate}
      formatTime={formatTime}
      formatMoney={formatMoney}
      distribuirModal={distribuirModal}
      distribuirForm={distribuirForm}
      distribuirLoading={distribuirLoading}
      distribuirModalClosing={distribuirModalClosing}
      handleOpenDistribuirModal={handleOpenDistribuirModal}
      closeDistribuirModalAnim={closeDistribuirModalAnim}
      handleSucursalDistribuirChange={handleSucursalDistribuirChange}
      handleDistribuirOpcionChange={handleDistribuirOpcionChange}
      handleDistribuirItemChange={handleDistribuirItemChange}
      handleDistribuirSubmit={handleDistribuirSubmit}
      pedidosyaModal={pedidosyaModal}
      pedidosyaApplying={pedidosyaApplying}
      pedidosyaModalClosing={pedidosyaModalClosing}
      closePedidosyaModalAnim={closePedidosyaModalAnim}
      handlePedidosyaItemChange={handlePedidosyaItemChange}
      handlePedidosyaItemToggle={handlePedidosyaItemToggle}
      handlePedidosyaToggleAll={handlePedidosyaToggleAll}
      handlePedidosyaSubmit={handlePedidosyaSubmit}
      remitoModal={remitoModal}
      remitoModalClosing={remitoModalClosing}
      handleOpenRemitoModal={handleOpenRemitoModal}
      closeRemitoModalAnim={closeRemitoModalAnim}
      comprasConfig={comprasConfig}
      globalProducts={globalProducts}
      showNuevoProductoModal={showNuevoProductoModal}
      nuevoProductoInitialNombre={nuevoProductoInitialNombre}
      openNuevoProductoModal={openNuevoProductoModal}
      closeNuevoProductoModal={closeNuevoProductoModal}
      handleNuevoProductoCreated={handleNuevoProductoCreated}
      newlyCreatedIndices={newlyCreatedIndices}
      dateFilter={dateFilter}
      onSetDateFilter={setDateFilter}
      customDateFrom={customDateFrom}
      onSetCustomDateFrom={setCustomDateFrom}
      customDateTo={customDateTo}
      onSetCustomDateTo={setCustomDateTo}
      onResetFilters={resetComprasFilters}
    />
  );
};

export default Compras;
