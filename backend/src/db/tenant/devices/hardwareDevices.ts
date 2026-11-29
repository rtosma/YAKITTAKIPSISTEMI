import { ConflictError, NotFoundError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { writeAuditLog } from '../../../utils/auditLog';
import { generateDeviceSecret, encryptDeviceSecret } from '../../../utils/hardwareSecretCrypto';
import { withTenant } from '../../withTenant';

// ============================================================================
// AUTH-202.3 — Cihaz Provisioning, Rotasyon ve Bloke Etme (Tenant İçi)
// ============================================================================
// Kimlik doğrulama sırasındaki device_id→tenant_id aramasının aksine
// (bkz. adminDb.ts getHardwareDeviceByDeviceId, henüz tenant context'i
// yokken çalışır), buradaki her fonksiyon JWT ile kimliği doğrulanmış bir
// SUPER_ADMIN/COMPANY_OWNER'ın KENDİ tenant'ı için çağrılır — withTenant()
// üzerinden normal RLS akışına tabidir.

export interface TenantHardwareDeviceRecord {
  id: string;
  device_id: string;
  name: string;
  site_name: string;
  status: string;
  tank_name: string | null;
  firmware_version: string | null;
  last_seen_at: string | null;
  last_reported_rssi: number | null;
  secret_rotated_at: string | null;
  previous_secret_expires_at: string | null;
  created_at: string;
  /** IOT-307 — imzalı DAKİK X-Timestamp'ten hesaplanan sapma (ms; + = cihaz geride, - = ileride). */
  last_clock_drift_ms: number | null;
  last_clock_drift_at: string | null;
  /** FE-814 — FUEL-404.1'in GERÇEKTEN uygulanmış (ack'lenmiş) k_factor'ü; önceden bu listede HİÇ yoktu. */
  k_factor: string | null;
}

// Secret sütunları (encrypted_secret*) BİLEREK seçilmiyor — bu liste ucu
// provisioning/rotasyon dışında hiçbir zaman şifreli de olsa secret
// döndürmemeli (AC: "tek seferlik gösterim").
// IOT-307: last_clock_drift_ms/_at — panelin cihaz sağlığı görünümünün (FE-806) sapmayı
// gösterebilmesi için (drift'in KENDİSİ artık her kabul edilen istekte middleware'ce yazılır,
// bkz. hardwareAuthMiddleware.ts recordHardwareClockDrift).
// FE-809: tank_name/firmware_version/last_seen_at/last_reported_rssi
// eklendi — tenant'ın KENDİ cihaz yönetimi ekranının "pompa-tank ilişkisi"
// ve "cihaz durumu, son telemetri" Kapsam öğelerini (IOT-308'in ZATEN
// yazdığı verilerle, FE-806'daki SUPER_ADMIN /devices ucuyla AYNI ilke)
// karşılaması için — secret/HMAC alanları YİNE dışarıda kalır.
// FE-814: k_factor eklendi — "cihaz kalibrasyon ekranı: güncel K-factor"
// Kapsam öğesi, önceden bu liste ucunda HİÇ yoktu (FUEL-404.1'in kendisi
// zaten hardware_devices.k_factor'ü sadece ack üzerine güncelliyordu).
const HARDWARE_DEVICE_PUBLIC_COLUMNS = 'id, device_id, name, site_name, status, tank_name, firmware_version, last_seen_at, last_reported_rssi, secret_rotated_at, previous_secret_expires_at, created_at, last_clock_drift_ms, last_clock_drift_at, k_factor';

export async function getTenantHardwareDevices(): Promise<TenantHardwareDeviceRecord[]> {
  return withTenant(async (client) => {
    const result = await client.query(`SELECT ${HARDWARE_DEVICE_PUBLIC_COLUMNS} FROM hardware_devices ORDER BY created_at DESC`);
    return result.rows;
  });
}

/**
 * AC: "Provisioning sırasında secret'ın tek seferlik gösterimi." Üretilen
 * düz metin secret yalnızca bu fonksiyonun DÖNÜŞ DEĞERİNDE bulunur — DB'ye
 * yalnızca şifrelenmiş hali yazılır, bir daha asla geri okunamaz.
 */
export async function createHardwareDevice(data: {
  deviceId: string;
  name: string;
  siteName: string;
}): Promise<{ device: TenantHardwareDeviceRecord; secret: string }> {
  return withTenant(async (client, tenantId) => {
    const existing = await client.query('SELECT 1 FROM hardware_devices WHERE device_id = $1', [data.deviceId]);
    if (existing.rows.length > 0) {
      throw new ConflictError(`'${data.deviceId}' kimlikli bir cihaz zaten kayıtlı.`, { error: 'DEVICE_ID_TAKEN' });
    }

    const id = generateId('hwdev');
    const secret = generateDeviceSecret();
    const result = await client.query(
      `INSERT INTO hardware_devices (id, tenant_id, device_id, name, site_name, encrypted_secret)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${HARDWARE_DEVICE_PUBLIC_COLUMNS}`,
      [id, tenantId, data.deviceId, data.name, data.siteName, encryptDeviceSecret(secret)]
    );

    await writeAuditLog(client, {
      action: 'HARDWARE_DEVICE_PROVISIONED',
      targetType: 'hardware_device',
      targetId: data.deviceId,
      afterValue: { name: data.name, siteName: data.siteName }
    });

    return { device: result.rows[0], secret };
  });
}

/**
 * AC: "Uzaktan secret rotasyonu komutu ve geçiş süresince iki secret'ın da
 * geçerli olması." Mevcut secret `encrypted_secret_previous`'a taşınır ve
 * previous_secret_expires_at ile 24 saatlik bir geçiş penceresi açılır —
 * hardwareAuthMiddleware bu pencere içinde HER İKİ secret'ı da dener.
 */
const SECRET_ROTATION_GRACE_PERIOD_MS = 24 * 60 * 60 * 1000;

export async function rotateHardwareDeviceSecret(deviceId: string): Promise<{ device: TenantHardwareDeviceRecord; secret: string }> {
  return withTenant(async (client) => {
    const current = await client.query('SELECT encrypted_secret FROM hardware_devices WHERE device_id = $1', [deviceId]);
    if (current.rows.length === 0) {
      throw new NotFoundError(`'${deviceId}' kimlikli bir cihaz bulunamadı.`, { error: 'DEVICE_NOT_FOUND' });
    }

    const newSecret = generateDeviceSecret();
    const previousExpiresAt = new Date(Date.now() + SECRET_ROTATION_GRACE_PERIOD_MS);
    const result = await client.query(
      `UPDATE hardware_devices
       SET encrypted_secret = $1, encrypted_secret_previous = $2, previous_secret_expires_at = $3, secret_rotated_at = CURRENT_TIMESTAMP
       WHERE device_id = $4
       RETURNING ${HARDWARE_DEVICE_PUBLIC_COLUMNS}`,
      [encryptDeviceSecret(newSecret), current.rows[0].encrypted_secret, previousExpiresAt.toISOString(), deviceId]
    );

    await writeAuditLog(client, {
      action: 'HARDWARE_DEVICE_SECRET_ROTATED',
      targetType: 'hardware_device',
      targetId: deviceId,
      afterValue: { previousSecretExpiresAt: previousExpiresAt.toISOString() }
    });

    return { device: result.rows[0], secret: newSecret };
  });
}

async function setHardwareDeviceStatus(deviceId: string, status: 'AKTİF' | 'BLOKE', auditAction: string): Promise<TenantHardwareDeviceRecord> {
  return withTenant(async (client) => {
    const result = await client.query(
      `UPDATE hardware_devices SET status = $1 WHERE device_id = $2 RETURNING ${HARDWARE_DEVICE_PUBLIC_COLUMNS}`,
      [status, deviceId]
    );
    if (result.rows.length === 0) {
      throw new NotFoundError(`'${deviceId}' kimlikli bir cihaz bulunamadı.`, { error: 'DEVICE_NOT_FOUND' });
    }

    await writeAuditLog(client, { action: auditAction, targetType: 'hardware_device', targetId: deviceId });

    return result.rows[0];
  });
}

/** AC: "Sızıntı şüphesinde cihazın anında bloke edilmesi." */
export async function blockHardwareDevice(deviceId: string): Promise<TenantHardwareDeviceRecord> {
  return setHardwareDeviceStatus(deviceId, 'BLOKE', 'HARDWARE_DEVICE_BLOCKED');
}

export async function unblockHardwareDevice(deviceId: string): Promise<TenantHardwareDeviceRecord> {
  return setHardwareDeviceStatus(deviceId, 'AKTİF', 'HARDWARE_DEVICE_UNBLOCKED');
}

/**
 * IOT-304 AC: "Cihaz nakledildiğinde geçmiş telemetrisi eski şantiyede
 * kalmalı, yeni kayıtlar yeni şantiyeye yazılmalıdır." Bu, EK bir işlem
 * GEREKTİRMİYOR: transactions/audit_logs gibi geçmiş kayıtlar zaten
 * OLUŞTURULDUKLARI ANDAKİ site_name'i kendi satırlarında taşıyor (canlı bir
 * FK ile hardware_devices.site_name'e bağlı değiller) — burada yalnızca
 * cihazın GELECEKTEKİ isteklerinde kullanılacak site_name'i güncelleniyor.
 */
export async function relocateHardwareDevice(deviceId: string, newSiteName: string): Promise<TenantHardwareDeviceRecord> {
  return withTenant(async (client) => {
    const result = await client.query(
      `UPDATE hardware_devices SET site_name = $1 WHERE device_id = $2 RETURNING ${HARDWARE_DEVICE_PUBLIC_COLUMNS}`,
      [newSiteName, deviceId]
    );
    if (result.rows.length === 0) {
      throw new NotFoundError(`'${deviceId}' kimlikli bir cihaz bulunamadı.`, { error: 'DEVICE_NOT_FOUND' });
    }

    await writeAuditLog(client, {
      action: 'HARDWARE_DEVICE_RELOCATED',
      targetType: 'hardware_device',
      targetId: deviceId,
      afterValue: { newSiteName }
    });

    return result.rows[0];
  });
}
