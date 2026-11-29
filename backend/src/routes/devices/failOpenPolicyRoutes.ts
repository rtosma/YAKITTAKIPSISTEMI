import { Router, Response, NextFunction, Request } from 'express';
import { runWithTenant } from '../../context/tenantContext';
import {
  setFailOpenPolicy,
  getFailOpenPolicies,
  getFailOpenPolicyDeploymentStatus,
  getOfflineDispenseRatioAlerts,
  getEffectiveFailOpenPolicy,
  recordFailOpenPolicyDelivery
} from '../../db/tenantDb';
import { validateRequest } from '../../middleware/validateMiddleware';
import { setFailOpenPolicySchema } from '../../schemas/failOpenPolicySchema';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { hardwareAuthMiddleware } from '../../middleware/hardwareAuthMiddleware';
import { hardwareRateLimiter } from '../../middleware/rateLimitMiddleware';
import { HARDWARE_DEVICE_MANAGER_ROLES } from '../shared/accessRules';

const router = Router();

/**
 * FUEL-410 — Hibrit Fail-Open Politika Motoru. Ticket'ın "Teknik Yığın"ı
 * IOT-305 komut kuyruğu + FW-1310 + Drizzle + REP-711 öneriyor — hiçbiri bu
 * kod tabanında yok. Politika, MQTT/komut kuyruğuyla cihaza İTİLMİYOR;
 * cihaz periyodik olarak GET /telemetry/fail-open-policy ile ÇEKİYOR (mevcut
 * dispense/sync-batch/calibration-ack'in HMAC korumalı HTTP deseniyle
 * tutarlı) — "dağıtım bekliyor" durumu, cihazın en son çektiği politika
 * id'sinin GEÇERLİ id'den farklı olmasıyla izleniyor.
 */
router.post(
  '/policies/fail-open',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  validateRequest({ body: setFailOpenPolicySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const policy = await setFailOpenPolicy({
        siteName: req.body.siteName,
        offlineDispenseAllowed: req.body.offlineDispenseAllowed,
        maxLitersPerVehicle: req.body.maxLitersPerVehicle,
        maxDailyDispensesPerVehicle: req.body.maxDailyDispensesPerVehicle,
        whitelistFreshnessHours: req.body.whitelistFreshnessHours,
        failClose: req.body.failClose,
        updatedByUserId: req.user!.userId
      });
      res.json({ success: true, message: 'Fail-open politikası kaydedildi.', data: policy });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/policies/fail-open',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const policies = await getFailOpenPolicies();
      res.json({ success: true, totalCount: policies.length, data: policies });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/policies/fail-open/deployment-status',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const status = await getFailOpenPolicyDeploymentStatus();
      res.json({ success: true, totalCount: status.length, data: status });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/policies/fail-open/offline-ratio-alerts',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const alerts = await getOfflineDispenseRatioAlerts();
      res.json({ success: true, totalCount: alerts.length, data: alerts });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /telemetry/fail-open-policy:
 *   get:
 *     summary: Cihazın Şantiyesi İçin Geçerli Fail-Open Politikasını Çekmesi (FUEL-410)
 *     description: >
 *       Cihaz bunu periyodik olarak çeker (önerilen: whitelist tazelik
 *       süresinden daha sık) — sunucuya erişemediği anlarda EN SON çektiği
 *       bu politikayı kendi yerel önbelleğinden uygular.
 *     security: []
 *     responses:
 *       200:
 *         description: Geçerli politika döndü.
 */
router.get(
  '/telemetry/fail-open-policy',
  hardwareRateLimiter,
  hardwareAuthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    const hw = (req as any).authenticatedHardware as { deviceId: string; siteName: string; tenantId: string };
    try {
      const policy = await runWithTenant({ tenantId: hw.tenantId }, async () => {
        const effective = await getEffectiveFailOpenPolicy(hw.siteName);
        await recordFailOpenPolicyDelivery(hw.deviceId, effective.id);
        return effective;
      });
      // Cihaz sözleşmesi (rehber §8) camelCase ve sayı; ham DB satırı (snake_case, NUMERIC → dize)
      // gönderilseydi rehbere göre yazılmış firmware hiçbir alanı bulamaz, politikayı "yok"
      // sayıp çevrimdışı ikmali sessizce kapatırdı.
      res.json({
        success: true,
        data: {
          id: policy.id,
          offlineDispenseAllowed: policy.offline_dispense_allowed === true,
          failClose: policy.fail_close === true,
          maxLitersPerVehicle: Number(policy.max_liters_per_vehicle),
          maxDailyDispensesPerVehicle: Number(policy.max_daily_dispenses_per_vehicle),
          whitelistFreshnessHours: Number(policy.whitelist_freshness_hours)
        }
      });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
