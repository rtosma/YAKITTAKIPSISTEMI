import React, { useState } from 'react';
import { NewFuelQuota } from '../../../context/appContextTypes';
import { Company, FuelQuota, Vehicle } from '../../../types';

interface UseQuotaFormDeps {
  vehicles: Vehicle[];
  currentCompany: Company;
  createFuelQuota: (data: NewFuelQuota) => Promise<boolean>;
}

/** Yakıt kotası tanımlama formu (FE-810). */
export function useQuotaForm({ vehicles, currentCompany, createFuelQuota }: UseQuotaFormDeps) {
  // FE-810 Kapsam: "Kota tanımı: litre, dönem, geçerlilik aralığı, devir
  // politikası." GENEL fuel_quotas (FUEL-402.1) — yukarıdaki çapraz şantiye
  // İZNİNDEN (kendi allowed_liters/usedLiters'ı olan, ayrı bir kavram) FARKLI.
  const [isQuotaModalOpen, setIsQuotaModalOpen] = useState(false);
  const [quotaScope, setQuotaScope] = useState<'VEHICLE' | 'SITE' | 'ALL'>('VEHICLE');
  const [quotaVehiclePlate, setQuotaVehiclePlate] = useState(vehicles[0]?.plate || '');
  const [quotaSiteName, setQuotaSiteName] = useState(currentCompany.sites[0]?.name || '');
  const [quotaPeriodType, setQuotaPeriodType] = useState<FuelQuota['periodType']>('MONTHLY');
  const [quotaLimitLiters, setQuotaLimitLiters] = useState<number>(1000);
  const [quotaCarryoverPolicy, setQuotaCarryoverPolicy] = useState<FuelQuota['carryoverPolicy']>('NONE');
  const [quotaValidUntil, setQuotaValidUntil] = useState<string>('');
  const [isSavingQuota, setIsSavingQuota] = useState(false);

  const handleCreateQuota = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingQuota(true);
    try {
      const ok = await createFuelQuota({
        vehiclePlate: quotaScope === 'VEHICLE' ? quotaVehiclePlate : undefined,
        siteName: quotaScope === 'SITE' ? quotaSiteName : undefined,
        periodType: quotaPeriodType,
        limitLiters: Number(quotaLimitLiters),
        carryoverPolicy: quotaCarryoverPolicy,
        validUntil: quotaValidUntil || undefined
      });
      if (ok) setIsQuotaModalOpen(false);
    } finally {
      setIsSavingQuota(false);
    }
  };

  return {
    isQuotaModalOpen,
    setIsQuotaModalOpen,
    quotaScope,
    setQuotaScope,
    quotaVehiclePlate,
    setQuotaVehiclePlate,
    quotaSiteName,
    setQuotaSiteName,
    quotaPeriodType,
    setQuotaPeriodType,
    quotaLimitLiters,
    setQuotaLimitLiters,
    quotaCarryoverPolicy,
    setQuotaCarryoverPolicy,
    quotaValidUntil,
    setQuotaValidUntil,
    isSavingQuota,
    handleCreateQuota
  };
}

export type UseQuotaFormState = ReturnType<typeof useQuotaForm>;
