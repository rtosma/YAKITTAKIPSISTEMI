import React from 'react';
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
  return (
    <div data-testid="meter-entry-card" className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-5 space-y-4">
      <h3 className="text-sm font-extrabold text-[#e5e2e1] uppercase tracking-wide">Km / Motor-Saat Girişi</h3>
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3">
        <select
          data-testid="meter-vehicle-select"
          aria-label="Araç"
          value={meterVehicleId}
          onChange={(e) => { setMeterVehicleId(e.target.value); setMeterSuspicion(null); setMeterError(null); setMeterSuccess(null); }}
          className="bg-[#0e0e0e] border border-[#353535] text-[#e5e2e1] text-sm rounded-xl p-4 focus:outline-none focus:border-[#ffdca1]"
        >
          {siteVehicles.map(v => (
            <option key={v.id} value={v.id}>{v.plate} ({resolveMeterTypeForVehicleType(v.type) === 'KM' ? 'Km' : 'Motor-Saat'})</option>
          ))}
        </select>
        <input
          type="number"
          inputMode="numeric"
          data-testid="meter-value-input"
          aria-label="Sayaç değeri"
          value={meterValue}
          onChange={(e) => setMeterValue(e.target.value)}
          placeholder="Sayaç değeri"
          className="bg-[#0e0e0e] border border-[#353535] text-[#e5e2e1] text-sm rounded-xl p-4 focus:outline-none focus:border-[#ffdca1]"
        />
        <button
          data-testid="meter-save"
          onClick={() => handleSaveMeterReading()}
          disabled={isSavingMeter || !meterValue}
          className="px-6 py-4 bg-[#ffdca1] text-[#412d00] rounded-xl text-sm font-black cursor-pointer disabled:opacity-40"
        >
          {isSavingMeter ? 'Kaydediliyor...' : 'Kaydet'}
        </button>
      </div>

      {meterError && <p data-testid="meter-error" className="text-xs text-[#ffb4ab]">{meterError}</p>}
      {meterSuccess && <p data-testid="meter-success" className="text-xs text-[#a1e8a2]">{meterSuccess}</p>}

      {meterSuspicion && (
        <div data-testid="meter-suspicion" className="bg-[#2a1f10] border border-[#ffb800]/30 rounded-xl p-4 space-y-3">
          <p className="text-xs text-[#ffb4ab] font-bold">
            Şüpheli giriş: {meterSuspicion.reasons.join(', ')} — {meterSuspicion.detail}
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              data-testid="meter-override-reason-input"
              value={meterOverrideReason}
              onChange={(e) => setMeterOverrideReason(e.target.value)}
              placeholder="Onay gerekçesi (en az 3 karakter)..."
              className="flex-1 bg-[#0e0e0e] border border-[#353535] text-[#e5e2e1] text-sm rounded-xl p-4 focus:outline-none focus:border-[#ffdca1]"
            />
            <button
              data-testid="meter-override-confirm"
              onClick={() => handleSaveMeterReading(meterOverrideReason.trim())}
              disabled={meterOverrideReason.trim().length < 3 || isSavingMeter}
              className="px-6 py-4 bg-[#ffb4ab] text-[#412d00] rounded-xl text-sm font-black cursor-pointer disabled:opacity-40"
            >
              Onayla ve Kaydet
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
