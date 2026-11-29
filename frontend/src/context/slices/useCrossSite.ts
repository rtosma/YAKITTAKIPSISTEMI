import { useState } from 'react';
import { CrossSitePermission, CrossSiteSettlementSummaryRow } from '../../types';
import { apiFetch } from '../../utils/api';
import { toCrossSitePermission, toSettlementRow } from '../apiMappers';
import { ShowToast } from '../appContextTypes';

/** Çapraz şantiye yetkileri ve mahsuplaşma özeti. */
export function useCrossSite(showToast: ShowToast) {
  const [crossSitePermissions, setCrossSitePermissions] = useState<CrossSitePermission[]>([]);
  const [crossSiteSettlementSummary, setCrossSiteSettlementSummary] = useState<CrossSiteSettlementSummaryRow[]>([]);

  // Önceden bu iki fonksiyon yalnızca local state'i güncelliyordu; kota
  // takibi de client tarafında sahteydi. Artık gerçek backend'e yazıyor —
  // POST /dispense artık bu tabloyu kontrol edip used_liters'ı atomik
  // olarak günceliyor (bkz. tenantDb.createTransaction, FUEL-402).
  const fetchCrossSitePermissions = async () => {
    try {
      const response = await apiFetch('/cross-site-permissions');
      if (response.success && response.data) {
        setCrossSitePermissions(response.data.map(toCrossSitePermission));
      }
    } catch (err: any) {
      showToast(`Çapraz şantiye yetkileri getirilirken hata: ${err.message}`, 'error');
    }
  };

  const toggleCrossSiteStatus = async (id: string) => {
    const target = crossSitePermissions.find(p => p.id === id);
    if (!target) return;
    const nextStatus = target.status === 'AKTİF' ? 'SÜRESİ_DOLDU' : 'AKTİF';
    try {
      await apiFetch(`/cross-site-permissions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus })
      });
      await fetchCrossSitePermissions();
      showToast(`Yetki durumu değişti: ${target.vehiclePlate} (${nextStatus})`);
    } catch (err: any) {
      showToast(`Yetki durumu güncellenirken hata: ${err.message}`, 'error');
    }
  };

  const addCrossSitePermission = async (perm: Omit<CrossSitePermission, 'id' | 'usedLiters' | 'status'>) => {
    try {
      await apiFetch('/cross-site-permissions', {
        method: 'POST',
        body: JSON.stringify(perm)
      });
      await fetchCrossSitePermissions();
      showToast(`Çapraz şantiye yetkisi eklendi: ${perm.vehiclePlate} → ${perm.targetSite}`);
    } catch (err: any) {
      showToast(`Çapraz şantiye yetkisi eklenirken hata: ${err.message}`, 'error');
    }
  };

  // FE-810 Kapsam: "Mahsuplaşma özetine hızlı erişim (REP-715)." Tam bir
  // rapor merkezi sayfası YOK — zaten var olan genel /reports/:reportId
  // ucu (rep-715-mahsup, backend rep715CrossSite.ts) doğrudan çağrılıyor.
  const fetchCrossSiteSettlementSummary = async () => {
    try {
      const response = await apiFetch('/reports/rep-715-mahsup?pageSize=5&sortBy=month_start&sortDir=desc');
      if (response.success && response.data) {
        setCrossSiteSettlementSummary(response.data.map(toSettlementRow));
      }
    } catch (err: any) {
      console.error('Mahsuplaşma özeti getirilirken hata:', err);
    }
  };

  return {
    crossSitePermissions,
    fetchCrossSitePermissions,
    toggleCrossSiteStatus,
    addCrossSitePermission,
    crossSiteSettlementSummary,
    fetchCrossSiteSettlementSummary
  };
}
