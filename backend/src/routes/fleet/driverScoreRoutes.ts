import { Router, Response } from 'express';
import { computeDriverBehaviorScores, getDriverBehaviorScores, getDriverBehaviorScoreHistory } from '../../db/tenantDb';
import {
  computeDriverBehaviorScoresSchema,
  listDriverBehaviorScoresQuerySchema,
  driverBehaviorScoreHistoryQuerySchema
} from '../../schemas/driverBehaviorScoreSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { requirePermission } from '../../auth/requirePermission';

const router = Router();


/**
 * @swagger
 * /drivers/behavior-scores/compute:
 *   post:
 *     summary: Şoför Davranış Skorlarını Hesapla (AI-506)
 *     description: >
 *       index.ts'teki günlük süpürücünün yaptığı işi bu tenant için manuel
 *       tetikler. `{ periodDays?, minTransactions?, driverName? }`
 *       (varsayılan 90 gün / min 5 işlem). Eşiğin altındaki şoförler
 *       atlanır (skor üretilmez). Yalnızca SUPER_ADMIN / COMPANY_OWNER.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/drivers/behavior-scores/compute',
  authenticateJWT,
  requirePermission('driverScores.compute'),
  validateRequest({ body: computeDriverBehaviorScoresSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await computeDriverBehaviorScores(req.body);
    res.json({ success: true, data: result });
  })
);

/**
 * @swagger
 * /drivers/behavior-scores:
 *   get:
 *     summary: Şoför Davranış Skorları — Her Şoförün EN GÜNCEL Skoru (AI-506)
 *     description: >
 *       `?siteName ?minScore ?maxScore`. Geçmiş için bkz.
 *       /drivers/{driverName}/behavior-scores/history.
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/drivers/behavior-scores',
  authenticateJWT,
  requirePermission('driverScores.view'),
  validateRequest({ query: listDriverBehaviorScoresQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { siteName?: string; minScore?: number; maxScore?: number };
    const rows = await getDriverBehaviorScores(q);
    res.json({ success: true, totalCount: rows.length, data: rows });
  })
);

/**
 * @swagger
 * /drivers/{driverName}/behavior-scores/history:
 *   get:
 *     summary: Bir Şoförün Skor Geçmişi (AI-506)
 *     description: '`?limit` (varsayılan 30, en yeniden en eskiye).'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/drivers/:driverName/behavior-scores/history',
  authenticateJWT,
  requirePermission('driverScores.view'),
  validateRequest({ query: driverBehaviorScoreHistoryQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { limit: number };
    const rows = await getDriverBehaviorScoreHistory(req.params.driverName, q.limit);
    res.json({ success: true, totalCount: rows.length, data: rows });
  })
);

export default router;
