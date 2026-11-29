import { SiteProvisioningResult } from '../../../types';
import { apiFetch } from '../../../utils/api';
import { ShowToast } from '../../appContextTypes';
import { FleetLists } from './useFleetLists';

type Deps = Pick<FleetLists, 'fetchSites' | 'fetchSiteDetails' | 'fetchVehicles' | 'fetchDrivers' | 'fetchTanks'> & { showToast: ShowToast };

export function createSiteActions({ showToast, fetchSites, fetchSiteDetails, fetchVehicles, fetchDrivers, fetchTanks }: Deps) {
  const addSite = async (siteName: string, location?: string) => {
    try {
      const response = await apiFetch('/sites', {
        method: 'POST',
        body: JSON.stringify(location ? { siteName, location } : { siteName })
      });
      if (response.success) {
        showToast(`Yeni şantiye eklendi: ${siteName}`);
        await fetchSites();
        await fetchSiteDetails();
        await fetchTanks();
        // FE-807 AC: "Şantiye oluşturma tek akışta kullanıcı ve parola
        // üretmelidir" + "Parola yalnızca bir kez gösterilmeli." AUTH-204
        // (POST /sites) bunu ZATEN üretiyordu — yanıt burada TAMAMEN
        // ATILIYORDU (ARCH-105/FE-805'teki addCompany İLE AYNI hata
        // deseni). Üretilen kimlik bilgileri, bir daha üretilemeyeceği
        // için çağırana (sihirbaz) taşınıyor.
        const manager = response.data?.manager;
        if (manager?.username && manager?.temporaryPassword && manager?.passwordExpiresAt) {
          return manager as SiteProvisioningResult;
        }
      }
      return null;
    } catch (err: any) {
      showToast(`Şantiye eklenirken hata: ${err.message}`, 'error');
      return null;
    }
  };

  const deleteSite = async (siteName: string) => {
    try {
      const response = await apiFetch(`/sites/${encodeURIComponent(siteName)}`, {
        method: 'DELETE'
      });
      if (response.success) {
        showToast(`Şantiye silindi: ${siteName}`, 'warning');
        await fetchSites();
        await fetchSiteDetails();
        await fetchVehicles();
        await fetchDrivers();
        await fetchTanks();
      }
    } catch (err: any) {
      showToast(`Şantiye silinirken hata: ${err.message}`, 'error');
    }
  };

  return { addSite, deleteSite };
}
