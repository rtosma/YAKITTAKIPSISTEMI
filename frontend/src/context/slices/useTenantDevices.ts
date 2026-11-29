import { useState } from 'react';
import { DeviceClaimCode, TenantHardwareDevice } from '../../types';
import { apiFetch } from '../../utils/api';
import { toDeviceClaimCode, toTenantHardwareDevice } from '../apiMappers';
import { ShowToast } from '../appContextTypes';

/** FE-809: tenant'ın kendi cihaz yönetimi (pompa-tank ilişkisi, claim kodları). */
export function useTenantDevices(showToast: ShowToast) {
  const [tenantHardwareDevices, setTenantHardwareDevices] = useState<TenantHardwareDevice[]>([]);
  const [deviceClaimCodes, setDeviceClaimCodes] = useState<DeviceClaimCode[]>([]);

  const fetchTenantHardwareDevices = async () => {
    try {
      const response = await apiFetch('/hardware-devices');
      if (response.success && response.data) {
        setTenantHardwareDevices(response.data.map(toTenantHardwareDevice));
      }
    } catch (err: any) {
      console.error('Cihazlar getirilirken hata:', err);
    }
  };

  const assignDeviceTank = async (deviceId: string, tankName: string | null): Promise<boolean> => {
    try {
      const response = await apiFetch(`/hardware-devices/${encodeURIComponent(deviceId)}/tank`, {
        method: 'PATCH',
        body: JSON.stringify({ tankName })
      });
      if (response.success) {
        showToast(tankName ? `${deviceId} → ${tankName} tankına bağlandı.` : `${deviceId} tank bağlantısı kaldırıldı.`);
        await fetchTenantHardwareDevices();
        return true;
      }
      return false;
    } catch (err: any) {
      showToast(`Tank bağlanırken hata: ${err.message}`, 'error');
      return false;
    }
  };

  const fetchDeviceClaimCodes = async () => {
    try {
      const response = await apiFetch('/devices/claim-codes');
      if (response.success && response.data) {
        setDeviceClaimCodes(response.data.map(toDeviceClaimCode));
      }
    } catch (err: any) {
      console.error('Claim kodları getirilirken hata:', err);
    }
  };

  const generateDeviceClaimCode = async (siteName: string, deviceName: string, expiresInMinutes?: number): Promise<DeviceClaimCode | null> => {
    try {
      const response = await apiFetch('/devices/claim-codes', {
        method: 'POST',
        body: JSON.stringify({ siteName, deviceName, expiresInMinutes })
      });
      if (response.success && response.data) {
        await fetchDeviceClaimCodes();
        return toDeviceClaimCode(response.data);
      }
      return null;
    } catch (err: any) {
      showToast(`Claim kodu üretilirken hata: ${err.message}`, 'error');
      return null;
    }
  };

  return {
    tenantHardwareDevices,
    fetchTenantHardwareDevices,
    assignDeviceTank,
    deviceClaimCodes,
    fetchDeviceClaimCodes,
    generateDeviceClaimCode
  };
}
