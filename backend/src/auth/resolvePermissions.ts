/**
 * Rol kalıtımını çözer: her rol için kendi izinleri ∪ ebeveynlerinin izinleri.
 * Tablo modül yüklenirken bir kez hesaplanır — tanımlarda döngü varsa backend açılmaz (fail fast).
 * Bilinmeyen rol (eski/elle değiştirilmiş JWT) hiç izin almaz: varsayılan yasak.
 */

import type { UserRole } from '../services/tokenService';
import type { Permission } from './permissions';
import { ROLE_DEFINITIONS, type RoleDef } from './roles';

export function resolveRoles<R extends string>(
  defs: Record<R, RoleDef<R>>
): ReadonlyMap<R, ReadonlySet<Permission>> {
  const resolved = new Map<R, Set<Permission>>();
  const visiting = new Set<R>();

  function visit(role: R, path: R[]): Set<Permission> {
    const cached = resolved.get(role);
    if (cached) return cached;

    if (visiting.has(role)) {
      throw new Error(`Rol kalıtımında döngü: ${path.join(' → ')}`);
    }

    if (!Object.hasOwn(defs, role)) {
      throw new Error(`Bilinmeyen rol: ${role} (yol: ${path.join(' → ')})`);
    }

    visiting.add(role);

    const def = defs[role];
    const permissions = new Set<Permission>(def.permissions);

    for (const parent of def.inherits ?? []) {
      for (const permission of visit(parent, [...path, parent])) {
        permissions.add(permission);
      }
    }

    visiting.delete(role);
    resolved.set(role, permissions);
    return permissions;
  }

  for (const role of Object.keys(defs) as R[]) visit(role, [role]);
  return resolved;
}

const ROLE_PERMISSIONS = resolveRoles<UserRole>(ROLE_DEFINITIONS);
const NO_PERMISSIONS: ReadonlySet<Permission> = new Set();

export function permissionsOf(role: string): ReadonlySet<Permission> {
  if (!Object.hasOwn(ROLE_DEFINITIONS, role)) {
    return NO_PERMISSIONS;
  }
  return ROLE_PERMISSIONS.get(role as UserRole) ?? NO_PERMISSIONS;
}

export function hasPermission(role: string, permission: Permission): boolean {
  return permissionsOf(role).has(permission);
}

/** Platform rolü mü? (lisans/dondurma kapısından muaf). Bilinmeyen rol → false: kapı uygulanır. */
export function isPlatformRole(role: string): boolean {
  if (!Object.hasOwn(ROLE_DEFINITIONS, role)) return false;
  return ROLE_DEFINITIONS[role as UserRole].scope === 'platform';
}

/**
 * Rol girişte 2FA kurmak zorunda mı? Rol özelliğidir, izin değil; kalıtımla geçmez.
 * Bilinmeyen rol -> false (bugünkü davranış). Zorunluluğun uygulanıp uygulanmayacağını ayrıca config.TOTP_ENFORCED belirler.
 */
export function requiresTwoFactor(role: string): boolean {
  if (!Object.hasOwn(ROLE_DEFINITIONS, role)) return false;
  return ROLE_DEFINITIONS[role as UserRole].requires2fa;
}

/** API cevapları için: rolün çözülmüş izinleri, sıralı dizi (Set JSON'a çevrilemez). */
export function permissionListOf(role: string): Permission[] {
  return [...permissionsOf(role)].sort();
}
