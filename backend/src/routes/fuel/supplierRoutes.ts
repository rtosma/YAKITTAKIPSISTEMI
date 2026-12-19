import { Router, Response } from 'express';
import {
  createSupplier,
  getSuppliers,
  getSupplier,
  updateSupplier,
  getSupplierPurchaseHistory,
  createFuelPurchaseWaybill,
  getFuelPurchaseWaybill
} from '../../db/tenantDb';
import {
  createSupplierSchema,
  updateSupplierSchema,
  createFuelPurchaseWaybillSchema
} from '../../schemas/supplierSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { requirePermission } from '../../auth/requirePermission';

const router = Router();

// ── INV-1502: tedarikçi tanımı ve yakıt alım irsaliyesi ──────────────────
// Tedarikçi/irsaliye de mali bir kayıttır — aynı roller (FUEL-408 ile aynı gerekçe).
/**
 * @swagger
 * /suppliers:
 *   post:
 *     summary: Tedarikçi Kartı Oluştur (INV-1502)
 *     description: VKN, GİB algoritmasıyla (compliance/taxIdValidation.ts) doğrulanır.
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Tedarikçi Listesi (INV-1502)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/suppliers',
  authenticateJWT,
  requirePermission('suppliers.manage'),
  validateRequest({ body: createSupplierSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const supplier = await createSupplier(req.body, req.user!.userId);
    res.status(201).json({ success: true, message: 'Tedarikçi kaydedildi.', data: supplier });
  })
);

router.get(
  '/suppliers',
  authenticateJWT,
  requirePermission('suppliers.view'),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const suppliers = await getSuppliers();
    res.json({ success: true, totalCount: suppliers.length, data: suppliers });
  })
);

/**
 * @swagger
 * /suppliers/{id}:
 *   get:
 *     summary: Tedarikçi Detayı (INV-1502)
 *     security:
 *       - bearerAuth: []
 *   put:
 *     summary: Tedarikçi Güncelle (INV-1502)
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/suppliers/:id',
  authenticateJWT,
  requirePermission('suppliers.view'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await getSupplier(req.params.id) });
  })
);

router.put(
  '/suppliers/:id',
  authenticateJWT,
  requirePermission('suppliers.manage'),
  validateRequest({ body: updateSupplierSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const supplier = await updateSupplier(req.params.id, req.body);
    res.json({ success: true, message: 'Tedarikçi güncellendi.', data: supplier });
  })
);

/**
 * @swagger
 * /suppliers/{id}/purchase-history:
 *   get:
 *     summary: Tedarikçi Bazlı Alım Geçmişi ve Fiyat Karşılaştırması (INV-1502)
 *     description: AC — irsaliyeler + her birinin bağlı dolum satırlarındaki birim fiyatlar, ortalama.
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/suppliers/:id/purchase-history',
  authenticateJWT,
  requirePermission('suppliers.view'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await getSupplierPurchaseHistory(req.params.id) });
  })
);

/**
 * @swagger
 * /fuel-waybills:
 *   post:
 *     summary: Alım İrsaliyesi Başlığı Oluştur (INV-1502)
 *     description: >
 *       Bir irsaliye BİRDEN ÇOK tanka boşaltılabilir (Teknik Not) — bu başlık,
 *       ardından POST /tanks/:id/intakes çağrılarına `waybillId` ile birden
 *       çok kez (her seferinde farklı bir tank için) bağlanır. Aynı tedarikçide
 *       mükerrer irsaliye no'su reddedilir (AC).
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/fuel-waybills',
  authenticateJWT,
  requirePermission('intakes.manage'),
  validateRequest({ body: createFuelPurchaseWaybillSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const waybill = await createFuelPurchaseWaybill(req.body, req.user!.userId);
    res.status(201).json({ success: true, message: 'İrsaliye kaydedildi.', data: waybill });
  })
);

/**
 * @swagger
 * /fuel-waybills/{id}:
 *   get:
 *     summary: İrsaliye Başlığı + Bağlı Dolum Satırları (INV-1502)
 *     description: AC — "İrsaliye kaydı bir veya birden çok dolumla ilişkilendirilebilmelidir."
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/fuel-waybills/:id',
  authenticateJWT,
  requirePermission('intakes.view'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await getFuelPurchaseWaybill(req.params.id) });
  })
);

export default router;
