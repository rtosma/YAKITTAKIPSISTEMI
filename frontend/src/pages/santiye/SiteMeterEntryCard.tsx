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
    <div data-testid="meter-entry-card" className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5 space-y-4">
      <h3 className="text-sm font-semibold text-on-surface flex items-center gap-2">
        <Gauge className="w-4 h-4 text-primary" />
        <span>{t('santiye.meterEntry.title')}</span>
      </h3>

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3">
        <select
          data-testid="meter-vehicle-select"
          aria-label={t('santiye.meterEntry.vehicleAriaLabel')}
          value={meterVehicleId}
          onChange={(e) => { setMeterVehicleId(e.target.value); setMeterSuspicion(null); setMeterError(null); setMeterSuccess(null); }}
          className="min-h-[48px] bg-white border border-slate-200 text-on-surface text-sm font-medium rounded-lg px-3.5 py-2.5 outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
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
          className="min-h-[48px] bg-white border border-slate-200 text-on-surface font-mono text-sm rounded-lg px-3.5 py-2.5 outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary tabular-nums"
        />

        <button
          type="button"
          data-testid="meter-save"
          onClick={() => handleSaveMeterReading()}
          disabled={isSavingMeter || !meterValue}
          className="min-h-[48px] px-5 py-3 bg-primary hover:bg-primary-container text-on-primary-container rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 shadow-xs"
        >
          {isSavingMeter ? t('santiye.meterEntry.saving') : t('santiye.meterEntry.save')}
        </button>
      </div>

      {meterError && <p data-testid="meter-error" className="text-xs text-red-600 font-medium">{meterError}</p>}
      {meterSuccess && <p data-testid="meter-success" className="text-xs text-emerald-700 font-medium">{meterSuccess}</p>}

      {meterSuspicion && (
        <div data-testid="meter-suspicion" className="bg-amber-50 border border-amber-200/80 rounded-xl p-4 space-y-3">
          <p className="text-xs text-amber-800 font-medium">
            {t('santiye.meterEntry.suspiciousEntry', { reasons: meterSuspicion.reasons.join(', '), detail: meterSuspicion.detail })}
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              data-testid="meter-override-reason-input"
              value={meterOverrideReason}
              onChange={(e) => setMeterOverrideReason(e.target.value)}
              placeholder={t('santiye.meterEntry.overrideReasonPlaceholder')}
              className="flex-1 min-h-[48px] bg-white border border-slate-200 text-on-surface text-sm rounded-lg px-3.5 py-2.5 outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
            <button
              type="button"
              data-testid="meter-override-confirm"
              onClick={() => handleSaveMeterReading(meterOverrideReason.trim())}
              disabled={meterOverrideReason.trim().length < 3 || isSavingMeter}
              className="min-h-[48px] px-5 py-3 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-medium cursor-pointer disabled:opacity-40 transition-colors"
            >
              {t('santiye.meterEntry.overrideConfirm')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
