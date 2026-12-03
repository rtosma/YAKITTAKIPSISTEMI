import React, { useState, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Fuel, Truck, Database, TrendingUp, History, PlusCircle, X, Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { TankGauge } from '../../components/TankGauge';
import { FleetComplianceWidget } from '../../components/FleetComplianceWidget';
import { useEscapeToClose } from '../../hooks/useEscapeToClose';
import { formatNumber, formatLiters } from '../../utils/format';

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

  const filteredTransactions = selectedSiteFilter === 'TÜMÜ'
    ? transactions
    : transactions.filter(t => t.siteName === selectedSiteFilter);

  const filteredTanks = selectedSiteFilter === 'TÜMÜ'
    ? tanks
    : tanks.filter(t => t.siteName === selectedSiteFilter);

  const totalTankCapacity = filteredTanks.reduce((acc, t) => acc + t.capacityLiters, 0);
  const currentTankTotal = filteredTanks.reduce((acc, t) => acc + t.currentLevelLiters, 0);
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

  const todayOutputLiters = filteredTransactions.reduce((acc, t) => acc + t.amountLiters, 0);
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
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-8"
    >
      {/* Kuşak Beton Dashboard Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase">
            {selectedSiteFilter === 'TÜMÜ'
              ? t('customer.overview.eyebrow')
              : t('customer.overview.siteSummaryTitle', { site: selectedSiteFilter })}
          </h2>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <span className="text-xs font-medium text-on-surface-variant">
              {t('customer.overview.subtitle')}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsRefuelModalOpen(true)}
          className="bg-primary text-on-primary-container hover:brightness-110 font-black px-5 py-3 rounded-lg text-xs uppercase tracking-widest flex items-center gap-2 transition-all cursor-pointer shadow-lg shadow-primary/10 shrink-0"
        >
          <PlusCircle className="w-4 h-4" />
          <span>{t('customer.overview.quickRefuelButton')}</span>
        </button>
      </div>

      {/* 3 STAT CARDS (Kuşak Beton border-l-4 stili) */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* Metric 1: Bugün Verilen Yakıt */}
        <div className="col-span-12 md:col-span-4 bg-surface-container-low p-6 border-l-4 border-primary shadow-sm">
          <div className="flex justify-between items-start mb-4">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-on-surface-variant">{t('customer.overview.metrics.todayPumpOutput')}</span>
            <Fuel className="text-primary w-5 h-5" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-black text-on-surface font-mono">
              {formatNumber(todayOutputLiters, { digits: 0 })}
            </span>
            <span className="text-lg font-bold text-primary-container">{t('customer.overview.metrics.literUnit')}</span>
          </div>
          <div className="mt-4 flex items-center text-xs text-emerald-700 font-bold">
            <TrendingUp className="w-4 h-4 mr-1" />
            <span>{t('common.counts.transaction', { count: filteredTransactions.length })}</span>
          </div>
        </div>

        {/* Metric 2: Tank Doluluk Oranı */}
        <div className="col-span-12 md:col-span-4 bg-surface-container-low p-6 border-l-4 border-primary-container shadow-sm">
          <div className="flex justify-between items-start mb-4">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-on-surface-variant">{t('customer.overview.metrics.tankFillRate')}</span>
            <Database className="text-primary-container w-5 h-5" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-black text-on-surface font-mono">{t('customer.overview.metrics.percentage', { value: tankPercentage })}</span>
            <span className="text-xs font-bold text-on-surface-variant font-mono">
              ({formatNumber(currentTankTotal, { digits: 0 })} / {formatLiters(totalTankCapacity, 0)})
            </span>
          </div>
          <div className="mt-4 w-full h-1.5 bg-surface-container-highest rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${
                tankPercentage < 20 ? 'bg-red-500' : tankPercentage < 40 ? 'bg-secondary' : 'bg-primary-container'
              }`}
              style={{ width: `${Math.min(100, tankPercentage)}%` }}
            />
          </div>
        </div>

        {/* Metric 3: Kayıtlı Araç Sayısı */}
        <div className="col-span-12 md:col-span-4 bg-surface-container-low p-6 border-l-4 border-secondary shadow-sm">
          <div className="flex justify-between items-start mb-4">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-on-surface-variant">{t('customer.overview.metrics.registeredVehicles')}</span>
            <Truck className="text-secondary w-5 h-5" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-black text-on-surface font-mono">{activeVehiclesCount}</span>
            <span className="text-lg font-bold text-secondary">{t('customer.overview.metrics.vehicleUnit')}</span>
          </div>
          <div className="mt-4 flex items-center text-xs text-on-surface-variant font-medium">
            <span>{t('customer.overview.metrics.activeSiteFleet')}</span>
          </div>
        </div>
      </div>

      {/* Filo Uygunluk Durumu */}
      <FleetComplianceWidget />

      {/* CHART & TANK RESERVES GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Consumption Chart */}
        <div className="lg:col-span-8 bg-surface-container-low p-6 rounded-lg border border-outline-variant/10">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-xs font-black text-on-surface uppercase tracking-[0.2em]">{t('customer.overview.chart.dailyTrendTitle')}</h3>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 bg-primary-container rounded-full" />
              <span className="text-[10px] font-bold text-on-surface-variant uppercase">{t('customer.overview.chart.literPerHour')}</span>
            </div>
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={hourlyConsumptionData}>
                <defs>
                  <linearGradient id="amberGlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2e87a4" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2e87a4" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                <XAxis dataKey="hour" stroke="#6b7280" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis stroke="#6b7280" fontSize={10} tickLine={false} axisLine={false} tickFormatter={(v) => t('customer.overview.chart.yAxisLiter', { value: v })} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#ffffff', border: '1px solid #e5e7eb', borderRadius: '8px', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}
                  itemStyle={{ color: '#2e87a4', fontSize: '12px', fontWeight: 'bold' }}
                  labelStyle={{ color: '#6b7280', fontSize: '10px', marginBottom: '4px' }}
                />
                <Area
                  type="monotone"
                  dataKey="Total"
                  stroke="#2e87a4"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#amberGlow)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Depo Rezerv Durumları */}
        <div className="lg:col-span-4 bg-surface-container-low p-6 flex flex-col border border-outline-variant/10 rounded-lg justify-between">
          <h3 className="text-xs font-black uppercase tracking-widest text-on-surface mb-6 text-center">
            {t('customer.overview.tanks.title')}
          </h3>

          <div className="flex flex-wrap gap-6 w-full justify-center overflow-x-auto py-2 custom-scrollbar my-auto">
            {filteredTanks.length > 0 ? (
              filteredTanks.map((tank, idx) => (
                <TankGauge
                  key={`${tank.id}-${selectedSiteFilter}`}
                  tank={tank}
                  index={idx}
                  variant="compact"
                  siteFilter={selectedSiteFilter}
                />
              ))
            ) : (
              <div className="py-12 text-center w-full flex flex-col items-center justify-center text-on-surface-variant">
                <p className="text-xs font-bold uppercase tracking-wider italic opacity-60">{t('customer.overview.tanks.empty')}</p>
              </div>
            )}
          </div>

          <div className="text-[10px] text-on-surface-variant font-bold uppercase tracking-widest text-center pt-4 border-t border-outline-variant/10">
            {t('customer.overview.tanks.sensorsActive')}
          </div>
        </div>
      </div>

      {/* SON YAKIT HAREKETLERİ */}
      <div className="bg-surface-container-low p-6 rounded-lg border border-outline-variant/10 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-black text-on-surface uppercase tracking-[0.2em]">{t('customer.overview.table.activityLogTitle')}</h3>
          </div>
          <div className="flex items-center gap-2 text-on-surface-variant">
            <span className="text-[10px] font-bold uppercase tracking-widest">
              {t('customer.overview.table.displayedRecords', { count: filteredTransactions.length })}
            </span>
            <History className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-surface-container-lowest overflow-x-auto rounded-lg border border-outline-variant/10">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-surface-container-high/30 text-on-surface-variant uppercase text-[10px] font-bold tracking-widest">
                <th className="py-3.5 px-4">{t('customer.overview.table.columns.dateTime')}</th>
                <th className="py-3.5 px-4">{t('customer.overview.table.columns.site')}</th>
                <th className="py-3.5 px-4">{t('customer.overview.table.columns.plate')}</th>
                <th className="py-3.5 px-4">{t('customer.overview.table.columns.driver')}</th>
                <th className="py-3.5 px-4">{t('customer.overview.table.columns.pumpStatus')}</th>
                <th className="py-3.5 px-4 text-right">{t('customer.overview.table.columns.amountLiters')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/5">
              {filteredTransactions.map((tx) => (
                <tr key={tx.id} className="hover:bg-surface-container-low transition-colors">
                  <td className="py-3.5 px-4 font-mono text-on-surface-variant">{tx.timestamp}</td>
                  <td className="py-3.5 px-4 font-semibold text-on-surface">{tx.siteName}</td>
                  <td className="py-3.5 px-4 font-bold text-primary font-mono">{tx.vehiclePlate}</td>
                  <td className="py-3.5 px-4 font-medium text-on-surface">{tx.driverName}</td>
                  <td className="py-3.5 px-4">
                    <span className={`inline-flex items-center gap-1.5 text-[10px] px-2 py-0.5 rounded font-black uppercase tracking-wider ${
                      tx.pumpStatus === 'ANOMALİ'
                        ? 'bg-red-500/10 text-red-500'
                        : 'bg-primary-container/10 text-primary'
                    }`}>
                      <span>{t(`customer.overview.pumpStatus.${tx.pumpStatus}`, { defaultValue: tx.pumpStatus })}</span>
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono font-bold text-secondary">
                    {t('customer.overview.table.litersValue', { value: tx.amountLiters })}
                  </td>
                </tr>
              ))}
              {filteredTransactions.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-on-surface-variant italic">
                    {t('customer.overview.table.emptyActivity')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* QUICK REFUEL MODAL */}
      {isRefuelModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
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
                <input
                  id="refuel-liters"
                  type="number"
                  value={refuelLiters}
                  onChange={(e) => setRefuelLiters(Number(e.target.value))}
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
    </motion.div>
  );
};
