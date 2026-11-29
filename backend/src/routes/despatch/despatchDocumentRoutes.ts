import { Router, Response, NextFunction } from 'express';
import { prepareDespatchAdvice } from '../../db/tenantDb';
import { downloadDespatchAdviceDocument } from '../../services/despatchAdviceDownloadService';
import { generateDespatchAdviceXml } from '../../compliance/despatchAdviceXmlService';
import { authenticateJWT, AuthenticatedRequest, authorizeRoles } from '../../middleware/authMiddleware';
import { DESPATCH_TRANSMISSION_VIEW_ROLES, siteScopeFor } from '../shared/accessRules';

const router = Router();

/**
 * @swagger
 * /transactions/{id}/e-irsaliye:
 *   get:
 *     summary: İkmal İçin UBL 2.1 DespatchAdvice (e-İrsaliye Taslağı) XML'i (COMP-601)
 *     description: >
 *       Belge no (boşluksuz sıralı) + ETTN (kalıcı UUID) tahsis eder; VKN,
 *       firma adı/adres, Plaka, Şoför TC, Sevk Tarihi ve yakıt tipine göre
 *       çözülen GTIP kodunu gerçek OASIS UBL 2.1 DespatchAdvice şemasına göre
 *       üretip o şemaya karşı doğrular. Aynı ikmal için tekrar çağrılırsa AYNI
 *       belge no + ETTN döner. GİB'in tam UBL-TR profili/Schematron/XAdES
 *       imzası bu kapsamda DEĞİLDİR (COMP-602).
 *     headers:
 *       X-Despatch-Advice-Number: { schema: { type: string } }
 *       X-Despatch-Advice-ETTN: { schema: { type: string } }
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: XML dosyası döner.
 *       400:
 *         description: Firma VKN'si veya sürücü TC'si tanımsız — üretilemez.
 *       404:
 *         description: İkmal kaydı bulunamadı.
 */
router.get(
  '/transactions/:id/e-irsaliye',
  authenticateJWT,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const recipientTaxId = typeof req.query.recipientTaxId === 'string' ? req.query.recipientTaxId : undefined;
      const prep = await prepareDespatchAdvice(req.params.id, siteScopeFor(req.user!), recipientTaxId);
      // COMP-605: alıcı e-İrsaliye mükellefi değilse (deliveryMode KAGIT)
      // elektronik XML üretme — kağıt süreç uyarısını JSON döndür.
      if (req.query.format === 'json' || prep.deliveryMode === 'KAGIT') {
        res.set('Cache-Control', 'no-store');
        res.status(prep.deliveryMode === 'KAGIT' ? 409 : 200).json({
          success: prep.deliveryMode !== 'KAGIT',
          error: prep.deliveryMode === 'KAGIT' ? 'RECIPIENT_NOT_EINVOICE_OBLIGATED' : undefined,
          data: {
            documentNumber: prep.documentNumber,
            ettn: prep.ettn,
            reusedExisting: prep.reusedExisting,
            deliveryMode: prep.deliveryMode,
            recipientTaxId: prep.recipientTaxId,
            recipientTitle: prep.recipientTitle,
            recipientObligated: prep.recipientObligated,
            warnings: prep.recipientWarnings
          }
        });
        return;
      }
      const xml = generateDespatchAdviceXml(prep);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="e-irsaliye-${prep.documentNumber}.xml"`);
      res.setHeader('X-Despatch-Advice-Number', prep.documentNumber);
      res.setHeader('X-Despatch-Advice-ETTN', prep.ettn);
      res.setHeader('X-Delivery-Mode', prep.deliveryMode);
      res.send(xml);
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /despatch-advice-documents/{documentId}/download:
 *   get:
 *     summary: e-İrsaliye Belge İndirme — XML Arşivi / PDF Özeti (REP-721)
 *     description: >
 *       `?format=xml` iletim kuyruğuna alınırken arşivlenen XSD-doğrulanmış XML'i (yoksa 404 XML_NOT_ARCHIVED),
 *       `?format=pdf` belge özetini döner. SITE_MANAGER yalnızca kendi şantiyesinin belgesini indirir;
 *       her indirme audit_logs'a yazılır (yazılamazsa dosya verilmez).
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/despatch-advice-documents/:documentId/download',
  authenticateJWT,
  authorizeRoles(...DESPATCH_TRANSMISSION_VIEW_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const file = await downloadDespatchAdviceDocument(req.params.documentId, req.query.format as any, siteScopeFor(req.user!));
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
      res.set('Cache-Control', 'no-store');
      res.send(file.body);
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
