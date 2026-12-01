/**
 * Platform (SUPER_ADMIN) ve tenant bağlamı ÖNCESİ veri erişiminin giriş noktası: RLS'siz,
 * kasıtlı çapraz-tenant sorgular db/admin/ altındadır. Tenant verisi için db/tenantDb.ts.
 */
export { getBusinessMetricsSnapshot } from './admin/businessMetrics';
export type { BusinessMetricsSnapshot } from './admin/businessMetrics';
export { sweepTimedOutCalibrations } from './admin/calibrations';
export { getAllCompanies, createCompanyWithOwner, updateCompanyAdmin } from './admin/companies';
export type { AdminCompanySite, AdminCompanyProfile, ProvisionedCompany, CompanyModuleAddon } from './admin/companies';
export {
  getCompanyModuleAddons,
  addCompanyModuleAddon,
  removeCompanyModuleAddon,
  reapplyPackageDefaults
} from './admin/companyModules';
export type { PackageReapplyResult } from './admin/companyModules';
export {
  getArchiveSettings,
  updateArchiveSettings,
  touchArchiveLastGenerated,
  getFuelCostSettings,
  updateFuelCostMethod,
  listCompaniesDueForPeriodicArchive,
  sweepExpiredArchives
} from './admin/companySettings';
export type { ArchiveSettings, FuelCostSettings } from './admin/companySettings';
export { createFirmwareArtifact, getFirmwareArtifacts, getFirmwareArtifact, getTenantIdsWithRunningRollouts } from './admin/firmwareArtifacts';
export type { FirmwareArtifactRecord } from './admin/firmwareArtifacts';
export {
  getHardwareDeviceByDeviceId,
  recordHardwareClockDrift,
  getAllHardwareDevices,
  redeemDeviceClaimCode,
  seedLegacyHardwareDevicesIfMissing
} from './admin/hardwareDevices';
export type { HardwareDeviceRecord, AdminHardwareDeviceSummary } from './admin/hardwareDevices';
export {
  getCompanyLicenseSnapshot,
  PACKAGE_LIMITS,
  getCompanyPackageUsage,
  isPackageLimitReached,
  getCompaniesNearingExpiry
} from './admin/licenses';
export type {
  CompanyLicenseSnapshot,
  PackageLimits,
  PackageUsage,
  PackageLimitResource,
  ExpiringCompany
} from './admin/licenses';
export { PACKAGE_TIERS, PACKAGE_MODULE_DEFAULTS, MODULE_NAMES, getModuleCatalog } from './admin/packages';
export type { PackageTier, ModuleCatalogEntry } from './admin/packages';
export {
  getTenantLifecycleStatus,
  freezeCompany,
  unfreezeCompany,
  scheduleTenantDeletion,
  cancelTenantDeletion,
  approveTenantDeletion,
  exportTenantDataEncrypted
} from './admin/tenantLifecycle';
export type { TenantLifecycleStatus, DeletionApprovalResult } from './admin/tenantLifecycle';
export {
  getAllTenantIdsWithAiAnomalyEnabled,
  getAllTenantIdsWithModuleEnabled,
  isModuleEnabledForTenantCached,
  getAllTenantIds
} from './admin/tenantModules';
export {
  findUserForPasswordReset,
  updateUserPasswordHash,
  getUserAuthById,
  getUserTotp,
  saveUserTotpSecret,
  enableUserTotp,
  deleteUserTotp,
  setTotpRecoveryHashes,
  touchTotpLastUsed,
  insertAuthAuditLog
} from './admin/userAuth';
export type { AuthUserLite, UserAuthRow, UserTotpRow } from './admin/userAuth';
