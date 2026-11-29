import { Router, Response, NextFunction } from 'express';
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
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { broadcastToTenant } from '../../socket/socketServer';

const router = Router();

// ── FLEET-1405: L/100km ve L/motor-saat tüketim hesap motoru ────────────
const FLEET_CONSUMPTION_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;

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
  authorizeRoles(...FLEET_CONSUMPTION_ROLES),
  validateRequest({ query: fleetConsumptionQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = req.query as unknown as { periodLabel: string; vehicleId?: string };
      res.json({ success: true, data: await getFleetConsumptionReport(q.periodLabel, q.vehicleId) });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles(...FLEET_CONSUMPTION_ROLES),
  validateRequest({ query: fleetComparisonQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = req.query as unknown as { periodLabel: string; groupBy: 'vehicle_type' | 'site_name' };
      res.json({ success: true, data: await getFleetConsumptionComparison(q.periodLabel, q.groupBy) });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles(...FLEET_CONSUMPTION_ROLES),
  validateRequest({ query: fleetTrendQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = req.query as unknown as { vehicleId: string; periods: number };
      res.json({ success: true, data: await getFleetConsumptionTrend(q.vehicleId, q.periods) });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles(...FLEET_CONSUMPTION_ROLES),
  validateRequest({ query: vehicleConsumptionAnomalyQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = req.query as unknown as { vehicleId: string; periodLabel: string };
      res.json({ success: true, data: await getVehicleConsumptionAnomaly(q.vehicleId, q.periodLabel) });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER'),
  validateRequest({ body: consumptionAnomalyScanSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await scanConsumptionAnomalies(req.body.periodLabel);
      const tenantId = req.user?.tenantId;
      if (tenantId && result.anomalies > 0) {
        try {
          broadcastToTenant(tenantId, 'consumption-anomaly:scanned', { periodLabel: result.periodLabel, anomalies: result.anomalies });
        } catch { /* */ }
      }
      res.json({ success: true, data: { periodLabel: result.periodLabel, scanned: result.scanned, anomalies: result.anomalies, insufficientData: result.insufficientData, results: result.results } });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
