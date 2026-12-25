import React from 'react';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import axios from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { renderWithProviders } from '../../../testUtils';
import PurchasesReport from '../index';

// ── Mocks de módulos pesados ────────────────────────────────────────────────

jest.mock('jspdf', () => {
  const mockPdfInstance = {
    setFillColor: jest.fn(),
    rect: jest.fn(),
    setTextColor: jest.fn(),
    setFontSize: jest.fn(),
    setFont: jest.fn(),
    text: jest.fn(),
    line: jest.fn(),
    setDrawColor: jest.fn(),
    addPage: jest.fn(),
    setPage: jest.fn(),
    splitTextToSize: jest.fn(() => ['']),
    save: jest.fn(),
    internal: { pages: [null, null] },
  };
  return { __esModule: true, default: jest.fn(() => mockPdfInstance) };
});

jest.mock('xlsx', () => ({
  utils: {
    book_new: jest.fn(() => ({})),
    json_to_sheet: jest.fn(() => ({})),
    book_append_sheet: jest.fn(),
  },
  writeFile: jest.fn(),
}));

jest.mock('recharts', () => {
  const React = require('react');
  const Noop = ({ children }) => React.createElement('div', null, children);
  return {
    ResponsiveContainer: Noop,
    BarChart: Noop,
    Bar: Noop,
    XAxis: Noop,
    YAxis: Noop,
    CartesianGrid: Noop,
    Tooltip: Noop,
  };
});

jest.mock('../../Pagination', () => {
  const React = require('react');
  return function Pagination({ currentPage, totalPages, onPageChange }) {
    if (totalPages <= 1) return null;
    return React.createElement('div', { 'data-testid': 'pagination' },
      React.createElement('span', null, `Página ${currentPage} de ${totalPages}`),
      React.createElement('button', { onClick: () => onPageChange(currentPage + 1) }, 'Siguiente')
    );
  };
});

jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn(), info: jest.fn() } }));

// ── Helpers de datos ────────────────────────────────────────────────────────

const TODAY = new Date().toISOString();

const makeCompra = (overrides = {}) => ({
  id: 'compra-1',
  numero_factura: 'FC-C001',
  fecha: TODAY,
  sucursal_id: null,
  proveedor_id: 'prov-1',
  subtotal: 800,
  impuestos: 168,
  total: 968,
  items: [
    { producto_id: 'p1', nombre: 'Insumo A', cantidad: 10, precio_unitario: 80 },
  ],
  ...overrides,
});

// GET /reportes/compras ahora devuelve página + stats calculados en el backend
// sobre todo el rango filtrado (no solo la página) — ver server.py
// get_reporte_compras. Este helper arma esa forma a partir de una lista de
// "compras" de prueba, como hacía antes el filtrado en memoria del cliente.
const statsFromItems = (items) => {
  const totalCompras = items.length;
  const totalGastado = items.reduce((s, c) => s + (c.total || 0), 0);
  const promedio = totalCompras > 0 ? totalGastado / totalCompras : 0;
  const byProveedor = {};
  items.forEach(c => {
    const key = c.proveedor_id || 'sin_proveedor';
    if (!byProveedor[key]) byProveedor[key] = { count: 0, total: 0, nombre: key === 'sin_proveedor' ? 'Sin proveedor' : 'Proveedor Alfa' };
    byProveedor[key].count++;
    byProveedor[key].total += c.total || 0;
  });
  const byBranch = {};
  items.forEach(c => {
    const key = c.sucursal_id || 'sin_sucursal';
    if (!byBranch[key]) byBranch[key] = { count: 0, total: 0, nombre: key === 'sin_sucursal' ? 'Sin sucursal' : key };
    byBranch[key].count++;
    byBranch[key].total += c.total || 0;
  });
  return { totalCompras, totalGastado, promedio, byProveedor, byBranch };
};

const reportResponse = (items, extra = {}) => ({
  items,
  total: items.length,
  page: 1,
  per_page: 20,
  stats: statsFromItems(items),
  daily: [],
  topProveedores: [],
  ...extra,
});

const BRANCHES = [{ id: 'b1', nombre: 'Sucursal Norte' }];
const PROVEEDORES = [{ id: 'prov-1', nombre: 'Proveedor Alfa' }];

// ── Setup del mock adapter ──────────────────────────────────────────────────

const mock = new MockAdapter(axios);

beforeEach(() => {
  mock.reset();
  mock.onGet(/\/api\/branches/).reply(200, BRANCHES);
  mock.onGet(/\/api\/proveedores/).reply(200, PROVEEDORES);
  mock.onGet(/\/api\/config/).reply(200, { items_per_page: 20 });
});

afterAll(() => mock.restore());

// ── Tests ───────────────────────────────────────────────────────────────────

describe('PurchasesReport', () => {

  // 1. Carga y muestra compras
  describe('carga de compras', () => {
    it('muestra el spinner mientras carga', () => {
      mock.onGet(/\/api\/reportes\/compras/).reply(() => new Promise(() => {}));
      renderWithProviders(<PurchasesReport />);
      expect(document.querySelector('.spinner')).toBeInTheDocument();
    });

    it('muestra el título de la página tras cargar', async () => {
      mock.onGet(/\/api\/reportes\/compras/).reply(200, reportResponse([]));
      renderWithProviders(<PurchasesReport />);
      await waitFor(() => {
        expect(screen.getByText('Reporte de Compras')).toBeInTheDocument();
      });
    });

    it('muestra compras una vez cargadas', async () => {
      mock.onGet(/\/api\/reportes\/compras/).reply(200, reportResponse([makeCompra()]));
      renderWithProviders(<PurchasesReport />);
      await waitFor(() => {
        expect(screen.getByText('FC-C001')).toBeInTheDocument();
      });
    });

    it('muestra el nombre del proveedor en la tabla', async () => {
      mock.onGet(/\/api\/reportes\/compras/).reply(200, reportResponse([makeCompra()]));
      renderWithProviders(<PurchasesReport />);
      await waitFor(() => {
        expect(screen.getByText('Proveedor Alfa')).toBeInTheDocument();
      });
    });

    it('muestra mensaje vacío cuando no hay compras en el período', async () => {
      mock.onGet(/\/api\/reportes\/compras/).reply(200, reportResponse([]));
      renderWithProviders(<PurchasesReport />);
      await waitFor(() => {
        expect(screen.getByText(/No hay compras en el periodo seleccionado/i)).toBeInTheDocument();
      });
    });
  });

  // 2. Filtros — ahora el backend filtra por rango de fechas/sucursal/proveedor:
  // la UI solo cambia qué params se mandan, el mock responde según esos params.
  describe('filtros', () => {
    it('filtra a "Todas" y muestra compras antiguas', async () => {
      const pad = (n) => String(n).padStart(2, '0');
      const today = new Date();
      const monthAgo = new Date(today);
      monthAgo.setMonth(monthAgo.getMonth() - 1);
      const monthAgoStr = `${monthAgo.getFullYear()}-${pad(monthAgo.getMonth() + 1)}-${pad(monthAgo.getDate())}`;

      const recentCompra = makeCompra({ id: 'c-recent', numero_factura: 'FC-RECENT', fecha: TODAY });
      const oldCompra = makeCompra({
        id: 'c-old',
        numero_factura: 'FC-OLD',
        fecha: '2020-06-15T10:00:00',
      });

      // Con filtro "month" (default) el backend no devuelve la compra vieja;
      // con "Todas" (rango de ~1 año) sí.
      mock.onGet(/\/api\/reportes\/compras/).reply((config) => {
        if (config.params.fecha_desde === monthAgoStr) {
          return [200, reportResponse([recentCompra])];
        }
        return [200, reportResponse([recentCompra, oldCompra])];
      });
      renderWithProviders(<PurchasesReport />);

      await waitFor(() => screen.getByText('Reporte de Compras'));
      await waitFor(() => expect(screen.getByText('FC-RECENT')).toBeInTheDocument());
      expect(screen.queryByText('FC-OLD')).not.toBeInTheDocument();

      const dateSelect = screen.getAllByRole('combobox').find(s =>
        Array.from(s.options || []).some(o => o.value === 'all')
      );
      fireEvent.change(dateSelect, { target: { value: 'all' } });

      await waitFor(() => {
        expect(screen.getByText('FC-OLD')).toBeInTheDocument();
      });
    });

    it('filtra por proveedor', async () => {
      const compra1 = makeCompra({ id: 'c1', numero_factura: 'FC-P1', proveedor_id: 'prov-1', fecha: TODAY });
      const compra2 = makeCompra({ id: 'c2', numero_factura: 'FC-P2', proveedor_id: 'prov-2', fecha: TODAY });
      mock.onGet(/\/api\/proveedores/).reply(200, [
        { id: 'prov-1', nombre: 'Proveedor Alfa' },
        { id: 'prov-2', nombre: 'Proveedor Beta' },
      ]);
      mock.onGet(/\/api\/reportes\/compras/).reply((config) => {
        if (config.params.proveedor_id === 'prov-2') return [200, reportResponse([compra2])];
        return [200, reportResponse([compra1, compra2])];
      });
      renderWithProviders(<PurchasesReport />);

      await waitFor(() => expect(screen.getByText('FC-P1')).toBeInTheDocument());

      const provSelect = screen.getAllByRole('combobox').find(s =>
        Array.from(s.options || []).some(o => o.value === 'prov-2')
      );
      fireEvent.change(provSelect, { target: { value: 'prov-2' } });

      await waitFor(() => {
        expect(screen.queryByText('FC-P1')).not.toBeInTheDocument();
        expect(screen.getByText('FC-P2')).toBeInTheDocument();
      });
    });

    it('filtra por sucursal', async () => {
      const compraB1 = makeCompra({ id: 'cB1', numero_factura: 'FC-B1', sucursal_id: 'b1', fecha: TODAY });
      const compraSinSuc = makeCompra({ id: 'cSin', numero_factura: 'FC-SIN', sucursal_id: null, fecha: TODAY });
      mock.onGet(/\/api\/reportes\/compras/).reply((config) => {
        if (config.params.sucursal_id === 'b1') return [200, reportResponse([compraB1])];
        return [200, reportResponse([compraB1, compraSinSuc])];
      });
      renderWithProviders(<PurchasesReport />);

      await waitFor(() => expect(screen.getByText('FC-B1')).toBeInTheDocument());

      const branchSelect = screen.getAllByRole('combobox').find(s =>
        Array.from(s.options || []).some(o => o.value === 'b1')
      );
      fireEvent.change(branchSelect, { target: { value: 'b1' } });

      await waitFor(() => {
        expect(screen.getByText('FC-B1')).toBeInTheDocument();
        expect(screen.queryByText('FC-SIN')).not.toBeInTheDocument();
      });
    });

    it('muestra inputs de fecha para rango personalizado', async () => {
      mock.onGet(/\/api\/reportes\/compras/).reply(200, reportResponse([]));
      renderWithProviders(<PurchasesReport />);
      await waitFor(() => screen.getByText('Reporte de Compras'));

      const selects = screen.getAllByRole('combobox');
      const dateSelect = selects.find(s =>
        Array.from(s.options || []).some(o => o.value === 'custom')
      );
      fireEvent.change(dateSelect, { target: { value: 'custom' } });

      const dateInputs = screen.getAllByDisplayValue('').filter(i => i.type === 'date');
      expect(dateInputs.length).toBeGreaterThanOrEqual(2);
    });
  });

  // 3. Estadísticas
  describe('estadísticas', () => {
    it('muestra el total de compras correcto', async () => {
      mock.onGet(/\/api\/reportes\/compras/).reply(200, reportResponse([
        makeCompra({ id: 'c1', total: 500, fecha: TODAY }),
        makeCompra({ id: 'c2', numero_factura: 'FC-C002', total: 300, fecha: TODAY }),
      ]));
      renderWithProviders(<PurchasesReport />);

      await waitFor(() => {
        const statValues = document.querySelectorAll('.stat-value');
        const totalCard = Array.from(statValues).find(c => c.textContent === '2');
        expect(totalCard).toBeInTheDocument();
      });
    });

    it('muestra el total gastado correcto', async () => {
      mock.onGet(/\/api\/reportes\/compras/).reply(200, reportResponse([
        makeCompra({ id: 'c1', total: 400, fecha: TODAY }),
        makeCompra({ id: 'c2', numero_factura: 'FC-C002', total: 600, fecha: TODAY }),
      ]));
      renderWithProviders(<PurchasesReport />);

      await waitFor(() => {
        // Total gastado = $1000
        expect(screen.getByText(/\$1\.000|\$1000/)).toBeInTheDocument();
      });
    });

    it('muestra el promedio correcto', async () => {
      mock.onGet(/\/api\/reportes\/compras/).reply(200, reportResponse([
        makeCompra({ id: 'c1', total: 200, fecha: TODAY }),
        makeCompra({ id: 'c2', numero_factura: 'FC-C002', total: 400, fecha: TODAY }),
      ]));
      renderWithProviders(<PurchasesReport />);

      await waitFor(() => {
        // Promedio = $300
        expect(screen.getByText(/\$300/)).toBeInTheDocument();
      });
    });

    it('muestra etiquetas de estadísticas', async () => {
      mock.onGet(/\/api\/reportes\/compras/).reply(200, reportResponse([]));
      renderWithProviders(<PurchasesReport />);

      await waitFor(() => {
        expect(screen.getByText('Total Compras')).toBeInTheDocument();
        expect(screen.getByText('Total Gastado')).toBeInTheDocument();
        expect(screen.getByText('Compra Promedio')).toBeInTheDocument();
      });
    });
  });

  // 4. Exportar PDF
  describe('exportar PDF', () => {
    it('llama a jsPDF al hacer click en Descargar PDF', async () => {
      const jsPDF = require('jspdf').default;
      mock.onGet(/\/api\/reportes\/compras/).reply(200, reportResponse([makeCompra({ fecha: TODAY })]));
      renderWithProviders(<PurchasesReport />);

      await waitFor(() => screen.getByText('FC-C001'));

      fireEvent.click(screen.getByRole('button', { name: /Descargar PDF/i }));

      await waitFor(() => {
        expect(jsPDF).toHaveBeenCalled();
      });
    });

    it('el botón PDF está deshabilitado cuando no hay compras', async () => {
      mock.onGet(/\/api\/reportes\/compras/).reply(200, reportResponse([]));
      renderWithProviders(<PurchasesReport />);

      await waitFor(() => screen.getByText('Reporte de Compras'));
      expect(screen.getByRole('button', { name: /Descargar PDF/i })).toBeDisabled();
    });
  });

  // 5. Exportar XLSX
  describe('exportar XLSX', () => {
    it('llama a xlsx.writeFile al hacer click en Exportar Excel', async () => {
      const XLSX = require('xlsx');
      mock.onGet(/\/api\/reportes\/compras/).reply(200, reportResponse([makeCompra({ fecha: TODAY })]));
      renderWithProviders(<PurchasesReport />);

      await waitFor(() => screen.getByText('FC-C001'));

      fireEvent.click(screen.getByRole('button', { name: /Exportar Excel/i }));

      await waitFor(() => {
        expect(XLSX.writeFile).toHaveBeenCalled();
      });
    });

    it('el botón Excel está deshabilitado cuando no hay compras', async () => {
      mock.onGet(/\/api\/reportes\/compras/).reply(200, reportResponse([]));
      renderWithProviders(<PurchasesReport />);

      await waitFor(() => screen.getByText('Reporte de Compras'));
      expect(screen.getByRole('button', { name: /Exportar Excel/i })).toBeDisabled();
    });
  });

  // 6. Paginación — la pagina el backend: la página visible trae solo
  // `per_page` filas, y `total` es el conteo real sobre todo el rango.
  describe('paginación', () => {
    it('muestra paginación cuando hay más compras que items_per_page', async () => {
      mock.onGet(/\/api\/config/).reply(200, { items_per_page: 2 });
      const allCompras = Array.from({ length: 5 }, (_, i) =>
        makeCompra({ id: `c${i}`, numero_factura: `FC-00${i}`, fecha: TODAY })
      );
      mock.onGet(/\/api\/reportes\/compras/).reply((config) => {
        const page = Number(config.params.page) || 1;
        const perPage = Number(config.params.per_page) || 2;
        const slice = allCompras.slice((page - 1) * perPage, page * perPage);
        return [200, reportResponse(slice, { total: allCompras.length })];
      });
      renderWithProviders(<PurchasesReport />);

      await waitFor(() => {
        expect(screen.getByTestId('pagination')).toBeInTheDocument();
      });
    });

    it('avanza a la siguiente página al hacer click', async () => {
      mock.onGet(/\/api\/config/).reply(200, { items_per_page: 2 });
      const allCompras = Array.from({ length: 4 }, (_, i) =>
        makeCompra({ id: `c${i}`, numero_factura: `FC-${String(i).padStart(3, '0')}`, fecha: TODAY })
      );
      mock.onGet(/\/api\/reportes\/compras/).reply((config) => {
        const page = Number(config.params.page) || 1;
        const perPage = Number(config.params.per_page) || 2;
        const slice = allCompras.slice((page - 1) * perPage, page * perPage);
        return [200, reportResponse(slice, { total: allCompras.length })];
      });
      renderWithProviders(<PurchasesReport />);

      await waitFor(() => screen.getByTestId('pagination'));

      fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }));

      await waitFor(() => {
        expect(screen.getByText(/Página 2/)).toBeInTheDocument();
      });
    });
  });
});
