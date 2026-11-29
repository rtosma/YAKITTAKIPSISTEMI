import { Router, Response } from 'express';
import {
  createInventoryItem,
  getInventoryItems,
  getInventoryItem,
  recordInventoryMovement,
  getInventoryMovements,
  recordInventoryCount,
  getCriticalStockItems,
  runInventoryCriticalStockSweepForCurrentTenant
} from '../../db/tenantDb';
import {
  createInventoryItemSchema,
  recordInventoryMovementSchema,
  recordInventoryCountSchema
} from '../../schemas/inventorySchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { siteScopeFor } from '../shared/accessRules';

const router = Router();

const INVENTORY_MANAGER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;
const INVENTORY_SCAN_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER'] as const;

/**
 * @swagger
 * /inventory-items:
 *   post:
 *     summary: Malzeme Kartı Oluştur (INV-1506)
 *     description: '`{ code, name, unit, siteName?, storageLocation?, criticalStockLevel, initialStock? }`.'
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Malzeme Kartlarını Listele (INV-1506)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/inventory-items',
  authenticateJWT,
  authorizeRoles(...INVENTORY_MANAGER_ROLES),
  validateRequest({ body: createInventoryItemSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const item = await createInventoryItem(req.body, req.user!.userId);
    res.status(201).json({ success: true, data: item });
  })
);

router.get(
  '/inventory-items',
  authenticateJWT,
  authorizeRoles(...INVENTORY_MANAGER_ROLES),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await getInventoryItems(siteScopeFor(req.user!)) });
  })
);

router.get(
  '/inventory-items/:id',
  authenticateJWT,
  authorizeRoles(...INVENTORY_MANAGER_ROLES),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await getInventoryItem(req.params.id) });
  })
);

/**
 * @swagger
 * /inventory-items/{id}/movements:
 *   post:
 *     summary: Stok Hareketi Kaydet — Giriş/Çıkış (INV-1506)
 *     description: >
 *       `{ movementType: 'GİRİŞ'|'ÇIKIŞ', quantity, relatedVehicleId?, relatedMaintenanceRecordId?, note? }`.
 *       Stok kritik eşiğe düşer/altına inerse anında AI-507 (INVENTORY_LOW_STOCK) alarmı üretir.
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Malzeme Kartının Hareket Geçmişi (INV-1506)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/inventory-items/:id/movements',
  authenticateJWT,
  authorizeRoles(...INVENTORY_MANAGER_ROLES),
  validateRequest({ body: recordInventoryMovementSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const movement = await recordInventoryMovement(req.params.id, req.body, req.user!.userId);
    res.status(201).json({ success: true, data: movement });
  })
);

router.get(
  '/inventory-items/:id/movements',
  authenticateJWT,
  authorizeRoles(...INVENTORY_MANAGER_ROLES),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await getInventoryMovements(req.params.id) });
  })
);

/**
 * @swagger
 * /inventory-items/{id}/count:
 *   post:
 *     summary: Envanter Sayımı — Fark Otomatik Düzeltme Kaydı (INV-1506)
 *     description: '`{ countedQuantity, note? }`. Fiziksel sayılan miktar girilir; fark SAYIM_DÜZELTME olarak kaydedilir.'
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/inventory-items/:id/count',
  authenticateJWT,
  authorizeRoles(...INVENTORY_MANAGER_ROLES),
  validateRequest({ body: recordInventoryCountSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const movement = await recordInventoryCount(req.params.id, req.body.countedQuantity, req.body.note, req.user!.userId);
    res.status(201).json({ success: true, data: movement });
  })
);

/**
 * @swagger
 * /inventory/critical-stock:
 *   get:
 *     summary: Kritik Stoktaki Malzemeler (INV-1506)
 *     security:
 *       - bearerAuth: []
 * /inventory/critical-stock-scan:
 *   post:
 *     summary: Kritik Stok Taramasını Şimdi Çalıştır (INV-1506)
 *     description: 'Otomatik günlük süpürücü zaten çalışır; bu AI-507 alarmını hemen tetikler. Yalnızca SUPER_ADMIN/COMPANY_OWNER.'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/inventory/critical-stock',
  authenticateJWT,
  authorizeRoles(...INVENTORY_MANAGER_ROLES),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await getCriticalStockItems() });
  })
);

router.post(
  '/inventory/critical-stock-scan',
  authenticateJWT,
  authorizeRoles(...INVENTORY_SCAN_ROLES),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await runInventoryCriticalStockSweepForCurrentTenant() });
  })
);

export default router;
