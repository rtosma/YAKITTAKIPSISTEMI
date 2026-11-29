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

/**
 * AUTH-202.3 — Cihaz Provisioning, Rotasyon ve Bloke Etme (kendi tenant'ı).
 * SUPER_ADMIN/COMPANY_OWNER dışındaki roller (SITE_MANAGER, PUMP_OPERATOR)
 * donanım kaydı yönetemez — bu, sahadaki fiziksel cihazların ait olduğu
 * güvenlik sınırıdır, günlük operasyon değil.
 */
export const HARDWARE_DEVICE_MANAGER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER'] as const;

export const DESPATCH_TRANSMISSION_VIEW_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;

export const MAINTENANCE_MANAGER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;

// ── AI-504: mesai dışı / kısa aralıklı mükerrer alım tespiti ────────────
export const ANOMALY_MANAGER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;

// ── AI-507: birleşik alarm yaşam döngüsü ───────────────────────────────
export const ALARM_MANAGER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;

// ── FUEL-408: tank dolum (alım irsaliyesi) girişi + stok artışı ──────────
// Dolum bir mali/stok kaydıdır ve tanker teslimatı şantiye sorumlusu
// gözetiminde tutanaklanır — PUMP_OPERATOR bilinçli olarak hariç.
export const INTAKE_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;
