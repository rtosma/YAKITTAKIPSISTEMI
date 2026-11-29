import crypto from 'crypto';
import { config } from '../../../config/env';
import { NotFoundError, ConflictError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { writeAuditLog } from '../../../utils/auditLog';
import { logger } from '../../../utils/logger';
import { withTenant } from '../../withTenant';
import { computeFuelCost } from '../../../fuel/fuelCostService';
import { getEffectiveFailOpenPolicy } from '../devices/failOpenPolicies';
import { getTenantFuelCostMethod } from './transactions';

// ============================================================================
// IOT-303.1 — Çevrimdışı Toplu Senkronizasyon (Offline Batch Sync)
// ============================================================================
// FUEL-410 (cihaz tarafı fail-open yetki önbelleği) henüz yapılmadığından,
// buradaki kayıtların YETKİLENDİRME kararı (kart aktif mi, kota yeterli mi vb.)
// bu koda hiç GİRMEZ — o karar, bağlantı kesikken cihazın kendi yerel
// önbelleğiyle ZATEN verilmiş ve yakıt ZATEN fiziksel olarak dispense
// edilmiştir. Bu fonksiyonun tek işi: o GEÇMİŞ olayı, mükerrer olmadan,
// doğru sırada kalıcı hale getirmek. Bu yüzden her kayıt varsayılan olarak
// 'DOĞRULAMA_BEKLIYOR' işaretlenir — canlı yetkilendirmeden geçmediler.

export interface SyncBatchRecordInput {
  localSequenceId: number;
  deviceTimestamp: string;
  siteName: string;
  vehiclePlate: string;
  driverName?: string;
  tankName: string;
  amountLiters: number;
  flowRateLpm?: number;
}

export type SyncBatchRecordResult =
  | { localSequenceId: number; status: 'ACCEPTED'; transactionId: string }
  | { localSequenceId: number; status: 'DUPLICATE_SKIPPED'; transactionId: string }
  | { localSequenceId: number; status: 'ERROR'; error: string };

// Ticket notu: "Tek transaction yerine parti parti (200'lük) işleme, uzun
// kilitleri önler." Her KAYIT da kendi withTenant() transaction'ında (aşağıda)
// — bir kaydın hatası (örn. TANK_NOT_FOUND) diğerlerini rollback ETMEMELİ,
// AC kayıt-bazlı kabul/atla/hata durumu istiyor.
const SYNC_BATCH_CHUNK_SIZE = 200;

async function syncSingleOfflineRecord(deviceId: string, record: SyncBatchRecordInput): Promise<SyncBatchRecordResult> {
  try {
    return await withTenant(async (client, tenantId) => {
      const existing = await client.query(
        'SELECT id FROM transactions WHERE device_id = $1 AND local_sequence_id = $2',
        [deviceId, record.localSequenceId]
      );
      if (existing.rows.length > 0) {
        return { localSequenceId: record.localSequenceId, status: 'DUPLICATE_SKIPPED', transactionId: existing.rows[0].id };
      }

      // Tank kilidi + düşümü — createTransaction/finalizeDispenseSession'daki
      // AYNI FOR UPDATE deseni.
      const tankResult = await client.query(
        'SELECT id, capacity_liters, current_level_liters FROM tanks WHERE name = $1 AND site_name = $2 FOR UPDATE',
        [record.tankName, record.siteName]
      );
      if (tankResult.rows.length === 0) {
        throw new NotFoundError(`'${record.tankName}' tankı '${record.siteName}' şantiyesinde bulunamadı.`, { error: 'TANK_NOT_FOUND' });
      }
      const tank = tankResult.rows[0];
      const newLevel = Number(tank.current_level_liters) - record.amountLiters;

      // IOT-303.2 AC: "Negatif stok oluşursa işlemin durdurulup mutabakat
      // uyarısı üretilmesi... sessizce sıfırlanmamalı." Geçmişe dönük bir
      // kaydın, tankın o anda fiziksel olarak sahip olabileceğinden FAZLA
      // yakıt tükettiğini iddia etmesi bir ölçüm hatası ya da kaçak
      // göstergesidir — createTransaction/finalizeDispenseSession'daki
      // Math.max(0, ...) deseni burada BİLEREK KULLANILMIYOR: o desen CANLI
      // ikmaller için "tank boşaldı, 0'da dur" anlamına gelirken, burada
      // GEÇMİŞTE ZATEN OLMUŞ bir olayın kayda alınıp alınmayacağı söz
      // konusu — sessizce 0'a kırpıp kaydı yine de yaratmak, aslında hiç
      // gerçekleşmemiş olabilecek bir tüketimi mali kayıtlara sokardı.
      // Alarm KASITLI OLARAK burada değil, aşağıdaki catch bloğunda AYRI bir
      // transaction'da yazılıyor — bu transaction'ın kendisi reddedilen
      // işlemle birlikte ROLLBACK olacağından, audit log'u burada yazmak onu
      // da geri alırdı (alarm hiç kalıcı olmazdı).
      if (newLevel < 0) {
        throw new ConflictError(
          `'${record.tankName}' tankı için geçmişe dönük kayıt reddedildi: mevcut seviye (${tank.current_level_liters}L) istenen miktarı (${record.amountLiters}L) karşılayamıyor. Mutabakat gerekiyor.`,
          { error: 'NEGATIVE_STOCK_DETECTED', tankId: tank.id, previousLevel: Number(tank.current_level_liters) }
        );
      }

      const percentage = (newLevel / Number(tank.capacity_liters)) * 100;
      const newStatus = percentage < 20 ? 'KRİTİK' : percentage < 40 ? 'UYARI' : 'GÜVENLİ';
      await client.query('UPDATE tanks SET current_level_liters = $1, status = $2 WHERE id = $3', [newLevel, newStatus, tank.id]);

      // INV-1503 AC: "Geriye dönük offline kayıtlar doğru tarihteki fiyatla
      // maliyetlendirilmelidir" — atDate BİLEREK `record.deviceTimestamp`
      // (kaydın GERÇEK zamanı), `new Date()` (senkron ANI) DEĞİL.
      const syncMethod = await getTenantFuelCostMethod(client, tenantId);
      const syncCost = await computeFuelCost(client, syncMethod, tank.id, record.tankName, record.siteName, record.amountLiters, new Date(record.deviceTimestamp));

      // FUEL-410: bu geçmiş kayıt, o şantiyenin GEÇERLİ fail-open politikasını
      // aşıyor mu? Fuel zaten fiziksel olarak dispense edildiğinden kaydın
      // KENDİSİ reddedilMİYOR (negatif stok kontrolünden farklı olarak) —
      // yalnızca bir denetim uyarısı üretiliyor, çünkü bu ya politika
      // SONRADAN sıkılaştırıldığı için ya da cihaz politikayı görmezden
      // geldiği (tamper/bug) için olabilir; ikisi de operatör incelemesi ister.
      const policyViolations: string[] = [];
      const effectivePolicy = await getEffectiveFailOpenPolicy(record.siteName, client);
      if (effectivePolicy.fail_close) {
        policyViolations.push('FAIL_CLOSE_VIOLATED');
      }
      if (record.amountLiters > Number(effectivePolicy.max_liters_per_vehicle)) {
        policyViolations.push('MAX_LITERS_PER_VEHICLE_EXCEEDED');
      }
      const sameDayCountRes = await client.query(
        `SELECT COUNT(*)::int AS c FROM transactions
         WHERE vehicle_plate = $1 AND type = 'Çevrimdışı Senkron'
           AND created_at::date = $2::timestamptz::date`,
        [record.vehiclePlate, record.deviceTimestamp]
      );
      if (sameDayCountRes.rows[0].c + 1 > effectivePolicy.max_daily_dispenses_per_vehicle) {
        policyViolations.push('MAX_DAILY_DISPENSES_EXCEEDED');
      }
      if (policyViolations.length > 0) {
        await writeAuditLog(client, {
          action: 'OFFLINE_DISPENSE_POLICY_VIOLATION',
          targetType: 'vehicle',
          targetId: record.vehiclePlate,
          afterValue: { deviceId, localSequenceId: record.localSequenceId, siteName: record.siteName, amountLiters: record.amountLiters, violations: policyViolations, policyId: effectivePolicy.id }
        });
      }

      const id = generateId('tx');
      const hashSignature = crypto
        .createHmac('sha256', config.TRANSACTION_HASH_SECRET)
        .update(`${id}|${tenantId}|${record.vehiclePlate}|${record.amountLiters}|${deviceId}|${record.localSequenceId}`)
        .digest('hex');

      let insertResult;
      try {
        insertResult = await client.query(
          `INSERT INTO transactions
             (id, tenant_id, site_name, vehicle_plate, driver_name, tank_name, amount_liters, flow_rate_lpm, pump_status, type, rfid_auth, device_id, local_sequence_id, hash_signature, verification_status, created_at, unit_cost_liters, total_cost, device_reported_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING id`,
          [
            id, tenantId, record.siteName, record.vehiclePlate, record.driverName ?? null, record.tankName,
            record.amountLiters, record.flowRateLpm ?? null, 'TAMAMLANTI', 'Çevrimdışı Senkron', true,
            deviceId, record.localSequenceId, hashSignature, 'DOĞRULAMA_BEKLIYOR', record.deviceTimestamp,
            syncCost?.unitCostLiters ?? null, syncCost?.totalCost ?? null,
            // IOT-307: created_at ZATEN cihaz zamanına backdate edilir (yukarıda) — device_reported_at bunu
            // AÇIKÇA, kendi anlamıyla (created_at'ın gelecekte başka bir şey için yeniden yorumlanmasından
            // bağımsız) tekrarlar. server_received_at (DEFAULT) burada da NE ZAMAN SENKRONLANDIĞINI verir.
            record.deviceTimestamp
          ]
        );
      } catch (insertErr: any) {
        // Yarış durumu: aynı kaydın iki eşzamanlı sync-batch isteği (örn.
        // cihaz, yanıtı alamadığı için TÜM batch'i tekrar gönderdi) yukarıdaki
        // SELECT'i İKİSİ DE "yeni" görebilir — asıl güvence burada, veritabanı
        // seviyesindeki UNIQUE (device_id, local_sequence_id) kısıtı.
        if (insertErr.code === '23505') {
          const raceCheck = await client.query(
            'SELECT id FROM transactions WHERE device_id = $1 AND local_sequence_id = $2',
            [deviceId, record.localSequenceId]
          );
          return { localSequenceId: record.localSequenceId, status: 'DUPLICATE_SKIPPED' as const, transactionId: raceCheck.rows[0]?.id ?? 'unknown' };
        }
        throw insertErr;
      }

      return { localSequenceId: record.localSequenceId, status: 'ACCEPTED', transactionId: insertResult.rows[0].id };
    });
  } catch (err: any) {
    if (err?.details?.error === 'NEGATIVE_STOCK_DETECTED') {
      // Reddedilen işlemin transaction'ı (yukarıda) zaten ROLLBACK oldu —
      // alarmın KALICI olması için tamamen AYRI, bağımsız bir transaction'da
      // yazılıyor (aksi halde audit log de rollback ile birlikte kaybolurdu).
      try {
        await withTenant(async (client) => {
          await writeAuditLog(client, {
            action: 'NEGATIVE_STOCK_ALARM',
            targetType: 'tank',
            targetId: err.details.tankId,
            beforeValue: { currentLevelLiters: err.details.previousLevel },
            afterValue: {
              rejectedAmountLiters: record.amountLiters,
              deviceId,
              localSequenceId: record.localSequenceId,
              deviceTimestamp: record.deviceTimestamp
            }
          });
        });
      } catch (auditErr) {
        logger.error({ err: auditErr }, '🚨 [IOT-303.2] Negatif stok alarmı denetim izine yazılamadı.');
      }
      logger.error(
        { deviceId, localSequenceId: record.localSequenceId, tankName: record.tankName },
        `🚨 [IOT-303.2] MUTABAKAT ALARMI: geçmişe dönük kayıt '${record.tankName}' tankını negatife düşürüyordu, reddedildi.`
      );
    }
    return { localSequenceId: record.localSequenceId, status: 'ERROR', error: err.details?.error || err.message || 'UNKNOWN_ERROR' };
  }
}

/**
 * AC: "İki alt issue da... geçmişe dönük kronolojik stok işleme." Burada
 * yalnızca BATCH'İN KENDİ İÇİNDE cihaz zaman damgasına göre artan sırada
 * uygulanır — kayıtlar arasında FOR UPDATE ile atomik, ardışık düşüm yapılır.
 * Bu, IOT-303.2'nin istediği "batch'in aralarına girmiş CANLI (online)
 * ikmallerle birlikte TAM yeniden hesaplama" DEĞİLDİR — o, tank bakiyesinin
 * olay-tabanlı (event-sourced) yeniden türetilmesini gerektiren ayrı ve daha
 * büyük bir problem (bkz. #107), kasıtlı olarak bu issue'nun kapsamı dışında.
 */
export async function syncOfflineDispenseBatch(
  deviceId: string,
  records: SyncBatchRecordInput[]
): Promise<SyncBatchRecordResult[]> {
  const sorted = [...records].sort(
    (a, b) => new Date(a.deviceTimestamp).getTime() - new Date(b.deviceTimestamp).getTime()
  );

  const results: SyncBatchRecordResult[] = [];
  for (let i = 0; i < sorted.length; i += SYNC_BATCH_CHUNK_SIZE) {
    const chunk = sorted.slice(i, i + SYNC_BATCH_CHUNK_SIZE);
    for (const record of chunk) {
      results.push(await syncSingleOfflineRecord(deviceId, record));
    }
  }
  return results;
}
