import { ConflictError, NotFoundError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { writeAuditLog } from '../../../utils/auditLog';
import { withTenant } from '../../withTenant';
import { getTenantStore } from '../../../context/tenantContext';
import { UNASSIGNED_SENTINELS, buildDynamicUpdate } from '../shared/sql';

export interface VehicleRecord {
  id: string;
  tenant_id: string;
  plate: string;
  brand_model: string;
  vehicle_type: string;
  rfid_tag: string;
  site_name: string;
  status: string;
  fuel_capacity_liters: number | null;
  assigned_driver_name: string | null;
  fuel_type: string | null;
  meter_type: string | null;
  year_of_manufacture: number | null;
  avg_consumption_expectation: number | null;
}

export interface VehicleSiteAssignmentRecord {
  id: string;
  vehicleId: string;
  fromSiteName: string | null;
  toSiteName: string;
  changedBy: string | null;
  changedAt: string;
}

/**
 * Helper to fetch vehicles enforcing RLS (Row-Level Security)
 */
/**
 * AUTH-201.4 AC: "SITE_MANAGER başka şantiyenin verisini sorgulayamamalıdır."
 * RLS yalnızca TENANT izolasyonunu sağlar — aynı tenant içindeki farklı
 * şantiyeler arasında hiçbir ayrım yapmaz. `siteRestriction` verilirse
 * (route handler'da SITE_MANAGER rolü için doldurulur) yalnızca o şantiyenin
 * kayıtları döner; SUPER_ADMIN/COMPANY_OWNER için undefined kalır (tüm
 * şantiyeleri görürler).
 */
export async function getTenantVehicles(siteRestriction?: string): Promise<VehicleRecord[]> {
  return withTenant(async (client) => {
    const result = siteRestriction
      ? await client.query('SELECT * FROM vehicles WHERE site_name = $1 ORDER BY created_at DESC', [siteRestriction])
      : await client.query('SELECT * FROM vehicles ORDER BY created_at DESC');
    return result.rows.map(row => ({
      id: row.id,
      tenant_id: row.tenant_id,
      plate: row.plate,
      brand_model: row.brand_model,
      vehicle_type: row.vehicle_type,
      rfid_tag: row.rfid_tag,
      site_name: row.site_name,
      status: row.status,
      fuel_capacity_liters: row.fuel_capacity_liters !== null ? Number(row.fuel_capacity_liters) : null,
      assigned_driver_name: row.assigned_driver_name,
      fuel_type: row.fuel_type ?? null,
      meter_type: row.meter_type ?? null,
      year_of_manufacture: row.year_of_manufacture !== null ? Number(row.year_of_manufacture) : null,
      avg_consumption_expectation: row.avg_consumption_expectation !== null ? Number(row.avg_consumption_expectation) : null
    }));
  });
}

/**
 * Plaka, tenant içinde aracın İŞ ANAHTARIDIR: transactions, cross_site_permissions
 * ve tüketim motoru araca plakayla bağlanır; FUEL-402 çapraz şantiye kontrolü
 * aracın ev şantiyesini `WHERE plate = $1` ile okur. Kopya plaka engellenmiyordu
 * (aynı plaka + aynı RFID ile iki araç kaydedilebildiği canlı doğrulandı):
 * çapraz şantiye kararı ORDER BY'sız rastgele satıra, tüketim de iki aracın
 * yakıtının toplamına dayanıyordu. Advisory lock eşzamanlı iki kaydın ikisinin
 * de "boş" görmesini engeller. (DB'de UNIQUE index YOK — mevcut kopyalar
 * temizlenmeden eklenirse deploy'daki şema adımı durur; bkz. TEST_PLAN §4.)
 */
async function assertPlateAvailable(client: import('pg').PoolClient, tenantId: string, plate: string, excludeVehicleId?: string): Promise<void> {
  // Plaka regex'i boşlukları isteğe bağlı ve harfleri büyük/küçük duyarsız
  // kabul ediyor: '34CTP82', '34 ctp 82' ve '34 CTP 82' AYNI araç.
  const normalized = plate.replace(/\s+/g, '').toUpperCase();
  await client.query("SELECT pg_advisory_xact_lock(hashtext('vehicle-plate:' || $1 || ':' || $2))", [tenantId, normalized]);
  const existing = await client.query(
    "SELECT id FROM vehicles WHERE upper(regexp_replace(plate, '\\s', '', 'g')) = $1 AND ($2::text IS NULL OR id <> $2) LIMIT 1",
    [normalized, excludeVehicleId ?? null]
  );
  if (existing.rows.length > 0) {
    throw new ConflictError(`'${plate.trim().toUpperCase()}' plakalı bir araç zaten kayıtlı.`, {
      error: 'DUPLICATE_PLATE',
      existingVehicleId: existing.rows[0].id
    });
  }
}

/**
 * FLEET-1402 AC: "Bir UID aynı anda yalnızca bir araçla eşleşebilmelidir."
 * Önceden bu kontrol HİÇ YOKTU — assertPlateAvailable'ın AYNI deseni
 * (advisory lock + hariç-tutulan ID) burada rfid_tag için tekrarlanıyor.
 * Büyük/küçük harf VE baştaki/sondaki boşluk duyarsız (plaka normalizasyonu
 * kadar agresif DEĞİL — etiket UID'leri plaka gibi rakam/harf gruplarına
 * ayrılmıyor, iç boşluk kaldırmak anlamsız olurdu).
 */
async function assertRfidTagAvailable(client: import('pg').PoolClient, tenantId: string, rfidTag: string, excludeVehicleId?: string): Promise<void> {
  const normalized = rfidTag.trim().toUpperCase();
  await client.query("SELECT pg_advisory_xact_lock(hashtext('vehicle-rfid:' || $1 || ':' || $2))", [tenantId, normalized]);
  const existing = await client.query(
    'SELECT id FROM vehicles WHERE upper(trim(rfid_tag)) = $1 AND ($2::text IS NULL OR id <> $2) LIMIT 1',
    [normalized, excludeVehicleId ?? null]
  );
  if (existing.rows.length > 0) {
    throw new ConflictError(`'${rfidTag.trim()}' RFID etiketi zaten başka bir araca ('${existing.rows[0].id}') bağlı.`, {
      error: 'DUPLICATE_RFID_TAG',
      existingVehicleId: existing.rows[0].id
    });
  }
}

/**
 * FLEET-1401 AC: "Şantiye ataması ve atama geçmişi." Append-only — hiçbir
 * satır güncellenmez/silinmez, `writeAuditLog`'un `audit_logs` için yaptığıyla
 * AYNI ruh ama ayrı bir tabloda (audit_logs kritik İŞLEMLER için genel amaçlı;
 * bu tablo yalnızca ŞANTİYE atama geçmişini, sorgulaması/raporlaması daha
 * kolay dar bir şemayla tutar).
 */
async function writeVehicleSiteAssignment(
  client: import('pg').PoolClient,
  tenantId: string,
  vehicleId: string,
  fromSiteName: string | null,
  toSiteName: string
): Promise<void> {
  const store = getTenantStore();
  await client.query(
    `INSERT INTO vehicle_site_assignments (id, tenant_id, vehicle_id, from_site_name, to_site_name, changed_by)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [generateId('vsa'), tenantId, vehicleId, fromSiteName, toSiteName, store?.userId ?? null]
  );
}

export async function getVehicleSiteAssignmentHistory(vehicleId: string): Promise<VehicleSiteAssignmentRecord[]> {
  return withTenant(async (client) => {
    // Araç ID'si tenant izolasyonuna RLS ile tabidir — başka bir tenant'ın
    // aracı için burada 0 satır döner (var olmadığı gibi görünür), asertion
    // gerekmiyor (getCalibrationHistory ile AYNI desen).
    const result = await client.query(
      `SELECT id, vehicle_id, from_site_name, to_site_name, changed_by, changed_at
       FROM vehicle_site_assignments WHERE vehicle_id = $1 ORDER BY changed_at DESC`,
      [vehicleId]
    );
    return result.rows.map((r) => ({
      id: r.id,
      vehicleId: r.vehicle_id,
      fromSiteName: r.from_site_name,
      toSiteName: r.to_site_name,
      changedBy: r.changed_by,
      changedAt: new Date(r.changed_at).toISOString()
    }));
  });
}

async function syncVehicleDriverAssignment(
  client: import('pg').PoolClient,
  tenantId: string,
  vehicleId: string,
  plate: string,
  driverName: string | null | undefined
): Promise<void> {
  await client.query(
    'UPDATE driver_vehicle_assignments SET unassigned_at = CURRENT_TIMESTAMP WHERE vehicle_id = $1 AND tenant_id = $2 AND unassigned_at IS NULL',
    [vehicleId, tenantId]
  );

  const normalizedDriver = driverName && !UNASSIGNED_SENTINELS.has(driverName) ? driverName : null;
  if (!normalizedDriver) return;

  await client.query(
    'UPDATE driver_vehicle_assignments SET unassigned_at = CURRENT_TIMESTAMP WHERE driver_name = $1 AND tenant_id = $2 AND unassigned_at IS NULL',
    [normalizedDriver, tenantId]
  );
  const drvRes = await client.query(
    'SELECT id FROM drivers WHERE name = $1 AND tenant_id = $2 LIMIT 1',
    [normalizedDriver, tenantId]
  );
  await client.query(
    `INSERT INTO driver_vehicle_assignments (id, tenant_id, driver_id, driver_name, vehicle_id, vehicle_plate)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [generateId('dva'), tenantId, drvRes.rows[0]?.id ?? null, normalizedDriver, vehicleId, plate]
  );
}

export async function createVehicle(data: Omit<VehicleRecord, 'id' | 'tenant_id'>): Promise<VehicleRecord> {
  return withTenant(async (client, tenantId) => {
    await assertPlateAvailable(client, tenantId, data.plate);
    await assertRfidTagAvailable(client, tenantId, data.rfid_tag);
    const id = generateId('veh'); // In production, use UUID or better ID generation
    const assignedDriverName = data.assigned_driver_name && !UNASSIGNED_SENTINELS.has(data.assigned_driver_name)
      ? data.assigned_driver_name
      : null;
    const result = await client.query(
      `INSERT INTO vehicles (id, tenant_id, plate, brand_model, vehicle_type, rfid_tag, site_name, status, fuel_capacity_liters, assigned_driver_name, fuel_type, meter_type, year_of_manufacture, avg_consumption_expectation)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *`,
      [id, tenantId, data.plate, data.brand_model, data.vehicle_type, data.rfid_tag, data.site_name, data.status, data.fuel_capacity_liters ?? null, assignedDriverName, data.fuel_type ?? null, data.meter_type ?? null, data.year_of_manufacture ?? null, data.avg_consumption_expectation ?? null]
    );
    await writeVehicleSiteAssignment(client, tenantId, id, null, data.site_name);
    if (assignedDriverName) {
      await syncVehicleDriverAssignment(client, tenantId, id, data.plate, assignedDriverName);
    }
    return result.rows[0];
  });
}

export async function updateVehicle(id: string, data: Partial<VehicleRecord>): Promise<VehicleRecord> {
  return withTenant(async (client, tenantId) => {
    if (typeof data.plate === 'string') await assertPlateAvailable(client, tenantId, data.plate, id);
    if (typeof data.rfid_tag === 'string') await assertRfidTagAvailable(client, tenantId, data.rfid_tag, id);

    // FLEET-1401/1402: site_name/rfid_tag GERÇEKTEN değişiyorsa (aynı değer
    // yeniden gönderilmişse DEĞİL) sırasıyla atama geçmişine bir satır /
    // audit_logs'a bir kayıt düşürülür — güncelleme ÖNCESİ eski değerleri
    // okumak GEREKİR (buildDynamicUpdate tek sorguda üzerine yazar, eski
    // değeri geri döndürmez).
    let previousSiteName: string | null = null;
    let previousRfidTag: string | null = null;
    let previousDriverName: string | null = null;
    if (typeof data.site_name === 'string' || typeof data.rfid_tag === 'string' || data.assigned_driver_name !== undefined) {
      const current = await client.query('SELECT site_name, rfid_tag, assigned_driver_name FROM vehicles WHERE id = $1', [id]);
      if (current.rows.length === 0) throw new NotFoundError('Araç bulunamadı veya yetkiniz yok.');
      previousSiteName = current.rows[0].site_name;
      previousRfidTag = current.rows[0].rfid_tag;
      previousDriverName = current.rows[0].assigned_driver_name;
    }

    const fields: Array<{ column: string; value: unknown }> = [];
    let nextAssignedDriver: string | null | undefined;

    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue;
      if (['plate', 'brand_model', 'vehicle_type', 'rfid_tag', 'site_name', 'status', 'fuel_capacity_liters', 'fuel_type', 'meter_type', 'year_of_manufacture', 'avg_consumption_expectation'].includes(key)) {
        fields.push({ column: key, value });
      } else if (key === 'assigned_driver_name') {
        nextAssignedDriver = typeof value === 'string' && !UNASSIGNED_SENTINELS.has(value) ? value : null;
        fields.push({
          column: 'assigned_driver_name',
          value: nextAssignedDriver
        });
      }
    }

    const updated = await buildDynamicUpdate(client, 'vehicles', id, fields, 'Araç bulunamadı veya yetkiniz yok.');
    if (typeof data.site_name === 'string' && data.site_name !== previousSiteName) {
      await writeVehicleSiteAssignment(client, tenantId, id, previousSiteName, data.site_name);
    }
    if (nextAssignedDriver !== undefined && nextAssignedDriver !== previousDriverName) {
      await syncVehicleDriverAssignment(client, tenantId, id, updated.plate, nextAssignedDriver);
    }
    // FLEET-1402 AC: "Etiket geçmişi denetim için saklanmalıdır." replaceRfidCard
    // zaten kendi (kayıp/çalıntı kart) akışını audit'liyor (RFID_CARD_REPLACED)
    // — bu, o akıştan GEÇMEYEN düz bir "Düzenle" formundan yapılan etiket
    // değişimini de aynı denetim izine (audit_logs) yazar.
    if (typeof data.rfid_tag === 'string' && data.rfid_tag !== previousRfidTag) {
      await writeAuditLog(client, {
        action: 'VEHICLE_RFID_TAG_CHANGED',
        targetType: 'vehicle',
        targetId: id,
        beforeValue: { rfidTag: previousRfidTag },
        afterValue: { rfidTag: data.rfid_tag }
      });
    }
    return updated;
  });
}

/**
 * FLEET-1401 AC: "Araç silinmemeli, pasife alınmalıdır; geçmiş ikmal
 * kayıtları araca bağlıdır." Önceden bu fonksiyon GERÇEKTEN `DELETE FROM
 * vehicles` yapıyordu — frontend'in "Sil ve Kaldır" butonu bunu çağırıyordu
 * ve `vehicle_site_assignments` gibi `vehicle_id`'ye `ON DELETE CASCADE`
 * bağlı geçmiş de onunla birlikte YOK OLUYORDU; AC'nin "geçmiş korunmalı"
 * ifadesiyle DOĞRUDAN çelişiyordu. Artık aynı uç (`DELETE /vehicles/:id`,
 * bilerek DEĞİŞTİRİLMEDİ — istemci sözleşmesi aynı kalsın diye) bir SİLME
 * DEĞİL, `status = 'PASİF'` güncellemesidir: satırın kendisi, ona bağlı TÜM
 * geçmiş (ikmaller, bakım kayıtları, atama geçmişi) korunur; yalnızca aracın
 * yakıt alması engellenir (bkz. createTransaction/authorizeDispenseRequest
 * 'AKTİF' dışı kontrolü) ve normal listede PASİF olarak görünür. Geri almak
 * (reaktive etmek) mevcut "Düzenle" formundan status'u tekrar AKTİF yapmakla
 * zaten mümkündür — ayrı bir "geri getir" ucu GEREKMEZ.
 */
export async function deleteVehicle(id: string): Promise<void> {
  return withTenant(async (client) => {
    // TEST-1003'te yakalandı (o zamanki DELETE için): satır sayısı kontrol
    // edilmezse ID başka bir tenant'a ait olsa bile (RLS 0 satır etkiler ama
    // sorgu BAŞARIYLA döner) uç, hiçbir şey değişmediği halde 200 "başarılı"
    // dönerdi — AYNI kontrol, artık bir UPDATE için de geçerli.
    const result = await client.query("UPDATE vehicles SET status = 'PASİF' WHERE id = $1", [id]);
    if (result.rowCount === 0) throw new NotFoundError('Araç bulunamadı veya yetkiniz yok.');
  });
}
