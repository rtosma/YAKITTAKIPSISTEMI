import { Router, Response, NextFunction } from 'express';
import { getTenantUsers, getAuditLogs } from '../../db/tenantDb';
import { registry } from '../../observability/metrics';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { ALARM_MANAGER_ROLES } from '../shared/accessRules';

const router = Router();

/**
 * @swagger
 * /admin/system-metrics:
 *   get:
 *     summary: Geliştirici Paneli Sistem Metrikleri Özeti (FE-806, SUPER_ADMIN)
 *     description: >
 *       OPS-1107'nin ZATEN var olan Prometheus registry'sinden (backend
 *       içi, /metrics ile AYNI kaynak — yeni bir ölçüm eklenmez, yalnızca
 *       SUPER_ADMIN oturumu için tarayıcıdan erişilebilir seçilmiş bir alt
 *       küme okunur) küçük, isimlendirilmiş bir özet döner. `/metrics`'in
 *       kendisi (Prometheus exposition format, nginx tarafından proxy'lenmez,
 *       ayrı bir taşıyıcı token ile korunur) BİLEREK değiştirilmedi.
 *     security:
 *       - bearerAuth: []
 */
router.get('/admin/system-metrics', authenticateJWT, authorizeRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const sumValues = (values: { value: number; labels: Record<string, unknown> }[]): number =>
      values.reduce((acc, v) => acc + v.value, 0);
    const byLabel = (values: { value: number; labels: Record<string, unknown> }[], labelKey: string): Record<string, number> => {
      const out: Record<string, number> = {};
      for (const v of values) out[String(v.labels[labelKey])] = v.value;
      return out;
    };

    const [httpTotalM, mqttMessagesM, mqttErrorsM, mqttRejectedM, devicesM, despatchQueueM, despatchOldestM, notifRetryM, notifCircuitM, despatchCircuitM, dbPoolM] = await Promise.all([
      registry.getSingleMetric('http_requests_total')?.get(),
      registry.getSingleMetric('yakit_mqtt_messages_total')?.get(),
      registry.getSingleMetric('yakit_mqtt_processing_errors_total')?.get(),
      registry.getSingleMetric('yakit_mqtt_rejected_total')?.get(),
      registry.getSingleMetric('yakit_devices')?.get(),
      registry.getSingleMetric('yakit_despatch_queue')?.get(),
      registry.getSingleMetric('yakit_despatch_oldest_queued_age_seconds')?.get(),
      registry.getSingleMetric('yakit_notifications_retry_queue')?.get(),
      registry.getSingleMetric('yakit_notification_circuit_open')?.get(),
      registry.getSingleMetric('yakit_despatch_integrator_circuit_open')?.get(),
      registry.getSingleMetric('yakit_db_pool_connections')?.get()
    ]);

    const httpValues = (httpTotalM?.values || []) as { value: number; labels: Record<string, unknown> }[];
    const httpTotalCount = sumValues(httpValues);
    const httpErrorCount = httpValues
      .filter((v) => String(v.labels.status).startsWith('5'))
      .reduce((acc, v) => acc + v.value, 0);

    res.json({
      success: true,
      data: {
        mqtt: {
          messagesTotal: sumValues((mqttMessagesM?.values || []) as any),
          errorsTotal: sumValues((mqttErrorsM?.values || []) as any),
          rejectedTotal: sumValues((mqttRejectedM?.values || []) as any)
        },
        devices: byLabel((devicesM?.values || []) as any, 'state'),
        despatchQueue: {
          ...byLabel((despatchQueueM?.values || []) as any, 'status'),
          oldestQueuedAgeSeconds: sumValues((despatchOldestM?.values || []) as any)
        },
        notifications: {
          retryQueue: sumValues((notifRetryM?.values || []) as any),
          circuitOpenChannels: sumValues((notifCircuitM?.values || []) as any)
        },
        despatchIntegratorCircuitOpen: sumValues((despatchCircuitM?.values || []) as any) === 1,
        http: {
          totalRequests: httpTotalCount,
          errorRequests: httpErrorCount,
          errorRatePct: httpTotalCount > 0 ? Number(((httpErrorCount / httpTotalCount) * 100).toFixed(2)) : 0
        },
        dbPool: byLabel((dbPoolM?.values || []) as any, 'state')
      }
    });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /users:
 *   get:
 *     summary: Tenant Kullanıcı Listesi (FE-815 — alarm atama dropdown'u)
 *     description: >
 *       updateAlarm'ın assigneeId'si zaten var olan bir users.id şart
 *       koşuyor ama bu listeyi (isim/rol görmek için) döndüren HİÇBİR uç
 *       yoktu. Parola hash'i hiç seçilmez.
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/users',
  authenticateJWT,
  authorizeRoles(...ALARM_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      res.json({ success: true, data: await getTenantUsers() });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/audit-logs
 * AUTH-203 — append-only denetim izi. Yalnızca SUPER_ADMIN/COMPANY_OWNER
 * görebilir; kayıtlar yalnızca INSERT edilir (bkz. schema.sql'deki
 * REVOKE UPDATE, DELETE ON audit_logs FROM app_user).
 */
router.get(
  '/audit-logs',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER'),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const limit = req.query.limit ? Number(req.query.limit) : 100;
      const logs = await getAuditLogs(limit);
      res.json({ success: true, data: logs });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
