import React, { useEffect, useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { AlertTriangle, ClipboardPaste, ShieldAlert } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  currentPeriodLabel,
  fetchMissingMeterReadings,
  formatSuspicionDetail,
  recordMeterReading,
  remindMissingMeterReadings,
  resolveMeterTypeForVehicleType
} from '../../hooks/useMeterReadings';
import { MissingMeterReadings, Vehicle } from '../../types';
import { BulkMeterEntryModal } from './meterReadings/BulkMeterEntryModal';
import { MeterHistoryModal } from './meterReadings/MeterHistoryModal';
import { REASON_LABELS } from './meterReadings/reasonLabels';
import { useBulkMeterEntry } from './meterReadings/useBulkMeterEntry';
import { useMeterHistory } from './meterReadings/useMeterHistory';
import { usePermissions } from '../../hooks/usePermissions';

/**
 * FE-813 (#144) — Km/motor-saat giriş ekranı ve toplu giriş. FLEET-1404 +
 * RES-903'ün backend'i (vehicle_meter_readings, /vehicles/:id/meter-readings,
 * /meter-readings/bulk, /meter-readings/missing) ZATEN TAMDI — önceden
 * frontend'de hiç arayüzü yoktu (grep: sıfır referans). KAPSAM UYARLAMASI
 * (disclosed): bu sayfa COMPANY_OWNER/SUPER_ADMIN'in /panel'inde (tüm filo,
 * toplu/Excel-yapıştırma, eksik giriş panosu, hatırlatma). Ticket'ın "sahada
 * tablet" notu SITE_MANAGER'ı da işaret ediyor ama SITE_MANAGER /panel'e HİÇ
 * giremiyor (PANELS.COMPANY (companyPanel.access) yalnızca SUPER_ADMIN/COMPANY_OWNER, bkz.
 * utils/permissions.ts) — o yüzden SiteOperatorPanel.tsx'e AYRI, küçük/
 * dokunma-dostu tekil bir giriş bölümü eklendi (bkz. o dosyadaki yorum);
 * toplu yapıştırma/Excel İÇE AKTARMA orada YOK (orası zaten kısıtlı bir
 * panel, tam grid'i oraya taşımak orantısız olurdu).
 */
export const MeterReadingsPage: React.FC = () => {
  const { t } = useTranslation();
  const { vehicles, showToast } = useApp();

  const [periodLabel, setPeriodLabel] = useState(currentPeriodLabel());
  const [entries, setEntries] = useState<Record<string, string>>({});
  const [savingVehicleId, setSavingVehicleId] = useState<string | null>(null);
  const [suspiciousConfirm, setSuspiciousConfirm] = useState<{ vehicleId: string; value: number; reasons: string[]; detail: string } | null>(null); // detail burada ZATEN formatlanmış metin olarak tutulur (bkz. formatSuspicionDetail)
  const [overrideReasonInput, setOverrideReasonInput] = useState('');

  const [missing, setMissing] = useState<MissingMeterReadings | null>(null);

  const activeVehicles = useMemo(() => vehicles.filter(v => v.status !== 'PASİF'), [vehicles]);
  const missingPlates = useMemo(() => new Set((missing?.bySite || []).flatMap(s => s.plates)), [missing]);

  const loadMissing = async (period: string) => {
    try {
      setMissing(await fetchMissingMeterReadings(period));
    } catch (err: any) {
      showToast(t('customer.meterReadings.toasts.loadMissingError', { message: err.message }), 'error');
    }
  };

  useEffect(() => {
    loadMissing(periodLabel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodLabel]);

  // RES-903 AC: "Doğrulama uyarısı girişi engellememeli, onay isteyerek
  // geçişe izin vermelidir." Backend 409 METER_READING_SUSPICIOUS döndürürse
  // (overrideReason YOKSA) burada o hatayı YAKALAYIP onay diyaloğu açıyoruz
  // — kalıcı bir engel DEĞİL.
  const handleSave = async (vehicle: Vehicle, overrideReason?: string) => {
    const raw = entries[vehicle.id];
    const value = Number(raw);
    if (!raw || Number.isNaN(value) || value < 0) {
      showToast(t('customer.meterReadings.toasts.invalidValue'), 'error');
      return;
    }
    setSavingVehicleId(vehicle.id);
    try {
      const { warnings } = await recordMeterReading(vehicle.id, {
        value,
        periodLabel,
        meterType: resolveMeterTypeForVehicleType(vehicle.type),
        overrideReason
      });
      showToast(warnings[0] || t('customer.meterReadings.toasts.saved', { plate: vehicle.plate }));
      setEntries(prev => { const next = { ...prev }; delete next[vehicle.id]; return next; });
      setSuspiciousConfirm(null);
      setOverrideReasonInput('');
      await loadMissing(periodLabel);
    } catch (err: any) {
      if (err.details?.error === 'METER_READING_SUSPICIOUS') {
        setSuspiciousConfirm({ vehicleId: vehicle.id, value, reasons: err.details.reasons, detail: formatSuspicionDetail(err.details.detail) });
      } else {
        showToast(t('customer.meterReadings.toasts.saveError', { message: err.message }), 'error');
      }
    } finally {
      setSavingVehicleId(null);
    }
  };

  const handleConfirmOverride = async () => {
    if (!suspiciousConfirm || overrideReasonInput.trim().length < 3) return;
    const vehicle = vehicles.find(v => v.id === suspiciousConfirm.vehicleId);
    if (!vehicle) return;
    await handleSave(vehicle, overrideReasonInput.trim());
  };

  const history = useMeterHistory({ showToast, loadMissing, periodLabel });
  const { historyVehicle, openHistory } = history;

  const handleRemind = async () => {
    try {
      const result = await remindMissingMeterReadings(periodLabel);
      showToast(t('customer.meterReadings.toasts.remindedSites', { count: result.remindedSites }));
    } catch (err: any) {
      showToast(t('customer.meterReadings.toasts.remindError', { message: err.message }), 'error');
    }
  };

  const bulk = useBulkMeterEntry({ periodLabel, showToast, loadMissing });
  const { isBulkModalOpen, setIsBulkModalOpen, setBulkPasteText, setBulkResults } = bulk;
  const { can } = usePermissions();

  const canRemind = can('meters.remind');

  return (
    <div className="space-y-4">
      {/* Kompakt Üst Çubuk */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-base font-semibold text-on-surface tracking-tight">{t('customer.meterReadings.title')}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            aria-label={t('customer.meterReadings.periodLabel')}
            data-testid="period-select"
            value={periodLabel}
            onChange={(e) => setPeriodLabel(e.target.value)}
            className="bg-white border border-slate-200 text-on-surface text-xs font-mono rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
          />
          <button
            type="button"
            data-testid="bulk-open"
            onClick={() => { setIsBulkModalOpen(true); setBulkPasteText(''); setBulkResults(null); }}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface font-medium rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5 text-primary" />
            <span>{t('customer.meterReadings.bulkPasteBtn')}</span>
          </button>
        </div>
      </div>

      {/* FE-813 Kapsam: "Eksik giriş yapılan araçların vurgulanması ve hatırlatma." */}
      {missing && missing.missingCount > 0 && (
        <div className="bg-amber-50/80 border border-amber-200/80 rounded-xl px-4 py-3 flex items-center justify-between gap-4" data-testid="missing-banner">
          <div className="flex items-center gap-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <Trans
                i18nKey="customer.meterReadings.missingBanner"
                count={missing.missingCount}
                values={{ period: periodLabel, count: missing.missingCount }}
                components={{ strong: <strong /> }}
              />
            </span>
          </div>
          {canRemind && (
            <button
              data-testid="remind-missing"
              onClick={handleRemind}
              className="px-3.5 py-1.5 bg-primary text-on-primary-container hover:bg-primary-container rounded-lg text-xs font-medium transition-colors cursor-pointer shrink-0 shadow-xs"
            >
              {t('customer.meterReadings.remindBtn')}
            </button>
          )}
        </div>
      )}

      {/* FE-813 Kapsam: "Dönem seçimi ve araç listesi üzerinde satır içi değer girişi." */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse" data-testid="meter-table">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-xs font-medium text-on-surface-variant">
                <th className="py-2.5 px-4 font-medium">{t('customer.meterReadings.table.plate')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.meterReadings.table.vehicleType')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.meterReadings.table.unit')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.meterReadings.table.periodValue', { period: periodLabel })}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.meterReadings.table.status')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{t('customer.meterReadings.table.action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeVehicles.map((v) => {
                const unit = resolveMeterTypeForVehicleType(v.type);
                const isMissing = missingPlates.has(v.plate);
                const isConfirming = suspiciousConfirm?.vehicleId === v.id;
                return (
                  <React.Fragment key={v.id}>
                    <tr data-testid="meter-row" data-plate={v.plate} className={`hover:bg-slate-50/70 transition-colors ${isMissing ? 'bg-amber-50/40' : ''}`}>
                      <td className="py-3 px-4 font-mono font-semibold text-on-surface whitespace-nowrap">{v.plate}</td>
                      <td className="py-3 px-4 text-on-surface">{v.type}</td>
                      <td className="py-3 px-4 text-on-surface-variant">{unit === 'KM' ? t('customer.meterReadings.unitKm') : t('customer.meterReadings.unitEngineHours')}</td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          data-testid="meter-value-input"
                          value={entries[v.id] ?? ''}
                          onChange={(e) => setEntries(prev => ({ ...prev, [v.id]: e.target.value }))}
                          placeholder={unit === 'KM' ? t('customer.meterReadings.placeholderKm') : t('customer.meterReadings.placeholderHours')}
                          className="w-28 bg-white border border-slate-200 text-on-surface font-mono text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors tabular-nums"
                        />
                      </td>
                      <td className="py-3 px-4">
                        {isMissing ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            {t('customer.meterReadings.statusMissing')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            {t('customer.meterReadings.statusEntered')}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5">
                        <button
                          data-testid="meter-save"
                          onClick={() => handleSave(v)}
                          disabled={savingVehicleId === v.id || !entries[v.id]}
                          className="px-3 py-1.5 bg-primary text-on-primary-container hover:bg-primary-container rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 shadow-xs"
                        >
                          {savingVehicleId === v.id ? t('common.saving') : t('common.save')}
                        </button>
                        <button
                          data-testid="meter-history-open"
                          onClick={() => openHistory(v)}
                          className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-medium transition-colors cursor-pointer"
                        >
                          {t('customer.meterReadings.historyBtn')}
                        </button>
                      </td>
                    </tr>
                    {isConfirming && suspiciousConfirm && (
                      <tr data-testid="suspicion-confirm-row">
                        <td colSpan={6} className="bg-amber-50/70 border-t border-amber-200/80 px-5 py-3.5">
                          <div className="flex flex-col md:flex-row md:items-center gap-3 text-xs">
                            <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                            <div className="flex-1">
                              <p className="text-red-600 font-semibold" data-testid="suspicion-reasons">
                                {t('customer.meterReadings.suspiciousEntry', { reasons: suspiciousConfirm.reasons.map(r => REASON_LABELS[r] || r).join(', ') })}
                              </p>
                              <p className="text-on-surface-variant mt-0.5">{suspiciousConfirm.detail}</p>
                            </div>
                            <input
                              type="text"
                              data-testid="override-reason-input"
                              value={overrideReasonInput}
                              onChange={(e) => setOverrideReasonInput(e.target.value)}
                              placeholder={t('customer.meterReadings.overrideReasonPlaceholder')}
                              className="w-full md:w-64 bg-white border border-slate-200 text-on-surface text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => { setSuspiciousConfirm(null); setOverrideReasonInput(''); }}
                                className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-medium transition-colors cursor-pointer"
                              >
                                {t('common.cancel')}
                              </button>
                              <button
                                data-testid="override-confirm"
                                onClick={handleConfirmOverride}
                                disabled={overrideReasonInput.trim().length < 3 || savingVehicleId === v.id}
                                className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-40"
                              >
                                {t('customer.meterReadings.confirmAndSave')}
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* FE-813 Kapsam: "Düzeltme geçmişinin görüntülenmesi." */}
      {historyVehicle && (
        <MeterHistoryModal {...history} />
      )}

      {/* FE-813 Kapsam: "Toplu giriş: tablo yapıştırma veya Excel içe aktarma." */}
      {isBulkModalOpen && (
        <BulkMeterEntryModal {...bulk} />
      )}
    </div>
  );
};
