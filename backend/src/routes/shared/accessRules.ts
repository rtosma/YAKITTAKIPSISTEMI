import { JwtUserPayload } from '../../services/tokenService';

/**
 * AUTH-201.4 AC: "SITE_MANAGER başka şantiyenin verisini sorgulayamamalıdır."
 * SUPER_ADMIN/COMPANY_OWNER için undefined döner (tüm şantiyeleri görürler);
 * SITE_MANAGER için kendi şantiyesine kısıtlar — istemcinin query/body'de
 * gönderdiği herhangi bir siteName'e değil, JWT'deki (giriş sırasında DB'den
 * okunan, sahtesi üretilemeyen) siteName'e göre.
 */
export function siteScopeFor(user: JwtUserPayload): string | undefined {
  return user.role === 'SITE_MANAGER' ? user.siteName : undefined;
}

// ── AUTH-207: TOTP tabanlı iki adımlı doğrulama (2FA) ───────────────────
export const REQUIRED_2FA_ROLES = new Set(['SUPER_ADMIN', 'COMPANY_OWNER']);
