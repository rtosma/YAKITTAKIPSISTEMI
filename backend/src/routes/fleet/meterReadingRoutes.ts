import { Router, Response } from 'express';
import {
  recordMeterReading,
  getVehicleMeterReadings,
  recordMeterReadingsBulk,
  getMissingMeterReadings,
  remindMissingMeterReadings
} from '../../db/tenantDb';
import {
  recordMeterReadingSchema,
  bulkMeterReadingSchema,
  missingMeterQuerySchema,
  remindMeterSchema
} from '../../schemas/meterReadingSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { broadcastToTenant } from '../../socket/socketServer';

const router = Router();

// ── FLEET-1404 + RES-903: araç sayaç (km / motor-saat) girişi + doğrulama ──
const METER_MANAGER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;

/**
 * @swagger
 * /vehicles/{id}/meter-readings:
 *   post:
 *     summary: Araç Sayaç Girişi (FLEET-1404)
 *     description: >
 *       `{ value, meterType?, readingAt?, periodLabel?, note?, overrideReason?,
 *       correctsReadingId? }`. RES-903: geri giden / absürt sıçrama / mükerrer
 *       dönem tespit edilirse `overrideReason` (gerekçeli onay) olmadan 409.
 *       Düzeltme için `correctsReadingId` verin (eski satır SİLİNMEZ).
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Araç Sayaç Geçmişi (FLEET-1404 — append-only)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/vehicles/:id/meter-readings',
  authenticateJWT,
  authorizeRoles(...METER_MANAGER_ROLES),
  validateRequest({ body: recordMeterReadingSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await recordMeterReading(req.params.id, req.body, req.user!.userId);
    res.status(201).json({ success: true, data: result });
  })
);

router.get(
  '/vehicles/:id/meter-readings',
  authenticateJWT,
  authorizeRoles(...METER_MANAGER_ROLES),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const readings = await getVehicleMeterReadings(req.params.id);
    res.json({ success: true, totalCount: readings.length, data: readings });
  })
);

/**
 * @swagger
 * /meter-readings/bulk:
 *   post:
 *     summary: Toplu Sayaç Girişi (FLEET-1404 — 50 araç)
 *     description: '`{ items: [{ vehiclePlate, value, ... }] }` (1..50). Satır bazlı sonuç döner.'
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/meter-readings/bulk',
  authenticateJWT,
  authorizeRoles(...METER_MANAGER_ROLES),
  validateRequest({ body: bulkMeterReadingSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await recordMeterReadingsBulk(req.body.items, req.user!.userId);
    res.json({ success: true, data: result });
  })
);

/**
 * @swagger
 * /meter-readings/missing:
 *   get:
 *     summary: Eksik Sayaç Girişi Olan Araçlar (FLEET-1404)
 *     description: '?periodLabel=YYYY-AA (zorunlu), ?meterType=KM|MOTOR_SAAT. Şantiye bazında gruplanır.'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/meter-readings/missing',
  authenticateJWT,
  authorizeRoles(...METER_MANAGER_ROLES),
  validateRequest({ query: missingMeterQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { periodLabel: string; meterType?: 'KM' | 'MOTOR_SAAT' };
    res.json({ success: true, data: await getMissingMeterReadings(q.periodLabel, q.meterType) });
  })
);

/**
 * @swagger
 * /meter-readings/missing/remind:
 *   post:
 *     summary: Eksik Girişli Şantiyelere Hatırlatma (FLEET-1404)
 *     description: '`{ periodLabel, meterType? }`. Şantiye bazında audit + WebSocket meter-reading:reminder.'
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/meter-readings/missing/remind',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER'),
  validateRequest({ body: remindMeterSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await remindMissingMeterReadings(req.body.periodLabel, req.body.meterType, req.user!.userId);
    const tenantId = req.user?.tenantId;
    if (tenantId) {
      try {
        for (const s of result.bySite) {
          broadcastToTenant(tenantId, 'meter-reading:reminder', { periodLabel: result.periodLabel, siteName: s.siteName, missingCount: s.missingCount });
        }
      } catch { /* */ }
    }
    res.json({ success: true, data: result });
  })
);

export default router;
