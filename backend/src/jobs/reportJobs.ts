import { logger } from '../utils/logger';
import { getAllTenantIds } from '../db/adminDb';
import { runWithTenant } from '../context/tenantContext';
import { runReportScheduleSweepForCurrentTenant } from '../services/reportScheduleService';
import { runMonthlyManagementReportSweepForCurrentTenant } from '../services/monthlyManagementReportService';
import { HOUR_MS, everyForEachTenant, type StopJob } from './scheduler';

export function startReportJobs(): StopJob[] {
  return [
    // REP-705 AC: "Zamanlanan rapor belirlenen periyotta üretilip
    // gönderilmelidir." Ticket BullMQ repeatable job öneriyor — yukarıdaki
    // süpürücülerle AYNI düz setInterval. Saatlik tur yeterli: zamanlamalar
    // Europe/Istanbul (sabit UTC+3) saat granülaritesinde tanımlı (bkz.
    // reportScheduleService.ts), bu yüzden en fazla ~1 saat gecikmeyle yakalanır.
    everyForEachTenant({
      everyMs: HOUR_MS,
      tenants: () => getAllTenantIds(),
      listError: '🚨 [REP-705] Tenant listesi alınamadı, bu tur atlandı.',
      error: '🚨 [REP-705] Zamanlanmış rapor süpürmesi başarısız.',
      run: async (tenantId) => {
        const r = await runWithTenant({ tenantId }, () => runReportScheduleSweepForCurrentTenant());
        if (r.processed > 0) {
          logger.info({ tenantId, ...r }, `📊 [REP-705] Zamanlanmış rapor turu: ${r.sent} gönderildi, ${r.failed} başarısız, ${r.skippedEmpty} boş rapor atlandı.`);
        }
      }
    }),

    // REP-724 AC: "Aylık özet otomatik üretilip gönderilmelidir." Yukarıdakilerle AYNI düz saatlik setInterval (BullMQ yok). Her ayın 1'inde
    // 08:00'dan (Europe/Istanbul sabit UTC+3) itibaren bir önceki ayın raporu üretilir + e-postalanır; UNIQUE(tenant, ay) ve teslim izi
    // sayesinde sonraki turlar yeni rapor/çift e-posta üretmez, yalnızca başarısız/eksik alıcılara yeniden dener (bkz. monthlyManagementReportService.ts).
    everyForEachTenant({
      everyMs: HOUR_MS,
      tenants: () => getAllTenantIds(),
      listError: '🚨 [REP-724] Tenant listesi alınamadı, bu tur atlandı.',
      error: '🚨 [REP-724] Aylık yönetim raporu süpürmesi başarısız.',
      run: async (tenantId) => {
        const r = await runWithTenant({ tenantId }, () => runMonthlyManagementReportSweepForCurrentTenant());
        if (r.generated || r.delivery) {
          logger.info({ tenantId, month: r.month, generated: r.generated, delivery: r.delivery }, '📈 [REP-724] Aylık yönetim raporu turu.');
        }
      }
    })
  ];
}
