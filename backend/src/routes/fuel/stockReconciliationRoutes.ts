import { Router, Response, NextFunction } from 'express';
import { computeStockReconciliation, getStockReconciliations, getStockReconciliation } from '../../db/tenantDb';
import { createReconciliationSchema, listReconciliationQuerySchema } from '../../schemas/stockReconciliationSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { broadcastToTenant } from '../../socket/socketServer';
import { logger } from '../../utils/logger';

const router = Router();

// ── FUEL-409: teorik vs fiziksel stok mutabakatı + fire hesabı ──────────
const RECONCILIATION_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;

/**
 * @swagger
 * /tanks/{id}/reconciliations:
 *   post:
 *     summary: Stok Mutabakatı Hesapla & Kaydet (FUEL-409)
 *     description: >
 *       teorik = açılış bakiyesi + dolumlar (FUEL-408) − ikmaller − kalibrasyon
 *       test alımları; fiziksel = `physicalLiters` (gerçek kurulumda sensör
 *       anlık görüntüsü). Fark `tolerancePct` (varsayılan ±%1) eşiğini aşarsa
 *       MUTABAKAT_ALARMI + WebSocket uyarısı. Fark, dönem uzunluğuna ölçeklenen
 *       doğal buharlaşma payıyla kıyaslanıp sınıflandırılır (TOLERANS_İÇİ /
 *       BUHARLAŞMA / ÖLÇÜM_HATASI / AÇIKLANAMAYAN). Açılış bakiyesi verilmezse
 *       bu tankın bir önceki mutabakatının fiziksel değeri kullanılır; hiç
 *       yoksa openingBookLiters zorunludur.
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Tank Mutabakat Geçmişi (FUEL-409 / REP-714)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/tanks/:id/reconciliations',
  authenticateJWT,
  authorizeRoles(...RECONCILIATION_ROLES),
  validateRequest({ body: createReconciliationSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await computeStockReconciliation(req.params.id, req.body, req.user!.userId);
      const tenantId = req.user?.tenantId;
      if (tenantId && result.alarm) {
        try {
          const r = result.reconciliation;
          broadcastToTenant(tenantId, 'stock:reconciliation-alert', {
            tankId: r.tank_id,
            tankName: r.tank_name,
            siteName: r.site_name,
            periodType: r.period_type,
            closingBookLiters: Number(r.closing_book_liters),
            physicalLiters: Number(r.physical_liters),
            varianceLiters: Number(r.variance_liters),
            variancePct: Number(r.variance_pct),
            classification: r.classification
          });
        } catch (broadcastErr) {
          logger.warn({ err: broadcastErr }, '[FUEL-409] stock:reconciliation-alert yayını başarısız (kayıt yine de oluşturuldu).');
        }
      }
      res.status(201).json({ success: true, data: result });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/tanks/:id/reconciliations',
  authenticateJWT,
  authorizeRoles(...RECONCILIATION_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const recs = await getStockReconciliations({ tankId: req.params.id });
      res.json({ success: true, totalCount: recs.length, data: recs });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /stock-reconciliations:
 *   get:
 *     summary: Stok Mutabakat Kayıtları (filtreli) (FUEL-409 / REP-714)
 *     description: '?tankId, ?status (NORMAL|MUTABAKAT_ALARMI), ?from, ?to (YYYY-AA-GG)'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/stock-reconciliations',
  authenticateJWT,
  authorizeRoles(...RECONCILIATION_ROLES),
  validateRequest({ query: listReconciliationQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = req.query as unknown as { tankId?: string; status?: string; from?: string; to?: string };
      const recs = await getStockReconciliations(q);
      res.json({ success: true, totalCount: recs.length, data: recs });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/stock-reconciliations/:id',
  authenticateJWT,
  authorizeRoles(...RECONCILIATION_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await getStockReconciliation(req.params.id) });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
