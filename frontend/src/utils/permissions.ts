import type { Permission } from '../../../backend/src/auth/permissions';

export type { Permission };

/**
 * Arayüzün yetki kararları: "bu butonu göster mi, bu panele girebilir mi?"
 *
 * Burada ROL LİSTESİ YOKTUR. Hangi rolün hangi izne sahip olduğu yalnızca
 * backend/src/auth/roles.ts'te yazar; kullanıcının çözülmüş izinleri login
 * yanıtıyla gelir (currentUser.permissions). Arayüz yalnızca "bu izin var mı?"
 * diye sorar:
 *  - Yetkisiz butonlar DOM'a hiç basılmaz (disabled edilmez — tamamen kaldırılır).
 *  - Yetkisiz rotaya doğrudan URL ile gidilirse /403'e yönlenir (PermissionRoute).
 *
 * Asıl güvenlik sınırı backend'dir (her uç izni ayrıca doğrular); buradaki
 * kontroller yalnızca kullanıcının yapamayacağı bir işlemi görüp 403 almaması
 * içindir. FE ile backend'in aynı izni sorduğunu permissions.test.ts doğrular.
 */
/** Kullanıcının izin listesinde bu izin var mı? (liste yoksa — eski oturum — her zaman false). */
export function permissionGranted(granted: readonly string[] | undefined, permission: Permission): boolean {
  return !!granted && granted.includes(permission);
}

/**
 * Panel → giriş izni. Panel bir uç değil, bir arayüz bölgesi; yine de her biri
 * backend'deki bir izne bağlıdır ki "kim hangi panele girer" kararı da
 * roles.ts'ten gelsin (rol adı karşılaştırması yok).
 */
export const PANELS = {
  /** `/admin`: panel GET /companies ile açılır. */
  ADMIN: 'companies.view',
  /** `/panel`: firma yönetim paneli. Hiçbir uç bu izni istemez; yalnızca arayüz kapısıdır. */
  COMPANY: 'companyPanel.access',
  /** `/santiye-panel`: saha operatör paneli; ana işlemi POST /dispense. */
  SITE: 'fuel.dispense',
} as const satisfies Record<string, Permission>;

export type PanelKey = keyof typeof PANELS;

/** Sıra önemli: birden fazla panele girebilen kullanıcı (ör. SA) ilk eşleşen panele gider. */
const HOME_ORDER: ReadonlyArray<readonly [PanelKey, string]> = [
  ['ADMIN', '/admin'],
  ['COMPANY', '/panel'],
  ['SITE', '/santiye-panel'],
];

/**
 * Kullanıcının "ana sayfası": yanlış panele düşen ya da 403 alan kullanıcıyı
 * girebildiği bir yere geri göndermek için (yönlendirme döngüsünü önler).
 */
export function homePathFor(granted: readonly string[] | undefined): string {
  for (const [panel, path] of HOME_ORDER) {
    if (permissionGranted(granted, PANELS[panel])) return path;
  }
  return '/';
}
