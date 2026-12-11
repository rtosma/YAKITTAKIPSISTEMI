import { Router, Response } from 'express';
import {
  createFuelQuota,
  getFuelQuotas,
  getFuelQuota,
  getQuotaBalance,
  getQuotaHistory,
  updateFuelQuota,
  resetDueQuotasForCurrentTenant
} from '../../db/tenantDb';
import { createQuotaSchema, updateQuotaSchema } from '../../schemas/quotaSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { requirePermission } from '../../auth/requirePermission';

const router = Router();

// ── FUEL-402.1: araç/şantiye/dönem bazlı yakıt kotası ────────────────────
const QUOTA_MANAGER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;

/**
 * @swagger
 * /quotas:
 *   post:
 *     summary: Yakıt Kotası Tanımla (FUEL-402.1)
 *     description: >
 *       `{ vehiclePlate?, siteName?, periodType, limitLiters, carryoverPolicy?,
 *       validFrom?, validUntil? }`. Kapsam alanları boşsa kota tenant
 *       genelidir. Dönem penceresi periodType'a göre Europe/Istanbul
 *       sınırlarıyla hesaplanır.
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Kotaları Listele (FUEL-402.1)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/quotas',
  authenticateJWT,
  authorizeRoles(...QUOTA_MANAGER_ROLES),
  validateRequest({ body: createQuotaSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as any;
    const q = await createFuelQuota(b, req.user!.userId);
    res.status(201).json({ success: true, data: q });
  })
);

router.get('/quotas', authenticateJWT, authorizeRoles(...QUOTA_MANAGER_ROLES), asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
  const quotas = await getFuelQuotas();
  res.json({ success: true, totalCount: quotas.length, data: quotas });
}));

router.get('/quotas/:id', authenticateJWT, authorizeRoles(...QUOTA_MANAGER_ROLES), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, data: await getFuelQuota(req.params.id) });
}));

/**
 * @swagger
 * /quotas/{id}/balance:
 *   get:
 *     summary: Kalan Kota (FUEL-402.1)
 *     description: >
 *       kalan = efektif limit (limit + devir) − tamamlanan (mevcut dönem
 *       transactions'ı) − rezerve (AKTİF dispense oturumları). Sonuç 5 sn
 *       cache'lenir.
 *     security:
 *       - bearerAuth: []
 */
router.get('/quotas/:id/balance', authenticateJWT, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await getQuotaBalance(req.params.id) });
}));

router.get('/quotas/:id/history', authenticateJWT, authorizeRoles(...QUOTA_MANAGER_ROLES), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const history = await getQuotaHistory(req.params.id);
  res.json({ success: true, totalCount: history.length, data: history });
}));

router.patch(
  '/quotas/:id',
  authenticateJWT,
  authorizeRoles(...QUOTA_MANAGER_ROLES),
  validateRequest({ body: updateQuotaSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = await updateFuelQuota(req.params.id, req.body, req.user!.userId);
    res.json({ success: true, data: q });
  })
);

/**
 * @swagger
 * /quotas/reset-due:
 *   post:
 *     summary: Süresi Dolan Kotaları Şimdi Sıfırla (FUEL-402.1)
 *     description: >
 *       index.ts'teki saatlik otomatik süpürücünün yaptığı işi bu tenant için
 *       MANUEL tetikler — dönemi bitmiş AKTİF kotaları fuel_quota_history'ye
 *       arşivler, devir (carryover) politikasını uygular ve pencereyi bir
 *       sonraki döneme kaydırır. Ops ekibinin uzlaşma öncesi elle çalıştırması
 *       ve entegrasyon testleri için. Yalnızca SUPER_ADMIN.
 *     security:
 *       - bearerAuth: []
 */
router.post('/quotas/reset-due', authenticateJWT, requirePermission('jobs.run'), asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
  const result = await resetDueQuotasForCurrentTenant();
  res.json({ success: true, data: result });
}));

export default router;
