import {
  Company,
  Vehicle,
  Driver,
  FuelTransaction,
  Tank,
  CrossSitePermission,
  HardwareDevice,
  HardwareLog,
  CompanyModule,
  UnmatchedRfidAlert,
  TenantProvisioningResult,
  SystemMetricsSnapshot,
  SiteProvisioningResult,
  SiteDetail,
  RfidBlacklistRecord,
  TenantHardwareDevice,
  DeviceClaimCode,
  StrappingUploadError,
  SiteEmergencyStatus,
  FuelQuota,
  QuotaBalance,
  QuotaExhaustedAlert,
  CrossSiteSettlementSummaryRow,
  DespatchAdviceStatus
} from '../types';
import type { Permission } from '../utils/permissions';

// Backend'in JWT payload'ında döndürdüğü GERÇEK yetki rolü (bkz.
// backend/src/services/tokenService.ts UserRole). FE-803: rota koruması ve
// UI element gizleme bu değere göre yapılır — asla görüntü metnine göre değil.
export type UserRole = 'SUPER_ADMIN' | 'COMPANY_OWNER' | 'SITE_MANAGER' | 'PUMP_OPERATOR' | 'DRIVER';

export type ToastType = 'success' | 'info' | 'warning' | 'error';

export interface ToastState {
  id: string;
  message: string;
  type: ToastType;
}

export type ShowToast = (message: string, type?: ToastType) => void;

export interface CurrentUser {
  username: string;
  companyName: string;
  role: UserRole;
  siteName?: string;
  mustChangePassword?: boolean;
  /** Backend'in rolden (kalıtımla) çözdüğü izinler. Eski oturumlarda yok -> hiçbir izin yok sayılır. */
  permissions?: Permission[];
}

export interface LoginResult {
  success: boolean;
  error?: string;
}

export type LicenseStatus = 'AKTİF' | 'ASKIDA' | 'DENEME';

export type NewCompany = Omit<
  Company,
  'id' | 'code' | 'sites' | 'totalFuelThisMonth' | 'activeVehiclesCount' | 'licenseExpiry' | 'licenseStatus' | 'modules' | 'lastActivityAt'
>;

export interface NewFuelQuota {
  vehiclePlate?: string;
  siteName?: string;
  periodType: FuelQuota['periodType'];
  limitLiters: number;
  carryoverPolicy: FuelQuota['carryoverPolicy'];
  validFrom?: string;
  validUntil?: string;
}

export interface AppContextType {
  // Auth & Permissions Mode State
  isAuthenticated: boolean;
  isSessionVerified: boolean;
  isManagerMode: boolean;
  currentUser: CurrentUser | null;
  loginCompany: (username: string, password: string) => Promise<LoginResult>;
  loginSiteOperator: (username: string, password: string) => Promise<LoginResult>;
  logoutCompany: () => void;
  // AUTH-204/FE-804: geçici parolayla giriş yapan kullanıcı parolasını
  // değiştirdiğinde çağrılır — /auth/change-password taze bir token çifti
  // (mustChangePassword: false) döner, bu fonksiyon onları saklayıp
  // currentUser'ı günceller ki route guard'ları paneli açsın.
  completePasswordChange: (accessToken: string, refreshToken: string) => void;

  // Current Customer Firm State (Default: ÇamSA Pelet)
  currentCompany: Company;
  selectedSiteFilter: string; // 'TÜMÜ' | 'Gebze Ana Şantiye' | 'Orman Şantiyesi' | 'Silivri Tesisleri'
  setSelectedSiteFilter: (site: string) => void;

  // Data lists
  companies: Company[];
  vehicles: Vehicle[];
  drivers: Driver[];
  tanks: Tank[];
  transactions: FuelTransaction[];
  crossSitePermissions: CrossSitePermission[];
  hardwareDevices: HardwareDevice[];
  hardwareLogs: HardwareLog[];
  systemMetrics: SystemMetricsSnapshot | null;
  fetchSystemMetrics: () => Promise<void>;

  // Refresh trigger for animations
  tankRefreshKey: number;
  triggerTankRefresh: () => Promise<void>;

  // Latency & Terminal Stream
  simulatedLatencyMs: number;
  setSimulatedLatencyMs: (ms: number) => void;
  isLogStreamActive: boolean;
  setIsLogStreamActive: (active: boolean) => void;

  // Actions
  toggleCompanyModule: (companyId: string, moduleKey: keyof CompanyModule) => Promise<void>;
  
  // Tank CRUD
  addTank: (tank: Omit<Tank, 'id'>) => void;
  updateTank: (id: string, updatedTank: Partial<Tank>) => void;
  deleteTank: (id: string) => void;

  // Vehicle CRUD
  addVehicle: (vehicle: Omit<Vehicle, 'id' | 'totalRefuelsCount'>) => Promise<void>;
  updateVehicle: (id: string, updatedVehicle: Partial<Vehicle>) => Promise<void>;
  deleteVehicle: (id: string) => Promise<void>;

  // FLEET-1402: pompada okutulan, sisteme kayıtlı OLMAYAN RFID kartları —
  // canlı Socket.io 'rfid:unmatched' olayından beslenir (bkz. backend
  // tenantDb.ts authorizeDispenseRequest CARD_UNKNOWN dalı).
  unmatchedRfidAlerts: UnmatchedRfidAlert[];
  dismissRfidAlert: (cardUid: string) => void;

  // FE-808: AUTH-210'un kayıp/blokaj/değiştirme akışı (bkz. types.ts
  // RfidBlacklistRecord yorumu) — önceden frontend'de hiç arayüzü yoktu.
  rfidDenylist: RfidBlacklistRecord[];
  reportRfidCardLost: (cardUid: string, status: 'LOST' | 'BLOCKED', reason?: string) => Promise<boolean>;
  unblockRfidCardByUid: (cardUid: string) => Promise<boolean>;
  replaceRfidCardByUid: (oldCardUid: string, newCardUid: string) => Promise<boolean>;

  // FE-809: tenant'ın KENDİ cihaz yönetimi (pompa-tank ilişkisi, provisioning/
  // claim akışı) — SUPER_ADMIN'in çapraz-tenant geliştirici paneli (FE-806)
  // İLE AYNI VERİ KAYNAĞI (hardware_devices/IOT-308) ama tenant'a kısıtlı.
  tenantHardwareDevices: TenantHardwareDevice[];
  fetchTenantHardwareDevices: () => Promise<void>;
  assignDeviceTank: (deviceId: string, tankName: string | null) => Promise<boolean>;
  deviceClaimCodes: DeviceClaimCode[];
  generateDeviceClaimCode: (siteName: string, deviceName: string, tankName?: string) => Promise<DeviceClaimCode | null>;
  // FE-809 AC: "Strapping table yüklemesi hata raporuyla birlikte
  // çalışmalıdır." Başarılıysa BOŞ dizi döner; satır bazlı hatalar varsa dolu.
  uploadTankStrappingTable: (tankId: string, csvContent: string) => Promise<StrappingUploadError[]>;

  // FE-811 AC: "Acil durdurma (pompa/şantiye bazında) ... onay gerektirmeli
  // ve audit'lenmelidir." Yeni bir komut mekanizması YOK — zaten var olan
  // cihaz bloke mekanizması (FLEET-1401) şantiye çapında toplu uygulanır.
  siteEmergencyStatus: SiteEmergencyStatus | null;
  fetchSiteEmergencyStatus: (siteName: string) => Promise<void>;
  emergencyStopSite: (siteName: string, reason: string) => Promise<boolean>;
  emergencyResumeSite: (siteName: string) => Promise<boolean>;

  // FE-810 Kapsam: "Kota tanımı/kullanım göstergeleri." FUEL-402.1'in zaten
  // tam olan /quotas backend'i (GENEL, cross_site_permissions'tan AYRI kota
  // sistemi) — önceden frontend'de hiç arayüzü yoktu.
  fuelQuotas: FuelQuota[];
  createFuelQuota: (data: NewFuelQuota) => Promise<boolean>;
  setFuelQuotaStatus: (quotaId: string, status: 'AKTİF' | 'PASİF') => Promise<void>;
  quotaBalances: Record<string, QuotaBalance>;
  fetchQuotaBalance: (quotaId: string) => Promise<void>;

  // FE-810 AC: "Kota tükendiğinde ekrana anlık uyarı düşmelidir (FUEL-402.2)."
  // Backend 'quota:exhausted' Socket.io olayından beslenir (bkz. types.ts
  // QuotaExhaustedAlert yorumu — GENEL fuel_quotas DEĞİL, çapraz şantiye
  // izninin kendi tükenmesi).
  quotaExhaustedAlerts: QuotaExhaustedAlert[];
  dismissQuotaExhaustedAlert: (permissionId: string | null, occurredAt: string) => void;

  // FE-810 Kapsam: "Mahsuplaşma özetine hızlı erişim (REP-715)." Tam bir
  // rapor merkezi YOK (henüz hiçbir rapor görüntüleyici sayfa yok) — bu
  // yüzden zaten var olan genel /reports/:reportId ucu (rep-715-mahsup)
  // doğrudan, küçük bir özet widget'ı için çağrılıyor.
  crossSiteSettlementSummary: CrossSiteSettlementSummaryRow[];

  // FE-801 AC: "Eski veri açıkça işaretlenmelidir." — Socket.io bağlantısı
  // canlı değilken (kopuk/yeniden bağlanıyor/sekme arka planda) ekranda
  // duran tank/pompa verisinin ARTIK KANITLANMIŞ-GÜNCEL olmadığını
  // sayfaların kendi başına türetebilmesi için.
  isSocketConnected: boolean;
  deviceOnlineStatus: Record<string, boolean>;

  // Driver CRUD
  addDriver: (driver: Omit<Driver, 'id' | 'totalFuelPumpedLiters'>) => Promise<boolean>;
  updateDriver: (id: string, updatedDriver: Partial<Driver>) => Promise<boolean>;
  deleteDriver: (id: string) => Promise<void>;

  // Transaction (İkmal) history
  addFuelTransaction: (tx: Omit<FuelTransaction, 'id' | 'timestamp'>) => Promise<void>;
  // FE-812 Kapsam: "Satır detayında ... e-İrsaliye durumu." Paylaşılan state
  // DEĞİL — satır detayı açıldığında on-demand çağrılır. Henüz üretilmemiş
  // bir e-İrsaliye için backend 404 döner, bu fonksiyon o durumda null döner
  // (hata toast'u GÖSTERMEZ — "henüz oluşturulmadı" normal bir durumdur).
  fetchTransactionDespatchStatus: (transactionId: string) => Promise<DespatchAdviceStatus | null>;

  // FE-815 Kapsam: "Canlı alarm bildirimi ... ve okunmamış sayacı." Backend
  // 'alarm:raised' olayı (bu PR'da eklendi, bkz. tenantDb.ts raiseAlarm) —
  // önceden HİÇ yayınlanmıyordu. Sayaç yalnızca "Bildirimler" sayfası
  // ziyaret edilince sıfırlanır (NotificationsPage.tsx mount effect'i).
  unreadAlarmCount: number;
  clearUnreadAlarmCount: () => void;

  // FE-817 — "Hiçbir ekranda boş beyaz sayfayla veya donmuş arayüzle
  // karşılaşılmamalı." Girişten sonraki ilk veri yüklemesinin (özellikle
  // /companies/me) durumu: önceden bu başarısız olunca `companies` state'i
  // sessizce `INITIAL_COMPANIES` mock'unda (bkz. mock.ts) KALIYOR ve
  // kullanıcıya gerçek firma verisi gibi gösteriliyordu — hiçbir hata
  // göstergesi yoktu (gerçek bulunan hata; bkz. commit mesajı).
  isLoadingInitialData: boolean;
  initialLoadError: string | null;
  retryInitialDataLoad: () => void;
  addHardwareLog: (log: Omit<HardwareLog, 'id' | 'timestamp'>) => void;
  clearHardwareLogs: () => void;
  toggleCrossSiteStatus: (id: string) => Promise<void>;
  addCrossSitePermission: (perm: Omit<CrossSitePermission, 'id' | 'usedLiters' | 'status'>) => Promise<void>;
  addCompany: (comp: NewCompany) => Promise<TenantProvisioningResult | null>;
  updateCompanyStatus: (companyId: string, status: LicenseStatus) => Promise<void>;

  // Toast
  toast: ToastState | null;
  showToast: ShowToast;

  // Selected Tenant for Admin Detail View
  selectedTenantForDetail: Company | null;
  setSelectedTenantForDetail: (company: Company | null) => void;

  // Pump Calibration Multiplier & EEPROM Persistence
  kFactor: number; // Pulse / Litre (Örn: 100.0)
  calibrationMultiplier: number;
  setCalibrationMultiplier: (val: number) => void;
  calculateCalibratedLiters: (rawAmount: number) => number;
  saveEEPROMCalibration: (newKFactor: number, newMultiplier: number) => void;

  // Real DB Sites
  sites: string[];
  siteDetails: SiteDetail[];
  addSite: (siteName: string, location?: string) => Promise<SiteProvisioningResult | null>;
  deleteSite: (siteName: string) => Promise<void>;
}
