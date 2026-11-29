import { Router, Request, Response, NextFunction } from 'express';
import { runWithTenant } from '../../context/tenantContext';
import { syncOfflineDispenseBatch, getTenantTanks } from '../../db/tenantDb';
import { recordDispenseCompleted } from '../../observability/metrics';
import { validateRequest } from '../../middleware/validateMiddleware';
import { syncBatchSchema } from '../../schemas/transactionSchema';
import { hardwareAuthMiddleware } from '../../middleware/hardwareAuthMiddleware';
import { lorawanWebhookAuth } from '../../middleware/lorawanWebhookAuthMiddleware';
import { broadcastToTenant } from '../../socket/socketServer';
import { logger } from '../../utils/logger';
import { hardwareRateLimiter, lorawanWebhookRateLimiter } from '../../middleware/rateLimitMiddleware';
import { lorawanUplinkSchema } from '../../schemas/lorawanWebhookSchema';
import { ingestLoRaWANUplink } from '../../services/lorawanUplinkService';

const router = Router();

/**
 * POST /api/v1/telemetry/hardware-data
 * Protected by AUTH-202 HMAC-SHA256 Hardware Authentication Middleware
 * Receives verified telemetries from ESP32 & IoT sensors
 */
router.post(
  '/telemetry/hardware-data',
  hardwareRateLimiter,
  hardwareAuthMiddleware,
  (req: Request, res: Response) => {
    const hardwareInfo = (req as any).authenticatedHardware;
    res.json({
      success: true,
      message: 'Donanım HMAC-SHA256 doğrulaması başarılı. Telemetri kaydedildi.',
      hardware: hardwareInfo,
      receivedData: req.body,
      timestamp: new Date().toISOString()
    });
  }
);

/**
 * @swagger
 * /lorawan/uplink:
 *   post:
 *     summary: ChirpStack/TTN LoRaWAN Uplink Webhook'u (IOT-302.1)
 *     description: >
 *       LoRaWAN ağ sunucusunun (ChirpStack v4 / TTN v3 / düz normalize gövde)
 *       HTTP integration'ından gelen tek bir uplink'i alır, sensör modeline
 *       göre çözer ve mevcut telemetri hattına aktarır (MQTT `data` yoluyla
 *       aynı). İnternete açık — `Authorization: Bearer <LORAWAN_WEBHOOK_TOKEN>`
 *       zorunludur (yoksa/yanlışsa 401; token hiç yapılandırılmamışsa 503,
 *       fail-closed). Bozuk/eksik paketler 202 içinde `accepted:false` ile
 *       izole edilir — ağ sunucusu retry'a girmesin ve hat durmasın diye
 *       gövde hatası yine 2xx döner (yalnızca auth/limit hataları 4xx).
 *     security:
 *       - lorawanWebhookToken: []
 *     responses:
 *       202:
 *         description: Uplink alındı (accepted true/false, decoded değerler payload'da).
 *       401:
 *         description: Eksik/geçersiz webhook token'ı.
 *       503:
 *         description: LORAWAN_WEBHOOK_TOKEN yapılandırılmamış (fail-closed).
 */
router.post(
  '/lorawan/uplink',
  lorawanWebhookRateLimiter,
  lorawanWebhookAuth,
  validateRequest({ body: lorawanUplinkSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await ingestLoRaWANUplink(req.body);
      // 202: alındı ve işlendi/izole edildi. accepted alanı sonucu taşır.
      res.status(202).json({ success: true, ...result });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /telemetry/sync-batch:
 *   post:
 *     summary: Çevrimdışı Biriken İkmallerin Toplu Senkronizasyonu (IOT-303.1)
 *     description: >
 *       Bağlantısı kesilen bir cihazın biriktirdiği ikmal kayıtlarını tek
 *       istekte (en fazla 5000 kayıt) kabul eder. (device_id, localSequenceId)
 *       ikilisi veritabanı seviyesinde benzersizdir — aynı batch'in tekrar
 *       gönderimi ikinci bir mali kayıt YARATMAZ. Yanıt kayıt bazlıdır:
 *       her kayıt ACCEPTED / DUPLICATE_SKIPPED / ERROR durumlarından biriyle
 *       döner, cihaz yalnızca ACCEPTED+DUPLICATE_SKIPPED olanları kendi
 *       kuyruğundan silmelidir.
 *     security: []
 *     responses:
 *       200:
 *         description: Batch işlendi (kısmi başarı da 200 döner — hata payload içindedir).
 */
router.post(
  '/telemetry/sync-batch',
  hardwareRateLimiter,
  hardwareAuthMiddleware,
  validateRequest({ body: syncBatchSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    const hw = (req as any).authenticatedHardware as { deviceId: string; tenantId: string };
    try {
      const results = await runWithTenant({ tenantId: hw.tenantId }, () =>
        syncOfflineDispenseBatch(hw.deviceId, req.body.records)
      );

      const summary = {
        totalReceived: results.length,
        accepted: results.filter((r) => r.status === 'ACCEPTED').length,
        duplicateSkipped: results.filter((r) => r.status === 'DUPLICATE_SKIPPED').length,
        failed: results.filter((r) => r.status === 'ERROR').length
      };

      recordDispenseCompleted('offline_sync', summary.accepted); // OPS-1107

      try {
        const freshTanks = await runWithTenant({ tenantId: hw.tenantId }, () => getTenantTanks());
        broadcastToTenant(hw.tenantId, 'dispense:completed', { batchSummary: summary, tanks: freshTanks });
      } catch (broadcastErr) {
        logger.warn({ err: broadcastErr }, '⚠️ [Socket.io] sync-batch sonrası dispense:completed yayını başarısız oldu.');
      }

      // IOT-303.2 AC: "Negatif stok... mutabakat uyarısı üretilmesi." Veri
      // katmanı (tenantDb.ts) zaten reddedip audit_logs'a kalıcı bir alarm
      // yazdı — burada ayrıca canlı panele (varsa) anlık bir uyarı düşer.
      const negativeStockAlarms = results.filter((r) => r.status === 'ERROR' && r.error === 'NEGATIVE_STOCK_DETECTED');
      if (negativeStockAlarms.length > 0) {
        broadcastToTenant(hw.tenantId, 'tank:negative-stock-alarm', {
          deviceId: hw.deviceId,
          count: negativeStockAlarms.length,
          localSequenceIds: negativeStockAlarms.map((r) => r.localSequenceId)
        });
      }

      res.json({ success: true, message: 'Batch işlendi.', summary, results });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
