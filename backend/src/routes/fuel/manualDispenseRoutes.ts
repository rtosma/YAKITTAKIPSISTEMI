import { Router, Response } from 'express';
import {
  createManualDispenseRequest,
  getManualDispenseRequests,
  getManualDispenseRatio,
  getManualDispenseRequest,
  approveManualDispenseRequest,
  rejectManualDispenseRequest
} from '../../db/tenantDb';
import {
  createManualDispenseSchema,
  listManualDispenseQuerySchema,
  manualDispenseRatioQuerySchema,
  rejectManualDispenseSchema
} from '../../schemas/manualDispenseSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { broadcastToTenant } from '../../socket/socketServer';
import { logger } from '../../utils/logger';

const router = Router();

// ── FUEL-405: manuel ikmal girişi (cihaz arızası) + çift onay ───────────
const MANUAL_DISPENSE_APPROVER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;
const MANUAL_DISPENSE_CREATE_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER', 'PUMP_OPERATOR'] as const;

/**
 * @swagger
 * /manual-dispense-requests:
 *   post:
 *     summary: Manuel İkmal Girişi Oluştur (FUEL-405)
 *     description: >
 *       Cihaz arızası/elle pompa kullanımı durumunda ikmali kayıt altına alır.
 *       Kayıt ONAY_BEKLIYOR durumunda açılır; İKİ FARKLI yetkilinin (bir
 *       SITE_MANAGER + bir COMPANY_OWNER/SUPER_ADMIN) onayı olmadan
 *       kesinleşmez. Geriye dönük tarih en fazla 7 gün.
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Manuel İkmal Kayıtları (FUEL-405)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/manual-dispense-requests',
  authenticateJWT,
  authorizeRoles(...MANUAL_DISPENSE_CREATE_ROLES),
  validateRequest({ body: createManualDispenseSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const rec = await createManualDispenseRequest(req.body, req.user!.userId);
    res.status(201).json({ success: true, data: rec });
  })
);

router.get(
  '/manual-dispense-requests',
  authenticateJWT,
  authorizeRoles(...MANUAL_DISPENSE_APPROVER_ROLES),
  validateRequest({ query: listManualDispenseQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { status?: string; siteName?: string };
    const recs = await getManualDispenseRequests(q);
    res.json({ success: true, totalCount: recs.length, data: recs });
  })
);

/**
 * @swagger
 * /manual-dispense-requests/ratio:
 *   get:
 *     summary: Şantiye Bazlı Manuel İkmal Oranı + Eşik Uyarısı (FUEL-405)
 *     description: '?siteName, ?days (varsayılan 30), ?thresholdPct (varsayılan 10)'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/manual-dispense-requests/ratio',
  authenticateJWT,
  authorizeRoles(...MANUAL_DISPENSE_APPROVER_ROLES),
  validateRequest({ query: manualDispenseRatioQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { siteName?: string; days: number; thresholdPct: number };
    const result = await getManualDispenseRatio(q);
    res.json({ success: true, data: result });
  })
);

router.get(
  '/manual-dispense-requests/:id',
  authenticateJWT,
  authorizeRoles(...MANUAL_DISPENSE_APPROVER_ROLES),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await getManualDispenseRequest(req.params.id) });
  })
);

/**
 * @swagger
 * /manual-dispense-requests/{id}/approve:
 *   post:
 *     summary: Manuel İkmal Onayı (FUEL-405)
 *     description: >
 *       İlk onay kaydı ONAY_BEKLIYOR bırakır; ikinci (farklı kullanıcı) onay,
 *       roller birlikte SITE_MANAGER + COMPANY_OWNER/SUPER_ADMIN kuralını
 *       karşılıyorsa kaydı ONAYLANDI yapar, stoğu düşer ve gerçek bir
 *       transactions kaydı üretir (data.transactionId).
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/manual-dispense-requests/:id/approve',
  authenticateJWT,
  authorizeRoles(...MANUAL_DISPENSE_APPROVER_ROLES),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await approveManualDispenseRequest(req.params.id, req.user!.userId, req.user!.role);
    const tenantId = req.user?.tenantId;
    if (tenantId && result.finalized) {
      try {
        broadcastToTenant(tenantId, 'manual-dispense:finalized', {
          id: result.request.id,
          transactionId: result.transactionId,
          vehiclePlate: result.request.vehicle_plate,
          tankName: result.request.tank_name,
          liters: Number(result.request.liters)
        });
      } catch (broadcastErr) {
        logger.warn({ err: broadcastErr }, '[FUEL-405] manual-dispense:finalized yayını başarısız.');
      }
    }
    res.json({ success: true, data: result });
  })
);

router.post(
  '/manual-dispense-requests/:id/reject',
  authenticateJWT,
  authorizeRoles(...MANUAL_DISPENSE_APPROVER_ROLES),
  validateRequest({ body: rejectManualDispenseSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const rec = await rejectManualDispenseRequest(req.params.id, req.user!.userId, req.body.reason);
    res.json({ success: true, data: rec });
  })
);

export default router;
