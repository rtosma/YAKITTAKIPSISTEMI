import { Router, Response } from 'express';
import {
  computeDriverMonthlyPerformance,
  getDriverMonthlyLeaderboard,
  getDriverScoreSettings,
  listIdleEvents,
  listVehicleBaselines,
  recordIdleEvent,
  upsertDriverScoreSettings,
  upsertVehicleBaseline
} from '../../db/tenantDb';
import {
  computeDriverPerformanceBodySchema,
  createIdleEventBodySchema,
  driverPerformanceLeaderboardQuerySchema,
  listIdleEventsQuerySchema,
  updateDriverScoreSettingsBodySchema,
  upsertVehicleBaselineBodySchema
} from '../../schemas/driverPerformanceSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { requirePermission } from '../../auth/requirePermission';

const router = Router();

// İzinler (roles.ts): görüntüleme ve saha kayıtları (araç referans değeri, rölanti olayı)
// SITE_MANAGER seviyesinde; skoru yeniden hesaplama ve puanlama ayarları COMPANY_OWNER seviyesinde.

function currentMonthUtc(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

router.get(
  '/drivers/performance/leaderboard',
  authenticateJWT,
  requirePermission('driverPerformance.view'),
  validateRequest({ query: driverPerformanceLeaderboardQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { periodMonth?: string; siteName?: string };
    const siteName = req.user?.role === 'SITE_MANAGER' ? req.user.siteName : q.siteName;
    const data = await getDriverMonthlyLeaderboard({
      periodMonth: q.periodMonth || currentMonthUtc(),
      siteName
    });
    res.json({ success: true, data });
  })
);

router.post(
  '/drivers/performance/compute',
  authenticateJWT,
  requirePermission('driverPerformance.compute'),
  validateRequest({ body: computeDriverPerformanceBodySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await computeDriverMonthlyPerformance(req.body);
    res.json({ success: true, data });
  })
);

router.get(
  '/drivers/performance/settings',
  authenticateJWT,
  requirePermission('driverPerformance.view'),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const data = await getDriverScoreSettings();
    res.json({ success: true, data });
  })
);

router.put(
  '/drivers/performance/settings',
  authenticateJWT,
  requirePermission('driverPerformance.configure'),
  validateRequest({ body: updateDriverScoreSettingsBodySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await upsertDriverScoreSettings(req.body, req.user?.userId || 'system');
    res.json({ success: true, data });
  })
);

router.get(
  '/drivers/performance/baselines',
  authenticateJWT,
  requirePermission('driverPerformance.view'),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const data = await listVehicleBaselines();
    res.json({ success: true, totalCount: data.length, data });
  })
);

router.put(
  '/drivers/performance/baselines',
  authenticateJWT,
  requirePermission('driverPerformance.manage'),
  validateRequest({ body: upsertVehicleBaselineBodySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await upsertVehicleBaseline(req.body, req.user?.userId || 'system');
    res.json({ success: true, data });
  })
);

router.get(
  '/drivers/performance/idle-events',
  authenticateJWT,
  requirePermission('driverPerformance.view'),
  validateRequest({ query: listIdleEventsQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { periodMonth?: string; driverName?: string; siteName?: string };
    const siteName = req.user?.role === 'SITE_MANAGER' ? req.user.siteName : q.siteName;
    const data = await listIdleEvents({ ...q, siteName });
    res.json({ success: true, totalCount: data.length, data });
  })
);

router.post(
  '/drivers/performance/idle-events',
  authenticateJWT,
  requirePermission('driverPerformance.manage'),
  validateRequest({ body: createIdleEventBodySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await recordIdleEvent(req.body, req.user?.userId || 'system');
    res.status(201).json({ success: true, data });
  })
);

export default router;
