import { Driver } from '../../../types';
import { apiFetch } from '../../../utils/api';
import { ShowToast } from '../../appContextTypes';
import { FleetLists } from './useFleetLists';

type Deps = Pick<FleetLists, 'fetchDrivers' | 'fetchSites' | 'fetchVehicles'> & { showToast: ShowToast };

export function createDriverActions({ showToast, fetchDrivers, fetchSites, fetchVehicles }: Deps) {
  const addDriver = async (newDrv: Omit<Driver, 'id' | 'totalFuelPumpedLiters'>): Promise<boolean> => {
    try {
      const payload = {
        name: newDrv.name,
        tcNo: newDrv.tcNo,
        phone: newDrv.phone,
        licenseType: newDrv.licenseType,
        rfidCardId: newDrv.rfidCardId,
        siteName: newDrv.siteName,
        status: newDrv.status,
        assignedVehiclePlate: newDrv.assignedVehiclePlate
      };
      await apiFetch('/drivers', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      showToast(`Yeni şoför eklendi: ${newDrv.name}`);
      await fetchDrivers();
      await fetchSites();
      // Şoför-araç ataması çift yönlü senkronize edilir (bkz. backend
      // syncDriverVehicleAssignment) — vehicles listesi de güncel kalmalı.
      await fetchVehicles();
      return true;
    } catch (err: any) {
      showToast(`Şoför eklenirken hata: ${err.message}`, 'error');
      return false;
    }
  };

  const updateDriver = async (id: string, updatedDrv: Partial<Driver>): Promise<boolean> => {
    try {
      const payload = {
        ...(updatedDrv.name && { name: updatedDrv.name }),
        ...(updatedDrv.tcNo && { tcNo: updatedDrv.tcNo }),
        ...(updatedDrv.phone && { phone: updatedDrv.phone }),
        ...(updatedDrv.licenseType && { licenseType: updatedDrv.licenseType }),
        ...(updatedDrv.rfidCardId && { rfidCardId: updatedDrv.rfidCardId }),
        ...(updatedDrv.siteName && { siteName: updatedDrv.siteName }),
        ...(updatedDrv.status && { status: updatedDrv.status }),
        ...(updatedDrv.assignedVehiclePlate !== undefined && { assignedVehiclePlate: updatedDrv.assignedVehiclePlate })
      };
      await apiFetch(`/drivers/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      showToast('Şoför bilgileri güncellendi');
      await fetchDrivers();
      await fetchSites();
      await fetchVehicles();
      return true;
    } catch (err: any) {
      showToast(`Şoför güncellenirken hata: ${err.message}`, 'error');
      return false;
    }
  };

  const deleteDriver = async (id: string) => {
    try {
      await apiFetch(`/drivers/${id}`, {
        method: 'DELETE'
      });
      showToast(`Şoför kaydı silindi`, 'warning');
      await fetchDrivers();
    } catch (err: any) {
      showToast(`Şoför silinirken hata: ${err.message}`, 'error');
    }
  };

  return { addDriver, updateDriver, deleteDriver };
}
