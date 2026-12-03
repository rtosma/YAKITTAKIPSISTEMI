import React, { useRef, useState } from 'react';
import { Driver, FuelTransaction, Tank, Vehicle } from '../../types';

interface UseSiteRefuelDeps {
  siteVehicles: Vehicle[];
  siteDrivers: Driver[];
  vehicles: Vehicle[];
  drivers: Driver[];
  siteTanks: Tank[];
  calculateCalibratedLiters: (rawAmount: number) => number;
  addFuelTransaction: (tx: Omit<FuelTransaction, 'id' | 'timestamp'>) => Promise<void>;
  activeSiteName: string;
  calibrationMultiplier: number;
}

/** Hızlı ikmal formu. */
export function useSiteRefuel({
  siteVehicles,
  siteDrivers,
  vehicles,
  drivers,
  siteTanks,
  calculateCalibratedLiters,
  addFuelTransaction,
  activeSiteName,
  calibrationMultiplier
}: UseSiteRefuelDeps) {
  // Quick Refuel Form State
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(siteVehicles[0]?.id || '');
  const [selectedDriverId, setSelectedDriverId] = useState<string>(siteDrivers[0]?.id || '');
  const [amountLiters, setAmountLiters] = useState<number>(150);
  const [isPumpActive, setIsPumpActive] = useState<boolean>(false);

  // TEST_PLAN §2.2 — POST /dispense'in sunucuda doğal tekrar anahtarı yok;
  // `disabled={isPumpActive}` yalnızca bir SONRAKİ render'da yansır. Aynı
  // render içindeki ikinci submit'i senkron ref durdurur (OverviewPage ile aynı
  // desen, e2e/double-submit.spec.ts ile doğrulandı).
  const dispenseInFlightRef = useRef(false);

  const handleStartRefuel = async (e: React.FormEvent) => {
    e.preventDefault();
    const vehicle = vehicles.find(v => v.id === selectedVehicleId) || siteVehicles[0];
    const driver = drivers.find(d => d.id === selectedDriverId) || siteDrivers[0];
    const tank = siteTanks[0];

    if (!vehicle || !driver || !tank) return;
    if (dispenseInFlightRef.current) return;
    dispenseInFlightRef.current = true;

    setIsPumpActive(true);

    const netCalibratedLiters = calculateCalibratedLiters(amountLiters);

    // Önceden bu kayıt sadece client-side setTimeout ile "tamamlandı" gibi
    // gösteriliyordu ve hiçbir zaman backend'e yazılmıyordu. addFuelTransaction
    // artık gerçek POST /dispense çağrısı yapıyor; hata durumunda kendi
    // toast'ını gösterip fırlatıyor, burada sadece pompa animasyonunu kapatmak
    // için yakalıyoruz.
    try {
      await addFuelTransaction({
        siteName: activeSiteName,
        vehiclePlate: vehicle.plate,
        driverName: driver.name,
        tankName: tank.name,
        amountLiters: netCalibratedLiters,
        flowRateLpm: Number((52.4 * calibrationMultiplier).toFixed(1)),
        pumpStatus: 'TAMAMLANDI',
        type: 'Otomatik',
        rfidAuth: true
      });
    } catch {
      // addFuelTransaction zaten hata toast'ını gösterdi.
    } finally {
      dispenseInFlightRef.current = false;
      setIsPumpActive(false);
    }
  };

  return {
    selectedVehicleId,
    setSelectedVehicleId,
    selectedDriverId,
    setSelectedDriverId,
    amountLiters,
    setAmountLiters,
    isPumpActive,
    handleStartRefuel
  };
}

export type UseSiteRefuelState = ReturnType<typeof useSiteRefuel>;
