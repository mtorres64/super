import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { API } from '../../App';
import { formatAmount, parseApiDate } from '../../lib/utils';
import { Eye, Archive, Building2, User, SlidersHorizontal, Filter } from 'lucide-react';
import Pagination from '../Pagination';
import DropdownSelect from '../ui/DropdownSelect';

const CashReportsTab = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [branches, setBranches] = useState([]);
  const [branchFilter, setBranchFilter] = useState(location.state?.branchFilter ?? '');
  const [users, setUsers] = useState([]);
  const [userFilter, setUserFilter] = useState(location.state?.userFilter ?? '');
  const [config, setConfig] = useState(null);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const hasActiveFilters = !!branchFilter || !!userFilter;

  useEffect(() => {
    fetchBranches();
    fetchUsers();
    axios.get(`${API}/config`).then(r => setConfig(r.data)).catch(() => setConfig({}));
  }, []);

  useEffect(() => {
    if (config === null) return;
    fetchSessions(page);
  }, [page, branchFilter, userFilter, config]);

  const fetchBranches = async () => {
    try {
      const res = await axios.get(`${API}/branches`);
      setBranches(res.data.filter(b => b.activo));
    } catch {}
  };

  const fetchUsers = async () => {
    try {
      const res = await axios.get(`${API}/users`);
      setUsers(res.data);
    } catch {}
  };

  const fetchSessions = async (p = 1) => {
    const perPage = config?.items_per_page || 10;
    setLoading(true);
    try {
      const params = { page: p, per_page: perPage };
      if (branchFilter) params.branch_id = branchFilter;
      if (userFilter)   params.user_id   = userFilter;
      const res = await axios.get(`${API}/cash-sessions/history`, { params });
      setSessions(res.data.items);
      setTotal(res.data.total);
      setTotalPages(res.data.total_pages);
    } catch {}
    finally { setLoading(false); }
  };

  const formatDate = (iso) => {
    if (!iso) return '—';
    return parseApiDate(iso).toLocaleString('es-AR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
      timeZone: 'America/Argentina/Buenos_Aires',
    });
  };

  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-gray-900 mb-1 flex items-center gap-2">
          <Archive className="w-7 h-7 text-primary" />
          Reportes de Caja
        </h1>
        <p className="text-gray-500 text-sm">Historial de sesiones y arqueos de caja</p>
      </div>

      {/* Filtros */}
      {(branches.length > 1 || users.length > 0) && (
        <div className="bg-white rounded-2xl shadow p-4 mb-6">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-gray-500" />
              <span className="font-medium text-gray-700">Filtrar por:</span>
            </div>

            {/* Botón filtros — solo mobile */}
            <button
              type="button"
              onClick={() => setShowMobileFilters(v => !v)}
              className="md:!hidden btn btn-secondary relative flex-shrink-0 ml-auto"
            >
              <SlidersHorizontal className="w-4 h-4" />
              {hasActiveFilters && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-blue-500 rounded-full border-2 border-white" />
              )}
            </button>

            {/* Filtros inline — solo desktop */}
            <div className="hidden md:flex flex-wrap gap-3 items-center flex-1">
              {branches.length > 1 && (
                <DropdownSelect
                  icon={Building2}
                  value={branchFilter}
                  onChange={(v) => { setBranchFilter(v); setPage(1); }}
                  minWidth="12rem"
                  options={[
                    { value: '', label: 'Todas las sucursales', isDefault: true, triggerLabel: 'Sucursal', icon: Building2 },
                    ...branches.map(b => ({ value: b.id, label: b.nombre, icon: Building2 })),
                  ]}
                />
              )}
              {users.length > 0 && (
                <DropdownSelect
                  icon={User}
                  value={userFilter}
                  onChange={(v) => { setUserFilter(v); setPage(1); }}
                  minWidth="12rem"
                  options={[
                    { value: '', label: 'Todos los usuarios', isDefault: true, triggerLabel: 'Usuario', icon: User },
                    ...users.map(u => ({ value: u.id, label: u.nombre, icon: User })),
                  ]}
                />
              )}
            </div>
          </div>

          {/* Panel filtros móvil */}
          {showMobileFilters && (
            <div className="md:hidden mt-3 pt-3 border-t border-gray-100 flex flex-col gap-2">
              {branches.length > 1 && (
                <DropdownSelect
                  icon={Building2}
                  value={branchFilter}
                  onChange={(v) => { setBranchFilter(v); setPage(1); }}
                  options={[
                    { value: '', label: 'Todas las sucursales', isDefault: true, triggerLabel: 'Sucursal', icon: Building2 },
                    ...branches.map(b => ({ value: b.id, label: b.nombre, icon: Building2 })),
                  ]}
                  onSelect={() => setShowMobileFilters(false)}
                />
              )}
              {users.length > 0 && (
                <DropdownSelect
                  icon={User}
                  value={userFilter}
                  onChange={(v) => { setUserFilter(v); setPage(1); }}
                  options={[
                    { value: '', label: 'Todos los usuarios', isDefault: true, triggerLabel: 'Usuario', icon: User },
                    ...users.map(u => ({ value: u.id, label: u.nombre, icon: User })),
                  ]}
                  onSelect={() => setShowMobileFilters(false)}
                />
              )}
            </div>
          )}
        </div>
      )}

      <div className="table-container">
        <div className="p-4 border-b border-gray-200">
          <h3 className="text-base font-semibold text-gray-900">
            Sesiones de caja ({total})
          </h3>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-40">
            <div className="spinner w-8 h-8" />
          </div>
        ) : sessions.length === 0 ? (
          <div className="text-center py-12">
            <Archive className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500">No hay sesiones registradas</p>
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Cajero</th>
                <th className="hidden md:table-cell">Sucursal</th>
                <th className="hidden lg:table-cell">Apertura</th>
                <th className="hidden lg:table-cell">Cierre</th>
                <th style={{ textAlign: 'right' }}>Ventas</th>
                <th style={{ textAlign: 'right' }} className="hidden md:table-cell">Diferencia</th>
                <th style={{ textAlign: 'center' }}>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {sessions.map(s => {
                const isOpen = s.status === 'abierta';
                return (
                  <tr key={s.id}>
                    <td data-mobile="title">
                      <span className="font-medium text-gray-800">{s.user_nombre || '—'}</span>
                    </td>
                    <td className="hidden md:table-cell text-gray-600">{s.branch_nombre || '—'}</td>
                    <td className="hidden lg:table-cell text-gray-600 text-sm">{formatDate(s.fecha_apertura)}</td>
                    <td className="hidden lg:table-cell text-gray-600 text-sm">{s.fecha_cierre ? formatDate(s.fecha_cierre) : '—'}</td>
                    <td className="text-right font-medium text-gray-800">${formatAmount(s.monto_ventas)}</td>
                    <td className="hidden md:table-cell text-right">
                      {s.diferencia != null ? (
                        <span className={s.diferencia >= 0 ? 'text-green-600 font-medium' : 'text-red-600 font-medium'}>
                          {s.diferencia >= 0 ? '+' : ''}${formatAmount(s.diferencia)}
                        </span>
                      ) : '—'}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {isOpen ? (
                        <span className="px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800">Abierta</span>
                      ) : (
                        <span className="px-2 py-1 text-xs font-medium rounded-full bg-gray-100 text-gray-700">Cerrada</span>
                      )}
                    </td>
                    <td data-mobile="actions">
                      <div className="flex justify-end">
                        <button
                          onClick={() => navigate(`/cash-report/${s.id}`, { state: { branchFilter, userFilter } })}
                          className="btn btn-primary btn-sm"
                          title="Ver reporte"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Ver</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalItems={total}
          itemsPerPage={config?.items_per_page || 10}
          onPageChange={setPage}
          itemName="sesiones"
        />
      </div>
    </div>
  );
};

export default CashReportsTab;
