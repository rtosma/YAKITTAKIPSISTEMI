import { Router, Response, NextFunction } from 'express';
import {
  getAlarms,
  getFalsePositiveFeedback,
  getAlarm,
  updateAlarm,
  snoozeAlarm,
  runAlarmEscalationForCurrentTenant
} from '../../db/tenantDb';
import { listAlarmQuerySchema, updateAlarmSchema, snoozeAlarmSchema } from '../../schemas/alarmSchema';
import { notifyAlarmEscalationRecipients } from '../../services/notificationService';
import { validateRequest } from '../../middleware/validateMiddleware';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { broadcastToTenant } from '../../socket/socketServer';
import { ALARM_MANAGER_ROLES } from '../shared/accessRules';

const router = Router();

/**
 * @swagger
 * /alarms:
 *   get:
 *     summary: Alarm Kuyruğu (AI-507)
 *     description: >
 *       Varsayılan: RESOLVED/FALSE_POSITIVE ve susturulmuş alarmlar HARİÇ,
 *       CRITICAL ve eskalasyon önce. `?status ?category ?severity ?siteName
 *       ?assigneeId ?includeSnoozed=true ?includeResolved=true`.
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/alarms',
  authenticateJWT,
  authorizeRoles(...ALARM_MANAGER_ROLES),
  validateRequest({ query: listAlarmQuerySchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const alarms = await getAlarms(req.query as any);
      res.json({ success: true, totalCount: alarms.length, data: alarms });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /alarms/false-positive-feedback:
 *   get:
 *     summary: Yanlış-Pozitif Geri Beslemesi (AI-507)
 *     description: Kategori bazında FALSE_POSITIVE oranları — eşik kalibrasyonu için.
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/alarms/false-positive-feedback',
  authenticateJWT,
  authorizeRoles(...ALARM_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await getFalsePositiveFeedback() });
    } catch (error: any) {
      next(error);
    }
  }
);

router.get(
  '/alarms/:id',
  authenticateJWT,
  authorizeRoles(...ALARM_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await getAlarm(req.params.id) });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /alarms/{id}:
 *   patch:
 *     summary: Alarm Durum/Atama/Çözüm Güncelle (AI-507)
 *     description: >
 *       `{ status?, assigneeId?, resolutionNote? }`. RESOLVED / FALSE_POSITIVE
 *       için resolutionNote zorunlu. Değişiklik audit_logs'a (ALARM_UPDATED).
 *     security:
 *       - bearerAuth: []
 */
router.patch(
  '/alarms/:id',
  authenticateJWT,
  authorizeRoles(...ALARM_MANAGER_ROLES),
  validateRequest({ body: updateAlarmSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const alarm = await updateAlarm(req.params.id, req.user!.userId, req.body);
      const tenantId = req.user?.tenantId;
      if (tenantId) {
        try { broadcastToTenant(tenantId, 'alarm:updated', { id: alarm.id, status: alarm.status, assigneeId: alarm.assignee_id }); } catch { /* */ }
      }
      res.json({ success: true, data: alarm });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /alarms/{id}/snooze:
 *   post:
 *     summary: Alarmı Sustur (AI-507)
 *     description: '`{ minutes }` (1..43200). Süre boyunca varsayılan listede ve eskalasyonda görünmez.'
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/alarms/:id/snooze',
  authenticateJWT,
  authorizeRoles(...ALARM_MANAGER_ROLES),
  validateRequest({ body: snoozeAlarmSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const alarm = await snoozeAlarm(req.params.id, req.user!.userId, req.body.minutes);
      res.json({ success: true, data: alarm });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /alarms/run-escalation:
 *   post:
 *     summary: Eskalasyon Turunu Şimdi Çalıştır (AI-507)
 *     description: >
 *       index.ts saatlik süpürücüsünün yaptığı işi bu tenant için manuel
 *       tetikler (ops + entegrasyon testi). Yalnızca SUPER_ADMIN.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/alarms/run-escalation',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN'),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const escalated = await runAlarmEscalationForCurrentTenant();
      const tenantId = req.user?.tenantId;
      if (tenantId && escalated.length > 0) {
        await notifyAlarmEscalationRecipients(tenantId, escalated);
        try {
          for (const a of escalated) {
            broadcastToTenant(tenantId, 'alarm:escalated', { id: a.id, title: a.title, escalationLevel: a.escalation_level, siteName: a.site_name, notifyRole: a.notify_role, chainExhausted: a.chain_exhausted });
          }
        } catch { /* */ }
      }
      res.json({ success: true, data: { escalatedCount: escalated.length, escalated } });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
