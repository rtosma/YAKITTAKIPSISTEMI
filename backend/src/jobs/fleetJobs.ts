import { logger } from '../utils/logger';
import { getAllTenantIdsWithModuleEnabled } from '../db/adminDb';
import { runWithTenant } from '../context/tenantContext';
import {
  runMaintenanceReminderSweepForCurrentTenant,
  runFleetComplianceSweepForCurrentTenant,
  runDriverBehaviorScoreSweepForCurrentTenant,
  runDriverPerformanceSweepForCurrentTenant
} from '../db/tenantDb';
import { DAY_MS, everyForEachTenant, type StopJob } from './scheduler';

export function startFleetJobs(): StopJob[] {
  return [
    // FLEET-1407 AC: "yaklaşan bakımlar için hatırlatma sistemi." Ticket
    // NOTIF-1601 öneriyor — yok; yukarıdaki süpürücülerle AYNI setInterval.
    // Günlük bir tur, tarih/sayaç eşiğine yaklaşan/geçen araçlar için AI-507
    // birleşik alarm sistemine (MAINTENANCE_DUE) düşer.
    everyForEachTenant({
      everyMs: DAY_MS,
      tenants: () => getAllTenantIdsWithModuleEnabled('maintenanceTrack'), // ARCH-106: modül kapalı firmada çalışmaz
      listError: '🚨 [FLEET-1407] Tenant listesi alınamadı, bu bakım hatırlatma turu atlandı.',
      error: '🚨 [FLEET-1407] Bakım hatırlatma taraması başarısız.',
      run: async (tenantId) => {
        const r = await runWithTenant({ tenantId }, () => runMaintenanceReminderSweepForCurrentTenant());
        if (r.alarmsRaised > 0) {
          logger.info({ tenantId, ...r }, `🔧 [FLEET-1407] Bakım hatırlatma taraması: ${r.alarmsRaised} yeni/tekrarlanan alarm.`);
        }
      }
    }),

    // FLEET-1408 AC: "30/15/7 gün kala uyarı, geciken KRİTİK gösterilmeli."
    // Ticket NestJS + @nestjs/schedule + NOTIF-1601 öneriyor — yukarıdaki
    // süpürücülerle AYNI desen: günlük tur, muayene/egzoz/sigorta + lastik
    // durumunu tarar, AI-507'ye (COMPLIANCE_DEADLINE/TIRE_REPLACEMENT_DUE) akıtır.
    everyForEachTenant({
      everyMs: DAY_MS,
      tenants: () => getAllTenantIdsWithModuleEnabled('maintenanceTrack'), // ARCH-106: modül kapalı firmada çalışmaz
      listError: '🚨 [FLEET-1408] Tenant listesi alınamadı, bu uygunluk turu atlandı.',
      error: '🚨 [FLEET-1408] Uygunluk taraması başarısız.',
      run: async (tenantId) => {
        const r = await runWithTenant({ tenantId }, () => runFleetComplianceSweepForCurrentTenant());
        if (r.alarmsRaised > 0) {
          logger.info({ tenantId, ...r }, `📋 [FLEET-1408] Uygunluk taraması: ${r.alarmsRaised} yeni/tekrarlanan alarm.`);
        }
      }
    }),

    // AI-506 AC: "skor geçmişi tutulmalı." Bu süpürücü fonksiyonu
    // (runDriverBehaviorScoreSweepForCurrentTenant) tenantDb.ts'te önceden
    // yazılmıştı ama BURADA hiç kayıt edilmemişti (yalnızca manuel POST
    // /drivers/behavior-scores/compute ile tetiklenebiliyordu) — IOT-308
    // taraması eklenirken fark edilip düzeltildi. Diğer günlük süpürücülerle
    // AYNI desen.
    everyForEachTenant({
      everyMs: DAY_MS,
      tenants: () => getAllTenantIdsWithModuleEnabled('driverScore'), // ARCH-106: modül kapalı firmada çalışmaz
      listError: '🚨 [AI-506] Tenant listesi alınamadı, bu şoför skoru turu atlandı.',
      error: '🚨 [AI-506] Şoför davranış skoru taraması başarısız.',
      run: async (tenantId) => {
        const r = await runWithTenant({ tenantId }, () => runDriverBehaviorScoreSweepForCurrentTenant());
        if (r.alarmsRaised > 0) {
          logger.info({ tenantId, ...r }, `🚗 [AI-506] Şoför davranış skoru taraması: ${r.alarmsRaised} yeni/tekrarlanan alarm.`);
        }
      }
    }),

    // Şoför Performans Skoru: aylık liderlik tablosu ve rölanti israfı taraması
    everyForEachTenant({
      everyMs: DAY_MS,
      tenants: () => getAllTenantIdsWithModuleEnabled('driverScore'), // ARCH-106: modül kapalı firmada çalışmaz
      listError: '🚨 [PERF] Tenant listesi alınamadı, bu şoför performans skoru turu atlandı.',
      error: '🚨 [PERF] Şoför performans skoru taraması başarısız.',
      run: async (tenantId) => {
        const r = await runWithTenant({ tenantId }, () => runDriverPerformanceSweepForCurrentTenant());
        if (r.alarmsRaised > 0 || r.rankedDrivers > 0) {
          logger.info({ tenantId, ...r }, `🏆 [PERF] Şoför performans skoru taraması tamamlandı.`);
        }
      }
    })
  ];
}
