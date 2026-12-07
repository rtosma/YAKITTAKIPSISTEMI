import React, { useState, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import { Fuel, Truck, Database, TrendingUp, History, PlusCircle, X, Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { FleetComplianceWidget } from '../../components/FleetComplianceWidget';
import { useEscapeToClose } from '../../hooks/useEscapeToClose';
import { formatNumber, formatLiters } from '../../utils/format';

export const OverviewPage: React.FC = () => {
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
        pumpStatus: 'TAMAMLANTI',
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
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4"
    >
      {/* Kompakt Üst Çubuk */}
      <div className="bg-surface-container-low border border-outline-variant/15 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-black text-on-surface tracking-tight uppercase">
          {selectedSiteFilter === 'TÜMÜ' ? 'Sistem Özeti' : `${selectedSiteFilter} Özeti`}
        </h2>

        <button
          type="button"
          onClick={() => setIsRefuelModalOpen(true)}
          className="bg-primary-container text-on-primary-container hover:bg-primary font-bold px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span>Hızlı İkmal Kaydı Gir</span>
        </button>
      </div>

      {/* 3 Kompakt KPI Kartı */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-surface-container-low rounded-xl border border-outline-variant/15 border-l-4 border-l-primary p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">Bugünkü Pompa Çıkışı</span>
            <Fuel className="text-primary w-4 h-4" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-on-surface font-mono">
              {formatNumber(todayOutputLiters, { digits: 0 })}
            </span>
            <span className="text-xs font-bold text-primary">L</span>
            <span className="ml-auto inline-flex items-center text-[11px] text-emerald-700 font-semibold">
              <TrendingUp className="w-3.5 h-3.5 mr-1" />
              {filteredTransactions.length} işlem
            </span>
          </div>
        </div>

        <div className="bg-surface-container-low rounded-xl border border-outline-variant/15 border-l-4 border-l-primary-container p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">Tank Doluluk Oranı</span>
            <Database className="text-primary-container w-4 h-4" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-on-surface font-mono">%{tankPercentage}</span>
            <span className="text-[11px] text-on-surface-variant font-mono">
              {formatNumber(currentTankTotal, { digits: 0 })} / {formatLiters(totalTankCapacity, 0)}
            </span>
          </div>
          <div className="mt-2.5 w-full h-1.5 bg-surface-container-highest rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${
                tankPercentage < 20 ? 'bg-red-500' : tankPercentage < 40 ? 'bg-secondary' : 'bg-primary-container'
              }`}
              style={{ width: `${Math.min(100, tankPercentage)}%` }}
            />
          </div>
        </div>

        <div className="bg-surface-container-low rounded-xl border border-outline-variant/15 border-l-4 border-l-secondary p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">Kayıtlı Araç</span>
            <Truck className="text-secondary w-4 h-4" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-on-surface font-mono">{activeVehiclesCount}</span>
            <span className="text-xs font-bold text-secondary">Araç</span>
          </div>
        </div>
      </div>

      {/* Filo Uygunluk Durumu */}
      <FleetComplianceWidget />

      {/* Grafik & Tank Özet Tablosu */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Consumption Chart */}
        <div className="lg:col-span-7 bg-surface-container-low p-4 rounded-xl border border-outline-variant/15">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xs font-bold text-on-surface uppercase tracking-wider">Günlük Tüketim Trendi</h3>
            <span className="text-[10px] font-semibold text-on-surface-variant uppercase">Litre / Saat</span>
          </div>

          <div className="h-[240px] w-full">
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
                <YAxis stroke="#6b7280" fontSize={10} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}L`} />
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

        {/* Depo Rezerv Özeti (12.4 yatay çubuk listesi düzeni) */}
        <div className="lg:col-span-5 bg-surface-container-low p-4 flex flex-col border border-outline-variant/15 rounded-xl">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">
              Depo Rezervleri
            </h3>
            <span className="text-[10px] font-mono text-on-surface-variant">{filteredTanks.length} Tank</span>
          </div>

          <div className="flex-1 overflow-y-auto max-h-[240px] custom-scrollbar divide-y divide-outline-variant/10">
            {filteredTanks.length > 0 ? (
              filteredTanks.map((t) => {
                const pct = t.capacityLiters > 0 ? Math.min(100, Math.round((t.currentLevelLiters / t.capacityLiters) * 100)) : 0;
                const isCritical = pct < 20;
                const isWarning = pct >= 20 && pct < 40;
                return (
                  <div key={t.id} className="py-2.5 flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-on-surface truncate" title={t.name}>{t.name}</p>
                      <p className="text-[10px] text-on-surface-variant truncate">{t.siteName}</p>
                    </div>
                    <div className="w-24 h-4 bg-surface-container-lowest border border-outline-variant/20 rounded-full overflow-hidden relative shrink-0">
                      <div
                        className={`h-full rounded-full ${isCritical ? 'bg-red-500' : isWarning ? 'bg-amber-500' : 'bg-primary-container'}`}
                        style={{ width: `${pct}%` }}
                      />
                      <span className="absolute inset-0 flex items-center justify-center text-[9px] font-mono font-bold text-on-surface">
                        %{pct}
                      </span>
                    </div>
                    <span className="text-xs font-mono font-bold text-on-surface w-20 text-right shrink-0">
                      {formatNumber(t.currentLevelLiters, { digits: 0 })} L
                    </span>
                  </div>
                );
              })
            ) : (
              <p className="py-10 text-center text-xs text-on-surface-variant">Şantiyeye ait tank bulunamadı.</p>
            )}
          </div>
        </div>
      </div>

      {/* SON YAKIT HAREKETLERİ */}
      <div className="bg-surface-container-low rounded-xl border border-outline-variant/15 overflow-hidden">
        <div className="px-4 py-3 border-b border-outline-variant/10 flex items-center justify-between">
          <h3 className="text-xs font-bold text-on-surface uppercase tracking-wider flex items-center gap-2">
            <History className="w-3.5 h-3.5 text-primary" />
            <span>Son Yakıt Hareketleri</span>
          </h3>
          <span className="text-[11px] font-mono text-on-surface-variant">
            {filteredTransactions.length} Kayıt
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-surface-container-lowest/70 border-b border-outline-variant/15 text-on-surface-variant uppercase text-[10px] font-bold tracking-wider">
                <th className="py-2.5 px-3.5">Tarih & Saat</th>
                <th className="py-2.5 px-3.5">Şantiye</th>
                <th className="py-2.5 px-3.5">Plaka</th>
                <th className="py-2.5 px-3.5">Şoför</th>
                <th className="py-2.5 px-3.5">Durum</th>
                <th className="py-2.5 px-3.5 text-right">Miktar (L)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10">
              {filteredTransactions.slice(0, 12).map((tx) => (
                <tr key={tx.id} className="hover:bg-surface-container/60 transition-colors">
                  <td className="py-2 px-3.5 font-mono text-on-surface-variant whitespace-nowrap">{tx.timestamp}</td>
                  <td className="py-2 px-3.5 font-semibold text-on-surface">{tx.siteName}</td>
                  <td className="py-2 px-3.5 font-bold text-primary font-mono whitespace-nowrap">{tx.vehiclePlate}</td>
                  <td className="py-2 px-3.5 text-on-surface">{tx.driverName}</td>
                  <td className="py-2 px-3.5">
                    <span className={`inline-flex items-center text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                      tx.pumpStatus === 'ANOMALİ'
                        ? 'bg-red-500/10 text-red-600'
                        : 'bg-primary-container/10 text-primary'
                    }`}>
                      {tx.pumpStatus}
                    </span>
                  </td>
                  <td className="py-2 px-3.5 text-right font-mono font-bold text-secondary whitespace-nowrap">
                    {tx.amountLiters} L
                  </td>
                </tr>
              ))}
              {filteredTransactions.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-xs text-on-surface-variant">
                    Henüz bir aktivite kaydı bulunmuyor.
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
                <span>Hızlı İkmal Kaydı</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsRefuelModalOpen(false)}
                aria-label="Kapat"
                className="p-2 hover:bg-surface-bright rounded-full transition-colors text-on-surface-variant cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleCreateRefuel} className="p-6 space-y-4">
              <div className="space-y-1">
                <label htmlFor="refuel-site" className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block">
                  Şantiye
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
                  Araç Plakası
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
                  Şoför Adı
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
                  Verilen Yakıt Miktarı (Litre)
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
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingRefuel}
                  aria-busy={isSubmittingRefuel}
                  className="px-6 py-2.5 bg-primary text-on-primary-container rounded-lg text-xs font-black uppercase tracking-widest hover:brightness-110 transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isSubmittingRefuel ? 'Kaydediliyor…' : 'İkmalı Kaydet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </motion.div>
  );
};
