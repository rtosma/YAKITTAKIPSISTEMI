import { Router, Response, NextFunction } from 'express';
import {
  getTenantTanks,
  createTank,
  updateTank,
  deleteTank,
  getTankStockForecasts,
  runTankStockAlertSweepForCurrentTenant,
  getTankNameById,
  setTankStrappingTable,
  getEffectiveTankVolumeModel,
  getTankStrappingTableHistory,
  computeTankVolume
} from '../../db/tenantDb';
import { setStrappingTableSchema, parseStrappingCsv, tankVolumeQuerySchema } from '../../schemas/strappingTableSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { createTankSchema, updateTankSchema } from '../../schemas/tankSchema';
import { authenticateJWT, AuthenticatedRequest, authorizeRoles } from '../../middleware/authMiddleware';
import { siteScopeFor } from '../shared/accessRules';

const router = Router();

/**
 * @swagger
 * /tanks:
 *   get:
 *     summary: Tank Listesi
 *     description: RLS kurallarına göre oturum açmış firmanın tanklarını getirir.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Tank listesi başarıyla getirildi.
 */
router.get('/tanks', authenticateJWT, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const tanks = await getTenantTanks(siteScopeFor(req.user!));

    res.json({
      success: true,
      tenantId: req.user?.tenantId,
      totalCount: tanks.length,
      data: tanks
    });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /tanks:
 *   post:
 *     summary: Yeni Tank Ekle
 *     description: Yeni tank ekler.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Tank başarıyla eklendi.
 */
router.post(
  '/tanks',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'),
  validateRequest({ body: createTankSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { name, capacityLiters, currentLevelLiters, fuelType, siteName, status, deadVolumeLiters, sensorDevEui, sensorMountHeightMm, operationalStatus } = req.body;
      const tankData = {
        name,
        capacity_liters: capacityLiters,
        current_level_liters: currentLevelLiters,
        fuel_type: fuelType || 'Motorin',
        site_name: siteName || 'Gebze Ana Şantiye',
        status: status || 'GÜVENLİ',
        dead_volume_liters: deadVolumeLiters,
        sensor_dev_eui: sensorDevEui,
        sensor_mount_height_mm: sensorMountHeightMm,
        operational_status: operationalStatus
      };

      const newTank = await createTank(tankData);

      res.json({
        success: true,
        message: 'Tank başarıyla kaydedildi.',
        data: newTank
      });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /tanks/{id}:
 *   put:
 *     summary: Tank Güncelle
 *     description: Var olan bir tankın bilgilerini günceller.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Tank başarıyla güncellendi.
 */
router.put(
  '/tanks/:id',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'),
  validateRequest({ body: updateTankSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const id = req.params.id;
      const {
        name, capacityLiters, currentLevelLiters, fuelType, siteName, status, lowStockThresholdLiters, reorderLeadDays,
        deadVolumeLiters, sensorDevEui, sensorMountHeightMm, operationalStatus
      } = req.body;
      const updateData = {
        ...(name && { name }),
        ...(capacityLiters !== undefined && { capacity_liters: capacityLiters }),
        ...(currentLevelLiters !== undefined && { current_level_liters: currentLevelLiters }),
        ...(fuelType && { fuel_type: fuelType }),
        ...(siteName && { site_name: siteName }),
        ...(status && { status }),
        ...(lowStockThresholdLiters !== undefined && { low_stock_threshold_liters: lowStockThresholdLiters }),
        ...(reorderLeadDays !== undefined && { reorder_lead_days: reorderLeadDays }),
        ...(deadVolumeLiters !== undefined && { dead_volume_liters: deadVolumeLiters }),
        // sensorDevEui: null GÖNDERİLİRSE eşleştirme KALDIRILIR (sensör söküldü/değiştirildi) —
        // bu yüzden `!== undefined` (falsy ama anlamlı bir null'ı da geçirir), `sensorDevEui &&` DEĞİL.
        ...(sensorDevEui !== undefined && { sensor_dev_eui: sensorDevEui }),
        ...(sensorMountHeightMm !== undefined && { sensor_mount_height_mm: sensorMountHeightMm }),
        ...(operationalStatus && { operational_status: operationalStatus })
      };

      const updatedTank = await updateTank(id, updateData);

      res.json({
        success: true,
        message: 'Tank başarıyla güncellendi.',
        data: updatedTank
      });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /tanks/{id}:
 *   delete:
 *     summary: Tank Sil
 *     description: Var olan bir tankı siler.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Tank başarıyla silindi.
 */
router.delete(
  '/tanks/:id',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      await deleteTank(req.params.id);
      res.json({
        success: true,
        message: 'Tank kaydı başarıyla silindi.'
      });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /tanks/stock-forecast:
 *   get:
 *     summary: Tank Bazlı Stok Tahmini — Eşik + Tahmini Bitiş Süresi (INV-1504)
 *     description: >
 *       Her tank için son 14 günün ortalama tüketimine göre tahmini bitiş
 *       süresi + sabit litre eşiği (varsa). AC: "uyarının panelde
 *       gösterilmesi."
 *     security:
 *       - bearerAuth: []
 * /tanks/stock-forecast-scan:
 *   post:
 *     summary: Stok Tahmini Taramasını Şimdi Çalıştır (INV-1504)
 *     description: 'Otomatik periyodik süpürücü zaten çalışır; bu AI-507 alarmını hemen tetikler. Yalnızca SUPER_ADMIN/COMPANY_OWNER.'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/tanks/stock-forecast',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'),
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json({ success: true, data: await getTankStockForecasts() });
    } catch (error: any) {
      next(error);
    }
  }
);

router.post(
  '/tanks/stock-forecast-scan',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER'),
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await runTankStockAlertSweepForCurrentTenant() });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /tanks/{id}/strapping-table:
 *   post:
 *     summary: Tank Daldırma Cetveli / Silindir Formülü Tanımla (FUEL-403.1)
 *     description: >
 *       csvContent (ham CSV), points (nokta dizisi) veya cylinderConfig
 *       alanlarından TAM OLARAK biri. CSV/points monotonluk (mm kesin artan,
 *       litre azalmayan) denetiminden geçmezse 400 + satır bazlı hatalar.
 *       Her çağrı YENİ bir versiyon yazar (geçmiş silinmez); Redis cache
 *       invalide edilir.
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Tank Cetvel Versiyon Geçmişi (FUEL-403.1)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/tanks/:id/strapping-table',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'),
  validateRequest({ body: setStrappingTableSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const tankName = await getTankNameById(req.params.id);
      const b = req.body as { csvContent?: string; points?: any[]; cylinderConfig?: any; notes?: string };

      let points = b.points as { levelMm: number; volumeLiters: number }[] | undefined;
      if (b.csvContent) {
        const parsed = parseStrappingCsv(b.csvContent);
        if (parsed.errors.length > 0) {
          // setTankStrappingTable'ın monotonluk hatasıyla AYNI şekil: details.rows
          res.status(400).json({
            success: false,
            error: 'STRAPPING_CSV_INVALID',
            message: 'CSV cetveli ayrıştırılamadı — satır bazlı hatalar var.',
            details: { rows: parsed.errors }
          });
          return;
        }
        points = parsed.points;
      }

      const result = await setTankStrappingTable(
        tankName,
        { points, cylinderConfig: b.cylinderConfig, notes: b.notes },
        req.user!.userId
      );
      res.status(201).json({ success: true, data: { tankName, ...result } });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/tanks/:id/strapping-table',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const tankName = await getTankNameById(req.params.id);
      const [effective, history] = await Promise.all([
        getEffectiveTankVolumeModel(tankName),
        getTankStrappingTableHistory(tankName)
      ]);
      res.json({ success: true, data: { tankName, effective, versionCount: history.length, history } });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /tanks/{id}/volume:
 *   get:
 *     summary: Seviye→Hacim (ham + 15°C standart) Hesabı (FUEL-403.2)
 *     description: >
 *       ?levelMm=<int> zorunlu, ?tempC=<num> ve ?density15=<num> opsiyonel.
 *       Cetvel/silindir formülü üzerinden lineer interpolasyonla ham hacim +
 *       ASTM D1250 VCF ile 15°C standart hacim. tempC yoksa
 *       temperatureCorrected:false (ham=standart).
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/tanks/:id/volume',
  authenticateJWT,
  validateRequest({ query: tankVolumeQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const tankName = await getTankNameById(req.params.id);
      const q = req.query as unknown as { levelMm: number; tempC?: number; density15?: number };
      const result = await computeTankVolume(tankName, q.levelMm, q.tempC ?? null, q.density15);
      res.json({ success: true, data: result });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
