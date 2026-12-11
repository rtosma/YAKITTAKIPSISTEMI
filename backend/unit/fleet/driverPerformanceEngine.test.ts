import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PERFORMANCE_SETTINGS,
  calculateActualConsumption,
  calculateConsistencyScore,
  calculateEfficiencyScore,
  calculateExpectedLiters,
  calculateIdleDiscipline,
  calculateIdleWaste,
  calculateSavingsAndBonus,
  evaluateDriverPerformance,
  previousPeriodMonth,
  rankAndBadgeScores,
  resolveDefaultClassBaseline,
  resolveVehicleBaseline
} from '../../src/fleet/driverPerformanceEngine';

describe('driverPerformanceEngine — temel yardımcılar ve baseline çözümleme', () => {
  it('previousPeriodMonth yıl geçişini doğru hesaplar', () => {
    expect(previousPeriodMonth('2026-01')).toBe('2025-12');
    expect(previousPeriodMonth('2026-12')).toBe('2026-11');
    expect(previousPeriodMonth('invalid')).toBe('invalid');
  });

  it('araç sınıfı varsayılan katsayıları doğru döner', () => {
    expect(resolveDefaultClassBaseline('Ekskavatör', 'MOTOR_SAAT').targetConsumption).toBe(18);
    expect(resolveDefaultClassBaseline('Dozer', 'MOTOR_SAAT').idleBurnRateLph).toBe(4.5);
    expect(resolveDefaultClassBaseline('Loder', 'MOTOR_SAAT').targetConsumption).toBe(15);
    expect(resolveDefaultClassBaseline('Vinç', 'MOTOR_SAAT').targetConsumption).toBe(14);
    expect(resolveDefaultClassBaseline('Pikap', 'KM').targetConsumption).toBe(10);
    expect(resolveDefaultClassBaseline('Tır', 'KM').targetConsumption).toBe(34);
    expect(resolveDefaultClassBaseline('Damperli Kamyon', 'KM').targetConsumption).toBe(32);
    expect(resolveDefaultClassBaseline('Bilinmeyen', 'MOTOR_SAAT').targetConsumption).toBe(16);
    expect(resolveDefaultClassBaseline('Bilinmeyen', 'KM').targetConsumption).toBe(28);
  });

  it('resolveVehicleBaseline öncelik sırasını izler (araç > sınıf > beklenti > varsayılan)', () => {
    expect(resolveVehicleBaseline({
      meterType: 'KM',
      vehicleType: 'Kamyon',
      vehicleBaseline: { targetConsumption: 30, idleBurnRateLph: 2.2 },
      classBaseline: { targetConsumption: 33, idleBurnRateLph: 2.6 },
      vehicleExpectation: 35
    }).source).toBe('VEHICLE_BASELINE');

    expect(resolveVehicleBaseline({
      meterType: 'KM',
      vehicleType: 'Kamyon',
      classBaseline: { targetConsumption: 33, idleBurnRateLph: 2.6 },
      vehicleExpectation: 35
    }).source).toBe('CLASS_BASELINE');

    expect(resolveVehicleBaseline({
      meterType: 'KM',
      vehicleType: 'Kamyon',
      vehicleExpectation: 35
    }).source).toBe('VEHICLE_EXPECTATION');

    expect(resolveVehicleBaseline({
      meterType: 'KM',
      vehicleType: 'Kamyon'
    }).source).toBe('SYSTEM_DEFAULT');
  });
});

describe('driverPerformanceEngine — rölanti israfı, verimlilik, istikrar ve prim', () => {
  it('rölanti eşiği (5 dk) altını israf saymaz, üstünü litre ve TL olarak hesaplar', () => {
    expect(calculateIdleWaste(5, 3, 45, 5)).toEqual({ wastedLiters: 0, wastedCostTl: 0, isWaste: false });
    // 30 dk = 0.5 saat × 3 L/saat = 1.5 L × 40 TL = 60 TL
    expect(calculateIdleWaste(30, 3, 40, 5)).toEqual({ wastedLiters: 1.5, wastedCostTl: 60, isWaste: true });
  });

  it('beklenen ve gerçekleşen tüketimi KM ve MOTOR_SAAT için hesaplar', () => {
    expect(calculateExpectedLiters(500, 30, 'KM')).toBe(150);
    expect(calculateExpectedLiters(20, 18, 'MOTOR_SAAT')).toBe(360);
    expect(calculateExpectedLiters(0, 30, 'KM')).toBe(0);
    expect(calculateActualConsumption(135, 500, 'KM')).toBe(27);
    expect(calculateActualConsumption(360, 20, 'MOTOR_SAAT')).toBe(18);
    expect(calculateActualConsumption(100, 0, 'KM')).toBeNull();
  });

  it('verimlilik skoru hedef ve altında 60, %25 aşımda 30, %50+ aşımda 0 verir', () => {
    expect(calculateEfficiencyScore(27, 30).score).toBe(60);
    expect(calculateEfficiencyScore(30, 30).score).toBe(60);
    expect(calculateEfficiencyScore(37.5, 30).score).toBe(30);
    expect(calculateEfficiencyScore(45, 30).score).toBe(0);
    expect(calculateEfficiencyScore(null, 30).score).toBe(30);
  });

  it('rölanti disiplin skoru hem telemetri hem kestirim modunda çalışır', () => {
    const tel = calculateIdleDiscipline({
      meterType: 'MOTOR_SAAT',
      usageAmount: 10,
      actualLiters: 180,
      expectedLiters: 180,
      idleBurnRateLph: 4,
      fuelUnitPriceTl: 45,
      transactionCount: 4,
      anomalyCount: 0,
      telemetryEventCount: 2,
      telemetryIdleMinutes: 60,
      telemetryIdleWasteLiters: 4,
      telemetryIdleWasteCostTl: 180
    });
    expect(tel.source).toBe('TELEMETRY');
    expect(tel.score).toBeGreaterThan(20);
    expect(tel.idleWasteLiters).toBe(4);

    const est = calculateIdleDiscipline({
      meterType: 'KM',
      usageAmount: 1000,
      actualLiters: 360,
      expectedLiters: 300,
      idleBurnRateLph: 2.5,
      fuelUnitPriceTl: 40,
      transactionCount: 5,
      anomalyCount: 1,
      telemetryEventCount: 0,
      telemetryIdleMinutes: 0,
      telemetryIdleWasteLiters: 0,
      telemetryIdleWasteCostTl: 0
    });
    expect(est.source).toBe('ESTIMATED');
    expect(est.idleWasteLiters).toBe(21); // (360-300) * 0.35 = 21 L
    expect(est.idleWasteCostTl).toBe(840);
  });

  it('istikrar skoru düşük sapmada 10, yüksek sapmada 0 verir', () => {
    expect(calculateConsistencyScore([100, 102, 98, 101]).score).toBe(10);
    expect(calculateConsistencyScore([10, 200, 15, 250]).score).toBe(0);
    expect(calculateConsistencyScore([100]).score).toBe(7);
  });

  it('tasarruf ve teşvik primini doğru hesaplar', () => {
    // 300 beklenen - 250 gerçekleşen = 50 L × 40 TL = 2000 TL × %15 = 300 TL
    expect(calculateSavingsAndBonus(250, 300, 40, 15)).toEqual({
      netSavedLiters: 50,
      savedAmountTl: 2000,
      bonusAmountTl: 300
    });
    expect(calculateSavingsAndBonus(320, 300, 40, 15)).toEqual({
      netSavedLiters: 0,
      savedAmountTl: 0,
      bonusAmountTl: 0
    });
  });
});

describe('driverPerformanceEngine — liderlik sıralaması, yetersiz veri ve rozetler', () => {
  it('minimum eşiği geçmeyen şoförü YETERSIZ_VERI olarak ayırır, sıralamayı ve rozetleri üretir', () => {
    const ali = evaluateDriverPerformance({
      driverName: 'Ali Yılmaz',
      siteName: 'Gebze',
      primaryVehiclePlate: '34 ABC 01',
      primaryVehicleType: 'Kamyon',
      meterType: 'KM',
      transactionCount: 5,
      transactionAmounts: [50, 52, 49, 51, 48],
      usageAmount: 1000,
      actualLiters: 250,
      targetConsumption: 30,
      idleBurnRateLph: 2.5,
      fuelUnitPriceTl: 40,
      telemetryIdleMinutes: 0,
      telemetryIdleWasteLiters: 0,
      telemetryIdleWasteCostTl: 0,
      telemetryEventCount: 0,
      anomalyCount: 0
    }, DEFAULT_PERFORMANCE_SETTINGS);

    const veli = evaluateDriverPerformance({
      driverName: 'Veli Kaya',
      siteName: 'Gebze',
      primaryVehiclePlate: '34 ABC 02',
      primaryVehicleType: 'Kamyon',
      meterType: 'KM',
      transactionCount: 1,
      transactionAmounts: [40],
      usageAmount: 20,
      actualLiters: 40,
      targetConsumption: 30,
      idleBurnRateLph: 2.5,
      fuelUnitPriceTl: 40,
      telemetryIdleMinutes: 0,
      telemetryIdleWasteLiters: 0,
      telemetryIdleWasteCostTl: 0,
      telemetryEventCount: 0,
      anomalyCount: 0
    }, DEFAULT_PERFORMANCE_SETTINGS);

    const ranked = rankAndBadgeScores([veli, ali], { 'Ali Yılmaz': 3, 'Veli Kaya': 2 });
    expect(ranked[0].driverName).toBe('Ali Yılmaz');
    expect(ranked[0].status).toBe('SIRALAMADA');
    expect(ranked[0].rank).toBe(1);
    expect(ranked[0].rankChange).toBe(2);
    expect(ranked[0].badges).toContain('TASARRUF_SAMPIYONU');
    expect(ranked[0].badges).toContain('ALTIN_PERFORMANS');
    expect(ranked[0].badges).toContain('YUKSELEN_YILDIZ');
    expect(ranked[0].bonusAmountTl).toBe(300);

    expect(ranked[1].driverName).toBe('Veli Kaya');
    expect(ranked[1].status).toBe('YETERSIZ_VERI');
    expect(ranked[1].rank).toBeNull();
    expect(ranked[1].badges).toEqual([]);
  });
});
