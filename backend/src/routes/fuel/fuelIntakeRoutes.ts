import { Router, Response, NextFunction } from 'express';
import { recordFuelIntake, getFuelIntakes, getFuelIntake } from '../../db/tenantDb';
import { createFuelIntakeSchema, listFuelIntakeQuerySchema } from '../../schemas/fuelIntakeSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { broadcastToTenant } from '../../socket/socketServer';
import { logger } from '../../utils/logger';
import { INTAKE_ROLES } from '../shared/accessRules';

const router = Router();

/**
 * @swagger
 * /tanks/{id}/intakes:
 *   post:
 *     summary: Tank Dolum Kaydı (FUEL-408)
 *     description: >
 *       Tankere ait alım irsaliyesini kaydeder ve tank stoğunu ARTIRIR (tank
 *       satırı FOR UPDATE ile kilitli). `levelAfterLiters` (+ `levelBeforeLiters`)
 *       verilirse beyan ile fiziksel ölçüm 15 °C'ye düzeltilip karşılaştırılır;
 *       fark `tolerancePct` (varsayılan %0.5) eşiğini aşarsa
 *       EKSİK_TESLİMAT_UYARISI üretilir ve şantiyeye WebSocket uyarısı düşer.
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Tank Dolum Geçmişi (FUEL-408)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/tanks/:id/intakes',
  authenticateJWT,
  authorizeRoles(...INTAKE_ROLES),
  validateRequest({ body: createFuelIntakeSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await recordFuelIntake(req.params.id, req.body, req.user!.userId);
      const tenantId = req.user?.tenantId;
      if (tenantId) {
        try {
          broadcastToTenant(tenantId, 'tank:intake', {
            tankId: result.receipt.tank_id,
            tankName: result.receipt.tank_name,
            siteName: result.receipt.site_name,
            addedLiters: Number(result.receipt.added_liters),
            levelAfter: result.tankLevelAfter,
            status: result.receipt.status
          });
          if (result.shortDeliveryAlert) {
            broadcastToTenant(tenantId, 'tank:intake-alert', {
              tankName: result.receipt.tank_name,
              siteName: result.receipt.site_name,
              waybillNo: result.receipt.waybill_no,
              declaredLiters15c: Number(result.receipt.declared_liters_15c),
              measuredLiters15c: result.receipt.measured_liters_15c === null ? null : Number(result.receipt.measured_liters_15c),
              discrepancyLiters: result.receipt.discrepancy_liters === null ? null : Number(result.receipt.discrepancy_liters),
              discrepancyPct: result.receipt.discrepancy_pct === null ? null : Number(result.receipt.discrepancy_pct)
            });
          }
        } catch (broadcastErr) {
          logger.warn({ err: broadcastErr }, '[FUEL-408] tank:intake yayını başarısız (kayıt yine de oluşturuldu).');
        }
      }
      res.status(201).json({ success: true, data: result });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/tanks/:id/intakes',
  authenticateJWT,
  authorizeRoles(...INTAKE_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const intakes = await getFuelIntakes({ tankId: req.params.id });
      res.json({ success: true, totalCount: intakes.length, data: intakes });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /fuel-intakes:
 *   get:
 *     summary: Dolum Kayıtları (filtreli) (FUEL-408)
 *     description: '?tankId, ?status (KAYITLI|EKSİK_TESLİMAT_UYARISI), ?from, ?to (YYYY-AA-GG)'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/fuel-intakes',
  authenticateJWT,
  authorizeRoles(...INTAKE_ROLES),
  validateRequest({ query: listFuelIntakeQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = req.query as unknown as { tankId?: string; status?: string; from?: string; to?: string };
      const intakes = await getFuelIntakes(q);
      res.json({ success: true, totalCount: intakes.length, data: intakes });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/fuel-intakes/:id',
  authenticateJWT,
  authorizeRoles(...INTAKE_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await getFuelIntake(req.params.id) });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
