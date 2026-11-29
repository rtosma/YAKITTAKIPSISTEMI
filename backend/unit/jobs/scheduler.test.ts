import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const error = vi.fn();
vi.mock('../../src/utils/logger', () => ({ logger: { error: (...a: unknown[]) => error(...a) } }));
const { every, everyForEachTenant, HOUR_MS } = await import('../../src/jobs/scheduler');

beforeEach(() => { vi.useFakeTimers(); error.mockClear(); });
afterEach(() => { vi.useRealTimers(); });

const sweep = (over: Partial<Parameters<typeof everyForEachTenant>[0]> = {}) => ({
  everyMs: HOUR_MS,
  tenants: async () => ['t1', 't2', 't3'],
  listError: 'liste alınamadı',
  error: 'tenant turu başarısız',
  run: vi.fn(async () => undefined),
  ...over
});

describe('arka plan iş zamanlayıcısı', () => {
  it('every: periyotta çalışır, durdurulunca bir daha çalışmaz', async () => {
    const task = vi.fn(async () => undefined);
    const stop = every(HOUR_MS, task);
    await vi.advanceTimersByTimeAsync(HOUR_MS - 1);
    expect(task).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(task).toHaveBeenCalledTimes(1);
    stop();
    await vi.advanceTimersByTimeAsync(5 * HOUR_MS);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('tenant\'ları SIRAYLA işler (aynı anda iki tenant yok)', async () => {
    let active = 0;
    let maxActive = 0;
    const order: string[] = [];
    const s = sweep({ run: vi.fn(async (t: string) => {
      active++; maxActive = Math.max(maxActive, active);
      await Promise.resolve();
      order.push(t); active--;
    }) });
    const stop = everyForEachTenant(s);
    await vi.advanceTimersByTimeAsync(HOUR_MS);
    expect(order).toEqual(['t1', 't2', 't3']);
    expect(maxActive).toBe(1);
    stop();
  });

  it('bir tenant\'ın hatası diğerlerinin turunu ENGELLEMEZ ve tenantId ile loglanır', async () => {
    const boom = new Error('t2 patladı');
    const s = sweep({ run: vi.fn(async (t: string) => { if (t === 't2') throw boom; }) });
    const stop = everyForEachTenant(s);
    await vi.advanceTimersByTimeAsync(HOUR_MS);
    expect(s.run).toHaveBeenCalledTimes(3);
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith({ err: boom, tenantId: 't2' }, 'tenant turu başarısız');
    stop();
  });

  it('tenant listesi alınamazsa tur atlanır, sonraki tur yine denenir', async () => {
    const tenants = vi.fn().mockRejectedValueOnce(new Error('db')).mockResolvedValue(['t1']);
    const s = sweep({ tenants });
    const stop = everyForEachTenant(s);
    await vi.advanceTimersByTimeAsync(HOUR_MS);
    expect(s.run).not.toHaveBeenCalled();
    expect(error.mock.calls[0][1]).toBe('liste alınamadı');
    await vi.advanceTimersByTimeAsync(HOUR_MS);
    expect(s.run).toHaveBeenCalledWith('t1');
    stop();
  });
});
