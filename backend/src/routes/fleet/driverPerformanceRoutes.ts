import { Router, Response } from 'express';
import {
  computeDriverMonthlyPerformance,
  deleteIdleEvent,
  deleteVehicleBaseline,
  getDriverMonthlyLeaderboard,
  getDriverPerformanceHistory,
  getDriverScoreSettings,
  listIdleEvents,
  listVehicleBaselines,
  recordIdleEvent,
  updatePerformancePeriodStatus,
  upsertDriverScoreSettings,
  upsertVehicleBaseline
} from '../../db/tenantDb';
import {
  computeDriverPerformanceBodySchema,
  createIdleEventBodySchema,
  driverNameParamSchema,
  driverPerformanceHistoryQuerySchema,
  driverPerformanceLeaderboardQuerySchema,
  idParamSchema,
  listIdleEventsQuerySchema,
  periodMonthParamSchema,
  updateDriverScoreSettingsBodySchema,
  updatePerformancePeriodStatusBodySchema,
  upsertVehicleBaselineBodySchema
} from '../../schemas/driverPerformanceSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';

const router = Router();

const PERFORMANCE_VIEW_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;
const PERFORMANCE_ADMIN_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER'] as const;

function currentMonthUtc(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

function escapeCsvCell(raw: unknown): string {
  const s = raw === null || raw === undefined ? '' : String(raw);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * @swagger
 * /drivers/performance/leaderboard:
 *   get:
 *     summary: Aylık Şoför Performans Liderlik Tablosu
 *     description: >
 *       Belirtilen dönem (`YYYY-MM`, varsayılan geçerli UTC ayı) için şoför performans
 *       skorlarını, özet KPI'ları, dönem onay durumunu ve ayarları döner.
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/drivers/performance/leaderboard',
  authenticateJWT,
  authorizeRoles(...PERFORMANCE_VIEW_ROLES),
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

/**
 * @swagger
 * /drivers/performance/compute:
 *   post:
 *     summary: Aylık Şoför Performans Skorlarını Hesapla
 *     description: >
 *       Seçili ay için tüm aktif şoförlerin verimlilik (%60), rölanti disiplini (%30)
 *       ve kullanım istikrarı (%10) skorlarını yeniden hesaplar. Onaylanmış/ödenmiş
 *       dönemler kilitlidir (409). Yalnızca SUPER_ADMIN / COMPANY_OWNER.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/drivers/performance/compute',
  authenticateJWT,
  authorizeRoles(...PERFORMANCE_ADMIN_ROLES),
  validateRequest({ body: computeDriverPerformanceBodySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await computeDriverMonthlyPerformance(req.body);
    res.json({ success: true, data });
  })
);

/**
 * @swagger
 * /drivers/performance/export:
 *   get:
 *     summary: Aylık Performans & Prim Tablosunu CSV Olarak Dışa Aktar
 *     description: Excel Türkçe uyumlu (UTF-8 BOM + `;` ayraçlı) CSV dosyası döner.
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/drivers/performance/export',
  authenticateJWT,
  authorizeRoles(...PERFORMANCE_VIEW_ROLES),
  validateRequest({ query: driverPerformanceLeaderboardQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { periodMonth?: string; siteName?: string };
    const periodMonth = q.periodMonth || currentMonthUtc();
    const siteName = req.user?.role === 'SITE_MANAGER' ? req.user.siteName : q.siteName;
    const data = await getDriverMonthlyLeaderboard({ periodMonth, siteName });

    const headers = [
      'Durum', 'Sıra', 'Şoför', 'Şantiye', 'Plaka', 'Araç Tipi', 'Sayaç Tipi',
      'İkmal Sayısı', 'Kullanım', 'Gerçekleşen (Lt)', 'Hedef (Lt)',
      'Gerçekleşen Tüketim', 'Hedef Tüketim', 'Verimlilik (60)', 'Rölanti (30)',
      'İstikrar (10)', 'Toplam Skor', 'Rölanti Kaynağı', 'Rölanti (dk)',
      'Rölanti İsrafı (Lt)', 'Rölanti Maliyeti (TL)', 'Net Tasarruf (Lt)',
      'Tasarruf Tutarı (TL)', 'Prim Tutarı (TL)', 'Rozetler'
    ];
    const allRows = [...data.ranked, ...data.insufficientData];
    const lines = [
      headers.map(escapeCsvCell).join(';'),
      ...allRows.map((r) =>
        [
          r.status,
          r.rank ?? '',
          r.driver_name,
          r.site_name ?? '',
          r.primary_vehicle_plate ?? '',
          r.primary_vehicle_type ?? '',
          r.meter_type,
          r.transaction_count,
          r.usage_amount.toFixed(2),
          r.actual_liters.toFixed(2),
          r.expected_liters.toFixed(2),
          r.actual_consumption !== null ? r.actual_consumption.toFixed(2) : '',
          r.target_consumption !== null ? r.target_consumption.toFixed(2) : '',
          r.efficiency_score.toFixed(2),
          r.idle_score.toFixed(2),
          r.consistency_score.toFixed(2),
          r.total_score.toFixed(2),
          r.idle_data_source,
          r.idle_minutes.toFixed(1),
          r.idle_waste_liters.toFixed(2),
          r.idle_waste_cost_tl.toFixed(2),
          r.net_saved_liters.toFixed(2),
          r.saved_amount_tl.toFixed(2),
          r.bonus_amount_tl.toFixed(2),
          r.badges.join(', ')
        ]
          .map(escapeCsvCell)
          .join(';')
      )
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="sofor-performans-${periodMonth}.csv"`);
    res.send(`\uFEFF${lines.join('\r\n')}`);
  })
);

/**
 * @swagger
 * /drivers/performance/drivers/{driverName}/history:
 *   get:
 *     summary: Şoför Aylık Performans Trendi ve Rölanti Geçmişi
 *     description: Seçili şoförün son N aylık skor geçmişini ve rölanti olaylarını döner.
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/drivers/performance/drivers/:driverName/history',
  authenticateJWT,
  authorizeRoles(...PERFORMANCE_VIEW_ROLES),
  validateRequest({ params: driverNameParamSchema, query: driverPerformanceHistoryQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { months?: number };
    const siteName = req.user?.role === 'SITE_MANAGER' ? req.user.siteName : undefined;
    const data = await getDriverPerformanceHistory(req.params.driverName, {
      months: q.months ?? 12,
      siteName
    });
    res.json({ success: true, data });
  })
);

/**
 * @swagger
 * /drivers/performance/periods/{periodMonth}/status:
 *   patch:
 *     summary: Performans Dönem Durumunu Güncelle (Taslak / Onaylandı / Ödendi)
 *     description: Onaylanan veya ödenen dönemler kilitlenir ve yeniden hesaplanamaz.
 *     security:
 *       - bearerAuth: []
 */
router.patch(
  '/drivers/performance/periods/:periodMonth/status',
  authenticateJWT,
  authorizeRoles(...PERFORMANCE_ADMIN_ROLES),
  validateRequest({ params: periodMonthParamSchema, body: updatePerformancePeriodStatusBodySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await updatePerformancePeriodStatus(
      req.params.periodMonth,
      req.body,
      req.user?.userId || 'system'
    );
    res.json({ success: true, data });
  })
);

/**
 * @swagger
 * /drivers/performance/settings:
 *   get:
 *     summary: Şoför Performans ve Teşvik Ayarlarını Getir
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/drivers/performance/settings',
  authenticateJWT,
  authorizeRoles(...PERFORMANCE_VIEW_ROLES),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const data = await getDriverScoreSettings();
    res.json({ success: true, data });
  })
);

/**
 * @swagger
 * /drivers/performance/settings:
 *   put:
 *     summary: Şoför Performans ve Teşvik Ayarlarını Güncelle
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/drivers/performance/settings',
  authenticateJWT,
  authorizeRoles(...PERFORMANCE_ADMIN_ROLES),
  validateRequest({ body: updateDriverScoreSettingsBodySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await upsertDriverScoreSettings(req.body, req.user?.userId || 'system');
    res.json({ success: true, data });
  })
);

/**
 * @swagger
 * /drivers/performance/baselines:
 *   get:
 *     summary: Araç ve Sınıf Bazlı Hedef Tüketim Katsayılarını Listele
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/drivers/performance/baselines',
  authenticateJWT,
  authorizeRoles(...PERFORMANCE_VIEW_ROLES),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const data = await listVehicleBaselines();
    res.json({ success: true, totalCount: data.length, data });
  })
);

/**
 * @swagger
 * /drivers/performance/baselines:
 *   put:
 *     summary: Araç veya Sınıf Hedef Tüketim Katsayısı Tanımla / Güncelle
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/drivers/performance/baselines',
  authenticateJWT,
  authorizeRoles(...PERFORMANCE_ADMIN_ROLES),
  validateRequest({ body: upsertVehicleBaselineBodySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await upsertVehicleBaseline(req.body, req.user?.userId || 'system');
    res.json({ success: true, data });
  })
);

/**
 * @swagger
 * /drivers/performance/baselines/{id}:
 *   delete:
 *     summary: Araç veya Sınıf Hedef Tüketim Katsayısını Sil
 *     security:
 *       - bearerAuth: []
 */
router.delete(
  '/drivers/performance/baselines/:id',
  authenticateJWT,
  authorizeRoles(...PERFORMANCE_ADMIN_ROLES),
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await deleteVehicleBaseline(req.params.id, req.user?.userId || 'system');
    res.json({ success: true });
  })
);

/**
 * @swagger
 * /drivers/performance/idle-events:
 *   get:
 *     summary: Rölanti İsraf Olaylarını Listele
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/drivers/performance/idle-events',
  authenticateJWT,
  authorizeRoles(...PERFORMANCE_VIEW_ROLES),
  validateRequest({ query: listIdleEventsQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { periodMonth?: string; driverName?: string; siteName?: string };
    const siteName = req.user?.role === 'SITE_MANAGER' ? req.user.siteName : q.siteName;
    const data = await listIdleEvents({ ...q, siteName });
    res.json({ success: true, totalCount: data.length, data });
  })
);

/**
 * @swagger
 * /drivers/performance/idle-events:
 *   post:
 *     summary: Yeni Rölanti İsraf Olayı Kaydet
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/drivers/performance/idle-events',
  authenticateJWT,
  authorizeRoles(...PERFORMANCE_VIEW_ROLES),
  validateRequest({ body: createIdleEventBodySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const siteName = req.user?.role === 'SITE_MANAGER' ? req.user.siteName : req.body.siteName;
    const data = await recordIdleEvent({ ...req.body, siteName }, req.user?.userId || 'system');
    res.status(201).json({ success: true, data });
  })
);

/**
 * @swagger
 * /drivers/performance/idle-events/{id}:
 *   delete:
 *     summary: Rölanti İsraf Olayını Sil
 *     security:
 *       - bearerAuth: []
 */
router.delete(
  '/drivers/performance/idle-events/:id',
  authenticateJWT,
  authorizeRoles(...PERFORMANCE_VIEW_ROLES),
  validateRequest({ params: idParamSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const siteName = req.user?.role === 'SITE_MANAGER' ? req.user.siteName : undefined;
    await deleteIdleEvent(req.params.id, { siteName, actorUserId: req.user?.userId || 'system' });
    res.json({ success: true });
  })
);

export default router;
