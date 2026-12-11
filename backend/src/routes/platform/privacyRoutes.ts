import { Router, Response } from 'express';
import {
  createDataSubjectRequest,
  listDataSubjectRequests,
  fulfillAccessRequest,
  fulfillErasureRequest,
  rejectDataSubjectRequest,
  anonymizeExpiredSubjects
} from '../../services/privacyService';
import {
  createDsrSchema,
  dsrIdParamsSchema,
  dsrRejectSchema,
  anonymizeExpiredSchema
} from '../../schemas/privacySchema';
import { PII_INVENTORY } from '../../privacy/piiInventory';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { requirePermission } from '../../auth/requirePermission';

const router = Router();

/**
 * @swagger
 * /privacy/inventory:
 *   get:
 *     summary: Kişisel Veri Envanteri (COMP-606)
 *     description: Hangi tabloda hangi kişisel veri, hangi amaçla, ne kadar süre, hangi rol erişimiyle ve hangi korumayla tutulur.
 *     security:
 *       - bearerAuth: []
 * /privacy/requests:
 *   post:
 *     summary: Veri Sahibi Başvurusu Oluştur (COMP-606, KVKK m.11)
 *     description: >
 *       `requestType`: ACCESS (erişim/döküm) veya ERASURE (silme = anonimleştirme). Yanıt süresi 30 gün (`dueAt`).
 *       Aynı kişi ve tür için açık başvuru varken 409.
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: 'Veri Sahibi Başvuruları (gecikenler `overdue: true`)'
 *     security:
 *       - bearerAuth: []
 * /privacy/requests/{id}/access-export:
 *   post:
 *     summary: Erişim Başvurusunu Sonuçlandır ve Dökümü Üret
 *     description: Kişinin verisinin dökümü YALNIZCA bu yanıtta döner (saklanmaz); başvuru COMPLETED olur. Ad çakışması varsa ad-tabanlı bölümler başkasının verisi ifşa olmasın diye withheld.
 *     security:
 *       - bearerAuth: []
 * /privacy/requests/{id}/erase:
 *   post:
 *     summary: Silme Başvurusunu Uygula (anonimleştirme)
 *     description: Kişisel alanlar anonimleştirilir; ikmal kayıtları (mali) takma adla korunur. Geri alınamaz.
 *     security:
 *       - bearerAuth: []
 * /privacy/requests/{id}/reject:
 *   post:
 *     summary: Başvuruyu Reddet (gerekçeli)
 *     security:
 *       - bearerAuth: []
 * /admin/privacy/anonymize-expired:
 *   post:
 *     summary: Süresi Dolan Kişisel Verileri Anonimleştir (SUPER_ADMIN)
 *     description: Günlük zamanlanmış turla aynı kod; `dryRun` yalnızca adayları sayar.
 *     security:
 *       - bearerAuth: []
 */
const DSR_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER'] as const;
router.get('/privacy/inventory', authenticateJWT, authorizeRoles(...DSR_ROLES), (_req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, data: PII_INVENTORY });
});
router.post('/privacy/requests', authenticateJWT, authorizeRoles(...DSR_ROLES), validateRequest({ body: createDsrSchema }), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  res.status(201).json({ success: true, data: await createDataSubjectRequest(req.user!.tenantId, req.user!.userId, req.body) });
}));
router.get('/privacy/requests', authenticateJWT, authorizeRoles(...DSR_ROLES), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, data: await listDataSubjectRequests(req.user!.tenantId) });
}));
router.post('/privacy/requests/:id/access-export', authenticateJWT, authorizeRoles(...DSR_ROLES), validateRequest({ params: dsrIdParamsSchema }), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ success: true, data: await fulfillAccessRequest(req.user!.tenantId, req.user!.userId, String(req.params.id)) });
}));
router.post('/privacy/requests/:id/erase', authenticateJWT, authorizeRoles(...DSR_ROLES), validateRequest({ params: dsrIdParamsSchema }), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, data: await fulfillErasureRequest(req.user!.tenantId, req.user!.userId, String(req.params.id)) });
}));
router.post('/privacy/requests/:id/reject', authenticateJWT, authorizeRoles(...DSR_ROLES), validateRequest({ params: dsrIdParamsSchema, body: dsrRejectSchema }), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, data: await rejectDataSubjectRequest(req.user!.tenantId, req.user!.userId, String(req.params.id), req.body.reason) });
}));
router.post('/admin/privacy/anonymize-expired', authenticateJWT, requirePermission('jobs.run'), validateRequest({ body: anonymizeExpiredSchema }), asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, data: await anonymizeExpiredSubjects({ dryRun: req.body.dryRun ?? false, tenantId: req.body.tenantId }) });
}));

export default router;
