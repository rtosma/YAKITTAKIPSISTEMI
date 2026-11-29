import { Vehicle } from '../../../types';
import { apiFetch } from '../../../utils/api';
import { ShowToast } from '../../appContextTypes';
import { FleetLists } from './useFleetLists';

type Deps = Pick<FleetLists, 'fetchVehicles' | 'fetchSites' | 'fetchDrivers'> & { showToast: ShowToast };

export function createVehicleActions({ showToast, fetchVehicles, fetchSites, fetchDrivers }: Deps) {
  const addVehicle = async (newVeh: Omit<Vehicle, 'id' | 'totalRefuelsCount'>) => {
    try {
      const payload = {
        plate: newVeh.plate,
        brandModel: newVeh.brandModel,
        type: newVeh.type,
        rfidTag: newVeh.rfidTag,
        siteName: newVeh.siteName,
        fuelCapacityLiters: newVeh.fuelCapacityLiters || 450,
        status: newVeh.status,
        assignedDriver: newVeh.assignedDriver
      };
      await apiFetch('/vehicles', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      showToast(`Yeni araç kaydedildi: ${newVeh.plate}`);
      await fetchVehicles();
      await fetchSites();
      await fetchDrivers();
    } catch (err: any) {
      showToast(`Araç eklenirken hata: ${err.message}`, 'error');
    }
  };

  const updateVehicle = async (id: string, updatedVeh: Partial<Vehicle>) => {
    try {
      const payload = {
        ...(updatedVeh.plate && { plate: updatedVeh.plate }),
        ...(updatedVeh.brandModel && { brandModel: updatedVeh.brandModel }),
        ...(updatedVeh.type && { type: updatedVeh.type }),
        ...(updatedVeh.rfidTag && { rfidTag: updatedVeh.rfidTag }),
        ...(updatedVeh.siteName && { siteName: updatedVeh.siteName }),
        ...(updatedVeh.fuelCapacityLiters && { fuelCapacityLiters: updatedVeh.fuelCapacityLiters }),
        ...(updatedVeh.status && { status: updatedVeh.status }),
        ...(updatedVeh.assignedDriver !== undefined && { assignedDriver: updatedVeh.assignedDriver })
      };
      await apiFetch(`/vehicles/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      showToast('Araç bilgileri güncellendi');
      await fetchVehicles();
      await fetchSites();
      await fetchDrivers();
    } catch (err: any) {
      showToast(`Araç güncellenirken hata: ${err.message}`, 'error');
    }
  };

  // FLEET-1401: uç ARTIK gerçekten silmiyor, aracı 'PASİF'e alıyor (bkz.
  // backend routes.ts DELETE /vehicles/:id yorumu) — fonksiyon/prop adı
  // (`deleteVehicle`) ve HTTP metodu istemci sözleşmesiyle tutarlı kalsın
  // diye DEĞİŞTİRİLMEDİ, yalnızca kullanıcıya gösterilen metin düzeltildi.
  const deleteVehicle = async (id: string) => {
    try {
      await apiFetch(`/vehicles/${id}`, {
        method: 'DELETE'
      });
      showToast(`Araç pasife alındı`, 'warning');
      await fetchVehicles();
    } catch (err: any) {
      showToast(`Araç pasife alınırken hata: ${err.message}`, 'error');
    }
  };

  return { addVehicle, updateVehicle, deleteVehicle };
}
