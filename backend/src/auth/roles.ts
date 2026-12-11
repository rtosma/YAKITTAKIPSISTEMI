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
  PUMP_OPERATOR: { label: 'Pompa Operatörü', scope: 'tenant', permissions: [] },
  SITE_MANAGER: { label: 'Şantiye Yöneticisi', scope: 'tenant', inherits: ['PUMP_OPERATOR'], permissions: [] },
  COMPANY_OWNER: { label: 'Firma Sahibi', scope: 'tenant', inherits: ['SITE_MANAGER'], permissions: [] },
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
