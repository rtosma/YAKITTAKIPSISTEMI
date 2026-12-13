import { beforeEach, describe, expect, it, vi } from 'vitest';

const kv = new Map<string, string>();
vi.mock('../../src/db/redisPool', () => ({
  redisPool: {
    client: {
      get: vi.fn(async (key: string) => kv.get(key) ?? null),
      set: vi.fn(async (key: string, val: string) => {
        kv.set(key, val);
        return 'OK';
      })
    }
  }
}));

import {
  CIRCUIT_FAILURE_THRESHOLD,
  CIRCUIT_HALF_OPEN_AFTER_MS,
  CIRCUIT_STATE_KEY,
  computeNextCircuitState,
  getDespatchIntegratorCircuitStatus,
  recordIntegratorOutcome,
  writeCircuitBreaker,
  type DespatchIntegratorCircuitStatus
} from '../../src/compliance/integratorCircuitBreaker';

describe('integratorCircuitBreaker', () => {
  beforeEach(() => {
    kv.clear();
  });

  it('ardışık başarısızlıklar eşiğe (5) ulaşana kadar CLOSED kalır, 5. hatada OPEN olur', () => {
    const t0 = new Date('2026-12-12T00:00:00.000Z');
    let state: DespatchIntegratorCircuitStatus = {
      state: 'CLOSED',
      consecutiveFailures: 0,
      openedAt: null,
      nextRetryAt: null
    };

    for (let i = 1; i < CIRCUIT_FAILURE_THRESHOLD; i++) {
      state = computeNextCircuitState(state, false, t0);
      expect(state.state).toBe('CLOSED');
      expect(state.consecutiveFailures).toBe(i);
      expect(state.openedAt).toBeNull();
    }

    state = computeNextCircuitState(state, false, t0);
    expect(state.state).toBe('OPEN');
    expect(state.consecutiveFailures).toBe(CIRCUIT_FAILURE_THRESHOLD);
    expect(state.openedAt).toBe(t0.toISOString());
    expect(state.nextRetryAt).toBe(new Date(t0.getTime() + CIRCUIT_HALF_OPEN_AFTER_MS).toISOString());
  });

  it('HALF_OPEN durumunda tek hata devreyi tekrar OPEN yapar ve ilk openedAt değerini korur', () => {
    const firstOpened = '2026-12-12T00:00:00.000Z';
    const retryTime = new Date('2026-12-12T00:01:05.000Z');
    const halfOpen: DespatchIntegratorCircuitStatus = {
      state: 'HALF_OPEN',
      consecutiveFailures: 5,
      openedAt: firstOpened,
      nextRetryAt: '2026-12-12T00:01:00.000Z'
    };

    const next = computeNextCircuitState(halfOpen, false, retryTime);
    expect(next.state).toBe('OPEN');
    expect(next.consecutiveFailures).toBe(6);
    expect(next.openedAt).toBe(firstOpened);
    expect(next.nextRetryAt).toBe(new Date(retryTime.getTime() + CIRCUIT_HALF_OPEN_AFTER_MS).toISOString());
  });

  it('başarılı çağrı devreyi CLOSED durumuna ve 0 hataya sıfırlar', () => {
    const open: DespatchIntegratorCircuitStatus = {
      state: 'HALF_OPEN',
      consecutiveFailures: 5,
      openedAt: '2026-12-12T00:00:00.000Z',
      nextRetryAt: '2026-12-12T00:01:00.000Z'
    };

    expect(computeNextCircuitState(open, true)).toEqual({
      state: 'CLOSED',
      consecutiveFailures: 0,
      openedAt: null,
      nextRetryAt: null
    });
  });

  it('Redis üzerinden varsayılan okuma, kayıt ve outcome güncellemesi çalışır', async () => {
    expect(await getDespatchIntegratorCircuitStatus()).toEqual({
      state: 'CLOSED',
      consecutiveFailures: 0,
      openedAt: null,
      nextRetryAt: null
    });

    for (let i = 0; i < CIRCUIT_FAILURE_THRESHOLD; i++) {
      await recordIntegratorOutcome(false);
    }
    const opened = await getDespatchIntegratorCircuitStatus();
    expect(opened.state).toBe('OPEN');
    expect(opened.consecutiveFailures).toBe(CIRCUIT_FAILURE_THRESHOLD);
    expect(kv.has(CIRCUIT_STATE_KEY)).toBe(true);

    await writeCircuitBreaker({ ...opened, state: 'HALF_OPEN' });
    const recovered = await recordIntegratorOutcome(true);
    expect(recovered.state).toBe('CLOSED');
    expect(recovered.consecutiveFailures).toBe(0);
  });
});
