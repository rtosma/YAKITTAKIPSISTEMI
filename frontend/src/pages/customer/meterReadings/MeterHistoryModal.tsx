import React from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { formatDateTime, formatNumber } from '../../../utils/format';
import { REASON_LABELS } from './reasonLabels';
import { UseMeterHistoryState } from './useMeterHistory';

type MeterHistoryModalProps = UseMeterHistoryState;

export const MeterHistoryModal: React.FC<MeterHistoryModalProps> = ({
  historyVehicle,
  setHistoryVehicle,
  isLoadingHistory,
  historyRecords,
  correctingReadingId,
  correctionValue,
  setCorrectionValue,
  setCorrectingReadingId,
  setCorrectionSuspicion,
  setCorrectionOverrideReason,
  handleSaveCorrection,
  isSavingCorrection,
  correctionSuspicion,
  correctionOverrideReason,
  handleConfirmCorrectionOverride
}) => {
  const { t } = useTranslation();
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-surface-container-low border border-outline-variant/20 rounded-2xl p-6 max-w-lg w-full space-y-4 max-h-[85vh] overflow-y-auto shadow-2xl" data-testid="meter-history-modal">
        <div className="flex items-center justify-between border-b border-outline-variant/10 pb-4">
          <h3 className="text-base font-black text-on-surface uppercase tracking-tight">{t('customer.meterReadings.historyModal.title', { plate: historyVehicle.plate })}</h3>
          <button type="button" data-testid="meter-history-close" onClick={() => setHistoryVehicle(null)} aria-label={t('common.close')} className="text-on-surface-variant hover:text-on-surface hover:bg-surface-bright rounded-full cursor-pointer p-2 transition-colors">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        {isLoadingHistory ? (
          <p className="text-xs text-on-surface-variant text-center py-6">{t('common.loading')}</p>
        ) : historyRecords.length === 0 ? (
          <p className="text-xs text-on-surface-variant text-center py-6">{t('customer.meterReadings.historyModal.empty')}</p>
        ) : (
          <div className="space-y-2">
            {historyRecords.map(r => (
              <div key={r.id} data-testid="meter-history-row" className="bg-surface-container-lowest border border-outline-variant/20 rounded-lg p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-primary font-mono">{formatNumber(r.value)} {r.meterType === 'KM' ? t('customer.meterReadings.placeholderKm') : t('customer.meterReadings.placeholderHours')}</span>
                  <span className="text-on-surface-variant font-mono">{r.periodLabel}</span>
                </div>
                <p className="text-on-surface-variant/70 mt-1">{formatDateTime(r.readingAt)} — {r.source}</p>
                {r.isSuspicious && (
                  <p className="text-red-600 mt-1">
                    {t('customer.meterReadings.historyModal.suspiciousApproved', { reasons: r.suspicionReasons.map(x => REASON_LABELS[x] || x).join(', '), reason: r.overrideReason })}
                  </p>
                )}
                {r.correctsReadingId && <p className="text-emerald-700 mt-1">{t('customer.meterReadings.historyModal.correctsPrevious')}</p>}

                {correctingReadingId === r.id ? (
                  <div className="flex items-center gap-2 mt-2 pt-2 border-t border-outline-variant/10">
                    <input
                      type="number"
                      data-testid="correction-value-input"
                      value={correctionValue}
                      onChange={(e) => setCorrectionValue(e.target.value)}
                      placeholder={t('customer.meterReadings.historyModal.correctValuePlaceholder')}
                      className="flex-1 bg-surface border border-outline-variant/20 text-on-surface text-xs font-mono rounded-lg p-2 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
                    />
                    <button onClick={() => { setCorrectingReadingId(null); setCorrectionValue(''); setCorrectionSuspicion(null); setCorrectionOverrideReason(''); }} className="px-2.5 py-1.5 bg-surface-container-high hover:bg-surface-bright text-on-surface-variant hover:text-on-surface rounded-lg text-[11px] font-bold transition-colors cursor-pointer">
                      {t('common.cancel')}
                    </button>
                    <button
                      data-testid="correction-save"
                      onClick={() => handleSaveCorrection(r)}
                      disabled={!correctionValue || isSavingCorrection}
                      className="px-2.5 py-1.5 bg-primary text-on-primary-container hover:brightness-110 rounded-lg text-[11px] font-black uppercase transition-all cursor-pointer disabled:opacity-40"
                    >
                      {t('common.save')}
                    </button>
                  </div>
                ) : null}
                {correctingReadingId === r.id && correctionSuspicion && (
                  <div data-testid="correction-suspicion" className="flex flex-col gap-2 mt-2 pt-2 border border-amber-500/20 bg-amber-500/10 rounded-lg p-2.5">
                    <p className="text-red-600 font-medium">{t('customer.meterReadings.historyModal.suspiciousCorrection', { reasons: correctionSuspicion.reasons.join(', '), detail: correctionSuspicion.detail })}</p>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        data-testid="correction-override-reason-input"
                        value={correctionOverrideReason}
                        onChange={(e) => setCorrectionOverrideReason(e.target.value)}
                        placeholder={t('customer.meterReadings.historyModal.overrideReasonPlaceholder')}
                        className="flex-1 bg-surface border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
                      />
                      <button
                        data-testid="correction-override-confirm"
                        onClick={() => handleConfirmCorrectionOverride(r)}
                        disabled={correctionOverrideReason.trim().length < 3 || isSavingCorrection}
                        className="px-2.5 py-1.5 bg-red-500 hover:bg-red-600 text-white rounded-lg text-[11px] font-black uppercase transition-colors cursor-pointer disabled:opacity-40"
                      >
                        {t('customer.meterReadings.historyModal.approveBtn')}
                      </button>
                    </div>
                  </div>
                )}
                {correctingReadingId !== r.id && (
                  <button
                    data-testid="correction-open"
                    onClick={() => { setCorrectingReadingId(r.id); setCorrectionValue(''); }}
                    className="text-[10px] font-bold text-on-surface-variant hover:text-primary mt-2 uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    {t('customer.meterReadings.historyModal.correctBtn')}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
