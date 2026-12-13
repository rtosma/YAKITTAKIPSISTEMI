import { ForbiddenError, ConflictError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { logger } from '../../../utils/logger';
import { withTenant } from '../../withTenant';
import { emitTenantBroadcast } from '../../../events/tenantBroadcastBus';
import { computeFuelCost } from '../../../fuel/fuelCostService';
import type { FuelCostMethod } from '../../../fuel/fuelCostService';
import { assertCrossSiteModuleEnabled } from '../platform/companies';

export interface TransactionRecord {
  id: string;
  tenant_id: string;
  site_name: string;
  vehicle_plate: string;
  driver_name: string | null;
  tank_name: string | null;
  amount_liters: number;
  flow_rate_lpm: number | null;
  pump_status: string;
  type: string;
  rfid_auth: boolean;
  created_at: string;
  idempotency_key: string | null;
  hash_signature: string | null;
  verification_status: string;
  device_id: string | null;
  local_sequence_id: number | null;
  /** INV-1503 — bkz. fuelCostService.ts. Tank/fiyat geçmişi yoksa null. */
  unit_cost_liters: number | null;
  total_cost: number | null;
  /** IOT-307 — cihazın HMAC X-Timestamp'i (ya da offline kayıtta kendi zaman damgası); cihaz yoksa (manuel/operatör ikmali) null. */
  device_reported_at: string | null;
  /** IOT-307 — sunucunun kaydı GERÇEKTEN yazdığı an (DEFAULT CURRENT_TIMESTAMP; offline'da created_at'ın backdate edilmesinden ETKİLENMEZ). */
  server_received_at: string;
}

export interface TransactionFilters {
  page?: number;
  pageSize?: number;
  startDate?: string;
  endDate?: string;
  siteName?: string;
  vehiclePlate?: string;
  driverName?: string;
  tankName?: string;
  pumpStatus?: string;
  type?: string;
  search?: string;
  // FE-812 — yalnızca getTenantTransactionsPaginated (ekrandaki canlı tablo)
  // tüketir; streamTenantTransactionsForExport/getTransactionExportAggregate
  // bu alanları GÖRMEZDEN GELİR (export'un keyset sayfalaması sabit sıralamaya
  // dayanır, bkz. aşağıdaki yorum).
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}

export interface PaginatedTransactions {
  data: TransactionRecord[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  totalLiters: number;
}

/**
 * FE-802 — sunucu taraflı sayfalama + filtreleme. Eskiden bu fonksiyon tüm
 * geçmişi sabit bir LIMIT 200 ile döndürüyordu (bkz. git geçmişi); artık
 * WHERE koşulları ve LIMIT/OFFSET ile hem toplam kayıt sayısını hem de
 * istenen tek sayfayı getiriyor. Tüm filtre değerleri parametreli sorgu
 * ($n) ile geçiliyor — hiçbir kullanıcı girdisi SQL string'ine doğrudan
 * enjekte edilmiyor. Tenant izolasyonu (RLS) burada da app_user rolü +
 * app.current_tenant_id ile sağlanıyor; WHERE'e ayrıca tenant_id eklemeye
 * gerek yok.
 */
/**
 * AUTH-201.4 AC: `siteRestriction` — SITE_MANAGER için route handler'da
 * doldurulur ve `filters.siteName`'İ EZER. filters.siteName istemciden
 * (query string) gelir ve SITE_MANAGER onu boş bırakıp tüm tenant'ın ikmal
 * geçmişini görmeye çalışabilirdi — sunucu tarafı kısıtlama istemci
 * girdisine güvenmez.
 */
/**
 * REP-701 — getTenantTransactionsPaginated VE streamTenantTransactionsForExport
 * aynı filtre kümesini (tarih aralığı, şantiye, sürücü, durum, tip, arama)
 * aynı önceliklerle (siteRestriction her zaman filters.siteName'i EZER) WHERE
 * koşuluna çevirmek zorunda; mantık tek yerde tutulup ikisi de burayı çağırıyor.
 */
function buildTransactionFilterClause(
  filters: TransactionFilters,
  siteRestriction?: string
): { whereClause: string; params: any[] } {
  const effectiveSiteName = siteRestriction ?? filters.siteName;
  const conditions: string[] = [];
  const params: any[] = [];

  if (filters.startDate) {
    params.push(filters.startDate);
    conditions.push(`created_at >= $${params.length}::date`);
  }
  if (filters.endDate) {
    params.push(filters.endDate);
    conditions.push(`created_at < ($${params.length}::date + INTERVAL '1 day')`);
  }
  if (effectiveSiteName) {
    params.push(effectiveSiteName);
    conditions.push(`site_name = $${params.length}`);
  }
  if (filters.vehiclePlate) {
    params.push(`%${filters.vehiclePlate}%`);
    conditions.push(`vehicle_plate ILIKE $${params.length}`);
  }
  if (filters.driverName) {
    params.push(filters.driverName);
    conditions.push(`driver_name = $${params.length}`);
  }
  if (filters.tankName) {
    params.push(filters.tankName);
    conditions.push(`tank_name = $${params.length}`);
  }
  if (filters.pumpStatus) {
    params.push(filters.pumpStatus);
    conditions.push(`pump_status = $${params.length}`);
  }
  if (filters.type) {
    params.push(filters.type);
    conditions.push(`type = $${params.length}`);
  }
  if (filters.search) {
    params.push(`%${filters.search}%`);
    const idx = params.length;
    conditions.push(`(vehicle_plate ILIKE $${idx} OR driver_name ILIKE $${idx} OR tank_name ILIKE $${idx})`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return { whereClause, params };
}

// FE-812 AC: "sütun sıralama." sortBy serbest metin DEĞİL — zod şeması
// (transactionSchema.ts TRANSACTION_SORT_COLUMNS) zaten bir enum'a kısıtlıyor,
// ama bu fonksiyon DOĞRUDAN da çağrılabildiğinden (ör. testler) ikinci bir
// savunma hattı olarak burada da bir eşleme listesine karşı doğrulanıyor —
// asla kullanıcı girdisi ham SQL'e enterpole edilmiyor.
const TRANSACTION_SORT_COLUMN_MAP: Record<string, string> = {
  created_at: 'created_at',
  site_name: 'site_name',
  vehicle_plate: 'vehicle_plate',
  driver_name: 'driver_name',
  tank_name: 'tank_name',
  amount_liters: 'amount_liters',
  pump_status: 'pump_status',
  type: 'type'
};

export async function getTenantTransactionsPaginated(
  filters: TransactionFilters = {},
  siteRestriction?: string
): Promise<PaginatedTransactions> {
  const page = filters.page && filters.page > 0 ? Math.floor(filters.page) : 1;
  const pageSize = filters.pageSize && filters.pageSize > 0
    ? Math.min(Math.floor(filters.pageSize), 100)
    : 10;
  const offset = (page - 1) * pageSize;
  const { whereClause, params } = buildTransactionFilterClause(filters, siteRestriction);
  const sortColumn = (filters.sortBy && TRANSACTION_SORT_COLUMN_MAP[filters.sortBy]) || 'created_at';
  const sortDir = filters.sortDir === 'asc' ? 'ASC' : 'DESC';

  return withTenant(async (client) => {
    // Sayaç ve toplam litre, filtreye uyan TÜM kayıtlar üzerinden (yalnızca
    // görüntülenen sayfa değil) tek bir aggregate sorguda hesaplanıyor — arayüz
    // "filtrelenen toplam hacim" rakamını buradan alıyor.
    const aggregateResult = await client.query(
      `SELECT COUNT(*)::int AS count, COALESCE(SUM(amount_liters), 0)::numeric AS total_liters
       FROM transactions ${whereClause}`,
      params
    );
    const totalCount: number = aggregateResult.rows[0]?.count ?? 0;
    const totalLiters: number = Number(aggregateResult.rows[0]?.total_liters ?? 0);

    const dataParams = [...params, pageSize, offset];
    const dataResult = await client.query(
      `SELECT * FROM transactions ${whereClause} ORDER BY ${sortColumn} ${sortDir}, id ${sortDir} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      dataParams
    );

    return {
      data: dataResult.rows,
      page,
      pageSize,
      totalCount,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
      totalLiters
    };
  });
}

export interface TransactionExportAggregate {
  totalCount: number;
  totalLiters: number;
}

/**
 * REP-701 — dışa aktarım başlamadan ÖNCE tek bir aggregate sorguyla toplam
 * satır/litre hesaplanır; "GENEL TOPLAM" satırı bu yüzden akışın en sonunda,
 * satırlar bellekte biriktirilmeden yazılabiliyor.
 */
export async function getTransactionExportAggregate(
  filters: TransactionFilters,
  siteRestriction?: string
): Promise<TransactionExportAggregate> {
  const { whereClause, params } = buildTransactionFilterClause(filters, siteRestriction);
  return withTenant(async (client) => {
    const result = await client.query(
      `SELECT COUNT(*)::int AS count, COALESCE(SUM(amount_liters), 0)::numeric AS total_liters
       FROM transactions ${whereClause}`,
      params
    );
    return {
      totalCount: result.rows[0]?.count ?? 0,
      totalLiters: Number(result.rows[0]?.total_liters ?? 0)
    };
  });
}

const EXPORT_BATCH_SIZE = 2000;

/**
 * REP-701 AC: "100.000 satır dışa aktarılırken bellek 150 MB'ı aşmamalı."
 * Tüm sonuç kümesini tek sorguda çekmek yerine (created_at, id) keyset
 * sayfalamasıyla EXPORT_BATCH_SIZE'lık gruplar halinde okuyup her grubu
 * hemen `onBatch` ile çağırana devrediyor — bir sonraki grup çekilmeden önce
 * önceki grup zaten yazılıp serbest bırakılmış oluyor. OFFSET/LIMIT yerine
 * keyset kullanılması da önemli: OFFSET N, Postgres'e önce N satırı taratıp
 * atar (sayfa büyüdükçe O(N) maliyet) — 500.000 satırlık bir ihracatın son
 * sayfalarında bu, dakikalar sürecek bir tarama demek olurdu. `id` PRIMARY
 * KEY olduğu için (created_at DESC, id DESC) tam ve kararlı bir sıralama
 * garanti eder, aynı created_at'e sahip satırlar arasında da atlama/tekrar
 * olmaz.
 *
 * Tek bir withTenant() transaction'ı akışın tamamı boyunca açık kalır — bu
 * export'un doğası gereği (RLS bağlamının ve tutarlı bir snapshot'ın tüm
 * sayfalarda aynı kalması gerekir); büyük bir export uzun sürerse bu bir
 * Postgres bağlantısını o süre boyunca meşgul eder, kabul edilen bir maliyet.
 */
export async function streamTenantTransactionsForExport(
  filters: TransactionFilters,
  siteRestriction: string | undefined,
  onBatch: (rows: TransactionRecord[]) => Promise<void>
): Promise<void> {
  const { whereClause, params } = buildTransactionFilterClause(filters, siteRestriction);
  return withTenant(async (client) => {
    let lastCreatedAt: unknown = null;
    let lastId: string | null = null;
    for (;;) {
      const keysetParams = [...params];
      let keysetClause: string;
      if (lastCreatedAt !== null && lastId !== null) {
        keysetParams.push(lastCreatedAt, lastId);
        keysetClause = `${whereClause ? 'AND' : 'WHERE'} (created_at, id) < ($${keysetParams.length - 1}, $${keysetParams.length})`;
      } else {
        keysetClause = '';
      }
      keysetParams.push(EXPORT_BATCH_SIZE);

      const result = await client.query(
        `SELECT * FROM transactions ${whereClause} ${keysetClause}
         ORDER BY created_at DESC, id DESC LIMIT $${keysetParams.length}`,
        keysetParams
      );
      if (result.rows.length === 0) break;

      await onBatch(result.rows);

      const last = result.rows[result.rows.length - 1];
      lastCreatedAt = last.created_at;
      lastId = last.id;
      if (result.rows.length < EXPORT_BATCH_SIZE) break;
    }
  });
}

/**
 * Bir ikmal kaydı oluşturur VE ilgili tankın seviyesini aynı DB transaction'ı
 * içinde atomik olarak düşürür (FOR UPDATE kilidiyle) — böylece aynı anda
 * gelen iki ikmal isteği tank seviyesini birbirinin üzerine yazamaz.
 */
/** INV-1503 — tenant'ın seçtiği maliyet yöntemi (bkz. companies.fuel_cost_method). */
export async function getTenantFuelCostMethod(client: import('pg').PoolClient, tenantId: string): Promise<FuelCostMethod> {
  const res = await client.query('SELECT fuel_cost_method FROM companies WHERE id = $1', [tenantId]);
  return (res.rows[0]?.fuel_cost_method as FuelCostMethod) ?? 'AGIRLIKLI_ORTALAMA';
}

/**
 * REP-715: reddedilen çapraz şantiye ikmal denemelerinin (izin yok / kota
 * tükenmiş) KALICI izi. Ret noktaları hatayı `crossSiteDenial` bağlamıyla
 * işaretler; export edilen sarmalayıcılar (createTransaction /
 * authorizeDispenseRequest) yakalayıp AYRI bir transaction'da yazar (ret
 * transaction'ı ROLLBACK olduğu için içeride yazılamaz). Best-effort: yazım
 * başarısız olursa yalnızca loglanır, ORİJİNAL hata değişmeden fırlatılır.
 */
interface CrossSiteDenialContext {
  vehiclePlate: string;
  homeSite: string | null;
  targetSite: string;
  requestedLiters?: number | null;
  reason: 'NO_SITE_PERMISSION' | 'QUOTA_EXHAUSTED';
  permissionId?: string | null;
  allowedLiters?: number | null;
  usedLiters?: number | null;
}

export function withDenialContext<E extends Error>(err: E, ctx: CrossSiteDenialContext): E {
  return Object.assign(err, { crossSiteDenial: ctx });
}

export async function recordCrossSiteDenialFromError(err: unknown, source: 'DEVICE' | 'MANUEL'): Promise<void> {
  const ctx = (err as { crossSiteDenial?: CrossSiteDenialContext } | null)?.crossSiteDenial;
  if (!ctx) return;
  try {
    await withTenant(async (client, tenantId) => {
      await client.query(
        `INSERT INTO cross_site_denials (id, tenant_id, vehicle_plate, home_site, target_site, requested_liters, reason, permission_id, allowed_liters, used_liters, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [generateId('csden'), tenantId, ctx.vehiclePlate, ctx.homeSite, ctx.targetSite, ctx.requestedLiters ?? null, ctx.reason, ctx.permissionId ?? null, ctx.allowedLiters ?? null, ctx.usedLiters ?? null, source]
      );

      // FE-810 AC: "Kota tükendiğinde ekrana anlık uyarı düşmelidir
      // (FUEL-402.2)." Bu, GENEL fuel_quotas (FUEL-402.1) için DEĞİL —
      // o sistem authorizeDispenseRequestCore/createTransactionCore'da HİÇ
      // kontrol edilmiyor, yalnızca bakiye GÖSTERİMİ için var (araştırıldı,
      // doğrulandı — bilinçli kapsam dışı, bkz. commit mesajı). Gerçek
      // zamanlı REDDEDİLEN tek kota mekanizması budur: cross_site_permissions
      // (FUEL-402.2). `rfid:unmatched` İLE AYNI desen: yayın başarısız olursa
      // (Socket.io sorunu) asıl ret ETKİLENMEMELİ, zaten try/catch İÇİNDE.
      if (ctx.reason === 'QUOTA_EXHAUSTED') {
        emitTenantBroadcast(tenantId, 'quota:exhausted', {
          vehiclePlate: ctx.vehiclePlate,
          homeSite: ctx.homeSite,
          targetSite: ctx.targetSite,
          permissionId: ctx.permissionId ?? null,
          allowedLiters: ctx.allowedLiters ?? null,
          usedLiters: ctx.usedLiters ?? null,
          occurredAt: new Date().toISOString()
        });
      }
    });
  } catch (recordErr) {
    logger.error({ err: recordErr, vehiclePlate: ctx.vehiclePlate }, '🚨 [REP-715] Reddedilen çapraz şantiye denemesi kaydedilemedi (ret davranışı etkilenmedi).');
  }
}

export async function createTransaction(data: Parameters<typeof createTransactionCore>[0]): Promise<TransactionRecord> {
  try {
    return await createTransactionCore(data);
  } catch (err) {
    await recordCrossSiteDenialFromError(err, 'MANUEL');
    throw err;
  }
}

async function createTransactionCore(
  // idempotency_key/hash_signature/verification_status yalnızca FUEL-401.4'ün
  // finalizeDispenseSession()'ından geçen, cihaz-tetiklemeli otomatik
  // ikmallere özgü (bkz. yukarıdaki alan yorumları) — bu fonksiyon (manuel/
  // operatör tetiklemeli tek seferlik ikmal) bunları hiç set etmez, DB
  // varsayılanları (NULL / 'DOĞRULANDI') geçerli olur.
  data: Omit<TransactionRecord, 'id' | 'tenant_id' | 'created_at' | 'idempotency_key' | 'hash_signature' | 'verification_status' | 'device_id' | 'local_sequence_id' | 'unit_cost_liters' | 'total_cost' | 'device_reported_at' | 'server_received_at'>
): Promise<TransactionRecord> {
  return withTenant(async (client, tenantId) => {
    const id = generateId('tx');

    // FUEL-402: Araç kendi şantiyesi (site_name) DIŞINDA bir yerde ikmal
    // alıyorsa, bu "çapraz şantiye" ikmalidir ve AKTİF + süresi dolmamış +
    // yeterli kotalı bir cross_site_permissions kaydı gerektirir. Araç kaydı
    // yoksa (serbest metin plaka) kontrol atlanır — diğer tolerans desenleriyle
    // tutarlı.
    const vehicleRes = await client.query(
      'SELECT site_name, status FROM vehicles WHERE plate = $1',
      [data.vehicle_plate]
    );
    // FLEET-1401 AC: "Araç pasife alındığında yakıt alamamalı." Bu kontrol
    // önceden yalnızca authorizeDispenseRequest'te (RFID/cihaz-tetiklemeli
    // otomatik ikmal) vardı — buradaki MANUEL/operatör-tetiklemeli yol hiç
    // kontrol ETMİYORDU: bir PASİF/BAKIMDA/BLOKE araç manuel ikmal ile hâlâ
    // yakıt alabiliyordu (canlı doğrulandı, gerçek bir AC ihlaliydi). Araç
    // kaydı yoksa (serbest metin plaka) kontrol yine atlanır — üstteki YORUMDA
    // zaten belgelenen aynı tolerans deseni.
    if (vehicleRes.rows.length > 0 && vehicleRes.rows[0].status !== 'AKTİF') {
      throw new ForbiddenError(`'${data.vehicle_plate}' plakalı araç aktif değil (durum: ${vehicleRes.rows[0].status}).`, { error: 'VEHICLE_BLOCKED' });
    }
    if (vehicleRes.rows.length > 0 && vehicleRes.rows[0].site_name !== data.site_name) {
      await assertCrossSiteModuleEnabled(client, tenantId, data.vehicle_plate, data.site_name);
      const permRes = await client.query(
        `SELECT id, allowed_liters, used_liters FROM cross_site_permissions
         WHERE vehicle_plate = $1 AND target_site = $2 AND status = 'AKTİF' AND expiry_date >= CURRENT_DATE
         FOR UPDATE`,
        [data.vehicle_plate, data.site_name]
      );

      if (permRes.rows.length === 0) {
        throw withDenialContext(
          new ForbiddenError(
            `'${data.vehicle_plate}' plakalı aracın '${data.site_name}' şantiyesinde geçerli bir çapraz şantiye ikmal yetkisi yok.`,
            { error: 'NO_SITE_PERMISSION' }
          ),
          { vehiclePlate: data.vehicle_plate, homeSite: vehicleRes.rows[0].site_name, targetSite: data.site_name, requestedLiters: Number(data.amount_liters), reason: 'NO_SITE_PERMISSION' }
        );
      }

      const perm = permRes.rows[0];
      const remaining = Number(perm.allowed_liters) - Number(perm.used_liters);
      if (remaining < Number(data.amount_liters)) {
        throw withDenialContext(
          new ConflictError(
            `Çapraz şantiye kotası yetersiz: kalan ${remaining.toFixed(2)} L, istenen ${Number(data.amount_liters).toFixed(2)} L.`,
            { error: 'QUOTA_EXHAUSTED' }
          ),
          {
            vehiclePlate: data.vehicle_plate, homeSite: vehicleRes.rows[0].site_name, targetSite: data.site_name, requestedLiters: Number(data.amount_liters),
            reason: 'QUOTA_EXHAUSTED', permissionId: perm.id, allowedLiters: Number(perm.allowed_liters), usedLiters: Number(perm.used_liters)
          }
        );
      }

      const newUsed = Number(perm.used_liters) + Number(data.amount_liters);
      const newPermStatus = newUsed >= Number(perm.allowed_liters) ? 'KULLANILDI' : 'AKTİF';
      await client.query(
        'UPDATE cross_site_permissions SET used_liters = $1, status = $2 WHERE id = $3',
        [newUsed, newPermStatus, perm.id]
      );
    }

    // İlgili tankı bul ve satırı kilitle (varsa) — isim eşleşmesi olmayabilir
    // (örn. serbest metin girilmiş tankName), bu durumda seviye düşümü
    // sessizce atlanır ama ikmal kaydı yine de oluşturulur.
    let txFuelType: string | null = null;
    let cost: { unitCostLiters: number; totalCost: number } | null = null;
    if (data.tank_name) {
      const tankResult = await client.query(
        'SELECT id, capacity_liters, current_level_liters, fuel_type FROM tanks WHERE name = $1 FOR UPDATE',
        [data.tank_name]
      );

      if (tankResult.rows.length > 0) {
        const tank = tankResult.rows[0];
        txFuelType = tank.fuel_type ?? null;
        const newLevel = Math.max(0, Number(tank.current_level_liters) - Number(data.amount_liters));
        const percentage = (newLevel / Number(tank.capacity_liters)) * 100;
        const newStatus = percentage < 20 ? 'KRİTİK' : percentage < 40 ? 'UYARI' : 'GÜVENLİ';

        await client.query(
          'UPDATE tanks SET current_level_liters = $1, status = $2 WHERE id = $3',
          [newLevel, newStatus, tank.id]
        );

        // INV-1503: bu ikmalin o ANDAKİ birim maliyeti — tank kilidi ALTINDA
        // (FIFO'nun kümülatif tüketim hesabı aynı kilitli pencerede kalmalı,
        // aksi halde eşzamanlı iki ikmal aynı FIFO katmanını iki kez sayabilir).
        const method = await getTenantFuelCostMethod(client, tenantId);
        cost = await computeFuelCost(client, method, tank.id, data.tank_name, data.site_name, Number(data.amount_liters), new Date());
      }
    }

    const result = await client.query(
      `INSERT INTO transactions (id, tenant_id, site_name, vehicle_plate, driver_name, tank_name, amount_liters, flow_rate_lpm, pump_status, type, rfid_auth, fuel_type, unit_cost_liters, total_cost)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *`,
      [
        id, tenantId, data.site_name, data.vehicle_plate, data.driver_name ?? null, data.tank_name ?? null,
        data.amount_liters, data.flow_rate_lpm ?? null, data.pump_status || 'TAMAMLANDI', data.type || 'Manuel',
        data.rfid_auth ?? true, txFuelType, cost?.unitCostLiters ?? null, cost?.totalCost ?? null
      ]
    );
    return result.rows[0];
  });
}
