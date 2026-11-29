import crypto from 'crypto';
import { NotFoundError, BadRequestError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { withTenant } from '../../withTenant';
import { validateTaxId } from '../../../compliance/taxIdValidation';
import { getEInvoiceObligation } from '../../../services/taxpayerRegistryService';
import type { RecipientTaxpayerRecord } from './recipients';

// ============================================================================
// COMP-601: UBL 2.1 DESPATCHADVICE (E-İRSALİYE TASLAĞI) İÇİN KAYNAK VERİ
// ============================================================================

export interface DespatchAdvicePreparation {
  transactionId: string;
  /** COMP-601.1: boşluksuz sıralı belge numarası (IRS<yıl><9 hane>). */
  documentNumber: string;
  /** COMP-601.1: ETTN — belge başına kalıcı UUID (regenerasyonda AYNI kalır). */
  ettn: string;
  /** Aynı ikmal için e-İrsaliye daha önce üretildiyse true (yeni numara verilmedi). */
  reusedExisting: boolean;
  issueDate: string;
  supplierVkn: string;
  supplierName: string;
  supplierCity: string | null;
  vehiclePlate: string;
  driverTcNo: string;
  /** tanks.fuel_type serbest metni; GTIP çözümü despatchAdviceXmlService'te. */
  fuelType: string;
  amountLiters: number;
  // COMP-605 — alıcı (mükellef) doğrulaması. recipientTaxId verilmediyse
  // hepsi null/varsayılan (öz filo teslimi — ayrı bir alıcı yok).
  recipientTaxId: string | null;
  recipientTitle: string | null;
  recipientObligated: boolean | null;
  /** 'ELEKTRONIK' (alıcı e-İrsaliye mükellefi) | 'KAGIT' (değil → kağıt süreç). */
  deliveryMode: 'ELEKTRONIK' | 'KAGIT';
  /** Alıcı kaydında eksik zorunlu alanlar (unvan/adres/vergi dairesi). */
  recipientWarnings: string[];
}

/**
 * COMP-601.1 — e-İrsaliye üretimi için gereken TÜM veriyi tek transaction
 * içinde toplar VE (ilk kez üretiliyorsa) boşluksuz sıralı belge numarası +
 * ETTN tahsis eder.
 *
 * Alanların hiçbiri transactions tablosunda doğrudan durmuyor:
 *  - VKN / firma adı / şehir → companies (tenant kaydının kendisi)
 *  - Şoför TC → transactions.driver_name'in (serbest metin) drivers'taki AYNI
 *    isimli kayıtla eşleşmesi (FK yok, bkz. createTransaction)
 *  - GTIP → transactions.tank_name'in tanks.fuel_type'ına çözülmesi (sabit
 *    değil, denetim gereği yakıt tipine göre değişir)
 * VKN veya şoför TC eksikse e-İrsaliye üretilemeyeceği için BadRequestError.
 *
 * Belge numarası: Postgres SEQUENCE boşluksuzluğu garanti edemez (rollback'te
 * numara yanar). Bunun yerine tenant+yıl sayaç satırı bu transaction içinde
 * `UPDATE ... +1` ile artırılır — transaction geri alınırsa artış da geri
 * alınır. Eşzamanlılık: tahsis öncesi tenant başına bir advisory-xact-lock
 * alınır, böylece aynı ikmal için gelen iki paralel istek sayacı iki kez
 * artırıp bir numarayı boşa harcayamaz (ikincisi lock'u bekler, sonra
 * mevcut satırı bulup onu döndürür).
 */
export async function prepareDespatchAdvice(
  transactionId: string,
  siteRestriction?: string,
  recipientTaxId?: string | null
): Promise<DespatchAdvicePreparation> {
  return withTenant((client, tenantId) => prepareDespatchAdviceCore(client, tenantId, transactionId, siteRestriction, recipientTaxId));
}

interface DespatchAdviceDerivedFields {
  tx: any;
  supplierVkn: string;
  supplierName: string;
  supplierCity: string | null;
  driverTcNo: string;
  fuelType: string;
  recipientTaxIdNorm: string | null;
  recipientTitle: string | null;
  recipientObligated: boolean | null;
  deliveryMode: 'ELEKTRONIK' | 'KAGIT';
  recipientWarnings: string[];
}

/**
 * Belge NUMARASI/ETTN dışındaki TÜM iş alanlarını (VKN, şoför, yakıt tipi,
 * alıcı mükellefiyet doğrulaması) türetir. COMP-603'ün `resubmitDespatchAdvice`
 * fonksiyonu da (belge no tahsisi hariç, AYNI türetmeyle) bunu çağırır — iki
 * kez yazılmasın diye `prepareDespatchAdviceCore`'dan ayrıştırıldı.
 */
export async function deriveDespatchAdviceFields(
  client: any,
  tenantId: string,
  transactionId: string,
  siteRestriction?: string,
  recipientTaxId?: string | null
): Promise<DespatchAdviceDerivedFields> {
  const txRes = await client.query('SELECT * FROM transactions WHERE id = $1', [transactionId]);
  if (txRes.rows.length === 0) throw new NotFoundError('İkmal kaydı bulunamadı.');
  const tx = txRes.rows[0];
  // AUTH-201.4 ile AYNI desen: SITE_MANAGER başka bir şantiyenin ikmal
  // ID'sini tahmin edip e-İrsaliye üretemez. NotFoundError (403 değil) —
  // aksi halde yanıt kodu, ID'nin var olup olmadığını sızdırırdı.
  if (siteRestriction && tx.site_name !== siteRestriction) {
    throw new NotFoundError('İkmal kaydı bulunamadı.');
  }

  const companyRes = await client.query(
    'SELECT tax_number, name, city FROM companies WHERE id = $1',
    [tenantId]
  );
  const supplierVkn: string | null = companyRes.rows[0]?.tax_number ?? null;
  if (!supplierVkn) {
    throw new BadRequestError('Firma VKN (Vergi Kimlik Numarası) bilgisi tanımlı değil, e-İrsaliye üretilemez.');
  }
  const supplierName: string = companyRes.rows[0]?.name ?? 'Bilinmeyen Firma';
  const supplierCity: string | null = companyRes.rows[0]?.city ?? null;

  let driverTcNo: string | null = null;
  if (tx.driver_name) {
    const driverRes = await client.query(
      'SELECT tc_no FROM drivers WHERE tenant_id = $1 AND name = $2 LIMIT 1',
      [tenantId, tx.driver_name]
    );
    driverTcNo = driverRes.rows[0]?.tc_no ?? null;
  }
  if (!driverTcNo) {
    throw new BadRequestError(
      `Bu ikmal kaydındaki sürücü ('${tx.driver_name ?? 'tanımsız'}') sicilde kayıtlı değil (TC kimlik no bulunamadı), e-İrsaliye üretilemez.`
    );
  }

  let fuelType = 'Motorin';
  if (tx.tank_name) {
    const tankRes = await client.query(
      'SELECT fuel_type FROM tanks WHERE tenant_id = $1 AND name = $2 LIMIT 1',
      [tenantId, tx.tank_name]
    );
    if (tankRes.rows[0]?.fuel_type) fuelType = tankRes.rows[0].fuel_type;
  }

  // --- COMP-605: alıcı (mükellef) doğrulaması ---
  let recipientTaxIdNorm: string | null = null;
  let recipientTitle: string | null = null;
  let recipientObligated: boolean | null = null;
  let deliveryMode: 'ELEKTRONIK' | 'KAGIT' = 'ELEKTRONIK';
  const recipientWarnings: string[] = [];
  if (recipientTaxId) {
    const v = validateTaxId(recipientTaxId);
    if (!v.ok) {
      throw new BadRequestError(
        `Alıcı VKN/TCKN geçersiz — belge kesilemez: ${v.reason}`,
        { error: 'INVALID_RECIPIENT_TAX_ID', taxId: v.normalized }
      );
    }
    recipientTaxIdNorm = v.normalized;
    const rec = await client.query('SELECT * FROM recipient_taxpayers WHERE tax_id = $1', [recipientTaxIdNorm]);
    const oblig = await getEInvoiceObligation(recipientTaxIdNorm);
    recipientObligated = oblig.obligated;
    if (rec.rows.length > 0) {
      const r = rec.rows[0] as RecipientTaxpayerRecord;
      recipientTitle = r.title;
      if (Array.isArray(r.missing_fields) && r.missing_fields.length > 0) {
        recipientWarnings.push(`Alıcı kaydında eksik alan(lar): ${r.missing_fields.join(', ')}.`);
      }
      // Mükellefiyet bilgisini kayıtta da tazele.
      await client.query(
        `UPDATE recipient_taxpayers SET is_einvoice_obligated = $2, obligation_checked_at = CURRENT_TIMESTAMP, obligation_source = $3, updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [r.id, oblig.obligated, oblig.source]
      );
    } else {
      recipientWarnings.push('Alıcı sistemde kayıtlı değil — POST /recipients ile unvan/adres/vergi dairesi bilgilerini kaydedin.');
    }
    if (!oblig.obligated) {
      deliveryMode = 'KAGIT';
      recipientWarnings.push('Alıcı e-İrsaliye mükellefi DEĞİL — elektronik belge kesilemez, KAĞIT süreç işaretlendi (Kritik Not).');
    }
  }

  return { tx, supplierVkn, supplierName, supplierCity, driverTcNo, fuelType, recipientTaxIdNorm, recipientTitle, recipientObligated, deliveryMode, recipientWarnings };
}

/**
 * COMP-603: bir ikmal için AKTİF (henüz supersede edilmemiş) e-İrsaliye
 * belgesini bulur. Bir belge reddedilip/iptal edilip yeniden gönderildiğinde
 * ORİJİNAL satır supersede edilir ve YENİ bir despatch_advice_documents
 * satırı "aktif" olur — bu yüzden artık transaction_id ile TEK bir satır
 * garanti edilemez (bkz. schema.sql'deki kısmi UNIQUE index: yalnızca
 * is_correction=false olan satır tekildir). Zincir uzunluğu pratikte 1-2
 * düzeltmeyi geçmez; sonsuz döngüye karşı üst sınır 10.
 */
export async function resolveActiveDespatchAdviceDocument(client: any, tenantId: string, transactionId: string): Promise<any | null> {
  let doc = (
    await client.query(
      `SELECT d.*, COALESCE(s.status, 'ISSUED') AS lifecycle_status, s.superseded_by_document_id
         FROM despatch_advice_documents d
         LEFT JOIN despatch_advice_documents_status s ON s.despatch_advice_document_id = d.id
        WHERE d.tenant_id = $1 AND d.transaction_id = $2 AND d.is_correction = false`,
      [tenantId, transactionId]
    )
  ).rows[0];
  if (!doc) return null;
  for (let hops = 0; hops < 10 && doc.superseded_by_document_id; hops++) {
    const next = (
      await client.query(
        `SELECT d.*, COALESCE(s.status, 'ISSUED') AS lifecycle_status, s.superseded_by_document_id
           FROM despatch_advice_documents d
           LEFT JOIN despatch_advice_documents_status s ON s.despatch_advice_document_id = d.id
          WHERE d.id = $1`,
        [doc.superseded_by_document_id]
      )
    ).rows[0];
    if (!next) break;
    doc = next;
  }
  return doc;
}

/**
 * `prepareDespatchAdvice`'ın çekirdeği — `client`'ı çağırandan alır. COMP-602.1
 * bunu KENDİ withTenant transaction'ının İÇİNDEN çağırır (belge numarası
 * tahsisi + kuyruğa alma tek bir atomik transaction'da olsun diye — AI-507'nin
 * raiseAlarm(client, tenantId, spec) ile AYNI kompozisyon deseni).
 */
export async function prepareDespatchAdviceCore(
  client: any,
  tenantId: string,
  transactionId: string,
  siteRestriction?: string,
  recipientTaxId?: string | null
): Promise<DespatchAdvicePreparation> {
  const f = await deriveDespatchAdviceFields(client, tenantId, transactionId, siteRestriction, recipientTaxId);
  let { deliveryMode, recipientTaxIdNorm } = f;

  // --- Belge numarası + ETTN tahsisi (idempotent, AKTİF belgeyi arar) ---
  const active = await resolveActiveDespatchAdviceDocument(client, tenantId, transactionId);
  let documentNumber: string;
  let ettn: string;
  let reusedExisting: boolean;
  if (active) {
    documentNumber = active.document_number;
    ettn = active.ettn;
    reusedExisting = true;
    // Yeniden üretim: kesimdeki teslim yöntemi/alıcı KORUNUR (belge no gibi
    // değişmez); yeni bir recipientTaxId ile çağrılsa bile.
    deliveryMode = (active.delivery_mode as 'ELEKTRONIK' | 'KAGIT') ?? deliveryMode;
    recipientTaxIdNorm = active.recipient_tax_id ?? recipientTaxIdNorm;
  } else {
    // Tenant başına seri tahsisi tek sıraya sok — hangi ikmal için olursa
    // olsun aynı anda iki numara üretilmesin.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('despatch:' || $1))", [tenantId]);
    // Lock'u aldıktan sonra tekrar kontrol et — beklerken başka bir istek
    // bu ikmal için numara vermiş olabilir.
    const recheck = await resolveActiveDespatchAdviceDocument(client, tenantId, transactionId);
    if (recheck) {
      documentNumber = recheck.document_number;
      ettn = recheck.ettn;
      reusedExisting = true;
      deliveryMode = (recheck.delivery_mode as 'ELEKTRONIK' | 'KAGIT') ?? deliveryMode;
      recipientTaxIdNorm = recheck.recipient_tax_id ?? recipientTaxIdNorm;
    } else {
      const allocated = await allocateDespatchAdviceDocumentNumber(client, tenantId, f.tx, recipientTaxIdNorm, deliveryMode, false, null);
      documentNumber = allocated.documentNumber;
      ettn = allocated.ettn;
      reusedExisting = false;
    }
  }

  return {
    transactionId: f.tx.id,
    documentNumber,
    ettn,
    reusedExisting,
    issueDate: new Date(f.tx.created_at).toISOString().slice(0, 10),
    supplierVkn: f.supplierVkn,
    supplierName: f.supplierName,
    supplierCity: f.supplierCity,
    vehiclePlate: f.tx.vehicle_plate,
    driverTcNo: f.driverTcNo,
    fuelType: f.fuelType,
    amountLiters: Number(f.tx.amount_liters),
    recipientTaxId: recipientTaxIdNorm,
    recipientTitle: f.recipientTitle,
    recipientObligated: f.recipientObligated,
    deliveryMode,
    recipientWarnings: f.recipientWarnings
  };
}

/**
 * Boşluksuz sıralı belge no + kalıcı ETTN tahsis edip yeni bir
 * despatch_advice_documents satırı ekler. `isCorrection`/`correctsDocumentId`
 * COMP-603'ün yeniden gönderim akışı için — normal ilk kesimde ikisi de
 * false/null'dur. Çağıran, tahsisten ÖNCE advisory-lock almış olmalıdır
 * (prepareDespatchAdviceCore) VEYA zaten tekil bir durum makinesi geçişiyle
 * korunuyor olmalıdır (resubmitDespatchAdvice — status satırı FOR UPDATE).
 */
export async function allocateDespatchAdviceDocumentNumber(
  client: any,
  tenantId: string,
  tx: any,
  recipientTaxIdNorm: string | null,
  deliveryMode: 'ELEKTRONIK' | 'KAGIT',
  isCorrection: boolean,
  correctsDocumentId: string | null
): Promise<{ id: string; documentNumber: string; ettn: string }> {
  const year = new Date(tx.created_at).getFullYear();
  await client.query(
    'INSERT INTO despatch_advice_counters (tenant_id, issue_year) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [tenantId, year]
  );
  const bump = await client.query(
    `UPDATE despatch_advice_counters SET last_sequence = last_sequence + 1
     WHERE tenant_id = $1 AND issue_year = $2 RETURNING last_sequence`,
    [tenantId, year]
  );
  const seq: number = bump.rows[0].last_sequence;
  const documentNumber = `IRS${year}${String(seq).padStart(9, '0')}`;
  const ettn = crypto.randomUUID();
  const id = generateId('despatch');
  await client.query(
    `INSERT INTO despatch_advice_documents
       (id, tenant_id, transaction_id, document_number, ettn, issue_year, sequence_no, recipient_tax_id, delivery_mode, is_correction, corrects_document_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [id, tenantId, tx.id, documentNumber, ettn, year, seq, recipientTaxIdNorm, deliveryMode, isCorrection, correctsDocumentId]
  );
  return { id, documentNumber, ettn };
}
