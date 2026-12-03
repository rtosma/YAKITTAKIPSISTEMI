import React from 'react';
import { useTranslation } from 'react-i18next';
import { UseEmergencyStopState } from './useEmergencyStop';

interface EmergencyStopDialogProps extends UseEmergencyStopState {
  activeSiteName: string;
}

export const EmergencyStopDialog: React.FC<EmergencyStopDialogProps> = ({
  activeSiteName,
  stopReason,
  setStopReason,
  setIsStopConfirmOpen,
  handleConfirmEmergencyStop,
  isStopActionBusy
}) => {
  const { t } = useTranslation();

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="emergency-stop-title" className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div data-testid="site-emergency-stop-modal" className="bg-[#1c1b1b] border border-[#93000a]/50 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
        <div className="flex items-center space-x-3 text-[#ffb4ab]">
          <div className="w-10 h-10 rounded-xl bg-[#93000a]/20 border border-[#93000a] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-2xl" aria-hidden="true">emergency</span>
          </div>
          <div>
            <h3 id="emergency-stop-title" className="font-extrabold text-sm text-[#e5e2e1] uppercase font-mono tracking-wide">{t('santiye.emergencyStop.title')}</h3>
            <span className="text-[10px] text-[#ffdca1] font-mono">{activeSiteName}</span>
          </div>
        </div>

        <div className="bg-[#141313] border border-[#353535] rounded-xl p-4 text-xs text-[#d5c4ab] font-mono leading-relaxed">
          <p>
            {t('santiye.emergencyStop.warningPrefix')}{' '}
            <strong className="text-[#ffb4ab]">{t('santiye.emergencyStop.warningEmphasis')}</strong>{' '}
            {t('santiye.emergencyStop.warningSuffix')}
          </p>
        </div>

        <div>
          <label htmlFor="emergency-stop-reason" className="text-xs font-mono text-[#d5c4ab] block mb-1">{t('santiye.emergencyStop.reasonLabel')}</label>
          <input
            id="emergency-stop-reason"
            type="text"
            data-testid="site-emergency-stop-reason-input"
            value={stopReason}
            onChange={(e) => setStopReason(e.target.value)}
            placeholder={t('santiye.emergencyStop.reasonPlaceholder')}
            autoFocus
            className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-3.5 focus:outline-none focus:border-[#ffb4ab]"
          />
        </div>

        <div className="flex items-center justify-end space-x-3 pt-1">
          <button
            type="button"
            onClick={() => { setIsStopConfirmOpen(false); setStopReason(''); }}
            className="px-4 py-3.5 bg-[#20201f] hover:bg-[#353535] border border-[#514532]/40 text-[#e5e2e1] font-mono text-xs rounded-xl transition-colors cursor-pointer font-bold"
          >
            {t('santiye.emergencyStop.cancel')}
          </button>
          <button
            type="button"
            data-testid="site-emergency-stop-confirm"
            onClick={handleConfirmEmergencyStop}
            disabled={isStopActionBusy || stopReason.trim().length < 5}
            className="px-5 py-3.5 bg-gradient-to-r from-[#93000a] to-[#b5000d] hover:from-[#b5000d] hover:to-[#d4000f] text-[#ffdad6] font-black rounded-xl text-xs uppercase tracking-wider transition-all cursor-pointer shadow-lg flex items-center space-x-1.5 disabled:opacity-40"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">dangerous</span>
            <span>{isStopActionBusy ? t('santiye.emergencyStop.stopping') : t('santiye.emergencyStop.confirm')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
