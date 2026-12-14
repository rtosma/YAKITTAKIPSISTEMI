import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  AlertTriangle,
  Download,
  Lock,
  Unlock,
  CheckCircle2,
  Search,
  Trash2,
  Pencil,
  Activity
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  fetchDriverLeaderboard,
  recomputeDriverLeaderboard,
  updateDriverScoreSettings,
  fetchVehicleBaselines,
  saveVehicleBaseline,
  deleteVehicleBaseline,
  fetchIdleEvents,
  createIdleEvent,
  deleteIdleEvent,
  fetchDriverPerformanceHistory,
  updatePerformancePeriodStatus,
  downloadDriverPerformanceCsv,
  type DriverMonthlyScoreItem,
  type DriverPerformanceHistory,
  type DriverPerformanceLeaderboard,
  type DriverScoreSettings,
  type IdleEventItem,
  type VehicleBaselineItem
} from '../../hooks/useDriverPerformance';
import { resolveMeterTypeForVehicleType } from '../../hooks/useMeterReadings';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { ModuleDisabledNotice } from '../../components/ui/ModuleDisabledNotice';
import { Field, FormActions, NumericInput, inputClass, monoInputClass } from '../../components/ui/form';
import { AnimatedContent, CountUp } from '../../components/reactbits';

type TabKey = 'leaderboard' | 'idleEvents';
type SortKey = 'rank' | 'total_score' | 'net_saved_liters' | 'idle_waste_liters' | 'bonus_amount_tl';

function currentYearMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function defaultDateTimeForPeriod(periodMonth: string): string {
  const cur = currentYearMonth();
  if (periodMonth === cur) {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }
  const [yStr, mStr] = periodMonth.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return '';
  const lastDay = new Date(y, m, 0).getDate();
  return `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}T12:00`;
}

function formatMoney(val: number): string {
  return `${val.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' });
}

function scoreColorClass(score: number): string {
  if (score >= 85) return 'text-emerald-700 bg-emerald-50 border-emerald-200';
  if (score >= 65) return 'text-amber-700 bg-amber-50 border-amber-200';
  return 'text-red-700 bg-red-50 border-red-200';
}

function periodStatusClass(status: 'TASLAK' | 'ONAYLANDI' | 'ODENDI'): string {
  if (status === 'ODENDI') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (status === 'ONAYLANDI') return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export const DriverPerformancePage: React.FC = () => {
  const { t } = useTranslation();
  const { currentCompany, currentUser, selectedSiteFilter, drivers, vehicles, showToast } = useApp();

  const isModuleDisabled = currentCompany?.modules?.driverScore === false;
  const isAdmin = currentUser?.role === 'SUPER_ADMIN' || currentUser?.role === 'COMPANY_OWNER';

  const [periodMonth, setPeriodMonth] = useState<string>(currentYearMonth);
  const [activeTab, setActiveTab] = useState<TabKey>('leaderboard');
  const [data, setData] = useState<DriverPerformanceLeaderboard | null>(null);
  const [idleEvents, setIdleEvents] = useState<IdleEventItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isComputing, setIsComputing] = useState<boolean>(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState<boolean>(false);

  // Filters & Sorting
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortKey>('rank');

  // Settings Modal
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsForm, setSettingsForm] = useState<DriverScoreSettings>({
    incentiveSharePct: 15,
    minTransactions: 3,
    minUsageKm: 100,
    minUsageHours: 10,
    idleThresholdMinutes: 5,
    defaultFuelPriceTl: 44.5,
    minBonusScore: 70,
    deductIdleWasteFromSavings: true,
    idleAlarmMinutesThreshold: 60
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
  const [idleEndedAt, setIdleEndedAt] = useState<string>(() => defaultDateTimeForPeriod(currentYearMonth()));
  const [idleMinutes, setIdleMinutes] = useState<string>('15');
  const [idleNote, setIdleNote] = useState<string>('');

  // Driver Detail & Trend Modal
  const [selectedDriverRow, setSelectedDriverRow] = useState<DriverMonthlyScoreItem | null>(null);
  const [driverHistory, setDriverHistory] = useState<DriverPerformanceHistory | null>(null);
  const [isHistoryLoading, setIsHistoryLoading] = useState<boolean>(false);

  const showToastRef = useRef(showToast);
  const tRef = useRef(t);
  useEffect(() => {
    showToastRef.current = showToast;
    tRef.current = t;
  }, [showToast, t]);

  useEffect(() => {
    if (isModuleDisabled) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    Promise.all([
      fetchDriverLeaderboard(periodMonth, selectedSiteFilter),
      fetchIdleEvents({ periodMonth, siteName: selectedSiteFilter })
    ])
      .then(([res, events]) => {
        if (cancelled) return;
        setData(res);
        setSettingsForm(res.settings);
        setIdleEvents(events);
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
  }, [periodMonth, selectedSiteFilter, isModuleDisabled]);

  const periodStatus = data?.periodStatus?.status ?? 'TASLAK';
  const isPeriodLocked = periodStatus !== 'TASLAK';

  const refreshAll = async (recompute: boolean) => {
    const [res, events] = await Promise.all([
      recompute
        ? recomputeDriverLeaderboard(periodMonth, selectedSiteFilter)
        : fetchDriverLeaderboard(periodMonth, selectedSiteFilter),
      fetchIdleEvents({ periodMonth, siteName: selectedSiteFilter })
    ]);
    setData(res);
    setSettingsForm(res.settings);
    setIdleEvents(events);
  };

  const handleRecompute = async () => {
    if (isPeriodLocked) return;
    setIsComputing(true);
    try {
      await refreshAll(true);
      showToast(t('customer.driverPerformance.toasts.recomputed'), 'success');
    } catch (err: any) {
      showToast(err?.message || t('customer.driverPerformance.errors.computeFailed'), 'error');
    } finally {
      setIsComputing(false);
    }
  };

  const handlePeriodStatusChange = async (nextStatus: 'TASLAK' | 'ONAYLANDI' | 'ODENDI') => {
    setIsUpdatingStatus(true);
    try {
      const updated = await updatePerformancePeriodStatus(periodMonth, nextStatus);
      setData((prev) => (prev ? { ...prev, periodStatus: updated } : prev));
      showToast(t('customer.driverPerformance.toasts.periodUpdated'), 'success');
    } catch (err: any) {
      showToast(err?.message || t('customer.driverPerformance.errors.saveFailed'), 'error');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      await downloadDriverPerformanceCsv(periodMonth, selectedSiteFilter);
      showToast(t('customer.driverPerformance.toasts.exported'), 'success');
    } catch (err: any) {
      showToast(err?.message || t('customer.driverPerformance.errors.exportFailed'), 'error');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateDriverScoreSettings(settingsForm);
      setIsSettingsOpen(false);
      showToast(t('customer.driverPerformance.toasts.settingsSaved'), 'success');
      if (!isPeriodLocked) await handleRecompute();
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

  const handleEditBaseline = (b: VehicleBaselineItem) => {
    setBlVehicleId(b.vehicle_id || '');
    setBlVehicleType(b.vehicle_type);
    setBlMeterType(b.meter_type);
    setBlTarget(String(b.target_consumption));
    setBlIdleRate(String(b.idle_burn_rate_lph));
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
      if (!isPeriodLocked && isAdmin) await handleRecompute();
    } catch (err: any) {
      showToast(err?.message || t('customer.driverPerformance.errors.saveFailed'), 'error');
    }
  };

  const handleDeleteBaseline = async (id: string) => {
    try {
      await deleteVehicleBaseline(id);
      const list = await fetchVehicleBaselines();
      setBaselines(list);
      showToast(t('customer.driverPerformance.toasts.baselineDeleted'), 'success');
      if (!isPeriodLocked && isAdmin) await handleRecompute();
    } catch (err: any) {
      showToast(err?.message || t('customer.driverPerformance.errors.deleteFailed'), 'error');
    }
  };

  const openIdleModal = () => {
    setIdleDriver(drivers[0]?.name || '');
    setIdlePlate(vehicles[0]?.plate || '');
    setIdleEndedAt(defaultDateTimeForPeriod(periodMonth));
    setIdleMinutes('15');
    setIdleNote('');
    setIsIdleOpen(true);
  };

  const handleCreateIdle = async (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Number(idleMinutes);
    if (!idleDriver || !idlePlate || !Number.isFinite(mins) || mins <= 0) return;
    const endedAt = idleEndedAt ? new Date(idleEndedAt) : new Date();
    if (Number.isNaN(endedAt.getTime())) return;
    const startedAt = new Date(endedAt.getTime() - mins * 60_000);
    try {
      await createIdleEvent({
        driverName: idleDriver,
        vehiclePlate: idlePlate,
        siteName: selectedSiteFilter !== 'TÜMÜ' && selectedSiteFilter !== 'Tümü' ? selectedSiteFilter : null,
        startedAt: startedAt.toISOString(),
        endedAt: endedAt.toISOString(),
        durationMinutes: mins,
        source: 'MANUAL',
        note: idleNote.trim() || undefined
      });
      setIsIdleOpen(false);
      showToast(t('customer.driverPerformance.toasts.idleSaved'), 'success');
      await refreshAll(!isPeriodLocked && isAdmin);
    } catch (err: any) {
      showToast(err?.message || t('customer.driverPerformance.errors.saveFailed'), 'error');
    }
  };

  const handleDeleteIdleEvent = async (id: string) => {
    try {
      await deleteIdleEvent(id);
      showToast(t('customer.driverPerformance.toasts.idleDeleted'), 'success');
      await refreshAll(!isPeriodLocked && isAdmin);
    } catch (err: any) {
      showToast(err?.message || t('customer.driverPerformance.errors.deleteFailed'), 'error');
    }
  };

  const openDriverDetail = async (row: DriverMonthlyScoreItem) => {
    setSelectedDriverRow(row);
    setDriverHistory(null);
    setIsHistoryLoading(true);
    try {
      const hist = await fetchDriverPerformanceHistory(row.driver_name, 12);
      setDriverHistory(hist);
    } catch (err: any) {
      showToast(err?.message || t('customer.driverPerformance.errors.loadFailed'), 'error');
    } finally {
      setIsHistoryLoading(false);
    }
  };

  const summary = data?.summary;
  const ranked = data?.ranked || [];
  const insufficient = data?.insufficientData || [];

  const availableVehicleTypes = useMemo(() => {
    const types = new Set<string>();
    for (const r of ranked) {
      if (r.primary_vehicle_type) types.add(r.primary_vehicle_type);
    }
    return Array.from(types).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [ranked]);

  const filteredRanked = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    const list = ranked.filter((r) => {
      if (vehicleTypeFilter && r.primary_vehicle_type !== vehicleTypeFilter) return false;
      if (!q) return true;
      return (
        r.driver_name.toLocaleLowerCase('tr-TR').includes(q) ||
        (r.primary_vehicle_plate || '').toLocaleLowerCase('tr-TR').includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'total_score') return b.total_score - a.total_score;
      if (sortBy === 'net_saved_liters') return b.net_saved_liters - a.net_saved_liters;
      if (sortBy === 'idle_waste_liters') return b.idle_waste_liters - a.idle_waste_liters;
      if (sortBy === 'bonus_amount_tl') return b.bonus_amount_tl - a.bonus_amount_tl;
      return (a.rank ?? 9999) - (b.rank ?? 9999);
    });
  }, [ranked, searchQuery, vehicleTypeFilter, sortBy]);

  if (isModuleDisabled) {
    return <ModuleDisabledNotice moduleLabel={t('customer.driverPerformance.moduleLabel')} />;
  }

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
          {isAdmin && (
            <>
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
            </>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {t('customer.driverPerformance.actions.exportCsv')}
          </button>
          {isAdmin && (
            <button
              type="button"
              disabled={isComputing || isPeriodLocked}
              title={isPeriodLocked ? t('customer.driverPerformance.periodStatus.lockedHint') : undefined}
              onClick={handleRecompute}
              className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isComputing ? 'animate-spin' : ''}`} />
              {t('customer.driverPerformance.actions.recompute')}
            </button>
          )}
        </div>
      </div>

      {/* Period Status / Lock Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2.5">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold ${periodStatusClass(periodStatus)}`}>
            {isPeriodLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            {t(`customer.driverPerformance.periodStatus.${periodStatus}`)}
          </span>
          {isPeriodLocked && (
            <span className="text-xs text-slate-500">
              {t('customer.driverPerformance.periodStatus.lockedHint')}
            </span>
          )}
        </div>
        {isAdmin && (
          <div className="flex items-center gap-2">
            {periodStatus === 'TASLAK' && (
              <button
                type="button"
                disabled={isUpdatingStatus}
                onClick={() => handlePeriodStatusChange('ONAYLANDI')}
                className="h-8 px-3 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {t('customer.driverPerformance.periodStatus.approve')}
              </button>
            )}
            {periodStatus === 'ONAYLANDI' && (
              <>
                <button
                  type="button"
                  disabled={isUpdatingStatus}
                  onClick={() => handlePeriodStatusChange('ODENDI')}
                  className="h-8 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Coins className="w-3.5 h-3.5" />
                  {t('customer.driverPerformance.periodStatus.markPaid')}
                </button>
                <button
                  type="button"
                  disabled={isUpdatingStatus}
                  onClick={() => handlePeriodStatusChange('TASLAK')}
                  className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  {t('customer.driverPerformance.periodStatus.reopen')}
                </button>
              </>
            )}
            {periodStatus === 'ODENDI' && (
              <button
                type="button"
                disabled={isUpdatingStatus}
                onClick={() => handlePeriodStatusChange('TASLAK')}
                className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                {t('customer.driverPerformance.periodStatus.reopen')}
              </button>
            )}
          </div>
        )}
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

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('leaderboard')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
            activeTab === 'leaderboard'
              ? 'border-indigo-600 text-indigo-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          {t('customer.driverPerformance.tabs.leaderboard')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('idleEvents')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
            activeTab === 'idleEvents'
              ? 'border-indigo-600 text-indigo-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          {t('customer.driverPerformance.tabs.idleEvents', { count: idleEvents.length })}
        </button>
      </div>

      {activeTab === 'leaderboard' ? (
        <>
          {/* Leaderboard Table */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {t('customer.driverPerformance.leaderboard.title')}
                </h2>
                <p className="text-xs text-slate-500">
                  {t('customer.driverPerformance.leaderboard.weightsInfo')} · {t('customer.driverPerformance.leaderboard.viewDetailHint')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('customer.driverPerformance.filters.searchPlaceholder')}
                    className="h-8 pl-8 pr-3 rounded-lg border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
                <select
                  value={vehicleTypeFilter}
                  onChange={(e) => setVehicleTypeFilter(e.target.value)}
                  aria-label={t('customer.driverPerformance.filters.allTypes')}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700"
                >
                  <option value="">{t('customer.driverPerformance.filters.allTypes')}</option>
                  {availableVehicleTypes.map((vt) => (
                    <option key={vt} value={vt}>{vt}</option>
                  ))}
                </select>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  aria-label={t('customer.driverPerformance.filters.sortLabel')}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700"
                >
                  <option value="rank">{t('customer.driverPerformance.filters.sortRank')}</option>
                  <option value="total_score">{t('customer.driverPerformance.filters.sortScore')}</option>
                  <option value="net_saved_liters">{t('customer.driverPerformance.filters.sortSaved')}</option>
                  <option value="idle_waste_liters">{t('customer.driverPerformance.filters.sortIdleWaste')}</option>
                  <option value="bonus_amount_tl">{t('customer.driverPerformance.filters.sortBonus')}</option>
                </select>
                <span className="text-xs font-semibold text-slate-500">
                  {t('customer.driverPerformance.leaderboard.periodBadge', { period: periodMonth })}
                </span>
              </div>
            </div>

            {isLoading ? (
              <div className="p-8 text-center text-sm text-slate-500">
                {t('customer.driverPerformance.loading')}
              </div>
            ) : filteredRanked.length === 0 ? (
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
                    {filteredRanked.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => openDriverDetail(row)}
                        className="hover:bg-indigo-50/40 transition-colors cursor-pointer"
                      >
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
                            {row.detail?.hasMixedMeterTypes
                              ? t('customer.driverPerformance.mixedMetersLabel')
                              : `${row.actual_consumption !== null ? row.actual_consumption.toFixed(1) : '—'} / ${row.target_consumption !== null ? row.target_consumption.toFixed(1) : '—'} ${row.meter_type === 'MOTOR_SAAT' ? t('customer.driverPerformance.units.perHour') : t('customer.driverPerformance.units.per100Km')}`}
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
                            {row.detail?.bonusEligible === false && row.net_saved_liters > 0
                              ? t('customer.driverPerformance.bonusIneligible')
                              : `${t('customer.driverPerformance.bonusLabel')}: ${formatMoney(row.bonus_amount_tl)}`}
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
        </>
      ) : (
        /* Idle Events Tab */
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {t('customer.driverPerformance.idleEventsTab.title')}
              </h2>
              <p className="text-xs text-slate-500">
                {t('customer.driverPerformance.idleEventsTab.subtitle')}
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500">
              {t('customer.driverPerformance.leaderboard.periodBadge', { period: periodMonth })}
            </span>
          </div>
          {idleEvents.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Clock className="w-7 h-7 text-slate-400" />}
                title={t('customer.driverPerformance.idleEventsTab.emptyTitle')}
                description={t('customer.driverPerformance.idleEventsTab.emptyDescription')}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">{t('customer.driverPerformance.idleEventsTab.colDate')}</th>
                    <th className="py-3 px-4">{t('customer.driverPerformance.idleEventsTab.colDriver')}</th>
                    <th className="py-3 px-4">{t('customer.driverPerformance.idleEventsTab.colVehicle')}</th>
                    <th className="py-3 px-4">{t('customer.driverPerformance.idleEventsTab.colDuration')}</th>
                    <th className="py-3 px-4">{t('customer.driverPerformance.idleEventsTab.colWaste')}</th>
                    <th className="py-3 px-4">{t('customer.driverPerformance.idleEventsTab.colSource')}</th>
                    <th className="py-3 px-4">{t('customer.driverPerformance.idleEventsTab.colNote')}</th>
                    <th className="py-3 px-4 text-right">{t('customer.driverPerformance.idleEventsTab.colActions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {idleEvents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 whitespace-nowrap text-slate-700 tabular-nums">
                        {formatDateTime(ev.ended_at)}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{ev.driver_name}</td>
                      <td className="py-3 px-4 text-slate-600">
                        {ev.vehicle_plate} {ev.site_name ? `· ${ev.site_name}` : ''}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-semibold text-slate-800 tabular-nums">
                        {`${ev.duration_minutes.toFixed(0)} ${t('customer.driverPerformance.units.minute')}`}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-semibold text-rose-700 tabular-nums">
                        {`${ev.wasted_liters.toFixed(1)} ${t('customer.driverPerformance.units.liter')} (${formatMoney(ev.wasted_cost_tl)})`}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                          {ev.source === 'TELEMETRY'
                            ? t('customer.driverPerformance.source.telemetry')
                            : t('customer.driverPerformance.source.manual')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500 max-w-[200px] truncate">{ev.note || '—'}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteIdleEvent(ev.id)}
                          aria-label={t('customer.driverPerformance.actions.delete')}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Driver Detail & Trend Modal */}
      {selectedDriverRow && (
        <Modal
          icon={<Activity className="w-5 h-5" />}
          onClose={() => setSelectedDriverRow(null)}
          title={t('customer.driverPerformance.driverDetailModal.title', { name: selectedDriverRow.driver_name })}
        >
          <div className="space-y-4">
            <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/60 space-y-2">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                {t('customer.driverPerformance.driverDetailModal.metricsTitle')}
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <div className="text-slate-500">{t('customer.driverPerformance.driverDetailModal.consumptionRatio')}</div>
                  <div className="font-semibold text-slate-900 tabular-nums">
                    {selectedDriverRow.detail?.consumptionRatio !== null && selectedDriverRow.detail?.consumptionRatio !== undefined
                      ? `${(selectedDriverRow.detail.consumptionRatio * 100).toFixed(0)}%`
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">{t('customer.driverPerformance.driverDetailModal.cvLabel')}</div>
                  <div className="font-semibold text-slate-900 tabular-nums">
                    {selectedDriverRow.detail?.coefficientOfVariation !== null && selectedDriverRow.detail?.coefficientOfVariation !== undefined
                      ? selectedDriverRow.detail.coefficientOfVariation.toFixed(2)
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">{t('customer.driverPerformance.driverDetailModal.anomalyCount')}</div>
                  <div className="font-semibold text-slate-900 tabular-nums">
                    {selectedDriverRow.detail?.anomalyCount ?? 0}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">{t('customer.driverPerformance.driverDetailModal.grossSaved')}</div>
                  <div className="font-semibold text-slate-900 tabular-nums">
                    {`${(selectedDriverRow.detail?.grossSavedLiters ?? selectedDriverRow.net_saved_liters).toFixed(1)} ${t('customer.driverPerformance.units.liter')}`}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">{t('customer.driverPerformance.driverDetailModal.netSaved')}</div>
                  <div className="font-semibold text-emerald-700 tabular-nums">
                    {`${selectedDriverRow.net_saved_liters.toFixed(1)} ${t('customer.driverPerformance.units.liter')}`}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">{t('customer.driverPerformance.driverDetailModal.bonusStatus')}</div>
                  <div className="font-semibold text-slate-900">
                    {selectedDriverRow.detail?.bonusEligible === false
                      ? t('customer.driverPerformance.driverDetailModal.ineligible', { min: data?.settings.minBonusScore ?? 70 })
                      : t('customer.driverPerformance.driverDetailModal.eligible', { min: data?.settings.minBonusScore ?? 70 })}
                  </div>
                </div>
              </div>
            </div>

            {isHistoryLoading ? (
              <div className="py-6 text-center text-xs text-slate-500">
                {t('customer.driverPerformance.driverDetailModal.loading')}
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    {t('customer.driverPerformance.driverDetailModal.trendTitle')}
                  </h3>
                  {!driverHistory || driverHistory.months.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      {t('customer.driverPerformance.driverDetailModal.noTrend')}
                    </p>
                  ) : (
                    <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                      {driverHistory.months.map((m) => (
                        <div key={m.id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                          <div className="font-semibold text-slate-800 tabular-nums w-20">{m.period_month}</div>
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-indigo-500 rounded-full"
                              style={{ width: `${Math.min(100, Math.max(0, m.total_score))}%` }}
                            />
                          </div>
                          <div className="font-bold text-slate-900 tabular-nums w-14 text-right">
                            {m.total_score.toFixed(1)}
                          </div>
                          <div className="text-emerald-700 tabular-nums w-24 text-right">
                            {`+${m.net_saved_liters.toFixed(1)} ${t('customer.driverPerformance.units.liter')}`}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    {t('customer.driverPerformance.driverDetailModal.recentIdleTitle')}
                  </h3>
                  {!driverHistory || driverHistory.idleEvents.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      {t('customer.driverPerformance.driverDetailModal.noIdle')}
                    </p>
                  ) : (
                    <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl text-xs">
                      {driverHistory.idleEvents.slice(0, 10).map((ev) => (
                        <div key={ev.id} className="px-3 py-2 flex items-center justify-between gap-2">
                          <span className="text-slate-600 tabular-nums">{formatDateTime(ev.ended_at)}</span>
                          <span className="text-slate-800 font-medium">{ev.vehicle_plate}</span>
                          <span className="text-rose-700 font-semibold tabular-nums">
                            {`${ev.duration_minutes.toFixed(0)} ${t('customer.driverPerformance.units.minute')} · ${ev.wasted_liters.toFixed(1)} ${t('customer.driverPerformance.units.liter')}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setSelectedDriverRow(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                {t('customer.driverPerformance.driverDetailModal.close')}
              </button>
            </div>
          </div>
        </Modal>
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
              <Field label={t('customer.driverPerformance.settingsModal.minBonusScore')}>
                <NumericInput
                  min="0"
                  max="100"
                  value={settingsForm.minBonusScore}
                  onValueChange={(val) => setSettingsForm({ ...settingsForm, minBonusScore: val })}
                  className={monoInputClass}
                />
              </Field>
              <Field label={t('customer.driverPerformance.settingsModal.idleAlarmMinutesThreshold')}>
                <NumericInput
                  min="5"
                  value={settingsForm.idleAlarmMinutesThreshold}
                  onValueChange={(val) => setSettingsForm({ ...settingsForm, idleAlarmMinutesThreshold: val })}
                  className={monoInputClass}
                />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.deductIdleWasteFromSavings}
                onChange={(e) => setSettingsForm({ ...settingsForm, deductIdleWasteFromSavings: e.target.checked })}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>{t('customer.driverPerformance.settingsModal.deductIdleWasteFromSavings')}</span>
            </label>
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
                      if (v) {
                        setBlVehicleType(v.type);
                        setBlMeterType(resolveMeterTypeForVehicleType(v.type));
                      }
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
                    readOnly={Boolean(blVehicleId)}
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
                  <div key={b.id} className="py-2 flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      {b.vehicle_plate ? `${b.vehicle_plate} (${b.vehicle_type})` : b.vehicle_type}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-600 tabular-nums">
                        {`${b.target_consumption} ${b.meter_type === 'MOTOR_SAAT' ? t('customer.driverPerformance.units.perHour') : t('customer.driverPerformance.units.per100Km')} · ${b.idle_burn_rate_lph} ${t('customer.driverPerformance.units.perHour')}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleEditBaseline(b)}
                        aria-label={t('customer.driverPerformance.actions.edit')}
                        className="p-1 rounded text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBaseline(b.id)}
                        aria-label={t('customer.driverPerformance.actions.delete')}
                        className="p-1 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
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
              <Field label={t('customer.driverPerformance.idleModal.endedAt')}>
                <input
                  type="datetime-local"
                  value={idleEndedAt}
                  onChange={(e) => setIdleEndedAt(e.target.value)}
                  className={monoInputClass}
                />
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
              <div className="sm:col-span-2">
                <Field label={t('customer.driverPerformance.idleModal.note')}>
                  <input
                    type="text"
                    value={idleNote}
                    onChange={(e) => setIdleNote(e.target.value)}
                    className={inputClass}
                  />
                </Field>
              </div>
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
