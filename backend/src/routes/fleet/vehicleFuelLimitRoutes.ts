import { Router, Response, NextFunction } from 'express';
import { setVehicleFuelLimit, getVehicleFuelLimitBalance, approveTemporaryFuelLimitIncrease } from '../../db/tenantDb';
import { setVehicleFuelLimitSchema, temporaryFuelLimitIncreaseSchema } from '../../schemas/vehicleFuelLimitSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';

const router = Router();

// ── FLEET-1406: araç bazlı dönemsel yakıt limiti ────────────────────────
const VEHICLE_LIMIT_MANAGER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;
// Geçici artış onayı yalnızca üst düzey — bir SITE_MANAGER kendi koyduğu
// limiti kendine geçici olarak artıramaz (AC: "onay" gerçek bir onay olmalı).
const VEHICLE_LIMIT_APPROVER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER'] as const;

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
  authorizeRoles(...VEHICLE_LIMIT_MANAGER_ROLES),
  validateRequest({ body: setVehicleFuelLimitSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const limit = await setVehicleFuelLimit(req.params.id, req.body, req.user!.userId);
      res.json({ success: true, data: limit });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/vehicles/:id/fuel-limit',
  authenticateJWT,
  authorizeRoles(...VEHICLE_LIMIT_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json({ success: true, data: await getVehicleFuelLimitBalance(req.params.id) });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles(...VEHICLE_LIMIT_APPROVER_ROLES),
  validateRequest({ body: temporaryFuelLimitIncreaseSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const limit = await approveTemporaryFuelLimitIncrease(req.params.id, req.body, req.user!.userId);
      res.json({ success: true, data: limit });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
