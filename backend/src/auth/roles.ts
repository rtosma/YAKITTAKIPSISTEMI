import type { UserRole } from '../services/tokenService';
import type { Permission } from './permissions';

export interface RoleDef<R extends string> {
  label: string;
  permissions: readonly Permission[];
  inherits?: readonly R[];
}

export const ROLE_DEFINITIONS = {
  PUMP_OPERATOR: { label: 'Pompa Operatörü', permissions: [] },
  SITE_MANAGER: { label: 'Şantiye Yöneticisi', inherits: ['PUMP_OPERATOR'], permissions: [] },
  COMPANY_OWNER: { label: 'Firma Sahibi', inherits: ['SITE_MANAGER'], permissions: [] },
  SUPER_ADMIN: {
    label: 'Süper Yönetici',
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
  DRIVER: { label: 'Şoför', permissions: [] },
} satisfies Record<UserRole, RoleDef<UserRole>>;
