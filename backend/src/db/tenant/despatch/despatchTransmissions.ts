import { ConflictError, NotFoundError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { writeAuditLog } from '../../../utils/auditLog';
import { logger } from '../../../utils/logger';
import { withTenant } from '../../withTenant';
import { redisPool } from '../../redisPool';
import { generateDespatchAdviceXml } from '../../../compliance/despatchAdviceXmlService';
import { getIntegratorAdapter } from '../../../compliance/integratorAdapter';
import { prepareDespatchAdviceCore, resolveActiveDespatchAdviceDocument } from './despatchDocuments';
import { raiseAlarm } from '../monitoring/alarms';

// ============================================================================
// COMP-602.1: ENTEGRATÖR ADAPTÖR ARAYÜZÜ, İLETİM KUYRUĞU + BELGE SAKLAMA
// ============================================================================

/**
 * COMP-602.1 AC: "sağlayıcı değişimi yalnızca adapter sınıfı değişikliğiyle
 * olmalıdır." Ticket NestJS + BullMQ + S3 öneriyor; bu kod tabanında hiçbiri
 * yok. Gönderim sırası SEQUENTIAL bir setInterval süpürücüsüyle (aşağıda,
 * index.ts'teki diğer tüm süpürücülerle AYNI desen) korunur — BullMQ'nun
 * "tek worker eşzamanlılığı" gereksinimini tek bir Node process'in doğal
 * sıralı `for` döngüsüyle karşılıyoruz (yatay ölçeklenmiş çoklu backend
 * instance'ı bu ortamda YOK, dolayısıyla dağıtık kilit gerekmiyor).
 * S3-uyumlu depolama yerine imzalanmış çıktı (xml_snapshot) doğrudan bu
 * tabloya yazılır — belge bir yasal kayıttır (GİB denetim gereği), bu yüzden
 * bu tablo da despatch_advice_documents gibi UPDATE/DELETE'ten korunacak
 * KALICI bir sütun (xml_snapshot) taşır; yalnızca durum makinesi alanları
 * (status/attempt_count/last_error/provider_reference/sent_at) değişebilir.
 */
export interface DespatchAdviceTransmissionRecord {
  id: string;
  tenantId: string;
  despatchAdviceDocumentId: string;
  transactionId: string;
  documentNumber: string;
  provider: string;
  status: 'QUEUED' | 'SENDING' | 'SENT' | 'FAILED';
  attemptCount: number;
  lastError: string | null;
  providerReference: string | null;
  queuedAt: string;
  sentAt: string | null;
  updatedAt: string;
  /** COMP-602.2 — GİB'in (mock entegratör üzerinden) bildirdiği durum kodu/açıklaması. NULL = henüz yoklanmadı. */
  gibStatusCode: string | null;
  gibStatusDescription: string | null;
  gibStatusCheckedAt: string | null;
}

const DESPATCH_TRANSMISSION_MAX_ATTEMPTS = 5;
const DESPATCH_TRANSMISSION_SWEEP_BATCH_SIZE = 20;

function mapDespatchTransmissionRow(row: any): DespatchAdviceTransmissionRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    despatchAdviceDocumentId: row.despatch_advice_document_id,
    transactionId: row.transaction_id,
    documentNumber: row.document_number,
    provider: row.provider,
    status: row.status,
    attemptCount: row.attempt_count,
    lastError: row.last_error,
    providerReference: row.provider_reference,
    queuedAt: row.queued_at,
    sentAt: row.sent_at,
    updatedAt: row.updated_at,
    gibStatusCode: row.gib_status_code,
    gibStatusDescription: row.gib_status_description,
    gibStatusCheckedAt: row.gib_status_checked_at
  };
}

/**
 * e-İrsaliye'yi (idempotent şekilde) hazırlar, UBL XML'ini üretip XSD'ye karşı
 * doğrular ve iletim kuyruğuna alır — tamamı TEK transaction'da (belge no
 * tahsisi ile kuyruğa alma arasında yarış olmasın diye). Aynı belge için
 * tekrar çağrılırsa (ON CONFLICT) kuyruktaki MEVCUT satır döner — yeniden
 * kuyruğa eklenmez (COMP-603'ün konusu olan "yeniden gönderim" burada değil).
 */
export async function enqueueDespatchAdviceTransmission(
  transactionId: string,
  siteRestriction: string | undefined,
  recipientTaxId: string | null | undefined
): Promise<DespatchAdviceTransmissionRecord> {
  return withTenant(async (client, tenantId) => {
    const prep = await prepareDespatchAdviceCore(client, tenantId, transactionId, siteRestriction, recipientTaxId);
    if (prep.deliveryMode === 'KAGIT') {
      throw new ConflictError(
        'Alıcı e-İrsaliye mükellefi değil (KAĞIT süreç) — elektronik iletim kuyruğuna alınamaz.',
        { error: 'RECIPIENT_NOT_EINVOICE_OBLIGATED' }
      );
    }

    // COMP-603: transaction_id artık TEK bir belgeye karşılık gelmeyebilir
    // (reddedilip yeniden gönderilmiş olabilir) — AKTİF (supersede edilmemiş)
    // belge çözülür; prepareDespatchAdviceCore zaten AYNI çözümlemeyi
    // kullandığı için `prep.documentNumber` burada dönen belgeyle tutarlıdır.
    const activeDoc = await resolveActiveDespatchAdviceDocument(client, tenantId, transactionId);
    const despatchAdviceDocumentId: string = activeDoc.id;

    const existing = await client.query(
      'SELECT * FROM despatch_advice_transmissions WHERE tenant_id = $1 AND despatch_advice_document_id = $2',
      [tenantId, despatchAdviceDocumentId]
    );
    if (existing.rows.length > 0) {
      return mapDespatchTransmissionRow(existing.rows[0]);
    }

    const xml = await generateDespatchAdviceXml(prep);
    const id = generateId('dtx');
    const inserted = await client.query(
      `INSERT INTO despatch_advice_transmissions
         (id, tenant_id, despatch_advice_document_id, transaction_id, document_number, ettn, vehicle_plate, provider, status, xml_snapshot)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'QUEUED', $9)
       RETURNING *`,
      [id, tenantId, despatchAdviceDocumentId, transactionId, prep.documentNumber, prep.ettn, prep.vehiclePlate, getIntegratorAdapter().providerName, xml]
    );
    await writeAuditLog(client, {
      action: 'DESPATCH_ADVICE_TRANSMISSION_QUEUED',
      targetType: 'despatch_advice_transmission',
      targetId: id,
      afterValue: { documentNumber: prep.documentNumber, transactionId }
    });
    return mapDespatchTransmissionRow(inserted.rows[0]);
  });
}

export async function getDespatchAdviceTransmissions(
  filter: { status?: string; transactionId?: string } = {}
): Promise<DespatchAdviceTransmissionRecord[]> {
  return withTenant(async (client, tenantId) => {
    const conditions: string[] = ['tenant_id = $1'];
    const params: any[] = [tenantId];
    if (filter.status) {
      params.push(filter.status);
      conditions.push(`status = $${params.length}`);
    }
    if (filter.transactionId) {
      params.push(filter.transactionId);
      conditions.push(`transaction_id = $${params.length}`);
    }
    const res = await client.query(
      `SELECT * FROM despatch_advice_transmissions WHERE ${conditions.join(' AND ')} ORDER BY queued_at DESC LIMIT 200`,
      params
    );
    return res.rows.map(mapDespatchTransmissionRow);
  });
}

export async function getDespatchAdviceTransmission(id: string): Promise<DespatchAdviceTransmissionRecord> {
  return withTenant(async (client, tenantId) => {
    const res = await client.query('SELECT * FROM despatch_advice_transmissions WHERE tenant_id = $1 AND id = $2', [tenantId, id]);
    if (res.rows.length === 0) throw new NotFoundError('İletim kaydı bulunamadı.');
    return mapDespatchTransmissionRow(res.rows[0]);
  });
}

// ============================================================================
// COMP-602.2 (#128): DEVRE KESİCİ + EXPONENTIAL BACKOFF
// ============================================================================

// AC: "5 ardışık hatadan sonra devre açılmalı." DESPATCH_TRANSMISSION_MAX_ATTEMPTS
// (bir BELGENİN kendi deneme sınırı) ile AYNI DEĞER ama KAVRAMSAL OLARAK FARKLI
// bir sayaç: devre kesici, TÜM belgeler/tenant'lar arasında PAYLAŞILAN entegratör
// sağlığını izler (Redis'te GLOBAL tek anahtar — entegratör tek bir dış servistir,
// tenant'a özgü değildir); bir belgenin kendi deneme sayısını DEĞİL.
const CIRCUIT_FAILURE_THRESHOLD = 5;
// Devre açıldıktan bu kadar sonra yarı-açık (TEK deneme) izin verilir. Ticket
// kesin bir süre vermiyor — Bilinçli sapma: 60 sn (index.ts'teki sweep periyoduyla
// aynı mertebe — yarı-açık deneme normal bir sonraki tur ile örtüşsün diye).
const CIRCUIT_HALF_OPEN_AFTER_MS = 60_000;
const CIRCUIT_STATE_KEY = 'despatch:integrator:circuit';

type CircuitBreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';
export interface DespatchIntegratorCircuitStatus {
  state: CircuitBreakerState;
  consecutiveFailures: number;
  openedAt: string | null;
  nextRetryAt: string | null;
}
const CIRCUIT_CLOSED_DEFAULT: DespatchIntegratorCircuitStatus = { state: 'CLOSED', consecutiveFailures: 0, openedAt: null, nextRetryAt: null };

async function readCircuitBreaker(): Promise<DespatchIntegratorCircuitStatus> {
  const raw = await redisPool.client.get(CIRCUIT_STATE_KEY);
  return raw ? JSON.parse(raw) : { ...CIRCUIT_CLOSED_DEFAULT };
}
async function writeCircuitBreaker(s: DespatchIntegratorCircuitStatus): Promise<void> {
  await redisPool.client.set(CIRCUIT_STATE_KEY, JSON.stringify(s));
}

/** AC: "panelde görünür uyarı" — frontend bu uçla devrenin o an açık olup olmadığını gösterebilir. */
export async function getDespatchIntegratorCircuitStatus(): Promise<DespatchIntegratorCircuitStatus> {
  return readCircuitBreaker();
}

/**
 * Her GERÇEK entegratör çağrısından (send) sonra çağrılır — başarı sayaç
 * SIFIRLAR (ve HALF_OPEN/OPEN'dan CLOSED'a döner); başarısızlık sayacı artırır,
 * eşiğe ulaşınca (veya HALF_OPEN'daki TEK deneme başarısız olunca) devreyi açar.
 */
async function recordIntegratorOutcome(success: boolean): Promise<DespatchIntegratorCircuitStatus> {
  const current = await readCircuitBreaker();
  if (success) {
    const next = { ...CIRCUIT_CLOSED_DEFAULT };
    await writeCircuitBreaker(next);
    return next;
  }
  const consecutiveFailures = current.consecutiveFailures + 1;
  if (current.state === 'HALF_OPEN' || consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD) {
    const now = new Date();
    const next: DespatchIntegratorCircuitStatus = {
      state: 'OPEN',
      consecutiveFailures,
      openedAt: current.openedAt ?? now.toISOString(),
      nextRetryAt: new Date(now.getTime() + CIRCUIT_HALF_OPEN_AFTER_MS).toISOString()
    };
    await writeCircuitBreaker(next);
    return next;
  }
  const next: DespatchIntegratorCircuitStatus = { ...current, consecutiveFailures };
  await writeCircuitBreaker(next);
  return next;
}

// AC: "kuyruk tarafında exponential backoff." Bilinçli seçim: küçük taban (2 sn)
// — üretimde entegratör limitlerine göre büyütülebilir; küçük seçildi ki testler
// dakikalarca beklemeden gerçek (sahte olmayan) bir geri-çekilme davranışını
// doğrulayabilsin. 2,4,8,16,32... üstel, 5 dakikada tavanlanır.
const BACKOFF_BASE_SECONDS = 2;
const BACKOFF_MAX_SECONDS = 5 * 60;
function computeBackoffDelaySeconds(attemptCountAfterFailure: number): number {
  return Math.min(BACKOFF_BASE_SECONDS * 2 ** (attemptCountAfterFailure - 1), BACKOFF_MAX_SECONDS);
}

/**
 * Kuyruktaki en eski QUEUED satırlardan başlayarak SIRAYLA (tek seferde bir
 * tane, önceki bitmeden bir sonrakine geçmeden) entegratöre gönderir —
 * "gönderim sırası korunmalı" AC'si. Bir tenant'ın süpürmesi başarısız
 * OLMAZ; her satır kendi try/catch'i içinde işlenir (bir satırın entegratör
 * hatası aynı turdaki diğer satırları durdurmamalı).
 *
 * COMP-602.2: devre AÇIKKEN bu fonksiyon HİÇBİR satırı denemeden döner
 * (`circuitOpen: true`) — AC: "belge üretimi durmamalı, yalnızca gönderim
 * ertelenmelidir" (enqueueDespatchAdviceTransmission bu fonksiyonu hiç
 * çağırmaz, üretim tamamen bağımsızdır). Yarı-açık pencere geldiğinde TEK bir
 * deneme yapılır (maxAttemptsThisCall=1); başarılıysa devre kapanır ve
 * "bekleyen belgeler sırayla gönderilir" AC'si BİR SONRAKİ (normal, tam
 * batch'li) çağrıda karşılanır.
 */
export async function runDespatchAdviceTransmissionSweepForCurrentTenant(): Promise<{
  processed: number;
  sent: number;
  failed: number;
  requeued: number;
  circuitOpen: boolean;
}> {
  const adapter = getIntegratorAdapter();
  let processed = 0;
  let sent = 0;
  let failed = 0;
  let requeued = 0;

  const circuitBefore = await readCircuitBreaker();
  let halfOpenTrial = false;
  if (circuitBefore.state === 'OPEN' || circuitBefore.state === 'HALF_OPEN') {
    const nextRetryAtMs = circuitBefore.nextRetryAt ? new Date(circuitBefore.nextRetryAt).getTime() : Infinity;
    if (Date.now() < nextRetryAtMs) {
      const hasQueued = await withTenant(async (client, tenantId) => {
        const r = await client.query(`SELECT 1 FROM despatch_advice_transmissions WHERE tenant_id = $1 AND status = 'QUEUED' LIMIT 1`, [tenantId]);
        if (r.rows.length > 0) {
          // AC: "Devre açıldığında yönetici bildirimi ve panelde görünür uyarı."
          // alarmKey SABİT → aynı kesinti boyunca TEK alarm satırı (event_count
          // artar), her süpürme turunda YENİ bir alarm satırı YARATILMAZ.
          await raiseAlarm(client, tenantId, {
            alarmKey: 'despatch-integrator-circuit-open',
            category: 'DESPATCH_INTEGRATOR_CIRCUIT_OPEN',
            severity: 'CRITICAL',
            title: 'e-İrsaliye entegratörüne şu an ulaşılamıyor (devre kesici açık) — bekleyen belgeler var.',
            detail: { consecutiveFailures: circuitBefore.consecutiveFailures, openedAt: circuitBefore.openedAt }
          });
        }
        return r.rows.length > 0;
      });
      void hasQueued;
      return { processed: 0, sent: 0, failed: 0, requeued: 0, circuitOpen: true };
    }
    // Yarı-açık pencere geldi — devreyi HALF_OPEN'a işaretle (tek deneme sonucu
    // recordIntegratorOutcome'da kesinleşir: başarı→CLOSED, başarısızlık→tekrar OPEN).
    await writeCircuitBreaker({ ...circuitBefore, state: 'HALF_OPEN' });
    halfOpenTrial = true;
  }

  // Başarısız bir satır bu turda QUEUED'a geri dönebilir (bounded retry) —
  // AYNI çağrı içinde onu HEMEN tekrar seçip "hot loop" yapmamak için zaten
  // denenmiş id'ler bu turda bir daha seçilmez. Her satır bir sweep
  // çağrısında EN FAZLA BİR kez denenir; bir sonraki deneme BİR SONRAKİ
  // (manuel veya otomatik) süpürme turunu bekler.
  const attemptedIds: string[] = [];
  const maxAttemptsThisCall = halfOpenTrial ? 1 : DESPATCH_TRANSMISSION_SWEEP_BATCH_SIZE;
  for (let i = 0; i < maxAttemptsThisCall; i++) {
    const outcome = await withTenant(async (client, tenantId) => {
      const next = await client.query(
        `SELECT * FROM despatch_advice_transmissions
         WHERE tenant_id = $1 AND status = 'QUEUED' AND NOT (id = ANY($2::text[]))
           AND (next_retry_at IS NULL OR next_retry_at <= CURRENT_TIMESTAMP)
         ORDER BY queued_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED`,
        [tenantId, attemptedIds]
      );
      if (next.rows.length === 0) return null;
      const row = next.rows[0];
      attemptedIds.push(row.id);
      await client.query(`UPDATE despatch_advice_transmissions SET status = 'SENDING', updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [row.id]);

      let result: { success: boolean; providerReference?: string; errorMessage?: string };
      try {
        result = await adapter.send({
          xml: row.xml_snapshot,
          documentNumber: row.document_number,
          ettn: row.ettn,
          vehiclePlate: row.vehicle_plate
        });
      } catch (err: any) {
        result = { success: false, errorMessage: err?.message ?? 'Bilinmeyen entegratör hatası.' };
      }
      await recordIntegratorOutcome(result.success);

      if (result.success) {
        await client.query(
          `UPDATE despatch_advice_transmissions
             SET status = 'SENT', sent_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP,
                 provider_reference = $2, attempt_count = attempt_count + 1, last_error = NULL, next_retry_at = NULL
           WHERE id = $1`,
          [row.id, result.providerReference ?? null]
        );
        await writeAuditLog(client, {
          action: 'DESPATCH_ADVICE_TRANSMISSION_SENT',
          targetType: 'despatch_advice_transmission',
          targetId: row.id,
          afterValue: { documentNumber: row.document_number, providerReference: result.providerReference ?? null }
        });
        return 'sent' as const;
      }

      const newAttemptCount = row.attempt_count + 1;
      const terminal = newAttemptCount >= DESPATCH_TRANSMISSION_MAX_ATTEMPTS;
      const nextRetryAt = terminal ? null : new Date(Date.now() + computeBackoffDelaySeconds(newAttemptCount) * 1000).toISOString();
      await client.query(
        `UPDATE despatch_advice_transmissions
           SET status = $2, attempt_count = $3, last_error = $4, next_retry_at = $5, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [row.id, terminal ? 'FAILED' : 'QUEUED', newAttemptCount, result.errorMessage ?? 'Bilinmeyen hata', nextRetryAt]
      );
      if (terminal) {
        await writeAuditLog(client, {
          action: 'DESPATCH_ADVICE_TRANSMISSION_FAILED',
          targetType: 'despatch_advice_transmission',
          targetId: row.id,
          afterValue: { documentNumber: row.document_number, attemptCount: newAttemptCount, lastError: result.errorMessage ?? null }
        });
        return 'failed' as const;
      }
      return 'requeued' as const;
    });
    if (outcome === null) break;
    processed++;
    if (outcome === 'sent') sent++;
    else if (outcome === 'failed') failed++;
    else requeued++;
  }
  return { processed, sent, failed, requeued, circuitOpen: false };
}

const DESPATCH_STATUS_POLL_BATCH_SIZE = 20;

/**
 * COMP-602.2 AC: "Gönderilmiş belgelerin durum yoklaması ve GİB durum
 * kodlarının işlenmesi." SENT ama henüz NİHAİ bir GİB kodu almamış (gib_status_code
 * NULL veya final=false demek olan '1000') satırları sırayla yoklar. Devre
 * kesiciden BAĞIMSIZDIR — yoklama send() DEĞİL, checkStatus() çağırır; ayrı
 * bir dış çağrı türü, aynı devrenin sayaçlarını ETKİLEMEZ/OKUMAZ.
 */
export async function runDespatchAdviceStatusPollForCurrentTenant(): Promise<{ checked: number; finalized: number }> {
  const adapter = getIntegratorAdapter();
  let checked = 0;
  let finalized = 0;
  const attemptedIds: string[] = [];
  for (let i = 0; i < DESPATCH_STATUS_POLL_BATCH_SIZE; i++) {
    const outcome = await withTenant(async (client, tenantId) => {
      const next = await client.query(
        `SELECT * FROM despatch_advice_transmissions
         WHERE tenant_id = $1 AND status = 'SENT' AND provider_reference IS NOT NULL
           AND (gib_status_code IS NULL OR gib_status_code = '1000')
           AND NOT (id = ANY($2::text[]))
         ORDER BY sent_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED`,
        [tenantId, attemptedIds]
      );
      if (next.rows.length === 0) return null;
      const row = next.rows[0];
      attemptedIds.push(row.id);

      let result: { code: string; description: string; final: boolean };
      try {
        result = await adapter.checkStatus(row.provider_reference);
      } catch (err: any) {
        // Yoklama hatası bir GİB kararı DEĞİLDİR — satır olduğu gibi kalır, bir
        // sonraki turda tekrar denenir (devre kesiciyi TETİKLEMEZ, bkz. üstteki not).
        logger.warn({ err, transmissionId: row.id }, '⚠️ [COMP-602.2] GİB durum yoklaması başarısız, sonraki turda tekrar denenecek.');
        return 'checked' as const;
      }
      await client.query(
        `UPDATE despatch_advice_transmissions
           SET gib_status_code = $2, gib_status_description = $3, gib_status_checked_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [row.id, result.code, result.description]
      );
      return result.final ? ('finalized' as const) : ('checked' as const);
    });
    if (outcome === null) break;
    checked++;
    if (outcome === 'finalized') finalized++;
  }
  return { checked, finalized };
}

// COMP-604 (#130): "Takılı kalan belgeler için uyarı (örn. 24 saattir yanıt
// yok)." Ticket kesin bir süre vermiyor — 24 saat örneği alındı. İki bağımsız
// "takılı" durumu var: (a) SENT ama GİB henüz NİHAİ bir kod vermemiş (kod
// NULL veya '1000') — normal senaryo, yoklayıcının (COMP-602.2) kendisi
// ölçer; (b) QUEUED/SENDING olarak HİÇ ilerleyemeyen (devre kesici uzun süre
// açık kalırsa olabilir) — MAX_ATTEMPTS'e ulaşıp FAILED olmadan da takılabilir.
const DESPATCH_STUCK_THRESHOLD_MS = 24 * 60 * 60 * 1000;
const DESPATCH_STUCK_SWEEP_BATCH_SIZE = 50;

/**
 * Her takılı belge KENDİ alarm satırını alır (alarmKey belgeye özel) —
 * DEVICE_HEALTH_SCORE_LOW gibi diğer varlık-bazlı alarmlarla AYNI desen.
 * Tekrar sweep'lerde AYNI belge için YENİ alarm YARATILMAZ, event_count artar.
 */
export async function runDespatchAdviceStuckDetectionForCurrentTenant(): Promise<{ stuckCount: number }> {
  return withTenant(async (client, tenantId) => {
    const cutoff = new Date(Date.now() - DESPATCH_STUCK_THRESHOLD_MS).toISOString();
    const rows = await client.query(
      `SELECT id, document_number, status, queued_at, sent_at, gib_status_code
         FROM despatch_advice_transmissions
        WHERE tenant_id = $1
          AND (
                (status IN ('QUEUED', 'SENDING') AND queued_at < $2)
             OR (status = 'SENT' AND (gib_status_code IS NULL OR gib_status_code = '1000') AND sent_at < $2)
              )
        ORDER BY queued_at ASC
        LIMIT $3`,
      [tenantId, cutoff, DESPATCH_STUCK_SWEEP_BATCH_SIZE]
    );
    for (const row of rows.rows) {
      const waitingSince = row.status === 'SENT' ? row.sent_at : row.queued_at;
      await raiseAlarm(client, tenantId, {
        alarmKey: `despatch-stuck-${row.id}`,
        category: 'DESPATCH_ADVICE_TRANSMISSION_STUCK',
        severity: 'WARNING',
        title: `'${row.document_number}' numaralı e-İrsaliye ${DESPATCH_STUCK_THRESHOLD_MS / 3_600_000} saatten uzun süredir yanıt bekliyor (durum: ${row.status}).`,
        subjectType: 'despatch_advice_transmission',
        subjectId: row.id,
        detail: { documentNumber: row.document_number, status: row.status, waitingSince, gibStatusCode: row.gib_status_code }
      });
    }
    return { stuckCount: rows.rows.length };
  });
}

/**
 * COMP-604 AC: "Toplu yeniden gönderim yalnızca uygun durumdaki belgelerde
 * çalışmalıdır" — FAILED DIŞINDAKİ herhangi bir id VARSA TÜM istek reddedilir
 * (kısmi/belirsiz bir sonuç yerine "hepsi ya da hiçbiri" — çağıran hangi
 * id'nin sorunlu olduğunu görür ve düzeltip tekrar dener).
 *
 * "Yanlışlıkla mükerrer belge ÜRETMEMELİ": burada YENİ bir belge/kayıt
 * YARATILMAZ — VAR OLAN satır sıfırlanıp (status→QUEUED, attempt_count→0)
 * AYNI COMP-602.1 kuyruğuna geri verilir; (tenant_id, despatch_advice_document_id)
 * UNIQUE kısıtı zaten ikinci bir satırın var olmasını engeller.
 */
export async function bulkResendFailedDespatchAdviceTransmissions(ids: string[]): Promise<{ resent: number; documentNumbers: string[] }> {
  return withTenant(async (client, tenantId) => {
    const rows = await client.query(
      `SELECT id, document_number, status FROM despatch_advice_transmissions WHERE tenant_id = $1 AND id = ANY($2::text[])`,
      [tenantId, ids]
    );
    if (rows.rows.length !== ids.length) {
      const found = new Set(rows.rows.map((r: any) => r.id));
      const missing = ids.filter((id) => !found.has(id));
      throw new NotFoundError(`Bazı iletim kayıtları bulunamadı: ${missing.join(', ')}`, { error: 'TRANSMISSION_NOT_FOUND', missing });
    }
    const nonFailed = rows.rows.filter((r: any) => r.status !== 'FAILED');
    if (nonFailed.length > 0) {
      throw new ConflictError(
        `Yalnızca kalıcı hatalı (FAILED) belgeler yeniden gönderilebilir — ${nonFailed.length} belge uygun durumda değil.`,
        { error: 'INVALID_STATUS_FOR_RESEND', invalidIds: nonFailed.map((r: any) => ({ id: r.id, status: r.status })) }
      );
    }
    const updated = await client.query(
      `UPDATE despatch_advice_transmissions
         SET status = 'QUEUED', attempt_count = 0, last_error = NULL, next_retry_at = NULL, updated_at = CURRENT_TIMESTAMP
       WHERE tenant_id = $1 AND id = ANY($2::text[])
       RETURNING id, document_number`,
      [tenantId, ids]
    );
    await writeAuditLog(client, {
      action: 'DESPATCH_ADVICE_TRANSMISSION_BULK_RESENT',
      targetType: 'despatch_advice_transmission',
      targetId: ids.join(','),
      afterValue: { count: updated.rows.length, documentNumbers: updated.rows.map((r: any) => r.document_number) }
    });
    return { resent: updated.rows.length, documentNumbers: updated.rows.map((r: any) => r.document_number) };
  });
}
