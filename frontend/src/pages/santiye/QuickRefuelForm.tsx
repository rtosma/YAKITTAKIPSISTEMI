import React from 'react';
import { useTranslation } from 'react-i18next';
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
    <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-4">
      <div className="flex items-center space-x-2 pb-3 border-b border-[#353535]">
        <div className="w-8 h-8 rounded-xl bg-[#a1e8a2]/10 text-[#a1e8a2] flex items-center justify-center font-bold">
          <span className="material-symbols-outlined text-lg">local_gas_station</span>
        </div>
        <div>
          <h3 className="font-extrabold text-sm text-[#e5e2e1]">{t('santiye.quickRefuel.title')}</h3>
          <p className="text-[10px] text-[#d5c4ab] font-mono">{t('santiye.quickRefuel.subtitle')}</p>
        </div>
      </div>

      <form onSubmit={handleStartRefuel} className="space-y-3">
        
        <div className="space-y-1">
          <label htmlFor="dispense-vehicle" className="text-xs font-bold text-[#d5c4ab] block">{t('santiye.quickRefuel.vehicleLabel')}</label>
          <select
            id="dispense-vehicle"
            value={selectedVehicleId}
            onChange={(e) => setSelectedVehicleId(e.target.value)}
            className="w-full p-3.5 bg-[#20201f] border border-[#353535] rounded-xl text-xs font-bold text-[#e5e2e1] outline-none cursor-pointer"
          >
            {siteVehicles.map(v => (
              <option key={v.id} value={v.id} className="bg-[#1c1b1b]">
                {v.plate} - {v.brandModel} ({v.type})
              </option>
            ))}
          </select>
          {siteVehicles.length === 0 && (
            <p className="text-[10px] text-[#ffb4ab]" data-testid="site-vehicles-empty-hint">{t('santiye.quickRefuel.noVehiclesHint')}</p>
          )}
        </div>

        <div className="space-y-1">
          <label htmlFor="dispense-driver" className="text-xs font-bold text-[#d5c4ab] block">{t('santiye.quickRefuel.driverLabel')}</label>
          <select
            id="dispense-driver"
            value={selectedDriverId}
            onChange={(e) => setSelectedDriverId(e.target.value)}
            className="w-full p-3.5 bg-[#20201f] border border-[#353535] rounded-xl text-xs font-bold text-[#e5e2e1] outline-none cursor-pointer"
          >
            {siteDrivers.map(d => (
              <option key={d.id} value={d.id} className="bg-[#1c1b1b]">
                {d.name} ({d.tcNo})
              </option>
            ))}
          </select>
          {siteDrivers.length === 0 && (
            <p className="text-[10px] text-[#ffb4ab]" data-testid="site-drivers-empty-hint">{t('santiye.quickRefuel.noDriversHint')}</p>
          )}
        </div>

        <div className="space-y-1">
          <div className="flex justify-between items-center">
            <label htmlFor="dispense-liters" className="text-xs font-bold text-[#d5c4ab] block">{t('santiye.quickRefuel.amountLabel')}</label>
            <span className="text-[10px] font-mono text-[#ffdca1] bg-[#ffdca1]/10 px-1.5 py-0.5 rounded border border-[#ffdca1]/20">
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
            className="w-full p-3.5 bg-[#20201f] border border-[#353535] rounded-xl text-xs font-bold font-mono text-[#a1e8a2] outline-none"
          />
          <div className="flex items-center justify-between text-[11px] font-mono pt-1 text-[#d5c4ab]">
            <span>{t('santiye.quickRefuel.netOutputLabel')}</span>
            <span className="text-[#a1e8a2] font-bold">
              {t('santiye.quickRefuel.netOutputValue', { count: calculateCalibratedLiters(amountLiters) })}
            </span>
          </div>
        </div>

        {canDispense ? (
          <button
            type="submit"
            disabled={isPumpActive}
            className="w-full py-4 px-4 bg-[#a1e8a2] hover:bg-[#bbf4bd] text-[#0d3811] font-extrabold text-xs rounded-xl flex items-center justify-center space-x-2 transition-all cursor-pointer disabled:opacity-50 mt-4 shadow-lg"
          >
            {isPumpActive ? (
              <>
                <span className="w-4 h-4 border-2 border-[#0d3811] border-t-transparent rounded-full animate-spin"></span>
                <span>{t('santiye.quickRefuel.pumpActive')}</span>
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-base">play_arrow</span>
                <span>{t('santiye.quickRefuel.startButton')}</span>
              </>
            )}
          </button>
        ) : (
          // FE-803: ikmal başlatma yetkisi olmayan rol — buton DOM'da yok.
          <div className="w-full py-3 px-4 bg-[#20201f] border border-[#353535] text-[#d5c4ab] font-bold text-xs rounded-xl flex items-center justify-center space-x-2 mt-4 select-none">
            <span className="material-symbols-outlined text-base">lock</span>
            <span>{t('santiye.quickRefuel.noPermission')}</span>
          </div>
        )}

      </form>
    </div>
  );
};
