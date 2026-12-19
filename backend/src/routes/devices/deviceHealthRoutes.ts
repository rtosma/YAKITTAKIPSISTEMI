import { Router, Response } from 'express';
import {
  computeDeviceHealthScores,
  getDeviceHealthScores,
  getDeviceHealthScoreHistory,
  getDeviceOnlineSla,
  getDeviceFirmwareInventory
} from '../../db/tenantDb';
import {
  computeDeviceHealthScoresSchema,
  listDeviceHealthScoresQuerySchema,
  deviceHealthScoreHistoryQuerySchema,
  deviceOnlineSlaQuerySchema
} from '../../schemas/deviceHealthScoreSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { requirePermission } from '../../auth/requirePermission';

const router = Router();

// ── IOT-308: cihaz sağlık skoru, sürüm envanteri, online SLA ───────────
// Okuma (deviceHealth.view) SITE_MANAGER'a da açık: sağlık skoru sahada
// izleme verisi. Hesaplama tetikleme (deviceHealth.compute) firma seviyesinde.

/**
 * @swagger
 * /hardware-devices/health-scores/compute:
 *   post:
 *     summary: Cihaz Sağlık Skorlarını Hesapla (IOT-308)
 *     description: >
 *       index.ts'teki günlük süpürücünün yaptığı işi bu tenant için manuel
 *       tetikler. `{ periodDays?, minSamples?, deviceId? }` (varsayılan 30
 *       gün / min 1 presence olayı). Hiç presence verisi olmayan cihazlar
 *       atlanır. Yalnızca SUPER_ADMIN / COMPANY_OWNER.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/hardware-devices/health-scores/compute',
  authenticateJWT,
  requirePermission('deviceHealth.compute'),
  validateRequest({ body: computeDeviceHealthScoresSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await computeDeviceHealthScores(req.body);
    res.json({ success: true, data: result });
  })
);

/**
 * @swagger
 * /hardware-devices/health-scores:
 *   get:
 *     summary: Cihaz Sağlık Skorları — Her Cihazın EN GÜNCEL Skoru (IOT-308)
 *     description: '`?siteName ?minScore ?maxScore`. Geçmiş için bkz. /hardware-devices/{deviceId}/health-score/history.'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/hardware-devices/health-scores',
  authenticateJWT,
  requirePermission('deviceHealth.view'),
  validateRequest({ query: listDeviceHealthScoresQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { siteName?: string; minScore?: number; maxScore?: number };
    const rows = await getDeviceHealthScores(q);
    res.json({ success: true, totalCount: rows.length, data: rows });
  })
);

/**
 * @swagger
 * /hardware-devices/{deviceId}/health-score/history:
 *   get:
 *     summary: Bir Cihazın Sağlık Skoru Geçmişi (IOT-308)
 *     description: '`?limit` (varsayılan 30, en yeniden en eskiye).'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/hardware-devices/:deviceId/health-score/history',
  authenticateJWT,
  requirePermission('deviceHealth.view'),
  validateRequest({ query: deviceHealthScoreHistoryQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { limit: number };
    const rows = await getDeviceHealthScoreHistory(req.params.deviceId, q.limit);
    res.json({ success: true, totalCount: rows.length, data: rows });
  })
);

/**
 * @swagger
 * /hardware-devices/{deviceId}/online-sla:
 *   get:
 *     summary: Cihaz Online SLA (IOT-308)
 *     description: '`?months` (varsayılan 1) — device_presence_events geçmişinden online oranı.'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/hardware-devices/:deviceId/online-sla',
  authenticateJWT,
  requirePermission('deviceHealth.view'),
  validateRequest({ query: deviceOnlineSlaQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { months: number };
    const result = await getDeviceOnlineSla(req.params.deviceId, q.months);
    res.json({ success: true, data: result });
  })
);

/**
 * @swagger
 * /hardware-devices/firmware-inventory:
 *   get:
 *     summary: Cihaz Firmware Sürüm Envanteri (IOT-308)
 *     description: >
 *       Her cihazın kendi bildirdiği (varsa) firmware sürümü + son görülme
 *       zamanı. IOT-306 (OTA) henüz yok — bu yalnızca bir ENVANTER listesi,
 *       bir dağıtım/rollout mekanizması DEĞİL.
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/hardware-devices/firmware-inventory',
  authenticateJWT,
  requirePermission('deviceHealth.view'),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const rows = await getDeviceFirmwareInventory();
    res.json({ success: true, totalCount: rows.length, data: rows });
  })
);

export default router;
