import { logger } from '../utils/logger';
import { getAllTenantIds, getAllTenantIdsWithModuleEnabled } from '../db/adminDb';
import { runWithTenant } from '../context/tenantContext';
import {
  resetDueQuotasForCurrentTenant,
  runDailyStockReconciliationForCurrentTenant,
  runInventoryCriticalStockSweepForCurrentTenant,
  runTankStockAlertSweepForCurrentTenant
} from '../db/tenantDb';
import { DAY_MS, HOUR_MS, everyForEachTenant, type StopJob } from './scheduler';

export function startFuelJobs(): StopJob[] {
  return [
    // FUEL-402.1: kota dönemleri (GÜNLÜK/HAFTALIK/AYLIK) süresi dolunca otomatik
    // sıfırlanmalı, devir politikası uygulanmalı ve kapanan dönem uzlaşma için
    // fuel_quota_history'ye arşivlenmeli. Ticket "@nestjs/schedule cron"
    // öneriyor — bu kod tabanında yok; yukarıdaki süpürücülerle AYNI düz
    // setInterval deseni. Dönem sınırları Europe/Istanbul (sabit UTC+3) olduğu
    // için saatlik bir tur, gün/hafta/ay dönüşlerini en fazla ~1 saat gecikmeyle
    // yakalamak için fazlasıyla yeterli (kalan-kota sorgusu zaten CANLI hesaplar,
    // sweep yalnızca arşiv + devir satırını yazar).
    everyForEachTenant({
      everyMs: HOUR_MS,
      tenants: () => getAllTenantIds(),
      listError: '🚨 [FUEL-402.1] Tenant listesi alınamadı, bu kota sıfırlama turu atlandı.',
      error: '🚨 [FUEL-402.1] Kota dönemi sıfırlaması başarısız.',
      run: async (tenantId) => {
        const { reset, expired } = await runWithTenant({ tenantId }, () => resetDueQuotasForCurrentTenant());
        if (reset > 0 || expired > 0) {
          logger.info({ tenantId, reset, expired }, `♻️ [FUEL-402.1] Dönemi dolan kotalar işlendi (sıfırlanan: ${reset}, süresi biten: ${expired}).`);
        }
      }
    }),

    // FUEL-409 AC: "Günlük mutabakat otomatik hesaplanıp kaydedilmelidir."
    // Ticket "BullMQ repeatable job" öneriyor — yok; yukarıdaki süpürücülerle
    // AYNI düz setInterval. Her tenant'ın her tankı için son 24 saatlik rolling
    // teorik/fiziksel stok mutabakatı; fiziksel = tankın o anki
    // current_level_liters'ı (gerçek kurulumda sensör anlık görüntüsü). Tolerans
    // aşımı stock_reconciliations'a MUTABAKAT_ALARMI + audit_logs olarak düşer.
    everyForEachTenant({
      everyMs: DAY_MS,
      tenants: () => getAllTenantIds(),
      listError: '🚨 [FUEL-409] Tenant listesi alınamadı, bu günlük mutabakat turu atlandı.',
      error: '🚨 [FUEL-409] Günlük stok mutabakatı başarısız.',
      run: async (tenantId) => {
        const { tanksProcessed, alarms } = await runWithTenant({ tenantId }, () => runDailyStockReconciliationForCurrentTenant());
        if (tanksProcessed > 0) {
          logger.info({ tenantId, tanksProcessed, alarms }, `📊 [FUEL-409] Günlük stok mutabakatı tamamlandı (${tanksProcessed} tank, ${alarms} alarm).`);
        }
      }
    }),

    // INV-1506 AC: "kritik stok uyarıları üretilmeli." Ticket NestJS +
    // NOTIF-1601 öneriyor — yukarıdakilerle AYNI setInterval. Kritik eşik bir
    // hareket OLMADAN da (yalnızca eşik düşürülerek) aşılabileceği için
    // hareket-anındaki anlık kontrolün YANINDA günlük bir yeniden-tarama.
    everyForEachTenant({
      everyMs: DAY_MS,
      tenants: () => getAllTenantIdsWithModuleEnabled('smartWarehouse'), // ARCH-106: modül kapalı firmada çalışmaz
      listError: '🚨 [INV-1506] Tenant listesi alınamadı, bu kritik stok turu atlandı.',
      error: '🚨 [INV-1506] Kritik stok taraması başarısız.',
      run: async (tenantId) => {
        const r = await runWithTenant({ tenantId }, () => runInventoryCriticalStockSweepForCurrentTenant());
        if (r.alarmsRaised > 0) {
          logger.info({ tenantId, ...r }, `📦 [INV-1506] Kritik stok taraması: ${r.alarmsRaised} yeni/tekrarlanan alarm.`);
        }
      }
    }),

    // INV-1504 AC: "eşik altına düşen VEYA tahmini bitişe X gün kala tanklar
    // için sipariş uyarısı üretilmelidir." Ticket NestJS + BullMQ repeatable
    // job + NOTIF-1601 öneriyor — INV-1506'daki AYNI desen: düz setInterval,
    // AI-507 alarm sistemi tek bildirim kanalı (alarm_key dedupe zaten "günde
    // birden fazla uyarı" AC'sini doğal olarak sağlıyor).
    everyForEachTenant({
      everyMs: DAY_MS,
      tenants: () => getAllTenantIds(),
      listError: '🚨 [INV-1504] Tenant listesi alınamadı, bu stok tahmini turu atlandı.',
      error: '🚨 [INV-1504] Tank stok tahmini taraması başarısız.',
      run: async (tenantId) => {
        const r = await runWithTenant({ tenantId }, () => runTankStockAlertSweepForCurrentTenant());
        if (r.alarmsRaised > 0) {
          logger.info({ tenantId, ...r }, `⛽ [INV-1504] Tank stok tahmini taraması: ${r.alarmsRaised} yeni/tekrarlanan alarm.`);
        }
      }
    })
  ];
}
