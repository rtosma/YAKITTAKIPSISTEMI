import type { UserRole } from '../services/tokenService';
import type { Permission } from './permissions';

export interface RoleDef<R extends string> {
  label: string;
  permissions: readonly Permission[];
  inherits?: readonly R[];
}

/** platform: bizim çalışanımız, hiçbir müşteri firmaya bağlı değil (lisans/dondurma kapısı uygulanmaz).
 *  tenant:   bir müşteri firmanın kullanıcısı. */
export type RoleScope = 'platform' | 'tenant';

interface AppRoleDef extends RoleDef<UserRole> {
  scope: RoleScope;
  /** Girişte TOTP 2FA kurmak zorunlu mu? İzin değil, güvenlik politikası; KALITIMLA GEÇMEZ - her rol kendisi yazar. */
  requires2fa: boolean;
}

export const ROLE_DEFINITIONS = {
  PUMP_OPERATOR: {
    label: 'Pompa Operatörü',
    scope: 'tenant',
    requires2fa: false,
    permissions: [
       // ── Yakıt ───────────────────────────────────────────────
      'fuel.dispense',
      'manualDispense.request',
      'dispenseReports.view',
    ]
  },
  SITE_MANAGER: {
    label: 'Şantiye Yöneticisi',
    scope: 'tenant',
    requires2fa: false,
    inherits: ['PUMP_OPERATOR'],
    permissions: [
      'vehicles.manage',
      'drivers.manage',
      'driverScores.view',
      'driverPerformance.view',
      'driverPerformance.manage',
      'consumption.view',
      'maintenance.view',
      'maintenance.manage',
      'meters.view',
      'meters.manage',
      'compliance.view',
      'compliance.manage',
      'vehicleDocuments.view',
      'vehicleDocuments.manage',
      'fuelLimits.view',
      'fuelLimits.manage',
      // ── Yakıt ─────────────────────────────────────────────
      'manualDispense.view',
      'manualDispense.approve',
      'tanks.view',
      'tanks.manage',
      'stock.view',
      'intakes.view',
      'intakes.manage',
      'suppliers.view',
      'suppliers.manage',
      'reconciliation.view',
      'reconciliation.manage',
      'quotas.view',
      'quotas.manage',
      'fireRecords.view',
      'fireRecords.create',
      'fireRecords.approve',
      'crossSite.manage',
      // ── Cihazlar ──────────────────────────────────────────
      'deviceHealth.view',
      'rfidCards.view',
      'rfidCards.manage',
      // ── e-İrsaliye ────────────────────────────────────────
      'despatch.view',
      'despatch.transmit',
      'despatch.reject',
      'recipients.view',
      'recipients.manage',
      // ── Operasyon ─────────────────────────────────────────
      'inventory.view',
      'inventory.manage',
      'lab.view',
      'lab.manage',
      'personnel.view',
      'personnel.manage',
      'leave.view',
      'leave.request',
      'leave.reject',
      'siteEmergency.view',
      'siteEmergency.control',
      'leave.approveSite',
      // ── İzleme ────────────────────────────────────────────
      'alarms.view',
      'alarms.manage',
      'anomalies.view',
      'anomalies.manage',
      'workingHours.view',
      'workingHours.manage',
      // ── Kullanıcılar ve denetim ───────────────────────────
      'users.view',
      // ── Raporlar ──────────────────────────────────────────
      'reportSchedules.view',
      'reportSchedules.manage',
      'managementReports.view',
      'operationsReports.view',
      'financeReports.view',
      'dashboard.view',
      'pii.viewFull',
    ]
  },
  COMPANY_OWNER: {
    label: 'Firma Sahibi',
    scope: 'tenant',
    requires2fa: true,
    inherits: ['SITE_MANAGER'],
    permissions: [
      'driverScores.compute',
      'driverPerformance.compute',
      'driverPerformance.configure',
      'consumption.scan',
      'maintenance.scan',
      'meters.remind',
      'compliance.scan',
      'fuelLimits.approveIncrease',
      // ── Yakıt ─────────────────────────────────────────────
      'stock.scan',
      'budgets.view',
      'budgets.manage',
      'fuelCosts.view',
      'fuelCosts.manage',
      // ── Cihazlar ──────────────────────────────────────────
      // Donanım kaydı firma seviyesinde: sahadaki fiziksel cihazlar bir güvenlik
      // sınırıdır, günlük şantiye operasyonu değil (AUTH-202.3).
      'hardwareDevices.view',
      'hardwareDevices.manage',
      'hardwareDevices.rotateSecret',
      'hardwareDevices.claim',
      'calibration.view',
      'calibration.manage',
      'calibration.approve',
      'deviceHealth.compute',
      'failOpen.view',
      'failOpen.manage',
      'firmware.view',
      'firmware.rollout',
      // ── e-İrsaliye ────────────────────────────────────────
      'despatch.cancel',
      'despatch.sweep',
      // ── Operasyon ─────────────────────────────────────────
      'inventory.scan',
      'leave.approveCompany',
      'sites.manage',
      // ── İzleme ────────────────────────────────────────────
      'anomalies.scan',
      'anomalyReports.view',
      'anomalyReports.generate',
      'notifications.viewUsage',
      'notificationChannels.view',
      'notificationChannels.manage',
      // ── Kullanıcılar ve denetim ───────────────────────────
      'auditLogs.view',
      'users.manageSessions',
      // ── Raporlar ──────────────────────────────────────────
      'managementReports.list',
      'managementReports.generate',
      'auditReports.view',
      // ── Firma ayarları ve KVKK ────────────────────────────
      'retention.view',
      'retention.manage',
      'archives.view',
      'archives.manage',
      'usage.view',
      'usage.compute',
      'privacy.view',
      'privacy.manage',
      'privacy.fulfill',
      'reports.viewPii',
      // ── Arayüz panelleri ──────────────────────────────
      'companyPanel.access',
    ]
  },
  SUPER_ADMIN: {
    label: 'Süper Yönetici',
    scope: 'platform',
    requires2fa: true,
    inherits: ['COMPANY_OWNER'],
    permissions: [
      'companies.view',
      'companies.create',
      'companies.update',
      'modules.manage',
      'lifecycle.manage',
      'devices.viewAll',
      'system.view',
      'jobs.run',
      'firmware.artifacts',
      'users.resetTwoFactor'
    ]
  },
  DRIVER: { label: 'Şoför', scope: 'tenant', requires2fa: false, permissions: [] },
} satisfies Record<UserRole, AppRoleDef>;
