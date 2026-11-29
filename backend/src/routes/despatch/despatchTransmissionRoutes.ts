import { Router, Response, NextFunction } from 'express';
import {
  enqueueDespatchAdviceTransmission,
  getDespatchAdviceTransmissions,
  getDespatchIntegratorCircuitStatus,
  getDespatchAdviceTransmission,
  runDespatchAdviceTransmissionSweepForCurrentTenant,
  runDespatchAdviceStatusPollForCurrentTenant,
  bulkResendFailedDespatchAdviceTransmissions,
  runDespatchAdviceStuckDetectionForCurrentTenant
} from '../../db/tenantDb';
import {
  enqueueDespatchAdviceTransmissionSchema,
  despatchAdviceTransmissionListQuerySchema,
  bulkResendDespatchAdviceTransmissionSchema
} from '../../schemas/despatchAdviceTransmissionSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { DESPATCH_TRANSMISSION_VIEW_ROLES, siteScopeFor } from '../shared/accessRules';

const router = Router();

// Kuyruğu manuel süpürmek (normalde her ~1 dk'da bir otomatik çalışan
// setInterval'ı beklemeden) idari bir eylem — AI-503'ün anomaly-scan
// endpoint'iyle AYNI kısıtlama.
const DESPATCH_TRANSMISSION_SWEEP_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER'] as const;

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
  authorizeRoles(...DESPATCH_TRANSMISSION_VIEW_ROLES),
  validateRequest({ body: enqueueDespatchAdviceTransmissionSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const record = await enqueueDespatchAdviceTransmission(req.params.id, siteScopeFor(req.user!), req.body.recipientTaxId ?? null);
      res.json({ success: true, data: record });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles(...DESPATCH_TRANSMISSION_VIEW_ROLES),
  validateRequest({ query: despatchAdviceTransmissionListQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = req.query as unknown as { status?: string; transactionId?: string };
      res.set('Cache-Control', 'no-store');
      res.json({ success: true, data: await getDespatchAdviceTransmissions(q) });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles(...DESPATCH_TRANSMISSION_VIEW_ROLES),
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json({ success: true, data: await getDespatchIntegratorCircuitStatus() });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/despatch-advice-transmissions/:id',
  authenticateJWT,
  authorizeRoles(...DESPATCH_TRANSMISSION_VIEW_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json({ success: true, data: await getDespatchAdviceTransmission(req.params.id) });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles(...DESPATCH_TRANSMISSION_SWEEP_ROLES),
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await runDespatchAdviceTransmissionSweepForCurrentTenant() });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles(...DESPATCH_TRANSMISSION_SWEEP_ROLES),
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await runDespatchAdviceStatusPollForCurrentTenant() });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles(...DESPATCH_TRANSMISSION_SWEEP_ROLES),
  validateRequest({ body: bulkResendDespatchAdviceTransmissionSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await bulkResendFailedDespatchAdviceTransmissions(req.body.ids) });
    } catch (error: any) {
      next(error);
    }
  }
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
  authorizeRoles(...DESPATCH_TRANSMISSION_SWEEP_ROLES),
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await runDespatchAdviceStuckDetectionForCurrentTenant() });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
