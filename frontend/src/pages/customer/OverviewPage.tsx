import React, { useState, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Fuel, Truck, Database, TrendingUp, History, PlusCircle, X, Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { FleetComplianceWidget } from '../../components/widgets/FleetComplianceWidget';
import { useEscapeToClose } from '../../hooks/useEscapeToClose';
import { formatNumber, formatLiters } from '../../utils/format';
import { gsap, useGSAP, prefersReducedMotion, isJsdomEnv } from '../../utils/gsap';
import { AnimatedContent, CountUp, SpotlightCard } from '../../components/reactbits';
import { NumericInput } from '../../components/ui/form';

export const OverviewPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    currentCompany,
    selectedSiteFilter,
    tanks,
    transactions,
    vehicles,
    addFuelTransaction,
    isManagerMode,
    currentUser
  } = useApp();

  // Modal State for Quick Fuel Log
  const [isRefuelModalOpen, setIsRefuelModalOpen] = useState(false);
  useEscapeToClose(() => setIsRefuelModalOpen(false), isRefuelModalOpen);
  const [refuelPlate, setRefuelPlate] = useState(vehicles[0]?.plate || '34 CTP 82');
  const [refuelDriver, setRefuelDriver] = useState('Ahmet Yılmaz');
  const [refuelSite, setRefuelSite] = useState(currentCompany.sites[0]?.name || 'Gebze Ana Şantiye');
  const [refuelTank] = useState(tanks[0]?.name || 'Gebze Ana Tank (T-1)');
  const [refuelLiters, setRefuelLiters] = useState<number>(250);
  const [isSubmittingRefuel, setIsSubmittingRefuel] = useState(false);
  const refuelInFlightRef = useRef(false);
  const pageRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (!pageRef.current || prefersReducedMotion() || isJsdomEnv()) return;
      gsap.fromTo(
        '[data-kpi-card]',
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.24, stagger: 0.04, ease: 'power2.out', clearProps: 'transform,opacity' }
      );
    },
    { scope: pageRef, dependencies: [selectedSiteFilter] }
  );

  const filteredTransactions = selectedSiteFilter === 'TÜMÜ'
    ? transactions
    : transactions.filter(tx => tx.siteName === selectedSiteFilter);

  const filteredTanks = selectedSiteFilter === 'TÜMÜ'
    ? tanks
    : tanks.filter(tank => tank.siteName === selectedSiteFilter);

  const totalTankCapacity = filteredTanks.reduce((acc, tank) => acc + tank.capacityLiters, 0);
  const currentTankTotal = filteredTanks.reduce((acc, tank) => acc + tank.currentLevelLiters, 0);
  const tankPercentage = totalTankCapacity > 0 ? Math.round((currentTankTotal / totalTankCapacity) * 100) : 0;

  const hourlyConsumptionData = useMemo(() => {
    const buckets = Array.from({ length: 12 }, (_, i) => ({
      hour: `${String(i * 2).padStart(2, '0')}:00`,
      Total: 0
    }));
    filteredTransactions.forEach(tx => {
      const hourMatch = tx.timestamp?.match(/(\d{1,2}):\d{2}/);
      if (!hourMatch) return;
      const hourPart = Number(hourMatch[1]);
      if (Number.isNaN(hourPart) || hourPart > 23) return;
      const slot = Math.min(11, Math.floor(hourPart / 2));
      buckets[slot].Total += tx.amountLiters;
    });
    return buckets;
  }, [filteredTransactions]);

  const todayOutputLiters = filteredTransactions.reduce((acc, tx) => acc + tx.amountLiters, 0);
  const activeVehiclesCount = selectedSiteFilter === 'TÜMÜ'
    ? vehicles.length
    : vehicles.filter(v => v.siteName === selectedSiteFilter).length;

  const handleCreateRefuel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refuelLiters || refuelLiters <= 0) return;
    if (refuelInFlightRef.current) return;
    refuelInFlightRef.current = true;
    setIsSubmittingRefuel(true);

    try {
      await addFuelTransaction({
        siteName: refuelSite,
        vehiclePlate: refuelPlate,
        driverName: refuelDriver,
        tankName: refuelTank,
        amountLiters: Number(refuelLiters),
        flowRateLpm: 52.0,
        pumpStatus: 'TAMAMLANDI',
        type: 'Otomatik',
        rfidAuth: true
      });
      setIsRefuelModalOpen(false);
    } catch {
      // Hata toast'ı gösterildi — modal açık kalır.
    } finally {
      refuelInFlightRef.current = false;
      setIsSubmittingRefuel(false);
    }
  };

  return (
    <div
      ref={pageRef}
      className="space-y-4"
    >
      {/* Kompakt Üst Çubuk */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-on-surface tracking-tight">
          {selectedSiteFilter === 'TÜMÜ'
            ? t('customer.overview.eyebrow')
            : t('customer.overview.siteSummaryTitle', { site: selectedSiteFilter })}
        </h2>

        <button
          type="button"
          onClick={() => setIsRefuelModalOpen(true)}
          className="bg-primary text-on-primary-container hover:bg-primary-container font-medium px-3.5 py-2 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-xs"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span>{t('customer.overview.quickRefuelButton')}</span>
        </button>
      </div>

      {/* 3 Sade KPI Kartı */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <SpotlightCard
          data-kpi-card=""
          spotlightColor="rgba(15, 76, 92, 0.07)"
          className="bg-surface-container-low rounded-xl border border-slate-200/90 p-5 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-on-surface-variant">{t('customer.overview.metrics.todayPumpOutput')}</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-medium">
              <TrendingUp className="w-3 h-3" />
              {t('customer.overview.kpis.txShort', { count: filteredTransactions.length })}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <CountUp
              to={todayOutputLiters}
              formatter={(v) => formatNumber(v, { digits: 0 })}
              className="text-2xl font-semibold tracking-tight text-on-surface font-mono"
            />
            <span className="text-xs font-medium text-on-surface-variant">L</span>
            <Fuel className="ml-auto text-primary/70 w-4 h-4" />
          </div>
        </SpotlightCard>

        <SpotlightCard
          data-kpi-card=""
          spotlightColor="rgba(15, 76, 92, 0.07)"
          className="bg-surface-container-low rounded-xl border border-slate-200/90 p-5 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-on-surface-variant">{t('customer.overview.metrics.tankFillRate')}</span>
            <span className="text-[11px] text-on-surface-variant font-mono tabular-nums">
              {formatNumber(currentTankTotal, { digits: 0 })} / {formatLiters(totalTankCapacity, 0)}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <CountUp
              to={tankPercentage}
              formatter={(v) => t('customer.overview.metrics.percentage', { value: Math.round(v) })}
              className="text-2xl font-semibold tracking-tight text-on-surface font-mono"
            />
            <Database className="ml-auto text-primary/70 w-4 h-4" />
          </div>
          <div className="mt-3 w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ease-out ${
                tankPercentage < 20 ? 'bg-red-500' : tankPercentage < 40 ? 'bg-amber-500' : 'bg-primary'
              }`}
              style={{ width: `${Math.min(100, tankPercentage)}%` }}
            />
          </div>
        </SpotlightCard>

        <SpotlightCard
          data-kpi-card=""
          spotlightColor="rgba(217, 119, 6, 0.07)"
          className="bg-surface-container-low rounded-xl border border-slate-200/90 p-5 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-on-surface-variant">{t('customer.overview.kpis.vehiclesShort')}</span>
            <Truck className="text-secondary/80 w-4 h-4" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <CountUp to={activeVehiclesCount} className="text-2xl font-semibold tracking-tight text-on-surface font-mono" />
            <span className="text-xs font-medium text-on-surface-variant">{t('customer.overview.kpis.unitVehicle')}</span>
          </div>
        </SpotlightCard>
      </div>

      {/* Filo Uygunluk Durumu */}
      <FleetComplianceWidget />

      {/* Grafik & Tank Özet Tablosu */}
      <AnimatedContent distance={8} duration={0.22} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Consumption Chart */}
        <div className="lg:col-span-7 bg-surface-container-low p-5 rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-on-surface">{t('customer.overview.chart.dailyTrendTitle')}</h3>
            <span className="text-[11px] font-medium text-on-surface-variant">{t('customer.overview.chart.literPerHour')}</span>
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={hourlyConsumptionData}>
                <defs>
                  <linearGradient id="amberGlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0f4c5c" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#0f4c5c" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="hour" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => t('customer.overview.chart.yAxisLiter', { value: v })} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px', boxShadow: '0 8px 24px rgba(15,23,42,0.08)' }}
                  itemStyle={{ color: '#0f4c5c', fontSize: '12px', fontWeight: '600' }}
                  labelStyle={{ color: '#64748b', fontSize: '11px', marginBottom: '4px' }}
                />
                <Area
                  type="monotone"
                  dataKey="Total"
                  stroke="#0f4c5c"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#amberGlow)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Depo Rezerv Özeti */}
        <div className="lg:col-span-5 bg-surface-container-low p-5 flex flex-col border border-slate-200/90 rounded-xl">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-on-surface">
              {t('customer.overview.tankReservesShort')}
            </h3>
            <span className="text-xs font-mono text-on-surface-variant tabular-nums">{t('common.counts.tank', { count: filteredTanks.length })}</span>
          </div>

          <div className="flex-1 overflow-y-auto max-h-[240px] custom-scrollbar divide-y divide-slate-100">
            {filteredTanks.length > 0 ? (
              filteredTanks.map((tank) => {
                const pct = tank.capacityLiters > 0 ? Math.min(100, Math.round((tank.currentLevelLiters / tank.capacityLiters) * 100)) : 0;
                const isCritical = pct < 20;
                const isWarning = pct >= 20 && pct < 40;
                return (
                  <div key={tank.id} className="py-2.5 flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-on-surface truncate" title={tank.name}>{tank.name}</p>
                      <p className="text-[11px] text-on-surface-variant truncate">{tank.siteName}</p>
                    </div>
                    <div className="w-24 h-2 bg-slate-100 rounded-full overflow-hidden shrink-0">
                      <div
                        className={`h-full rounded-full ${isCritical ? 'bg-red-500' : isWarning ? 'bg-amber-500' : 'bg-primary'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-on-surface-variant w-9 text-right shrink-0 tabular-nums">
                      {t('components.tankGauge.percentValue', { value: pct })}
                    </span>
                    <span className="text-xs font-mono font-semibold text-on-surface w-20 text-right shrink-0 tabular-nums">
                      {formatLiters(tank.currentLevelLiters, 0)}
                    </span>
                  </div>
                );
              })
            ) : (
              <p className="py-10 text-center text-xs text-on-surface-variant">{t('customer.overview.tanks.empty')}</p>
            )}
          </div>
        </div>
      </AnimatedContent>

      {/* SON YAKIT HAREKETLERİ */}
      <AnimatedContent distance={8} duration={0.22} className="bg-surface-container-low rounded-xl border border-slate-200/90 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-on-surface flex items-center gap-2">
            <History className="w-4 h-4 text-primary" />
            <span>{t('customer.overview.recentTransactionsShort')}</span>
          </h3>
          <span className="text-xs font-mono text-on-surface-variant tabular-nums">
            {t('common.counts.record', { count: filteredTransactions.length })}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-on-surface-variant text-xs font-medium">
                <th className="py-2.5 px-4 font-medium">{t('customer.overview.table.columns.dateTime')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.overview.table.columns.site')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.overview.table.columns.plate')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.overview.table.columns.driver')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.overview.table.statusShort')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{t('customer.overview.table.amountShort')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTransactions.slice(0, 12).map((tx) => (
                <tr key={tx.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-4 font-mono text-on-surface-variant whitespace-nowrap tabular-nums">{tx.timestamp}</td>
                  <td className="py-3 px-4 font-medium text-on-surface">{tx.siteName}</td>
                  <td className="py-3 px-4 font-semibold text-on-surface font-mono whitespace-nowrap">{tx.vehiclePlate}</td>
                  <td className="py-3 px-4 text-on-surface-variant">{tx.driverName}</td>
                  <td className="py-3 px-4">
                    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                      tx.pumpStatus === 'ANOMALİ'
                        ? 'text-red-600'
                        : 'text-emerald-700'
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${tx.pumpStatus === 'ANOMALİ' ? 'bg-red-500' : 'bg-emerald-500'}`} />
                      {t(`customer.overview.pumpStatus.${tx.pumpStatus}`, { defaultValue: tx.pumpStatus })}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold text-on-surface whitespace-nowrap tabular-nums">
                    {t('customer.overview.table.litersValue', { value: tx.amountLiters })}
                  </td>
                </tr>
              ))}
              {filteredTransactions.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-xs text-on-surface-variant">
                    {t('customer.overview.table.emptyActivity')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </AnimatedContent>

      {/* QUICK REFUEL MODAL */}
      {isRefuelModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-lenis-prevent=""
          aria-labelledby="refuel-modal-title"
          className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-surface-container-low border border-outline-variant/20 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-6 border-b border-outline-variant/10 bg-surface-container">
              <h3 id="refuel-modal-title" className="text-lg font-black text-primary uppercase tracking-tight flex items-center gap-2">
                <Fuel className="w-5 h-5 text-primary" />
                <span>{t('customer.overview.modal.title')}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsRefuelModalOpen(false)}
                aria-label={t('customer.overview.modal.closeAriaLabel')}
                className="p-2 hover:bg-surface-bright rounded-full transition-colors text-on-surface-variant cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleCreateRefuel} className="p-6 space-y-4">
              <div className="space-y-1">
                <label htmlFor="refuel-site" className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block">
                  {t('customer.overview.modal.siteLabel')}
                </label>
                {isManagerMode ? (
                  <select
                    id="refuel-site"
                    value={refuelSite}
                    onChange={(e) => setRefuelSite(e.target.value)}
                    className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-sm rounded-lg p-3 outline-none focus:ring-1 focus:ring-primary"
                  >
                    {currentCompany.sites.map(s => (
                      <option key={s.id} value={s.name}>{s.name}</option>
                    ))}
                  </select>
                ) : (
                  <div id="refuel-site" className="w-full bg-surface-container-lowest border border-primary/30 text-primary text-xs rounded-lg p-3 font-bold flex items-center gap-2 select-none">
                    <Lock className="w-4 h-4" aria-hidden="true" />
                    <span>{currentUser?.siteName || selectedSiteFilter}</span>
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="refuel-plate" className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block">
                  {t('customer.overview.modal.plateLabel')}
                </label>
                <select
                  id="refuel-plate"
                  value={refuelPlate}
                  onChange={(e) => setRefuelPlate(e.target.value)}
                  className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-sm rounded-lg p-3 outline-none focus:ring-1 focus:ring-primary"
                >
                  {vehicles
                    .filter(v => isManagerMode || v.siteName === (currentUser?.siteName || refuelSite))
                    .map(v => (
                      <option key={v.id} value={v.plate}>{v.plate} — ({v.assignedDriver})</option>
                    ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="refuel-driver" className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block">
                  {t('customer.overview.modal.driverLabel')}
                </label>
                <input
                  id="refuel-driver"
                  type="text"
                  value={refuelDriver}
                  onChange={(e) => setRefuelDriver(e.target.value)}
                  className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-sm rounded-lg p-3 outline-none focus:ring-1 focus:ring-primary"
                  required
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="refuel-liters" className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block">
                  {t('customer.overview.modal.amountLabel')}
                </label>
                <NumericInput
                  id="refuel-liters"
                  value={refuelLiters}
                  onValueChange={setRefuelLiters}
                  min={1}
                  max={2000}
                  className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface font-mono font-bold text-sm rounded-lg p-3 outline-none focus:ring-1 focus:ring-primary"
                  required
                />
              </div>

              <div className="pt-4 border-t border-outline-variant/10 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsRefuelModalOpen(false)}
                  className="px-4 py-2.5 bg-surface-container-high text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-surface-bright transition-all cursor-pointer"
                >
                  {t('customer.overview.modal.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingRefuel}
                  aria-busy={isSubmittingRefuel}
                  className="px-6 py-2.5 bg-primary text-on-primary-container rounded-lg text-xs font-black uppercase tracking-widest hover:brightness-110 transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isSubmittingRefuel ? t('customer.overview.modal.saving') : t('customer.overview.modal.submit')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
