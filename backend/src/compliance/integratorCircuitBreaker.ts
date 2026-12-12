import { redisPool } from '../db/redisPool';

// ============================================================================
// COMP-602.2 (#128): GLOBAL ENTEGRATÖR DEVRE KESİCİ (CIRCUIT BREAKER)
// ============================================================================
//
// AC: "5 ardışık hatadan sonra devre açılmalı."
// Devre kesici, TÜM belgeler/tenant'lar arasında PAYLAŞILAN entegratör
// sağlığını izler (Redis'te GLOBAL tek anahtar — entegratör tek bir dış
// servistir, tenant'a özgü değildir). Tenant DB katmanı yerine compliance/
// altında tutulur ki `db/admin/businessMetrics.ts` tenant barrel'ına
// uzanmadan doğrudan okuyabilsin.

export const CIRCUIT_FAILURE_THRESHOLD = 5;
// Devre açıldıktan sonra yarı-açık (TEK deneme) izni için bekleme süresi.
export const CIRCUIT_HALF_OPEN_AFTER_MS = 60_000;
export const CIRCUIT_STATE_KEY = 'despatch:integrator:circuit';

export type CircuitBreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface DespatchIntegratorCircuitStatus {
  state: CircuitBreakerState;
  consecutiveFailures: number;
  openedAt: string | null;
  nextRetryAt: string | null;
}

const CIRCUIT_CLOSED_DEFAULT: DespatchIntegratorCircuitStatus = {
  state: 'CLOSED',
  consecutiveFailures: 0,
  openedAt: null,
  nextRetryAt: null
};

/**
 * Saf durum geçiş fonksiyonu (Redis'siz birim test edilebilir).
 * Başarı sayacı sıfırlar ve devreyi CLOSED yapar; başarısızlık sayacı artırır,
 * eşiğe ulaşınca veya HALF_OPEN'daki tek deneme başarısız olunca devreyi açar.
 */
export function computeNextCircuitState(
  current: DespatchIntegratorCircuitStatus,
  success: boolean,
  now: Date = new Date()
): DespatchIntegratorCircuitStatus {
  if (success) {
    return { ...CIRCUIT_CLOSED_DEFAULT };
  }
  const consecutiveFailures = current.consecutiveFailures + 1;
  if (current.state === 'HALF_OPEN' || consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD) {
    return {
      state: 'OPEN',
      consecutiveFailures,
      openedAt: current.openedAt ?? now.toISOString(),
      nextRetryAt: new Date(now.getTime() + CIRCUIT_HALF_OPEN_AFTER_MS).toISOString()
    };
  }
  return { ...current, consecutiveFailures };
}

export async function readCircuitBreaker(): Promise<DespatchIntegratorCircuitStatus> {
  const raw = await redisPool.client.get(CIRCUIT_STATE_KEY);
  return raw ? JSON.parse(raw) : { ...CIRCUIT_CLOSED_DEFAULT };
}

export async function writeCircuitBreaker(s: DespatchIntegratorCircuitStatus): Promise<void> {
  await redisPool.client.set(CIRCUIT_STATE_KEY, JSON.stringify(s));
}

/** AC: "panelde görünür uyarı" — frontend bu uçla devrenin o an açık olup olmadığını gösterebilir. */
export async function getDespatchIntegratorCircuitStatus(): Promise<DespatchIntegratorCircuitStatus> {
  return readCircuitBreaker();
}

/**
 * Her GERÇEK entegratör çağrısından (send) sonra çağrılır — başarı sayacı
 * sıfırlar (CLOSED); başarısızlık sayacı artırır, eşiğe ulaşınca (veya
 * HALF_OPEN'daki tek deneme başarısız olunca) devreyi açar.
 */
export async function recordIntegratorOutcome(success: boolean): Promise<DespatchIntegratorCircuitStatus> {
  const current = await readCircuitBreaker();
  const next = computeNextCircuitState(current, success);
  await writeCircuitBreaker(next);
  return next;
}
