import React from 'react';
import { useTranslation } from 'react-i18next';
import { Area, AreaChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ErrorState } from '../../../components/ErrorState';
import { ListSkeleton } from '../../../components/ListSkeleton';
import { ShowToast } from '../../../context/appContextTypes';
import { DashboardDrilldown, DashboardKpi } from '../../../types';
import { downloadAuthenticatedFile } from '../../../utils/api';
import { formatLiters, formatNumber } from '../../../utils/format';
import { UseDashboardTabState } from './useDashboardTab';

// Fuelly (ornek_front.webp) grafik renk paleti
export const PALETTE = { consumption: '#2e87a4', stock: '#ff891a', cost: '#a5a5b3' };

export function formatDateTick(ymd: string): string {
  const parts = ymd.split('-');
  return parts.length === 3 ? `${parts[2]}.${parts[1]}` : ymd;
}

interface DashboardTabProps extends UseDashboardTabState {
  openDrilldown: (d: DashboardDrilldown) => void;
  showToast: ShowToast;
}

export const DashboardTab: React.FC<DashboardTabProps> = ({
  setDashboardDays,
  dashboardDays,
  isLoadingDashboard,
  dashboardError,
  loadDashboard,
  dashboard,
  openDrilldown,
  trendChartData,
  costChartData,
  showToast
}) => {
  const { t } = useTranslation();

  return (
    <div className="space-y-6" data-testid="dashboard-panel">
      <div className="flex items-center justify-end gap-2">
        <span className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">{t('customer.reports.dashboard.windowLabel')}</span>
        {[7, 30, 90].map((d) => (
          <button
            key={d}
            data-testid={`dashboard-days-${d}`}
            onClick={() => setDashboardDays(d)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              dashboardDays === d
                ? 'bg-primary-container text-on-primary-container'
                : 'bg-surface-container-low border border-outline-variant/10 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
            }`}
          >
            {t('customer.reports.dashboard.daysCount', { count: d })}
          </button>
        ))}
      </div>

      {isLoadingDashboard && <ListSkeleton rows={2} variant="cards" testId="dashboard-skeleton" />}
      {dashboardError && !isLoadingDashboard && (
        <ErrorState error={dashboardError} onRetry={() => loadDashboard(dashboardDays)} testId="dashboard-error" />
      )}

      {dashboard && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {(Object.entries(dashboard.kpis) as Array<[string, DashboardKpi]>).map(([key, kpi]) => (
              <button
                key={key}
                data-testid={`kpi-${key}`}
                onClick={() => openDrilldown(kpi.drilldown)}
                className="text-left bg-surface-container-low border border-outline-variant/10 border-l-4 border-l-primary rounded-lg p-5 space-y-1.5 hover:border-primary/40 hover:bg-surface-container-high/50 transition-all cursor-pointer shadow-sm"
              >
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-on-surface-variant block">{kpi.label}</span>
                <div className="text-xl font-black font-mono text-on-surface">
                  {formatNumber(kpi.value)} <span className="text-xs font-bold text-primary-container">{kpi.unit}</span>
                </div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-surface-container-low border border-outline-variant/10 rounded-xl p-6 space-y-4">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-[0.2em]">{t('customer.reports.dashboard.consumptionStockTrendTitle')}</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendChartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                    <XAxis dataKey="date" tickFormatter={formatDateTick} stroke="#6b7280" fontSize={10} tickLine={false} axisLine={false} />
                    <YAxis stroke="#6b7280" fontSize={10} tickLine={false} axisLine={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#ffffff', border: '1px solid #e5e7eb', borderRadius: '8px', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}
                      itemStyle={{ fontSize: '12px', fontWeight: 'bold' }}
                      labelStyle={{ color: '#6b7280', fontSize: '10px', marginBottom: '4px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Line type="monotone" dataKey="Tüketim" name={t('customer.reports.dashboard.seriesConsumption')} stroke={PALETTE.consumption} strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="Stok" name={t('customer.reports.dashboard.seriesStock')} stroke={PALETTE.stock} strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-6 space-y-4">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-[0.2em]">{t('customer.reports.dashboard.dailyCostTitle')}</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={costChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="costGlow" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={PALETTE.cost} stopOpacity={0.3} />
                        <stop offset="95%" stopColor={PALETTE.cost} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                    <XAxis dataKey="date" tickFormatter={formatDateTick} stroke="#6b7280" fontSize={10} tickLine={false} axisLine={false} />
                    <YAxis stroke="#6b7280" fontSize={10} tickLine={false} axisLine={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#ffffff', border: '1px solid #e5e7eb', borderRadius: '8px', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}
                      itemStyle={{ color: '#e06d06', fontSize: '12px', fontWeight: 'bold' }}
                      labelStyle={{ color: '#6b7280', fontSize: '10px', marginBottom: '4px' }}
                    />
                    <Area type="monotone" dataKey="Maliyet" name={t('customer.reports.dashboard.seriesCost')} stroke={PALETTE.cost} strokeWidth={2} fillOpacity={1} fill="url(#costGlow)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-6 space-y-3">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-[0.2em]">{t('customer.reports.dashboard.topVehiclesTitle')}</h3>
              <table className="w-full text-left text-xs">
                <tbody className="divide-y divide-outline-variant/10">
                  {dashboard.topVehicles.map((v) => (
                    <tr key={v.vehiclePlate} data-testid="top-vehicle-row" className="hover:bg-surface-container-high transition-colors cursor-pointer" onClick={() => openDrilldown(v.drilldown)}>
                      <td className="py-2.5 font-black text-primary font-mono">{v.vehiclePlate}</td>
                      <td className="py-2.5 text-right font-mono text-on-surface">{formatLiters(v.liters)}</td>
                      <td className="py-2.5 text-right font-mono text-on-surface-variant">{t('customer.reports.dashboard.refuelCount', { count: v.transactions })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-6 space-y-3">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-[0.2em]">{t('customer.reports.dashboard.tankFillSummaryTitle')}</h3>
              <div className="space-y-2.5 max-h-64 overflow-y-auto custom-scrollbar">
                {dashboard.tanks.map((tank) => (
                  <div key={tank.id} className="flex items-center justify-between text-xs py-1 border-b border-outline-variant/5 last:border-0">
                    <span className={`font-bold ${tank.isCritical ? 'text-red-600' : 'text-on-surface'}`}>{tank.tankName} ({tank.siteName})</span>
                    <span className="font-mono text-on-surface-variant">{tank.fillPct === null ? '—' : t('customer.reports.dashboard.fillPercent', { value: formatNumber(tank.fillPct, { digits: 0 }) })}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex gap-3">
            <button data-testid="dashboard-export-csv" onClick={() => downloadAuthenticatedFile(dashboard.exports.csv, `yonetici-ozeti-${new Date().toISOString().slice(0, 10)}.csv`).then(() => showToast(t('customer.reports.dashboard.csvDownloaded'), 'success')).catch((e) => showToast(e.message, 'error'))} className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/10 text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer">{t('customer.reports.dashboard.downloadCsv')}</button>
            <button data-testid="dashboard-export-pdf" onClick={() => downloadAuthenticatedFile(dashboard.exports.pdf, `yonetici-ozeti-${new Date().toISOString().slice(0, 10)}.pdf`).then(() => showToast(t('customer.reports.dashboard.pdfDownloaded'), 'success')).catch((e) => showToast(e.message, 'error'))} className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/10 text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer">{t('customer.reports.dashboard.downloadPdf')}</button>
          </div>
        </>
      )}
    </div>
  );
};
