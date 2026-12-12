import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { TenantHardwareDevice, CalibrationCommand } from '../../types';
import { fetchCalibrationHistory, approveCalibration, rollbackCalibration, requestCalibration, CALIBRATION_STATUS_LABELS } from '../../hooks/useCalibration';
import { useApp } from '../../context/AppContext';
import { socket } from '../../utils/socket';
import { CalibrationWizard } from './CalibrationWizard';
import { formatNumber, formatDateTime } from '../../utils/format';

interface Props {
  device: TenantHardwareDevice;
  onClose: () => void;
}

// FE-814 AC: "Komut gönderim durumu net gösterilmelidir ... 'başarılı'
// izlenimi vermemelidir." ZAMAN_ASIMI/REDDEDILDI BİLEREK uyarı renginde
// (kırmızı/turuncu) — ONAYLANDI DIŞINDA hiçbir durum yeşil/başarı rengi almaz.
const STATUS_STYLES: Record<string, string> = {
  IKINCI_ONAY_BEKLIYOR: 'bg-amber-500/10 border border-amber-500/20 text-amber-700',
  BEKLIYOR: 'bg-amber-500/10 border border-amber-500/20 text-amber-700',
  ONAYLANDI: 'bg-green-500/10 border border-green-500/20 text-emerald-700',
  REDDEDILDI: 'bg-red-500/10 border border-red-500/20 text-red-600',
  ZAMAN_ASIMI: 'bg-red-500/10 border border-red-500/20 text-red-600'
};

const PENDING_STATUSES = ['BEKLIYOR', 'IKINCI_ONAY_BEKLIYOR'];
const POLL_INTERVAL_MS = 4000;

/**
 * FE-814 (#145) — Kalibrasyon (K-factor) ekranı. FUEL-404.1 (komut/ack/
 * zaman aşımı/geri alma/ikinci onay) ZATEN tamdı, hiç frontend arayüzü
 * yoktu. Backend 'calibration:acked' gibi bir Socket.io olayı YAYINLAMIYOR
 * (sadece 'calibration:timeout', bkz. backend/src/index.ts sweep) — bu
 * yüzden ack/uygulandı durumunu yakalamak için BEKLIYOR/IKINCI_ONAY_BEKLIYOR
 * bir komut varken kısa aralıklı POLLING yapılıyor (TanStack Query DEĞİL,
 * useVehicleMaintenanceRecords/useMeterReadings İLE AYNI basit desen —
 * zaten var olan bir query kitaplığı entegrasyonu İCAT EDİLMEDİ); zaman
 * aşımı için EK OLARAK soket dinleniyor (anlık, pollingi beklemeden).
 */
export const DeviceCalibrationModal: React.FC<Props> = ({ device, onClose }) => {
  const { t } = useTranslation();
  const { showToast, fetchTenantHardwareDevices } = useApp();
  const [history, setHistory] = useState<CalibrationCommand[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isApprovingId, setIsApprovingId] = useState<string | null>(null);
  const [isRollingBack, setIsRollingBack] = useState(false);
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [verifyingCommand, setVerifyingCommand] = useState<CalibrationCommand | null>(null);
  // CANLI YAKALANAN BULGU: FUEL-404.2'nin test-intake'i, cihazın ZATEN bir
  // k_factor'ü (baseline) OLMASINI şart koşuyor (yoksa 409 NO_BASELINE_K_FACTOR
  // — "sapma, ŞU ANKİ k_factor'e göre" hesaplanır, referans YOKSA hesaplanamaz).
  // Yeni/hiç kalibre edilmemiş bir cihazda sihirbaz BAŞLATILAMAZ — bu küçük
  // formla önce bir ilk (taban) değer tanımlanması sağlanıyor.
  const [baselineKFactor, setBaselineKFactor] = useState('');
  const [baselineReason, setBaselineReason] = useState('');
  const [isSavingBaseline, setIsSavingBaseline] = useState(false);
  const prevStatusesRef = useRef<Record<string, string>>({});

  const load = async () => {
    try {
      const rows = await fetchCalibrationHistory(device.deviceId);
      // Yeni ONAYLANDI/ZAMAN_ASIMI/REDDEDILDI'ye geçen bir satır varsa cihaz
      // listesini de tazele (k_factor DEĞİŞMİŞ olabilir, bkz. recordCalibrationAck).
      const prev = prevStatusesRef.current;
      const transitioned = rows.some((r) => prev[r.id] && prev[r.id] !== r.status);
      prevStatusesRef.current = Object.fromEntries(rows.map((r) => [r.id, r.status]));
      setHistory(rows);
      if (transitioned) await fetchTenantHardwareDevices();
    } catch (err: any) {
      showToast(t('components.deviceCalibration.toast.historyError', { message: err.message }), 'error');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device.deviceId]);

  // Beklemede bir komut varken kısa aralıklı yoklama.
  useEffect(() => {
    const hasPending = history.some((h) => PENDING_STATUSES.includes(h.status));
    if (!hasPending) return;
    const interval = setInterval(load, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history]);

  // ASIL AC: "Komut ulaşmadıysa ekran bunu net göstermeli." Zaman aşımı
  // sweep'i (backend/src/index.ts, 30s aralıklı) bu cihaz için tetiklenirse
  // ANINDA (pollingi beklemeden) yenile.
  useEffect(() => {
    const handleTimeout = (payload: { deviceId: string }) => {
      if (payload.deviceId === device.deviceId) load();
    };
    socket.on('calibration:timeout', handleTimeout);
    return () => { socket.off('calibration:timeout', handleTimeout); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device.deviceId]);

  const handleApprove = async (commandId: string) => {
    setIsApprovingId(commandId);
    try {
      await approveCalibration(device.deviceId, commandId);
      showToast(t('components.deviceCalibration.toast.secondApprovalSent'));
      await load();
    } catch (err: any) {
      showToast(t('components.deviceCalibration.toast.approveError', { message: err.message }), 'error');
    } finally {
      setIsApprovingId(null);
    }
  };

  const handleRollback = async () => {
    setIsRollingBack(true);
    try {
      await rollbackCalibration(device.deviceId);
      showToast(t('components.deviceCalibration.toast.rollbackSent'));
      await load();
    } catch (err: any) {
      showToast(t('components.deviceCalibration.toast.rollbackError', { message: err.message }), 'error');
    } finally {
      setIsRollingBack(false);
    }
  };

  const handleSaveBaseline = async () => {
    const value = Number(baselineKFactor);
    if (!value || value <= 0 || !baselineReason.trim()) return;
    setIsSavingBaseline(true);
    try {
      await requestCalibration(device.deviceId, { newKFactor: value, reason: baselineReason.trim() });
      showToast(t('components.deviceCalibration.toast.baselineSent'));
      setBaselineKFactor('');
      setBaselineReason('');
      await load();
    } catch (err: any) {
      showToast(t('components.deviceCalibration.toast.baselineError', { message: err.message }), 'error');
    } finally {
      setIsSavingBaseline(false);
    }
  };

  const lastApplied = history.find((h) => h.status === 'ONAYLANDI');
  const currentKFactor = lastApplied ? lastApplied.newKFactor : device.kFactor;
  const hasAnyCommand = history.length > 0;
  // ASIL AC: "Doğrulama alımı adımı." Yalnızca GERÇEKTEN uygulanmış (ONAYLANDI)
  // bir komut doğrulanabilir (backend de bunu zorunlu kılıyor, NO_BASELINE/
  // CALIBRATION_NOT_YET_ACKED ile reddeder) — bu yüzden buton SADECE varsa.
  const canVerify = !!lastApplied;

  return (
    <>
      <div role="dialog" aria-modal="true" className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
        <div data-testid="calibration-modal" className="bg-surface-container-low border border-outline-variant/20 rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
          <div className="px-6 py-5 border-b border-outline-variant/10 bg-surface-container flex items-center justify-between shrink-0">
            <div>
              <span className="text-[10px] font-mono font-bold text-primary uppercase tracking-widest block">{t('components.deviceCalibration.eyebrow')}</span>
              <h3 className="text-lg font-black text-primary tracking-tight uppercase">{device.name} ({device.deviceId})</h3>
            </div>
            <button
              type="button"
              data-testid="calibration-modal-close"
              onClick={onClose}
              aria-label={t('components.deviceCalibration.close')}
              className="p-2 hover:bg-surface-bright rounded-full transition-colors text-on-surface-variant cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 space-y-5 overflow-y-auto custom-scrollbar">
            <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block">{t('components.deviceCalibration.currentKFactorLabel')}</span>
                  <span data-testid="current-k-factor" className="text-xl font-black text-primary font-mono">
                    {currentKFactor !== null ? formatNumber(currentKFactor, { digits: 4 }) : t('components.deviceCalibration.notCalibratedYet')}
                  </span>
                </div>
                {currentKFactor !== null && (
                  <div className="flex flex-wrap items-center gap-2">
                    {canVerify && (
                      <button
                        data-testid="verification-intake-open"
                        onClick={() => { setVerifyingCommand(lastApplied!); setIsWizardOpen(true); }}
                        className="px-3 py-2 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant hover:text-on-surface rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        {t('components.deviceCalibration.verificationIntake')}
                      </button>
                    )}
                    {lastApplied?.previousKFactor !== null && lastApplied !== undefined && (
                      <button
                        data-testid="rollback-calibration"
                        onClick={handleRollback}
                        disabled={isRollingBack}
                        className="px-3 py-2 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant hover:text-on-surface rounded-lg text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-40"
                      >
                        {isRollingBack ? t('components.deviceCalibration.sending') : t('components.deviceCalibration.rollback')}
                      </button>
                    )}
                    <button
                      data-testid="test-intake-wizard-open"
                      onClick={() => { setVerifyingCommand(null); setIsWizardOpen(true); }}
                      className="px-4 py-2 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-[11px] font-black uppercase tracking-wider transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer"
                    >
                      {t('components.deviceCalibration.testIntakeWizard')}
                    </button>
                  </div>
                )}
              </div>

              {/* CANLI YAKALANAN BULGU: test-intake backend'de BİR BASELINE
                  k_factor şart koşuyor (409 NO_BASELINE_K_FACTOR) — yeni bir
                  cihazda sihirbaz başlatılamaz, önce bu küçük formla ilk
                  (taban) değer tanımlanmalı. Henüz BEKLEMEDE bir istek varken
                  tekrar gösterilmiyor (hasAnyCommand). */}
              {currentKFactor === null && !hasAnyCommand && (
                <div className="space-y-3 pt-3 border-t border-outline-variant/10" data-testid="baseline-form">
                  <p className="text-[11px] text-on-surface-variant">
                    {t('components.deviceCalibration.baselineHint')}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                    <input
                      type="number" step="0.0001"
                      data-testid="baseline-k-factor-input"
                      value={baselineKFactor}
                      onChange={(e) => setBaselineKFactor(e.target.value)}
                      placeholder={t('components.deviceCalibration.baselineKFactorPlaceholder')}
                      className="bg-surface border border-outline-variant/20 text-on-surface font-mono text-xs rounded-lg p-2.5 outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                    />
                    <input
                      type="text"
                      data-testid="baseline-reason-input"
                      value={baselineReason}
                      onChange={(e) => setBaselineReason(e.target.value)}
                      placeholder={t('components.deviceCalibration.baselineReasonPlaceholder')}
                      className="bg-surface border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2.5 outline-none focus:ring-1 focus:ring-primary focus:border-primary"
                    />
                    <button
                      data-testid="baseline-save"
                      onClick={handleSaveBaseline}
                      disabled={!baselineKFactor || !baselineReason.trim() || isSavingBaseline}
                      className="px-4 py-2.5 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-[11px] font-black uppercase tracking-wider transition-all active:scale-95 cursor-pointer disabled:opacity-40"
                    >
                      {isSavingBaseline ? t('components.deviceCalibration.sending') : t('components.deviceCalibration.sendBaseline')}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div>
              <h4 className="text-xs font-black text-on-surface uppercase tracking-[0.2em] mb-3">{t('components.deviceCalibration.historyTitle')}</h4>
              {isLoading ? (
                <p className="text-xs text-on-surface-variant text-center py-6">{t('components.deviceCalibration.loading')}</p>
              ) : history.length === 0 ? (
                <p className="text-xs text-on-surface-variant text-center py-6">{t('components.deviceCalibration.emptyHistory')}</p>
              ) : (
                <div className="bg-surface-container-lowest overflow-x-auto rounded-lg border border-outline-variant/10">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-surface-container-high/30 border-b border-outline-variant/10 text-on-surface-variant uppercase text-[10px] font-bold tracking-widest">
                        <th className="py-2.5 px-3">{t('components.deviceCalibration.table.date')}</th>
                        <th className="py-2.5 px-3">{t('components.deviceCalibration.table.oldToNew')}</th>
                        <th className="py-2.5 px-3">{t('components.deviceCalibration.table.reason')}</th>
                        <th className="py-2.5 px-3">{t('components.deviceCalibration.table.status')}</th>
                        <th className="py-2.5 px-3 text-right">{t('components.deviceCalibration.table.action')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/10 font-mono">
                      {history.map((h) => (
                        <tr key={h.id} data-testid="calibration-history-row" data-status={h.status} className="hover:bg-surface-container-low transition-colors">
                          <td className="py-2.5 px-3 text-on-surface-variant">{formatDateTime(h.createdAt)}</td>
                          <td className="py-2.5 px-3 text-on-surface">
                            {formatNumber(h.previousKFactor, { digits: 4 })} → {formatNumber(h.newKFactor, { digits: 4 })}
                            {h.isRollback && <span className="ml-1 text-[10px] text-on-surface-variant">{t('components.deviceCalibration.rollbackTag')}</span>}
                          </td>
                          <td className="py-2.5 px-3 text-on-surface-variant max-w-[160px] truncate" title={h.reason}>{h.reason}</td>
                          <td className="py-2.5 px-3">
                            <span data-testid="calibration-status-badge" className={`text-[10px] font-bold px-2 py-0.5 rounded ${STATUS_STYLES[h.status]}`}>
                              {t(`components.deviceCalibration.statuses.${h.status}`, { defaultValue: CALIBRATION_STATUS_LABELS[h.status] || h.status })}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {h.status === 'IKINCI_ONAY_BEKLIYOR' && (
                              <button
                                data-testid="approve-calibration"
                                onClick={() => handleApprove(h.id)}
                                disabled={isApprovingId === h.id}
                                className="px-3 py-1 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-40"
                              >
                                {isApprovingId === h.id ? t('components.deviceCalibration.approving') : t('components.deviceCalibration.approve')}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {isWizardOpen && (
        <CalibrationWizard
          device={device}
          verifiesCommand={verifyingCommand}
          onClose={() => setIsWizardOpen(false)}
          onRequested={async () => { await load(); }}
        />
      )}
    </>
  );
};
