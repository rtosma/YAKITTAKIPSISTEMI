import crypto from 'crypto';
import { generateId } from '../../../utils/id';
import { BadRequestError } from '../../../utils/errors';
import { writeAuditLog } from '../../../utils/auditLog';
import { withTenant } from '../../withTenant';

// ============================================================================
// IOT-304 — Cihaz Claim Kodu Üretimi (Tenant İçi, JWT ile Kimliği Doğrulanmış)
// ============================================================================
// Kodun TÜKETİLMESİ (redemption) adminDb.ts'te — henüz tenant context'i
// olmayan cihazın/teknisyenin kendisi tarafından çağrılır. Burada yalnızca
// bir COMPANY_OWNER/SUPER_ADMIN'in KENDİ tenant'ı için yeni bir kod ÜRETMESİ var.

export interface DeviceClaimCodeRecord {
  id: string;
  code: string;
  site_name: string;
  device_name: string;
  tank_name: string | null;
  status: string;
  expires_at: string;
  redeemed_device_id: string | null;
  redeemed_at: string | null;
  created_at: string;
}

const CLAIM_CODE_TTL_MINUTES_DEFAULT = 15;
// 0/O ve 1/I gibi karışabilecek karakterler kasıtlı olarak dışarıda —
// kod bir QR yerine ELLE de girilebilmeli (sahada QR okutma başarısız olabilir).
const CLAIM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CLAIM_CODE_LENGTH = 10;

function generateClaimCode(): string {
  return Array.from({ length: CLAIM_CODE_LENGTH }, () => CLAIM_CODE_ALPHABET[crypto.randomInt(CLAIM_CODE_ALPHABET.length)]).join('');
}

/**
 * AC: "Tek kullanımlık claim kodu / QR." Burada yalnızca kodun kendisi
 * üretiliyor — ticket'ın QR üretimi (görsel encoding) bir imaj kütüphanesi
 * gerektirir (bu kod tabanında yok, ve bu tek özellik için yeni bir bağımlılık
 * eklemek gerekçesiz); kodu bir QR'a çevirmek istemci (provisioning
 * uygulaması/frontend) tarafında, herhangi bir standart QR kütüphanesiyle
 * yapılabilir — sunucunun tek sorumluluğu KRİPTOGRAFİK OLARAK GÜÇLÜ ve TEK
 * KULLANIMLIK bir kod üretmek/doğrulamaktır.
 */
export async function createDeviceClaimCode(data: {
  siteName: string;
  deviceName: string;
  tankName?: string;
  expiresInMinutes?: number;
}): Promise<DeviceClaimCodeRecord> {
  return withTenant(async (client, tenantId) => {
    if (data.tankName) {
      const tank = await client.query('SELECT 1 FROM tanks WHERE name = $1 AND site_name = $2', [data.tankName, data.siteName]);
      if (tank.rows.length === 0) {
        throw new BadRequestError(`'${data.siteName}' şantiyesinde '${data.tankName}' adlı tank yok.`, { error: 'TANK_NOT_FOUND' });
      }
    }
    const code = generateClaimCode();
    const expiresAt = new Date(Date.now() + (data.expiresInMinutes ?? CLAIM_CODE_TTL_MINUTES_DEFAULT) * 60_000);
    const id = generateId('claim');

    const result = await client.query(
      `INSERT INTO device_claim_codes (id, tenant_id, code, site_name, device_name, tank_name, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [id, tenantId, code, data.siteName, data.deviceName, data.tankName ?? null, expiresAt.toISOString()]
    );

    await writeAuditLog(client, {
      action: 'DEVICE_CLAIM_CODE_CREATED',
      targetType: 'device_claim_code',
      targetId: code,
      afterValue: { siteName: data.siteName, deviceName: data.deviceName, tankName: data.tankName ?? null, expiresAt: expiresAt.toISOString() }
    });

    return result.rows[0];
  });
}

export async function getTenantClaimCodes(): Promise<DeviceClaimCodeRecord[]> {
  return withTenant(async (client) => {
    const result = await client.query('SELECT * FROM device_claim_codes ORDER BY created_at DESC');
    return result.rows;
  });
}
