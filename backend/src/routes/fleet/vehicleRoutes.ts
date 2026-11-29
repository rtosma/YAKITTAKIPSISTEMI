import { Router, Response, NextFunction } from 'express';
import {
  getTenantVehicles,
  createVehicle,
  updateVehicle,
  deleteVehicle,
  getVehicleSiteAssignmentHistory
} from '../../db/tenantDb';
import { validateRequest } from '../../middleware/validateMiddleware';
import { createVehicleSchema, updateVehicleSchema } from '../../schemas/vehicleSchema';
import { authenticateJWT, AuthenticatedRequest, authorizeRoles } from '../../middleware/authMiddleware';
import { siteScopeFor } from '../shared/accessRules';

const router = Router();

/**
 * @swagger
 * /vehicles:
 *   get:
 *     summary: Araç Listesi
 *     description: RLS kurallarına göre oturum açmış firmanın araçlarını getirir.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Araç listesi başarıyla getirildi.
 */
router.get('/vehicles', authenticateJWT, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const vehicles = await getTenantVehicles(siteScopeFor(req.user!));

    res.json({
      success: true,
      // authenticateJWT her zaman req.user.tenantId'yi (ve aynı değeri taşıyan
      // AsyncLocalStorage store'unu) JWT payload'undan set eder — ikisi asla
      // farklılaşmaz, o yüzden burada ayrıca getTenantStore() çağırıp
      // fallback yapmaya gerek yok.
      tenantId: req.user?.tenantId,
      totalCount: vehicles.length,
      data: vehicles
    });
  } catch (error: any) {
    next(error);
  }
});

/**
 * POST /api/v1/vehicles
 * Protected endpoint requiring COMPANY_OWNER or SITE_MANAGER role
 */
router.post(
  '/vehicles',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'),
  validateRequest({ body: createVehicleSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const sanitizedBody = req.body;
      const vehicleData = {
        plate: sanitizedBody.plate,
        brand_model: sanitizedBody.brandModel,
        vehicle_type: sanitizedBody.type || 'Kamyon',
        rfid_tag: sanitizedBody.rfidTag,
        site_name: sanitizedBody.siteName || sanitizedBody.site_name || 'Gebze Ana Şantiye',
        status: sanitizedBody.status || 'AKTİF',
        fuel_capacity_liters: sanitizedBody.fuelCapacityLiters ?? null,
        assigned_driver_name: sanitizedBody.assignedDriver ?? null,
        fuel_type: sanitizedBody.fuelType ?? null,
        meter_type: sanitizedBody.meterType ?? null,
        year_of_manufacture: sanitizedBody.yearOfManufacture ?? null,
        avg_consumption_expectation: sanitizedBody.avgConsumptionExpectation ?? null
      };

      const newVehicle = await createVehicle(vehicleData);

      res.json({
        success: true,
        message: 'Araç başarıyla doğrulandı ve kaydedildi.',
        data: newVehicle
      });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * PUT /api/v1/vehicles/:id
 * Protected endpoint requiring COMPANY_OWNER or SITE_MANAGER role
 */
router.put(
  '/vehicles/:id',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'),
  validateRequest({ body: updateVehicleSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const id = req.params.id;
      const { plate, brandModel, type, rfidTag, siteName, status, fuelCapacityLiters, assignedDriver, fuelType, meterType, yearOfManufacture, avgConsumptionExpectation } = req.body;
      const updateData = {
        ...(plate && { plate }),
        ...(brandModel && { brand_model: brandModel }),
        ...(type && { vehicle_type: type }),
        ...(rfidTag && { rfid_tag: rfidTag }),
        ...(siteName && { site_name: siteName }),
        ...(status && { status }),
        ...(fuelCapacityLiters !== undefined && { fuel_capacity_liters: fuelCapacityLiters }),
        ...(assignedDriver !== undefined && { assigned_driver_name: assignedDriver }),
        ...(fuelType !== undefined && { fuel_type: fuelType }),
        ...(meterType !== undefined && { meter_type: meterType }),
        ...(yearOfManufacture !== undefined && { year_of_manufacture: yearOfManufacture }),
        ...(avgConsumptionExpectation !== undefined && { avg_consumption_expectation: avgConsumptionExpectation })
      };

      const updatedVehicle = await updateVehicle(id, updateData);

      res.json({
        success: true,
        message: 'Araç başarıyla güncellendi.',
        data: updatedVehicle
      });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * DELETE /api/v1/vehicles/:id
 * FLEET-1401: HTTP metodu/URL'i (istemci sözleşmesi) DEĞİŞMEDİ ama gerçek
 * bir silme DEĞİLDİR — bkz. tenantDb.ts deleteVehicle: aracı 'PASİF'e alır,
 * satırı ve tüm geçmişini korur.
 * Protected endpoint requiring COMPANY_OWNER or SITE_MANAGER role
 */
router.delete(
  '/vehicles/:id',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      await deleteVehicle(req.params.id);
      res.json({
        success: true,
        message: 'Araç pasife alındı — geçmiş kayıtları (ikmal, bakım, atama) korunuyor.'
      });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /vehicles/{id}/assignment-history:
 *   get:
 *     summary: Araç Şantiye Atama Geçmişi (FLEET-1401)
 *     description: Bir aracın (güncel + geçmiş) şantiye atamalarının append-only kaydı.
 *     security:
 *       - bearerAuth: []
 */
router.get('/vehicles/:id/assignment-history', authenticateJWT, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    res.json({ success: true, data: await getVehicleSiteAssignmentHistory(req.params.id) });
  } catch (error: any) {
    next(error);
  }
});

export default router;
