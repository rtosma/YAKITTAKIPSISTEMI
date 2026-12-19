/**
 * Yetki middleware'lerinin "etiket" kaydı.
 *
 * Express route'unda yalnızca fonksiyonlar durur; hangisinin izin kontrolü
 * yaptığı dışarıdan okunamaz. requirePermission döndürdüğü middleware'i
 * burada kayda geçirir; yetki matrisi snapshot'ı (scripts/authzSnapshot.ts)
 * bu kayıttan hangi rolün hangi uca erişebildiğini hesaplar. Çalışma zamanı
 * davranışını DEĞİŞTİRMEZ.
 *
 * Tek tür vardır: izin. Rol listesiyle korunan uç kavramı bilinçli olarak
 * yoktur. Rol → izin eşlemesi yalnızca roles.ts'tedir.
 */
import type { Permission } from './permissions';

export type AuthzMeta = { kind: 'permission'; permission: Permission };

const META = new WeakMap<Function, AuthzMeta>();

export function tagAuthz<F extends Function>(fn: F, meta: AuthzMeta): F {
  META.set(fn, meta);
  return fn;
}

export function authzMetaOf(fn: Function): AuthzMeta | undefined {
  return META.get(fn);
}