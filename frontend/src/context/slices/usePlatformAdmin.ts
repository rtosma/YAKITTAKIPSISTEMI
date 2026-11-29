import { useState } from 'react';
import { Company, CompanyModule, HardwareDevice, SystemMetricsSnapshot, TenantProvisioningResult } from '../../types';
import { apiFetch } from '../../utils/api';
import { toHardwareDevice } from '../apiMappers';
import { LicenseStatus, NewCompany, ShowToast } from '../appContextTypes';

interface Deps {
  showToast: ShowToast;
  companies: Company[];
  setCompanies: (companies: Company[]) => void;
}

/** Geliştirici (SUPER_ADMIN) paneli: firmalar, tüm cihazlar, sistem metrikleri. */
export function usePlatformAdmin({ showToast, companies, setCompanies }: Deps) {
  const [hardwareDevices, setHardwareDevices] = useState<HardwareDevice[]>([]);
  const [systemMetrics, setSystemMetrics] = useState<SystemMetricsSnapshot | null>(null);
  const [selectedTenantForDetail, setSelectedTenantForDetail] = useState<Company | null>(null);

  const fetchCompanies = async () => {
    try {
      const response = await apiFetch('/companies');
      if (response.success && response.data) {
        setCompanies(response.data);
      }
    } catch (err: any) {
      showToast(`Firmalar getirilirken hata: ${err.message}`, 'error');
    }
  };

  // Önceden bu iki fonksiyon yalnızca local state'i güncelliyordu (sayfa
  // yenilenince kayboluyordu). Artık PATCH /companies/:id (SUPER_ADMIN)
  // çağırıp gerçek listeyi yeniden çekiyor.
  const toggleCompanyModule = async (companyId: string, moduleKey: keyof CompanyModule) => {
    const target = companies.find(c => c.id === companyId);
    if (!target) return;
    const updatedVal = !target.modules[moduleKey];
    try {
      await apiFetch(`/companies/${companyId}`, {
        method: 'PATCH',
        body: JSON.stringify({ modules: { [moduleKey]: updatedVal } })
      });
      await fetchCompanies();
      if (selectedTenantForDetail?.id === companyId) {
        setSelectedTenantForDetail({ ...target, modules: { ...target.modules, [moduleKey]: updatedVal } });
      }
      showToast(`Modül durumu güncellendi: ${moduleKey} → ${updatedVal ? 'AKTİF' : 'PASİF'}`);
    } catch (err: any) {
      showToast(`Modül güncellenirken hata: ${err.message}`, 'error');
    }
  };

  const updateCompanyStatus = async (companyId: string, status: LicenseStatus) => {
    const target = companies.find(c => c.id === companyId);
    if (!target) return;
    try {
      await apiFetch(`/companies/${companyId}`, {
        method: 'PATCH',
        body: JSON.stringify({ licenseStatus: status })
      });
      await fetchCompanies();
      if (selectedTenantForDetail?.id === companyId) {
        setSelectedTenantForDetail({ ...target, licenseStatus: status });
      }
      showToast(`${target.name} lisans durumu güncellendi: ${status}`);
    } catch (err: any) {
      showToast(`Lisans durumu güncellenirken hata: ${err.message}`, 'error');
    }
  };

  const addCompany = async (comp: NewCompany) => {
    try {
      const response = await apiFetch('/companies', {
        method: 'POST',
        body: JSON.stringify({ name: comp.name, city: comp.city, taxNumber: comp.taxNumber })
      });
      await fetchCompanies();
      showToast(`Yeni firma sisteme tanımlandı: ${comp.name}`);
      // FE-805 AC: "parola tek seferlik gösterilmelidir" — ARCH-105'in
      // ürettiği geçici parola API yanıtında yalnızca BU çağrıda döner;
      // yeniden üretilemez, bu yüzden çağırana (sihirbaz) taşınıyor.
      const { ownerUsername, temporaryPassword, passwordExpiresAt } = response.data ?? {};
      if (ownerUsername && temporaryPassword && passwordExpiresAt) {
        return { ownerUsername, temporaryPassword, passwordExpiresAt } as TenantProvisioningResult;
      }
      return null;
    } catch (err: any) {
      showToast(`Firma eklenirken hata: ${err.message}`, 'error');
      return null;
    }
  };

  // Kayıtlı ESP32/debimetre cihazlarını Redis'teki gerçek son bağlantı
  // durumuyla birlikte getirir (bkz. GET /devices). Önceden hardwareDevices
  // her zaman boş diziydi — hiçbir fetch bağlı değildi.
  const fetchHardwareDevices = async () => {
    try {
      const response = await apiFetch('/devices');
      if (response.success && response.data) {
        setHardwareDevices(response.data.map(toHardwareDevice));
      }
    } catch (err: any) {
      showToast(`Cihazlar getirilirken hata: ${err.message}`, 'error');
    }
  };

  // FE-806: SystemHealthPage'in eskiden tamamen SABİT (uydurma "%99.98
  // uptime", "24/100 connection" vb.) olan verisini, OPS-1107'nin zaten var
  // olan Prometheus registry'sinden (GET /admin/system-metrics) gerçek bir
  // özetle değiştirir.
  const fetchSystemMetrics = async () => {
    try {
      const response = await apiFetch('/admin/system-metrics');
      if (response.success && response.data) {
        setSystemMetrics(response.data);
      }
    } catch (err: any) {
      showToast(`Sistem metrikleri getirilirken hata: ${err.message}`, 'error');
    }
  };

  return {
    fetchCompanies,
    toggleCompanyModule,
    updateCompanyStatus,
    addCompany,
    hardwareDevices,
    fetchHardwareDevices,
    systemMetrics,
    fetchSystemMetrics,
    selectedTenantForDetail,
    setSelectedTenantForDetail
  };
}
