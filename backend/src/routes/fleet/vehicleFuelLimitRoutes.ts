import { Router, Response } from 'express';
import { setVehicleFuelLimit, getVehicleFuelLimitBalance, approveTemporaryFuelLimitIncrease } from '../../db/tenantDb';
import { setVehicleFuelLimitSchema, temporaryFuelLimitIncreaseSchema } from '../../schemas/vehicleFuelLimitSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { requirePermission } from '../../auth/requirePermission';

const router = Router();

/**
 * @swagger
 * /vehicles/{id}/fuel-limit:
 *   put:
 *     summary: Araç Yakıt Limiti Tanımla/Güncelle (FLEET-1406)
 *     description: >
 *       `{ periodType, limitLiters, enforcement, status? }`. `enforcement`
 *       REJECT ise limit dolunca ikmal reddedilir/kısılır; WARN ise yalnızca
 *       AI-507 alarmı üretilir, ikmal engellenmez. Çapraz şantiye kotasından
 *       (FUEL-402) FARKLI bir kavramdır — ikisi birlikte değerlendirilir, en
 *       kısıtlayıcı olan kazanır.
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Araç Yakıt Limiti + Anlık Kullanım (FLEET-1406)
 *     description: 'Limit tanımlı değilse hasLimit:false döner. 5 sn önbelleklidir.'
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/vehicles/:id/fuel-limit',
  authenticateJWT,
  
  requirePermission('fuelLimits.manage'),
  validateRequest({ body: setVehicleFuelLimitSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const limit = await setVehicleFuelLimit(req.params.id, req.body, req.user!.userId);
    res.json({ success: true, data: limit });
  })
);

router.get(
  '/vehicles/:id/fuel-limit',
  authenticateJWT,
  
  requirePermission('fuelLimits.view'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await getVehicleFuelLimitBalance(req.params.id) });
  })
);

/**
 * @swagger
 * /vehicles/{id}/fuel-limit/temporary-increase:
 *   post:
 *     summary: Geçici Limit Artışı — Onaylı (FLEET-1406)
 *     description: >
 *       `{ additionalLiters, untilDate, reason }`. Kalıcı limiti DEĞİŞTİRMEZ;
 *       yalnızca belirtilen tarihe kadar geçerli bir ek pay tanımlar. Yalnızca
 *       SUPER_ADMIN/COMPANY_OWNER onaylayabilir (audit'lenir — AC).
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/vehicles/:id/fuel-limit/temporary-increase',
  authenticateJWT,
  
  requirePermission('fuelLimits.approveIncrease'),
  validateRequest({ body: temporaryFuelLimitIncreaseSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const limit = await approveTemporaryFuelLimitIncrease(req.params.id, req.body, req.user!.userId);
    res.json({ success: true, data: limit });
  })
);

export default router;
