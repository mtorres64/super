import React, { useState, useEffect, useRef, useContext } from 'react';
import axios from 'axios';
import { useLocation } from 'react-router-dom';
import { API, AuthContext } from '../../App';
import { useSortableData } from '../../hooks/useSortableData';
import useModalClose from '../../useModalClose';
import { toast } from 'sonner';
import BranchManagementView from './BranchManagementView';
import BranchLocationsModal from './BranchLocationsModal';
import DistribuirPedidosYaModal from '../Compras/DistribuirPedidosYaModal';
import usePedidosyaPriceSync from '../../hooks/usePedidosyaPriceSync';

const BranchManagement = () => {
  const location = useLocation();
  const { modulosActivos } = useContext(AuthContext);
  const tieneMultiSucursal = modulosActivos.includes('multi_sucursal');
  const pedidosyaEnabled = modulosActivos.length === 0 || modulosActivos.includes('pedidosya');
  const [pedidosyaVendorBranchIds, setPedidosyaVendorBranchIds] = useState(new Set());
  const {
    pedidosyaModal, pedidosyaApplying, pedidosyaModalClosing,
    checkPedidosyaSugerencias, closePedidosyaModalAnim,
    handlePedidosyaItemChange, handlePedidosyaItemToggle, handlePedidosyaToggleAll, handlePedidosyaSubmit,
  } = usePedidosyaPriceSync();
  const [branches, setBranches] = useState([]);
  const [users, setUsers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedBranch, setSelectedBranch] = useState(null);
  const [branchLocations, setBranchLocations] = useState([]);
  const [showLocationsModal, setShowLocationsModal] = useState(false);
  const [branchProducts, setBranchProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingBranch, setEditingBranch] = useState(null);
  const [pendingChanges, setPendingChanges] = useState({});
  const [savingChanges, setSavingChanges] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [exportingBranch, setExportingBranch] = useState(false);
  const [selectedRows, setSelectedRows] = useState(new Set());
  const [selectAllGlobal, setSelectAllGlobal] = useState(false);
  const [showBulkMargenModal, setShowBulkMargenModal] = useState(false);
  const [bulkMargenTipo, setBulkMargenTipo] = useState('establecer');
  const [bulkMargenValor, setBulkMargenValor] = useState('');
  const [showBulkStockMinModal, setShowBulkStockMinModal] = useState(false);
  const [bulkStockMinTipo, setBulkStockMinTipo] = useState('establecer');
  const [bulkStockMinValor, setBulkStockMinValor] = useState('');
  const [showBulkStockModal, setShowBulkStockModal] = useState(false);
  const [bulkStockTipo, setBulkStockTipo] = useState('establecer');
  const [bulkStockValor, setBulkStockValor] = useState('');
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [config, setConfig] = useState(null);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const searchTimerRef = useRef(null);
  const prevBranchRef = useRef(null);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedKind, setSelectedKind] = useState('');
  const [selectedActivo, setSelectedActivo] = useState('');
  const [branchProductsCache, setBranchProductsCache] = useState({});
  const [showBranchImportModal, setShowBranchImportModal] = useState(false);
  const [branchImportFile, setBranchImportFile] = useState(null);
  const [branchImportLoading, setBranchImportLoading] = useState(false);
  const [branchImportProgress, setBranchImportProgress] = useState(0);
  const [branchImportResult, setBranchImportResult] = useState(null);
  const [branchTemplateLoading, setBranchTemplateLoading] = useState(false);
  const [listaCompleta, setListaCompleta] = useState(false);
  const branchImportFileRef = useRef(null);
  const [totalActivosSucursal, setTotalActivosSucursal] = useState(null);
  const [totalTodosSucursal, setTotalTodosSucursal] = useState(null);
  const [labelProductos, setLabelProductos] = useState(null);

  const [formData, setFormData] = useState({
    nombre: '',
    direccion: '',
    telefono: '',
    margen_ajuste: ''
  });

  useEffect(() => {
    if (!selectedBranch) return;
    const fetchCounts = async () => {
      try {
        const [rActivos, rTodos] = await Promise.all([
          axios.get(`${API}/branches/${selectedBranch.id}/products`, { params: { per_page: 1, activo_sucursal: true } }),
          axios.get(`${API}/branches/${selectedBranch.id}/products`, { params: { per_page: 1 } }),
        ]);
        setTotalActivosSucursal(rActivos.data.total);
        setTotalTodosSucursal(rTodos.data.total);
      } catch (_) {}
    };
    fetchCounts();
  }, [selectedBranch?.id]);

  useEffect(() => {
    fetchBranches();
    fetchUsers();
    fetchCategories();
    axios.get(`${API}/config`)
      .then(r => setConfig(r.data))
      .catch(() => {})
      .finally(() => setConfigLoaded(true));
  }, []);

  // La foto de PedidosYa es por producto (no por sucursal), pero solo tiene sentido mostrarla en una
  // sucursal que de verdad venda por ese canal: sin Vendor ID configurado acá no hay tienda PedidosYa.
  useEffect(() => {
    if (!pedidosyaEnabled) return;
    axios.get(`${API}/pedidosya/config`)
      .then(res => {
        const ids = (res.data.vendors || [])
          .filter(v => v.vendor_id && v.vendor_id.trim())
          .map(v => v.branch_id);
        setPedidosyaVendorBranchIds(new Set(ids));
      })
      .catch(() => {});
  }, [pedidosyaEnabled]);

  // Cuando no hay multi_sucursal, auto-seleccionar la primera sucursal disponible
  // (useEffect reactivo para manejar el caso de módulos que llegan después de las sucursales)
  useEffect(() => {
    if (!loading && !tieneMultiSucursal && branches.length >= 1 && !selectedBranch) {
      selectBranch(branches[0]);
    }
  }, [tieneMultiSucursal, branches.length, loading]); // eslint-disable-line

  // Auto-search while typing (from 2nd character), with debounce
  useEffect(() => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (searchTerm.length === 0) {
      setDebouncedSearch('');
      setCurrentPage(1);
    } else if (searchTerm.trim().length >= 2) {
      searchTimerRef.current = setTimeout(() => {
        setDebouncedSearch(searchTerm.trim());
        setCurrentPage(1);
      }, 350);
    }
    return () => { if (searchTimerRef.current) clearTimeout(searchTimerRef.current); };
  }, [searchTerm]);

  // Confirm text search on Enter press (immediate, no debounce)
  const commitSearch = () => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    setDebouncedSearch(searchTerm.trim());
    setCurrentPage(1);
  };

  const clearSearch = () => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    setSearchTerm('');
    setDebouncedSearch('');
    setCurrentPage(1);
  };

  // Reset to page 1 when filters change
  useEffect(() => { setCurrentPage(1); }, [selectedCategory, selectedKind, selectedActivo]);

  // Clear selectAllGlobal when filters change (it's tied to a specific filter state)
  useEffect(() => {
    setSelectAllGlobal(false);
  }, [debouncedSearch, selectedCategory, selectedKind, selectedActivo]);

  // Re-fetch when branch, page or search changes
  useEffect(() => {
    if (!selectedBranch || !configLoaded) return;
    const perPage = config?.items_per_page || 50;
    const branchChanged = prevBranchRef.current !== selectedBranch.id;
    prevBranchRef.current = selectedBranch.id;
    if (branchChanged) {
      setBranchProductsCache({});
      setPendingChanges({});
      setSelectedRows(new Set());
      setSelectAllGlobal(false);
    } else {
      setSelectAllGlobal(false);
    }
    const doFetch = async () => {
      setLoadingProducts(true);
      try {
        const response = await axios.get(`${API}/branches/${selectedBranch.id}/products`, {
          params: {
            page: currentPage, per_page: perPage,
            ...(debouncedSearch && { search: debouncedSearch }),
            ...(selectedCategory && { category_id: selectedCategory }),
            ...(selectedKind && { kind: selectedKind }),
            ...(selectedActivo !== '' && { activo_sucursal: selectedActivo === 'true' }),
          }
        });
        const { items, total: t, total_pages } = response.data;
        setBranchProducts(items);
        setTotal(t);
        setTotalPages(total_pages);
        setBranchProductsCache(prev => {
          const next = { ...prev };
          items.forEach(p => { next[p.product_id] = p; });
          return next;
        });
      } catch (error) {
        const msg = error.response?.data?.detail || error.message || 'Error desconocido';
        toast.error(`Error al cargar productos: ${msg}`);
      } finally {
        setLoadingProducts(false);
      }
    };
    doFetch();
  }, [selectedBranch, currentPage, debouncedSearch, selectedCategory, selectedKind, selectedActivo, configLoaded]);

  const fetchBranches = async () => {
    try {
      const response = await axios.get(`${API}/branches`);
      const data = response.data;
      setBranches(data);
      const targetId = location.state?.branchId;
      if (targetId) {
        const branch = data.find(b => b.id === targetId);
        if (branch) selectBranch(branch);
      }
    } catch (error) {
      toast.error('Error al cargar sucursales');
    } finally {
      setLoading(false);
    }
  };

  const fetchUsers = async () => {
    try {
      const response = await axios.get(`${API}/users`);
      setUsers(response.data);
    } catch (error) {
      console.error('Error al cargar usuarios');
    }
  };

  const fetchCategories = async () => {
    try {
      const response = await axios.get(`${API}/categories`);
      setCategories([...response.data].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')));
    } catch (error) {
      console.error('Error al cargar categorías');
    }
  };

  const fetchBranchLocations = async (branchId) => {
    if (!branchId) { setBranchLocations([]); return; }
    try {
      const res = await axios.get(`${API}/branches/${branchId}/locations`);
      setBranchLocations(res.data || []);
    } catch {
      setBranchLocations([]);
    }
  };

  useEffect(() => {
    if (config?.ubicacion_enabled && selectedBranch) {
      fetchBranchLocations(selectedBranch.id);
    } else {
      setBranchLocations([]);
    }
  }, [selectedBranch, config?.ubicacion_enabled]);

  const reloadBranchProducts = async () => {
    if (!selectedBranch) return;
    const perPage = config?.items_per_page || 50;
    setLoadingProducts(true);
    try {
      const response = await axios.get(`${API}/branches/${selectedBranch.id}/products`, {
        params: {
          page: currentPage, per_page: perPage,
          ...(debouncedSearch && { search: debouncedSearch }),
          ...(selectedCategory && { category_id: selectedCategory }),
          ...(selectedKind && { kind: selectedKind }),
          ...(selectedActivo !== '' && { activo_sucursal: selectedActivo === 'true' }),
        }
      });
      const { items, total: t, total_pages } = response.data;
      setBranchProducts(items);
      setTotal(t);
      setTotalPages(total_pages);
      setBranchProductsCache(prev => {
        const next = { ...prev };
        items.forEach(p => { next[p.product_id] = p; });
        return next;
      });
    } catch (error) {
      const msg = error.response?.data?.detail || error.message || 'Error desconocido';
      toast.error(`Error al cargar productos: ${msg}`);
    } finally {
      setLoadingProducts(false);
    }
  };

  const openModal = (branch = null) => {
    if (branch) {
      setFormData({
        nombre: branch.nombre,
        direccion: branch.direccion,
        telefono: branch.telefono || ''
      });
      setEditingBranch(branch);
    } else {
      setFormData({ nombre: '', direccion: '', telefono: '', margen_ajuste: '' });
      setEditingBranch(null);
    }
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingBranch(null);
    setFormData({ nombre: '', direccion: '', telefono: '' });
  };

  const [showDeleteBranchModal, setShowDeleteBranchModal] = useState(false);
  const [branchToDelete, setBranchToDelete] = useState(null);
  const [deletingBranch, setDeletingBranch] = useState(false);
  const [showBranchBulkEditModal, setShowBranchBulkEditModal] = useState(false);
  const [branchBulkEditItems, setBranchBulkEditItems] = useState([]);
  const [branchBulkEditSaving, setBranchBulkEditSaving] = useState(false);

  const [branchModalClosing, closeBranchModal] = useModalClose(closeModal);
  const [deleteBranchModalClosing, closeDeleteBranchModal] = useModalClose(() => {
    setShowDeleteBranchModal(false);
    setBranchToDelete(null);
  });
  const [bulkDeleteModalClosing, closeBulkDeleteModalAnim] = useModalClose(() => setShowBulkDeleteModal(false));
  const [bulkMargenModalClosing, closeBulkMargenModal] = useModalClose(() => setShowBulkMargenModal(false));
  const [bulkStockMinModalClosing, closeBulkStockMinModal] = useModalClose(() => setShowBulkStockMinModal(false));
  const [bulkStockModalClosing, closeBulkStockModal] = useModalClose(() => setShowBulkStockModal(false));
  const [branchBulkEditModalClosing, closeBranchBulkEditModal] = useModalClose(() => { setShowBranchBulkEditModal(false); setBranchBulkEditItems([]); });
  const [branchImportModalClosing, closeBranchImportModal] = useModalClose(() => setShowBranchImportModal(false));
  const [locationsModalClosing, closeLocationsModal] = useModalClose(() => setShowLocationsModal(false));

  const [savingBranch, setSavingBranch] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSavingBranch(true);
    try {
      if (editingBranch) {
        const { margen_ajuste, ...editPayload } = formData;
        await axios.put(`${API}/branches/${editingBranch.id}`, editPayload);
        toast.success('Sucursal actualizada');
      } else {
        const ajuste = formData.margen_ajuste !== '' ? parseFloat(formData.margen_ajuste) : null;
        const payload = { ...formData, margen_ajuste: isNaN(ajuste) ? null : ajuste };
        await axios.post(`${API}/branches`, payload);
        const msg = ajuste && ajuste !== 0
          ? `Sucursal creada con ajuste de margen ${ajuste > 0 ? '+' : ''}${ajuste}%. Productos sincronizados.`
          : 'Sucursal creada. Los productos se han sincronizado automáticamente.';
        toast.success(msg);
      }
      fetchBranches();
      closeBranchModal();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Error al guardar la sucursal');
    } finally {
      setSavingBranch(false);
    }
  };

  const toggleBranchActive = async (branch) => {
    try {
      await axios.put(`${API}/branches/${branch.id}`, { activo: !branch.activo });
      toast.success(`Sucursal ${!branch.activo ? 'activada' : 'desactivada'}`);
      fetchBranches();
    } catch (error) {
      toast.error('Error al cambiar estado de la sucursal');
    }
  };

  const openDeleteBranchModal = (branch) => {
    setBranchToDelete(branch);
    setShowDeleteBranchModal(true);
  };

  const deleteBranch = async () => {
    if (!branchToDelete) return;
    setDeletingBranch(true);
    try {
      await axios.delete(`${API}/branches/${branchToDelete.id}`);
      toast.success(`Sucursal "${branchToDelete.nombre}" eliminada`);
      closeDeleteBranchModal();
      fetchBranches();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Error al eliminar la sucursal');
    } finally {
      setDeletingBranch(false);
    }
  };

  const selectBranch = (branch) => {
    setSelectedBranch(branch);
    setSearchTerm('');
    setDebouncedSearch('');
    setCurrentPage(1);
  };

  const goBack = () => {
    setSelectedBranch(null);
    setBranchProducts([]);
    setPendingChanges({});
    setSelectedRows(new Set());
  };

  // Click derecho en una fila: la deja como única seleccionada y abre el modal pedido
  const selectSingleRowAndOpen = (productId, setShowModalFn) => {
    setSelectAllGlobal(false);
    setSelectedRows(new Set([productId]));
    setShowModalFn(true);
  };

  const openLabelPrint = (productos) => setLabelProductos(productos);
  const closeLabelPrint = () => setLabelProductos(null);

  const handleProductFieldChange = (productId, field, value) => {
    setPendingChanges(prev => ({
      ...prev,
      [productId]: {
        ...prev[productId],
        [field]: value
      }
    }));
  };

  const toggleSelectAll = () => {
    if (selectAllGlobal) {
      setSelectAllGlobal(false);
      setSelectedRows(new Set());
      return;
    }
    if (sortedProducts.every(p => selectedRows.has(p.product_id))) {
      setSelectedRows(prev => {
        const next = new Set(prev);
        sortedProducts.forEach(p => next.delete(p.product_id));
        return next;
      });
    } else {
      setSelectedRows(prev => {
        const next = new Set(prev);
        sortedProducts.forEach(p => next.add(p.product_id));
        return next;
      });
    }
  };

  const handleSelectAllGlobal = () => setSelectAllGlobal(true);

  const handleClearSelection = () => {
    setSelectAllGlobal(false);
    setSelectedRows(new Set());
  };

  const toggleSelectRow = (productId) => {
    setSelectedRows(prev => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return next;
    });
  };

  const getProductCurrentMargen = (product, pendingForProduct) => {
    if (pendingForProduct?.margen !== undefined) return pendingForProduct.margen;
    const precioRef = product.precio_sucursal ?? product.precio_global;
    const costo = product.costo_sucursal;
    if (costo > 0) return parseFloat(((precioRef - costo) / costo * 100).toFixed(2));
    return product.precio_global > 0
      ? parseFloat(((precioRef / product.precio_global - 1) * 100).toFixed(2))
      : 0;
  };

  const fetchAllBranchProducts = async () => {
    const res = await axios.get(`${API}/branches/${selectedBranch.id}/products`, {
      params: { page: 1, per_page: 10000, ...(debouncedSearch && { search: debouncedSearch }) }
    });
    const all = res.data.items;
    setBranchProductsCache(prev => {
      const next = { ...prev };
      all.forEach(p => { next[p.product_id] = p; });
      return next;
    });
    return all;
  };

  const applyBulkMargen = async () => {
    const valor = parseFloat(bulkMargenValor);
    if (isNaN(valor)) { toast.error('Ingresa un valor de margen válido'); return; }

    let targetProducts;
    try {
      targetProducts = selectAllGlobal
        ? await fetchAllBranchProducts()
        : [...selectedRows].map(id => branchProductsCache[id]).filter(Boolean);
    } catch { toast.error('Error al cargar productos'); return; }

    setPendingChanges(prev => {
      const next = { ...prev };
      for (const product of targetProducts) {
        const productId = product.product_id;
        const currentMargen = getProductCurrentMargen(product, prev[productId]);
        let newMargen;
        if (bulkMargenTipo === 'establecer') newMargen = valor;
        else if (bulkMargenTipo === 'incrementar') newMargen = parseFloat((currentMargen + valor).toFixed(2));
        else newMargen = parseFloat((currentMargen - valor).toFixed(2));
        const _costo = product.costo_sucursal;
        const _base = _costo > 0 ? _costo : product.precio_global;
        const newPrecio = _base > 0
          ? parseFloat((_base * (1 + newMargen / 100)).toFixed(2))
          : (product.precio_sucursal ?? product.precio_global);
        next[productId] = { ...next[productId], margen: newMargen, precio: newPrecio };
      }
      return next;
    });
    closeBulkMargenModal();
    setBulkMargenValor('');
    toast.success(`Margen aplicado a ${targetProducts.length} producto(s). Recuerda guardar los cambios.`);
  };

  const applyBulkStockMin = async () => {
    const valor = parseInt(bulkStockMinValor, 10);
    if (isNaN(valor) || valor < 0) { toast.error('Ingresa un valor válido'); return; }

    let targetProducts;
    try {
      targetProducts = selectAllGlobal
        ? await fetchAllBranchProducts()
        : [...selectedRows].map(id => branchProductsCache[id]).filter(Boolean);
    } catch { toast.error('Error al cargar productos'); return; }

    setPendingChanges(prev => {
      const next = { ...prev };
      for (const product of targetProducts) {
        const productId = product.product_id;
        const current = prev[productId]?.stock_minimo !== undefined
          ? prev[productId].stock_minimo
          : (product.stock_minimo_sucursal || 0);
        let newVal;
        if (bulkStockMinTipo === 'establecer') newVal = valor;
        else if (bulkStockMinTipo === 'incrementar') newVal = Math.max(0, current + valor);
        else newVal = Math.max(0, current - valor);
        next[productId] = { ...next[productId], stock_minimo: newVal };
      }
      return next;
    });
    closeBulkStockMinModal();
    setBulkStockMinValor('');
    toast.success(`Stock mínimo aplicado a ${targetProducts.length} producto(s). Recuerda guardar los cambios.`);
  };

  const applyBulkStock = async () => {
    const valor = parseInt(bulkStockValor, 10);
    if (isNaN(valor) || valor < 0) { toast.error('Ingresa un valor válido'); return; }

    let targetProducts;
    try {
      targetProducts = selectAllGlobal
        ? await fetchAllBranchProducts()
        : [...selectedRows].map(id => branchProductsCache[id]).filter(Boolean);
    } catch { toast.error('Error al cargar productos'); return; }

    setPendingChanges(prev => {
      const next = { ...prev };
      for (const product of targetProducts) {
        const productId = product.product_id;
        const current = prev[productId]?.stock !== undefined
          ? prev[productId].stock
          : (product.stock_sucursal ?? 0);
        let newVal;
        if (bulkStockTipo === 'establecer') newVal = valor;
        else if (bulkStockTipo === 'incrementar') newVal = Math.max(0, current + valor);
        else newVal = Math.max(0, current - valor);
        next[productId] = { ...next[productId], stock: newVal };
      }
      return next;
    });
    closeBulkStockModal();
    setBulkStockValor('');
    toast.success(`Stock aplicado a ${targetProducts.length} producto(s). Recuerda guardar los cambios.`);
  };

  const handleBulkDelete = async () => {
    setBulkDeleting(true);
    try {
      if (selectAllGlobal) {
        const res = await axios.post(`${API}/branch-products/bulk-deactivate`, {
          branch_id: selectedBranch.id, delete_all: true, search: debouncedSearch || null
        });
        toast.success(`${res.data.updated} producto(s) desactivado(s) en la sucursal`);
      } else {
        const productIds = [...selectedRows];
        const res = await axios.post(`${API}/branch-products/bulk-deactivate`, {
          ids: productIds, branch_id: selectedBranch.id
        });
        if (res.data.updated > 0) toast.success(`${res.data.updated} producto(s) desactivado(s) en la sucursal`);
      }
      closeBulkDeleteModalAnim();
      setSelectedRows(new Set());
      setSelectAllGlobal(false);
      await reloadBranchProducts();
    } catch {
      toast.error('Error al desactivar productos');
    } finally {
      setBulkDeleting(false);
    }
  };

  const openBranchBulkEditModal = () => {
    const selected = [...selectedRows].map(id => branchProductsCache[id]).filter(Boolean);
    setBranchBulkEditItems(selected.map(p => {
      const costo = p.costo_sucursal ?? 0;
      const precio = p.precio_sucursal ?? p.precio_global ?? 0;
      const margen = p.margen_sucursal != null
        ? p.margen_sucursal
        : costo > 0
          ? parseFloat(((precio / costo - 1) * 100).toFixed(2))
          : 0;
      return {
        product_id: p.product_id,
        branch_product_id: p.branch_product_id,
        nombre: p.nombre,
        tipo: p.tipo,
        costo: costo.toString(),
        margen: margen.toString(),
        precio: precio.toString(),
        precio_original: precio,
        costo_original: costo,
        activo_pedidosya: p.activo_pedidosya,
        stock: (p.stock_sucursal ?? p.stock_global ?? 0).toString(),
      };
    }));
    setShowBranchBulkEditModal(true);
  };

  const updateBranchBulkEditItem = (productId, field, value) => {
    setBranchBulkEditItems(prev => prev.map(item => {
      if (item.product_id !== productId) return item;
      const updated = { ...item, [field]: value };
      const costo = parseFloat(field === 'costo' ? value : item.costo) || 0;
      const precio = parseFloat(field === 'precio' ? value : item.precio) || 0;
      const margen = parseFloat(field === 'margen' ? value : item.margen) || 0;
      if (field === 'margen' && costo > 0) {
        updated.precio = parseFloat((costo * (1 + margen / 100)).toFixed(2)).toString();
      }
      if (field === 'precio' && costo > 0) {
        updated.margen = parseFloat(((precio / costo - 1) * 100).toFixed(2)).toString();
      }
      if (field === 'costo' && costo > 0) {
        const prevMargen = parseFloat(item.margen);
        if (!isNaN(prevMargen)) {
          updated.precio = parseFloat((costo * (1 + prevMargen / 100)).toFixed(2)).toString();
        } else if (precio > 0) {
          updated.margen = parseFloat(((precio / costo - 1) * 100).toFixed(2)).toString();
        }
      }
      return updated;
    }));
  };

  const handleBranchBulkEditSave = async () => {
    setBranchBulkEditSaving(true);
    const auditHeaders = { 'X-Pantalla': 'sucursales', 'X-Accion': 'edicion_masiva', 'X-Lote-Id': crypto.randomUUID() };
    const results = await Promise.allSettled(
      branchBulkEditItems.map(item => {
        const payload = {
          precio: parseFloat(item.precio) || 0,
          margen: parseFloat(item.margen) || 0,
          costo: parseFloat(item.costo) || 0,
          stock: parseInt(item.stock) || 0,
        };
        if (item.branch_product_id) {
          return axios.put(`${API}/branch-products/${item.branch_product_id}`, payload, { headers: auditHeaders });
        }
        return axios.post(`${API}/branch-products`, {
          product_id: item.product_id,
          branch_id: selectedBranch.id,
          ...payload,
        }, { headers: auditHeaders });
      })
    );
    const ok = results.filter(r => r.status === 'fulfilled').length;
    const fail = results.filter(r => r.status === 'rejected').length;
    if (ok > 0) toast.success(`${ok} producto${ok !== 1 ? 's' : ''} actualizado${ok !== 1 ? 's' : ''}`);
    if (fail > 0) toast.error(`${fail} producto${fail !== 1 ? 's' : ''} con error`);
    await reloadBranchProducts();
    const pedidosyaItems = branchBulkEditItems
      .filter(item => item.activo_pedidosya && parseFloat(item.precio) > 0)
      .map(item => ({
        product_id: item.product_id,
        activo_pedidosya: item.activo_pedidosya,
        precio_sucursal: item.precio_original,
        nuevo_precio: parseFloat(item.precio),
        costo_anterior: item.costo_original,
        costo_unitario: parseFloat(item.costo) || item.costo_original,
      }));
    if (pedidosyaItems.length > 0) {
      await checkPedidosyaSugerencias(selectedBranch.id, pedidosyaItems);
    }
    setBranchBulkEditSaving(false);
    closeBranchBulkEditModal();
    handleClearSelection();
  };

  const saveProductChanges = async () => {
    const entries = Object.entries(pendingChanges);
    if (entries.length === 0) return;
    setSavingChanges(true);
    const auditHeaders = { 'X-Pantalla': 'sucursales', 'X-Accion': 'edicion_en_linea', 'X-Lote-Id': crypto.randomUUID() };
    const pedidosyaItems = [];
    const results = await Promise.allSettled(
      entries.map(async ([productId, changes]) => {
        const product = branchProductsCache[productId];
        if (!product) return;
        const { costo_calculado, ...apiChanges } = changes;
        const costoPayload = costo_calculado != null ? { costo: costo_calculado } : {};
        if (product.branch_product_id) {
          await axios.put(`${API}/branch-products/${product.branch_product_id}`, { ...apiChanges, ...costoPayload }, { headers: auditHeaders });
        } else {
          await axios.post(`${API}/branch-products`, {
            product_id: productId,
            branch_id: selectedBranch.id,
            precio: changes.precio ?? product.precio_global,
            margen: changes.margen,
            stock: changes.stock ?? product.stock_global,
            stock_minimo: changes.stock_minimo ?? 10,
            ...(changes.ubicacion !== undefined ? { ubicacion: changes.ubicacion } : {}),
            ...costoPayload,
          }, { headers: auditHeaders });
        }
        if (changes.precio != null) {
          pedidosyaItems.push({
            product_id: productId,
            activo_pedidosya: product.activo_pedidosya,
            precio_sucursal: product.precio_sucursal ?? product.precio_global,
            nuevo_precio: changes.precio,
            costo_anterior: product.costo_sucursal ?? null,
            costo_unitario: costo_calculado ?? product.costo_sucursal ?? null,
          });
        }
      })
    );
    const successCount = results.filter(r => r.status === 'fulfilled').length;
    const errorCount = results.filter(r => r.status === 'rejected').length;
    if (successCount > 0) toast.success(`${successCount} producto(s) actualizado(s)`);
    if (errorCount > 0) toast.error(`${errorCount} producto(s) con error`);
    setPendingChanges({});
    await reloadBranchProducts();
    if (pedidosyaItems.length > 0) {
      await checkPedidosyaSugerencias(selectedBranch.id, pedidosyaItems);
    }
    setSavingChanges(false);
  };

  const toggleBranchProductActive = async (product) => {
    if (!product.branch_product_id) return;
    try {
      await axios.put(`${API}/branch-products/${product.branch_product_id}`, {
        activo: !product.activo_sucursal
      });
      toast.success('Estado actualizado');
      reloadBranchProducts();
    } catch (error) {
      toast.error('Error al cambiar estado del producto');
    }
  };

  const formatMoney = (val) => {
    if (val === null || val === undefined) return '—';
    return Number(val).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const handleExportBranch = async (format) => {
    setShowExportMenu(false);
    setExportingBranch(true);
    try {
      const response = await axios.get(`${API}/branches/${selectedBranch.id}/products/export`, {
        params: { format },
        responseType: 'blob',
      });
      const ext = format === 'xlsx' ? 'xlsx' : 'csv';
      const branchSlug = selectedBranch.nombre.replace(/\s+/g, '_');
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `productos_${branchSlug}.${ext}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success(`Productos exportados en ${ext.toUpperCase()}`);
    } catch (error) {
      toast.error('Error al exportar productos de la sucursal');
    } finally {
      setExportingBranch(false);
    }
  };

  const getCategoryName = (categoryId) => {
    const cat = categories.find(c => c.id === categoryId);
    return cat ? cat.nombre : 'Sin categoría';
  };

  const getUsersInBranch = (branchId) => {
    return users.filter(u =>
      (u.branch_ids && u.branch_ids.includes(branchId)) ||
      u.branch_id === branchId
    ).length;
  };

  // Sort current page client-side; filtering and pagination handled by the server
  const { sortedItems: sortedProducts, sortConfig, requestSort } = useSortableData(branchProducts);
  const filteredProducts = sortedProducts;
  const itemsPerPage = config?.items_per_page || 50;
  const paginatedProducts = sortedProducts;

  const handleSearch = (value) => {
    setSearchTerm(value);
  };

  const hasPendingChanges = Object.keys(pendingChanges).length > 0;
  const allFilteredSelected = selectAllGlobal || (sortedProducts.length > 0 && sortedProducts.every(p => selectedRows.has(p.product_id)));
  const someFilteredSelected = selectAllGlobal || sortedProducts.some(p => selectedRows.has(p.product_id));

  const applyPriceRounding = (price) => {
    const redondeo = config?.redondeo_precio ?? 0;
    if (!redondeo) return parseFloat(price.toFixed(2));
    return Math.round(price / redondeo) * redondeo;
  };

  // Costo cambia → precio = costo * (1 + margen)
  const handlePendingCostoChange = (productId, newCosto, savedMargen) => {
    setPendingChanges(prev => {
      const existing = prev[productId] || {};
      const currentMargen = existing.margen ?? savedMargen ?? 0;
      const newPrecio = applyPriceRounding(newCosto * (1 + currentMargen / 100));
      return {
        ...prev,
        [productId]: { ...existing, costo_calculado: newCosto, precio: newPrecio, margen: currentMargen },
      };
    });
  };

  // Precio cambia → margen = (precio - costo) / costo
  // Si no hay costo pero hay margen → costo = precio / (1 + margen)
  // Si no hay costo ni margen → margen = 0, costo = precio
  const handlePendingPrecioChange = (productId, newPrecio, savedCosto, savedMargen) => {
    setPendingChanges(prev => {
      const existing = prev[productId] || {};
      const currentCosto = existing.costo_calculado ?? savedCosto;
      const currentMargen = existing.margen ?? savedMargen;

      if (currentCosto > 0) {
        const newMargen = parseFloat(((newPrecio - currentCosto) / currentCosto * 100).toFixed(2));
        return { ...prev, [productId]: { ...existing, precio: newPrecio, margen: newMargen } };
      } else if (currentMargen) {
        const newCosto = parseFloat((newPrecio / (1 + currentMargen / 100)).toFixed(2));
        return { ...prev, [productId]: { ...existing, precio: newPrecio, costo_calculado: newCosto } };
      } else {
        return { ...prev, [productId]: { ...existing, precio: newPrecio, margen: 0, costo_calculado: newPrecio } };
      }
    });
  };

  // Margen cambia → precio = costo * (1 + margen)
  // Si no hay costo → mantener precio, calcular costo implícito
  const handlePendingMargenChange = (productId, newMargen, savedCosto, savedPrecioSucursal, precioGlobal) => {
    setPendingChanges(prev => {
      const existing = prev[productId] || {};
      const currentCosto = existing.costo_calculado ?? savedCosto;
      const currentPrecio = existing.precio ?? savedPrecioSucursal ?? precioGlobal;

      if (currentCosto > 0) {
        const newPrecio = applyPriceRounding(currentCosto * (1 + newMargen / 100));
        return { ...prev, [productId]: { ...existing, margen: newMargen, precio: newPrecio } };
      } else {
        const impliedCosto = currentPrecio > 0 && newMargen !== 0
          ? parseFloat((currentPrecio / (1 + newMargen / 100)).toFixed(2))
          : null;
        return {
          ...prev,
          [productId]: {
            ...existing,
            margen: newMargen,
            ...(impliedCosto !== null && { costo_calculado: impliedCosto }),
          },
        };
      }
    });
  };

  const handleDownloadBranchTemplate = async () => {
    if (!selectedBranch) return;
    setBranchTemplateLoading(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API}/branch-products/import-template`, {
        params: { branch_id: selectedBranch.id },
        responseType: 'blob',
        headers: { Authorization: `Bearer ${token}` },
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `plantilla_precios_${selectedBranch.nombre.replace(/\s+/g, '_')}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Error al descargar la plantilla');
    } finally {
      setBranchTemplateLoading(false);
    }
  };

  const handleBranchImport = async (e) => {
    e.preventDefault();
    if (!branchImportFile || !selectedBranch) return;
    setBranchImportLoading(true);
    setBranchImportProgress(0);
    setBranchImportResult(null);
    try {
      const token = localStorage.getItem('token');
      const formDataFile = new FormData();
      formDataFile.append('file', branchImportFile);
      const url = `${API}/branch-products/import?branch_id=${selectedBranch.id}${listaCompleta ? '&lista_completa=true' : ''}`;
      const response = await fetch(url,
        { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: formDataFile }
      );
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.detail || 'Error al importar');
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.progress !== undefined) setBranchImportProgress(data.progress);
            if (data.done) {
              setBranchImportResult(data);
              const creados = data.created ?? 0;
              const actualizados = data.updated ?? 0;
              const desactivados = data.desactivados ?? 0;
              toast.success(`Importación completada: ${creados > 0 ? `${creados} creados, ` : ''}${actualizados} actualizados${desactivados > 0 ? `, ${desactivados} desactivados` : ''}`);
              // Recargar productos y conteos
              setCurrentPage(1);
              setBranchProductsCache({});
              try {
                const [rA, rT] = await Promise.all([
                  axios.get(`${API}/branches/${selectedBranch.id}/products`, { params: { per_page: 1, activo_sucursal: true } }),
                  axios.get(`${API}/branches/${selectedBranch.id}/products`, { params: { per_page: 1 } }),
                ]);
                setTotalActivosSucursal(rA.data.total);
                setTotalTodosSucursal(rT.data.total);
              } catch (_) {}
            }
          } catch { /* ignore */ }
        }
      }
    } catch (error) {
      toast.error(error.message || 'Error al importar');
    } finally {
      setBranchImportLoading(false);
    }
  };

  return (
    <>
    <BranchManagementView
      loading={loading}
      config={config}
      branches={branches}
      selectedBranch={selectedBranch}
      pedidosyaEnabled={pedidosyaEnabled && !!selectedBranch && pedidosyaVendorBranchIds.has(selectedBranch.id)}
      branchProducts={branchProducts}
      loadingProducts={loadingProducts}
      searchTerm={searchTerm}
      showModal={showModal}
      editingBranch={editingBranch}
      pendingChanges={pendingChanges}
      savingChanges={savingChanges}
      showExportMenu={showExportMenu}
      selectedRows={selectedRows}
      selectAllGlobal={selectAllGlobal}
      showBulkMargenModal={showBulkMargenModal}
      bulkMargenTipo={bulkMargenTipo}
      bulkMargenValor={bulkMargenValor}
      showBulkStockMinModal={showBulkStockMinModal}
      bulkStockMinTipo={bulkStockMinTipo}
      bulkStockMinValor={bulkStockMinValor}
      showBulkStockModal={showBulkStockModal}
      bulkStockTipo={bulkStockTipo}
      bulkStockValor={bulkStockValor}
      showBulkDeleteModal={showBulkDeleteModal}
      bulkDeleting={bulkDeleting}
      currentPage={currentPage}
      formData={formData}
      branchModalClosing={branchModalClosing}
      bulkDeleteModalClosing={bulkDeleteModalClosing}
      bulkMargenModalClosing={bulkMargenModalClosing}
      bulkStockMinModalClosing={bulkStockMinModalClosing}
      bulkStockModalClosing={bulkStockModalClosing}
      filteredProducts={sortedProducts}
      total={total}
      itemsPerPage={itemsPerPage}
      totalPages={totalPages}
      paginatedProducts={paginatedProducts}
      sortConfig={sortConfig}
      requestSort={requestSort}
      hasPendingChanges={hasPendingChanges}
      allFilteredSelected={allFilteredSelected}
      someFilteredSelected={someFilteredSelected}
      savingBranch={savingBranch}
      onOpenModal={openModal}
      onCloseBranchModal={closeBranchModal}
      onSubmit={handleSubmit}
      onToggleBranchActive={toggleBranchActive}
      onSelectBranch={selectBranch}
      onGoBack={goBack}
      onProductFieldChange={handleProductFieldChange}
      onPendingMargenChange={handlePendingMargenChange}
      onPendingPrecioChange={handlePendingPrecioChange}
      onPendingCostoChange={handlePendingCostoChange}
      onToggleSelectAll={toggleSelectAll}
      onToggleSelectRow={toggleSelectRow}
      onSaveProductChanges={saveProductChanges}
      onToggleBranchProductActive={toggleBranchProductActive}
      onExportBranch={handleExportBranch}
      exportingBranch={exportingBranch}
      onSetShowExportMenu={setShowExportMenu}
      onSetFormData={setFormData}
      onSetBulkMargenTipo={setBulkMargenTipo}
      onSetBulkMargenValor={setBulkMargenValor}
      onSetBulkStockMinTipo={setBulkStockMinTipo}
      onSetBulkStockMinValor={setBulkStockMinValor}
      onSetBulkStockTipo={setBulkStockTipo}
      onSetBulkStockValor={setBulkStockValor}
      onSetShowBulkMargenModal={setShowBulkMargenModal}
      onSetShowBulkStockMinModal={setShowBulkStockMinModal}
      onSetShowBulkStockModal={setShowBulkStockModal}
      onSetShowBulkDeleteModal={setShowBulkDeleteModal}
      onSetSelectedRows={setSelectedRows}
      onSelectAllGlobal={handleSelectAllGlobal}
      onClearSelection={handleClearSelection}
      onSetCurrentPage={setCurrentPage}
      onSearch={handleSearch}
      onCommitSearch={commitSearch}
      onClearSearch={clearSearch}
      onApplyBulkMargen={applyBulkMargen}
      onApplyBulkStockMin={applyBulkStockMin}
      onApplyBulkStock={applyBulkStock}
      onHandleBulkDelete={handleBulkDelete}
      onCloseBulkDeleteModalAnim={closeBulkDeleteModalAnim}
      onCloseBulkMargenModal={closeBulkMargenModal}
      onCloseBulkStockMinModal={closeBulkStockMinModal}
      onCloseBulkStockModal={closeBulkStockModal}
      getCategoryName={getCategoryName}
      categories={categories}
      getUsersInBranch={getUsersInBranch}
      getProductCurrentMargen={getProductCurrentMargen}
      onSelectSingleRowAndOpen={selectSingleRowAndOpen}
      labelProductos={labelProductos}
      onOpenLabelPrint={openLabelPrint}
      onCloseLabelPrint={closeLabelPrint}
      selectedCategory={selectedCategory}
      setSelectedCategory={setSelectedCategory}
      selectedKind={selectedKind}
      setSelectedKind={setSelectedKind}
      selectedActivo={selectedActivo}
      setSelectedActivo={setSelectedActivo}
      showDeleteBranchModal={showDeleteBranchModal}
      deleteBranchModalClosing={deleteBranchModalClosing}
      branchToDelete={branchToDelete}
      deletingBranch={deletingBranch}
      onOpenDeleteBranchModal={openDeleteBranchModal}
      onDeleteBranch={deleteBranch}
      onCloseDeleteBranchModal={closeDeleteBranchModal}
      showBranchBulkEditModal={showBranchBulkEditModal}
      branchBulkEditItems={branchBulkEditItems}
      branchBulkEditSaving={branchBulkEditSaving}
      branchBulkEditModalClosing={branchBulkEditModalClosing}
      onOpenBranchBulkEditModal={openBranchBulkEditModal}
      onCloseBranchBulkEditModal={closeBranchBulkEditModal}
      onUpdateBranchBulkEditItem={updateBranchBulkEditItem}
      onHandleBranchBulkEditSave={handleBranchBulkEditSave}
      tieneMultiSucursal={tieneMultiSucursal}
      limiteAlcanzado={branches.length >= 3}
      showBranchImportModal={showBranchImportModal}
      onSetShowBranchImportModal={setShowBranchImportModal}
      branchImportModalClosing={branchImportModalClosing}
      onCloseBranchImportModal={closeBranchImportModal}
      branchImportFile={branchImportFile}
      onSetBranchImportFile={setBranchImportFile}
      branchImportLoading={branchImportLoading}
      branchImportProgress={branchImportProgress}
      branchImportResult={branchImportResult}
      onSetBranchImportResult={setBranchImportResult}
      branchTemplateLoading={branchTemplateLoading}
      branchImportFileRef={branchImportFileRef}
      onBranchImport={handleBranchImport}
      onDownloadBranchTemplate={handleDownloadBranchTemplate}
      totalActivosSucursal={totalActivosSucursal}
      totalTodosSucursal={totalTodosSucursal}
      listaCompleta={listaCompleta}
      onSetListaCompleta={setListaCompleta}
      branchLocations={branchLocations}
      onOpenLocationsModal={() => setShowLocationsModal(true)}
    />
    {showLocationsModal && selectedBranch && (
      <BranchLocationsModal
        branch={selectedBranch}
        branches={branches}
        closing={locationsModalClosing}
        onClose={closeLocationsModal}
        onChange={() => fetchBranchLocations(selectedBranch.id)}
      />
    )}
    {pedidosyaModal && (
      <DistribuirPedidosYaModal
        categories={categories}
        items={pedidosyaModal.items}
        loading={pedidosyaApplying}
        closing={pedidosyaModalClosing}
        onClose={closePedidosyaModalAnim}
        onItemChange={handlePedidosyaItemChange}
        onItemToggle={handlePedidosyaItemToggle}
        onToggleAll={handlePedidosyaToggleAll}
        onSubmit={handlePedidosyaSubmit}
        formatMoney={formatMoney}
      />
    )}
    </>
  );
};

export default BranchManagement;
