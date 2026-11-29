import { logger } from '../utils/logger';
import { listCompaniesDueForPeriodicArchive, sweepExpiredArchives, touchArchiveLastGenerated } from '../db/adminDb';
import { generateArchiveForTenant } from '../services/tenantArchiveService';
import { runRetentionPurge, purgeColdArchives } from '../services/retentionService';
import { anonymizeExpiredSubjects } from '../services/privacyService';
import { runWithTenant } from '../context/tenantContext';
import { runLicenseExpiryWarningSweep } from '../services/licenseWarningService';
import { runUsageMeteringSweepForPreviousMonth } from '../services/usageMeteringService';
import { DAY_MS, every, type StopJob } from './scheduler';

export function startPlatformJobs(): StopJob[] {
  return [
    // BILL-1702 AC: "süre bitimine 30/15/7 gün kala uyarı." Ticket "NOTIF-1601"
    // (ayrı bildirim servisi) öneriyor — yok; yukarıdakilerle AYNI setInterval.
    // Gün granülaritesinde bir eşik olduğu için günlük bir tur yeterli
    // (mantığın kendisi licenseWarningService.ts'te — `POST
    // /admin/license-expiry-sweep` ile de manuel/anlık tetiklenebilir).
    every(DAY_MS, async () => {
      try {
        const { checked, warned } = await runLicenseExpiryWarningSweep();
        if (warned > 0) {
          logger.info({ checked, warned }, `⏳ [BILL-1702] Lisans süresi uyarı turu tamamlandı (${warned}/${checked} firma uyarıldı).`);
        }
      } catch (err) {
        logger.error({ err }, '🚨 [BILL-1702] Lisans süresi uyarı turu başarısız.');
      }
    }),

    // BILL-1704 AC: "ölçüm boyutlarının dönemsel toplanması." Ticket
    // "TimescaleDB continuous aggregates + BullMQ" öneriyor — yok;
    // yukarıdakilerle AYNI setInterval. Günlük tur her seferinde bir önceki
    // AYI hesaplamaya çalışır — usageMeteringService.ts'in ON CONFLICT DO
    // NOTHING'i sayesinde ay içinde her gün tekrar denemek zararsızdır
    // (yalnızca ayın ilk turunda gerçekten INSERT eder).
    every(DAY_MS, async () => {
      try {
        const { tenantsProcessed, recordsComputed } = await runUsageMeteringSweepForPreviousMonth();
        if (recordsComputed > 0) {
          logger.info({ tenantsProcessed, recordsComputed }, `📊 [BILL-1704] Kullanım ölçümü turu tamamlandı (${recordsComputed}/${tenantsProcessed} firma için yeni kayıt).`);
        }
      } catch (err) {
        logger.error({ err }, '🚨 [BILL-1704] Kullanım ölçümü turu başarısız.');
      }
    }),

    // REP-702 AC: "Periyot seçimi (7/15/30/90 gün)... tetikleyicisi." Ticket
    // BullMQ + @nestjs/schedule öneriyor — yok; yukarıdaki süpürücülerle AYNI
    // düz setInterval. Günlük bir tur: `companies.archive_period_days` ayarlı
    // VE süresi gelmiş (hiç üretilmemiş ya da son üretimden `period_days` gün
    // geçmiş) her firma için şifreli arşivi üretir. Tek bir firmanın hatası
    // (örn. o anki bir DB/Redis sıçraması) diğerlerini durdurmaz — sırayla,
    // her biri kendi try/catch'i içinde.
    every(DAY_MS, async () => {
      let due: Array<{ tenantId: string; periodDays: number }> = [];
      try {
        due = await listCompaniesDueForPeriodicArchive();
      } catch (err) {
        logger.error({ err }, '🚨 [REP-702] Süresi gelen arşiv firmaları listelenemedi, bu tur atlandı.');
        return;
      }
      for (const { tenantId, periodDays } of due) {
        try {
          await runWithTenant({ tenantId }, () => generateArchiveForTenant(tenantId, periodDays as 7 | 15 | 30 | 90, null, 'PERIYODIK'));
          await touchArchiveLastGenerated(tenantId);
          logger.info({ tenantId, periodDays }, '📦 [REP-702] Periyodik arşiv turu: firma için yeni arşiv üretildi.');
        } catch (err) {
          logger.error({ err, tenantId }, '🚨 [REP-702] Periyodik arşiv üretimi başarısız.');
        }
      }
    }),

    // AC ile dolaylı ilgili (ARŞİV depolamasının süresiz büyümemesi) — süresi
    // dolmuş arşivlerin BYTEA içeriğini temizler (bkz. adminDb.ts'teki
    // sweepExpiredArchives yorumu: satırın kendisi/denetim geçmişi kalır,
    // sadece dosya verisi silinir). Günlük yeterli — `expires_at` gün
    // granülaritesinde bir SLA değil, saatlik bir hassasiyet gerektirmiyor.
    every(DAY_MS, async () => {
      try {
        const cleaned = await sweepExpiredArchives();
        if (cleaned > 0) {
          logger.info({ cleaned }, `🧹 [REP-702] Süresi dolmuş arşiv temizliği: ${cleaned} arşivin dosyası temizlendi.`);
        }
      } catch (err) {
        logger.error({ err }, '🚨 [REP-702] Süresi dolmuş arşiv temizliği başarısız.');
      }
    }),

    // ARCH-107 AC: "Her veri sınıfı için saklama süresi yapılandırılabilir" + "Purge öncesi arşiv zorunlu" + "Mali kayıtlar
    // asla silinmez". Ticket BullMQ repeatable job/@nestjs/schedule öneriyor — yok; yukarıdakilerle AYNI düz setInterval.
    // Günlük tur (saklama süreleri gün granülaritesinde); asıl iş retentionService.runRetentionPurge (arşiv+silme aynı
    // transaction'da, parti parti, advisory lock ile tek replikada). Bir sınıfın hatası diğerlerini durdurmaz.
    every(DAY_MS, async () => {
      try {
        const run = await runRetentionPurge();
        if (run.skippedLocked) return;
        for (const r of run.results) {
          if (r.cancelled) logger.error({ ...r }, '🚨 [ARCH-107] Retention purge iptal edildi.');
          else logger.info({ ...r }, `🗄️ [ARCH-107] Retention purge: ${r.dataClass} — ${r.rows} satır arşivlenip silindi.`);
        }
      } catch (err) {
        logger.error({ err }, '🚨 [ARCH-107] Retention purge turu başarısız.');
      }
      // COMP-606: aynı günlük tur — süresi dolan kişisel verilerin anonimleştirilmesi + soğuk arşiv ömrü. Birbirinden ve
      // yukarıdaki purge'ten bağımsız (biri hata verirse diğerleri sürer).
      try {
        for (const r of await anonymizeExpiredSubjects()) {
          logger.info({ ...r }, `🔒 [COMP-606] Süresi dolan kişisel veri: ${r.dataClass} — ${r.anonymized}/${r.candidates} anonimleştirildi${r.failed ? `, ${r.failed} BAŞARISIZ` : ''}.`);
        }
      } catch (err) {
        logger.error({ err }, '🚨 [COMP-606] Kişisel veri anonimleştirme turu başarısız.');
      }
      try {
        for (const r of await purgeColdArchives()) {
          logger.info({ ...r }, `🗄️ [COMP-606] Soğuk arşiv ömrü doldu: ${r.archives} arşiv silindi.`);
        }
      } catch (err) {
        logger.error({ err }, '🚨 [COMP-606] Soğuk arşiv temizliği turu başarısız.');
      }
    })
  ];
}
