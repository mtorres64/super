import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { API } from '../../App';
import { useSortableData } from '../../hooks/useSortableData';
import { formatAmount, parseApiDate } from '../../lib/utils';
import { toast } from 'sonner';
import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';
import PurchasesReportView from './PurchasesReportView';

const EMPTY_STATS = { totalCompras: 0, totalGastado: 0, promedio: 0, byProveedor: {}, byBranch: {} };

// Tope de filas para exportar PDF/Excel: el reporte en sí pagina en el backend
// (ver fetchCompras), pero exportar tiene que traer TODAS las compras del período
// elegido, no solo la página visible.
const EXPORT_LIMIT = 5000;

const PurchasesReport = () => {
  // `items`: solo la página actual (detalle completo, para la tabla).
  // `total`/`stats`/`dailyData`/`topProveedores`: calculados en el backend sobre
  // TODO el rango filtrado, no solo la página — ver /reportes/compras.
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState(EMPTY_STATS);
  const [dailyData, setDailyData] = useState([]);
  const [topProveedores, setTopProveedores] = useState([]);
  const [branches, setBranches] = useState([]);
  const [proveedores, setProveedores] = useState([]);
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [initialLoad, setInitialLoad] = useState(true);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [dateFilter, setDateFilter] = useState('month');
  const [branchFilter, setBranchFilter] = useState('all');
  const [proveedorFilter, setProveedorFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [customDateFrom, setCustomDateFrom] = useState('');
  const [customDateTo, setCustomDateTo] = useState('');

  const resetFilters = () => {
    setDateFilter('month');
    setBranchFilter('all');
    setProveedorFilter('all');
    setCustomDateFrom('');
    setCustomDateTo('');
    setPage(1);
  };

  useEffect(() => {
    fetchBranches();
    fetchProveedores();
    fetchConfiguration();
  }, []);

  const itemsPerPage = config?.items_per_page || 20;

  useEffect(() => {
    fetchCompras();
  }, [dateFilter, customDateFrom, customDateTo, branchFilter, proveedorFilter, page, itemsPerPage]);

  // Igual que en SalesReports: traducimos el filtro de fecha de la UI a un rango
  // concreto para pedirle al backend solo esas compras, en vez de traer el
  // historial completo. "Todas" significa "último año" (mismo tope que exige el
  // backend en /reportes/compras, _validar_rango_fechas, max_dias=366).
  const getDateRangeParams = () => {
    const today = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

    switch (dateFilter) {
      case 'today':
        return { desde: fmt(today), hasta: fmt(today) };
      case 'week': {
        const weekAgo = new Date(today);
        weekAgo.setDate(weekAgo.getDate() - 7);
        return { desde: fmt(weekAgo), hasta: fmt(today) };
      }
      case 'month': {
        const monthAgo = new Date(today);
        monthAgo.setMonth(monthAgo.getMonth() - 1);
        return { desde: fmt(monthAgo), hasta: fmt(today) };
      }
      case 'all': {
        const yearAgo = new Date(today);
        yearAgo.setDate(yearAgo.getDate() - 365);
        return { desde: fmt(yearAgo), hasta: fmt(today) };
      }
      case 'custom':
        if (!customDateFrom || !customDateTo) return null;
        return { desde: customDateFrom, hasta: customDateTo };
      default:
        return null;
    }
  };

  const buildParams = (extra = {}) => {
    const range = getDateRangeParams();
    if (!range) return null;
    const params = { fecha_desde: range.desde, fecha_hasta: range.hasta, ...extra };
    if (branchFilter !== 'all') params.sucursal_id = branchFilter;
    if (proveedorFilter !== 'all') params.proveedor_id = proveedorFilter;
    return params;
  };

  const fetchCompras = async () => {
    const params = buildParams({ page, per_page: itemsPerPage });
    if (!params) return; // "custom" esperando a que elijan ambas fechas
    setLoading(true);
    try {
      const res = await axios.get(`${API}/reportes/compras`, { params });
      setItems(res.data.items);
      setTotal(res.data.total);
      setStats(res.data.stats);
      setDailyData(res.data.daily);
      setTopProveedores(res.data.topProveedores);
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Error al cargar las compras');
    } finally {
      setLoading(false);
      setInitialLoad(false);
    }
  };

  // Trae TODAS las compras que matchean el filtro actual (no solo la página
  // visible) para exportar PDF/Excel. Usa el mismo endpoint pero sin paginar,
  // acotado a EXPORT_LIMIT filas.
  const fetchAllForExport = async () => {
    const params = buildParams({ page: 1, per_page: EXPORT_LIMIT });
    if (!params) return null;
    const res = await axios.get(`${API}/reportes/compras`, { params });
    if (res.data.total > EXPORT_LIMIT) {
      toast.info(`El período tiene ${res.data.total} compras; se exportaron las primeras ${EXPORT_LIMIT}. Achicá el rango para exportar todo.`);
    }
    return res.data.items;
  };

  const fetchBranches = async () => {
    try {
      const response = await axios.get(`${API}/branches`);
      setBranches(response.data);
      if (response.data.length === 1) {
        setBranchFilter(response.data[0].id);
      }
    } catch (error) {
      console.error('Error al cargar sucursales');
    }
  };

  const fetchProveedores = async () => {
    try {
      const response = await axios.get(`${API}/proveedores`);
      setProveedores(response.data);
    } catch (error) {
      console.error('Error al cargar proveedores');
    }
  };

  const fetchConfiguration = async () => {
    try {
      const response = await axios.get(`${API}/config`);
      setConfig(response.data);
    } catch (error) {
      console.error('Error loading configuration');
    }
  };

  const getBranchName = (branchId) => {
    if (!branchId) return 'Sin sucursal';
    const branch = branches.find(b => b.id === branchId);
    return branch ? branch.nombre : branchId;
  };

  const getProveedorName = (proveedorId) => {
    if (!proveedorId) return 'Sin proveedor';
    const prov = proveedores.find(p => p.id === proveedorId);
    return prov ? prov.nombre : proveedorId;
  };

  const AR_TZ = 'America/Argentina/Buenos_Aires';

  const formatDate = (dateString) => {
    if (!dateString) return '—';
    const datePart = String(dateString).slice(0, 10);
    const [year, month, day] = datePart.split('-');
    return `${day}/${month}/${year}`;
  };

  const formatTime = (iso) => {
    if (!iso) return '';
    return parseApiDate(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', timeZone: AR_TZ });
  };

  const handleExportPDF = async () => {
    if (total === 0) return;
    setGeneratingPdf(true);
    try {
      const allCompras = await fetchAllForExport();
      if (!allCompras) return;

      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const W = 210;
      const margin = 20;
      const colRight = W - margin;
      let y = 0;

      const line = (y1) => { pdf.setDrawColor(180); pdf.line(margin, y1, colRight, y1); };
      const sectionTitle = (text, yPos) => {
        pdf.setFillColor(40, 40, 40);
        pdf.rect(margin, yPos, colRight - margin, 7, 'F');
        pdf.setTextColor(255, 255, 255);
        pdf.setFontSize(10);
        pdf.setFont('helvetica', 'bold');
        pdf.text(text, margin + 3, yPos + 5);
        pdf.setTextColor(0, 0, 0);
        return yPos + 10;
      };
      const row = (label, value, yPos, bold = false) => {
        pdf.setFontSize(9);
        pdf.setFont('helvetica', bold ? 'bold' : 'normal');
        pdf.text(label, margin + 2, yPos);
        pdf.text(value, colRight - 2, yPos, { align: 'right' });
        return yPos + 6;
      };

      // Encabezado
      pdf.setFillColor(20, 20, 20);
      pdf.rect(0, 0, W, 28, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFontSize(16);
      pdf.setFont('helvetica', 'bold');
      pdf.text('REPORTE DE COMPRAS', W / 2, 13, { align: 'center' });
      pdf.setFontSize(9);
      pdf.setFont('helvetica', 'normal');
      const periodoLabel = { today: 'Hoy', week: 'Última semana', month: 'Último mes', all: 'Último año', custom: 'Rango personalizado' }[dateFilter] || dateFilter;
      const sucursalLabel = branchFilter === 'all' ? 'Todas las sucursales' : getBranchName(branchFilter);
      pdf.text(`Período: ${periodoLabel}   |   Sucursal: ${sucursalLabel}   |   Generado: ${new Date().toLocaleDateString('es-ES')}`, W / 2, 22, { align: 'center' });
      pdf.setTextColor(0, 0, 0);
      y = 34;

      // Resumen
      y = sectionTitle('RESUMEN', y);
      y = row('Total de compras', stats.totalCompras.toString(), y);
      y = row('Total gastado', `$${formatAmount(stats.totalGastado)}`, y, true);
      y = row('Compra promedio', `$${formatAmount(stats.promedio)}`, y);
      y += 4;

      // Por proveedor
      if (Object.keys(stats.byProveedor).length > 0) {
        y = sectionTitle('DESGLOSE POR PROVEEDOR', y);
        Object.entries(stats.byProveedor).forEach(([, data]) => {
          y = row(`${data.nombre} (${data.count} facturas)`, `$${formatAmount(data.total)}`, y);
          if (y > 270) { pdf.addPage(); y = 20; }
        });
        y += 4;
      }

      // Por sucursal
      if (branchFilter === 'all' && Object.keys(stats.byBranch).length > 1) {
        y = sectionTitle('COMPRAS POR SUCURSAL', y);
        Object.entries(stats.byBranch).forEach(([, data]) => {
          y = row(`${data.nombre} (${data.count} compras)`, `$${formatAmount(data.total)}`, y);
        });
        y += 4;
      }

      // Tabla
      y = sectionTitle('HISTORIAL DE COMPRAS', y);
      pdf.setFillColor(230, 230, 230);
      pdf.rect(margin, y, colRight - margin, 6, 'F');
      pdf.setFontSize(8);
      pdf.setFont('helvetica', 'bold');
      pdf.text('Factura', margin + 2, y + 4);
      pdf.text('Fecha', margin + 35, y + 4);
      pdf.text('Sucursal', margin + 72, y + 4);
      pdf.text('Proveedor', margin + 105, y + 4);
      pdf.text('Items', margin + 138, y + 4);
      pdf.text('Total', colRight - 2, y + 4, { align: 'right' });
      y += 7;

      pdf.setFont('helvetica', 'normal');
      allCompras.forEach((compra, i) => {
        if (y > 270) { pdf.addPage(); y = 20; }
        if (i % 2 === 0) {
          pdf.setFillColor(248, 248, 248);
          pdf.rect(margin, y - 1, colRight - margin, 6, 'F');
        }
        pdf.setFontSize(8);
        pdf.text(compra.numero_factura || '-', margin + 2, y + 3);
        pdf.text(formatDate(compra.fecha), margin + 35, y + 3);
        pdf.text(getBranchName(compra.sucursal_id), margin + 72, y + 3);
        pdf.text(getProveedorName(compra.proveedor_id), margin + 105, y + 3);
        pdf.text(`${compra.items.length} prod.`, margin + 138, y + 3);
        pdf.text(`$${formatAmount(compra.total)}`, colRight - 2, y + 3, { align: 'right' });
        y += 6;
      });

      // Pie de página
      const totalPages = pdf.internal.pages.length - 1;
      for (let p = 1; p <= totalPages; p++) {
        pdf.setPage(p);
        line(285);
        pdf.setFontSize(8);
        pdf.setTextColor(120);
        pdf.text(`Generado el ${new Date().toLocaleString('es-ES')}`, margin, 290);
        pdf.text(`Página ${p} de ${totalPages}`, colRight, 290, { align: 'right' });
      }

      pdf.save(`reporte-compras-${new Date().toISOString().split('T')[0]}.pdf`);
      toast.success('PDF generado correctamente');
    } catch (error) {
      console.error(error);
      toast.error('Error al generar el PDF');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const exportToXLSX = async () => {
    if (total === 0) return;
    try {
      const allCompras = await fetchAllForExport();
      if (!allCompras) return;
      const rows = allCompras.map(c => ({
        Factura: c.numero_factura,
        Fecha: formatDate(c.fecha),
        Sucursal: getBranchName(c.sucursal_id),
        Proveedor: getProveedorName(c.proveedor_id),
        Items: c.items.length,
        Subtotal: c.subtotal,
        Impuestos: c.impuestos,
        Total: c.total,
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = [
        { wch: 16 }, { wch: 18 }, { wch: 22 }, { wch: 24 },
        { wch: 8 }, { wch: 12 }, { wch: 12 }, { wch: 12 },
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Compras');
      XLSX.writeFile(wb, `compras_${dateFilter}_${new Date().toISOString().split('T')[0]}.xlsx`);
      toast.success('Reporte exportado exitosamente');
    } catch (error) {
      toast.error('Error al exportar el reporte');
    }
  };

  const { sortedItems: sortedCompras, sortConfig, requestSort } = useSortableData(items);
  const totalPages = Math.ceil(total / itemsPerPage);

  return (
    <PurchasesReportView
      loading={initialLoad}
      refreshing={loading}
      pagedCompras={sortedCompras}
      sortConfig={sortConfig}
      requestSort={requestSort}
      stats={stats}
      dailyData={dailyData}
      topProveedores={topProveedores}
      branches={branches}
      proveedores={proveedores}
      dateFilter={dateFilter}
      setDateFilter={(val) => { setDateFilter(val); setPage(1); }}
      branchFilter={branchFilter}
      setBranchFilter={(val) => { setBranchFilter(val); setPage(1); }}
      proveedorFilter={proveedorFilter}
      setProveedorFilter={(val) => { setProveedorFilter(val); setPage(1); }}
      customDateFrom={customDateFrom}
      setCustomDateFrom={(val) => { setCustomDateFrom(val); setPage(1); }}
      customDateTo={customDateTo}
      setCustomDateTo={(val) => { setCustomDateTo(val); setPage(1); }}
      onResetFilters={resetFilters}
      page={page}
      totalPages={totalPages}
      totalCount={total}
      itemsPerPage={itemsPerPage}
      onSetPage={setPage}
      generatingPdf={generatingPdf}
      handleExportPDF={handleExportPDF}
      exportToXLSX={exportToXLSX}
      formatDate={formatDate}
      formatTime={formatTime}
      formatAmount={formatAmount}
      getBranchName={getBranchName}
      getProveedorName={getProveedorName}
    />
  );
};

export default PurchasesReport;
