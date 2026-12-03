import React, { useEffect, useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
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
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 bg-[#1c1b1b] border border-[#514532]/25 p-6 rounded-xl">
        <div className="space-y-1">
          <span className="text-xs font-mono font-bold text-[#ffdca1] uppercase tracking-widest block">
            {t('customer.meterReadings.eyebrow')}
          </span>
          <h1 className="text-2xl font-black text-[#e5e2e1] uppercase tracking-tight">{t('customer.meterReadings.title')}</h1>
          <p className="text-xs text-[#d5c4ab]">{t('customer.meterReadings.subtitle')}</p>
        </div>
        <div className="flex items-center gap-3">
          <div>
            <label className="text-[10px] font-mono font-bold text-[#d5c4ab] uppercase block mb-1">{t('customer.meterReadings.periodLabel')}</label>
            <input
              type="month"
              data-testid="period-select"
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              className="bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs font-mono rounded-md p-2.5 focus:outline-none focus:border-[#ffdca1]"
            />
          </div>
          <button
            data-testid="bulk-open"
            onClick={() => { setIsBulkModalOpen(true); setBulkPasteText(''); setBulkResults(null); }}
            className="self-end px-4 py-2.5 bg-[#20201f] hover:bg-[#2a2a2a] border border-[#514532]/30 text-[#e5e2e1] font-bold rounded-md text-xs flex items-center space-x-2 transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">content_paste</span>
            <span>{t('customer.meterReadings.bulkPasteBtn')}</span>
          </button>
        </div>
      </div>

      {/* FE-813 Kapsam: "Eksik giriş yapılan araçların vurgulanması ve hatırlatma." */}
      {missing && missing.missingCount > 0 && (
        <div className="bg-[#2a1f10] border border-[#ffb800]/30 rounded-xl p-4 flex items-center justify-between gap-4" data-testid="missing-banner">
          <div className="flex items-center gap-2 text-xs text-[#ffdca1]">
            <span className="material-symbols-outlined text-base">warning</span>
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
              className="px-3 py-1.5 bg-[#ffdca1] text-[#412d00] rounded-md text-[11px] font-bold cursor-pointer"
            >
              {t('customer.meterReadings.remindBtn')}
            </button>
          )}
        </div>
      )}

      {/* FE-813 Kapsam: "Dönem seçimi ve araç listesi üzerinde satır içi değer girişi." */}
      <div className="bg-[#1c1b1b] border border-[#514532]/25 rounded-xl p-6 overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse" data-testid="meter-table">
          <thead>
            <tr className="border-b border-[#514532]/30 text-[#d5c4ab] uppercase text-[10px] tracking-wider font-mono">
              <th className="py-3 px-4">{t('customer.meterReadings.table.plate')}</th>
              <th className="py-3 px-4">{t('customer.meterReadings.table.vehicleType')}</th>
              <th className="py-3 px-4">{t('customer.meterReadings.table.unit')}</th>
              <th className="py-3 px-4">{t('customer.meterReadings.table.periodValue', { period: periodLabel })}</th>
              <th className="py-3 px-4">{t('customer.meterReadings.table.status')}</th>
              <th className="py-3 px-4 text-right">{t('customer.meterReadings.table.action')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#514532]/20 font-mono">
            {activeVehicles.map((v) => {
              const unit = resolveMeterTypeForVehicleType(v.type);
              const isMissing = missingPlates.has(v.plate);
              const isConfirming = suspiciousConfirm?.vehicleId === v.id;
              return (
                <React.Fragment key={v.id}>
                  <tr data-testid="meter-row" data-plate={v.plate} className={isMissing ? 'bg-[#2a1f10]/40' : ''}>
                    <td className="py-3 px-4 font-black text-[#ffdca1] text-sm">{v.plate}</td>
                    <td className="py-3 px-4 text-[#e5e2e1]">{v.type}</td>
                    <td className="py-3 px-4 text-[#d5c4ab]">{unit === 'KM' ? t('customer.meterReadings.unitKm') : t('customer.meterReadings.unitEngineHours')}</td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        data-testid="meter-value-input"
                        value={entries[v.id] ?? ''}
                        onChange={(e) => setEntries(prev => ({ ...prev, [v.id]: e.target.value }))}
                        placeholder={unit === 'KM' ? t('customer.meterReadings.placeholderKm') : t('customer.meterReadings.placeholderHours')}
                        className="w-28 bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]"
                      />
                    </td>
                    <td className="py-3 px-4">
                      {isMissing ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#ffb800]/10 text-[#ffdca1]">{t('customer.meterReadings.statusMissing')}</span>
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#a1e8a2]/10 text-[#a1e8a2]">{t('customer.meterReadings.statusEntered')}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      <button
                        data-testid="meter-save"
                        onClick={() => handleSave(v)}
                        disabled={savingVehicleId === v.id || !entries[v.id]}
                        className="px-3 py-1.5 bg-[#ffdca1] text-[#412d00] rounded-md text-[11px] font-bold cursor-pointer disabled:opacity-40"
                      >
                        {savingVehicleId === v.id ? t('common.saving') : t('common.save')}
                      </button>
                      <button
                        data-testid="meter-history-open"
                        onClick={() => openHistory(v)}
                        className="px-3 py-1.5 bg-[#20201f] hover:bg-[#2a2a2a] border border-[#514532]/30 text-[#d5c4ab] rounded-md text-[11px] font-bold cursor-pointer"
                      >
                        {t('customer.meterReadings.historyBtn')}
                      </button>
                    </td>
                  </tr>
                  {isConfirming && suspiciousConfirm && (
                    <tr data-testid="suspicion-confirm-row">
                      <td colSpan={6} className="bg-[#2a1f10] px-6 py-4">
                        <div className="flex flex-col md:flex-row md:items-center gap-3 text-xs">
                          <span className="material-symbols-outlined text-[#ffb4ab]">report</span>
                          <div className="flex-1">
                            <p className="text-[#ffb4ab] font-bold" data-testid="suspicion-reasons">
                              {t('customer.meterReadings.suspiciousEntry', { reasons: suspiciousConfirm.reasons.map(r => REASON_LABELS[r] || r).join(', ') })}
                            </p>
                            <p className="text-[#d5c4ab] mt-0.5">{suspiciousConfirm.detail}</p>
                          </div>
                          <input
                            type="text"
                            data-testid="override-reason-input"
                            value={overrideReasonInput}
                            onChange={(e) => setOverrideReasonInput(e.target.value)}
                            placeholder={t('customer.meterReadings.overrideReasonPlaceholder')}
                            className="w-full md:w-64 bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => { setSuspiciousConfirm(null); setOverrideReasonInput(''); }}
                              className="px-3 py-1.5 bg-[#20201f] text-[#d5c4ab] rounded-md text-[11px] font-bold cursor-pointer"
                            >
                              {t('common.cancel')}
                            </button>
                            <button
                              data-testid="override-confirm"
                              onClick={handleConfirmOverride}
                              disabled={overrideReasonInput.trim().length < 3 || savingVehicleId === v.id}
                              className="px-3 py-1.5 bg-[#ffb4ab] text-[#412d00] rounded-md text-[11px] font-bold cursor-pointer disabled:opacity-40"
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
