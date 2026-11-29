import { Router, Response } from 'express';
import {
  getSmsMonthlyUsageForCurrentTenant,
  upsertTenantNotificationChannels,
  getTenantNotificationChannels,
  getUserNotificationPreferencesForCurrentUser,
  setUserNotificationPreference,
  createUserNotificationMute,
  getActiveUserNotificationMutes
} from '../../db/tenantDb';
import { getNotifications, markNotificationRead, sendTestNotification } from '../../services/notificationService';
import {
  listNotificationQuerySchema,
  updateNotificationChannelsSchema,
  sendTestNotificationSchema,
  setUserNotificationPreferenceSchema,
  createUserNotificationMuteSchema
} from '../../schemas/notificationSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateJWT, AuthenticatedRequest, authorizeRoles } from '../../middleware/authMiddleware';

const router = Router();

// ── NOTIF-1601: bildirim çekirdeği ──────────────────────────────────────
/**
 * @swagger
 * /notifications:
 *   get:
 *     summary: Bildirim Geçmişi (NOTIF-1601)
 *     description: >
 *       Tenant geneli (kullanıcıya özel olmayan) + oturum sahibine özel
 *       bildirimler. `?unreadOnly=true` yalnızca okunmamışları döndürür.
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/notifications',
  authenticateJWT,
  validateRequest({ query: listNotificationQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { unreadOnly?: boolean };
    const rows = await getNotifications({ userId: req.user!.userId, unreadOnly: q.unreadOnly });
    res.json({ success: true, totalCount: rows.length, data: rows });
  })
);

/**
 * @swagger
 * /notifications/{id}/read:
 *   post:
 *     summary: Bildirimi Okundu İşaretle (NOTIF-1601 AC — kullanıcı bazlı okundu bilgisi)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/notifications/:id/read',
  authenticateJWT,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const record = await markNotificationRead(req.params.id);
    res.json({ success: true, data: record });
  })
);

/**
 * @swagger
 * /notifications/sms-usage:
 *   get:
 *     summary: Bu Ayki SMS Kullanımı (NOTIF-1603 AC — gönderim maliyeti takibi)
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/notifications/sms-usage',
  authenticateJWT,
  authorizeRoles('SUPER_ADMIN', 'COMPANY_OWNER'),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await getSmsMonthlyUsageForCurrentTenant() });
  })
);

const NOTIFICATION_CHANNEL_ADMIN_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER'] as const;

/**
 * @swagger
 * /notifications/channels:
 *   put:
 *     summary: Telegram/Webhook Kanal Yapılandırması (NOTIF-1604 AC — token şifreli saklanır)
 *     description: >
 *       Kısmi güncelleme — yalnızca gönderilen alanlar değişir. webhookUrl
 *       veya webhookSecret gönderilirse devre kesici (ardışık başarısızlık
 *       sayacı + devre dışı durumu) SIFIRLANIR.
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Kanal Yapılandırma Durumu (NOTIF-1604)
 *     description: 'Sırların KENDİSİNİ DÖNDÜRMEZ — yalnızca "yapılandırılmış mı" ve devre kesici durumu.'
 *     security:
 *       - bearerAuth: []
 */
router.put(
  '/notifications/channels',
  authenticateJWT,
  authorizeRoles(...NOTIFICATION_CHANNEL_ADMIN_ROLES),
  validateRequest({ body: updateNotificationChannelsSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const record = await upsertTenantNotificationChannels(req.body);
    res.json({
      success: true,
      data: {
        telegramConfigured: !!record.telegram_bot_token_encrypted,
        webhookConfigured: !!record.webhook_url,
        webhookDisabled: record.webhook_disabled_at !== null,
        webhookConsecutiveFailures: record.webhook_consecutive_failures
      }
    });
  })
);

router.get(
  '/notifications/channels',
  authenticateJWT,
  authorizeRoles(...NOTIFICATION_CHANNEL_ADMIN_ROLES),
  asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const record = await getTenantNotificationChannels();
    res.json({
      success: true,
      data: {
        telegramConfigured: !!record?.telegram_bot_token_encrypted,
        webhookConfigured: !!record?.webhook_url,
        webhookDisabled: record?.webhook_disabled_at !== null && record?.webhook_disabled_at !== undefined,
        webhookConsecutiveFailures: record?.webhook_consecutive_failures ?? 0
      }
    });
  })
);

/**
 * @swagger
 * /notifications/channels/test-send:
 *   post:
 *     summary: Kanal Test Gönderimi (NOTIF-1604 AC — kanal bazlı test gönderimi düğmesi)
 *     description: 'Sonucu SENKRON döndürür (notifyEvent gibi fire-and-forget DEĞİL) — bir yönetici sonucu ANINDA görmeli.'
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/notifications/channels/test-send',
  authenticateJWT,
  authorizeRoles(...NOTIFICATION_CHANNEL_ADMIN_ROLES),
  validateRequest({ body: sendTestNotificationSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await sendTestNotification(req.user!.tenantId, req.body.channel, req.body.userId);
    res.json({ success: true, data: result });
  })
);

// ── NOTIF-1605: kullanıcı bazlı abonelik ve sessize alma ───────────────
/**
 * @swagger
 * /notifications/preferences:
 *   get:
 *     summary: Bildirim Tercihlerim (NOTIF-1605)
 *     description: 'Oturum sahibinin kayıtlı tüm tercihleri. Kaydı OLMAYAN event tipi × kanal çiftleri VARSAYILAN olarak açıktır (bkz. tenantDb.ts getUserNotificationPreference).'
 *     security:
 *       - bearerAuth: []
 *   put:
 *     summary: Bildirim Tercihimi Güncelle (NOTIF-1605 AC — event tipi × kanal bazında açma/kapama)
 *     description: >
 *       Self-servis — userId İSTEKTEN DEĞİL, oturumdan okunur (bir kullanıcı
 *       yalnızca KENDİ tercihini değiştirebilir). Güvenlik kritik bildirimler
 *       IN_APP kanalında bu tercihten BAĞIMSIZ olarak her zaman teslim edilir
 *       (bkz. notificationService.ts isDeliveryAllowedByPreference).
 *     security:
 *       - bearerAuth: []
 */
router.get(
  '/notifications/preferences',
  authenticateJWT,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const rows = await getUserNotificationPreferencesForCurrentUser(req.user!.userId);
    res.json({ success: true, data: rows });
  })
);

router.put(
  '/notifications/preferences',
  authenticateJWT,
  validateRequest({ body: setUserNotificationPreferenceSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const record = await setUserNotificationPreference(req.user!.userId, req.body.eventType, req.body.channel, req.body.enabled);
    res.json({ success: true, data: record });
  })
);

/**
 * @swagger
 * /notifications/mute:
 *   post:
 *     summary: Bildirimleri Sessize Al (NOTIF-1605 AC — zaman sınırlı sessize alma, otomatik kalkma)
 *     description: >
 *       `eventType` gönderilmezse TÜM bildirim tipleri sessize alınır.
 *       Süre dakika cinsindendir (en fazla 7 gün) — bir temizlik işi YOK,
 *       `muted_until > NOW()` karşılaştırmasıyla süre dolduğunda kayıt
 *       KENDİLİĞİNDEN etkisiz hale gelir (bkz. tenantDb.ts isUserNotificationMuted).
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Aktif Sessize Almalarım (NOTIF-1605)
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/notifications/mute',
  authenticateJWT,
  validateRequest({ body: createUserNotificationMuteSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const record = await createUserNotificationMute(req.user!.userId, req.body.eventType ?? null, req.body.durationMinutes);
    res.json({ success: true, data: record });
  })
);

router.get(
  '/notifications/mute',
  authenticateJWT,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const rows = await getActiveUserNotificationMutes(req.user!.userId);
    res.json({ success: true, data: rows });
  })
);

export default router;
