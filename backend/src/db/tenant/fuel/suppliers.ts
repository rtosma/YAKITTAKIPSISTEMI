import { ConflictError, BadRequestError, NotFoundError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { writeAuditLog } from '../../../utils/auditLog';
import { withTenant } from '../../withTenant';
import { validateTaxId } from '../../../compliance/taxIdValidation';
import type { FuelIntakeRecord } from './fuelIntakes';

// ============================================================================
// INV-1502: TEDARİKÇİ TANIMI VE YAKIT ALIM İRSALİYESİ
// ============================================================================

export interface SupplierRecord {
  id: string;
  tenant_id: string;
  name: string;
  vkn: string;
  contact_phone: string | null;
  contact_email: string | null;
  contact_address: string | null;
  contract_info: string | null;
  status: string;
  created_by: string;
  created_at: string;
}

function rethrowSupplierVknConflict(err: any): never {
  if (err?.code === '23505' && String(err?.constraint).includes('vkn')) {
    throw new ConflictError('Bu VKN ile kayıtlı bir tedarikçi zaten var.', { error: 'SUPPLIER_VKN_TAKEN' });
  }
  throw err;
}

/**
 * INV-1502 — tedarikçi kartı oluşturur. VKN, COMP-605'in GİB algoritmik
 * doğrulamasından (aynı `validateTaxId`) geçmezse reddedilir — iki farklı
 * ticket aynı VKN doğrulama ihtiyacını paylaşıyor, kod TEKRARLANMADI.
 */
export async function createSupplier(
  data: { name: string; vkn: string; contactPhone?: string; contactEmail?: string; contactAddress?: string; contractInfo?: string },
  createdByUserId: string
): Promise<SupplierRecord> {
  const v = validateTaxId(data.vkn);
  if (!v.ok || v.kind !== 'VKN') {
    throw new BadRequestError(`VKN geçersiz: ${v.reason ?? 'tedarikçi bir şirket olmalı (10 haneli VKN, TCKN değil).'}`, { error: 'INVALID_VKN' });
  }
  return withTenant(async (client, tenantId) => {
    const id = generateId('supp');
    try {
      const res = await client.query(
        `INSERT INTO suppliers (id, tenant_id, name, vkn, contact_phone, contact_email, contact_address, contract_info, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         RETURNING *`,
        [id, tenantId, data.name, v.normalized, data.contactPhone ?? null, data.contactEmail ?? null, data.contactAddress ?? null, data.contractInfo ?? null, createdByUserId]
      );
      await writeAuditLog(client, { action: 'SUPPLIER_CREATED', targetType: 'supplier', targetId: id, afterValue: { name: data.name, vkn: v.normalized } });
      return res.rows[0] as SupplierRecord;
    } catch (err: any) {
      rethrowSupplierVknConflict(err);
    }
  });
}

export async function updateSupplier(
  supplierId: string,
  data: { name?: string; vkn?: string; contactPhone?: string | null; contactEmail?: string | null; contactAddress?: string | null; contractInfo?: string | null; status?: string }
): Promise<SupplierRecord> {
  let normalizedVkn: string | undefined;
  if (data.vkn !== undefined) {
    const v = validateTaxId(data.vkn);
    if (!v.ok || v.kind !== 'VKN') {
      throw new BadRequestError(`VKN geçersiz: ${v.reason ?? 'tedarikçi bir şirket olmalı (10 haneli VKN).'}`, { error: 'INVALID_VKN' });
    }
    normalizedVkn = v.normalized;
  }
  return withTenant(async (client) => {
    const fields: string[] = [];
    const values: any[] = [];
    const push = (col: string, val: any) => { values.push(val); fields.push(`${col} = $${values.length}`); };
    if (data.name !== undefined) push('name', data.name);
    if (normalizedVkn !== undefined) push('vkn', normalizedVkn);
    if (data.contactPhone !== undefined) push('contact_phone', data.contactPhone);
    if (data.contactEmail !== undefined) push('contact_email', data.contactEmail);
    if (data.contactAddress !== undefined) push('contact_address', data.contactAddress);
    if (data.contractInfo !== undefined) push('contract_info', data.contractInfo);
    if (data.status !== undefined) push('status', data.status);
    if (fields.length === 0) {
      const cur = await client.query('SELECT * FROM suppliers WHERE id = $1', [supplierId]);
      if (cur.rows.length === 0) throw new NotFoundError('Tedarikçi bulunamadı.');
      return cur.rows[0] as SupplierRecord;
    }
    values.push(supplierId);
    try {
      const res = await client.query(`UPDATE suppliers SET ${fields.join(', ')} WHERE id = $${values.length} RETURNING *`, values);
      if (res.rows.length === 0) throw new NotFoundError('Tedarikçi bulunamadı.');
      return res.rows[0] as SupplierRecord;
    } catch (err: any) {
      rethrowSupplierVknConflict(err);
    }
  });
}

export async function getSuppliers(): Promise<SupplierRecord[]> {
  return withTenant(async (client) => {
    const res = await client.query('SELECT * FROM suppliers ORDER BY name ASC');
    return res.rows;
  });
}

export async function getSupplier(supplierId: string): Promise<SupplierRecord> {
  return withTenant(async (client) => {
    const res = await client.query('SELECT * FROM suppliers WHERE id = $1', [supplierId]);
    if (res.rows.length === 0) throw new NotFoundError('Tedarikçi bulunamadı.');
    return res.rows[0];
  });
}

export interface FuelPurchaseWaybillRecord {
  id: string;
  tenant_id: string;
  supplier_id: string;
  waybill_no: string;
  delivery_date: string;
  subtotal_amount: string;
  kdv_amount: string;
  otv_amount: string;
  total_amount: string;
  waybill_image_url: string | null;
  note: string | null;
  created_by: string;
  created_at: string;
}

/**
 * INV-1502 — alım irsaliyesi BAŞLIĞI oluşturur (Teknik Not: "bir irsaliye
 * birden çok tanka boşaltılabilir" — bu başlık, sonradan recordFuelIntake'e
 * `waybillId` ile birden çok kez, her seferinde farklı bir tank için,
 * bağlanabilir; bkz. FUEL-408 bölümü). AC: "Aynı tedarikçide mükerrer irsaliye
 * numarası reddedilmelidir" — DB'deki (tenant_id, supplier_id, waybill_no)
 * UNIQUE kısıtı tarafından uygulanır (23505 → dostane 409).
 */
export async function createFuelPurchaseWaybill(
  data: {
    supplierId: string;
    waybillNo: string;
    deliveryDate: string;
    subtotalAmount: number;
    kdvAmount: number;
    otvAmount?: number;
    totalAmount: number;
    waybillImageUrl?: string;
    note?: string;
  },
  createdByUserId: string
): Promise<FuelPurchaseWaybillRecord> {
  return withTenant(async (client, tenantId) => {
    const supplierRes = await client.query('SELECT id FROM suppliers WHERE id = $1', [data.supplierId]);
    if (supplierRes.rows.length === 0) throw new NotFoundError('Tedarikçi bulunamadı.', { error: 'SUPPLIER_NOT_FOUND' });

    const id = generateId('wb');
    try {
      const res = await client.query(
        `INSERT INTO fuel_purchase_waybills
           (id, tenant_id, supplier_id, waybill_no, delivery_date, subtotal_amount, kdv_amount, otv_amount, total_amount, waybill_image_url, note, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         RETURNING *`,
        [
          id, tenantId, data.supplierId, data.waybillNo, data.deliveryDate, data.subtotalAmount,
          data.kdvAmount, data.otvAmount ?? 0, data.totalAmount, data.waybillImageUrl ?? null, data.note ?? null, createdByUserId
        ]
      );
      await writeAuditLog(client, {
        action: 'FUEL_PURCHASE_WAYBILL_CREATED',
        targetType: 'fuel_purchase_waybill',
        targetId: id,
        afterValue: { supplierId: data.supplierId, waybillNo: data.waybillNo, totalAmount: data.totalAmount }
      });
      return res.rows[0] as FuelPurchaseWaybillRecord;
    } catch (err: any) {
      if (err?.code === '23505' && String(err?.constraint).includes('waybill_no')) {
        throw new ConflictError(
          `'${data.waybillNo}' numaralı irsaliye bu tedarikçi için zaten kayıtlı.`,
          { error: 'DUPLICATE_SUPPLIER_WAYBILL' }
        );
      }
      throw err;
    }
  });
}

/** İrsaliye başlığı + ona bağlı (bir veya birden çok tanka) TÜM dolum satırları. */
export async function getFuelPurchaseWaybill(waybillId: string): Promise<{ waybill: FuelPurchaseWaybillRecord; intakes: FuelIntakeRecord[] }> {
  return withTenant(async (client) => {
    const wbRes = await client.query('SELECT * FROM fuel_purchase_waybills WHERE id = $1', [waybillId]);
    if (wbRes.rows.length === 0) throw new NotFoundError('İrsaliye bulunamadı.');
    const intakesRes = await client.query('SELECT * FROM fuel_intake_receipts WHERE waybill_id = $1 ORDER BY created_at ASC', [waybillId]);
    return { waybill: wbRes.rows[0], intakes: intakesRes.rows };
  });
}

/**
 * AC: "Tedarikçi bazlı alım geçmişi ve fiyat karşılaştırması." — o tedarikçiye
 * ait tüm irsaliyeler + her birinin (waybill_id ile bağlı) dolum satırlarındaki
 * unitPrice'lar; ortalama birim fiyat, en düşük/en yüksek karşılaştırma için.
 */
export async function getSupplierPurchaseHistory(supplierId: string): Promise<{
  supplier: SupplierRecord;
  waybills: (FuelPurchaseWaybillRecord & { intakeCount: number; totalLiters: number; avgUnitPrice: number | null })[];
  avgUnitPriceOverall: number | null;
}> {
  return withTenant(async (client) => {
    const supplierRes = await client.query('SELECT * FROM suppliers WHERE id = $1', [supplierId]);
    if (supplierRes.rows.length === 0) throw new NotFoundError('Tedarikçi bulunamadı.');

    const res = await client.query(
      `SELECT w.*,
              COUNT(fir.id)::int AS intake_count,
              COALESCE(SUM(fir.added_liters), 0)::numeric AS total_liters,
              AVG(fir.unit_price) AS avg_unit_price
         FROM fuel_purchase_waybills w
         LEFT JOIN fuel_intake_receipts fir ON fir.waybill_id = w.id
        WHERE w.supplier_id = $1
        GROUP BY w.id
        ORDER BY w.delivery_date DESC, w.created_at DESC`,
      [supplierId]
    );
    const waybills = res.rows.map((r) => ({
      ...r,
      intakeCount: r.intake_count,
      totalLiters: Number(r.total_liters),
      avgUnitPrice: r.avg_unit_price !== null ? Number(r.avg_unit_price) : null
    }));
    const pricedWaybills = waybills.filter((w) => w.avgUnitPrice !== null);
    const avgUnitPriceOverall = pricedWaybills.length > 0
      ? Number((pricedWaybills.reduce((sum, w) => sum + w.avgUnitPrice!, 0) / pricedWaybills.length).toFixed(4))
      : null;
    return { supplier: supplierRes.rows[0], waybills, avgUnitPriceOverall };
  });
}
