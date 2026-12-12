import crypto from 'crypto';
import { config } from '../../../config/env';
import { ForbiddenError, BadRequestError, ConflictError, NotFoundError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { logger } from '../../../utils/logger';
import { withTenant } from '../../withTenant';
import { emitTenantBroadcast } from '../../../events/tenantBroadcastBus';
import { periodWindowFor } from '../../../fuel/quotaPeriod';
import { createSession, listActiveSessions } from '../../../services/dispenseSessionService';
import type { DispenseSession } from '../../../services/dispenseSessionService';
import { withQuotaLock } from '../../../services/quotaLockService';
import { computeFuelCost } from '../../../fuel/fuelCostService';
import { areFuelTypesCompatible } from '../../../fuel/fuelTypes';
import { cardDeniedWithClient } from '../devices/rfidCards';
import { round2 } from './quotas';
import { getTenantFuelCostMethod, recordCrossSiteDenialFromError, withDenialContext } from './transactions';
import type { TransactionRecord } from './transactions';
import { raiseAlarm } from '../monitoring/alarms';
import { assertCrossSiteModuleEnabled } from '../platform/companies';

// ============================================================================
// FUEL-401: RFID-TETİKLEMELİ İKMAL OTURUMU — YETKİLENDİRME ZİNCİRİ + FİNALİZE
// ============================================================================

// Aracın kendi fuel_capacity_liters'ı tanımlı değilse (NULL) kullanılan
// güvenli üst sınır — tipik bir kamyon/iş makinesi yakıt deposu kapasitesi.
// Ticket'ta sabit bir "kota" mekanizması tanımlanmıyor; aynı şantiyede kota
// kontrolü zaten aracın KENDİ depo kapasitesiyle doğal olarak sınırlı (çapraz
// şantiye durumu ayrıca cross_site_permissions.allowed_liters ile sınırlanır
// — bkz. aşağıdaki çapraz şantiye bloğu, createTransaction'daki FUEL-402
// deseniyle birebir aynı).
const DEFAULT_MAX_DISPENSE_LITERS = 300;

export interface DispenseAuthResult {
  vehiclePlate: string;
  driverName: string;
  siteName: string;
  tankName: string;
  maxAllowedLiters: number;
  /** FUEL-407: ikmalin yakıt tipi (tanktan) — oturum/transaction taşır. */
  tankFuelType: string | null;
  /**
   * FUEL-402.2: oturum artık BURADA (gerekirse kota kilidi ALTINDA)
   * oluşturuluyor — çağıran (routes.ts) ayrıca dispenseSessionService.
   * createSession() çağırmaz. Bkz. fonksiyonun kendi doc yorumu.
   */
  session: DispenseSession;
}

export async function authorizeDispenseRequest(input: Parameters<typeof authorizeDispenseRequestCore>[0]): Promise<DispenseAuthResult> {
  try {
    return await authorizeDispenseRequestCore(input);
  } catch (err) {
    await recordCrossSiteDenialFromError(err, 'DEVICE');
    throw err;
  }
}

/**
 * FUEL-401.1 — "request-auth" ucunun yetkilendirme zinciri: kart aktif mi →
 * araç aktif mi → şantiye yetkisi → kota → tank seviyesi. Her ret, ticket'ın
 * istediği makine-okunur bir `error` koduyla (details.error) fırlatılır —
 * cihaz firmware'i buna göre farklı bir LED/ekran mesajı gösterebilir.
 *
 * Cihazın kendisinin (MQTT presence) ONLINE olup olmadığı BİLEREK ayrı bir
 * adım olarak kontrol EDİLMİYOR: bu isteğin kendisi zaten hardwareAuthMiddleware
 * üzerinden geçerli bir HMAC imzasıyla geldi — cihaz bu ANDA HTTP üzerinden
 * kanıtlanmış şekilde canlı. MQTT presence farklı bir kanaldır (telemetri) ve
 * o kanalın gecikmeli/susmuş olması bu HTTP isteğinin geçerliliğini etkilemez;
 * ayrı bir kontrol eklemek gereksiz bir yanlış-red kaynağı olurdu.
 */
async function authorizeDispenseRequestCore(input: {
  rfidCardId: string;
  tankName: string;
  deviceSiteName: string;
  deviceId?: string;
}): Promise<DispenseAuthResult> {
  return withTenant(async (client, tenantId) => {
    // 0. AUTH-210 — DENYLIST WHITELIST'TEN ÖNCE. Kayıp/çalıntı/değiştirilmiş
    // bir kart, sisteme kayıtlı ve sürücüsü aktif olsa BİLE ikmal alamaz.
    if (await cardDeniedWithClient(client, tenantId, input.rfidCardId)) {
      throw new ForbiddenError(
        `'${input.rfidCardId}' kartı kara listede (kayıp/çalıntı/değiştirilmiş) — ikmal reddedildi.`,
        { error: 'RFID_CARD_BLOCKED' }
      );
    }

    // 1. Kart tanınıyor mu, sürücü aktif mi?
    const driverRes = await client.query(
      'SELECT name, status FROM drivers WHERE rfid_card_id = $1',
      [input.rfidCardId]
    );
    if (driverRes.rows.length === 0) {
      // FLEET-1402 AC: "Eşleşmemiş kart okutulduğunda uyarı... panele anlık
      // düşmelidir." Önceden yalnızca CİHAZA (pompaya, 403 üzerinden) bir
      // ret dönüyordu — panelde AÇIK olan bir yöneticinin ekranına HİÇBİR
      // şey yansımıyordu. `flow:unauthorized` (FUEL-406) ile AYNI desen:
      // yayın BAŞARISIZ olursa (Socket.io'nun kendi bir sorunu) ana
      // yetkilendirme reddi ETKİLENMEMELİ, bu yüzden try/catch İÇİNDE.
      try {
        emitTenantBroadcast(tenantId, 'rfid:unmatched', {
          cardUid: input.rfidCardId,
          siteName: input.deviceSiteName,
          deviceId: input.deviceId ?? null,
          detectedAt: new Date().toISOString()
        });
      } catch (err) {
        logger.warn({ err }, '⚠️ [FLEET-1402] rfid:unmatched Socket.io yayını başarısız.');
      }
      throw new ForbiddenError(`'${input.rfidCardId}' kartı sisteme kayıtlı değil.`, { error: 'CARD_UNKNOWN' });
    }
    const driver = driverRes.rows[0];
    // Sürücü durumu 'AKTİF'|'SAHADA'|'İZİNLİ'|'PASİF' olabilir (bkz.
    // frontend/src/types/index.ts) — 'SAHADA' (o an sahada/görevde) da
    // çalışan bir durumdur, yalnızca 'İZİNLİ' ve 'PASİF' ikmal almamalı.
    if (driver.status !== 'AKTİF' && driver.status !== 'SAHADA') {
      throw new ForbiddenError(`'${driver.name}' sürücüsü aktif değil (durum: ${driver.status}).`, { error: 'DRIVER_INACTIVE' });
    }

    // 2. Sürücüye atanmış aktif bir araç var mı?
    const vehicleRes = await client.query(
      'SELECT id, plate, status, site_name, fuel_capacity_liters, fuel_type FROM vehicles WHERE assigned_driver_name = $1',
      [driver.name]
    );
    if (vehicleRes.rows.length === 0) {
      throw new ForbiddenError(`'${driver.name}' sürücüsüne atanmış bir araç bulunamadı.`, { error: 'NO_VEHICLE_ASSIGNED' });
    }
    const vehicle = vehicleRes.rows[0];
    if (vehicle.status !== 'AKTİF') {
      throw new ForbiddenError(`'${vehicle.plate}' plakalı araç aktif değil (durum: ${vehicle.status}).`, { error: 'VEHICLE_BLOCKED' });
    }

    if (!input.deviceId) {
      // Tek gerçek çağıran (routes.ts /dispense/request-auth) hardwareAuthMiddleware
      // ÜZERİNDEN geçtiği için deviceId HER ZAMAN doludur — oturum (Redis
      // rezervasyonu) deviceId'siz oluşturulamayacağından bu erken, açık bir
      // kontrol (sessizce yanlış bir deviceId üretmek yerine).
      throw new BadRequestError('deviceId zorunlu — donanım kimlik doğrulaması olmadan ikmal oturumu açılamaz.', { error: 'DEVICE_ID_REQUIRED' });
    }
    const deviceId = input.deviceId;

    // 3. Şantiye yetkisi + kota — createTransaction'daki FUEL-402 deseniyle
    // birebir aynı (çapraz şantiyede cross_site_permissions.allowed_liters
    // üst sınırı belirler; aynı şantiyede aracın kendi depo kapasitesi).
    const initialMaxAllowedLiters = vehicle.fuel_capacity_liters ? Number(vehicle.fuel_capacity_liters) : DEFAULT_MAX_DISPENSE_LITERS;

    // FUEL-402.2: 3.4/3.5/4/4.5 numaralı kontroller + oturum (=rezervasyon)
    // oluşturma TEK bir kapanışta toplandı. Çapraz şantiye durumunda bunların
    // TÜMÜ `lock:quota:{permissionId}` kilidi ALTINDA çalışır (ticket AC:
    // "kilit altında bakiye okuma, REZERVASYON ve serbest bırakma") — aksi
    // halde bakiye kontrolüyle oturumun Redis'e yazılması arasındaki boşlukta
    // başka bir eşzamanlı istek AYNI kotayı görüp onu da onaylayabilir
    // (ticket'ın uç durum notu: "500 litrelik kotayla 3 araç aynı anda
    // başlayabilir").
    const finishAuthorization = async (maxAllowedLitersIn: number, crossSitePermissionId: string | null): Promise<DispenseAuthResult> => {
      let maxAllowedLiters = maxAllowedLitersIn;

      // 3.4 FLEET-1406 — araç bazlı dönemsel yakıt limiti. Bu, çapraz şantiye
      // kotasından FARKLI bir kavramdır (Kritik Not) — ikisi BİRLİKTE
      // değerlendirilir, en kısıtlayıcı olan kazanır (aşağıdaki Math.min).
      const limitRes = await client.query(`SELECT * FROM vehicle_fuel_limits WHERE vehicle_id = $1 AND status = 'AKTİF'`, [vehicle.id]);
      if (limitRes.rows.length > 0) {
        const limit = limitRes.rows[0];
        const { periodStart, periodEnd } = periodWindowFor(limit.period_type, new Date());
        const limitConsRes = await client.query(
          `SELECT COALESCE(SUM(amount_liters), 0)::numeric AS c FROM transactions
            WHERE vehicle_plate = $1 AND created_at >= $2 AND created_at < $3`,
          [vehicle.plate, periodStart.toISOString(), periodEnd.toISOString()]
        );
        const consumed = Number(limitConsRes.rows[0].c);
        const tempActive = !!(limit.temp_increase_liters && limit.temp_increase_until && new Date(limit.temp_increase_until) >= new Date());
        const effectiveLimit = Number(limit.limit_liters) + (tempActive ? Number(limit.temp_increase_liters) : 0);
        const limitRemaining = effectiveLimit - consumed;

        if (limit.enforcement === 'REJECT') {
          if (limitRemaining <= 0) {
            throw new ConflictError(
              `'${vehicle.plate}' plakalı aracın ${limit.period_type} yakıt limiti (${effectiveLimit} L) doldu.`,
              { error: 'VEHICLE_FUEL_LIMIT_EXCEEDED', limitLiters: effectiveLimit, consumedLiters: round2(consumed) }
            );
          }
          maxAllowedLiters = Math.min(maxAllowedLiters, limitRemaining);
        } else if (limitRemaining <= 0) {
          // 'WARN' — ikmali ENGELLEMEZ, yalnızca AI-507 birleşik alarmına düşer.
          await raiseAlarm(client, tenantId, {
            alarmKey: `VEHICLE_LIMIT_EXCEEDED:${vehicle.id}`,
            category: 'VEHICLE_LIMIT_EXCEEDED',
            severity: 'WARNING',
            title: `Araç yakıt limiti aşıldı (uyarı modu): ${vehicle.plate} (${round2(consumed)}/${effectiveLimit} L)`,
            siteName: vehicle.site_name,
            subjectType: 'VEHICLE',
            subjectId: vehicle.plate,
            detail: { periodType: limit.period_type, limitLiters: effectiveLimit, consumedLiters: round2(consumed) }
          });
        }
      }

      // 3.5 FUEL-407 — pompa-tank eşlemesi. Bu cihaz bir tanka bağlıysa ve
      // istekteki tankName ondan farklıysa yanlış yapılandırma/manipülasyon
      // vardır; reddet. (Eşleme yoksa istekteki tankName olduğu gibi kullanılır.)
      const devRes = await client.query(
        'SELECT tank_name FROM hardware_devices WHERE device_id = $1',
        [deviceId]
      );
      const mappedTank: string | null = devRes.rows[0]?.tank_name ?? null;
      if (mappedTank && mappedTank !== input.tankName) {
        throw new ConflictError(
          `Pompa '${deviceId}' '${mappedTank}' tankına bağlı ama istek '${input.tankName}' tankını gösteriyor.`,
          { error: 'DEVICE_TANK_MISMATCH', mappedTank, requestedTank: input.tankName }
        );
      }

      // 4. Tank bu şantiyede var mı, seviyesi yeterli mi?
      const tankRes = await client.query(
        'SELECT current_level_liters, fuel_type, dead_volume_liters, operational_status FROM tanks WHERE name = $1 AND site_name = $2',
        [input.tankName, input.deviceSiteName]
      );
      if (tankRes.rows.length === 0) {
        throw new NotFoundError(`'${input.tankName}' tankı '${input.deviceSiteName}' şantiyesinde bulunamadı.`, { error: 'TANK_NOT_FOUND' });
      }
      const tankFuelType: string | null = tankRes.rows[0].fuel_type ?? null;

      // INV-1501 AC (tank durumu — mevcut stok göstergesi `status`'tan AYRI bir yaşam döngüsü):
      // bakımda/devre dışı bir tank, DOLU olsa bile OTOMATİK ikmale kapalıdır — bu, insan gözetimi
      // olmadan çalışan RFID/pompa akışının, teknisyenin "bu tank şu an bakımda" işaretini görmezden
      // gelmesini engeller. Manuel/operatör ikmali (createTransactionCore) BİLEREK bu kontrolü
      // TAŞIMAZ — o yol zaten insan gözetimi altındadır (bkz. o fonksiyondaki tolerans notu).
      const tankOperationalStatus: string = tankRes.rows[0].operational_status;
      if (tankOperationalStatus !== 'AKTİF') {
        throw new ForbiddenError(
          `'${input.tankName}' tankı şu an ikmale kapalı (durum: ${tankOperationalStatus}).`,
          { error: 'TANK_UNAVAILABLE', operationalStatus: tankOperationalStatus }
        );
      }

      // 4.5 FUEL-407 AC: "Araç yakıt tipi uyuşmazlığında ikmal reddedilmelidir."
      if (!areFuelTypesCompatible(vehicle.fuel_type, tankFuelType)) {
        throw new ForbiddenError(
          `Yanlış yakıt tipi: '${vehicle.plate}' aracı '${vehicle.fuel_type}' alır, '${input.tankName}' tankı '${tankFuelType}' içerir.`,
          { error: 'FUEL_TYPE_MISMATCH', vehicleFuelType: vehicle.fuel_type, tankFuelType }
        );
      }

      // INV-1501 AC: "kullanılabilir stok, ölü hacim düşülerek gösterilmelidir" — burada yalnızca
      // GÖSTERİM değil, otomatik ikmalde İZİN VERİLEN üst sınırın KENDİSİ ölü hacmi hesaba katar;
      // aksi halde sistem, pompanın fiziksel olarak asla çekemeyeceği bir miktarı "izinli" sayardı.
      const usableTankLevel = Number(tankRes.rows[0].current_level_liters) - Number(tankRes.rows[0].dead_volume_liters);
      if (usableTankLevel <= 0) {
        throw new ConflictError(`'${input.tankName}' tankında (ölü hacim düşüldüğünde) yakıt kalmamış.`, { error: 'TANK_LOW' });
      }
      maxAllowedLiters = Math.min(maxAllowedLiters, usableTankLevel);

      // FUEL-402.2: rezervasyon — kilit tutulurken (çapraz şantiye) YA DA
      // kilitsiz (aynı şantiye, paylaşılan bir kota YOK) bu, YUKARIDAKİ TÜM
      // kontrollerin ARDINDAN, nihai maxAllowedLiters ile Redis'e YAZILIR.
      const session = await createSession({
        tenantId,
        siteName: vehicle.site_name,
        deviceId,
        vehiclePlate: vehicle.plate,
        driverName: driver.name,
        tankName: input.tankName,
        maxAllowedLiters,
        crossSitePermissionId
      });

      return {
        vehiclePlate: vehicle.plate,
        driverName: driver.name,
        siteName: vehicle.site_name,
        tankName: input.tankName,
        maxAllowedLiters,
        tankFuelType,
        session
      };
    };

    if (vehicle.site_name !== input.deviceSiteName) {
      await assertCrossSiteModuleEnabled(client, tenantId, vehicle.plate, input.deviceSiteName);
      const permRes = await client.query(
        `SELECT id, allowed_liters, used_liters FROM cross_site_permissions
         WHERE vehicle_plate = $1 AND target_site = $2 AND status = 'AKTİF' AND expiry_date >= CURRENT_DATE`,
        [vehicle.plate, input.deviceSiteName]
      );
      if (permRes.rows.length === 0) {
        throw withDenialContext(
          new ForbiddenError(
            `'${vehicle.plate}' plakalı aracın '${input.deviceSiteName}' şantiyesinde geçerli bir çapraz şantiye ikmal yetkisi yok.`,
            { error: 'NO_SITE_PERMISSION' }
          ),
          { vehiclePlate: vehicle.plate, homeSite: vehicle.site_name, targetSite: input.deviceSiteName, reason: 'NO_SITE_PERMISSION' }
        );
      }
      const perm = permRes.rows[0];

      return withQuotaLock(perm.id, async () => {
        // FUEL-402.1'in getQuotaBalance()'ıyla AYNI desen: henüz FİNALİZE
        // OLMAMIŞ (AUTHORIZED/PUMPING/FINALIZING) diğer aktif oturumların
        // rezerve ettiği miktar, DB'deki (ZATEN kesinleşmiş) used_liters'a
        // EK olarak düşülür — aksi halde bu miktar hiç görünmez. Eşleme
        // `crossSitePermissionId` ÜZERİNDEN yapılır (vehiclePlate+siteName
        // DEĞİL): DispenseSession.siteName ARACIN KENDİ (home) şantiyesini
        // taşır, hedef şantiyeyle asla eşleşmez — canlı yakalanan bug.
        const reservedLiters = (await listActiveSessions())
          .filter((s) => s.crossSitePermissionId === perm.id)
          .reduce((sum, s) => sum + Number(s.maxAllowedLiters || 0), 0);
        const remaining = Number(perm.allowed_liters) - Number(perm.used_liters) - reservedLiters;
        if (remaining <= 0) {
          throw withDenialContext(
            new ConflictError(`Çapraz şantiye kotası tükenmiş.`, { error: 'QUOTA_EXHAUSTED', reservedLiters: round2(reservedLiters) }),
            { vehiclePlate: vehicle.plate, homeSite: vehicle.site_name, targetSite: input.deviceSiteName, reason: 'QUOTA_EXHAUSTED', permissionId: perm.id, allowedLiters: Number(perm.allowed_liters), usedLiters: Number(perm.used_liters) }
          );
        }
        return finishAuthorization(Math.min(initialMaxAllowedLiters, remaining), perm.id);
      });
    }

    return finishAuthorization(initialMaxAllowedLiters, null);
  });
}

// FUEL-401.4 AC: totalizatör farkı ile cihazın kendi bildirdiği miktar
// arasındaki sapma bu oranı aşarsa kayıt otomatik "doğrulandı" sayılmaz.
const DISCREPANCY_THRESHOLD_RATIO = 0.01; // %1

export interface FinalizeDispenseInput {
  siteName: string;
  vehiclePlate: string;
  driverName: string | null;
  tankName: string;
  startTotalizerLiters: number;
  endTotalizerLiters: number;
  reportedLiters: number;
  flowRateLpm: number | null;
  idempotencyKey: string;
  forceManualVerification: boolean;
  /** IOT-307 — finalize isteğinin HMAC X-Timestamp'i (hardwareAuthMiddleware'in doğruladığı, ms). */
  deviceReportedAtMs: number;
}

/**
 * FUEL-401.4 — "finalize" ucu. createTransaction'ın (manuel/operatör ikmali)
 * tank-düşümü + çapraz-şantiye-kota deseniyle BİREBİR aynı mantığı, cihaz
 * kaynaklı otomatik ikmaller için idempotency + hash_signature + sapma
 * doğrulamasıyla genişletir. createTransaction'ın YERİNE geçmiyor — o
 * endpoint (manuel/operatör tetiklemeli tek seferlik ikmal) olduğu gibi
 * duruyor, bu tamamen ayrı, RFID/state-machine tetiklemeli bir akış.
 */
/**
 * FUEL-401.4 — finalize akışının, oturum state machine'ine dokunmadan ÖNCE
 * çağırdığı idempotency ön kontrolü. Neden ayrı bir fonksiyon: bir cihaz
 * finalize isteğini başarıyla işletip sunucu yanıtı GERİ DÖNMEDEN (ağ
 * kesintisi) aynı isteği tekrar gönderirse, o sıradaki oturum artık
 * COMPLETED'dır — routes.ts önce bunu kontrol etmezse dispenseSessionService
 * beginFinalize() COMPLETED→FINALIZING geçişini reddeder ve idempotent
 * yanıt yerine 409 döner (bkz. test_fuel401_dispense_session.ts Test 10).
 */
export async function findTransactionByIdempotencyKey(idempotencyKey: string): Promise<TransactionRecord | null> {
  return withTenant(async (client) => {
    const result = await client.query('SELECT * FROM transactions WHERE idempotency_key = $1', [idempotencyKey]);
    return result.rows[0] ?? null;
  });
}

export async function finalizeDispenseSession(
  data: FinalizeDispenseInput
): Promise<TransactionRecord & { alreadyExisted: boolean }> {
  return withTenant(async (client, tenantId) => {
    // İdempotency: cihaz ağ kesintisi sonrası AYNI finalize isteğini tekrar
    // gönderebilir — ikinci bir kayıt yaratmak yerine var olanı döndür.
    const existing = await client.query('SELECT * FROM transactions WHERE idempotency_key = $1', [data.idempotencyKey]);
    if (existing.rows.length > 0) {
      return { ...(existing.rows[0] as TransactionRecord), alreadyExisted: true };
    }

    // Totalizatör farkı asıl doğruluk kaynağı — cihazın kendi bildirdiği
    // `reportedLiters`e KÖRÜ KÖRÜNE güvenilmez (ticket notu).
    const totalizerLiters = Math.max(0, data.endTotalizerLiters - data.startTotalizerLiters);
    const discrepancyRatio = data.reportedLiters > 0
      ? Math.abs(totalizerLiters - data.reportedLiters) / data.reportedLiters
      : 0;
    const needsVerification = data.forceManualVerification || discrepancyRatio > DISCREPANCY_THRESHOLD_RATIO;

    // Tank seviyesi düşümü — createTransaction'daki AYNI kilitli-satır deseni.
    let finalizeFuelType: string | null = null;
    let finalizeCost: { unitCostLiters: number; totalCost: number } | null = null;
    if (data.tankName) {
      const tankResult = await client.query(
        'SELECT id, capacity_liters, current_level_liters, fuel_type FROM tanks WHERE name = $1 AND site_name = $2 FOR UPDATE',
        [data.tankName, data.siteName]
      );
      if (tankResult.rows.length > 0) {
        const tank = tankResult.rows[0];
        finalizeFuelType = tank.fuel_type ?? null;
        const newLevel = Math.max(0, Number(tank.current_level_liters) - totalizerLiters);
        const percentage = (newLevel / Number(tank.capacity_liters)) * 100;
        const newStatus = percentage < 20 ? 'KRİTİK' : percentage < 40 ? 'UYARI' : 'GÜVENLİ';
        await client.query('UPDATE tanks SET current_level_liters = $1, status = $2 WHERE id = $3', [newLevel, newStatus, tank.id]);

        // INV-1503 — createTransaction'daki AYNI desen.
        const method = await getTenantFuelCostMethod(client, tenantId);
        finalizeCost = await computeFuelCost(client, method, tank.id, data.tankName, data.siteName, totalizerLiters, new Date());
      }
    }

    // Çapraz şantiye kota kullanımı — createTransaction'daki AYNI desen.
    const vehicleRes = await client.query('SELECT site_name FROM vehicles WHERE plate = $1', [data.vehiclePlate]);
    if (vehicleRes.rows.length > 0 && vehicleRes.rows[0].site_name !== data.siteName) {
      const permRes = await client.query(
        `SELECT id, allowed_liters, used_liters FROM cross_site_permissions
         WHERE vehicle_plate = $1 AND target_site = $2 AND status = 'AKTİF' AND expiry_date >= CURRENT_DATE
         FOR UPDATE`,
        [data.vehiclePlate, data.siteName]
      );
      if (permRes.rows.length > 0) {
        const perm = permRes.rows[0];
        const newUsed = Number(perm.used_liters) + totalizerLiters;
        const newPermStatus = newUsed >= Number(perm.allowed_liters) ? 'KULLANILDI' : 'AKTİF';
        await client.query('UPDATE cross_site_permissions SET used_liters = $1, status = $2 WHERE id = $3', [newUsed, newPermStatus, perm.id]);
      }
    }

    const id = generateId('tx');
    // Değişmezlik mührü: sonradan doğrudan DB üzerinden (bu sunucu sırrını
    // bilmeden) fark ettirilmeden değiştirilemeyecek bir HMAC. Kaydın kendisi
    // hash'i taşır ama onu OTOMATİK yeniden hesaplayıp karşılaştıran bir
    // denetim job'ı henüz yok (kapsam dışı — audit tooling ayrı bir ticket).
    const hashSignature = crypto
      .createHmac('sha256', config.TRANSACTION_HASH_SECRET)
      .update(`${id}|${tenantId}|${data.vehiclePlate}|${totalizerLiters}|${data.idempotencyKey}`)
      .digest('hex');

    const result = await client.query(
      `INSERT INTO transactions
         (id, tenant_id, site_name, vehicle_plate, driver_name, tank_name, amount_liters, flow_rate_lpm, pump_status, type, rfid_auth, idempotency_key, hash_signature, verification_status, fuel_type, unit_cost_liters, total_cost, device_reported_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
      [
        id, tenantId, data.siteName, data.vehiclePlate, data.driverName, data.tankName,
        totalizerLiters, data.flowRateLpm, 'TAMAMLANDI', 'Otomatik', true,
        data.idempotencyKey, hashSignature, needsVerification ? 'DOĞRULAMA_BEKLIYOR' : 'DOĞRULANDI', finalizeFuelType,
        finalizeCost?.unitCostLiters ?? null, finalizeCost?.totalCost ?? null, new Date(data.deviceReportedAtMs)
      ]
    );
    return { ...(result.rows[0] as TransactionRecord), alreadyExisted: false };
  });
}
