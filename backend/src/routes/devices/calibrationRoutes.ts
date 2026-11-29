import { Router, Response, NextFunction, Request } from 'express';
import { runWithTenant } from '../../context/tenantContext';
import {
  requestKFactorCalibration,
  markCalibrationSent,
  approveKFactorCalibration,
  rollbackKFactorCalibration,
  getCalibrationHistory,
  recordCalibrationTestIntake,
  getCalibrationTestIntakes,
  recordCalibrationAck,
  recordCalibrationNack
} from '../../db/tenantDb';
import { validateRequest } from '../../middleware/validateMiddleware';
import { requestCalibrationSchema, testIntakeSchema, calibrationAckSchema } from '../../schemas/calibrationSchema';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { hardwareAuthMiddleware } from '../../middleware/hardwareAuthMiddleware';
import { hardwareRateLimiter } from '../../middleware/rateLimitMiddleware';
import { mqttService } from '../../iot/mqttClient';
import { HARDWARE_DEVICE_MANAGER_ROLES } from '../shared/accessRules';

const router = Router();

/**
 * FUEL-404.1 — K-Factor Uzaktan Kalibrasyon: Komut, Ack, Geri Alma, Geçmiş.
 * Ticket'ın "Teknik Yığın"ı NestJS + IOT-305 komut kuyruğu + Drizzle
 * öneriyor — IOT-305 (genel amaçlı bir komut kuyruğu servisi) bu kod
 * tabanında hiç yok; FUEL-401'de zaten inşa edilen mqttService.publishCommand
 * (FORCE_CUTOFF için kullanılan aynı mekanizma) yeniden kullanıldı. Cihazın
 * ack/nack'ı, sync-batch/dispense-finalize ile AYNI desende bir HMAC
 * korumalı HTTP ucuna (POST /telemetry/calibration-ack) POST edilir — MQTT
 * üzerinden bir "ack topic'i" dinlemek yerine (mqttClient.ts'e yeni bir
 * abonelik + tenant/cihaz eşleştirme mantığı eklemeyi gerektirirdi, IOT-301
 * dayanıklılık testlerini de etkileme riski taşırdı).
 */
router.post(
  '/devices/:deviceId/calibration',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  validateRequest({ body: requestCalibrationSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const command = await requestKFactorCalibration({
        deviceId: req.params.deviceId,
        newKFactor: req.body.newKFactor,
        reason: req.body.reason,
        referenceMeasurement: req.body.referenceMeasurement,
        requestedByUserId: req.user!.userId
      });

      if (command.status === 'BEKLIYOR') {
        // new_k_factor NUMERIC → pg'den DİZE gelir ('459.0000'); cihaza sayı gönderilir (rehber §3.6).
        mqttService.publishCommand(req.params.deviceId, 'SET_K_FACTOR', { commandId: command.id, newKFactor: Number(command.new_k_factor) });
        await markCalibrationSent(command.id);
      }

      res.json({
        success: true,
        message: command.status === 'IKINCI_ONAY_BEKLIYOR'
          ? 'Değişiklik %20 eşiğini aştığından ikinci onay bekleniyor — cihaza HENÜZ gönderilmedi.'
          : 'Kalibrasyon komutu cihaza gönderildi, ack bekleniyor.',
        data: command
      });
    } catch (error: any) {
      next(error);
    }
  }
);

router.post(
  '/devices/:deviceId/calibration/:commandId/approve',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const command = await approveKFactorCalibration(req.params.commandId, req.user!.userId);
      mqttService.publishCommand(req.params.deviceId, 'SET_K_FACTOR', { commandId: command.id, newKFactor: Number(command.new_k_factor) });
      await markCalibrationSent(command.id);
      res.json({ success: true, message: 'İkinci onay verildi, kalibrasyon komutu cihaza gönderildi.', data: command });
    } catch (error: any) {
      next(error);
    }
  }
);

router.post(
  '/devices/:deviceId/calibration/rollback',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const command = await rollbackKFactorCalibration(req.params.deviceId, req.user!.userId);
      mqttService.publishCommand(req.params.deviceId, 'SET_K_FACTOR', { commandId: command.id, newKFactor: Number(command.new_k_factor) });
      await markCalibrationSent(command.id);
      res.json({ success: true, message: 'Bir önceki onaylı kalibrasyona geri alma komutu gönderildi.', data: command });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/devices/:deviceId/calibration-history',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const history = await getCalibrationHistory(req.params.deviceId);
      res.json({ success: true, totalCount: history.length, data: history });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * FUEL-404.2 — Kalibrasyon Test Alımı Sihirbazı (Referans Kap ile Sapma
 * Hesabı). Ticket'ın FE-814 sihirbaz arayüzü kapsam dışı (bu backend-only
 * bir oturum) — burada yalnızca teknisyenin elle girdiği ölçümü işleyip
 * sapma/öneriyi hesaplayan API var. #68 (FW-1304, akışmetre pals sayımı)
 * bir firmware bağımlılığı ve bu proje ESP-IDF firmware içermiyor — test
 * alımının "gerçek" tarafı (cihazın fiilen dispense edip totalizatör
 * okuması) zaten var olan dispense/telemetri altyapısıyla saha teknisyeni
 * tarafından fiziksel olarak yapılır, buradaki uç yalnızca SONUCU
 * (referans hacim + ölçülen hacim) kaydeder.
 */
router.post(
  '/devices/:deviceId/test-intake',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  validateRequest({ body: testIntakeSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await recordCalibrationTestIntake({
        deviceId: req.params.deviceId,
        tankName: req.body.tankName,
        siteName: req.body.siteName,
        referenceVolumeLiters: req.body.referenceVolumeLiters,
        measuredLiters: req.body.measuredLiters,
        ambientTemperatureCelsius: req.body.ambientTemperatureCelsius,
        verifiesCalibrationCommandId: req.body.verifiesCalibrationCommandId,
        requestedByUserId: req.user!.userId
      });
      res.json({
        success: true,
        message: result.basedOnSingleMeasurement
          ? 'Test alımı kaydedildi. Yalnızca tek ölçüme dayanıyor — güvenilir bir öneri için en az bir test alımı daha yapılması önerilir.'
          : 'Test alımı kaydedildi.',
        data: result.intake,
        recommendedKFactor: result.recommendedKFactor,
        basedOnSingleMeasurement: result.basedOnSingleMeasurement
      });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/devices/:deviceId/test-intakes',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const intakes = await getCalibrationTestIntakes(req.params.deviceId);
      res.json({ success: true, totalCount: intakes.length, data: intakes });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /telemetry/calibration-ack:
 *   post:
 *     summary: Cihazın Kalibrasyon Komutunu Onaylaması/Reddetmesi (FUEL-404.1)
 *     description: >
 *       AC: "Cihaz onayı alınmadan değişiklik 'uygulandı' gösterilmemelidir."
 *       hardware_devices.k_factor yalnızca ACK üzerine güncellenir.
 *     security: []
 *     responses:
 *       200:
 *         description: Ack/nack işlendi.
 */
router.post(
  '/telemetry/calibration-ack',
  hardwareRateLimiter,
  hardwareAuthMiddleware,
  validateRequest({ body: calibrationAckSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    const hw = (req as any).authenticatedHardware as { deviceId: string; tenantId: string };
    try {
      const command = await runWithTenant({ tenantId: hw.tenantId }, () =>
        req.body.status === 'ACK'
          ? recordCalibrationAck(hw.deviceId, req.body.commandId, req.body.appliedKFactor)
          : recordCalibrationNack(hw.deviceId, req.body.commandId, req.body.reason)
      );
      res.json({ success: true, message: 'Kalibrasyon durumu kaydedildi.', data: command });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
