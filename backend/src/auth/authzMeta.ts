/**
 * Yetki middleware'lerinin "etiket" kaydı.
 *
 * Express route'unda yalnızca fonksiyonlar durur; hangisinin rol/izin
 * kontrolü yaptığı dışarıdan okunamaz. authorizeRoles / requirePermission
 * döndürdükleri middleware'i burada kayda geçirir; yetki matrisi snapshot'ı
 * (scripts/authzSnapshot.ts) bu kayıttan hangi rolün hangi uca erişebildiğini
 * hesaplar. Çalışma zamanı davranışını DEĞİŞTİRMEZ.
 */
import type { Permission } from './permissions';

export type AuthzMeta =
  | { kind: 'roles'; roles: readonly string[] }
  | { kind: 'permission'; permission: Permission };

const META = new WeakMap<Function, AuthzMeta>();

export function tagAuthz<F extends Function>(fn: F, meta: AuthzMeta): F {
  META.set(fn, meta);
  return fn;
}

export function authzMetaOf(fn: Function): AuthzMeta | undefined {
  return META.get(fn);
}