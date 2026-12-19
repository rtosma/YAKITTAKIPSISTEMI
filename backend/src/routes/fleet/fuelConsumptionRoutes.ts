import { Router, Response } from 'express';
import {
  getFleetConsumptionReport,
  getFleetConsumptionComparison,
  getFleetConsumptionTrend,
  getVehicleConsumptionAnomaly,
  scanConsumptionAnomalies
} from '../../db/tenantDb';
import {
  fleetConsumptionQuerySchema,
  fleetComparisonQuerySchema,
  fleetTrendQuerySchema
} from '../../schemas/fleetConsumptionSchema';
import {
  vehicleConsumptionAnomalyQuerySchema,
  consumptionAnomalyScanSchema
} from '../../schemas/consumptionAnomalySchemaFleet';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { broadcastToTenant } from '../../socket/socketServer';
import { requirePermission } from '../../auth/requirePermission';

const router = Router();


/**
 * @swagger
 * /fleet/consumption:
 *   get:
 *     summary: Dönemsel Tüketim Raporu — L/100km / L/saat (FLEET-1405)
 *     description: >
 *       `?periodLabel=YYYY-AA` (zorunlu), `?vehicleId=` (verilmezse tüm aktif
 *       filo). Dönem başı/sonu sayaç okuması eksikse veya kullanım
 *       sıfır/negatifse o araç EKSIK_VERI/GECERSIZ_VERI olarak işaretlenip
 *       hesaptan (ortalamalardan) dışlanır — tahmini değer üretilmez (Kritik Not).
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/fleet/consumption',
  authenticateJWT,
  requirePermission('consumption.view'),
  validateRequest({ query: fleetConsumptionQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { periodLabel: string; vehicleId?: string };
    res.json({ success: true, data: await getFleetConsumptionReport(q.periodLabel, q.vehicleId) });
  })
);

/**
 * @swagger
 * /fleet/consumption/comparison:
 *   get:
 *     summary: Araç Tipi/Şantiye Bazında Ortalama + Sapma (FLEET-1405)
 *     description: '?periodLabel=YYYY-AA, ?groupBy=vehicle_type|site_name (varsayılan vehicle_type)'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/fleet/consumption/comparison',
  authenticateJWT,
  requirePermission('consumption.view'),
  validateRequest({ query: fleetComparisonQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { periodLabel: string; groupBy: 'vehicle_type' | 'site_name' };
    res.json({ success: true, data: await getFleetConsumptionComparison(q.periodLabel, q.groupBy) });
  })
);

/**
 * @swagger
 * /fleet/consumption/trend:
 *   get:
 *     summary: Araç Bazlı Dönem Karşılaştırması / Trend (FLEET-1405)
 *     description: '?vehicleId= (zorunlu), ?periods= (2-24, varsayılan 6) — son N ayın peş peşe raporu + % değişim.'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/fleet/consumption/trend',
  authenticateJWT,
  requirePermission('consumption.view'),
  validateRequest({ query: fleetTrendQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { vehicleId: string; periods: number };
    res.json({ success: true, data: await getFleetConsumptionTrend(q.vehicleId, q.periods) });
  })
);

/**
 * @swagger
 * /fleet/consumption/anomaly:
 *   get:
 *     summary: Araç Tüketim Anomalisi Önizleme (AI-503)
 *     description: >
 *       `?vehicleId=&periodLabel=YYYY-AA`. Aracın kendi geçmişine (z-score +
 *       %sapma) ve aynı tipteki benzerlerine (peer, bilgi amaçlı) göre
 *       değerlendirir. Alarm ÜRETMEZ (salt önizleme) — yalnızca
 *       POST /fleet/consumption/anomaly-scan alarm oluşturur. Geçmişi
 *       <3 dönem olan araçlar için anomalous her zaman false (AC).
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/fleet/consumption/anomaly',
  authenticateJWT,
  requirePermission('consumption.view'),
  validateRequest({ query: vehicleConsumptionAnomalyQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { vehicleId: string; periodLabel: string };
    res.json({ success: true, data: await getVehicleConsumptionAnomaly(q.vehicleId, q.periodLabel) });
  })
);

/**
 * @swagger
 * /fleet/consumption/anomaly-scan:
 *   post:
 *     summary: Filo Geneli Tüketim Anomalisi Taraması (AI-503)
 *     description: >
 *       `{ periodLabel }`. Tüm aktif filoyu tarar; tespit edilen anomaliler
 *       AI-507 birleşik alarm yaşam döngüsüne (CONSUMPTION_ANOMALY kategorisi)
 *       akar. Yalnızca SUPER_ADMIN/COMPANY_OWNER.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/fleet/consumption/anomaly-scan',
  authenticateJWT,
  requirePermission('consumption.scan'),
  validateRequest({ body: consumptionAnomalyScanSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await scanConsumptionAnomalies(req.body.periodLabel);
    const tenantId = req.user?.tenantId;
    if (tenantId && result.anomalies > 0) {
      try {
        broadcastToTenant(tenantId, 'consumption-anomaly:scanned', { periodLabel: result.periodLabel, anomalies: result.anomalies });
      } catch { /* */ }
    }
    res.json({ success: true, data: { periodLabel: result.periodLabel, scanned: result.scanned, anomalies: result.anomalies, insufficientData: result.insufficientData, results: result.results } });
  })
);

export default router;
