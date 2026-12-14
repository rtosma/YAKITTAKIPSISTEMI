/**
 * Tenant veri erişiminin tek giriş noktası. Uygulama db/tenant/<alan>/ altındadır (platform,
 * operations, fleet, fuel, devices, despatch, monitoring); bu dosya yalnızca dışa açık
 * işlevleri ve tipleri yeniden dışa aktarır. Modüllerin kendi aralarında paylaştığı iç
 * yardımcılar bilerek buradan AÇILMAZ.
 *
 * Her işlev withTenant() içinde çalışır (RLS); tenant'sız sorgu db/adminDb.ts'e aittir.
 */

// despatch
export {
  getDespatchAdviceStatus,
  rejectDespatchAdvice,
  cancelDespatchAdvice,
  resubmitDespatchAdvice
} from './tenant/despatch/despatchDispositions';
export type { DespatchAdviceStatusRecord, DespatchAdviceResubmission } from './tenant/despatch/despatchDispositions';
export { prepareDespatchAdvice } from './tenant/despatch/despatchDocuments';
export type { DespatchAdvicePreparation } from './tenant/despatch/despatchDocuments';
export {
  enqueueDespatchAdviceTransmission,
  getDespatchAdviceTransmissions,
  getDespatchAdviceTransmission,
  getDespatchIntegratorCircuitStatus,
  runDespatchAdviceTransmissionSweepForCurrentTenant,
  runDespatchAdviceStatusPollForCurrentTenant,
  runDespatchAdviceStuckDetectionForCurrentTenant,
  bulkResendFailedDespatchAdviceTransmissions
} from './tenant/despatch/despatchTransmissions';
export type {
  DespatchAdviceTransmissionRecord,
  DespatchIntegratorCircuitStatus
} from './tenant/despatch/despatchTransmissions';
export {
  upsertRecipientTaxpayer,
  getRecipientTaxpayers,
  getRecipientTaxpayer,
  refreshRecipientObligation
} from './tenant/despatch/recipients';
export type { RecipientTaxpayerRecord } from './tenant/despatch/recipients';

// devices
export {
  requestKFactorCalibration,
  approveKFactorCalibration,
  markCalibrationSent,
  recordCalibrationAck,
  recordCalibrationNack,
  getCalibrationHistory,
  rollbackKFactorCalibration,
  recordCalibrationTestIntake,
  getCalibrationTestIntakes
} from './tenant/devices/calibration';
export type { CalibrationCommandRecord, CalibrationTestIntakeRecord } from './tenant/devices/calibration';
export { createDeviceClaimCode, getTenantClaimCodes } from './tenant/devices/deviceClaims';
export type { DeviceClaimCodeRecord } from './tenant/devices/deviceClaims';
export {
  recordDevicePresenceEvent,
  updateDeviceTelemetrySnapshot,
  computeDeviceHealthScores,
  runDeviceHealthScoreSweepForCurrentTenant,
  getDeviceHealthScores,
  getDeviceHealthScoreHistory,
  getDeviceOnlineSla,
  getDeviceFirmwareInventory
} from './tenant/devices/deviceHealth';
export type {
  DeviceHealthScoreDetail,
  DeviceHealthScoreRecord,
  DeviceHealthScoreComputeResult,
  DeviceOnlineSlaResult,
  DeviceFirmwareInventoryRow
} from './tenant/devices/deviceHealth';
export {
  setFailOpenPolicy,
  getFailOpenPolicies,
  getEffectiveFailOpenPolicy,
  recordFailOpenPolicyDelivery,
  getFailOpenPolicyDeploymentStatus,
  getOfflineDispenseRatioAlerts
} from './tenant/devices/failOpenPolicies';
export type { FailOpenPolicyRecord } from './tenant/devices/failOpenPolicies';
export {
  createFirmwareRollout,
  advanceFirmwareRolloutState,
  recordRolloutCommandResult,
  recordRolloutDeviceRollback,
  recordDeviceFirmwareReport,
  haltFirmwareRollout,
  getRunningFirmwareRolloutIds,
  getFirmwareRollouts,
  getFirmwareRollout
} from './tenant/devices/firmwareRollouts';
export type { FirmwareRolloutRecord, FirmwareRolloutDeviceRecord, RolloutAdvance } from './tenant/devices/firmwareRollouts';
export {
  getTenantHardwareDevices,
  createHardwareDevice,
  rotateHardwareDeviceSecret,
  blockHardwareDevice,
  unblockHardwareDevice,
  relocateHardwareDevice
} from './tenant/devices/hardwareDevices';
export type { TenantHardwareDeviceRecord } from './tenant/devices/hardwareDevices';
export {
  blockRfidCard,
  unblockRfidCard,
  replaceRfidCard,
  getRfidDenylist,
  cardDeniedWithClient,
  getRfidDenylistForDevice,
  getRfidWhitelistForDevice,
  recordRfidDenylistPull,
  getRfidDenylistDeploymentStatus
} from './tenant/devices/rfidCards';
export type { RfidBlacklistRecord, DeviceWhitelistEntry } from './tenant/devices/rfidCards';

// fleet
export { getVehicleConsumptionAnomaly, scanConsumptionAnomalies } from './tenant/fleet/consumptionAnomalies';
export type { VehicleConsumptionAnomalyResult } from './tenant/fleet/consumptionAnomalies';
export {
  DRIVER_SCORE_WEIGHTS,
  computeDriverBehaviorScores,
  runDriverBehaviorScoreSweepForCurrentTenant,
  getDriverBehaviorScores,
  getDriverBehaviorScoreHistory
} from './tenant/fleet/driverScores';
export type {
  DriverBehaviorScoreDetail,
  DriverBehaviorScoreRecord,
  DriverBehaviorScoreComputeResult
} from './tenant/fleet/driverScores';
export {
  getDriverScoreSettings,
  upsertDriverScoreSettings,
  listVehicleBaselines,
  upsertVehicleBaseline,
  deleteVehicleBaseline,
  listIdleEvents,
  recordIdleEvent,
  deleteIdleEvent,
  computeDriverMonthlyPerformance,
  getDriverMonthlyLeaderboard,
  getDriverPerformanceHistory,
  updatePerformancePeriodStatus,
  runDriverPerformanceSweepForCurrentTenant
} from './tenant/fleet/driverPerformance';
export type {
  VehicleBaselineRecord,
  IdleEventRecord,
  DriverMonthlyScoreRow,
  PerformancePeriodStatusRecord,
  DriverPerformanceLeaderboardResponse,
  DriverPerformanceHistoryResponse
} from './tenant/fleet/driverPerformance';
export { getTenantDrivers, createDriver, updateDriver, deleteDriver } from './tenant/fleet/drivers';
export type { DriverRecord } from './tenant/fleet/drivers';
export {
  getFleetConsumptionReport,
  getFleetConsumptionComparison,
  getFleetConsumptionTrend
} from './tenant/fleet/fuelConsumption';
export type {
  VehicleConsumptionResult,
  ConsumptionGroupStat,
  ConsumptionTrendPoint
} from './tenant/fleet/fuelConsumption';
export {
  createVehicleMaintenanceRecord,
  getVehicleMaintenanceRecords,
  getVehicleMaintenanceRecord,
  getMaintenanceConsumptionImpact,
  getVehicleTotalCostOfOwnership,
  getUpcomingMaintenanceReminders,
  runMaintenanceReminderSweepForCurrentTenant
} from './tenant/fleet/maintenance';
export type {
  VehicleMaintenanceRecord,
  MaintenanceConsumptionImpact,
  VehicleCostOfOwnership,
  MaintenanceReminder
} from './tenant/fleet/maintenance';
export {
  recordMeterReading,
  recordMeterReadingsBulk,
  getVehicleMeterReadings,
  getMissingMeterReadings,
  remindMissingMeterReadings
} from './tenant/fleet/meterReadings';
export type {
  MeterReadingRecord,
  RecordMeterReadingInput,
  BulkMeterItem,
  BulkMeterResultRow
} from './tenant/fleet/meterReadings';
export {
  addVehicleComplianceDeadline,
  getVehicleComplianceDeadlines,
  getCurrentVehicleComplianceDeadlines,
  registerVehicleTire,
  getVehicleTires,
  recordTireTreadDepth,
  getVehicleTireStatus,
  getFleetComplianceDashboard,
  runFleetComplianceSweepForCurrentTenant
} from './tenant/fleet/vehicleCompliance';
export type {
  VehicleComplianceDeadlineRecord,
  VehicleTireRecord,
  VehicleTireStatus,
  FleetComplianceDashboardItem
} from './tenant/fleet/vehicleCompliance';
export {
  setVehicleFuelLimit,
  getVehicleFuelLimitBalance,
  approveTemporaryFuelLimitIncrease
} from './tenant/fleet/vehicleFuelLimits';
export type { VehicleFuelLimitRecord, VehicleFuelLimitBalance } from './tenant/fleet/vehicleFuelLimits';
export {
  getTenantVehicles,
  getVehicleSiteAssignmentHistory,
  createVehicle,
  updateVehicle,
  deleteVehicle
} from './tenant/fleet/vehicles';
export type { VehicleRecord, VehicleSiteAssignmentRecord } from './tenant/fleet/vehicles';

// fuel
export {
  getTenantCrossSitePermissions,
  createCrossSitePermission,
  updateCrossSitePermissionStatus
} from './tenant/fuel/crossSitePermissions';
export type { CrossSitePermissionRecord } from './tenant/fuel/crossSitePermissions';
export {
  authorizeDispenseRequest,
  findTransactionByIdempotencyKey,
  finalizeDispenseSession
} from './tenant/fuel/dispenseSessions';
export type { DispenseAuthResult, FinalizeDispenseInput } from './tenant/fuel/dispenseSessions';
export {
  createFireRecord,
  getFireRecords,
  approveFireRecord,
  rejectFireRecord,
  getFireRecordSiteComparison
} from './tenant/fuel/fireRecords';
export type {
  FireRecordRecord,
  FireRecordApprovalResult,
  FireRecordSiteComparisonRow
} from './tenant/fuel/fireRecords';
export { recordFuelIntake, getFuelIntakes, getFuelIntake } from './tenant/fuel/fuelIntakes';
export type { FuelIntakeRecord, FuelIntakeResult } from './tenant/fuel/fuelIntakes';
export { setHardwareDeviceTank, getFuelStockSummary } from './tenant/fuel/fuelStock';
export type { FuelStockByType } from './tenant/fuel/fuelStock';
export {
  createManualDispenseRequest,
  getManualDispenseRequests,
  getManualDispenseRequest,
  approveManualDispenseRequest,
  rejectManualDispenseRequest,
  getManualDispenseRatio
} from './tenant/fuel/manualDispense';
export type {
  ManualDispenseRequestRecord,
  ManualDispenseApprovalResult,
  ManualDispenseRatioRow
} from './tenant/fuel/manualDispense';
export { syncOfflineDispenseBatch } from './tenant/fuel/offlineSync';
export type { SyncBatchRecordInput, SyncBatchRecordResult } from './tenant/fuel/offlineSync';
export {
  createFuelQuota,
  getFuelQuotas,
  getFuelQuota,
  updateFuelQuota,
  getQuotaBalance,
  getQuotaHistory,
  resetDueQuotasForCurrentTenant
} from './tenant/fuel/quotas';
export type { FuelQuotaRecord, QuotaBalance } from './tenant/fuel/quotas';
export {
  computeStockReconciliation,
  getStockReconciliations,
  getStockReconciliation,
  runDailyStockReconciliationForCurrentTenant
} from './tenant/fuel/stockReconciliation';
export type {
  ReconciliationPeriodType,
  StockReconciliationRecord,
  StockReconciliationResult
} from './tenant/fuel/stockReconciliation';
export {
  createSupplier,
  updateSupplier,
  getSuppliers,
  getSupplier,
  createFuelPurchaseWaybill,
  getFuelPurchaseWaybill,
  getSupplierPurchaseHistory
} from './tenant/fuel/suppliers';
export type { SupplierRecord, FuelPurchaseWaybillRecord } from './tenant/fuel/suppliers';
export {
  getTankNameById,
  setTankStrappingTable,
  getTankStrappingTableHistory,
  getEffectiveTankVolumeModel,
  computeTankVolume
} from './tenant/fuel/tankVolume';
export type { TankVolumeModel, StrappingTableVersionRecord, TankVolumeComputation } from './tenant/fuel/tankVolume';
export {
  getTenantTanks,
  createTank,
  updateTank,
  deleteTank,
  getTankStockForecasts,
  runTankStockAlertSweepForCurrentTenant
} from './tenant/fuel/tanks';
export type { TankRecord, TankStockForecast } from './tenant/fuel/tanks';
export {
  getTenantTransactionsPaginated,
  getTransactionExportAggregate,
  streamTenantTransactionsForExport,
  createTransaction
} from './tenant/fuel/transactions';
export type {
  TransactionRecord,
  TransactionFilters,
  PaginatedTransactions,
  TransactionExportAggregate
} from './tenant/fuel/transactions';

// monitoring
export {
  ALARM_ESCALATION_CHAINS,
  raiseAlarm,
  raiseAlarmForCurrentTenant,
  getAlarms,
  getAlarm,
  updateAlarm,
  snoozeAlarm,
  getFalsePositiveFeedback,
  runAlarmEscalationForCurrentTenant
} from './tenant/monitoring/alarms';
export type {
  AlarmCategory,
  AlarmSeverity,
  AlarmStatus,
  AlarmEscalationStep,
  AlarmSpec,
  RaiseAlarmResult,
  AlarmRecord,
  EscalatedAlarmResult
} from './tenant/monitoring/alarms';
export {
  runAnomalyDetectionForCurrentTenant,
  getAnomalyFlags,
  getAnomalyFlag,
  reviewAnomalyFlag
} from './tenant/monitoring/anomalies';
export type { AnomalyFlagRecord, AnomalyScanResult } from './tenant/monitoring/anomalies';
export {
  aggregateVehicleConsumption,
  saveConsumptionAnomalyReport,
  getConsumptionAnomalyReports
} from './tenant/monitoring/consumptionReports';
export type { VehicleConsumptionStat, ConsumptionAnomalyReportRecord } from './tenant/monitoring/consumptionReports';
export {
  getUserEmailTarget,
  markUserEmailBounced,
  getUserPhoneTarget,
  checkAndIncrementSmsUsage,
  getSmsMonthlyUsageForCurrentTenant,
  upsertTenantNotificationChannels,
  getTenantNotificationChannels,
  getTelegramTargetForCurrentTenant,
  getWebhookTargetForCurrentTenant,
  recordWebhookFailure,
  recordWebhookSuccess
} from './tenant/monitoring/notificationChannels';
export type {
  UserEmailTarget,
  SmsUsageCheckResult,
  TenantNotificationChannelsRecord,
  DecryptedTelegramTarget,
  DecryptedWebhookTarget
} from './tenant/monitoring/notificationChannels';
export {
  getUserNotificationPreference,
  setUserNotificationPreference,
  getUserNotificationPreferencesForCurrentUser,
  createUserNotificationMute,
  isUserNotificationMuted,
  getActiveUserNotificationMutes
} from './tenant/monitoring/notificationPreferences';
export type {
  UserNotificationPreferenceRecord,
  UserNotificationMuteRecord
} from './tenant/monitoring/notificationPreferences';
export {
  createNotificationForCurrentTenant,
  markNotificationDelivered,
  markNotificationFailed,
  getFailedNotificationsForCurrentTenant,
  getNotifications,
  markNotificationRead
} from './tenant/monitoring/notifications';
export type { NotificationRecord } from './tenant/monitoring/notifications';

// operations
export {
  createInventoryItem,
  getInventoryItems,
  getInventoryItem,
  recordInventoryMovement,
  recordInventoryCount,
  getInventoryMovements,
  getCriticalStockItems,
  runInventoryCriticalStockSweepForCurrentTenant
} from './tenant/operations/inventory';
export type { InventoryItemRecord, InventoryMovementRecord } from './tenant/operations/inventory';
export {
  createLabSample,
  getLabSamples,
  getLabSample,
  cancelLabSample,
  recordLabTestResult,
  getLabTestResults,
  getNonConformingLabResults
} from './tenant/operations/lab';
export type { LabSampleRecord, LabTestResultRecord } from './tenant/operations/lab';
export { emergencyStopSite, getSiteEmergencyStatus, emergencyResumeSite } from './tenant/operations/siteEmergency';
export {
  getTenantSites,
  getTenantSiteDetails,
  createSiteWithManager,
  deleteTenantSite,
  setSiteWorkingHours,
  getSiteWorkingHours
} from './tenant/operations/sites';
export type { SiteRecord, TenantSiteDetail, ProvisionedSite, SiteWorkingHoursRecord } from './tenant/operations/sites';

// platform
export { changeOwnPassword, auditSessionRevocation } from './tenant/platform/account';
export { getAuditLogs } from './tenant/platform/auditLogs';
export type { AuditLogRecord } from './tenant/platform/auditLogs';
export { getTenantCompanyProfile, isTenantModuleEnabled } from './tenant/platform/companies';
export type { CompanySiteProfile, CompanyProfile } from './tenant/platform/companies';
export { getTenantUsers } from './tenant/platform/users';
export type { TenantUserRecord } from './tenant/platform/users';
