import { NotFoundError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { writeAuditLog } from '../../../utils/auditLog';
import { withTenant } from '../../withTenant';

// ============================================================================
// CROSS-SITE FUEL PERMISSIONS CRUD (FUEL-402)
// ============================================================================

export interface CrossSitePermissionRecord {
  id: string;
  tenant_id: string;
  vehicle_plate: string;
  driver_name: string | null;
  home_site: string;
  target_site: string;
  allowed_liters: number;
  used_liters: number;
  expiry_date: string;
  status: string;
  created_at: string;
}

export async function getTenantCrossSitePermissions(): Promise<CrossSitePermissionRecord[]> {
  return withTenant(async (client) => {
    const result = await client.query('SELECT * FROM cross_site_permissions ORDER BY created_at DESC');
    return result.rows;
  });
}

export async function createCrossSitePermission(
  data: Omit<CrossSitePermissionRecord, 'id' | 'tenant_id' | 'used_liters' | 'status' | 'created_at'>
): Promise<CrossSitePermissionRecord> {
  return withTenant(async (client, tenantId) => {
    const id = generateId('csp');
    const result = await client.query(
      `INSERT INTO cross_site_permissions (id, tenant_id, vehicle_plate, driver_name, home_site, target_site, allowed_liters, expiry_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [id, tenantId, data.vehicle_plate, data.driver_name ?? null, data.home_site, data.target_site, data.allowed_liters, data.expiry_date]
    );

    // AUTH-203: "yetki verme" — bu ticket'ın kendi örneği olan kritik
    // operasyonlardan biri.
    await writeAuditLog(client, {
      action: 'PERMISSION_GRANTED',
      targetType: 'cross_site_permission',
      targetId: id,
      afterValue: {
        vehiclePlate: data.vehicle_plate,
        homeSite: data.home_site,
        targetSite: data.target_site,
        allowedLiters: data.allowed_liters,
        expiryDate: data.expiry_date
      }
    });

    return result.rows[0];
  });
}

export async function updateCrossSitePermissionStatus(id: string, status: string): Promise<CrossSitePermissionRecord> {
  return withTenant(async (client) => {
    const before = await client.query('SELECT status FROM cross_site_permissions WHERE id = $1', [id]);

    const result = await client.query(
      'UPDATE cross_site_permissions SET status = $1 WHERE id = $2 RETURNING *',
      [status, id]
    );
    if (result.rows.length === 0) throw new NotFoundError('Çapraz şantiye yetkisi bulunamadı veya yetkiniz yok.');

    await writeAuditLog(client, {
      action: 'PERMISSION_STATUS_CHANGED',
      targetType: 'cross_site_permission',
      targetId: id,
      beforeValue: { status: before.rows[0]?.status ?? null },
      afterValue: { status }
    });

    return result.rows[0];
  });
}
