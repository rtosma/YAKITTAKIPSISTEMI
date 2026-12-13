import type { UserRole } from '../services/tokenService';
import { hasPermission } from '../auth/resolvePermissions';

/**
 * COMP-606 (#132) — kişisel veri erişim/maskeleme kuralları (izin bazlı) — TEK geçiş noktası.
 *
 * KAPSAM UYARLAMASI: ticket "NestJS interceptor (maskeleme)" öneriyor; bu kod tabanı Express (bkz. REP-720 piiMask.ts ile
 * aynı gerekçe). Bunun yerine bu modül, yanıtı üreten route'ların çağırdığı saf fonksiyonlar sunar; maskeleme kuralı
 * tek yerde durur ve birim testlenir.
 *
 * POLİTİKA: TC Kimlik No ve telefonu TAM görmek `pii.viewFull` iznine bağlıdır (roles.ts'te SITE_MANAGER'a
 * verilir, üst roller kalıtımla alır). İzni olmayan HER rol — PUMP_OPERATOR, DRIVER, bilinmeyen/eski JWT rolü
 * (fail-closed: permissionsOf boş küme döner) — maskelenmiş görür.
 */

export function canViewFullPii(role: UserRole | string | undefined): boolean {
  return !!role && hasPermission(role, 'pii.viewFull');
}

/** 12345678901 → 123******01 (FLEET-1403'ten beri değişmeyen biçim). */
export function maskTcNo(tcNo: string | null | undefined): string | null | undefined {
  if (!tcNo || tcNo.length !== 11) return tcNo;
  return `${tcNo.slice(0, 3)}******${tcNo.slice(9)}`;
}

/** Son 2 hane hariç hepsi maskelenir: "0532 111 22 33" → "**********33" (rakam/işaret ayırt etmeksizin, uzunluk korunur). */
export function maskPhone(phone: string | null | undefined): string | null | undefined {
  if (!phone) return phone;
  const chars = Array.from(phone);
  if (chars.length <= 2) return '*'.repeat(chars.length);
  return '*'.repeat(chars.length - 2) + chars.slice(-2).join('');
}

/** ahmet@firma.com → a***@firma.com */
export function maskEmail(email: string | null | undefined): string | null | undefined {
  if (!email) return email;
  const at = email.indexOf('@');
  if (at <= 0) return '***';
  return `${email[0]}***${email.slice(at)}`;
}

/** Şoför kaydının yanıt kopyasını rolüne göre maskeler (girdiyi değiştirmez). */
export function maskDriverForRole<T extends { tc_no?: string | null; phone?: string | null }>(driver: T, role: UserRole | string | undefined): T {
  if (canViewFullPii(role)) return driver;
  return { ...driver, tc_no: maskTcNo(driver.tc_no) as any, phone: maskPhone(driver.phone) as any };
}

export function maskPersonnelForRole<T extends { tcNo?: string | null }>(person: T, role: UserRole | string | undefined): T {
  if (canViewFullPii(role)) return person;
  return { ...person, tcNo: maskTcNo(person.tcNo) as any };
}
