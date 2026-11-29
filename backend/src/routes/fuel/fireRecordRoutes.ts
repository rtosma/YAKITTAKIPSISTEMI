import { Router, Response } from 'express';
import {
  createFireRecord,
  getFireRecords,
  getFireRecordSiteComparison,
  approveFireRecord,
  rejectFireRecord
} from '../../db/tenantDb';
import {
  createFireRecordSchema,
  listFireRecordQuerySchema,
  fireRecordSiteComparisonQuerySchema,
  approveFireRecordSchema,
  rejectFireRecordSchema
} from '../../schemas/fireRecordSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';

const router = Router();

// ── INV-1505: fire/kayıp kaydı ve sınıflandırması ────────────────────────
const FIRE_RECORD_APPROVER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;
const FIRE_RECORD_CREATE_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;

/**
 * @swagger
 * /fire-records:
 *   post:
 *     summary: Fire/Kayıp Kaydı Oluştur — Manuel (INV-1505)
 *     description: >
 *       Mutabakat farklarından OTOMATİK üretilen adaylara ek olarak manuel
 *       kayıt. Yüksek değerli kayıtlar (tank kapasitesinin %5'i ve üzeri)
 *       çift onay gerektirir (bir SITE_MANAGER + bir COMPANY_OWNER/SUPER_ADMIN).
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Fire/Kayıp Kayıtları Listesi (INV-1505)
 *     description: '?tankId, ?status, ?siteName'
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/fire-records',
  authenticateJWT,
  authorizeRoles(...FIRE_RECORD_CREATE_ROLES),
  validateRequest({ body: createFireRecordSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const rec = await createFireRecord(req.body, req.user!.userId);
    res.status(201).json({ success: true, data: rec });
  })
);

router.get(
  '/fire-records',
  authenticateJWT,
  authorizeRoles(...FIRE_RECORD_APPROVER_ROLES),
  validateRequest({ query: listFireRecordQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { tankId?: string; status?: string; siteName?: string };
    const recs = await getFireRecords(q);
    res.json({ success: true, totalCount: recs.length, data: recs });
  })
);

/**
 * @swagger
 * /fire-records/site-comparison:
 *   get:
 *     summary: Fire Oranı Trendi ve Şantiye Karşılaştırması (INV-1505)
 *     description: '?periodDays (varsayılan 90) — sadece KAYIP yönü, şantiye bazında toplam.'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/fire-records/site-comparison',
  authenticateJWT,
  authorizeRoles(...FIRE_RECORD_APPROVER_ROLES),
  validateRequest({ query: fireRecordSiteComparisonQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { periodDays: number };
    res.json({ success: true, data: await getFireRecordSiteComparison(q.periodDays) });
  })
);

/**
 * @swagger
 * /fire-records/{id}/approve:
 *   post:
 *     summary: Fire Kaydı Onayı (INV-1505)
 *     description: >
 *       Çift onay GEREKMİYORSA tek çağrı kesinleştirir. Gerekiyorsa: ilk onay
 *       kaydı BEKLIYOR bırakır; ikinci (farklı kullanıcı, farklı rol) onay
 *       kesinleştirir — stoğu (tanks.current_level_liters) GÖRELİ olarak
 *       düzeltir. `reclassify` ile (örn. AÇIKLANAMAYAN → KAÇAK/HIRSIZLIK)
 *       yeniden sınıflandırma onay anında yapılabilir.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/fire-records/:id/approve',
  authenticateJWT,
  authorizeRoles(...FIRE_RECORD_APPROVER_ROLES),
  validateRequest({ body: approveFireRecordSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await approveFireRecord(req.params.id, req.user!.userId, req.user!.role, req.body);
    res.json({ success: true, data: result });
  })
);

router.post(
  '/fire-records/:id/reject',
  authenticateJWT,
  authorizeRoles(...FIRE_RECORD_APPROVER_ROLES),
  validateRequest({ body: rejectFireRecordSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const rec = await rejectFireRecord(req.params.id, req.user!.userId, req.body.reason);
    res.json({ success: true, data: rec });
  })
);

export default router;
