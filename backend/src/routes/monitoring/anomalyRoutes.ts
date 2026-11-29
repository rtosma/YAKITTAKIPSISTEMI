import { Router, Response, NextFunction } from 'express';
import {
  getConsumptionAnomalyReports,
  getSiteWorkingHours,
  setSiteWorkingHours,
  runAnomalyDetectionForCurrentTenant,
  getAnomalyFlags,
  getAnomalyFlag,
  reviewAnomalyFlag
} from '../../db/tenantDb';
import { generateAndStoreAnomalyReport } from '../../services/consumptionAnomalyService';
import { generateAnomalyReportSchema } from '../../schemas/consumptionAnomalySchema';
import {
  setWorkingHoursSchema,
  scanAnomalySchema,
  listAnomalyFlagQuerySchema,
  reviewAnomalyFlagSchema
} from '../../schemas/anomalyFlagSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { broadcastToTenant } from '../../socket/socketServer';
import { logger } from '../../utils/logger';
import { ANOMALY_MANAGER_ROLES, HARDWARE_DEVICE_MANAGER_ROLES } from '../shared/accessRules';

const router = Router();

/**
 * @swagger
 * /ai/consumption-anomaly-reports:
 *   post:
 *     summary: Şoför/Araç Tüketim Anomali Analizi Üret (AI-502)
 *     description: >
 *       Son N gündeki (varsayılan 7) ikmalleri araç/şoför bazında özetleyip
 *       Google Gemini'ye analiz ettirir; sonuç Zod ile doğrulanıp kalıcı
 *       olarak saklanır. Tenant'ta `aiAnomaly` modülü kapalıysa 403,
 *       GEMINI_API_KEY tanımlı değilse 503 döner.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Rapor üretildi ve kaydedildi.
 *       403:
 *         description: aiAnomaly modülü bu tenant için kapalı.
 *       503:
 *         description: GEMINI_API_KEY yapılandırılmamış veya AI servisine ulaşılamadı.
 */
router.post(
  '/ai/consumption-anomaly-reports',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  validateRequest({ body: generateAnomalyReportSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      // ARCH-106: aiAnomaly kapalıysa authenticateJWT'deki modül kapısı bu uca
      // gelmeden 403 MODULE_DISABLED döner (bkz. modules/moduleGate.ts).
      const { periodDays } = req.body as { periodDays: number };
      const report = await generateAndStoreAnomalyReport(periodDays, req.user!.userId);
      res.json({ success: true, data: report });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /ai/consumption-anomaly-reports:
 *   get:
 *     summary: Geçmiş Tüketim Anomali Raporlarını Listele (AI-502)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Rapor geçmişi (en yeniden en eskiye).
 */
router.get(
  '/ai/consumption-anomaly-reports',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const reports = await getConsumptionAnomalyReports();
      res.json({ success: true, totalCount: reports.length, data: reports });
    } catch (error: any) {
      next(error);
    }
  }
);
const ANOMALY_SCAN_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER'] as const;

/**
 * @swagger
 * /sites/{siteName}/working-hours:
 *   get:
 *     summary: Şantiye Mesai Saatleri (AI-504)
 *     description: Tanım yoksa varsayılan (07:00-19:00, Pzt-Cmt, is247:false) döner (isDefault:true).
 *     security:
 *       - bearerAuth: []
 *   put:
 *     summary: Şantiye Mesai Saatleri Tanımla/Güncelle (AI-504)
 *     description: >
 *       `{ startMinute, endMinute, workingDays:[1..7], is247?, rapidRepeatWindowMinutes? }`.
 *       is247:true → şantiye mesai-dışı kuralından TAMAMEN muaf (7/24 / vardiyalı).
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/sites/:siteName/working-hours',
  authenticateJWT,
  authorizeRoles(...ANOMALY_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await getSiteWorkingHours(decodeURIComponent(req.params.siteName)) });
    } catch (error: any) {
      next(error);
    }
  }
);

router.put(
  '/sites/:siteName/working-hours',
  authenticateJWT,
  authorizeRoles(...ANOMALY_MANAGER_ROLES),
  validateRequest({ body: setWorkingHoursSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const rec = await setSiteWorkingHours(decodeURIComponent(req.params.siteName), req.body, req.user!.userId);
      res.json({ success: true, data: rec });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /anomaly-flags/scan:
 *   post:
 *     summary: Anomali Taramasını Şimdi Çalıştır (AI-504)
 *     description: >
 *       index.ts'teki saatlik süpürücünün yaptığı işi bu tenant için manuel
 *       tetikler. `{ sinceHours? }` (varsayılan 168). Yeni işaretler için
 *       audit_logs (ANOMALY_SCAN) + WebSocket 'anomaly:flagged'. Yalnızca
 *       SUPER_ADMIN / COMPANY_OWNER.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/anomaly-flags/scan',
  authenticateJWT,
  authorizeRoles(...ANOMALY_SCAN_ROLES),
  validateRequest({ body: scanAnomalySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await runAnomalyDetectionForCurrentTenant({ sinceHours: req.body.sinceHours });
      const tenantId = req.user?.tenantId;
      if (tenantId && result.newFlags.MESAI_DISI + result.newFlags.KISA_ARALIK_MUKERRER > 0) {
        try {
          broadcastToTenant(tenantId, 'anomaly:flagged', { source: 'manual-scan', ...result });
        } catch (broadcastErr) {
          logger.warn({ err: broadcastErr }, '[AI-504] anomaly:flagged yayını başarısız.');
        }
      }
      res.json({ success: true, data: result });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /anomaly-flags:
 *   get:
 *     summary: Anomali İnceleme Kuyruğu (AI-504)
 *     description: '?type (MESAI_DISI|KISA_ARALIK_MUKERRER), ?status (ACIK|INCELENDI|MUAF), ?siteName, ?from, ?to'
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/anomaly-flags',
  authenticateJWT,
  authorizeRoles(...ANOMALY_MANAGER_ROLES),
  validateRequest({ query: listAnomalyFlagQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const q = req.query as unknown as { type?: string; status?: string; siteName?: string; from?: string; to?: string };
      const flags = await getAnomalyFlags(q);
      res.json({ success: true, totalCount: flags.length, data: flags });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/anomaly-flags/:id',
  authenticateJWT,
  authorizeRoles(...ANOMALY_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await getAnomalyFlag(req.params.id) });
    } catch (error: any) {
      next(error);
    }
  }
);

router.patch(
  '/anomaly-flags/:id',
  authenticateJWT,
  authorizeRoles(...ANOMALY_MANAGER_ROLES),
  validateRequest({ body: reviewAnomalyFlagSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const rec = await reviewAnomalyFlag(req.params.id, req.user!.userId, req.body);
      res.json({ success: true, data: rec });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
