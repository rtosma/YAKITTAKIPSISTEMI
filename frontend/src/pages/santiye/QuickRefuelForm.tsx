import React from 'react';
import { useTranslation } from 'react-i18next';
import { Fuel, Lock, Play } from 'lucide-react';
import { Driver, Vehicle } from '../../types';
import { UseSiteRefuelState } from './useSiteRefuel';

interface QuickRefuelFormProps extends UseSiteRefuelState {
  siteVehicles: Vehicle[];
  siteDrivers: Driver[];
  calibrationMultiplier: number;
  calculateCalibratedLiters: (rawAmount: number) => number;
  canDispense: boolean;
}

export const QuickRefuelForm: React.FC<QuickRefuelFormProps> = ({
  handleStartRefuel,
  selectedVehicleId,
  setSelectedVehicleId,
  siteVehicles,
  selectedDriverId,
  setSelectedDriverId,
  siteDrivers,
  calibrationMultiplier,
  amountLiters,
  setAmountLiters,
  calculateCalibratedLiters,
  canDispense,
  isPumpActive
}) => {
  const { t } = useTranslation();

  return (
    <div className="bg-surface-container-low border border-outline-variant/10 rounded-lg p-6 space-y-4">
      <div className="flex items-center gap-3 pb-3 border-b border-outline-variant/10">
        <div className="w-9 h-9 rounded-lg bg-primary-container flex items-center justify-center text-on-primary-container shrink-0">
          <Fuel className="w-5 h-5" />
        </div>
        <div>
          <h3 className="font-black text-xs text-on-surface uppercase tracking-widest">{t('santiye.quickRefuel.title')}</h3>
          <p className="text-[10px] text-on-surface-variant font-medium">{t('santiye.quickRefuel.subtitle')}</p>
        </div>
      </div>

      <form onSubmit={handleStartRefuel} className="space-y-4">

        <div className="space-y-1">
          <label htmlFor="dispense-vehicle" className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block">
            {t('santiye.quickRefuel.vehicleLabel')}
          </label>
          <select
            id="dispense-vehicle"
            value={selectedVehicleId}
            onChange={(e) => setSelectedVehicleId(e.target.value)}
            className="w-full min-h-[44px] p-3 bg-surface-container-lowest border border-outline-variant/20 rounded-lg text-xs font-bold text-on-surface outline-none focus:ring-1 focus:ring-primary cursor-pointer"
          >
            {siteVehicles.map(v => (
              <option key={v.id} value={v.id} className="bg-surface-container-low">
                {v.plate} - {v.brandModel} ({v.type})
              </option>
            ))}
          </select>
          {siteVehicles.length === 0 && (
            <p className="text-[10px] text-red-600 font-semibold" data-testid="site-vehicles-empty-hint">
              {t('santiye.quickRefuel.noVehiclesHint')}
            </p>
          )}
        </div>

        <div className="space-y-1">
          <label htmlFor="dispense-driver" className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block">
            {t('santiye.quickRefuel.driverLabel')}
          </label>
          <select
            id="dispense-driver"
            value={selectedDriverId}
            onChange={(e) => setSelectedDriverId(e.target.value)}
            className="w-full min-h-[44px] p-3 bg-surface-container-lowest border border-outline-variant/20 rounded-lg text-xs font-bold text-on-surface outline-none focus:ring-1 focus:ring-primary cursor-pointer"
          >
            {siteDrivers.map(d => (
              <option key={d.id} value={d.id} className="bg-surface-container-low">
                {d.name} ({d.tcNo})
              </option>
            ))}
          </select>
          {siteDrivers.length === 0 && (
            <p className="text-[10px] text-red-600 font-semibold" data-testid="site-drivers-empty-hint">
              {t('santiye.quickRefuel.noDriversHint')}
            </p>
          )}
        </div>

        <div className="space-y-1">
          <div className="flex justify-between items-center">
            <label htmlFor="dispense-liters" className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block">
              {t('santiye.quickRefuel.amountLabel')}
            </label>
            <span className="text-[10px] font-mono font-bold text-primary bg-primary-container/10 px-1.5 py-0.5 rounded border border-primary/20">
              {t('santiye.quickRefuel.multiplier', { multiplier: calibrationMultiplier })}
            </span>
          </div>
          <input
            id="dispense-liters"
            type="number"
            min="1"
            max="10000"
            value={amountLiters}
            onChange={(e) => setAmountLiters(Number(e.target.value))}
            className="w-full min-h-[44px] p-3 bg-surface-container-lowest border border-outline-variant/20 rounded-lg text-sm font-bold font-mono text-primary outline-none focus:ring-1 focus:ring-primary"
          />
          <div className="flex items-center justify-between text-[11px] font-mono pt-1 text-on-surface-variant">
            <span>{t('santiye.quickRefuel.netOutputLabel')}</span>
            <span className="text-primary font-black">
              {t('santiye.quickRefuel.netOutputValue', { count: calculateCalibratedLiters(amountLiters) })}
            </span>
          </div>
        </div>

        {canDispense ? (
          <button
            type="submit"
            disabled={isPumpActive}
            className="w-full min-h-[48px] py-3.5 px-4 bg-primary text-on-primary-container hover:brightness-110 font-black text-xs uppercase tracking-widest rounded-lg flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 mt-4 shadow-lg shadow-primary/10"
          >
            {isPumpActive ? (
              <>
                <span className="w-4 h-4 border-2 border-on-primary-container border-t-transparent rounded-full animate-spin" />
                <span>{t('santiye.quickRefuel.pumpActive')}</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                <span>{t('santiye.quickRefuel.startButton')}</span>
              </>
            )}
          </button>
        ) : (
          <div className="w-full min-h-[44px] py-3 px-4 bg-surface-container-high border border-outline-variant/20 text-on-surface-variant font-bold text-xs rounded-lg flex items-center justify-center gap-2 mt-4 select-none">
            <Lock className="w-4 h-4" />
            <span>{t('santiye.quickRefuel.noPermission')}</span>
          </div>
        )}

      </form>
    </div>
  );
};
