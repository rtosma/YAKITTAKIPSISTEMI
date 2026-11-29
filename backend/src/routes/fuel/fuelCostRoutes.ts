import { Router, Response, NextFunction } from 'express';
import { getFuelStockSummary } from '../../db/tenantDb';
import { fuelStockSummaryQuerySchema } from '../../schemas/fuelTypeSchema';
import { getFuelCostSettings, updateFuelCostMethod } from '../../db/adminDb';
import { fuelCostSettingsSchema } from '../../schemas/fuelCostSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { NotFoundError } from '../../utils/errors';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';

const router = Router();

/**
 * @swagger
 * /fuel-stock-summary:
 *   get:
 *     summary: Yakıt Tipi Bazında Stok ve İkmal Özeti (FUEL-407)
 *     description: '?days (varsayılan 30). Tank stoğu + dönem ikmali, yakıt tipi (grup) bazında.'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/fuel-stock-summary',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'),
  validateRequest({ query: fuelStockSummaryQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = req.query as unknown as { days: number };
      res.json({ success: true, data: await getFuelStockSummary(q.days) });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /companies/me/fuel-cost-settings:
 *   get:
 *     summary: Yakıt Maliyet Yöntemi Ayarını Getir (INV-1503)
 *     security:
 *       - bearerAuth: []
 *   patch:
 *     summary: Yakıt Maliyet Yöntemini Değiştir (INV-1503)
 *     description: >
 *       AC: "Maliyet yöntemi tenant bazında seçilebilmelidir." Değişiklik
 *       GEÇMİŞ ikmallerin donmuş unit_cost_liters/total_cost'unu ASLA
 *       değiştirmez — yalnızca bundan SONRAKİ ikmalleri etkiler.
 *     security:
 *       - bearerAuth: []
 */
router.get('/companies/me/fuel-cost-settings', authenticateJWT, authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const settings = await getFuelCostSettings(req.user!.tenantId);
    if (!settings) throw new NotFoundError('Firma bulunamadı.');
    res.json({ success: true, data: settings });
  } catch (error: any) {
    next(error);
  }
});

router.patch(
  '/companies/me/fuel-cost-settings',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER'),
  validateRequest({ body: fuelCostSettingsSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const updated = await updateFuelCostMethod(req.user!.tenantId, req.body.method, req.user!.userId);
      res.json({ success: true, data: updated });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
