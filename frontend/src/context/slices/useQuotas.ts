import { useState } from 'react';
import { FuelQuota, QuotaBalance, QuotaExhaustedAlert } from '../../types';
import { apiFetch } from '../../utils/api';
import { toFuelQuota } from '../apiMappers';
import { NewFuelQuota, ShowToast } from '../appContextTypes';

/** Yakıt kotaları, bakiyeleri ve kota tükenme uyarıları (FE-810). */
export function useQuotas(showToast: ShowToast) {
  const [fuelQuotas, setFuelQuotas] = useState<FuelQuota[]>([]);
  const [quotaBalances, setQuotaBalances] = useState<Record<string, QuotaBalance>>({});
  const [quotaExhaustedAlerts, setQuotaExhaustedAlerts] = useState<QuotaExhaustedAlert[]>([]);

  // FE-810 Kapsam: FUEL-402.1'in zaten tam olan /quotas CRUD'u (GENEL,
  // cross_site_permissions'tan AYRI kota sistemi) — önceden frontend'de
  // hiç arayüzü yoktu.
  const fetchFuelQuotas = async () => {
    try {
      const response = await apiFetch('/quotas');
      if (response.success && response.data) {
        setFuelQuotas(response.data.map(toFuelQuota));
      }
    } catch (err: any) {
      showToast(`Yakıt kotaları getirilirken hata: ${err.message}`, 'error');
    }
  };

  const createFuelQuota = async (data: NewFuelQuota): Promise<boolean> => {
    try {
      await apiFetch('/quotas', { method: 'POST', body: JSON.stringify(data) });
      await fetchFuelQuotas();
      showToast('Yakıt kotası tanımlandı.');
      return true;
    } catch (err: any) {
      showToast(`Kota tanımlanırken hata: ${err.message}`, 'error');
      return false;
    }
  };

  const setFuelQuotaStatus = async (quotaId: string, status: 'AKTİF' | 'PASİF') => {
    try {
      await apiFetch(`/quotas/${quotaId}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      await fetchFuelQuotas();
      showToast(`Kota durumu değişti: ${status}`);
    } catch (err: any) {
      showToast(`Kota durumu güncellenirken hata: ${err.message}`, 'error');
    }
  };

  const fetchQuotaBalance = async (quotaId: string) => {
    try {
      const response = await apiFetch(`/quotas/${quotaId}/balance`);
      if (response.success && response.data) {
        setQuotaBalances(prev => ({ ...prev, [quotaId]: response.data }));
      }
    } catch (err: any) {
      console.error('Kota bakiyesi getirilirken hata:', err);
    }
  };

  const dismissQuotaExhaustedAlert = (permissionId: string | null, occurredAt: string) => {
    setQuotaExhaustedAlerts(prev => prev.filter(a => !(a.permissionId === permissionId && a.occurredAt === occurredAt)));
  };

  return {
    fuelQuotas,
    fetchFuelQuotas,
    createFuelQuota,
    setFuelQuotaStatus,
    quotaBalances,
    fetchQuotaBalance,
    quotaExhaustedAlerts,
    setQuotaExhaustedAlerts,
    dismissQuotaExhaustedAlert
  };
}
