import { useState } from 'react';
import { currentPeriodLabel, formatSuspicionDetail, recordMeterReading, resolveMeterTypeForVehicleType } from '../../hooks/useMeterReadings';
import { Vehicle } from '../../types';

/** FE-813: sahada tekil km/motor-saat girişi. */
export function useSiteMeterEntry(siteVehicles: Vehicle[]) {
  // FE-813 Kapsam: "Sahada tablet ile giriş yapılır; sayısal klavye ve büyük
  // dokunma alanları kullanılmalıdır." SITE_MANAGER (bu panel) /panel'e HİÇ
  // giremediğinden (PANELS.COMPANY (companyPanel.access) yalnızca SUPER_ADMIN/COMPANY_OWNER)
  // MeterReadingsPage.tsx'in tam grid'i ona ulaşmıyor — bu yüzden AYRI,
  // küçük ve dokunma-dostu bir tekil giriş bölümü (toplu yapıştırma YOK,
  // o ofis panelinin işi). Aynı backend uçlarını (FLEET-1404/RES-903)
  // doğrudan çağırır, yeni bir endpoint İCAT EDİLMEDİ.
  const [meterVehicleId, setMeterVehicleId] = useState<string>(siteVehicles[0]?.id || '');
  const [meterValue, setMeterValue] = useState('');
  const [isSavingMeter, setIsSavingMeter] = useState(false);
  const [meterSuspicion, setMeterSuspicion] = useState<{ reasons: string[]; detail: string } | null>(null);
  const [meterOverrideReason, setMeterOverrideReason] = useState('');
  const [meterError, setMeterError] = useState<string | null>(null);
  const [meterSuccess, setMeterSuccess] = useState<string | null>(null);

  const handleSaveMeterReading = async (overrideReason?: string) => {
    const vehicle = siteVehicles.find(v => v.id === meterVehicleId);
    const value = Number(meterValue);
    setMeterError(null);
    setMeterSuccess(null);
    if (!vehicle || !meterValue || Number.isNaN(value) || value < 0) {
      setMeterError('Geçerli bir sayaç değeri girin.');
      return;
    }
    setIsSavingMeter(true);
    try {
      await recordMeterReading(vehicle.id, {
        value,
        periodLabel: currentPeriodLabel(),
        meterType: resolveMeterTypeForVehicleType(vehicle.type),
        overrideReason
      });
      setMeterValue('');
      setMeterSuspicion(null);
      setMeterOverrideReason('');
      setMeterSuccess(`${vehicle.plate} için sayaç kaydedildi.`);
    } catch (err: any) {
      if (err.details?.error === 'METER_READING_SUSPICIOUS') {
        setMeterSuspicion({ reasons: err.details.reasons, detail: formatSuspicionDetail(err.details.detail) });
      } else {
        setMeterError(err.message);
      }
    } finally {
      setIsSavingMeter(false);
    }
  };

  return {
    meterVehicleId,
    setMeterVehicleId,
    meterValue,
    setMeterValue,
    isSavingMeter,
    meterSuspicion,
    setMeterSuspicion,
    meterOverrideReason,
    setMeterOverrideReason,
    meterError,
    setMeterError,
    meterSuccess,
    setMeterSuccess,
    handleSaveMeterReading
  };
}

export type UseSiteMeterEntryState = ReturnType<typeof useSiteMeterEntry>;
