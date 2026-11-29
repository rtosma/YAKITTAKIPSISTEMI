import crypto from 'crypto';

/**
 * AES-256-GCM zarfı: `iv (12) | authTag (16) | ciphertext` tek bir buffer'da.
 * Uzunluklar sabit olduğundan çözerken güvenle geri kesilebilir; ayrı kolonlara
 * bölmeye gerek yok.
 *
 * Anahtar çağırandan gelir: cihaz sırları, bildirim kanalı sırları ve tenant
 * arşivleri KASITLI olarak ayrı anahtarlar kullanır (biri sızarsa diğerleri
 * tehlikeye girmesin) — ortak olan yalnızca mekaniktir.
 */
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;

/** @param hexKey 32 baytlık anahtar, hex (64 karakter). */
export function sealAesGcm(plaintext: string, hexKey: string): Buffer {
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, Buffer.from(hexKey, 'hex'), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}

/** Etiket tutmuyorsa (değiştirilmiş veri / yanlış anahtar) hata fırlatır. */
export function openAesGcm(sealed: Buffer, hexKey: string): string {
  const iv = sealed.subarray(0, IV_LENGTH_BYTES);
  const authTag = sealed.subarray(IV_LENGTH_BYTES, IV_LENGTH_BYTES + AUTH_TAG_LENGTH_BYTES);
  const ciphertext = sealed.subarray(IV_LENGTH_BYTES + AUTH_TAG_LENGTH_BYTES);
  const decipher = crypto.createDecipheriv(ALGORITHM, Buffer.from(hexKey, 'hex'), iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
