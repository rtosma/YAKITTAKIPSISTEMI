import React from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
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
    <div role="dialog" aria-modal="true" aria-labelledby="emergency-stop-title" className="fixed inset-0 z-[100] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
      <div data-testid="site-emergency-stop-modal" className="bg-surface-container-low border border-red-500/30 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-6 h-6 text-red-500" aria-hidden="true" />
          </div>
          <div>
            <h3 id="emergency-stop-title" className="font-black text-base text-on-surface uppercase tracking-tight">{t('santiye.emergencyStop.title')}</h3>
            <span className="text-[10px] text-primary font-bold uppercase tracking-widest">{activeSiteName}</span>
          </div>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-lg p-4 text-xs text-on-surface-variant leading-relaxed">
          <p>
            {t('santiye.emergencyStop.warningPrefix')}{' '}
            <strong className="text-red-500">{t('santiye.emergencyStop.warningEmphasis')}</strong>{' '}
            {t('santiye.emergencyStop.warningSuffix')}
          </p>
        </div>

        <div className="space-y-1">
          <label htmlFor="emergency-stop-reason" className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block">
            {t('santiye.emergencyStop.reasonLabel')}
          </label>
          <input
            id="emergency-stop-reason"
            type="text"
            data-testid="site-emergency-stop-reason-input"
            value={stopReason}
            onChange={(e) => setStopReason(e.target.value)}
            placeholder={t('santiye.emergencyStop.reasonPlaceholder')}
            autoFocus
            className="w-full min-h-[44px] bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-3.5 outline-none focus:border-red-500"
          />
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => { setIsStopConfirmOpen(false); setStopReason(''); }}
            className="flex-1 min-h-[44px] px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright text-on-surface text-xs rounded-lg transition-colors cursor-pointer font-bold uppercase tracking-wider"
          >
            {t('santiye.emergencyStop.cancel')}
          </button>
          <button
            type="button"
            data-testid="site-emergency-stop-confirm"
            onClick={handleConfirmEmergencyStop}
            disabled={isStopActionBusy || stopReason.trim().length < 5}
            className="flex-1 min-h-[44px] px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white font-black rounded-lg text-xs uppercase tracking-wider transition-all cursor-pointer shadow-lg shadow-red-600/20 disabled:opacity-40"
          >
            {isStopActionBusy ? t('santiye.emergencyStop.stopping') : t('santiye.emergencyStop.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
};
