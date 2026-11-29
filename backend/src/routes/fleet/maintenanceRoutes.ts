import { Router, Response, NextFunction } from 'express';
import {
  createVehicleMaintenanceRecord,
  getVehicleMaintenanceRecords,
  getVehicleTotalCostOfOwnership,
  getVehicleMaintenanceRecord,
  getMaintenanceConsumptionImpact,
  getUpcomingMaintenanceReminders,
  runMaintenanceReminderSweepForCurrentTenant
} from '../../db/tenantDb';
import {
  createVehicleMaintenanceRecordSchema,
  totalCostOfOwnershipQuerySchema
} from '../../schemas/vehicleMaintenanceSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { MAINTENANCE_MANAGER_ROLES } from '../shared/accessRules';

const router = Router();

const MAINTENANCE_SCAN_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER'] as const;

/**
 * @swagger
 * /vehicles/{id}/maintenance-records:
 *   post:
 *     summary: Bakım-Servis Kaydı Ekle (FLEET-1407)
 *     description: '`{ maintenanceType, performedAt, odometerValue?, costAmount, operationsDescription, nextDueDate?, nextDueMeterValue? }`. Append-only — düzeltme yeni kayıtla yapılır.'
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Aracın Bakım Geçmişi (FLEET-1407)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/vehicles/:id/maintenance-records',
  authenticateJWT,
  authorizeRoles(...MAINTENANCE_MANAGER_ROLES),
  validateRequest({ body: createVehicleMaintenanceRecordSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const record = await createVehicleMaintenanceRecord(req.params.id, req.body, req.user!.userId);
      res.status(201).json({ success: true, data: record });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/vehicles/:id/maintenance-records',
  authenticateJWT,
  authorizeRoles(...MAINTENANCE_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await getVehicleMaintenanceRecords(req.params.id) });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /vehicles/{id}/total-cost-of-ownership:
 *   get:
 *     summary: Araç Bazlı Toplam Sahip Olma Maliyeti (FLEET-1407)
 *     description: >
 *       `?sinceDate=YYYY-AA-GG` (opsiyonel). Bakım maliyeti (gerçek) + yakıt
 *       maliyeti (fuel_intake_receipts'in litre-ağırlıklı ortalama birim
 *       fiyatıyla TAHMİNİ — ikmal kayıtları birim fiyat taşımıyor).
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/vehicles/:id/total-cost-of-ownership',
  authenticateJWT,
  authorizeRoles(...MAINTENANCE_MANAGER_ROLES),
  validateRequest({ query: totalCostOfOwnershipQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = req.query as unknown as { sinceDate?: string };
      res.set('Cache-Control', 'no-store');
      res.json({ success: true, data: await getVehicleTotalCostOfOwnership(req.params.id, q.sinceDate) });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /maintenance-records/{id}:
 *   get:
 *     summary: Tekil Bakım Kaydı (FLEET-1407)
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/maintenance-records/:id',
  authenticateJWT,
  authorizeRoles(...MAINTENANCE_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await getVehicleMaintenanceRecord(req.params.id) });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /maintenance-records/{id}/consumption-impact:
 *   get:
 *     summary: Bakım Öncesi/Sonrası Tüketim Karşılaştırması (FLEET-1407)
 *     description: 'Bakım tarihinden önceki/sonraki 30 günlük L/100km (veya L/motor-saat) karşılaştırması.'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/maintenance-records/:id/consumption-impact',
  authenticateJWT,
  authorizeRoles(...MAINTENANCE_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await getMaintenanceConsumptionImpact(req.params.id) });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /fleet/maintenance/upcoming:
 *   get:
 *     summary: Yaklaşan/Geciken Bakımlar (FLEET-1407)
 *     security:
 *       - bearerAuth: []
 * /fleet/maintenance/reminder-scan:
 *   post:
 *     summary: Bakım Hatırlatma Taramasını Şimdi Çalıştır (FLEET-1407)
 *     description: 'Otomatik günlük süpürücü zaten çalışır; bu AI-507 alarmı hemen tetikler. Yalnızca SUPER_ADMIN/COMPANY_OWNER.'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/fleet/maintenance/upcoming',
  authenticateJWT,
  authorizeRoles(...MAINTENANCE_MANAGER_ROLES),
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json({ success: true, data: await getUpcomingMaintenanceReminders() });
    } catch (error: any) {
      next(error);
    }
  }
);

router.post(
  '/fleet/maintenance/reminder-scan',
  authenticateJWT,
  authorizeRoles(...MAINTENANCE_SCAN_ROLES),
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await runMaintenanceReminderSweepForCurrentTenant() });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
