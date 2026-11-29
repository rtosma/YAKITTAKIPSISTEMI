import { config } from '../config/env';
import { openAesGcm, sealAesGcm } from './aesGcm';

/**
 * ARCH-108 — tenant veri dışa aktarım arşivini AES-256-GCM ile şifreler
 * (bkz. aesGcm.ts), KASITLI OLARAK AYRI bir anahtarla
 * (TENANT_EXPORT_ENCRYPTION_KEY) — cihaz sırları ile bir müşterinin TÜM
 * verisi farklı tehdit modelleri, biri sızarsa diğerini tehlikeye atmamalı.
 */
export function encryptTenantExport(plaintextJson: string): Buffer {
  return sealAesGcm(plaintextJson, config.TENANT_EXPORT_ENCRYPTION_KEY);
}

/** Sadece yönetici araçları/testler için — sunucu tarafında ASLA çağrılmaz. */
export function decryptTenantExport(encrypted: Buffer): string {
  return openAesGcm(encrypted, config.TENANT_EXPORT_ENCRYPTION_KEY);
}
