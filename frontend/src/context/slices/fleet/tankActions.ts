import { StrappingUploadError, Tank } from '../../../types';
import { apiFetch } from '../../../utils/api';
import { ShowToast } from '../../appContextTypes';
import { FleetLists } from './useFleetLists';

type Deps = Pick<FleetLists, 'fetchTanks' | 'fetchSites'> & { showToast: ShowToast };

export function createTankActions({ showToast, fetchTanks, fetchSites }: Deps) {
  const addTank = async (newTank: Omit<Tank, 'id'>) => {
    try {
      const payload = {
        name: newTank.name,
        capacityLiters: newTank.capacityLiters,
        currentLevelLiters: newTank.currentLevelLiters,
        fuelType: newTank.fuelType,
        siteName: newTank.siteName,
        status: newTank.status
      };
      await apiFetch('/tanks', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      showToast(`Yeni tank eklendi: ${newTank.name}`);
      await fetchTanks();
      await fetchSites();
    } catch (err: any) {
      showToast(`Tank eklenirken hata: ${err.message}`, 'error');
    }
  };

  const updateTank = async (id: string, updatedTank: Partial<Tank>) => {
    try {
      const payload = {
        ...(updatedTank.name && { name: updatedTank.name }),
        ...(updatedTank.capacityLiters !== undefined && { capacityLiters: updatedTank.capacityLiters }),
        ...(updatedTank.currentLevelLiters !== undefined && { currentLevelLiters: updatedTank.currentLevelLiters }),
        ...(updatedTank.fuelType && { fuelType: updatedTank.fuelType }),
        ...(updatedTank.siteName && { siteName: updatedTank.siteName }),
        ...(updatedTank.status && { status: updatedTank.status })
      };
      await apiFetch(`/tanks/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      showToast('Tank bilgileri güncellendi');
      await fetchTanks();
      await fetchSites();
    } catch (err: any) {
      showToast(`Tank güncellenirken hata: ${err.message}`, 'error');
    }
  };

  const deleteTank = async (id: string) => {
    try {
      await apiFetch(`/tanks/${id}`, {
        method: 'DELETE'
      });
      showToast(`Tank silindi`, 'warning');
      await fetchTanks();
    } catch (err: any) {
      showToast(`Tank silinirken hata: ${err.message}`, 'error');
    }
  };

  const uploadTankStrappingTable = async (tankId: string, csvContent: string): Promise<StrappingUploadError[]> => {
    try {
      await apiFetch(`/tanks/${encodeURIComponent(tankId)}/strapping-table`, {
        method: 'POST',
        body: JSON.stringify({ csvContent })
      });
      showToast('Daldırma cetveli (strapping table) başarıyla kaydedildi.');
      return [];
    } catch (err: any) {
      if (err.status === 400 && Array.isArray(err.details?.rows)) {
        return err.details.rows as StrappingUploadError[];
      }
      showToast(`Cetvel yüklenirken hata: ${err.message}`, 'error');
      return [{ row: 0, message: err.message || 'Bilinmeyen hata.' }];
    }
  };

  return { addTank, updateTank, deleteTank, uploadTankStrappingTable };
}
