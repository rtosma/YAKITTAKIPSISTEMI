import crypto from 'crypto';
import { config } from '../config/env';
import { openAesGcm, sealAesGcm } from './aesGcm';

/**
 * AUTH-202.3 — cihaz secret'larının veritabanında düz metin saklanmaması
 * için AES-256-GCM ile simetrik şifreleme (bkz. aesGcm.ts). password_hash gibi
 * Argon2id (tek yönlü) KULLANILAMAZ: hardwareAuthMiddleware her istekte HMAC'ı
 * doğrulamak için secret'ın kendisini (düz metin) yeniden elde edebilmeli —
 * bu yüzden geri döndürülebilir bir şifreleme, HW_SECRET_ENCRYPTION_KEY
 * pepper'ıyla.
 */
export function encryptDeviceSecret(plaintextSecret: string): string {
  return sealAesGcm(plaintextSecret, config.HW_SECRET_ENCRYPTION_KEY).toString('base64');
}

export function decryptDeviceSecret(encrypted: string): string {
  return openAesGcm(Buffer.from(encrypted, 'base64'), config.HW_SECRET_ENCRYPTION_KEY);
}

/** AC: "256-bit rastgele secret üretimi" — hex-encoded, HMAC anahtarı olarak kullanılır. */
export function generateDeviceSecret(): string {
  return crypto.randomBytes(32).toString('hex');
}
