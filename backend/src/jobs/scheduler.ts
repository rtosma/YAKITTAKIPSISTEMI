import { logger } from '../utils/logger';

export const SECOND_MS = 1000;
export const MINUTE_MS = 60 * SECOND_MS;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export type StopJob = () => void;

/** Düz setInterval (bu kod tabanında BullMQ/cron yok). Görev kendi hatasını yakalamalıdır. */
export function every(ms: number, task: () => Promise<void>): StopJob {
  const timer = setInterval(task, ms);
  return () => clearInterval(timer);
}

export interface TenantSweep {
  everyMs: number;
  /** Bu turda işlenecek tenant'lar (ARCH-106: modül kapısı olanlar yalnızca açık firmaları döner). */
  tenants: () => Promise<string[]>;
  /** Tenant listesi alınamazsa loglanır ve tur atlanır. */
  listError: string;
  run: (tenantId: string) => Promise<void>;
  /** Tek bir tenant'ın hatası — DİĞER tenant'ların turunu ENGELLEMEZ. */
  error: string;
}

/** Tenant'ları SIRAYLA (aynı anda değil) süpürür. */
export function everyForEachTenant(sweep: TenantSweep): StopJob {
  return every(sweep.everyMs, async () => {
    let tenantIds: string[] = [];
    try {
      tenantIds = await sweep.tenants();
    } catch (err) {
      logger.error({ err }, sweep.listError);
      return;
    }
    for (const tenantId of tenantIds) {
      try {
        await sweep.run(tenantId);
      } catch (err) {
        logger.error({ err, tenantId }, sweep.error);
      }
    }
  });
}
