import { useState } from 'react';
import { SiteEmergencyStatus } from '../../types';
import { apiFetch } from '../../utils/api';
import { ShowToast } from '../appContextTypes';

/** FE-811: şantiye çapında acil durdurma / devam ettirme. */
export function useSiteEmergency(showToast: ShowToast) {
  const [siteEmergencyStatus, setSiteEmergencyStatus] = useState<SiteEmergencyStatus | null>(null);

  const fetchSiteEmergencyStatus = async (siteName: string) => {
    try {
      const response = await apiFetch(`/sites/${encodeURIComponent(siteName)}/emergency-status`);
      if (response.success && response.data) {
        setSiteEmergencyStatus(response.data);
      }
    } catch (err: any) {
      console.error('Şantiye acil durdurma durumu getirilirken hata:', err);
    }
  };

  const emergencyStopSite = async (siteName: string, reason: string): Promise<boolean> => {
    try {
      const response = await apiFetch(`/sites/${encodeURIComponent(siteName)}/emergency-stop`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      });
      if (response.success) {
        showToast(response.message || 'Şantiye acil durduruldu.', 'warning');
        await fetchSiteEmergencyStatus(siteName);
        return true;
      }
      return false;
    } catch (err: any) {
      showToast(`Acil durdurma başarısız: ${err.message}`, 'error');
      return false;
    }
  };

  const emergencyResumeSite = async (siteName: string): Promise<boolean> => {
    try {
      const response = await apiFetch(`/sites/${encodeURIComponent(siteName)}/emergency-resume`, { method: 'POST' });
      if (response.success) {
        showToast(response.message || 'Şantiye tekrar aktifleştirildi.');
        await fetchSiteEmergencyStatus(siteName);
        return true;
      }
      return false;
    } catch (err: any) {
      showToast(`Devam ettirme başarısız: ${err.message}`, 'error');
      return false;
    }
  };

  return { siteEmergencyStatus, fetchSiteEmergencyStatus, emergencyStopSite, emergencyResumeSite };
}
