import { writeAuditLog } from '../../../utils/auditLog';
import { encryptChannelSecret, decryptChannelSecret } from '../../../utils/channelSecretCrypto';
import { withTenant } from '../../withTenant';
import { raiseAlarm } from './alarms';

// ============================================================================
// [NOTIF-1602] E-POSTA KANALI — KULLANICI HEDEF SORGUSU
// ============================================================================

export interface UserEmailTarget {
  email: string | null;
  bounced: boolean;
}

export async function getUserEmailTarget(userId: string): Promise<UserEmailTarget | null> {
  return withTenant(async (client) => {
    const res = await client.query('SELECT email, email_bounced_at FROM users WHERE id = $1', [userId]);
    if (res.rows.length === 0) return null;
    return { email: res.rows[0].email, bounced: res.rows[0].email_bounced_at !== null };
  });
}

/** AC: "Bounce alan adresler işaretlenip tekrar denenmemelidir." Kalıcıdır — otomatik bir sona erme/af YOK, yalnızca elle temizlenebilir (bkz. clearUserEmailBounce). */
export async function markUserEmailBounced(userId: string): Promise<void> {
  await withTenant(async (client) => {
    await client.query('UPDATE users SET email_bounced_at = CURRENT_TIMESTAMP WHERE id = $1', [userId]);
  });
}

// ============================================================================
// [NOTIF-1603] SMS KANALI — KULLANICI HEDEFİ + AYLIK KULLANIM
// ============================================================================

export async function getUserPhoneTarget(userId: string): Promise<string | null> {
  return withTenant(async (client) => {
    const res = await client.query('SELECT phone FROM users WHERE id = $1', [userId]);
    return res.rows[0]?.phone ?? null;
  });
}

export interface SmsUsageCheckResult {
  allowed: boolean;
  sentCount: number;
  monthlyLimit: number;
}

/**
 * AC: "Aylık SMS limiti aşıldığında uyarı üretilmelidir." `FOR UPDATE` ile
 * kilitlenip TEK bir transaction (withTenant'ın kendi BEGIN/COMMIT'i)
 * içinde kontrol+artırım yapılır — eşzamanlı iki SMS gönderiminin limiti
 * ikisinin de "hâlâ altındayız" görüp AŞMASI (klasik check-then-act
 * yarışı) böylece engellenir. Limit AŞILMIŞSA sayaç ARTIRILMAZ (gönderim
 * hiç denenmeyecek) ve bu ay İÇİN yalnızca BİR KEZ (limit_alarm_raised)
 * AI-507 alarmı üretilir — her reddedilen SMS için tekrar tekrar DEĞİL.
 */
export async function checkAndIncrementSmsUsage(tenantId: string): Promise<SmsUsageCheckResult> {
  return withTenant(async (client) => {
    const yearMonth = new Date().toISOString().slice(0, 7);
    await client.query(
      `INSERT INTO sms_monthly_usage (tenant_id, year_month) VALUES ($1, $2) ON CONFLICT (tenant_id, year_month) DO NOTHING`,
      [tenantId, yearMonth]
    );
    const row = await client.query(
      `SELECT sent_count, monthly_limit, limit_alarm_raised FROM sms_monthly_usage WHERE tenant_id = $1 AND year_month = $2 FOR UPDATE`,
      [tenantId, yearMonth]
    );
    const { sent_count: sentCount, monthly_limit: monthlyLimit, limit_alarm_raised: alarmRaised } = row.rows[0];

    if (sentCount >= monthlyLimit) {
      if (!alarmRaised) {
        await client.query(`UPDATE sms_monthly_usage SET limit_alarm_raised = TRUE WHERE tenant_id = $1 AND year_month = $2`, [tenantId, yearMonth]);
        await raiseAlarm(client, tenantId, {
          alarmKey: `sms-monthly-limit:${tenantId}:${yearMonth}`,
          category: 'SMS_MONTHLY_LIMIT_EXCEEDED',
          severity: 'WARNING',
          title: `Aylık SMS limiti aşıldı (${yearMonth}): ${sentCount}/${monthlyLimit}`,
          detail: { yearMonth, sentCount, monthlyLimit }
        });
      }
      return { allowed: false, sentCount, monthlyLimit };
    }

    const upd = await client.query(
      `UPDATE sms_monthly_usage SET sent_count = sent_count + 1, updated_at = CURRENT_TIMESTAMP WHERE tenant_id = $1 AND year_month = $2 RETURNING sent_count`,
      [tenantId, yearMonth]
    );
    return { allowed: true, sentCount: upd.rows[0].sent_count, monthlyLimit };
  });
}

/** AC: "Gönderim maliyeti takibi." Bu ayki kullanımı, ARTIRMADAN, salt okunur döner. */
export async function getSmsMonthlyUsageForCurrentTenant(): Promise<SmsUsageCheckResult> {
  return withTenant(async (client, tenantId) => {
    const yearMonth = new Date().toISOString().slice(0, 7);
    const res = await client.query('SELECT sent_count, monthly_limit FROM sms_monthly_usage WHERE tenant_id = $1 AND year_month = $2', [tenantId, yearMonth]);
    if (res.rows.length === 0) return { allowed: true, sentCount: 0, monthlyLimit: 100 };
    return { allowed: res.rows[0].sent_count < res.rows[0].monthly_limit, sentCount: res.rows[0].sent_count, monthlyLimit: res.rows[0].monthly_limit };
  });
}

// ============================================================================
// [NOTIF-1604] TELEGRAM VE WEBHOOK KANALLARI — TENANT YAPILANDIRMASI
// ============================================================================
// AC: "Sürekli hata veren webhook otomatik devre dışı bırakılmalıdır."
// Opossum (COMP-602.2, YOK) yerine basit bir ardışık-başarısızlık sayacı.
const WEBHOOK_DISABLE_THRESHOLD = 5;

export interface TenantNotificationChannelsRecord {
  tenant_id: string;
  telegram_bot_token_encrypted: string | null;
  telegram_chat_id: string | null;
  webhook_url: string | null;
  webhook_secret_encrypted: string | null;
  webhook_consecutive_failures: number;
  webhook_disabled_at: string | null;
  updated_at: string;
}

/**
 * AC: "Bot token'ı tenant bazında saklanmalı ve şifrelenmelidir." Yalnızca
 * VERİLEN (undefined OLMAYAN) alanlar güncellenir — kısmi güncelleme.
 * Webhook yeniden yapılandırılırsa devre kesici SIFIRLANIR (AC'nin bir
 * yöneticinin "manuel düzeltme" ile devreye alma niyetiyle uyumlu). Bir
 * alanı EXPLICIT olarak TEMİZLEMEK bu fonksiyonun kapsamında DEĞİL (Efor:
 * XS) — yalnızca set etmek/olduğu gibi bırakmak desteklenir.
 */
export async function upsertTenantNotificationChannels(data: {
  telegramBotToken?: string;
  telegramChatId?: string;
  webhookUrl?: string;
  webhookSecret?: string;
}): Promise<TenantNotificationChannelsRecord> {
  return withTenant(async (client, tenantId) => {
    const telegramBotTokenEncrypted = data.telegramBotToken !== undefined ? encryptChannelSecret(data.telegramBotToken) : null;
    const webhookSecretEncrypted = data.webhookSecret !== undefined ? encryptChannelSecret(data.webhookSecret) : null;
    const resetCircuitBreaker = data.webhookUrl !== undefined || data.webhookSecret !== undefined;

    const res = await client.query(
      `INSERT INTO tenant_notification_channels (tenant_id, telegram_bot_token_encrypted, telegram_chat_id, webhook_url, webhook_secret_encrypted)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (tenant_id) DO UPDATE SET
         telegram_bot_token_encrypted = COALESCE($2, tenant_notification_channels.telegram_bot_token_encrypted),
         telegram_chat_id = COALESCE($3, tenant_notification_channels.telegram_chat_id),
         webhook_url = COALESCE($4, tenant_notification_channels.webhook_url),
         webhook_secret_encrypted = COALESCE($5, tenant_notification_channels.webhook_secret_encrypted),
         webhook_consecutive_failures = CASE WHEN $6 THEN 0 ELSE tenant_notification_channels.webhook_consecutive_failures END,
         webhook_disabled_at = CASE WHEN $6 THEN NULL ELSE tenant_notification_channels.webhook_disabled_at END,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [tenantId, telegramBotTokenEncrypted, data.telegramChatId ?? null, data.webhookUrl ?? null, webhookSecretEncrypted, resetCircuitBreaker]
    );
    await writeAuditLog(client, {
      action: 'NOTIFICATION_CHANNELS_UPDATED',
      targetType: 'tenant_notification_channels',
      targetId: tenantId,
      afterValue: { telegramConfigured: !!res.rows[0].telegram_bot_token_encrypted, webhookConfigured: !!res.rows[0].webhook_url }
    });
    return res.rows[0];
  });
}

export async function getTenantNotificationChannels(): Promise<TenantNotificationChannelsRecord | null> {
  return withTenant(async (client, tenantId) => {
    const res = await client.query('SELECT * FROM tenant_notification_channels WHERE tenant_id = $1', [tenantId]);
    return res.rows[0] ?? null;
  });
}

export interface DecryptedTelegramTarget {
  botToken: string;
  chatId: string;
}

export async function getTelegramTargetForCurrentTenant(): Promise<DecryptedTelegramTarget | null> {
  return withTenant(async (client, tenantId) => {
    const res = await client.query('SELECT telegram_bot_token_encrypted, telegram_chat_id FROM tenant_notification_channels WHERE tenant_id = $1', [tenantId]);
    const row = res.rows[0];
    if (!row?.telegram_bot_token_encrypted || !row?.telegram_chat_id) return null;
    return { botToken: decryptChannelSecret(row.telegram_bot_token_encrypted), chatId: row.telegram_chat_id };
  });
}

export interface DecryptedWebhookTarget {
  url: string;
  secret: string;
  disabled: boolean;
}

export async function getWebhookTargetForCurrentTenant(): Promise<DecryptedWebhookTarget | null> {
  return withTenant(async (client, tenantId) => {
    const res = await client.query('SELECT webhook_url, webhook_secret_encrypted, webhook_disabled_at FROM tenant_notification_channels WHERE tenant_id = $1', [tenantId]);
    const row = res.rows[0];
    if (!row?.webhook_url || !row?.webhook_secret_encrypted) return null;
    return { url: row.webhook_url, secret: decryptChannelSecret(row.webhook_secret_encrypted), disabled: row.webhook_disabled_at !== null };
  });
}

/**
 * AC: "Sürekli hata veren webhook otomatik devre dışı bırakılmalıdır."
 * `FOR UPDATE` ile kilitlenip artırım + eşik kontrolü TEK transaction'da —
 * eşzamanlı iki başarısız denemenin sayaç güncellemesini birbirinin
 * üzerine YAZMASI (klasik lost-update) böyle engellenir.
 */
export async function recordWebhookFailure(): Promise<{ disabled: boolean; consecutiveFailures: number }> {
  return withTenant(async (client, tenantId) => {
    const row = await client.query('SELECT webhook_consecutive_failures FROM tenant_notification_channels WHERE tenant_id = $1 FOR UPDATE', [tenantId]);
    const newCount = (row.rows[0]?.webhook_consecutive_failures ?? 0) + 1;
    const shouldDisable = newCount >= WEBHOOK_DISABLE_THRESHOLD;

    await client.query(
      `UPDATE tenant_notification_channels
          SET webhook_consecutive_failures = $2,
              webhook_disabled_at = CASE WHEN $3 THEN COALESCE(webhook_disabled_at, CURRENT_TIMESTAMP) ELSE webhook_disabled_at END
        WHERE tenant_id = $1`,
      [tenantId, newCount, shouldDisable]
    );

    if (shouldDisable && newCount === WEBHOOK_DISABLE_THRESHOLD) {
      await raiseAlarm(client, tenantId, {
        alarmKey: `webhook-auto-disabled:${tenantId}`,
        category: 'WEBHOOK_AUTO_DISABLED',
        severity: 'WARNING',
        title: `Webhook ${WEBHOOK_DISABLE_THRESHOLD} ardışık başarısızlık sonrası otomatik devre dışı bırakıldı`,
        detail: { consecutiveFailures: newCount }
      });
    }
    return { disabled: shouldDisable, consecutiveFailures: newCount };
  });
}

export async function recordWebhookSuccess(): Promise<void> {
  await withTenant(async (client, tenantId) => {
    await client.query('UPDATE tenant_notification_channels SET webhook_consecutive_failures = 0 WHERE tenant_id = $1', [tenantId]);
  });
}
