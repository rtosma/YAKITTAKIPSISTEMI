import { BadRequestError, NotFoundError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { writeAuditLog } from '../../../utils/auditLog';
import { withTenant } from '../../withTenant';
import { getTenantStore } from '../../../context/tenantContext';
import { redisPool } from '../../redisPool';
import { rfidDenylistCacheKey } from '../devices/rfidCards';
import { UNASSIGNED_SENTINELS, buildDynamicUpdate } from '../shared/sql';

export interface DriverRecord {
  id: string;
  tenant_id: string;
  name: string;
  tc_no: string;
  phone: string;
  license_type: string;
  rfid_card_id: string;
  site_name: string;
  status: string;
  // Gerçek bir kolon değil — vehicles.assigned_driver_name = drivers.name
  // eşleşmesinden türetilir (bkz. getTenantDrivers).
  assigned_vehicle_plate: string | null;
}

// ============================================================================
// DRIVERS CRUD
// ============================================================================

export async function getTenantDrivers(siteRestriction?: string): Promise<DriverRecord[]> {
  return withTenant(async (client) => {
    // assigned_vehicle_plate gerçek bir kolon değil — vehicles.assigned_driver_name
    // eşleşmesinden korele bir alt sorguyla türetiliyor (LIMIT 1: bir şoföre
    // birden fazla araç atanmışsa — normal akışta olmamalı — çift satır yerine
    // rastgele birini gösterir).
    const result = await client.query(`
      SELECT d.*,
        (SELECT v.plate FROM vehicles v WHERE v.assigned_driver_name = d.name AND v.tenant_id = d.tenant_id LIMIT 1) AS assigned_vehicle_plate
      FROM drivers d
      WHERE $1::text IS NULL OR d.site_name = $1
      ORDER BY d.created_at DESC
    `, [siteRestriction ?? null]);
    return result.rows;
  });
}

/**
 * Bir şoförü verilen plakadaki araca atar (vehicles.assigned_driver_name
 * kolonunu günceller); önce bu şoförün önceden atanmış olabileceği BAŞKA bir
 * aracı boşaltarak 1 şoför : 1 araç tutarlılığını korur. plate sentinel
 * ('Atanmadı'/'Yok'/boş) ise sadece eski atamayı temizler.
 */
async function syncDriverVehicleAssignment(
  client: import('pg').PoolClient,
  tenantId: string,
  driverName: string,
  plate: string | null | undefined
): Promise<void> {
  // Bu şoföre önceden atanmış olabilecek her aracı boşalt ve açık atama geçmişini kapat.
  await client.query(
    'UPDATE vehicles SET assigned_driver_name = NULL WHERE assigned_driver_name = $1 AND tenant_id = $2',
    [driverName, tenantId]
  );
  await client.query(
    'UPDATE driver_vehicle_assignments SET unassigned_at = CURRENT_TIMESTAMP WHERE driver_name = $1 AND tenant_id = $2 AND unassigned_at IS NULL',
    [driverName, tenantId]
  );

  const normalizedPlate = plate && !UNASSIGNED_SENTINELS.has(plate) ? plate : null;
  if (normalizedPlate) {
    // Hedef araç bu tenant'ta yoksa sessizce yok sayılır (serbest metin plaka
    // girilmiş olabilir) — ikmal kaydında tank eşleşmesiyle aynı toleranslı desen.
    const vehUpd = await client.query(
      'UPDATE vehicles SET assigned_driver_name = $1 WHERE plate = $2 AND tenant_id = $3 RETURNING id',
      [driverName, normalizedPlate, tenantId]
    );
    const drvRes = await client.query(
      'SELECT id FROM drivers WHERE name = $1 AND tenant_id = $2 LIMIT 1',
      [driverName, tenantId]
    );
    await client.query(
      `INSERT INTO driver_vehicle_assignments (id, tenant_id, driver_id, driver_name, vehicle_id, vehicle_plate)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        generateId('dva'),
        tenantId,
        drvRes.rows[0]?.id ?? null,
        driverName,
        vehUpd.rows[0]?.id ?? null,
        normalizedPlate
      ]
    );
  }
}

export async function createDriver(data: Omit<DriverRecord, 'id' | 'tenant_id'>): Promise<DriverRecord> {
  return withTenant(async (client, tenantId) => {
    const id = generateId('drv');
    const result = await client.query(
      `INSERT INTO drivers (id, tenant_id, name, tc_no, phone, license_type, rfid_card_id, site_name, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [id, tenantId, data.name, data.tc_no, data.phone, data.license_type, data.rfid_card_id, data.site_name, data.status]
    );

    if (data.assigned_vehicle_plate !== undefined) {
      await syncDriverVehicleAssignment(client, tenantId, data.name, data.assigned_vehicle_plate);
    }

    return { ...result.rows[0], assigned_vehicle_plate: data.assigned_vehicle_plate ?? null };
  });
}

export async function updateDriver(id: string, data: Partial<DriverRecord>): Promise<DriverRecord> {
  return withTenant(async (client, tenantId) => {
    const fields: Array<{ column: string; value: unknown }> = [];
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue;
      if (['name', 'tc_no', 'phone', 'license_type', 'rfid_card_id', 'site_name', 'status'].includes(key)) {
        fields.push({ column: key, value });
      }
    }

    if (fields.length === 0 && data.assigned_vehicle_plate === undefined) {
      throw new BadRequestError('Güncellenecek alan bulunamadı.');
    }

    // FLEET-1403 AC: "İşten ayrılan sürücünün kartı otomatik bloke
    // olmalıdır." Bu HİÇ YAPILMIYORDU — bir şoför PASİF'e alındığında kartı
    // ('drivers.rfid_card_id') AKTİF kalmaya devam ediyordu, başka biri
    // (kartı bulan/çalan biri) o kartla hâlâ ikmal alabiliyordu (canlı
    // doğrulandı: authorizeDispenseRequest yalnızca sürücünün KENDİ
    // status'una bakıyor, ki bu zaten PASİF olduğu için ikmali reddeder —
    // ama kart AUTH-210'un kara listesine hiç GİRMİYORDU, yani örn.
    // replaceRfidCard/denylist raporlaması bu kartı hâlâ "temiz" gösterirdi).
    // Eski durumu ÖNCEDEN okumak gerekir (buildDynamicUpdate eski değeri
    // döndürmez).
    let previousStatus: string | null = null;
    let previousRfidCardId: string | null = null;
    if (typeof data.status === 'string') {
      const current = await client.query('SELECT status, rfid_card_id FROM drivers WHERE id = $1', [id]);
      if (current.rows.length === 0) throw new NotFoundError('Şoför bulunamadı veya yetkiniz yok.');
      previousStatus = current.rows[0].status;
      previousRfidCardId = current.rows[0].rfid_card_id;
    }

    // fields boşsa (yalnızca assigned_vehicle_plate güncelleniyorsa) UPDATE
    // yerine SELECT yeterli — buildDynamicUpdate boş listede hata fırlatır,
    // o yüzden burada onu değil doğrudan bir SELECT'i kullanıyoruz.
    let updatedDriver: any;
    if (fields.length > 0) {
      updatedDriver = await buildDynamicUpdate(client, 'drivers', id, fields, 'Şoför bulunamadı veya yetkiniz yok.');
    } else {
      const result = await client.query('SELECT * FROM drivers WHERE id = $1', [id]);
      if (result.rows.length === 0) throw new NotFoundError('Şoför bulunamadı veya yetkiniz yok.');
      updatedDriver = result.rows[0];
    }

    if (data.assigned_vehicle_plate !== undefined) {
      await syncDriverVehicleAssignment(client, tenantId, updatedDriver.name, data.assigned_vehicle_plate);
    }

    // Kartı, GÜNCELLEMEDEN SONRAKİ (yeni rfid_card_id değişmiş olabilir)
    // koduyla değil eski (previousRfidCardId) koduyla bloke ediyoruz —
    // ayrılan şoförün SAHİP OLDUĞU fiziksel kart budur. blockRfidCard'ın
    // KENDİSİ çağrılmadı (o AYRI bir withTenant/transaction açardı, atomik
    // olmazdı) — AYNI INSERT deseni bu transaction'ın client'ıyla tekrarlandı.
    if (typeof data.status === 'string' && data.status === 'PASİF' && previousStatus !== 'PASİF' && previousRfidCardId) {
      await client.query(
        `INSERT INTO rfid_card_blacklist (id, tenant_id, card_uid, status, reason, reported_by)
         VALUES ($1,$2,$3,'BLOCKED',$4,$5)
         ON CONFLICT (tenant_id, card_uid)
         DO UPDATE SET status = 'BLOCKED', reason = EXCLUDED.reason, reported_by = EXCLUDED.reported_by,
                       replaced_by_card_uid = NULL, updated_at = CURRENT_TIMESTAMP`,
        [generateId('rfidbl'), tenantId, previousRfidCardId, `Şoför işten ayrıldı: ${updatedDriver.name}`, getTenantStore()?.userId ?? null]
      );
      await writeAuditLog(client, {
        action: 'RFID_CARD_AUTO_BLOCKED_DRIVER_DEPARTURE',
        targetType: 'rfid_card',
        targetId: previousRfidCardId,
        afterValue: { driverId: id, driverName: updatedDriver.name }
      });
      await redisPool.cacheDel(rfidDenylistCacheKey(tenantId));
    }

    return { ...updatedDriver, assigned_vehicle_plate: data.assigned_vehicle_plate ?? null };
  });
}

export async function deleteDriver(id: string): Promise<void> {
  return withTenant(async (client) => {
    const result = await client.query('DELETE FROM drivers WHERE id = $1', [id]);
    if (result.rowCount === 0) throw new NotFoundError('Şoför bulunamadı veya yetkiniz yok.');
  });
}
