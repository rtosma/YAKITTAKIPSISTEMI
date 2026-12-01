import { pool } from '../postgresPool';
import { generateId } from '../../utils/id';
import { generateDeviceSecret, encryptDeviceSecret } from '../../utils/hardwareSecretCrypto';
import { ForbiddenError, ConflictError } from '../../utils/errors';
import { logger } from '../../utils/logger';

// ============================================================================
// AUTH-202.3 — Cihaz Kaydı Arama (Pre-Tenant-Context)
// ============================================================================

export interface HardwareDeviceRecord {
  id: string;
  tenant_id: string;
  device_id: string;
  name: string;
  site_name: string;
  encrypted_secret: string;
  encrypted_secret_previous: string | null;
  previous_secret_expires_at: string | null;
  secret_rotated_at: string | null;
  status: string;
  serial_number: string | null;
  mac_address: string | null;
  model: string | null;
  tank_name: string | null;
  hardware_revision: string | null;
}

/**
 * hardwareAuthMiddleware.ts'in TEK giriş noktası: bir HMAC isteği geldiğinde
 * hangi tenant'a ait olduğu HENÜZ bilinmiyor (login öncesi kullanıcı aramayla
 * aynı durum) — bu yüzden burada, withTenant() DIŞINDA, ham pool.query ile
 * device_id'den tüm kaydı (tenant_id dahil) bulunur. Bundan sonraki HER işlem
 * (provisioning/rotasyon/bloke etme) tenantDb.ts üzerinden, JWT ile kurulan
 * gerçek tenant context'iyle RLS'e tabi olarak yapılır.
 */
export async function getHardwareDeviceByDeviceId(deviceId: string): Promise<HardwareDeviceRecord | null> {
  const result = await pool.query('SELECT * FROM hardware_devices WHERE device_id = $1', [deviceId]);
  return result.rows[0] ?? null;
}

/**
 * IOT-307 — getHardwareDeviceByDeviceId ile AYNI gerekçe: hardwareAuthMiddleware bir isteği kabul
 * ettiği anda tenant context (JWT ile kurulan withTenant() akışı) henüz YOK, bu yüzden ham
 * pool.query. ÖNCEDEN last_clock_drift_ms yalnızca cihazın OPSİYONEL MQTT vitals alanı
 * (deviceTimeMs) gönderdiğinde güncelleniyordu (nadiren) — artık HER kabul edilen HMAC isteğinde
 * (ZORUNLU X-Timestamp'ten) çağrılır, bu yüzden "son bilinen sapma" güvenilir biçimde günceldir.
 * Fire-and-forget: bu bir yan etkidir (telemetri/health verisi), donanım isteğinin YANITINI
 * ASLA bloklamamalı/başarısız kılmamalı — hata yutulur, yalnızca loglanır (redisPool.ts'teki
 * "telemetri hattını bloklamaz" disipliniyle AYNI).
 */
export async function recordHardwareClockDrift(deviceId: string, driftMs: number): Promise<void> {
  try {
    await pool.query(
      'UPDATE hardware_devices SET last_clock_drift_ms = $2, last_clock_drift_at = NOW() WHERE device_id = $1',
      [deviceId, Math.round(driftMs)]
    );
  } catch (err) {
    logger.warn({ err, deviceId }, '⚠️ [IOT-307] Cihaz saat sapması kaydedilemedi (DB hatası).');
  }
}

export interface AdminHardwareDeviceSummary {
  device_id: string;
  tenant_id: string;
  name: string;
  site_name: string;
  status: string;
  /** FE-806: IOT-308'in hardware_devices.last_seen_at'i — cihazın KENDİ bildirdiği en son görülme (her ONLINE/telemetride üzerine yazılır); hiç görülmemişse null. */
  last_heartbeat_at: string | null;
  /** FE-806: IOT-308 device_health_scores'taki EN GÜNCEL (computed_at DESC) skor — henüz hesaplanmamışsa null. */
  health_score: number | null;
  /** FE-806: IOT-308'in hardware_devices.firmware_version'ı — cihazın KENDİ bildirdiği sürüm (OTA dağıtım durumu DEĞİL); hiç bildirmemişse null. */
  firmware_version: string | null;
  /** FE-806: IOT-308'in hardware_devices.last_reported_rssi'si — opsiyonel, cihaz göndermiyorsa null. */
  last_reported_rssi: number | null;
}

/**
 * SUPER_ADMIN'e özel, TÜM tenant'lardaki cihazların (secret hariç) listesi
 * — GET /devices route'unda kullanılır. index.ts'teki FUEL-401.3 heartbeat
 * zaman aşımı süpürücüsü de kontrol edilecek cihaz listesini buradan alır
 * (tenant bazlı filtrelemeye gerek yok, sistem geneli bir bakım işi).
 */
export async function getAllHardwareDevices(): Promise<AdminHardwareDeviceSummary[]> {
  // FE-806 AC: "Cihaz sağlık tablosu ... son heartbeat, sağlık skoru,
  // firmware sürümü." Yeni bir tracking mekanizması EKLEMEK yerine
  // (ARCH-105/FE-805'teki lastActivityAt İLE AYNI ilke), IOT-308'in ZATEN
  // yazdığı verilere bakılıyor: last_seen_at/firmware_version/
  // last_reported_rssi doğrudan hardware_devices'te ("son bilinen durum"
  // anlık görüntüsü, her ONLINE/telemetride üzerine yazılır); sağlık skoru
  // İÇİN doğrudan bir kolon yok (periyodik/tarihsel), device_health_scores'a
  // korelasyonlu alt sorgu gerekiyor.
  const result = await pool.query(`
    SELECT hd.device_id, hd.tenant_id, hd.name, hd.site_name, hd.status,
      hd.last_seen_at AS last_heartbeat_at, hd.firmware_version, hd.last_reported_rssi,
      (SELECT dhs.score FROM device_health_scores dhs WHERE dhs.device_id = hd.device_id ORDER BY dhs.computed_at DESC LIMIT 1) AS health_score
    FROM hardware_devices hd
    ORDER BY hd.created_at DESC
  `);
  return result.rows;
}

// AUTH-202.3 öncesi (AUTH-202.1/OPS-1105), 3 demo cihazının sırları
// hardwareAuthMiddleware.ts'te REGISTERED_HARDWARE_DEVICES adlı statik bir
// nesnede, HW_SECRET_ESP32_* ortam değişkenlerinden okunuyordu. Bu fonksiyon
// sunucu ilk açıldığında (bkz. index.ts) o 3 cihazı, AYNI env değişken
// değerleriyle (geriye dönük uyumluluk — sahadaki cihazlar hâlâ bu sırları
// kullanıyor) yeni hardware_devices tablosuna BİR KEZ taşır. ON CONFLICT
// DO NOTHING sayesinde zaten rotasyona uğramış bir cihazın secret'ını
// asla ÜZERİNE YAZMAZ — yalnızca tablo hiç yoksa (ilk açılış) devreye girer.
// Değerler değil, ortam değişkeni İSİMLERİ — gitleaks bunları yüksek entropili
// dizgeler olarak yanlışlıkla işaretliyor (env.ts'teki aynı desenle tutarlı).
const LEGACY_DEVICES: Array<{ deviceId: string; name: string; siteName: string; secretEnvVar: string }> = [
  { deviceId: 'ESP32-PUMP-01', name: 'Gebze Pompa Otomasyonu #1', siteName: 'Gebze Ana Şantiye', secretEnvVar: 'HW_SECRET_ESP32_PUMP_01' }, // gitleaks:allow
  { deviceId: 'ESP32-TANK-01', name: 'Gebze Ultrasonik Tank Probu #1', siteName: 'Gebze Ana Şantiye', secretEnvVar: 'HW_SECRET_ESP32_TANK_01' }, // gitleaks:allow
  { deviceId: 'ESP32-FLOW-ISR', name: 'Debimetre Kesme Sensörü', siteName: 'Sistem Kalibrasyonu', secretEnvVar: 'HW_SECRET_ESP32_FLOW_ISR' } // gitleaks:allow
];
const LEGACY_DEVICE_TENANT_ID = 'comp-camsa';

// ============================================================================
// IOT-304 — Cihaz Claim (Eşleştirme) Redemption (Pre-Tenant-Context)
// ============================================================================

/**
 * Bir claim kodunu tüketip YENİ bir cihaz kaydı oluşturur. Cihazın/teknisyenin
 * çağırdığı bu uç HENÜZ hiçbir kimlik doğrulaması (JWT/HMAC) taşımaz — cihazın
 * henüz bir secret'ı YOK, tam olarak bunu üretmek için var. Bu yüzden
 * getHardwareDeviceByDeviceId ile aynı gerekçeyle burada, withTenant()
 * DIŞINDA, ham bir Postgres transaction'ı kullanılır.
 *
 * `SELECT ... FOR UPDATE` ile kod satırı kilitlenir: aynı kodla eşzamanlı iki
 * redemption denemesi (örn. bir teknisyenin isteği zaman aşımına uğrayıp
 * tekrar denemesi) İKİSİNİN DE "hâlâ BEKLIYOR" görüp iki cihaz yaratmasını
 * önler — biri kazanır, diğeri CLAIM_CODE_ALREADY_USED alır.
 *
 * FW-1317: yanıt yolda kaybolursa (sahada zayıf sinyal) secret da kaybolurdu. Kodun süresi
 * dolmadan AYNI cihaz (aynı deviceId ve aynı MAC) yeniden denerse yeni secret üretilir;
 * öncekini kimse almamıştır ya da alan cihaz zaten bu cihazdır.
 */
export async function redeemDeviceClaimCode(input: {
  code: string;
  deviceId: string;
  serialNumber?: string;
  macAddress?: string;
  model?: string;
  hardwareRevision?: string;
}): Promise<{ device: HardwareDeviceRecord; secret: string }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const claimRes = await client.query('SELECT * FROM device_claim_codes WHERE code = $1 FOR UPDATE', [input.code]);
    if (claimRes.rows.length === 0) {
      throw new ForbiddenError('Geçersiz claim kodu.', { error: 'CLAIM_CODE_INVALID' });
    }
    const claim = claimRes.rows[0];
    const expired = new Date(claim.expires_at).getTime() < Date.now();
    if (claim.status === 'KULLANILDI' && !expired && input.macAddress && claim.redeemed_device_id === input.deviceId) {
      const secret = generateDeviceSecret();
      const reissued = await client.query(
        `UPDATE hardware_devices SET encrypted_secret = $1, encrypted_secret_previous = NULL, previous_secret_expires_at = NULL
          WHERE device_id = $2 AND tenant_id = $3 AND mac_address = $4 AND status = 'AKTİF' RETURNING *`,
        [encryptDeviceSecret(secret), input.deviceId, claim.tenant_id, input.macAddress]
      );
      if (reissued.rows.length > 0) {
        await client.query('COMMIT');
        return { device: reissued.rows[0], secret };
      }
    }
    if (claim.status !== 'BEKLIYOR') {
      throw new ConflictError('Bu claim kodu daha önce kullanılmış.', { error: 'CLAIM_CODE_ALREADY_USED' });
    }
    if (expired) {
      throw new ForbiddenError('Claim kodunun süresi dolmuş.', { error: 'CLAIM_CODE_EXPIRED' });
    }

    const existingDevice = await client.query('SELECT 1 FROM hardware_devices WHERE device_id = $1', [input.deviceId]);
    if (existingDevice.rows.length > 0) {
      throw new ConflictError(`'${input.deviceId}' kimlikli bir cihaz zaten kayıtlı.`, { error: 'DEVICE_ID_TAKEN' });
    }

    const id = generateId('hwdev');
    const secret = generateDeviceSecret();
    const deviceResult = await client.query(
      `INSERT INTO hardware_devices (id, tenant_id, device_id, name, site_name, encrypted_secret, serial_number, mac_address, model, hardware_revision, tank_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        id, claim.tenant_id, input.deviceId, claim.device_name, claim.site_name, encryptDeviceSecret(secret),
        input.serialNumber ?? null, input.macAddress ?? null, input.model ?? null, input.hardwareRevision ?? null, claim.tank_name
      ]
    );

    await client.query(
      `UPDATE device_claim_codes SET status = 'KULLANILDI', redeemed_device_id = $1, redeemed_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [input.deviceId, claim.id]
    );

    await client.query('COMMIT');
    return { device: deviceResult.rows[0], secret };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function seedLegacyHardwareDevicesIfMissing(secretsByEnvVar: Record<string, string>): Promise<void> {
  for (const device of LEGACY_DEVICES) {
    const secret = secretsByEnvVar[device.secretEnvVar];
    if (!secret) continue;
    await pool.query(
      `INSERT INTO hardware_devices (id, tenant_id, device_id, name, site_name, encrypted_secret)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (device_id) DO NOTHING`,
      [generateId('hwdev'), LEGACY_DEVICE_TENANT_ID, device.deviceId, device.name, device.siteName, encryptDeviceSecret(secret)]
    );
  }
}
