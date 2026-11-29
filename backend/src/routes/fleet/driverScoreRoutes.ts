import { Router, Response, NextFunction } from 'express';
import { computeDriverBehaviorScores, getDriverBehaviorScores, getDriverBehaviorScoreHistory } from '../../db/tenantDb';
import {
  computeDriverBehaviorScoresSchema,
  listDriverBehaviorScoresQuerySchema,
  driverBehaviorScoreHistoryQuerySchema
} from '../../schemas/driverBehaviorScoreSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';

const router = Router();

// ── AI-506: şoför davranış skorlama motoru ─────────────────────────────
const DRIVER_SCORE_MANAGER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;
const DRIVER_SCORE_COMPUTE_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER'] as const;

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
  authorizeRoles(...DRIVER_SCORE_COMPUTE_ROLES),
  validateRequest({ body: computeDriverBehaviorScoresSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await computeDriverBehaviorScores(req.body);
      res.json({ success: true, data: result });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles(...DRIVER_SCORE_MANAGER_ROLES),
  validateRequest({ query: listDriverBehaviorScoresQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = req.query as unknown as { siteName?: string; minScore?: number; maxScore?: number };
      const rows = await getDriverBehaviorScores(q);
      res.json({ success: true, totalCount: rows.length, data: rows });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles(...DRIVER_SCORE_MANAGER_ROLES),
  validateRequest({ query: driverBehaviorScoreHistoryQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = req.query as unknown as { limit: number };
      const rows = await getDriverBehaviorScoreHistory(req.params.driverName, q.limit);
      res.json({ success: true, totalCount: rows.length, data: rows });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
