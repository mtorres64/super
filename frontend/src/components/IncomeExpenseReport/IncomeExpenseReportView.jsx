import React, { useState, useEffect } from 'react';
import { Scale, TrendingUp, TrendingDown, Wallet, Calendar, RotateCcw, Building2, SlidersHorizontal, Filter } from 'lucide-react';
import DatePickerInput from '../ui/DatePickerInput';
import DropdownSelect from '../ui/DropdownSelect';

const DATE_FILTER_OPTIONS = [
  { value: 'month', label: 'Este mes', icon: Calendar },
  { value: 'year', label: 'Este año', icon: Calendar },
  { value: 'custom', label: 'Rango personalizado', icon: Calendar },
];
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, ReferenceLine,
} from 'recharts';

const fmt = (d) => `${d.getDate().toString().padStart(2,'0')}/${(d.getMonth()+1).toString().padStart(2,'0')}/${d.getFullYear()}`;

const CustomTooltip = ({ active, payload, label, formatMoney }) => {
  if (!active || !payload?.length) return null;
  const ingresos = payload.find(p => p.dataKey === 'ingresos')?.value ?? 0;
  const egresos  = payload.find(p => p.dataKey === 'egresos')?.value  ?? 0;
  const balance  = ingresos - egresos;
  return (
    <div className="bg-white border border-gray-200 rounded-lg shadow-lg p-3 text-sm min-w-[200px]">
      <p className="font-semibold text-gray-800 mb-2">{label}</p>
      <div className="flex justify-between gap-4">
        <span className="text-sky-500 font-medium">Ingresos</span>
        <span className="text-gray-700">${formatMoney(ingresos)}</span>
      </div>
      <div className="flex justify-between gap-4">
        <span className="text-indigo-600 font-medium">Egresos</span>
        <span className="text-gray-700">${formatMoney(egresos)}</span>
      </div>
      <div className="border-t border-gray-100 mt-2 pt-2 flex justify-between gap-4">
        <span className="font-semibold text-gray-600">Balance</span>
        <span className={`font-bold ${balance >= 0 ? 'text-green-600' : 'text-red-500'}`}>
          {balance >= 0 ? '+' : ''}${formatMoney(balance)}
        </span>
      </div>
    </div>
  );
};

const StatCard = ({ icon: Icon, label, value, color, refreshing }) => (
  <div className="rounded-2xl shadow p-4 flex items-center gap-4 relative" style={{ background: 'color-mix(in srgb, var(--primary) 3%, white)' }}>
    {refreshing && (
      <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-2xl">
        <div className="spinner w-6 h-6"></div>
      </div>
    )}
    <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${color}`}>
      <Icon className="w-5 h-5" />
    </div>
    <div>
      <p className="text-xs text-gray-500 mb-0.5">{label}</p>
      <p className="text-lg font-bold text-gray-800">{value}</p>
    </div>
  </div>
);

const IncomeExpenseReportView = ({
  dateFilter, setDateFilter,
  customDateFrom, setCustomDateFrom,
  customDateTo, setCustomDateTo,
  branchFilter, setBranchFilter,
  branches,
  data, loading, refreshing,
  formatMoney,
  onResetFilters,
}) => {
  const [chartColors, setChartColors] = useState({ primary: '#10b981', secondary: '#60a5fa' });

  useEffect(() => {
    const style = getComputedStyle(document.documentElement);
    const primary   = style.getPropertyValue('--primary').trim();
    const secondary = style.getPropertyValue('--secondary').trim();
    setChartColors({
      primary:   primary   || '#10b981',
      secondary: secondary || '#60a5fa',
    });
  }, []);

  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const hasActiveFilters = dateFilter !== 'month' || branchFilter !== 'all' || customDateFrom || customDateTo;

  const tickFormatter = (v) => {
    if (v === 0) return '$0';
    if (Math.abs(v) >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
    if (Math.abs(v) >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
    return `$${v}`;
  };

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:justify-between md:items-start mb-6 gap-3">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 mb-1 flex items-center gap-2">
            <Scale className="w-7 h-7 text-primary" />
            Reporte de ingresos y egresos
          </h1>
          <p className="text-gray-500 text-sm">Comparativa de ventas e ingresos vs compras y egresos</p>
        </div>
      </div>

      {/* Filtros */}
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
          <div className="hidden md:flex flex-wrap gap-3 items-end flex-1">
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <DropdownSelect
                icon={Calendar}
                value={dateFilter}
                onChange={setDateFilter}
                options={DATE_FILTER_OPTIONS}
                minWidth="13rem"
                className="flex-shrink-0"
              />
              {dateFilter === 'custom' && (
                <>
                  <DatePickerInput value={customDateFrom} onChange={setCustomDateFrom} style={{ width: '9rem' }} />
                  <DatePickerInput value={customDateTo} onChange={setCustomDateTo} style={{ width: '9rem' }} />
                </>
              )}
            </div>

            {branches.length > 0 && (
              <div>
                <label className="form-label mb-1">Sucursal</label>
                <DropdownSelect
                  icon={Building2}
                  value={branchFilter}
                  onChange={setBranchFilter}
                  minWidth="11rem"
                  options={[
                    { value: 'all', label: 'Todas', isDefault: true, triggerLabel: 'Sucursal', icon: Building2 },
                    ...branches.filter(b => b.activo).map(b => ({ value: b.id, label: b.nombre, icon: Building2 })),
                  ]}
                />
              </div>
            )}
            <button onClick={onResetFilters} className="btn btn-secondary btn-sm flex items-center gap-1.5 flex-shrink-0 ml-auto" title="Restablecer filtros">
              <RotateCcw className="w-3.5 h-3.5" />
              Restablecer
            </button>
          </div>
        </div>

        {/* Panel filtros móvil */}
        {showMobileFilters && (
          <div className="md:hidden mt-3 pt-3 border-t border-gray-100 flex flex-col gap-2">
            <DropdownSelect
              icon={Calendar}
              value={dateFilter}
              onChange={setDateFilter}
              options={DATE_FILTER_OPTIONS}
              onSelect={() => setShowMobileFilters(false)}
            />
            {dateFilter === 'custom' && (
              <div className="flex gap-2">
                <DatePickerInput value={customDateFrom} onChange={setCustomDateFrom} style={{ width: '100%' }} />
                <DatePickerInput value={customDateTo} onChange={setCustomDateTo} style={{ width: '100%' }} />
              </div>
            )}

            {branches.length > 0 && (
              <DropdownSelect
                icon={Building2}
                value={branchFilter}
                onChange={setBranchFilter}
                options={[
                  { value: 'all', label: 'Todas', isDefault: true, triggerLabel: 'Sucursal', icon: Building2 },
                  ...branches.filter(b => b.activo).map(b => ({ value: b.id, label: b.nombre, icon: Building2 })),
                ]}
                onSelect={() => setShowMobileFilters(false)}
              />
            )}

            {hasActiveFilters && (
              <button
                onClick={() => { onResetFilters(); setShowMobileFilters(false); }}
                className="btn btn-secondary btn-sm flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restablecer
              </button>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-48">
          <div className="spinner w-8 h-8" />
        </div>
      ) : !data ? null : (
        <>
          {/* Stat cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <StatCard
              icon={TrendingUp}
              label="Total ingresos"
              value={`$${formatMoney(data.total_ingresos)}`}
              color="bg-sky-50 text-sky-500"
              refreshing={refreshing}
            />
            <StatCard
              icon={TrendingDown}
              label="Total egresos"
              value={`$${formatMoney(data.total_egresos)}`}
              color="bg-indigo-50 text-indigo-600"
              refreshing={refreshing}
            />
            <StatCard
              icon={Wallet}
              label="Balance total"
              value={`$${formatMoney(data.balance_total)}`}
              color={data.balance_total >= 0 ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-500'}
              refreshing={refreshing}
            />
          </div>

          {/* Gráfico */}
          <div className="bg-white rounded-2xl shadow p-6 mb-6 relative">
            {refreshing && (
              <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-2xl">
                <div className="spinner w-6 h-6"></div>
              </div>
            )}
            <h3 className="text-base font-semibold text-gray-700 mb-4">
              Comparativa de ingresos y egresos
            </h3>
            {data.meses.length === 0 ? (
              <p className="text-center text-gray-400 py-12">No hay datos para el período seleccionado</p>
            ) : (
              <ResponsiveContainer width="100%" height={320}>
                <BarChart data={data.meses} margin={{ top: 5, right: 20, left: 10, bottom: 5 }} barGap={2}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                  <XAxis dataKey="mes_label" tick={{ fontSize: 12 }} />
                  <YAxis tickFormatter={tickFormatter} tick={{ fontSize: 11 }} width={70} />
                  <Tooltip content={<CustomTooltip formatMoney={formatMoney} />} />
                  <Legend
                    formatter={(value) => (
                      <span className="text-sm text-gray-600">{value}</span>
                    )}
                  />
                  <ReferenceLine y={0} stroke="#e5e7eb" />
                  <Bar dataKey="ingresos" name="Ventas e Ingresos" fill={chartColors.primary}   radius={[4, 4, 0, 0]} maxBarSize={48} />
                  <Bar dataKey="egresos"  name="Compras y Egresos" fill={chartColors.secondary} radius={[4, 4, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Tabla mensual */}
          {data.meses.length > 0 && (
            <div className="bg-white rounded-2xl shadow overflow-hidden relative">
              {refreshing && (
                <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-10 rounded-2xl">
                  <div className="spinner w-6 h-6"></div>
                </div>
              )}
              <div className="px-4 py-3 border-b border-gray-200">
                <h3 className="text-base font-semibold text-gray-700">Detalle mensual</h3>
              </div>
              <div className="overflow-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="px-4 py-2 text-left text-xs font-semibold text-gray-500 uppercase">Mes</th>
                      <th className="px-4 py-2 text-right text-xs font-semibold text-sky-500 uppercase">Ingresos</th>
                      <th className="px-4 py-2 text-right text-xs font-semibold text-indigo-600 uppercase">Egresos</th>
                      <th className="px-4 py-2 text-right text-xs font-semibold text-gray-500 uppercase">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.meses.map((row, i) => (
                      <tr key={row.mes} className={`border-b border-gray-100 ${i % 2 === 0 ? '' : 'bg-gray-50/40'}`}>
                        <td className="px-4 py-2 font-medium text-gray-800">{row.mes_label}</td>
                        <td className="px-4 py-2 text-right text-sky-600 font-medium">${formatMoney(row.ingresos)}</td>
                        <td className="px-4 py-2 text-right text-indigo-600">${formatMoney(row.egresos)}</td>
                        <td className={`px-4 py-2 text-right font-semibold ${row.balance >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                          {row.balance >= 0 ? '+' : ''}${formatMoney(row.balance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-gray-50 border-t-2 border-gray-200">
                    <tr>
                      <td className="px-4 py-2 font-bold text-gray-700">Total</td>
                      <td className="px-4 py-2 text-right font-bold text-sky-600">${formatMoney(data.total_ingresos)}</td>
                      <td className="px-4 py-2 text-right font-bold text-indigo-600">${formatMoney(data.total_egresos)}</td>
                      <td className={`px-4 py-2 text-right font-bold ${data.balance_total >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                        {data.balance_total >= 0 ? '+' : ''}${formatMoney(data.balance_total)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default IncomeExpenseReportView;
