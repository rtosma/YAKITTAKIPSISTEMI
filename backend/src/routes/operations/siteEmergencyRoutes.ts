import { Router, Response, NextFunction } from 'express';
import { getSiteEmergencyStatus, emergencyStopSite, emergencyResumeSite } from '../../db/tenantDb';
import { emergencyStopSchema } from '../../schemas/siteEmergencyStopSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { ANOMALY_MANAGER_ROLES } from '../shared/accessRules';

const router = Router();

/**
 * @swagger
 * /sites/{siteName}/emergency-status:
 *   get:
 *     summary: Şantiye Acil Durdurma Durumu (FE-811)
 *     description: >
 *       Cihaz yönetimi yetkisi gerektirmez — ANOMALY_MANAGER_ROLES (working-hours
 *       ile AYNI, SITE_MANAGER dahil) yalnızca "durduruldu mu" bilgisini görür.
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/sites/:siteName/emergency-status',
  authenticateJWT,
  authorizeRoles(...ANOMALY_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await getSiteEmergencyStatus(decodeURIComponent(req.params.siteName));
      res.json({ success: true, data: result });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /sites/{siteName}/emergency-stop:
 *   post:
 *     summary: Şantiye Acil Durdurma (FE-811)
 *     description: >
 *       Bu şantiyedeki TÜM cihazları ANINDA bloke eder (yeni bir
 *       komut/MQTT mekanizması YOK — zaten var olan HMAC bloke kontrolü,
 *       hardwareAuthMiddleware'in BLOKE bir cihazı 403 DEVICE_BLOCKED ile
 *       reddetmesi, toplu uygulanır). Gerçekten pompaların durmasını
 *       sağlar. Rol kümesi working-hours ile AYNI (ANOMALY_MANAGER_ROLES
 *       — SITE_MANAGER dahil, kendi vardiyasında acil durdurabilmeli).
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/sites/:siteName/emergency-stop',
  authenticateJWT,
  authorizeRoles(...ANOMALY_MANAGER_ROLES),
  validateRequest({ body: emergencyStopSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await emergencyStopSite(decodeURIComponent(req.params.siteName), req.body.reason);
      res.json({ success: true, message: `${result.blockedDeviceCount} cihaz bloke edildi.`, data: result });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /sites/{siteName}/emergency-resume:
 *   post:
 *     summary: Şantiye Acil Durdurmayı Kaldır (FE-811)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/sites/:siteName/emergency-resume',
  authenticateJWT,
  authorizeRoles(...ANOMALY_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await emergencyResumeSite(decodeURIComponent(req.params.siteName));
      res.json({ success: true, message: `${result.resumedDeviceCount} cihaz tekrar aktifleştirildi.`, data: result });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
