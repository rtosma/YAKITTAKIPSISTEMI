import React from 'react';
import { useTranslation } from 'react-i18next';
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
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#1c1b1b] border border-[#514532]/30 rounded-xl p-6 max-w-lg w-full space-y-4 max-h-[85vh] overflow-y-auto" data-testid="meter-history-modal">
        <div className="flex items-center justify-between border-b border-[#514532]/20 pb-4">
          <h3 className="text-base font-bold text-[#e5e2e1] uppercase">{t('customer.meterReadings.historyModal.title', { plate: historyVehicle.plate })}</h3>
          <button type="button" data-testid="meter-history-close" onClick={() => setHistoryVehicle(null)} aria-label={t('common.close')} className="text-[#d5c4ab] hover:text-[#e5e2e1] cursor-pointer p-2.5 -m-2.5">
            <span className="material-symbols-outlined text-lg" aria-hidden="true">close</span>
          </button>
        </div>
        {isLoadingHistory ? (
          <p className="text-xs text-[#d5c4ab] text-center py-6">{t('common.loading')}</p>
        ) : historyRecords.length === 0 ? (
          <p className="text-xs text-[#d5c4ab] text-center py-6">{t('customer.meterReadings.historyModal.empty')}</p>
        ) : (
          <div className="space-y-2">
            {historyRecords.map(r => (
              <div key={r.id} data-testid="meter-history-row" className="bg-[#0e0e0e] border border-[#514532]/20 rounded-lg p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#ffdca1]">{formatNumber(r.value)} {r.meterType === 'KM' ? t('customer.meterReadings.placeholderKm') : t('customer.meterReadings.placeholderHours')}</span>
                  <span className="text-[#d5c4ab] font-mono">{r.periodLabel}</span>
                </div>
                <p className="text-[#d5c4ab]/70 mt-1">{formatDateTime(r.readingAt)} — {r.source}</p>
                {r.isSuspicious && (
                  <p className="text-[#ffb4ab] mt-1">
                    {t('customer.meterReadings.historyModal.suspiciousApproved', { reasons: r.suspicionReasons.map(x => REASON_LABELS[x] || x).join(', '), reason: r.overrideReason })}
                  </p>
                )}
                {r.correctsReadingId && <p className="text-[#a1e8a2] mt-1">{t('customer.meterReadings.historyModal.correctsPrevious')}</p>}

                {correctingReadingId === r.id ? (
                  <div className="flex items-center gap-2 mt-2 pt-2 border-t border-[#514532]/20">
                    <input
                      type="number"
                      data-testid="correction-value-input"
                      value={correctionValue}
                      onChange={(e) => setCorrectionValue(e.target.value)}
                      placeholder={t('customer.meterReadings.historyModal.correctValuePlaceholder')}
                      className="flex-1 bg-[#131313] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]"
                    />
                    <button onClick={() => { setCorrectingReadingId(null); setCorrectionValue(''); setCorrectionSuspicion(null); setCorrectionOverrideReason(''); }} className="px-2 py-1.5 bg-[#20201f] text-[#d5c4ab] rounded-md text-[11px] font-bold cursor-pointer">
                      {t('common.cancel')}
                    </button>
                    <button
                      data-testid="correction-save"
                      onClick={() => handleSaveCorrection(r)}
                      disabled={!correctionValue || isSavingCorrection}
                      className="px-2 py-1.5 bg-[#ffdca1] text-[#412d00] rounded-md text-[11px] font-bold cursor-pointer disabled:opacity-40"
                    >
                      {t('common.save')}
                    </button>
                  </div>
                ) : null}
                {correctingReadingId === r.id && correctionSuspicion && (
                  <div data-testid="correction-suspicion" className="flex flex-col gap-2 mt-2 pt-2 border-t border-[#514532]/20 bg-[#2a1f10] rounded-md p-2">
                    <p className="text-[#ffb4ab]">{t('customer.meterReadings.historyModal.suspiciousCorrection', { reasons: correctionSuspicion.reasons.join(', '), detail: correctionSuspicion.detail })}</p>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        data-testid="correction-override-reason-input"
                        value={correctionOverrideReason}
                        onChange={(e) => setCorrectionOverrideReason(e.target.value)}
                        placeholder={t('customer.meterReadings.historyModal.overrideReasonPlaceholder')}
                        className="flex-1 bg-[#131313] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]"
                      />
                      <button
                        data-testid="correction-override-confirm"
                        onClick={() => handleConfirmCorrectionOverride(r)}
                        disabled={correctionOverrideReason.trim().length < 3 || isSavingCorrection}
                        className="px-2 py-1.5 bg-[#ffb4ab] text-[#412d00] rounded-md text-[11px] font-bold cursor-pointer disabled:opacity-40"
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
                    className="text-[10px] font-bold text-[#d5c4ab] hover:text-[#ffdca1] mt-2 cursor-pointer"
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
