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

// Okabe-Ito renk körlüğüne uygun kategorik palet (dashboard AC'si: "renk
// körlüğüne uygun palet") — bu kod tabanında önceden hiç çok-serili bir
// grafik yoktu (OverviewPage'in tek serisi tek sabit renk kullanıyordu).
export const PALETTE = { consumption: '#56B4E9', stock: '#009E73', cost: '#E69F00' };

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
        <span className="text-xs text-[#d5c4ab]">{t('customer.reports.dashboard.windowLabel')}</span>
        {[7, 30, 90].map((d) => (
          <button
            key={d}
            data-testid={`dashboard-days-${d}`}
            onClick={() => setDashboardDays(d)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold ${dashboardDays === d ? 'bg-[#ffdca1] text-[#412d00]' : 'bg-[#20201f] text-[#d5c4ab]'}`}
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
                className="text-left bg-[#1c1b1b] border border-[#353535] rounded-2xl p-4 space-y-1 hover:border-[#ffdca1] transition-colors"
              >
                <span className="text-[10px] text-[#d5c4ab] uppercase tracking-wider font-bold">{kpi.label}</span>
                <div className="text-xl font-extrabold font-mono text-[#e5e2e1]">
                  {formatNumber(kpi.value)} <span className="text-xs text-[#d5c4ab]">{kpi.unit}</span>
                </div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-4">
              <h3 className="text-sm font-extrabold text-[#e5e2e1] uppercase">{t('customer.reports.dashboard.consumptionStockTrendTitle')}</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendChartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#353535" vertical={false} />
                    <XAxis dataKey="date" tickFormatter={formatDateTick} stroke="#d5c4ab" fontSize={11} tickLine={false} />
                    <YAxis stroke="#d5c4ab" fontSize={11} tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: '#131313', borderColor: '#353535', borderRadius: '12px', fontSize: '12px' }} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Line type="monotone" dataKey="Tüketim" name={t('customer.reports.dashboard.seriesConsumption')} stroke={PALETTE.consumption} strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="Stok" name={t('customer.reports.dashboard.seriesStock')} stroke={PALETTE.stock} strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-4">
              <h3 className="text-sm font-extrabold text-[#e5e2e1] uppercase">{t('customer.reports.dashboard.dailyCostTitle')}</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={costChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="costGlow" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={PALETTE.cost} stopOpacity={0.3} />
                        <stop offset="95%" stopColor={PALETTE.cost} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#353535" vertical={false} />
                    <XAxis dataKey="date" tickFormatter={formatDateTick} stroke="#d5c4ab" fontSize={11} tickLine={false} />
                    <YAxis stroke="#d5c4ab" fontSize={11} tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: '#131313', borderColor: '#353535', borderRadius: '12px', fontSize: '12px' }} />
                    <Area type="monotone" dataKey="Maliyet" name={t('customer.reports.dashboard.seriesCost')} stroke={PALETTE.cost} strokeWidth={2} fillOpacity={1} fill="url(#costGlow)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-3">
              <h3 className="text-sm font-extrabold text-[#e5e2e1] uppercase">{t('customer.reports.dashboard.topVehiclesTitle')}</h3>
              <table className="w-full text-left text-xs">
                <tbody className="divide-y divide-[#353535]">
                  {dashboard.topVehicles.map((v) => (
                    <tr key={v.vehiclePlate} data-testid="top-vehicle-row" className="hover:bg-[#282726] cursor-pointer" onClick={() => openDrilldown(v.drilldown)}>
                      <td className="py-2 font-black text-[#ffdca1]">{v.vehiclePlate}</td>
                      <td className="py-2 text-right font-mono text-[#e5e2e1]">{formatLiters(v.liters)}</td>
                      <td className="py-2 text-right font-mono text-[#d5c4ab]">{t('customer.reports.dashboard.refuelCount', { count: v.transactions })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-3">
              <h3 className="text-sm font-extrabold text-[#e5e2e1] uppercase">{t('customer.reports.dashboard.tankFillSummaryTitle')}</h3>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {dashboard.tanks.map((tank) => (
                  <div key={tank.id} className="flex items-center justify-between text-xs">
                    <span className={`font-bold ${tank.isCritical ? 'text-[#ffb4ab]' : 'text-[#e5e2e1]'}`}>{tank.tankName} ({tank.siteName})</span>
                    <span className="font-mono text-[#d5c4ab]">{tank.fillPct === null ? '—' : t('customer.reports.dashboard.fillPercent', { value: formatNumber(tank.fillPct, { digits: 0 }) })}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex gap-3">
            <button data-testid="dashboard-export-csv" onClick={() => downloadAuthenticatedFile(dashboard.exports.csv, `yonetici-ozeti-${new Date().toISOString().slice(0, 10)}.csv`).then(() => showToast(t('customer.reports.dashboard.csvDownloaded'), 'success')).catch((e) => showToast(e.message, 'error'))} className="px-4 py-2 bg-[#20201f] text-[#d5c4ab] rounded-xl text-xs font-bold hover:text-[#e5e2e1]">{t('customer.reports.dashboard.downloadCsv')}</button>
            <button data-testid="dashboard-export-pdf" onClick={() => downloadAuthenticatedFile(dashboard.exports.pdf, `yonetici-ozeti-${new Date().toISOString().slice(0, 10)}.pdf`).then(() => showToast(t('customer.reports.dashboard.pdfDownloaded'), 'success')).catch((e) => showToast(e.message, 'error'))} className="px-4 py-2 bg-[#20201f] text-[#d5c4ab] rounded-xl text-xs font-bold hover:text-[#e5e2e1]">{t('customer.reports.dashboard.downloadPdf')}</button>
          </div>
        </>
      )}
    </div>
  );
};
