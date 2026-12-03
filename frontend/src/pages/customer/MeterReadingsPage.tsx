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

/**
 * FE-813 (#144) — Km/motor-saat giriş ekranı ve toplu giriş. FLEET-1404 +
 * RES-903'ün backend'i (vehicle_meter_readings, /vehicles/:id/meter-readings,
 * /meter-readings/bulk, /meter-readings/missing) ZATEN TAMDI — önceden
 * frontend'de hiç arayüzü yoktu (grep: sıfır referans). KAPSAM UYARLAMASI
 * (disclosed): bu sayfa COMPANY_OWNER/SUPER_ADMIN'in /panel'inde (tüm filo,
 * toplu/Excel-yapıştırma, eksik giriş panosu, hatırlatma). Ticket'ın "sahada
 * tablet" notu SITE_MANAGER'ı da işaret ediyor ama SITE_MANAGER /panel'e HİÇ
 * giremiyor (ROLE_GROUPS.PANEL yalnızca SUPER_ADMIN/COMPANY_OWNER, bkz.
 * utils/permissions.ts) — o yüzden SiteOperatorPanel.tsx'e AYRI, küçük/
 * dokunma-dostu tekil bir giriş bölümü eklendi (bkz. o dosyadaki yorum);
 * toplu yapıştırma/Excel İÇE AKTARMA orada YOK (orası zaten kısıtlı bir
 * panel, tam grid'i oraya taşımak orantısız olurdu).
 */
export const MeterReadingsPage: React.FC = () => {
  const { t } = useTranslation();
  const { vehicles, currentUser, showToast } = useApp();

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

  const canRemind = currentUser && ['SUPER_ADMIN', 'COMPANY_OWNER'].includes(currentUser.role);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div>
          <span className="text-[10px] font-black text-primary uppercase tracking-[0.2em] block mb-1">
            {t('customer.meterReadings.eyebrow')}
          </span>
          <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase">{t('customer.meterReadings.title')}</h1>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">{t('customer.meterReadings.subtitle')}</p>
          </div>
        </div>
        <div className="flex items-end gap-3">
          <div>
            <label className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block mb-1.5">{t('customer.meterReadings.periodLabel')}</label>
            <input
              type="month"
              data-testid="period-select"
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              className="bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs font-mono rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
            />
          </div>
          <button
            data-testid="bulk-open"
            onClick={() => { setIsBulkModalOpen(true); setBulkPasteText(''); setBulkResults(null); }}
            className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface font-bold rounded-lg text-xs uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer"
          >
            <ClipboardPaste className="w-4 h-4 text-primary" />
            <span>{t('customer.meterReadings.bulkPasteBtn')}</span>
          </button>
        </div>
      </div>

      {/* FE-813 Kapsam: "Eksik giriş yapılan araçların vurgulanması ve hatırlatma." */}
      {missing && missing.missingCount > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-4 flex items-center justify-between gap-4" data-testid="missing-banner">
          <div className="flex items-center gap-2.5 text-xs text-primary">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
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
              className="px-4 py-2 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer shrink-0"
            >
              {t('customer.meterReadings.remindBtn')}
            </button>
          )}
        </div>
      )}

      {/* FE-813 Kapsam: "Dönem seçimi ve araç listesi üzerinde satır içi değer girişi." */}
      <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse" data-testid="meter-table">
            <thead>
              <tr className="bg-surface-container-lowest/60 border-b border-outline-variant/10 text-[10px] font-black uppercase tracking-widest text-on-surface-variant">
                <th className="py-3.5 px-4">{t('customer.meterReadings.table.plate')}</th>
                <th className="py-3.5 px-4">{t('customer.meterReadings.table.vehicleType')}</th>
                <th className="py-3.5 px-4">{t('customer.meterReadings.table.unit')}</th>
                <th className="py-3.5 px-4">{t('customer.meterReadings.table.periodValue', { period: periodLabel })}</th>
                <th className="py-3.5 px-4">{t('customer.meterReadings.table.status')}</th>
                <th className="py-3.5 px-4 text-right">{t('customer.meterReadings.table.action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10 font-mono">
              {activeVehicles.map((v) => {
                const unit = resolveMeterTypeForVehicleType(v.type);
                const isMissing = missingPlates.has(v.plate);
                const isConfirming = suspiciousConfirm?.vehicleId === v.id;
                return (
                  <React.Fragment key={v.id}>
                    <tr data-testid="meter-row" data-plate={v.plate} className={`hover:bg-surface-container/50 transition-colors ${isMissing ? 'bg-amber-500/5' : ''}`}>
                      <td className="py-3 px-4 font-black text-primary text-sm">{v.plate}</td>
                      <td className="py-3 px-4 text-on-surface">{v.type}</td>
                      <td className="py-3 px-4 text-on-surface-variant">{unit === 'KM' ? t('customer.meterReadings.unitKm') : t('customer.meterReadings.unitEngineHours')}</td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          data-testid="meter-value-input"
                          value={entries[v.id] ?? ''}
                          onChange={(e) => setEntries(prev => ({ ...prev, [v.id]: e.target.value }))}
                          placeholder={unit === 'KM' ? t('customer.meterReadings.placeholderKm') : t('customer.meterReadings.placeholderHours')}
                          className="w-28 bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
                        />
                      </td>
                      <td className="py-3 px-4">
                        {isMissing ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 border border-amber-500/20">{t('customer.meterReadings.statusMissing')}</span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-green-500/10 text-emerald-700 border border-green-500/20">{t('customer.meterReadings.statusEntered')}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <button
                          data-testid="meter-save"
                          onClick={() => handleSave(v)}
                          disabled={savingVehicleId === v.id || !entries[v.id]}
                          className="px-3 py-1.5 bg-primary text-on-primary-container hover:brightness-110 rounded-lg text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer disabled:opacity-40"
                        >
                          {savingVehicleId === v.id ? t('common.saving') : t('common.save')}
                        </button>
                        <button
                          data-testid="meter-history-open"
                          onClick={() => openHistory(v)}
                          className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant hover:text-on-surface rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                        >
                          {t('customer.meterReadings.historyBtn')}
                        </button>
                      </td>
                    </tr>
                    {isConfirming && suspiciousConfirm && (
                      <tr data-testid="suspicion-confirm-row">
                        <td colSpan={6} className="bg-amber-500/10 border-t border-amber-500/20 px-6 py-4">
                          <div className="flex flex-col md:flex-row md:items-center gap-3 text-xs">
                            <ShieldAlert className="w-5 h-5 text-red-600 shrink-0" />
                            <div className="flex-1">
                              <p className="text-red-600 font-bold" data-testid="suspicion-reasons">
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
                              className="w-full md:w-64 bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => { setSuspiciousConfirm(null); setOverrideReasonInput(''); }}
                                className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-bright text-on-surface-variant hover:text-on-surface rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                              >
                                {t('common.cancel')}
                              </button>
                              <button
                                data-testid="override-confirm"
                                onClick={handleConfirmOverride}
                                disabled={overrideReasonInput.trim().length < 3 || savingVehicleId === v.id}
                                className="px-3 py-1.5 bg-red-500 hover:bg-red-600 text-white rounded-lg text-[11px] font-black uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-40"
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
