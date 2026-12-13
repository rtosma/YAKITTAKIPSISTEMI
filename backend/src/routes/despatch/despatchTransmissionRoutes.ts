import { Router, Response } from 'express';
import {
  enqueueDespatchAdviceTransmission,
  getDespatchAdviceTransmissions,
  getDespatchAdviceTransmission,
  runDespatchAdviceTransmissionSweepForCurrentTenant,
  runDespatchAdviceStatusPollForCurrentTenant,
  bulkResendFailedDespatchAdviceTransmissions,
  runDespatchAdviceStuckDetectionForCurrentTenant
} from '../../db/tenantDb';
import { getDespatchIntegratorCircuitStatus } from '../../compliance/integratorCircuitBreaker';
import {
  enqueueDespatchAdviceTransmissionSchema,
  despatchAdviceTransmissionListQuerySchema,
  bulkResendDespatchAdviceTransmissionSchema
} from '../../schemas/despatchAdviceTransmissionSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { siteScopeFor } from '../shared/accessRules';
import { requirePermission } from '../../auth/requirePermission';

const router = Router();

// Kuyruğu elle süpürmek (normalde ~1 dk'da bir otomatik çalışır) idari bir
// eylem — bu yüzden despatch.sweep firma seviyesinde.
/**
 * @swagger
 * /transactions/{id}/e-irsaliye/transmit:
 *   post:
 *     summary: e-İrsaliyeyi Entegratör İletim Kuyruğuna Al (COMP-602.1)
 *     description: >
 *       Belge no + ETTN tahsis eder (COMP-601 ile idempotent), UBL XML'ini
 *       üretip XSD'ye karşı doğrular ve `despatch_advice_transmissions`
 *       kuyruğuna QUEUED olarak ekler. Alıcı KAĞIT süreçteyse (COMP-605)
 *       409 döner — elektronik iletim kuyruğa alınamaz. Aynı belge için
 *       tekrar çağrılırsa mevcut kuyruk satırı (durumu ne olursa olsun)
 *       döner, yeniden kuyruğa EKLENMEZ.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/transactions/:id/e-irsaliye/transmit',
  authenticateJWT,
  requirePermission('despatch.transmit'),
  validateRequest({ body: enqueueDespatchAdviceTransmissionSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const record = await enqueueDespatchAdviceTransmission(req.params.id, siteScopeFor(req.user!), req.body.recipientTaxId ?? null);
    res.json({ success: true, data: record });
  })
);

/**
 * @swagger
 * /despatch-advice-transmissions:
 *   get:
 *     summary: e-İrsaliye İletim Kuyruğu/Geçmişi (COMP-602.1)
 *     description: '`?status=&transactionId=` ile filtrelenebilir. En yeni 200 kayıt.'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/despatch-advice-transmissions',
  authenticateJWT,
  requirePermission('despatch.view'),
  validateRequest({ query: despatchAdviceTransmissionListQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { status?: string; transactionId?: string };
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await getDespatchAdviceTransmissions(q) });
  })
);

/**
 * @swagger
 * /despatch-advice-transmissions/circuit-status:
 *   get:
 *     summary: e-İrsaliye Entegratör Devre Kesici Durumu (COMP-602.2)
 *     description: >
 *       AC: "panelde görünür uyarı." Devre GLOBAL'dir (tüm tenant'lar arasında
 *       paylaşılan tek entegratör bağlantısını temsil eder) — bu yüzden ':id'
 *       ile karışmaması için sabit yoldan ÖNCE tanımlanmıştır.
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/despatch-advice-transmissions/circuit-status',
  authenticateJWT,
  requirePermission('despatch.view'),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await getDespatchIntegratorCircuitStatus() });
  })
);

router.get(
  '/despatch-advice-transmissions/:id',
  authenticateJWT,
  requirePermission('despatch.view'),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await getDespatchAdviceTransmission(req.params.id) });
  })
);

/**
 * @swagger
 * /despatch-advice-transmissions/sweep:
 *   post:
 *     summary: İletim Kuyruğunu Hemen Süpür (COMP-602.1)
 *     description: >
 *       Otomatik süpürücü (index.ts, her ~1 dk) zaten çalışır; bu endpoint
 *       testler/idari müdahale için AYNI süpürmeyi hemen tetikler. Yalnızca
 *       SUPER_ADMIN/COMPANY_OWNER.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/despatch-advice-transmissions/sweep',
  authenticateJWT,
  requirePermission('despatch.sweep'),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await runDespatchAdviceTransmissionSweepForCurrentTenant() });
  })
);

/**
 * @swagger
 * /despatch-advice-transmissions/status-poll:
 *   post:
 *     summary: Gönderilmiş Belgelerin GİB Durumunu Hemen Yokla (COMP-602.2)
 *     description: >
 *       Otomatik yoklayıcı (index.ts) zaten çalışır; bu endpoint testler/idari
 *       müdahale için AYNI yoklamayı hemen tetikler. Yalnızca SUPER_ADMIN/COMPANY_OWNER.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/despatch-advice-transmissions/status-poll',
  authenticateJWT,
  requirePermission('despatch.sweep'),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await runDespatchAdviceStatusPollForCurrentTenant() });
  })
);

/**
 * @swagger
 * /despatch-advice-transmissions/bulk-resend:
 *   post:
 *     summary: Toplu Yeniden Gönderim (COMP-604)
 *     description: >
 *       AC: "Toplu yeniden gönderim yalnızca uygun durumdaki (FAILED)
 *       belgelerde çalışmalıdır." Listede FAILED OLMAYAN bir id varsa TÜM
 *       istek reddedilir (409) — hiçbir satır değişmez. Yeni belge/kayıt
 *       ÜRETMEZ: var olan satırı sıfırlayıp AYNI iletim kuyruğuna
 *       (COMP-602.1 sweep) geri verir.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/despatch-advice-transmissions/bulk-resend',
  authenticateJWT,
  requirePermission('despatch.sweep'),
  validateRequest({ body: bulkResendDespatchAdviceTransmissionSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await bulkResendFailedDespatchAdviceTransmissions(req.body.ids) });
  })
);

/**
 * @swagger
 * /despatch-advice-transmissions/stuck-scan:
 *   post:
 *     summary: Takılı Kalan Belgeleri Şimdi Tara (COMP-604)
 *     description: >
 *       Otomatik günlük tarayıcı (index.ts) zaten çalışır; bu endpoint
 *       testler/idari müdahale için AYNI taramayı hemen tetikler.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/despatch-advice-transmissions/stuck-scan',
  authenticateJWT,
  requirePermission('despatch.sweep'),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await runDespatchAdviceStuckDetectionForCurrentTenant() });
  })
);

export default router;
