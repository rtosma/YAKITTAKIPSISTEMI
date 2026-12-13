import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Award,
  TrendingUp,
  TrendingDown,
  Minus,
  RefreshCw,
  Settings2,
  Fuel,
  Flame,
  Coins,
  Clock,
  SlidersHorizontal,
  AlertTriangle
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  fetchDriverLeaderboard,
  recomputeDriverLeaderboard,
  updateDriverScoreSettings,
  fetchVehicleBaselines,
  saveVehicleBaseline,
  createIdleEvent,
  type DriverPerformanceLeaderboard,
  type DriverScoreSettings,
  type VehicleBaselineItem
} from '../../hooks/useDriverPerformance';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { Field, FormActions, NumericInput, inputClass, monoInputClass } from '../../components/ui/form';
import { AnimatedContent, CountUp } from '../../components/reactbits';

function currentYearMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function formatMoney(val: number): string {
  return `${val.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`;
}

function scoreColorClass(score: number): string {
  if (score >= 85) return 'text-emerald-700 bg-emerald-50 border-emerald-200';
  if (score >= 65) return 'text-amber-700 bg-amber-50 border-amber-200';
  return 'text-red-700 bg-red-50 border-red-200';
}

export const DriverPerformancePage: React.FC = () => {
  const { t } = useTranslation();
  const { selectedSiteFilter, drivers, vehicles, showToast } = useApp();

  const [periodMonth, setPeriodMonth] = useState<string>(currentYearMonth);
  const [data, setData] = useState<DriverPerformanceLeaderboard | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isComputing, setIsComputing] = useState<boolean>(false);

  // Settings Modal
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsForm, setSettingsForm] = useState<DriverScoreSettings>({
    incentiveSharePct: 15,
    minTransactions: 3,
    minUsageKm: 100,
    minUsageHours: 10,
    idleThresholdMinutes: 5,
    defaultFuelPriceTl: 44.5
  });

  // Baselines Modal
  const [isBaselinesOpen, setIsBaselinesOpen] = useState(false);
  const [baselines, setBaselines] = useState<VehicleBaselineItem[]>([]);
  const [blVehicleId, setBlVehicleId] = useState<string>('');
  const [blVehicleType, setBlVehicleType] = useState<string>('Kamyon');
  const [blMeterType, setBlMeterType] = useState<'KM' | 'MOTOR_SAAT'>('KM');
  const [blTarget, setBlTarget] = useState<string>('30');
  const [blIdleRate, setBlIdleRate] = useState<string>('2.5');

  // Idle Event Modal
  const [isIdleOpen, setIsIdleOpen] = useState(false);
  const [idleDriver, setIdleDriver] = useState<string>('');
  const [idlePlate, setIdlePlate] = useState<string>('');
  const [idleMinutes, setIdleMinutes] = useState<string>('15');
  const [idleNote, setIdleNote] = useState<string>('');

  const showToastRef = useRef(showToast);
  const tRef = useRef(t);
  useEffect(() => {
    showToastRef.current = showToast;
    tRef.current = t;
  }, [showToast, t]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    fetchDriverLeaderboard(periodMonth, selectedSiteFilter)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setSettingsForm(res.settings);
      })
      .catch((err: any) => {
        if (cancelled) return;
        showToastRef.current(err?.message || tRef.current('customer.driverPerformance.errors.loadFailed'), 'error');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [periodMonth, selectedSiteFilter]);

  const handleRecompute = async () => {
    setIsComputing(true);
    try {
      const res = await recomputeDriverLeaderboard(periodMonth, selectedSiteFilter);
      setData(res);
      showToast(t('customer.driverPerformance.toasts.recomputed'), 'success');
    } catch (err: any) {
      showToast(err?.message || t('customer.driverPerformance.errors.computeFailed'), 'error');
    } finally {
      setIsComputing(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateDriverScoreSettings(settingsForm);
      setIsSettingsOpen(false);
      showToast(t('customer.driverPerformance.toasts.settingsSaved'), 'success');
      await handleRecompute();
    } catch (err: any) {
      showToast(err?.message || t('customer.driverPerformance.errors.saveFailed'), 'error');
    }
  };

  const openBaselinesModal = async () => {
    setIsBaselinesOpen(true);
    try {
      const list = await fetchVehicleBaselines();
      setBaselines(list);
    } catch (err: any) {
      showToast(err?.message || t('customer.driverPerformance.errors.loadFailed'), 'error');
    }
  };

  const handleSaveBaseline = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetNum = Number(blTarget);
    const idleNum = Number(blIdleRate);
    if (!Number.isFinite(targetNum) || targetNum <= 0) return;

    const selectedVeh = vehicles.find((v) => v.id === blVehicleId);
    try {
      await saveVehicleBaseline({
        vehicleId: selectedVeh ? selectedVeh.id : null,
        vehiclePlate: selectedVeh ? selectedVeh.plate : null,
        vehicleType: selectedVeh ? selectedVeh.type : blVehicleType,
        meterType: blMeterType,
        targetConsumption: targetNum,
        idleBurnRateLph: Number.isFinite(idleNum) && idleNum >= 0 ? idleNum : 2.5
      });
      const list = await fetchVehicleBaselines();
      setBaselines(list);
      showToast(t('customer.driverPerformance.toasts.baselineSaved'), 'success');
    } catch (err: any) {
      showToast(err?.message || t('customer.driverPerformance.errors.saveFailed'), 'error');
    }
  };

  const openIdleModal = () => {
    setIdleDriver(drivers[0]?.name || '');
    setIdlePlate(vehicles[0]?.plate || '');
    setIdleMinutes('15');
    setIdleNote('');
    setIsIdleOpen(true);
  };

  const handleCreateIdle = async (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Number(idleMinutes);
    if (!idleDriver || !idlePlate || !Number.isFinite(mins) || mins <= 0) return;
    const endedAt = new Date();
    const startedAt = new Date(endedAt.getTime() - mins * 60_000);
    try {
      await createIdleEvent({
        driverName: idleDriver,
        vehiclePlate: idlePlate,
        siteName: selectedSiteFilter !== 'TÜMÜ' ? selectedSiteFilter : null,
        startedAt: startedAt.toISOString(),
        endedAt: endedAt.toISOString(),
        durationMinutes: mins,
        source: 'MANUAL',
        note: idleNote.trim() || undefined
      });
      setIsIdleOpen(false);
      showToast(t('customer.driverPerformance.toasts.idleSaved'), 'success');
      await handleRecompute();
    } catch (err: any) {
      showToast(err?.message || t('customer.driverPerformance.errors.saveFailed'), 'error');
    }
  };

  const summary = data?.summary;
  const ranked = data?.ranked || [];
  const insufficient = data?.insufficientData || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-indigo-600">
            {t('customer.driverPerformance.eyebrow')}
          </span>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
            {t('customer.driverPerformance.title')}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {t('customer.driverPerformance.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={periodMonth}
            onChange={(e) => setPeriodMonth(e.target.value)}
            aria-label={t('customer.driverPerformance.periodLabel')}
            className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-800 shadow-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
          <button
            type="button"
            onClick={openIdleModal}
            className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5" />
            {t('customer.driverPerformance.actions.addIdle')}
          </button>
          <button
            type="button"
            onClick={openBaselinesModal}
            className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {t('customer.driverPerformance.actions.baselines')}
          </button>
          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" />
            {t('customer.driverPerformance.actions.settings')}
          </button>
          <button
            type="button"
            disabled={isComputing}
            onClick={handleRecompute}
            className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isComputing ? 'animate-spin' : ''}`} />
            {t('customer.driverPerformance.actions.recompute')}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <AnimatedContent distance={12} duration={0.35}>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>{t('customer.driverPerformance.kpis.avgScore')}</span>
              <Award className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-slate-900 tabular-nums">
                <CountUp to={summary?.averageScore ?? 0} decimals={1} />
              </span>
              <span className="text-xs font-medium text-slate-400">/ 100</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              {t('customer.driverPerformance.kpis.rankedCount', {
                ranked: summary?.rankedDrivers ?? 0,
                insufficient: summary?.insufficientDataDrivers ?? 0
              })}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>{t('customer.driverPerformance.kpis.totalSavings')}</span>
              <Fuel className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-emerald-700 tabular-nums">
                <CountUp to={summary?.totalSavedLiters ?? 0} decimals={1} />
              </span>
              <span className="text-xs font-semibold text-emerald-600">
                {t('customer.driverPerformance.units.liter')}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              {formatMoney(summary?.totalSavedAmountTl ?? 0)}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>{t('customer.driverPerformance.kpis.totalBonus')}</span>
              <Coins className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-slate-900 tabular-nums">
                <CountUp to={summary?.totalBonusAmountTl ?? 0} decimals={2} />
              </span>
              <span className="text-xs font-semibold text-slate-500">₺</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              {t('customer.driverPerformance.kpis.sharePct', {
                pct: data?.settings.incentiveSharePct ?? 15
              })}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>{t('customer.driverPerformance.kpis.idleWaste')}</span>
              <Flame className="w-4 h-4 text-rose-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-rose-700 tabular-nums">
                <CountUp to={summary?.totalIdleWasteLiters ?? 0} decimals={1} />
              </span>
              <span className="text-xs font-semibold text-rose-600">
                {t('customer.driverPerformance.units.liter')}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              {formatMoney(summary?.totalIdleWasteCostTl ?? 0)}
            </p>
          </div>
        </div>
      </AnimatedContent>

      {/* Leaderboard Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {t('customer.driverPerformance.leaderboard.title')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('customer.driverPerformance.leaderboard.weightsInfo')}
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            {t('customer.driverPerformance.leaderboard.periodBadge', { period: periodMonth })}
          </span>
        </div>

        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {t('customer.driverPerformance.loading')}
          </div>
        ) : ranked.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Award className="w-7 h-7 text-slate-400" />}
              title={t('customer.driverPerformance.empty.title')}
              description={t('customer.driverPerformance.empty.description')}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">{t('customer.driverPerformance.columns.rank')}</th>
                  <th className="py-3 px-4">{t('customer.driverPerformance.columns.driver')}</th>
                  <th className="py-3 px-4">{t('customer.driverPerformance.columns.score')}</th>
                  <th className="py-3 px-4">{t('customer.driverPerformance.columns.breakdown')}</th>
                  <th className="py-3 px-4">{t('customer.driverPerformance.columns.consumption')}</th>
                  <th className="py-3 px-4">{t('customer.driverPerformance.columns.idleWaste')}</th>
                  <th className="py-3 px-4">{t('customer.driverPerformance.columns.savingsBonus')}</th>
                  <th className="py-3 px-4">{t('customer.driverPerformance.columns.badges')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {ranked.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className={`w-7 h-7 rounded-full inline-flex items-center justify-center text-xs font-bold ${
                          row.rank === 1
                            ? 'bg-amber-100 text-amber-800 border border-amber-300'
                            : row.rank === 2
                              ? 'bg-slate-200 text-slate-700'
                              : row.rank === 3
                                ? 'bg-orange-100 text-orange-800'
                                : 'bg-slate-100 text-slate-600'
                        }`}>
                          #{row.rank}
                        </span>
                        {row.rank_change !== null && row.rank_change > 0 ? (
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-600">
                            <TrendingUp className="w-3.5 h-3.5" />+{row.rank_change}
                          </span>
                        ) : row.rank_change !== null && row.rank_change < 0 ? (
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-rose-600">
                            <TrendingDown className="w-3.5 h-3.5" />{row.rank_change}
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-[11px] text-slate-400">
                            <Minus className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{row.driver_name}</div>
                      <div className="text-xs text-slate-500">
                        {row.primary_vehicle_plate || '—'} · {row.primary_vehicle_type || '—'}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-sm font-bold tabular-nums ${scoreColorClass(row.total_score)}`}>
                        {row.total_score.toFixed(1)}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 min-w-[180px]">
                      <div className="space-y-1 text-[11px]">
                        <div className="flex justify-between text-slate-600">
                          <span>{t('customer.driverPerformance.breakdown.efficiency')}</span>
                          <span className="font-semibold tabular-nums">{row.efficiency_score.toFixed(1)} / 60</span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                          <span>{t('customer.driverPerformance.breakdown.idle')}</span>
                          <span className="font-semibold tabular-nums">{row.idle_score.toFixed(1)} / 30</span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                          <span>{t('customer.driverPerformance.breakdown.consistency')}</span>
                          <span className="font-semibold tabular-nums">{row.consistency_score.toFixed(1)} / 10</span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                      <div className="font-semibold text-slate-800 tabular-nums">
                        {`${row.actual_consumption !== null ? row.actual_consumption.toFixed(1) : '—'} / ${row.target_consumption !== null ? row.target_consumption.toFixed(1) : '—'} ${row.meter_type === 'MOTOR_SAAT' ? t('customer.driverPerformance.units.perHour') : t('customer.driverPerformance.units.per100Km')}`}
                      </div>
                      <div className="text-slate-500 tabular-nums">
                        {`${row.actual_liters.toFixed(1)} ${t('customer.driverPerformance.units.liter')} · ${row.transaction_count} ${t('customer.driverPerformance.txUnit')}`}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                      <div className="font-semibold text-rose-700 tabular-nums">
                        {`${row.idle_waste_liters.toFixed(1)} ${t('customer.driverPerformance.units.liter')} (${formatMoney(row.idle_waste_cost_tl)})`}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {`${row.idle_minutes.toFixed(0)} ${t('customer.driverPerformance.units.minute')} · ${row.idle_data_source === 'TELEMETRY' ? t('customer.driverPerformance.source.telemetry') : t('customer.driverPerformance.source.estimated')}`}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                      <div className="font-semibold text-emerald-700 tabular-nums">
                        {`+${row.net_saved_liters.toFixed(1)} ${t('customer.driverPerformance.units.liter')} (${formatMoney(row.saved_amount_tl)})`}
                      </div>
                      <div className="text-[11px] font-semibold text-amber-700 tabular-nums">
                        {`${t('customer.driverPerformance.bonusLabel')}: ${formatMoney(row.bonus_amount_tl)}`}
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1">
                        {row.badges.length === 0 ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : (
                          row.badges.map((b) => (
                            <span
                              key={b}
                              className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200"
                            >
                              {t(`customer.driverPerformance.badges.${b}`)}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Insufficient Data Section */}
      {insufficient.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center gap-2 bg-amber-50/50">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {t('customer.driverPerformance.insufficient.title', { count: insufficient.length })}
              </h3>
              <p className="text-xs text-slate-500">
                {t('customer.driverPerformance.insufficient.subtitle')}
              </p>
            </div>
          </div>
          <div className="divide-y divide-slate-100">
            {insufficient.map((row) => (
              <div key={row.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <div>
                  <span className="font-semibold text-slate-800">{row.driver_name}</span>
                  <span className="text-xs text-slate-500 ml-2">
                    {row.primary_vehicle_plate || '—'} · {row.transaction_count} {t('customer.driverPerformance.txUnit')}
                  </span>
                </div>
                <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                  {row.insufficient_reason || t('customer.driverPerformance.insufficient.defaultReason')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {isSettingsOpen && (
      <Modal
        icon={<Settings2 className="w-5 h-5" />}
        onClose={() => setIsSettingsOpen(false)}
        title={t('customer.driverPerformance.settingsModal.title')}
      >
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t('customer.driverPerformance.settingsModal.incentiveSharePct')}>
              <NumericInput
                step="0.5"
                min="0"
                max="100"
                value={settingsForm.incentiveSharePct}
                onValueChange={(val) => setSettingsForm({ ...settingsForm, incentiveSharePct: val })}
                className={monoInputClass}
              />
            </Field>
            <Field label={t('customer.driverPerformance.settingsModal.defaultFuelPriceTl')}>
              <NumericInput
                step="0.1"
                min="1"
                value={settingsForm.defaultFuelPriceTl}
                onValueChange={(val) => setSettingsForm({ ...settingsForm, defaultFuelPriceTl: val })}
                className={monoInputClass}
              />
            </Field>
            <Field label={t('customer.driverPerformance.settingsModal.minTransactions')}>
              <NumericInput
                min="1"
                value={settingsForm.minTransactions}
                onValueChange={(val) => setSettingsForm({ ...settingsForm, minTransactions: val })}
                className={monoInputClass}
              />
            </Field>
            <Field label={t('customer.driverPerformance.settingsModal.idleThresholdMinutes')}>
              <NumericInput
                min="1"
                value={settingsForm.idleThresholdMinutes}
                onValueChange={(val) => setSettingsForm({ ...settingsForm, idleThresholdMinutes: val })}
                className={monoInputClass}
              />
            </Field>
            <Field label={t('customer.driverPerformance.settingsModal.minUsageKm')}>
              <NumericInput
                min="0"
                value={settingsForm.minUsageKm}
                onValueChange={(val) => setSettingsForm({ ...settingsForm, minUsageKm: val })}
                className={monoInputClass}
              />
            </Field>
            <Field label={t('customer.driverPerformance.settingsModal.minUsageHours')}>
              <NumericInput
                min="0"
                value={settingsForm.minUsageHours}
                onValueChange={(val) => setSettingsForm({ ...settingsForm, minUsageHours: val })}
                className={monoInputClass}
              />
            </Field>
          </div>
          <FormActions
            onCancel={() => setIsSettingsOpen(false)}
            submitLabel={t('customer.driverPerformance.settingsModal.submit')}
          />
        </form>
      </Modal>
      )}

      {/* Baselines Modal */}
      {isBaselinesOpen && (
      <Modal
        icon={<SlidersHorizontal className="w-5 h-5" />}
        onClose={() => setIsBaselinesOpen(false)}
        title={t('customer.driverPerformance.baselinesModal.title')}
      >
        <div className="space-y-4">
          <form onSubmit={handleSaveBaseline} className="space-y-3 border-b border-slate-200 pb-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={t('customer.driverPerformance.baselinesModal.vehicle')}>
                <select
                  value={blVehicleId}
                  onChange={(e) => {
                    setBlVehicleId(e.target.value);
                    const v = vehicles.find((x) => x.id === e.target.value);
                    if (v) setBlVehicleType(v.type);
                  }}
                  className={inputClass}
                >
                  <option value="">{t('customer.driverPerformance.baselinesModal.classDefault')}</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>{v.plate} ({v.type})</option>
                  ))}
                </select>
              </Field>
              <Field label={t('customer.driverPerformance.baselinesModal.vehicleType')}>
                <input
                  type="text"
                  value={blVehicleType}
                  onChange={(e) => setBlVehicleType(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label={t('customer.driverPerformance.baselinesModal.meterType')}>
                <select
                  value={blMeterType}
                  onChange={(e) => setBlMeterType(e.target.value as 'KM' | 'MOTOR_SAAT')}
                  className={inputClass}
                >
                  <option value="KM">{t('customer.driverPerformance.units.meterKmOption')}</option>
                  <option value="MOTOR_SAAT">{t('customer.driverPerformance.units.meterHoursOption')}</option>
                </select>
              </Field>
              <Field label={t('customer.driverPerformance.baselinesModal.targetConsumption')}>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={blTarget}
                  onChange={(e) => setBlTarget(e.target.value)}
                  className={monoInputClass}
                />
              </Field>
              <Field label={t('customer.driverPerformance.baselinesModal.idleBurnRate')}>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={blIdleRate}
                  onChange={(e) => setBlIdleRate(e.target.value)}
                  className={monoInputClass}
                />
              </Field>
            </div>
            <FormActions
              onCancel={() => setIsBaselinesOpen(false)}
              submitLabel={t('customer.driverPerformance.baselinesModal.submit')}
            />
          </form>

          {baselines.length > 0 && (
            <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 text-xs">
              {baselines.map((b) => (
                <div key={b.id} className="py-2 flex items-center justify-between">
                  <span className="font-semibold text-slate-800">
                    {b.vehicle_plate ? `${b.vehicle_plate} (${b.vehicle_type})` : b.vehicle_type}
                  </span>
                  <span className="text-slate-600 tabular-nums">
                    {`${b.target_consumption} ${b.meter_type === 'MOTOR_SAAT' ? t('customer.driverPerformance.units.perHour') : t('customer.driverPerformance.units.per100Km')} · ${b.idle_burn_rate_lph} ${t('customer.driverPerformance.units.perHour')}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
      )}

      {/* Idle Event Modal */}
      {isIdleOpen && (
      <Modal
        icon={<Clock className="w-5 h-5" />}
        onClose={() => setIsIdleOpen(false)}
        title={t('customer.driverPerformance.idleModal.title')}
      >
        <form onSubmit={handleCreateIdle} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t('customer.driverPerformance.idleModal.driver')}>
              <select
                value={idleDriver}
                onChange={(e) => setIdleDriver(e.target.value)}
                className={inputClass}
              >
                {drivers.map((d) => (
                  <option key={d.id} value={d.name}>{d.name}</option>
                ))}
              </select>
            </Field>
            <Field label={t('customer.driverPerformance.idleModal.vehicle')}>
              <select
                value={idlePlate}
                onChange={(e) => setIdlePlate(e.target.value)}
                className={inputClass}
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.plate}>{v.plate} ({v.type})</option>
                ))}
              </select>
            </Field>
            <Field label={t('customer.driverPerformance.idleModal.durationMinutes')}>
              <input
                type="number"
                min="1"
                value={idleMinutes}
                onChange={(e) => setIdleMinutes(e.target.value)}
                className={monoInputClass}
              />
            </Field>
            <Field label={t('customer.driverPerformance.idleModal.note')}>
              <input
                type="text"
                value={idleNote}
                onChange={(e) => setIdleNote(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <FormActions
            onCancel={() => setIsIdleOpen(false)}
            submitLabel={t('customer.driverPerformance.idleModal.submit')}
          />
        </form>
      </Modal>
      )}
    </div>
  );
};
