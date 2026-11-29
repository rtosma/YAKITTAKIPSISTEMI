import { BadRequestError, NotFoundError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { writeAuditLog } from '../../../utils/auditLog';
import { withTenant } from '../../withTenant';
import { validateTaxId } from '../../../compliance/taxIdValidation';
import { getEInvoiceObligation } from '../../../services/taxpayerRegistryService';

// ============================================================================
// COMP-605: MÜKELLEF (VKN/TCKN) DOĞRULAMA + ALICI BİLGİSİ KONTROLÜ
// ============================================================================

const RECIPIENT_REQUIRED_FIELDS = ['title', 'address', 'tax_office'] as const;

export interface RecipientTaxpayerRecord {
  id: string;
  tenant_id: string;
  tax_id: string;
  tax_id_type: string;
  title: string | null;
  address: string | null;
  tax_office: string | null;
  is_einvoice_obligated: boolean | null;
  obligation_checked_at: string | null;
  obligation_source: string | null;
  missing_fields: string[];
  status: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

function computeMissingRecipientFields(data: { title?: string; address?: string; taxOffice?: string }): string[] {
  const missing: string[] = [];
  if (!data.title || !data.title.trim()) missing.push('title');
  if (!data.address || !data.address.trim()) missing.push('address');
  if (!data.taxOffice || !data.taxOffice.trim()) missing.push('tax_office');
  return missing;
}

/**
 * COMP-605 — alıcı mükellef kaydı oluşturur/günceller. VKN/TCKN algoritmik
 * doğrulamadan geçmezse INVALID (AC). Kayıt oluşur ama unvan/adres/vergi
 * dairesi eksikse `missing_fields` uyarısıyla döner (AC: "eksik alan uyarısı").
 * e-İrsaliye mükellefiyeti sorgulanıp saklanır.
 */
export async function upsertRecipientTaxpayer(
  data: { taxId: string; title?: string; address?: string; taxOffice?: string; status?: string },
  createdByUserId: string
): Promise<{ recipient: RecipientTaxpayerRecord; obligation: { obligated: boolean; source: string; checkedAt: string }; warnings: string[] }> {
  const v = validateTaxId(data.taxId);
  if (!v.ok) {
    throw new BadRequestError(`VKN/TCKN geçersiz: ${v.reason}`, { error: 'INVALID_TAX_ID', taxId: v.normalized, kind: v.kind });
  }
  const oblig = await getEInvoiceObligation(v.normalized);
  const missing = computeMissingRecipientFields(data);

  return withTenant(async (client, tenantId) => {
    const res = await client.query(
      `INSERT INTO recipient_taxpayers
         (id, tenant_id, tax_id, tax_id_type, title, address, tax_office, is_einvoice_obligated, obligation_checked_at, obligation_source, missing_fields, status, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,CURRENT_TIMESTAMP,$9,$10,$11,$12)
       ON CONFLICT (tenant_id, tax_id) DO UPDATE SET
         tax_id_type = EXCLUDED.tax_id_type,
         title = EXCLUDED.title,
         address = EXCLUDED.address,
         tax_office = EXCLUDED.tax_office,
         is_einvoice_obligated = EXCLUDED.is_einvoice_obligated,
         obligation_checked_at = CURRENT_TIMESTAMP,
         obligation_source = EXCLUDED.obligation_source,
         missing_fields = EXCLUDED.missing_fields,
         status = EXCLUDED.status,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [
        generateId('rcpt'), tenantId, v.normalized, v.kind, data.title ?? null, data.address ?? null,
        data.taxOffice ?? null, oblig.obligated, oblig.source, missing, data.status ?? 'AKTİF', createdByUserId
      ]
    );
    await writeAuditLog(client, {
      action: 'RECIPIENT_TAXPAYER_UPSERTED',
      targetType: 'recipient_taxpayer',
      targetId: res.rows[0].id,
      afterValue: { taxId: v.normalized, kind: v.kind, obligated: oblig.obligated, missingFields: missing }
    });

    const warnings: string[] = [];
    if (missing.length > 0) warnings.push(`Eksik zorunlu alan(lar): ${missing.join(', ')}. Bu alanlar tamamlanmadan e-İrsaliye reddedilebilir.`);
    if (!oblig.obligated) warnings.push('Bu alıcı e-İrsaliye mükellefi değil — belge kesilirse KAĞIT süreç işaretlenir.');
    return { recipient: res.rows[0], obligation: { obligated: oblig.obligated, source: oblig.source, checkedAt: oblig.checkedAt }, warnings };
  });
}

export async function getRecipientTaxpayers(): Promise<RecipientTaxpayerRecord[]> {
  return withTenant(async (client) => {
    const res = await client.query('SELECT * FROM recipient_taxpayers ORDER BY created_at DESC');
    return res.rows;
  });
}

export async function getRecipientTaxpayer(id: string): Promise<RecipientTaxpayerRecord> {
  return withTenant(async (client) => {
    const res = await client.query('SELECT * FROM recipient_taxpayers WHERE id = $1', [id]);
    if (res.rows.length === 0) throw new NotFoundError('Alıcı kaydı bulunamadı.');
    return res.rows[0];
  });
}

/** COMP-605 — mükellefiyet durumunu entegratörden (taklit) yeniden sorgular. */
export async function refreshRecipientObligation(id: string): Promise<RecipientTaxpayerRecord> {
  return withTenant(async (client) => {
    const cur = await client.query('SELECT tax_id FROM recipient_taxpayers WHERE id = $1', [id]);
    if (cur.rows.length === 0) throw new NotFoundError('Alıcı kaydı bulunamadı.');
    const oblig = await getEInvoiceObligation(cur.rows[0].tax_id, true);
    const res = await client.query(
      `UPDATE recipient_taxpayers SET is_einvoice_obligated = $2, obligation_checked_at = CURRENT_TIMESTAMP, obligation_source = $3, updated_at = CURRENT_TIMESTAMP
        WHERE id = $1 RETURNING *`,
      [id, oblig.obligated, oblig.source]
    );
    return res.rows[0];
  });
}
