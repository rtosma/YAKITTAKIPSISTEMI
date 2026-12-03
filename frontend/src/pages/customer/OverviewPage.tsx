import React, { useState, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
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
  // TEST_PLAN §2.2 — POST /dispense'in sunucuda doğal bir tekrar anahtarı yok
  // (aynı araca art arda iki meşru ikmal olabilir); bu yüzden çift tıklama
  // İKİ ikmal ve tanktan İKİ KEZ düşüm demekti (E2E ile kanıtlandı:
  // e2e/double-submit.spec.ts). İstek sürerken form kilitlenir.
  const [isSubmittingRefuel, setIsSubmittingRefuel] = useState(false);
  // State closure'dan okunur ve aynı render içindeki ikinci olayda hâlâ false
  // görünür; ref ise SENKRON güncellenir — asıl tekrar kilidi bu.
  const refuelInFlightRef = useRef(false);

  // Filter transactions by site filter
  const filteredTransactions = selectedSiteFilter === 'TÜMÜ'
    ? transactions
    : transactions.filter(tx => tx.siteName === selectedSiteFilter);

  // Filter tanks by site filter
  const filteredTanks = selectedSiteFilter === 'TÜMÜ'
    ? tanks
    : tanks.filter(tank => tank.siteName === selectedSiteFilter);

  // Metrics
  const totalTankCapacity = filteredTanks.reduce((acc, tank) => acc + tank.capacityLiters, 0);
  const currentTankTotal = filteredTanks.reduce((acc, tank) => acc + tank.currentLevelLiters, 0);
  const tankPercentage = totalTankCapacity > 0 ? Math.round((currentTankTotal / totalTankCapacity) * 100) : 0;

  // Saatlik tüketim grafiği: mock veri yerine gerçek işlem kayıtlarından 2 saatlik
  // dilimlere göre türetilir. Kayıt yoksa grafik düz sıfır çizgisi gösterir.
  const hourlyConsumptionData = useMemo(() => {
    const buckets = Array.from({ length: 12 }, (_, i) => ({
      hour: `${String(i * 2).padStart(2, '0')}:00`,
      Total: 0
    }));
    filteredTransactions.forEach(tx => {
      // timestamp yerelleştirilmiş bir görüntü metni ('03.09.2026 10:30:00');
      // sabit karakter pozisyonuna güvenmeden HH:MM içinden saati çekiyoruz.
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
    // `disabled` bir sonraki render'da yansır; o render'dan ÖNCE gelen ikinci
    // submit'i senkron ref ile durduruyoruz.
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
      // addFuelTransaction zaten hata toast'ını gösterdi — kullanıcı tekrar
      // deneyebilsin diye modal açık kalır.
    } finally {
      refuelInFlightRef.current = false;
      setIsSubmittingRefuel(false);
    }
  };

  return (
    <div className="space-y-8">
      
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl">
        <div>
          <span className="text-[10px] font-mono text-[#ffdca1] font-bold uppercase tracking-widest">
            {t('customer.overview.eyebrow')}
          </span>
          <h2 className="text-xl font-extrabold text-[#e5e2e1] uppercase tracking-tight mt-0.5">
            {selectedSiteFilter === 'TÜMÜ'
              ? t('customer.overview.titleAllSites')
              : t('customer.overview.titleSite', { site: selectedSiteFilter })}
          </h2>
          <p className="text-xs text-[#d5c4ab] mt-1">
            {t('customer.overview.subtitle')}
          </p>
        </div>

        <button
          onClick={() => setIsRefuelModalOpen(true)}
          className="bg-[#ffdca1] hover:bg-[#ffe5b9] text-[#412d00] font-black px-4 py-2.5 rounded-xl text-xs flex items-center space-x-2 transition-all cursor-pointer shadow"
        >
          <span className="material-symbols-outlined text-lg">local_gas_station</span>
          <span>{t('customer.overview.quickRefuelButton')}</span>
        </button>
      </div>

      {/* 3 METRIC CARDS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Metric 1: Tank Doluluk Oranı */}
        <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#d5c4ab] uppercase tracking-wider">{t('customer.overview.metrics.tankFillRate')}</span>
            <div className="w-8 h-8 rounded-lg bg-[#20201f] border border-[#353535] text-[#ffdca1] flex items-center justify-center">
              <span className="material-symbols-outlined text-lg">oil_barrel</span>
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold font-mono text-[#e5e2e1]">{t('customer.overview.metrics.percentage', { value: tankPercentage })}</span>
            <span className="text-xs text-[#d5c4ab] font-mono">
              ({formatNumber(currentTankTotal, { digits: 0 })} / {formatLiters(totalTankCapacity, 0)})
            </span>
          </div>
          <div className="w-full h-1.5 bg-[#20201f] rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${
                tankPercentage < 20 ? 'bg-[#ffb4ab]' : tankPercentage < 40 ? 'bg-[#ffb77f]' : 'bg-[#ffdca1]'
              }`}
              style={{ width: `${Math.min(100, tankPercentage)}%` }}
            ></div>
          </div>
        </div>

        {/* Metric 2: Bugünkü Pompa Çıkışı */}
        <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#d5c4ab] uppercase tracking-wider">{t('customer.overview.metrics.todayPumpOutput')}</span>
            <div className="w-8 h-8 rounded-lg bg-[#20201f] border border-[#353535] text-[#ffb77f] flex items-center justify-center">
              <span className="material-symbols-outlined text-lg">water_drop</span>
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold font-mono text-[#e5e2e1]">
              {formatLiters(todayOutputLiters)}
            </span>
          </div>
          <p className="text-[11px] text-[#a1e8a2] font-mono flex items-center space-x-1">
            <span className="material-symbols-outlined text-sm">trending_up</span>
            <span>{t('customer.overview.metrics.consumptionTrend')}</span>
          </p>
        </div>

        {/* Metric 3: Aktif Çalışan Araç */}
        <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#d5c4ab] uppercase tracking-wider">{t('customer.overview.metrics.activeFieldVehicles')}</span>
            <div className="w-8 h-8 rounded-lg bg-[#20201f] border border-[#353535] text-[#a1e8a2] flex items-center justify-center">
              <span className="material-symbols-outlined text-lg">local_shipping</span>
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-3xl font-extrabold font-mono text-[#e5e2e1]">{t('customer.overview.metrics.vehicleCount', { count: activeVehiclesCount })}</span>
          </div>
          <p className="text-[11px] text-[#d5c4ab]">{t('customer.overview.metrics.rfidActiveSubtitle')}</p>
        </div>

      </div>

      {/* FLEET-1408 AC: "Geçmiş yükümlülükler dashboard'da kritik olarak gösterilmelidir." */}
      <FleetComplianceWidget />

      {/* CHART & VERTICAL CAPSULE TANKS GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* CHART: Günlük Tüketim Trendi (2 Columns) */}
        <div className="lg:col-span-2 bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[10px] font-mono text-[#ffdca1] font-bold uppercase tracking-widest">
                {t('customer.overview.chart.eyebrow')}
              </span>
              <h3 className="text-sm font-extrabold text-[#e5e2e1] uppercase mt-0.5">
                {t('customer.overview.chart.title')}
              </h3>
            </div>
            <span className="text-xs font-mono text-[#d5c4ab] bg-[#20201f] px-2.5 py-1 rounded border border-[#353535]">
              {t('customer.overview.chart.liveStream')}
            </span>
          </div>

          <div className="h-64 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={hourlyConsumptionData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="amberGlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ffdca1" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#ffdca1" stopOpacity={0.0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#353535" vertical={false} />
                <XAxis dataKey="hour" stroke="#d5c4ab" fontSize={11} tickLine={false} />
                <YAxis stroke="#d5c4ab" fontSize={11} tickLine={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#131313', borderColor: '#353535', borderRadius: '12px', fontSize: '12px', color: '#e5e2e1' }}
                  itemStyle={{ color: '#ffdca1' }}
                />
                <Area type="monotone" dataKey="Total" stroke="#ffdca1" strokeWidth={2} fillOpacity={1} fill="url(#amberGlow)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* DEPO REZERV DURUMLARI — VERTICAL CAPSULE/TUBE INDICATORS */}
        <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-4 flex flex-col justify-between">
          <div>
            <span className="text-[10px] font-mono text-[#ffdca1] font-bold uppercase tracking-widest">
              {t('customer.overview.tanks.eyebrow')}
            </span>
            <h3 className="text-sm font-extrabold text-[#e5e2e1] uppercase mt-0.5">
              {t('customer.overview.tanks.title')}
            </h3>
          </div>

          <div className="grid grid-cols-3 gap-3 my-auto pt-2">
            {filteredTanks.map((tank, idx) => (
              <TankGauge
                key={`${tank.id}-${selectedSiteFilter}`}
                tank={tank}
                index={idx}
                variant="compact"
                siteFilter={selectedSiteFilter}
              />
            ))}
          </div>

          <div className="text-[10px] text-[#d5c4ab] font-mono text-center pt-2 border-t border-[#353535]">
            {t('customer.overview.tanks.sensorsActive')}
          </div>
        </div>

      </div>

      {/* RECENT FUEL TRANSACTIONS TABLE */}
      <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[10px] font-mono text-[#ffdca1] font-bold uppercase tracking-widest">
              {t('customer.overview.table.eyebrow')}
            </span>
            <h3 className="text-base font-extrabold text-[#e5e2e1] uppercase mt-0.5">
              {t('customer.overview.table.title')}
            </h3>
          </div>
          <span className="text-xs font-mono text-[#d5c4ab]">
            {t('customer.overview.table.displayedRecords', { count: filteredTransactions.length })}
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#353535]">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#131313] border-b border-[#353535] text-[#d5c4ab] uppercase text-[10px] tracking-wider font-mono sticky top-0">
                <th className="py-3.5 px-4">{t('customer.overview.table.columns.dateTime')}</th>
                <th className="py-3.5 px-4">{t('customer.overview.table.columns.site')}</th>
                <th className="py-3.5 px-4">{t('customer.overview.table.columns.plate')}</th>
                <th className="py-3.5 px-4">{t('customer.overview.table.columns.driver')}</th>
                <th className="py-3.5 px-4">{t('customer.overview.table.columns.pumpStatus')}</th>
                <th className="py-3.5 px-4 text-right">{t('customer.overview.table.columns.amountLiters')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#353535] font-mono">
              {filteredTransactions.map((tx) => (
                <tr key={tx.id} className="bg-[#1c1b1b] hover:bg-[#282726] transition-colors">
                  <td className="py-3.5 px-4 text-[#d5c4ab]">{tx.timestamp}</td>
                  <td className="py-3.5 px-4 font-bold text-[#e5e2e1]">{tx.siteName}</td>
                  <td className="py-3.5 px-4 font-black text-[#ffdca1]">{tx.vehiclePlate}</td>
                  <td className="py-3.5 px-4 text-[#e5e2e1]">{tx.driverName}</td>
                  <td className="py-3.5 px-4">
                    <span className="inline-flex items-center space-x-1 text-[10px] px-2 py-0.5 rounded bg-[#a1e8a2]/10 text-[#a1e8a2] font-bold">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#a1e8a2]"></span>
                      <span>{t(`customer.overview.pumpStatus.${tx.pumpStatus}`, { defaultValue: tx.pumpStatus })}</span>
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right font-black text-[#e5e2e1]">
                    {t('customer.overview.table.litersValue', { value: tx.amountLiters })}
                  </td>
                </tr>
              ))}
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
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 max-w-md w-full space-y-6">
            <div className="flex items-center justify-between border-b border-[#353535] pb-4">
              <h3 id="refuel-modal-title" className="text-base font-extrabold text-[#e5e2e1] uppercase tracking-wider flex items-center space-x-2">
                <span className="material-symbols-outlined text-[#ffdca1]">local_gas_station</span>
                <span>{t('customer.overview.modal.title')}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsRefuelModalOpen(false)}
                aria-label={t('customer.overview.modal.closeAriaLabel')}
                className="text-[#d5c4ab] hover:text-[#e5e2e1] p-2.5 -m-2.5"
              >
                <span className="material-symbols-outlined" aria-hidden="true">close</span>
              </button>
            </div>

            <form onSubmit={handleCreateRefuel} className="space-y-4">
              <div>
                <label htmlFor="refuel-site" className="text-xs font-mono text-[#d5c4ab] block mb-1">{t('customer.overview.modal.siteLabel')}</label>
                {isManagerMode ? (
                  <select
                    id="refuel-site"
                    value={refuelSite}
                    onChange={(e) => setRefuelSite(e.target.value)}
                    className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-xl p-3.5 focus:outline-none focus:border-[#ffdca1]"
                  >
                    {currentCompany.sites.map(s => (
                      <option key={s.id} value={s.name}>{s.name}</option>
                    ))}
                  </select>
                ) : (
                  <div id="refuel-site" className="w-full bg-[#131313] border border-[#a1e8a2]/30 text-[#a1e8a2] text-xs rounded-xl p-3.5 font-bold flex items-center space-x-1.5 select-none">
                    <span className="material-symbols-outlined text-sm" aria-hidden="true">lock</span>
                    <span>{currentUser?.siteName || selectedSiteFilter}</span>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="refuel-plate" className="text-xs font-mono text-[#d5c4ab] block mb-1">{t('customer.overview.modal.plateLabel')}</label>
                <select
                  id="refuel-plate"
                  value={refuelPlate}
                  onChange={(e) => setRefuelPlate(e.target.value)}
                  className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-xl p-3.5 focus:outline-none focus:border-[#ffdca1]"
                >
                  {vehicles
                    .filter(v => isManagerMode || v.siteName === (currentUser?.siteName || refuelSite))
                    .map(v => (
                      <option key={v.id} value={v.plate}>{v.plate} — ({v.assignedDriver})</option>
                    ))}
                </select>
              </div>

              <div>
                <label htmlFor="refuel-driver" className="text-xs font-mono text-[#d5c4ab] block mb-1">{t('customer.overview.modal.driverLabel')}</label>
                <input
                  id="refuel-driver"
                  type="text"
                  value={refuelDriver}
                  onChange={(e) => setRefuelDriver(e.target.value)}
                  className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-xl p-3.5 focus:outline-none focus:border-[#ffdca1]"
                  required
                />
              </div>

              <div>
                <label htmlFor="refuel-liters" className="text-xs font-mono text-[#d5c4ab] block mb-1">{t('customer.overview.modal.amountLabel')}</label>
                <input
                  id="refuel-liters"
                  type="number"
                  value={refuelLiters}
                  onChange={(e) => setRefuelLiters(Number(e.target.value))}
                  min={1}
                  max={2000}
                  className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] font-mono font-bold text-sm rounded-xl p-3.5 focus:outline-none focus:border-[#ffdca1]"
                  required
                />
              </div>

              <div className="pt-4 border-t border-[#353535] flex items-center justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setIsRefuelModalOpen(false)}
                  className="px-4 py-3.5 bg-[#20201f] text-[#d5c4ab] rounded-xl text-xs font-bold hover:text-[#e5e2e1]"
                >
                  {t('customer.overview.modal.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingRefuel}
                  aria-busy={isSubmittingRefuel}
                  className="px-5 py-3.5 bg-[#ffdca1] text-[#412d00] rounded-xl text-xs font-black hover:bg-[#ffe5b9] disabled:opacity-60 disabled:cursor-not-allowed"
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
