import { logger } from '../utils/logger';
import { getAllTenantIdsWithModuleEnabled } from '../db/adminDb';
import { runWithTenant } from '../context/tenantContext';
import {
  runDespatchAdviceTransmissionSweepForCurrentTenant,
  runDespatchAdviceStatusPollForCurrentTenant,
  runDespatchAdviceStuckDetectionForCurrentTenant
} from '../db/tenantDb';
import { DAY_MS, MINUTE_MS, everyForEachTenant, type StopJob } from './scheduler';

export function startDespatchJobs(): StopJob[] {
  return [
    // COMP-602.1 AC: "gönderim sırası korunmalı, tek worker eşzamanlılığı."
    // Ticket NestJS + BullMQ repeatable job öneriyor — yok; yukarıdaki
    // süpürücülerle AYNI düz setInterval. 60 sn'de bir her tenant için (sırayla,
    // aynı anda değil — bu döngü de tek worker'dır) en fazla
    // DESPATCH_TRANSMISSION_SWEEP_BATCH_SIZE kadar QUEUED satırı sırayla
    // entegratöre gönderir.
    everyForEachTenant({
      everyMs: MINUTE_MS,
      tenants: () => getAllTenantIdsWithModuleEnabled('eInvoice'), // ARCH-106: modül kapalı firmada çalışmaz
      listError: '🚨 [COMP-602.1] Tenant listesi alınamadı, bu iletim süpürme turu atlandı.',
      error: '🚨 [COMP-602.1] e-İrsaliye iletim süpürmesi başarısız.',
      run: async (tenantId) => {
        const r = await runWithTenant({ tenantId }, () => runDespatchAdviceTransmissionSweepForCurrentTenant());
        if (r.processed > 0) {
          logger.info({ tenantId, ...r }, `📨 [COMP-602.1] e-İrsaliye iletim süpürmesi: ${r.sent} gönderildi, ${r.failed} kalıcı hata, ${r.requeued} yeniden kuyrukta.`);
        }
      }
    }),

    // COMP-602.2 AC: "Gönderilmiş belgelerin durum yoklaması." Aynı desen —
    // düz setInterval, iletim süpürmesiyle AYNI periyot (bağımsız bir dış çağrı
    // türü — send() değil checkStatus() — devre kesiciyi etkilemez/okumaz).
    everyForEachTenant({
      everyMs: MINUTE_MS,
      tenants: () => getAllTenantIdsWithModuleEnabled('eInvoice'), // ARCH-106: modül kapalı firmada çalışmaz
      listError: '🚨 [COMP-602.2] Tenant listesi alınamadı, bu GİB durum yoklama turu atlandı.',
      error: '🚨 [COMP-602.2] GİB durum yoklaması başarısız.',
      run: async (tenantId) => {
        const r = await runWithTenant({ tenantId }, () => runDespatchAdviceStatusPollForCurrentTenant());
        if (r.checked > 0) {
          logger.info({ tenantId, ...r }, `📋 [COMP-602.2] GİB durum yoklaması: ${r.checked} sorgulandı, ${r.finalized} nihai karara ulaştı.`);
        }
      }
    }),

    // COMP-604 AC: "Takılı kalan belgeler için uyarı (örn. 24 saattir yanıt
    // yok)." Eşik zaten 24 saat olduğundan günlük bir tur yeterli — diğer
    // günlük süpürücülerle (FLEET-1407 vb.) AYNI desen.
    everyForEachTenant({
      everyMs: DAY_MS,
      tenants: () => getAllTenantIdsWithModuleEnabled('eInvoice'), // ARCH-106: modül kapalı firmada çalışmaz
      listError: '🚨 [COMP-604] Tenant listesi alınamadı, bu takılı-belge taraması atlandı.',
      error: '🚨 [COMP-604] Takılı-belge taraması başarısız.',
      run: async (tenantId) => {
        const r = await runWithTenant({ tenantId }, () => runDespatchAdviceStuckDetectionForCurrentTenant());
        if (r.stuckCount > 0) {
          logger.warn({ tenantId, ...r }, `🚨 [COMP-604] ${r.stuckCount} e-İrsaliye 24 saatten uzun süredir yanıt bekliyor.`);
        }
      }
    })
  ];
}
