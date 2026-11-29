export interface Site {
  id: string;
  name: string;
  location: string;
  activeTanksCount: number;
  activeVehiclesCount: number;
}

/** FE-807: AUTH-204'ün POST /sites yanıtındaki tek seferlik SITE_MANAGER kimlik bilgileri — yalnızca oluşturma anında döner, bir daha üretilemez. */
export interface SiteProvisioningResult {
  username: string;
  temporaryPassword: string;
  passwordExpiresAt: string;
}

/** FE-807: GET /sites/details — yalnızca `sites` tablosunda GERÇEKTEN kaydı olan şantiyelerin id/ad/konumu (bkz. Site tipiyle ilişkisi için tenantDb.ts getTenantSiteDetails yorumu). */
export interface SiteDetail {
  id: string;
  name: string;
  location: string;
}

export interface CompanyModule {
  aiAnomaly: boolean;       // AI Hırsızlık Tespiti
  eInvoice: boolean;        // e-İrsaliye Entegrasyonu
  smartWarehouse: boolean;  // Akıllı Ambar & Depo
  maintenanceTrack: boolean; // Bakım & Arıza Takibi
  driverScore: boolean;     // Şoför Performans Skoru
  crossSiteAuth: boolean;   // Çapraz Şantiye İkmal Yetkisi
}

/** FE-805: ARCH-105'in POST /companies yanıtındaki tek seferlik kimlik bilgileri — yalnızca oluşturma anında döner, bir daha üretilemez. */
export interface TenantProvisioningResult {
  ownerUsername: string;
  temporaryPassword: string;
  passwordExpiresAt: string;
}

export interface Company {
  id: string;
  name: string;
  code: string;
  taxNumber: string;
  city: string;
  licenseStatus: 'AKTİF' | 'ASKIDA' | 'DENEME';
  licenseExpiry: string;
  sites: Site[];
  modules: CompanyModule;
  activeVehiclesCount: number;
  totalFuelThisMonth: number; // Litres
  lastActivityAt: string | null; // FE-805: en son ikmal işleminin zamanı (ISO), hiç ikmal yoksa null
}

/** FE-811 AC: "Acil durdurma onay gerektirmeli ve audit'lenmelidir." */
export interface SiteEmergencyStatus {
  siteName: string;
  isStopped: boolean;
  blockedDeviceCount: number;
  totalDeviceCount: number;
}

/** FE-815 — alarm atama dropdown'u (GET /users, bu PR'da eklenen küçük bir uç). */
export interface TenantUser {
  id: string;
  username: string;
  role: string;
  siteName: string | null;
}
