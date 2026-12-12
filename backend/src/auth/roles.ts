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
}

export const ROLE_DEFINITIONS = {
  PUMP_OPERATOR: {
    label: 'Pompa Operatörü',
    scope: 'tenant',
    permissions: [
       // ── Yakıt ───────────────────────────────────────────────
      'fuel.dispense',
      'manualDispense.request'
    ]
  },
  SITE_MANAGER: {
    label: 'Şantiye Yöneticisi',
    scope: 'tenant',
    inherits: ['PUMP_OPERATOR'],
    permissions: [
      'vehicles.manage',
      'drivers.manage',
      'driverScores.view',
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
    ]
  },
  COMPANY_OWNER: {
    label: 'Firma Sahibi',
    scope: 'tenant',
    inherits: ['SITE_MANAGER'],
    permissions: [
      'driverScores.compute',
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
    ]
  },
  SUPER_ADMIN: {
    label: 'Süper Yönetici',
    scope: 'platform',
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
  DRIVER: { label: 'Şoför', scope: 'tenant', permissions: [] },
} satisfies Record<UserRole, AppRoleDef>;
