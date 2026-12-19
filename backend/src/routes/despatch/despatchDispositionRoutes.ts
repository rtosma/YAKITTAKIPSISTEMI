import { Router, Response } from 'express';
import {
  getDespatchAdviceStatus,
  rejectDespatchAdvice,
  cancelDespatchAdvice,
  resubmitDespatchAdvice
} from '../../db/tenantDb';
import { rejectDespatchAdviceSchema, cancelDespatchAdviceSchema } from '../../schemas/despatchAdviceDispositionSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { siteScopeFor } from '../shared/accessRules';
import { requirePermission } from '../../auth/requirePermission';

const router = Router();

// İptal (despatch.cancel) red işleminden daha ağır bir hukuki eylem
// (sertifika üretir) — bu yüzden firma seviyesinde. Red ve yeniden
// gönderim şantiye seviyesinde (despatch.reject / despatch.transmit).

/**
 * @swagger
 * /transactions/{id}/e-irsaliye/status:
 *   get:
 *     summary: e-İrsaliye Yaşam Döngüsü Durumu (COMP-603)
 *     description: 'ISSUED | REJECTED | CANCELLED | SUPERSEDED. Belge yoksa 404.'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/transactions/:id/e-irsaliye/status',
  authenticateJWT,
  requirePermission('despatch.view'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await getDespatchAdviceStatus(req.params.id, siteScopeFor(req.user!)) });
  })
);

/**
 * @swagger
 * /transactions/{id}/e-irsaliye/reject:
 *   post:
 *     summary: Alıcı Reddi Kaydet (COMP-603)
 *     description: >
 *       `{ reason }`. Yalnızca GERÇEKTEN gönderilmiş (SENT) bir belge
 *       reddedilebilir. Red sebebi kaydedilir — düzeltme için
 *       POST .../resubmit ile yeni belge numarası alınır.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/transactions/:id/e-irsaliye/reject',
  authenticateJWT,
  requirePermission('despatch.reject'),
  validateRequest({ body: rejectDespatchAdviceSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await rejectDespatchAdvice(req.params.id, req.body.reason, siteScopeFor(req.user!)) });
  })
);

/**
 * @swagger
 * /transactions/{id}/e-irsaliye/cancel:
 *   post:
 *     summary: Belgeyi İptal Et — Sertifika Üretir (COMP-603)
 *     description: >
 *       `{ reason }`. Yasal iptal süresi (72 saat) aşılmışsa 400. Yalnızca
 *       SUPER_ADMIN/COMPANY_OWNER. Simüle edilmiş bir iptal sertifika
 *       referansı üretir (gerçek HSM/PKI bu ortamda yok — COMP-601 ile
 *       AYNI kapsam sınırı).
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/transactions/:id/e-irsaliye/cancel',
  authenticateJWT,
  requirePermission('despatch.cancel'),
  validateRequest({ body: cancelDespatchAdviceSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await cancelDespatchAdvice(req.params.id, req.body.reason, siteScopeFor(req.user!)) });
  })
);

/**
 * @swagger
 * /transactions/{id}/e-irsaliye/resubmit:
 *   post:
 *     summary: Düzeltip Yeniden Gönder — Yeni Belge No (COMP-603)
 *     description: >
 *       Yalnızca REJECTED veya CANCELLED durumundaki bir belge için. Eski
 *       belge SUPERSEDED olur, YENİ bir belge numarası + ETTN tahsis edilir.
 *       Yeni belge otomatik iletim kuyruğuna EKLENMEZ — ayrıca
 *       POST .../transmit çağrılmalıdır.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/transactions/:id/e-irsaliye/resubmit',
  authenticateJWT,
  requirePermission('despatch.transmit'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await resubmitDespatchAdvice(req.params.id, siteScopeFor(req.user!)) });
  })
);

export default router;
