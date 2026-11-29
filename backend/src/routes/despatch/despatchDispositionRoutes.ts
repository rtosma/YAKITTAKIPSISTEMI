import { Router, Response, NextFunction } from 'express';
import {
  getDespatchAdviceStatus,
  rejectDespatchAdvice,
  cancelDespatchAdvice,
  resubmitDespatchAdvice
} from '../../db/tenantDb';
import { rejectDespatchAdviceSchema, cancelDespatchAdviceSchema } from '../../schemas/despatchAdviceDispositionSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { DESPATCH_TRANSMISSION_VIEW_ROLES, siteScopeFor } from '../shared/accessRules';

const router = Router();

// İptal, red işleminden daha ağır bir hukuki eylem (sertifika üretir) — bu
// yüzden VEHICLE_LIMIT_APPROVER_ROLES/DESPATCH_TRANSMISSION_SWEEP_ROLES ile
// AYNI daha dar rol kümesi. Red/yeniden gönderim ise transmit ile AYNI kapsam.
const DESPATCH_DISPOSITION_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'] as const;
const DESPATCH_CANCEL_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER'] as const;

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
  authorizeRoles(...DESPATCH_TRANSMISSION_VIEW_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json({ success: true, data: await getDespatchAdviceStatus(req.params.id, siteScopeFor(req.user!)) });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles(...DESPATCH_DISPOSITION_ROLES),
  validateRequest({ body: rejectDespatchAdviceSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await rejectDespatchAdvice(req.params.id, req.body.reason, siteScopeFor(req.user!)) });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles(...DESPATCH_CANCEL_ROLES),
  validateRequest({ body: cancelDespatchAdviceSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await cancelDespatchAdvice(req.params.id, req.body.reason, siteScopeFor(req.user!)) });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles(...DESPATCH_DISPOSITION_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await resubmitDespatchAdvice(req.params.id, siteScopeFor(req.user!)) });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
