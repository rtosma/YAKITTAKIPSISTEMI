import { Router, Response } from 'express';
import { getSiteEmergencyStatus, emergencyStopSite, emergencyResumeSite } from '../../db/tenantDb';
import { emergencyStopSchema } from '../../schemas/siteEmergencyStopSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { requirePermission } from '../../auth/requirePermission';

const router = Router();

/**
 * @swagger
 * /sites/{siteName}/emergency-status:
 *   get:
 *     summary: Şantiye Acil Durdurma Durumu (FE-811)
 *     description: >
 *       Cihaz yönetimi yetkisi gerektirmez — siteEmergency.view izni (SITE_MANAGER dahil)
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/sites/:siteName/emergency-status',
  authenticateJWT,
  requirePermission('siteEmergency.view'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await getSiteEmergencyStatus(decodeURIComponent(req.params.siteName));
    res.json({ success: true, data: result });
  })
);

/**
 * @swagger
 * /sites/{siteName}/emergency-stop:
 *   post:
 *     summary: Şantiye Acil Durdurma (FE-811)
 *     description: >
 *       Yetki: siteEmergency.control (SITE_MANAGER dahil, kendi vardiyasında acil durdurabilmeli).
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/sites/:siteName/emergency-stop',
  authenticateJWT,
  requirePermission('siteEmergency.control'),
  validateRequest({ body: emergencyStopSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await emergencyStopSite(decodeURIComponent(req.params.siteName), req.body.reason);
    res.json({ success: true, message: `${result.blockedDeviceCount} cihaz bloke edildi.`, data: result });
  })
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
  requirePermission('siteEmergency.control'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await emergencyResumeSite(decodeURIComponent(req.params.siteName));
    res.json({ success: true, message: `${result.resumedDeviceCount} cihaz tekrar aktifleştirildi.`, data: result });
  })
);

export default router;
