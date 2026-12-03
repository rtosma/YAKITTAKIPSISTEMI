import React from 'react';
import { useTranslation } from 'react-i18next';
import { Gauge } from 'lucide-react';
import { resolveMeterTypeForVehicleType } from '../../hooks/useMeterReadings';
import { Vehicle } from '../../types';
import { UseSiteMeterEntryState } from './useSiteMeterEntry';

interface SiteMeterEntryCardProps extends UseSiteMeterEntryState {
  siteVehicles: Vehicle[];
}

export const SiteMeterEntryCard: React.FC<SiteMeterEntryCardProps> = ({
  meterVehicleId,
  setMeterVehicleId,
  setMeterSuspicion,
  setMeterError,
  setMeterSuccess,
  siteVehicles,
  meterValue,
  setMeterValue,
  handleSaveMeterReading,
  isSavingMeter,
  meterError,
  meterSuccess,
  meterSuspicion,
  meterOverrideReason,
  setMeterOverrideReason
}) => {
  const { t } = useTranslation();

  return (
    <div data-testid="meter-entry-card" className="bg-surface-container-low border border-outline-variant/10 rounded-lg p-6 space-y-4">
      <h3 className="text-xs font-black text-on-surface uppercase tracking-[0.2em] flex items-center gap-2">
        <Gauge className="w-4 h-4 text-primary" />
        <span>{t('santiye.meterEntry.title')}</span>
      </h3>

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3">
        <select
          data-testid="meter-vehicle-select"
          aria-label={t('santiye.meterEntry.vehicleAriaLabel')}
          value={meterVehicleId}
          onChange={(e) => { setMeterVehicleId(e.target.value); setMeterSuspicion(null); setMeterError(null); setMeterSuccess(null); }}
          className="min-h-[48px] bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-sm font-semibold rounded-lg p-3.5 outline-none focus:ring-1 focus:ring-primary"
        >
          {siteVehicles.map(v => (
            <option key={v.id} value={v.id}>
              {v.plate} ({resolveMeterTypeForVehicleType(v.type) === 'KM' ? t('santiye.meterEntry.unitKm') : t('santiye.meterEntry.unitEngineHours')})
            </option>
          ))}
        </select>

        <input
          type="number"
          inputMode="numeric"
          data-testid="meter-value-input"
          aria-label={t('santiye.meterEntry.valuePlaceholder')}
          value={meterValue}
          onChange={(e) => setMeterValue(e.target.value)}
          placeholder={t('santiye.meterEntry.valuePlaceholder')}
          className="min-h-[48px] bg-surface-container-lowest border border-outline-variant/20 text-on-surface font-mono text-sm rounded-lg p-3.5 outline-none focus:ring-1 focus:ring-primary"
        />

        <button
          type="button"
          data-testid="meter-save"
          onClick={() => handleSaveMeterReading()}
          disabled={isSavingMeter || !meterValue}
          className="min-h-[48px] px-6 py-3.5 bg-primary text-on-primary-container rounded-lg text-xs font-black uppercase tracking-widest hover:brightness-110 transition-all cursor-pointer disabled:opacity-40"
        >
          {isSavingMeter ? t('santiye.meterEntry.saving') : t('santiye.meterEntry.save')}
        </button>
      </div>

      {meterError && <p data-testid="meter-error" className="text-xs text-red-500 font-bold">{meterError}</p>}
      {meterSuccess && <p data-testid="meter-success" className="text-xs text-emerald-700 font-bold">{meterSuccess}</p>}

      {meterSuspicion && (
        <div data-testid="meter-suspicion" className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-4 space-y-3">
          <p className="text-xs text-amber-700 font-bold">
            {t('santiye.meterEntry.suspiciousEntry', { reasons: meterSuspicion.reasons.join(', '), detail: meterSuspicion.detail })}
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              data-testid="meter-override-reason-input"
              value={meterOverrideReason}
              onChange={(e) => setMeterOverrideReason(e.target.value)}
              placeholder={t('santiye.meterEntry.overrideReasonPlaceholder')}
              className="flex-1 min-h-[48px] bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-sm rounded-lg p-3.5 outline-none focus:ring-1 focus:ring-primary"
            />
            <button
              type="button"
              data-testid="meter-override-confirm"
              onClick={() => handleSaveMeterReading(meterOverrideReason.trim())}
              disabled={meterOverrideReason.trim().length < 3 || isSavingMeter}
              className="min-h-[48px] px-6 py-3.5 bg-red-500 hover:bg-red-600 text-white rounded-lg text-xs font-black uppercase tracking-widest cursor-pointer disabled:opacity-40"
            >
              {t('santiye.meterEntry.overrideConfirm')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
