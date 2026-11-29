import { config } from '../config/env';
import { openAesGcm, sealAesGcm } from './aesGcm';

/**
 * NOTIF-1604 — Telegram bot token'ı ve webhook HMAC sırrının veritabanında
 * düz metin saklanmaması için AES-256-GCM (bkz. aesGcm.ts). Ayrı bir pepper:
 * ARCH-108/AUTH-202.3 ile AYNI gerekçe — biri sızarsa diğer alanları tehlikeye
 * atmasın. Geri döndürülebilir olmalı, çünkü gönderim anında token'ın kendisi
 * gerekir (tek yönlü Argon2id hash KULLANILAMAZ).
 */
export function encryptChannelSecret(plaintext: string): string {
  return sealAesGcm(plaintext, config.NOTIFICATION_CHANNEL_ENCRYPTION_KEY).toString('base64');
}

export function decryptChannelSecret(encrypted: string): string {
  return openAesGcm(Buffer.from(encrypted, 'base64'), config.NOTIFICATION_CHANNEL_ENCRYPTION_KEY);
}
