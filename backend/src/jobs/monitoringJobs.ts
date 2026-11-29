import { config } from '../config/env';
import { logger } from '../utils/logger';
import { getAllTenantIdsWithAiAnomalyEnabled, getAllTenantIds, getAllTenantIdsWithModuleEnabled } from '../db/adminDb';
import { broadcastToTenant } from '../socket/socketServer';
import { runWithTenant } from '../context/tenantContext';
import { generateAndStoreAnomalyReport } from '../services/consumptionAnomalyService';
import { runAnomalyDetectionForCurrentTenant, runAlarmEscalationForCurrentTenant } from '../db/tenantDb';
import {
  runNotificationRetrySweepForCurrentTenant,
  notifyAlarmEscalationRecipients
} from '../services/notificationService';
import { DAY_MS, HOUR_MS, MINUTE_MS, everyForEachTenant, type StopJob } from './scheduler';

export function startMonitoringJobs(): StopJob[] {
  if (!config.GEMINI_API_KEY) {
    logger.warn('⚠️ [AI-502] GEMINI_API_KEY tanımlı değil — haftalık otomatik tüketim anomali analizi devre dışı (manuel POST /ai/consumption-anomaly-reports yine de GEMINI_API_KEY ayarlanınca kullanılabilir).');
  }
  return [
    // AI-502: ticket "Node.js Scheduled Cron" öneriyor ama bu kod tabanında
    // BullMQ/agenda/@nestjs/schedule yok — yukarıdaki iki süpürücüyle AYNI
    // düz setInterval deseni. GEMINI_API_KEY tanımlı DEĞİLSE interval'ı hiç
    // KURMUYORUZ — aksi halde her 7 günde bir kaçınılmaz biçimde başarısız
    // olacak (ve nafile hata logu üretecek) bir zamanlayıcı sunucu ömrü
    // boyunca boşuna bellekte dururdu.
    ...(config.GEMINI_API_KEY ? [everyForEachTenant({
      everyMs: 7 * DAY_MS,
      tenants: () => getAllTenantIdsWithAiAnomalyEnabled(),
      listError: '🚨 [AI-502] aiAnomaly etkin tenant listesi alınamadı, bu haftalık tur atlandı.',
      error: '🚨 [AI-502] Haftalık tüketim anomali analizi başarısız.',
      run: async (tenantId) => {
        await runWithTenant({ tenantId }, () => generateAndStoreAnomalyReport(7, 'system-weekly-scheduler'));
      }
    })] : []),

    // AI-504 AC: "Mesai dışı alımlar işaretlenip bildirim üretmelidir." Ticket
    // "ARCH-102 event handler" öneriyor — yok; yukarıdakilerle AYNI setInterval.
    // Son 2 saatlik ikmalleri tarar (üst üste binme (transaction_id, anomaly_type)
    // benzersizliğiyle zararsız); kural tabanlı, harici bağımlılık yok.
    everyForEachTenant({
      everyMs: HOUR_MS,
      tenants: () => getAllTenantIdsWithModuleEnabled('aiAnomaly'), // ARCH-106: modül kapalı firmada çalışmaz
      listError: '🚨 [AI-504] Tenant listesi alınamadı, bu anomali tarama turu atlandı.',
      error: '🚨 [AI-504] Anomali taraması başarısız.',
      run: async (tenantId) => {
        const r = await runWithTenant({ tenantId }, () => runAnomalyDetectionForCurrentTenant({ sinceHours: 2 }));
        const newTotal = r.newFlags.MESAI_DISI + r.newFlags.KISA_ARALIK_MUKERRER;
        if (newTotal > 0) {
          broadcastToTenant(tenantId, 'anomaly:flagged', { source: 'scheduled-sweep', ...r });
          logger.info({ tenantId, newFlags: r.newFlags }, `🕵️ [AI-504] Anomali taraması: ${newTotal} yeni işaret.`);
        }
      }
    }),

    // AI-507/NOTIF-1606 AC: "Yanıtsız kritik alarm tanımlı süre sonra üst
    // kademeye iletilmelidir." Saatlik: atanmamış + susturulmamış CRITICAL/
    // WARNING/OPEN alarmların tanımlı zincirdeki (bkz. tenantDb.ts
    // ALARM_ESCALATION_CHAINS) sırası gelen kademesindeki ROLE'e bildirim
    // gönderilir + WebSocket'te yayınlanır.
    everyForEachTenant({
      everyMs: HOUR_MS,
      tenants: () => getAllTenantIds(),
      listError: '🚨 [AI-507] Tenant listesi alınamadı, bu eskalasyon turu atlandı.',
      error: '🚨 [AI-507] Alarm eskalasyon süpürmesi başarısız.',
      run: async (tenantId) => {
        const escalated = await runWithTenant({ tenantId }, () => runAlarmEscalationForCurrentTenant());
        await notifyAlarmEscalationRecipients(tenantId, escalated);
        for (const a of escalated) {
          broadcastToTenant(tenantId, 'alarm:escalated', { id: a.id, title: a.title, escalationLevel: a.escalation_level, siteName: a.site_name, notifyRole: a.notify_role, chainExhausted: a.chain_exhausted });
          logger.warn({ tenantId, alarmId: a.id, level: a.escalation_level, role: a.notify_role }, `⛰️ [NOTIF-1606] Alarm eskalasyonu (kademe ${a.escalation_level} → ${a.notify_role ?? 'ALICI YOK'}): ${a.title}`);
        }
      }
    }),

    // NOTIF-1601 AC: "Teslim durumu takibi, yeniden deneme..." Ticket BullMQ
    // öneriyor — yukarıdaki süpürücülerle AYNI düz setInterval. BAŞARISIZ
    // bildirimlerin teslimini yeniden dener; MAX_DELIVERY_ATTEMPTS (3) sonrası
    // KALICI_BAŞARISIZ'a düşürür (bkz. notificationService.ts).
    everyForEachTenant({
      everyMs: 5 * MINUTE_MS,
      tenants: () => getAllTenantIds(),
      listError: '🚨 [NOTIF-1601] Tenant listesi alınamadı, bu bildirim yeniden deneme turu atlandı.',
      error: '🚨 [NOTIF-1601] Bildirim yeniden deneme turu başarısız.',
      run: async (tenantId) => {
        const r = await runWithTenant({ tenantId }, () => runNotificationRetrySweepForCurrentTenant());
        if (r.retried > 0 || r.permanentlyFailed > 0) {
          logger.info({ tenantId, ...r }, `📬 [NOTIF-1601] Bildirim yeniden deneme turu: ${r.retried} teslim edildi, ${r.permanentlyFailed} kalıcı başarısız.`);
        }
      }
    })
  ];
}
