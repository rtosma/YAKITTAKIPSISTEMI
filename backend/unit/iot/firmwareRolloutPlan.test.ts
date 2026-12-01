import { describe, expect, it } from 'vitest';
import { nextRolloutStep, type RolloutDeviceStatus, type RolloutPlanInput } from '../../src/iot/firmwareRolloutPlan';

const ids = (n: number, from = 1) => Array.from({ length: n }, (_, i) => `d${String(from + i).padStart(3, '0')}`);
const dev = (stagePct: number, status: RolloutDeviceStatus, n = 1) => Array.from({ length: n }, () => ({ stagePct, status }));
const plan = (p: Partial<RolloutPlanInput>) =>
  nextRolloutStep({ targetCount: 100, thresholdPct: 20, devices: [], eligible: [], busy: new Set(), ...p });

describe('kademeli firmware dağıtımı', () => {
  it('ilk aşama hedefin %10\'u, en az bir cihaz', () => {
    expect(plan({ eligible: ids(100) })).toEqual({ kind: 'DISPATCH', stagePct: 10, deviceIds: ids(10), skippedBusyDeviceIds: [] });
    expect(plan({ targetCount: 3, eligible: ids(3) })).toMatchObject({ kind: 'DISPATCH', stagePct: 10, deviceIds: ['d001'] });
    expect(plan({ targetCount: 11, eligible: ids(11) })).toMatchObject({ deviceIds: ids(2) });
  });

  it('ACK yetmez: kurulum sonucu gelmeden sonraki aşamaya geçilmez', () => {
    expect(plan({ devices: dev(10, 'KURULUYOR', 10), eligible: ids(90) })).toEqual({ kind: 'WAIT', pending: 10 });
    expect(plan({ devices: [...dev(10, 'BAŞARILI', 9), ...dev(10, 'GÖNDERILDI')], eligible: ids(90) })).toEqual({ kind: 'WAIT', pending: 1 });
    expect(plan({ devices: dev(10, 'BAŞARILI', 10), eligible: ids(90) })).toMatchObject({ kind: 'DISPATCH', stagePct: 50, deviceIds: ids(40) });
  });

  it('%50 doğrulanınca kalanların hepsi (sonradan eklenenler dahil), o da doğrulanınca biter', () => {
    const half = [...dev(10, 'BAŞARILI', 10), ...dev(50, 'BAŞARILI', 40)];
    expect(plan({ devices: half, eligible: ids(55) })).toMatchObject({ kind: 'DISPATCH', stagePct: 100, deviceIds: ids(55) });
    expect(plan({ devices: [...half, ...dev(100, 'KURULUYOR', 55)] })).toEqual({ kind: 'WAIT', pending: 55 });
    expect(plan({ devices: [...half, ...dev(100, 'BAŞARILI', 55)] })).toEqual({ kind: 'COMPLETE' });
  });

  it('küçük filoda aşamalar cihaz cihaz ilerler', () => {
    const t = { targetCount: 3 };
    expect(plan({ ...t, devices: dev(10, 'BAŞARILI'), eligible: ids(2, 2) })).toMatchObject({ stagePct: 50, deviceIds: ['d002'] });
    expect(plan({ ...t, devices: [...dev(10, 'BAŞARILI'), ...dev(50, 'BAŞARILI')], eligible: ['d003'] })).toMatchObject({ stagePct: 100, deviceIds: ['d003'] });
    // Tek cihaz: %10 = %100; bitince TAMAMLANDI.
    expect(plan({ targetCount: 1, eligible: ['d001'] })).toMatchObject({ kind: 'DISPATCH', stagePct: 10 });
    expect(plan({ targetCount: 1, devices: dev(10, 'BAŞARILI') })).toEqual({ kind: 'COMPLETE' });
  });

  it('eşik aşılır aşılmaz durur — kalanlar beklenmez; geri alma da başarısızlıktır', () => {
    expect(plan({ devices: [...dev(10, 'GERİ_ALINDI', 2), ...dev(10, 'BAŞARISIZ'), ...dev(10, 'KURULUYOR', 7)], eligible: ids(90) }))
      .toEqual({ kind: 'HALT', stagePct: 10, failureRatePct: 30 });
    // Eşikte (tam %20) sürer.
    expect(plan({ devices: [...dev(10, 'BAŞARISIZ', 2), ...dev(10, 'BAŞARILI', 8)], eligible: ids(90) })).toMatchObject({ kind: 'DISPATCH', stagePct: 50 });
    expect(plan({ devices: [...dev(10, 'BAŞARISIZ', 2), ...dev(10, 'KURULUYOR', 8)], eligible: ids(90) })).toMatchObject({ kind: 'WAIT' });
    expect(plan({ thresholdPct: 0, devices: [...dev(10, 'BAŞARISIZ'), ...dev(10, 'BAŞARILI', 9)], eligible: ids(90) })).toMatchObject({ kind: 'HALT' });
  });

  it('önceki aşamadan geç gelen geri alma da durdurur; son aşamadaki başarısızlık TAMAMLANDI sayılmaz', () => {
    expect(plan({ devices: [...dev(10, 'GERİ_ALINDI', 3), ...dev(10, 'BAŞARILI', 7), ...dev(50, 'KURULUYOR', 40)], eligible: ids(50) }))
      .toEqual({ kind: 'HALT', stagePct: 10, failureRatePct: 30 });
    expect(plan({ devices: [...dev(10, 'BAŞARILI', 10), ...dev(50, 'BAŞARILI', 40), ...dev(100, 'BAŞARISIZ', 11), ...dev(100, 'BAŞARILI', 39)] }))
      .toMatchObject({ kind: 'HALT', stagePct: 100, failureRatePct: 22 });
  });

  it('ikmal yapan cihaz atlanır ama aşama atlanmaz', () => {
    const busy = new Set(['d001', 'd002']);
    expect(plan({ targetCount: 20, eligible: ids(20), busy })).toEqual({ kind: 'DISPATCH', stagePct: 10, deviceIds: ['d003', 'd004'], skippedBusyDeviceIds: ['d001', 'd002'] });
    // İki yerden biri boş kalırsa aşama, doğrulandıktan sonra tamamlanır.
    const three = new Set(ids(19));
    expect(plan({ targetCount: 20, eligible: ids(20), busy: three })).toMatchObject({ stagePct: 10, deviceIds: ['d020'] });
    expect(plan({ targetCount: 20, devices: dev(10, 'BAŞARILI'), eligible: ids(19), busy: new Set() })).toMatchObject({ stagePct: 10, deviceIds: ['d001'] });
    // Hepsi meşgul: beklenir, büyük aşamaya geçilmez.
    expect(plan({ targetCount: 2, eligible: ids(2), busy: new Set(ids(2)) })).toEqual({ kind: 'DEFER', stagePct: 10, skippedBusyDeviceIds: ['d001'] });
    expect(plan({ targetCount: 2, devices: dev(10, 'BAŞARILI'), eligible: ['d002'], busy: new Set(['d002']) })).toMatchObject({ kind: 'DEFER', stagePct: 100 });
  });

  it('uygun cihaz kalmadıysa biter', () => {
    expect(plan({ devices: dev(10, 'BAŞARILI', 10) })).toEqual({ kind: 'COMPLETE' });
    expect(plan({})).toEqual({ kind: 'COMPLETE' });
  });
});
