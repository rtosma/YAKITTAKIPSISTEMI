import crypto from 'crypto';
import { NotFoundError, BadRequestError, ConflictError } from '../../../utils/errors';
import { writeAuditLog } from '../../../utils/auditLog';
import { withTenant } from '../../withTenant';
import {
  allocateDespatchAdviceDocumentNumber,
  deriveDespatchAdviceFields,
  resolveActiveDespatchAdviceDocument
} from './despatchDocuments';

// ============================================================================
// COMP-603: e-İRSALİYE RED/İPTAL SENARYOSU + YENİDEN GÖNDERİM (DÜZELTME)
// ============================================================================

// Gerçek GİB e-İrsaliye/e-Fatura sisteminde iptal, belgenin GİB'e iletildiği
// günü izleyen belirli bir süreyle sınırlıdır (belge türüne göre değişir).
// Ticket kesin bir süre vermiyor — 72 saat, "gönderildikten kısa süre sonra"
// gerçeğine makul bir yaklaşım olarak seçildi (Bilinçli sapma, ticket'ta yok).
const DESPATCH_ADVICE_CANCELLATION_WINDOW_HOURS = 72;

export interface DespatchAdviceStatusRecord {
  despatchAdviceDocumentId: string;
  transactionId: string;
  documentNumber: string;
  status: 'ISSUED' | 'REJECTED' | 'CANCELLED' | 'SUPERSEDED';
  rejectReason: string | null;
  rejectedAt: string | null;
  cancelReason: string | null;
  cancellationCertificateRef: string | null;
  cancelledAt: string | null;
  supersededByDocumentId: string | null;
  supersededByDocumentNumber: string | null;
}

function mapDespatchAdviceStatusRow(row: any, documentNumber: string, supersededByDocumentNumber: string | null = null): DespatchAdviceStatusRecord {
  return {
    despatchAdviceDocumentId: row.despatch_advice_document_id,
    transactionId: row.transaction_id,
    documentNumber,
    status: row.status,
    rejectReason: row.reject_reason,
    rejectedAt: row.rejected_at,
    cancelReason: row.cancel_reason,
    cancellationCertificateRef: row.cancellation_certificate_ref,
    cancelledAt: row.cancelled_at,
    supersededByDocumentId: row.superseded_by_document_id,
    supersededByDocumentNumber
  };
}

/**
 * Aktif belgenin durum satırını LAZY olarak var eder (COMP-602.1'den önceki
 * belgelerin hiç durum satırı yoktur — ilk erişimde ISSUED olarak yaratılır)
 * ve `FOR UPDATE` ile kilitler — reject/cancel/resubmit arasındaki yarışı
 * önler (aynı belge için iki eşzamanlı istek).
 */
async function lockOrCreateDespatchAdviceStatus(client: any, tenantId: string, activeDoc: any): Promise<any> {
  await client.query(
    `INSERT INTO despatch_advice_documents_status (despatch_advice_document_id, tenant_id, transaction_id)
     VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [activeDoc.id, tenantId, activeDoc.transaction_id]
  );
  const res = await client.query(
    'SELECT * FROM despatch_advice_documents_status WHERE despatch_advice_document_id = $1 FOR UPDATE',
    [activeDoc.id]
  );
  return res.rows[0];
}

async function resolveActiveDocOrThrow(client: any, tenantId: string, transactionId: string, siteRestriction?: string): Promise<any> {
  // Şantiye kapsaması + "hiç ikmal yok" ayrımı diğer tüm despatch fonksiyonlarıyla
  // AYNI (NotFoundError, 403 değil — ID sızıntısı önlenir).
  const txRes = await client.query('SELECT site_name FROM transactions WHERE id = $1', [transactionId]);
  if (txRes.rows.length === 0 || (siteRestriction && txRes.rows[0].site_name !== siteRestriction)) {
    throw new NotFoundError('İkmal kaydı bulunamadı.');
  }
  const active = await resolveActiveDespatchAdviceDocument(client, tenantId, transactionId);
  if (!active) {
    throw new NotFoundError('Bu ikmal için henüz üretilmiş bir e-İrsaliye yok — önce POST /transactions/:id/e-irsaliye/transmit ile kuyruğa alın.');
  }
  return active;
}

export async function getDespatchAdviceStatus(transactionId: string, siteRestriction?: string): Promise<DespatchAdviceStatusRecord> {
  return withTenant(async (client, tenantId) => {
    const active = await resolveActiveDocOrThrow(client, tenantId, transactionId, siteRestriction);
    const status = await lockOrCreateDespatchAdviceStatus(client, tenantId, active);
    return mapDespatchAdviceStatusRow(status, active.document_number);
  });
}

/**
 * Alıcının belgeyi reddettiğini kaydeder (AC: "Red sebepleri kaydedilip
 * kullanıcıya anlaşılır biçimde gösterilmelidir"). Yalnızca GERÇEKTEN
 * gönderilmiş (despatch_advice_transmissions.status='SENT') bir belge
 * reddedilebilir — hiç gönderilmemiş bir belgeyi "alıcı reddetti" demek
 * anlamsızdır.
 */
export async function rejectDespatchAdvice(transactionId: string, reason: string, siteRestriction?: string): Promise<DespatchAdviceStatusRecord> {
  return withTenant(async (client, tenantId) => {
    const active = await resolveActiveDocOrThrow(client, tenantId, transactionId, siteRestriction);
    const sent = await client.query(
      "SELECT 1 FROM despatch_advice_transmissions WHERE tenant_id = $1 AND despatch_advice_document_id = $2 AND status = 'SENT'",
      [tenantId, active.id]
    );
    if (sent.rows.length === 0) {
      throw new BadRequestError(
        'Bu belge henüz entegratöre GÖNDERİLMEDİ (SENT) — gönderilmemiş bir belge reddedilemez.',
        { error: 'NOT_YET_TRANSMITTED' }
      );
    }
    const statusRow = await lockOrCreateDespatchAdviceStatus(client, tenantId, active);
    if (statusRow.status !== 'ISSUED') {
      throw new ConflictError(`Belge zaten '${statusRow.status}' durumunda — tekrar reddedilemez.`, { error: 'INVALID_STATUS_TRANSITION', currentStatus: statusRow.status });
    }
    const updated = await client.query(
      `UPDATE despatch_advice_documents_status
         SET status = 'REJECTED', reject_reason = $2, rejected_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE despatch_advice_document_id = $1 RETURNING *`,
      [active.id, reason]
    );
    await writeAuditLog(client, {
      action: 'DESPATCH_ADVICE_REJECTED',
      targetType: 'despatch_advice_document',
      targetId: active.id,
      afterValue: { documentNumber: active.document_number, reason }
    });
    return mapDespatchAdviceStatusRow(updated.rows[0], active.document_number);
  });
}

/**
 * İhraç eden tarafın belgeyi iptal etmesi — sertifika/imza yerine (bu ortamda
 * gerçek bir HSM/PKI yok, COMP-601'in XAdES notuyla AYNI gerekçe) simüle
 * edilmiş bir iptal referansı üretir. Yasal süre penceresi dışında reddedilir.
 */
export async function cancelDespatchAdvice(transactionId: string, reason: string, siteRestriction?: string): Promise<DespatchAdviceStatusRecord> {
  return withTenant(async (client, tenantId) => {
    const active = await resolveActiveDocOrThrow(client, tenantId, transactionId, siteRestriction);
    const ageHours = (Date.now() - new Date(active.created_at).getTime()) / (60 * 60 * 1000);
    if (ageHours > DESPATCH_ADVICE_CANCELLATION_WINDOW_HOURS) {
      throw new BadRequestError(
        `Belge iptal süresi (${DESPATCH_ADVICE_CANCELLATION_WINDOW_HOURS} saat) aşıldı — artık yalnızca reddedilip yeniden gönderilebilir.`,
        { error: 'CANCELLATION_WINDOW_EXPIRED' }
      );
    }
    const statusRow = await lockOrCreateDespatchAdviceStatus(client, tenantId, active);
    if (statusRow.status === 'CANCELLED' || statusRow.status === 'SUPERSEDED') {
      throw new ConflictError(`Belge zaten '${statusRow.status}' durumunda — tekrar iptal edilemez.`, { error: 'INVALID_STATUS_TRANSITION', currentStatus: statusRow.status });
    }
    const certificateRef = `IPTAL-${active.document_number}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const updated = await client.query(
      `UPDATE despatch_advice_documents_status
         SET status = 'CANCELLED', cancel_reason = $2, cancellation_certificate_ref = $3, cancelled_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE despatch_advice_document_id = $1 RETURNING *`,
      [active.id, reason, certificateRef]
    );
    await writeAuditLog(client, {
      action: 'DESPATCH_ADVICE_CANCELLED',
      targetType: 'despatch_advice_document',
      targetId: active.id,
      afterValue: { documentNumber: active.document_number, reason, certificateRef }
    });
    return mapDespatchAdviceStatusRow(updated.rows[0], active.document_number);
  });
}

export interface DespatchAdviceResubmission {
  previousDocumentId: string;
  previousDocumentNumber: string;
  newDocumentId: string;
  newDocumentNumber: string;
  newEttn: string;
}

/**
 * AC: "Düzeltilen belgeler YENİ belge numarasıyla yeniden gönderilmelidir."
 * Yalnızca REDDEDİLMİŞ veya İPTAL EDİLMİŞ bir belge düzeltilebilir. Alıcı/
 * teslim yöntemi ÖNCEKİ belgeden KORUNUR (ticket alıcı değişikliğinden söz
 * etmiyor — yalnızca "düzeltme" istiyor). Yeni belge otomatik OLARAK
 * iletim kuyruğuna EKLENMEZ — çağıran ayrıca POST .../transmit çağırmalı
 * (COMP-602.1 ile AYNI kompozisyon: her adım kendi sorumluluğunda).
 */
export async function resubmitDespatchAdvice(transactionId: string, siteRestriction?: string): Promise<DespatchAdviceResubmission> {
  return withTenant(async (client, tenantId) => {
    const active = await resolveActiveDocOrThrow(client, tenantId, transactionId, siteRestriction);
    const statusRow = await lockOrCreateDespatchAdviceStatus(client, tenantId, active);
    if (statusRow.status !== 'REJECTED' && statusRow.status !== 'CANCELLED') {
      throw new ConflictError(
        `Yalnızca REDDEDİLMİŞ veya İPTAL EDİLMİŞ bir belge yeniden gönderilebilir (mevcut durum: '${statusRow.status}').`,
        { error: 'INVALID_STATUS_TRANSITION', currentStatus: statusRow.status }
      );
    }

    const f = await deriveDespatchAdviceFields(client, tenantId, transactionId, siteRestriction, active.recipient_tax_id);
    await client.query("SELECT pg_advisory_xact_lock(hashtext('despatch:' || $1))", [tenantId]);
    const allocated = await allocateDespatchAdviceDocumentNumber(
      client,
      tenantId,
      f.tx,
      active.recipient_tax_id,
      active.delivery_mode,
      true,
      active.id
    );
    await client.query(
      `INSERT INTO despatch_advice_documents_status (despatch_advice_document_id, tenant_id, transaction_id)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [allocated.id, tenantId, transactionId]
    );
    await client.query(
      `UPDATE despatch_advice_documents_status
         SET status = 'SUPERSEDED', superseded_by_document_id = $2, updated_at = CURRENT_TIMESTAMP
       WHERE despatch_advice_document_id = $1`,
      [active.id, allocated.id]
    );
    await writeAuditLog(client, {
      action: 'DESPATCH_ADVICE_RESUBMITTED',
      targetType: 'despatch_advice_document',
      targetId: allocated.id,
      beforeValue: { previousDocumentId: active.id, previousDocumentNumber: active.document_number },
      afterValue: { newDocumentNumber: allocated.documentNumber }
    });
    return {
      previousDocumentId: active.id,
      previousDocumentNumber: active.document_number,
      newDocumentId: allocated.id,
      newDocumentNumber: allocated.documentNumber,
      newEttn: allocated.ettn
    };
  });
}
