import React from 'react';
import { useTranslation } from 'react-i18next';
import { Fuel, Lock, Play } from 'lucide-react';
import { Driver, Vehicle } from '../../types';
import { NumericInput } from '../../components/ui/form';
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
    <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5 space-y-4">
      <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
        <div className="w-9 h-9 rounded-lg bg-primary/8 text-primary flex items-center justify-center shrink-0">
          <Fuel className="w-4 h-4" />
        </div>
        <div>
          <h3 className="font-semibold text-sm text-on-surface">{t('santiye.quickRefuel.title')}</h3>
          <p className="text-xs text-on-surface-variant">{t('santiye.quickRefuel.subtitle')}</p>
        </div>
      </div>

      <form onSubmit={handleStartRefuel} className="space-y-4">

        <div className="space-y-1.5">
          <label htmlFor="dispense-vehicle" className="text-xs font-medium text-on-surface-variant block">
            {t('santiye.quickRefuel.vehicleLabel')}
          </label>
          <select
            id="dispense-vehicle"
            value={selectedVehicleId}
            onChange={(e) => setSelectedVehicleId(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-on-surface outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary cursor-pointer"
          >
            {siteVehicles.map(v => (
              <option key={v.id} value={v.id} className="bg-white">
                {v.plate} - {v.brandModel} ({v.type})
              </option>
            ))}
          </select>
          {siteVehicles.length === 0 && (
            <p className="text-xs text-red-600 font-medium" data-testid="site-vehicles-empty-hint">
              {t('santiye.quickRefuel.noVehiclesHint')}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="dispense-driver" className="text-xs font-medium text-on-surface-variant block">
            {t('santiye.quickRefuel.driverLabel')}
          </label>
          <select
            id="dispense-driver"
            value={selectedDriverId}
            onChange={(e) => setSelectedDriverId(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-on-surface outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary cursor-pointer"
          >
            {siteDrivers.map(d => (
              <option key={d.id} value={d.id} className="bg-white">
                {d.name} ({d.tcNo})
              </option>
            ))}
          </select>
          {siteDrivers.length === 0 && (
            <p className="text-xs text-red-600 font-medium" data-testid="site-drivers-empty-hint">
              {t('santiye.quickRefuel.noDriversHint')}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between items-center">
            <label htmlFor="dispense-liters" className="text-xs font-medium text-on-surface-variant block">
              {t('santiye.quickRefuel.amountLabel')}
            </label>
            <span className="text-[11px] font-mono font-medium text-primary bg-primary/8 px-2 py-0.5 rounded-full tabular-nums">
              {t('santiye.quickRefuel.multiplier', { multiplier: calibrationMultiplier })}
            </span>
          </div>
          <NumericInput
            id="dispense-liters"
            min="1"
            max="10000"
            value={amountLiters}
            onValueChange={setAmountLiters}
            className="w-full min-h-[44px] px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm font-semibold font-mono text-on-surface outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary tabular-nums"
          />
          <div className="flex items-center justify-between text-xs pt-1 text-on-surface-variant">
            <span>{t('santiye.quickRefuel.netOutputLabel')}</span>
            <span className="font-mono text-primary font-semibold tabular-nums">
              {t('santiye.quickRefuel.netOutputValue', { count: calculateCalibratedLiters(amountLiters) })}
            </span>
          </div>
        </div>

        {canDispense ? (
          <button
            type="submit"
            disabled={isPumpActive}
            className="w-full min-h-[48px] py-3 px-4 bg-primary hover:bg-primary-container text-on-primary-container font-medium text-xs rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 mt-2 shadow-xs"
          >
            {isPumpActive ? (
              <>
                <span className="w-4 h-4 border-2 border-on-primary-container border-t-transparent rounded-full animate-spin" />
                <span>{t('santiye.quickRefuel.pumpActive')}</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{t('santiye.quickRefuel.startButton')}</span>
              </>
            )}
          </button>
        ) : (
          <div className="w-full min-h-[44px] py-3 px-4 bg-slate-100 border border-slate-200 text-on-surface-variant font-medium text-xs rounded-lg flex items-center justify-center gap-2 mt-2 select-none">
            <Lock className="w-3.5 h-3.5" />
            <span>{t('santiye.quickRefuel.noPermission')}</span>
          </div>
        )}

      </form>
    </div>
  );
};
