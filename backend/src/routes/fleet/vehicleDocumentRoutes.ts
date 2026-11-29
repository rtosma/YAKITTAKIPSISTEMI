import { Router, Response, NextFunction, Request } from 'express';
import { runWithTenant } from '../../context/tenantContext';
import {
  uploadVehicleDocument,
  getVehicleDocuments,
  getVehicleDocumentContent,
  generateVehicleDocumentDownloadLink,
  verifyAndConsumeVehicleDocumentDownload
} from '../../services/vehicleDocumentService';
import { uploadVehicleDocumentSchema } from '../../schemas/vehicleDocumentSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { NotFoundError } from '../../utils/errors';
import { pool } from '../../db/postgresPool';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { MAINTENANCE_MANAGER_ROLES } from '../shared/accessRules';

const router = Router();

/**
 * @swagger
 * /vehicles/{id}/documents:
 *   post:
 *     summary: Araç Belgesi Yükle (FLEET-1409)
 *     description: >
 *       Ruhsat/muayene raporu/egzoz raporu/sigorta poliçesi (PDF/JPG/PNG,
 *       max 10MB, base64 gövdede). documentType MUAYENE_RAPORU/EGZOZ_RAPORU/
 *       SIGORTA_POLICESI ise ve expiryDate verilmişse, FLEET-1408'in uyum
 *       takvimine (vehicle_compliance_deadlines) OTOMATİK işlenir — ayrı bir
 *       alarm mekanizması yoktur. Önceki belge SİLİNMEZ (append-only,
 *       geçmiş belge listede kalır, yalnızca en yenisi "güncel" sayılır).
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Aracın Tüm Belgeleri (FLEET-1409)
 *     description: 'Yalnızca metadata (dosya içeriği DAHİL DEĞİL) — her kayıt isCurrent/daysUntilExpiry/isExpired/isExpiringSoon taşır.'
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/vehicles/:id/documents',
  authenticateJWT,
  authorizeRoles(...MAINTENANCE_MANAGER_ROLES),
  validateRequest({ body: uploadVehicleDocumentSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const meta = await uploadVehicleDocument(req.params.id, req.body, req.user!.userId);
      res.json({ success: true, message: 'Belge yüklendi.', data: meta });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get('/vehicles/:id/documents', authenticateJWT, authorizeRoles(...MAINTENANCE_MANAGER_ROLES), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    res.json({ success: true, data: await getVehicleDocuments(req.params.id) });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /vehicle-documents/{id}/content:
 *   get:
 *     summary: Belge Önizleme/İndirme (FLEET-1409)
 *     description: >
 *       Ham dosya bayt akışı (doğru Content-Type ile) — JSON değil. Her
 *       erişim audit_logs'a VEHICLE_DOCUMENT_DOWNLOADED olarak yazılır (AC:
 *       "indirme audit'i").
 *     security:
 *       - bearerAuth: []
 */
router.get('/vehicle-documents/:id/content', authenticateJWT, authorizeRoles(...MAINTENANCE_MANAGER_ROLES), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const doc = await getVehicleDocumentContent(req.params.id, req.user!.userId);
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(doc.fileName)}"`);
    res.send(doc.fileContent);
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /vehicle-documents/{id}/download-link:
 *   post:
 *     summary: Presigned İndirme Bağlantısı Üret (FLEET-1409)
 *     description: >
 *       AC: "Belgeler ... presigned URL ile indirilebilmelidir." 24 saat
 *       geçerli, JWT'siz bir indirme bağlantısı üretir (parola paylaşımı
 *       gerektirmez — REP-702'nin arşiv indirme bağlantısıyla AYNI desen).
 *       Yeni bir bağlantı istemek ÖNCEKİ bağlantıyı anında geçersiz kılar.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/vehicle-documents/:id/download-link',
  authenticateJWT,
  authorizeRoles(...MAINTENANCE_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const link = await generateVehicleDocumentDownloadLink(req.params.id, req.user!.userId);
      res.status(201).json({
        success: true,
        data: { downloadUrl: `/api/v1/vehicle-documents/${link.documentId}/download/${link.token}`, expiresAt: link.expiresAt }
      });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /vehicle-documents/{id}/download/{token}:
 *   get:
 *     summary: Presigned Belge İndirme Bağlantısı (FLEET-1409)
 *     description: >
 *       JWT GEREKTİRMEZ — auth/login ve REP-702'nin arşiv indirmesiyle AYNI
 *       pre-auth istisnası (bkz. check-no-raw-pool-query.mjs ALLOWLIST
 *       yorumu). Tenant bulunduktan SONRA runWithTenant içinde token hash +
 *       süre kontrol edilir, indirme audit'lenir.
 *     security: []
 */
router.get('/vehicle-documents/:id/download/:token', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const lookup = await pool.query('SELECT tenant_id FROM vehicle_documents WHERE id = $1', [req.params.id]);
    if (lookup.rows.length === 0) {
      throw new NotFoundError('Geçersiz veya süresi dolmuş indirme bağlantısı.');
    }
    const tenantId = lookup.rows[0].tenant_id;

    const doc = await runWithTenant({ tenantId }, () => verifyAndConsumeVehicleDocumentDownload(req.params.id, req.params.token));
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(doc.fileName)}"`);
    res.send(doc.fileContent);
  } catch (error: any) {
    next(error);
  }
});

export default router;
