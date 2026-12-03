import { logger } from '../utils/logger';
import { mqttService } from '../iot/mqttClient';
import { getAllHardwareDevices, sweepTimedOutCalibrations, getAllTenantIds, getTenantIdsWithRunningRollouts } from '../db/adminDb';
import { sweepTimedOutSessions } from '../services/dispenseSessionService';
import { advanceRunningFirmwareRollouts } from '../services/firmwareRolloutService';
import { checkBrokerTls } from '../services/brokerTlsService';
import { broadcastToTenant } from '../socket/socketServer';
import { runWithTenant } from '../context/tenantContext';
import { runDeviceHealthScoreSweepForCurrentTenant } from '../db/tenantDb';
import { DAY_MS, HOUR_MS, SECOND_MS, every, everyForEachTenant, type StopJob } from './scheduler';

export function startDeviceJobs(): StopJob[] {
  // FW-1307: broker sertifikası — açılışta bir kez (yeni kurulumda hata hemen görünsün), sonra saatlik.
  const tlsCheck = async () => {
    try {
      await checkBrokerTls();
    } catch (err) {
      logger.error({ err }, '🚨 [FW-1307] Broker TLS denetimi başarısız.');
    }
  };
  const first = setTimeout(() => void tlsCheck(), 30 * SECOND_MS);
  first.unref?.();
  return [
    () => clearTimeout(first),
    every(HOUR_MS, tlsCheck),

    // FUEL-401.3 AC: "15 saniye heartbeat gelmezse oturum düşürülmelidir." Bu
    // kontrol REQUEST-DRIVEN olamaz — cihaz tamamen çökmüşse (heartbeat isteği
    // hiç gelmiyor) hiçbir route tetiklenmez, bu yüzden sunucu periyodik olarak
    // KENDİSİ tüm kayıtlı cihazların oturumlarını süpürür. Ticket'ın önerdiği
    // BullMQ delayed job yerine (bu kod tabanında BullMQ yok) mevcut
    // mqttClient.ts'in manuel-backoff deseniyle tutarlı düz bir setInterval.
    every(5 * SECOND_MS, async () => {
      try {
        const registeredDevices = await getAllHardwareDevices();
        const timedOutSessions = await sweepTimedOutSessions(registeredDevices.map((d) => d.device_id));
        for (const session of timedOutSessions) {
          mqttService.publishCommand(session.deviceId, 'FORCE_CUTOFF', { reason: 'HEARTBEAT_TIMEOUT', sessionId: session.sessionId });
          broadcastToTenant(session.tenantId, 'dispense:session', session);
        }
      } catch (err) {
        logger.error({ err }, '🚨 [FUEL-401] Heartbeat zaman aşımı süpürmesi başarısız.');
      }
    }),

    // FUEL-404.1: bir kalibrasyon komutu cihaza gönderildikten sonra ack hiç
    // gelmezse (cihaz kapalı/bağlantısız) "BEKLIYOR" durumunda sonsuza kadar
    // kalmamalı — heartbeat süpürücüsüyle AYNI gerekçe/desen.
    every(30 * SECOND_MS, async () => {
      try {
        const timedOut = await sweepTimedOutCalibrations();
        for (const cmd of timedOut) {
          broadcastToTenant(cmd.tenantId, 'calibration:timeout', { commandId: cmd.id, deviceId: cmd.deviceId });
          logger.warn({ commandId: cmd.id, deviceId: cmd.deviceId }, `⏱️ [FUEL-404.1] Kalibrasyon komutu ack zaman aşımına uğradı: '${cmd.deviceId}'.`);
        }
      } catch (err) {
        logger.error({ err }, '🚨 [FUEL-404.1] Kalibrasyon zaman aşımı süpürmesi başarısız.');
      }
    }),

    // IOT-306: kademeli firmware dağıtımı. Aşamayı asıl ilerleten cihazın sonuç bildirimidir
    // (FW-1311); bu tur zaman aşımına uğrayanları kapatır, ikmali biten cihazlara gönderir ve
    // yeniden başlayan sunucuda yarım kalan dağıtımı sürdürür.
    everyForEachTenant({
      everyMs: 30 * SECOND_MS,
      tenants: () => getTenantIdsWithRunningRollouts(),
      listError: '🚨 [IOT-306] Süren dağıtımlar alınamadı, bu tur atlandı.',
      error: '🚨 [IOT-306] Firmware dağıtımı ilerletilemedi.',
      run: (tenantId) => runWithTenant({ tenantId }, () => advanceRunningFirmwareRollouts())
    }),

    // IOT-308 AC: "aylık online SLA... eşik altına düşünce bildirim." Ticket
    // NestJS + @nestjs/schedule öneriyor — yukarıdaki süpürücülerle AYNI düz
    // setInterval. Günlük bir tur: her AKTİF cihaz için sağlık skoru hesaplar,
    // kritik eşiğin altındakiler için AI-507'ye (DEVICE_HEALTH_SCORE_LOW) alarm.
    everyForEachTenant({
      everyMs: DAY_MS,
      tenants: () => getAllTenantIds(),
      listError: '🚨 [IOT-308] Tenant listesi alınamadı, bu cihaz sağlığı turu atlandı.',
      error: '🚨 [IOT-308] Cihaz sağlığı taraması başarısız.',
      run: async (tenantId) => {
        const r = await runWithTenant({ tenantId }, () => runDeviceHealthScoreSweepForCurrentTenant());
        if (r.alarmsRaised > 0) {
          logger.info({ tenantId, ...r }, `🛰️ [IOT-308] Cihaz sağlığı taraması: ${r.alarmsRaised} yeni/tekrarlanan alarm.`);
        }
      }
    })
  ];
}
