import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PERFORMANCE_SETTINGS,
  calculateActualConsumption,
  calculateConsistencyScore,
  calculateEfficiencyScore,
  calculateEfficiencyScoreFromRatio,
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
    expect(resolveDefaultClassBaseline('ekskavator', 'MOTOR_SAAT').targetConsumption).toBe(18);
    expect(resolveDefaultClassBaseline('Dozer', 'MOTOR_SAAT').idleBurnRateLph).toBe(4.5);
    expect(resolveDefaultClassBaseline('Loder', 'MOTOR_SAAT').targetConsumption).toBe(15);
    expect(resolveDefaultClassBaseline('Yükleyici', 'MOTOR_SAAT').targetConsumption).toBe(15);
    expect(resolveDefaultClassBaseline('yukleyici', 'MOTOR_SAAT').targetConsumption).toBe(15);
    expect(resolveDefaultClassBaseline('Vinç', 'MOTOR_SAAT').targetConsumption).toBe(14);
    expect(resolveDefaultClassBaseline('vinc', 'MOTOR_SAAT').targetConsumption).toBe(14);
    expect(resolveDefaultClassBaseline('Pikap', 'KM').targetConsumption).toBe(10);
    expect(resolveDefaultClassBaseline('Binek', 'KM').targetConsumption).toBe(10);
    expect(resolveDefaultClassBaseline('Hafif Ticari', 'KM').targetConsumption).toBe(10);
    expect(resolveDefaultClassBaseline('Tır', 'KM').targetConsumption).toBe(34);
    expect(resolveDefaultClassBaseline('tir', 'KM').targetConsumption).toBe(34);
    expect(resolveDefaultClassBaseline('Çekici', 'KM').targetConsumption).toBe(34);
    expect(resolveDefaultClassBaseline('cekici', 'KM').targetConsumption).toBe(34);
    expect(resolveDefaultClassBaseline('Damperli Kamyon', 'KM').targetConsumption).toBe(32);
    expect(resolveDefaultClassBaseline('Mikser', 'KM').targetConsumption).toBe(32);
    expect(resolveDefaultClassBaseline('Bilinmeyen', 'MOTOR_SAAT').targetConsumption).toBe(16);
    expect(resolveDefaultClassBaseline('Bilinmeyen', 'KM').targetConsumption).toBe(28);
    expect(resolveDefaultClassBaseline(null, 'KM').targetConsumption).toBe(28);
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
    expect(calculateIdleWaste(30, 0, 45)).toEqual({ wastedLiters: 0, wastedCostTl: 0, isWaste: false });
    // 30 dk = 0.5 saat × 3 L/saat = 1.5 L × 40 TL = 60 TL
    expect(calculateIdleWaste(30, 3, 40, 5)).toEqual({ wastedLiters: 1.5, wastedCostTl: 60, isWaste: true });
  });

  it('beklenen ve gerçekleşen tüketimi KM ve MOTOR_SAAT için hesaplar', () => {
    expect(calculateExpectedLiters(500, 30, 'KM')).toBe(150);
    expect(calculateExpectedLiters(20, 18, 'MOTOR_SAAT')).toBe(360);
    expect(calculateExpectedLiters(0, 30, 'KM')).toBe(0);
    expect(calculateExpectedLiters(500, 0, 'KM')).toBe(0);
    expect(calculateActualConsumption(135, 500, 'KM')).toBe(27);
    expect(calculateActualConsumption(360, 20, 'MOTOR_SAAT')).toBe(18);
    expect(calculateActualConsumption(100, 0, 'KM')).toBeNull();
    expect(calculateActualConsumption(-5, 100, 'KM')).toBeNull();
  });

  it('verimlilik skoru hedefte 50, %20+ tasarrufta 60, %25 aşımda 25, %50+ aşımda 0 verir', () => {
    expect(calculateEfficiencyScore(24, 30).score).toBe(60);
    expect(calculateEfficiencyScore(27, 30).score).toBe(55);
    expect(calculateEfficiencyScore(30, 30).score).toBe(50);
    expect(calculateEfficiencyScore(37.5, 30).score).toBe(25);
    expect(calculateEfficiencyScore(45, 30).score).toBe(0);
    expect(calculateEfficiencyScore(null, 30).score).toBe(30);
    expect(calculateEfficiencyScore(25, 0).score).toBe(30);
    expect(calculateEfficiencyScoreFromRatio(null)).toEqual({ score: 30, ratio: null });
    expect(calculateEfficiencyScoreFromRatio(-1)).toEqual({ score: 30, ratio: null });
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

    const telKm = calculateIdleDiscipline({
      meterType: 'KM',
      usageAmount: 400,
      actualLiters: 120,
      expectedLiters: 120,
      idleBurnRateLph: 2.5,
      fuelUnitPriceTl: 45,
      transactionCount: 4,
      anomalyCount: 0,
      telemetryEventCount: 1,
      telemetryIdleMinutes: 30,
      telemetryIdleWasteLiters: 1.25,
      telemetryIdleWasteCostTl: 56.25
    });
    expect(telKm.source).toBe('TELEMETRY');
    expect(telKm.score).toBeGreaterThan(25);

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

    const estZero = calculateIdleDiscipline({
      meterType: 'KM',
      usageAmount: 0,
      actualLiters: 50,
      expectedLiters: 0,
      idleBurnRateLph: 0,
      fuelUnitPriceTl: 40,
      transactionCount: 0,
      anomalyCount: 0,
      telemetryEventCount: 0,
      telemetryIdleMinutes: 0,
      telemetryIdleWasteLiters: 0,
      telemetryIdleWasteCostTl: 0
    });
    expect(estZero.source).toBe('ESTIMATED');
    expect(estZero.idleMinutes).toBe(0);
    expect(estZero.score).toBe(30);
  });

  it('istikrar skoru düşük sapmada 10, orta sapmada ara değer, yüksek sapmada 0 verir', () => {
    expect(calculateConsistencyScore([100, 102, 98, 101]).score).toBe(10);
    const mid = calculateConsistencyScore([50, 100, 150]);
    expect(mid.score).toBeGreaterThan(0);
    expect(mid.score).toBeLessThan(10);
    expect(calculateConsistencyScore([10, 200, 15, 250]).score).toBe(0);
    expect(calculateConsistencyScore([100]).score).toBe(7);
  });

  it('tasarruf, rölanti mahsubu, skor eşiği ve teşvik primini doğru hesaplar', () => {
    // 300 beklenen - 250 gerçekleşen = 50 L × 40 TL = 2000 TL × %15 = 300 TL
    expect(calculateSavingsAndBonus(250, 300, 40, 15)).toEqual({
      grossSavedLiters: 50,
      netSavedLiters: 50,
      savedAmountTl: 2000,
      bonusAmountTl: 300,
      bonusEligible: true
    });
    // Rölanti israfı (10 L) mahsup edilirse net tasarruf = 40 L
    expect(calculateSavingsAndBonus(250, 300, 40, 15, {
      idleWasteLiters: 10,
      deductIdleWaste: true,
      totalScore: 80,
      minBonusScore: 70
    })).toEqual({
      grossSavedLiters: 50,
      netSavedLiters: 40,
      savedAmountTl: 1600,
      bonusAmountTl: 240,
      bonusEligible: true
    });
    // Skor eşiği altında prim ödenmez
    expect(calculateSavingsAndBonus(250, 300, 40, 15, {
      idleWasteLiters: 10,
      deductIdleWaste: false,
      totalScore: 65,
      minBonusScore: 70
    })).toEqual({
      grossSavedLiters: 50,
      netSavedLiters: 50,
      savedAmountTl: 2000,
      bonusAmountTl: 0,
      bonusEligible: false
    });
    expect(calculateSavingsAndBonus(320, 300, 40, 15)).toEqual({
      grossSavedLiters: 0,
      netSavedLiters: 0,
      savedAmountTl: 0,
      bonusAmountTl: 0,
      bonusEligible: true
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

  it('MOTOR_SAAT yetersiz veri, sıfır kullanım ve eşitlik bozma (tie-break) kurallarını uygular', () => {
    const motorInsufficient = evaluateDriverPerformance({
      driverName: 'Zeynep Arslan',
      siteName: 'Gebze',
      primaryVehiclePlate: '34 EKS 01',
      primaryVehicleType: 'Ekskavatör',
      meterType: 'MOTOR_SAAT',
      transactionCount: 1,
      transactionAmounts: [40],
      usageAmount: 0,
      actualLiters: 40,
      targetConsumption: 18,
      idleBurnRateLph: 4,
      fuelUnitPriceTl: 45,
      telemetryIdleMinutes: 0,
      telemetryIdleWasteLiters: 0,
      telemetryIdleWasteCostTl: 0,
      telemetryEventCount: 0,
      anomalyCount: 0
    }, DEFAULT_PERFORMANCE_SETTINGS);

    expect(motorInsufficient.status).toBe('YETERSIZ_VERI');
    expect(motorInsufficient.insufficientReason).toContain('motor-saat');
    expect(motorInsufficient.netSavedLiters).toBe(0);

    const motorInsufficientA = evaluateDriverPerformance({
      driverName: 'Ahmet Demir',
      siteName: 'Gebze',
      primaryVehiclePlate: '34 EKS 02',
      primaryVehicleType: 'Ekskavatör',
      meterType: 'MOTOR_SAAT',
      transactionCount: 1,
      transactionAmounts: [30],
      usageAmount: 2,
      actualLiters: 30,
      targetConsumption: 18,
      idleBurnRateLph: 4,
      fuelUnitPriceTl: 45,
      telemetryIdleMinutes: 0,
      telemetryIdleWasteLiters: 0,
      telemetryIdleWasteCostTl: 0,
      telemetryEventCount: 0,
      anomalyCount: 0
    }, DEFAULT_PERFORMANCE_SETTINGS);

    const baseHigh = {
      siteName: 'Gebze',
      primaryVehiclePlate: '34 KMY 01',
      primaryVehicleType: 'Kamyon',
      meterType: 'KM' as const,
      transactionCount: 4,
      transactionAmounts: [50, 50, 50, 50],
      usageAmount: 1000,
      targetConsumption: 30,
      idleBurnRateLph: 2.5,
      fuelUnitPriceTl: 40,
      telemetryIdleMinutes: 0,
      telemetryIdleWasteLiters: 0,
      telemetryIdleWasteCostTl: 0,
      telemetryEventCount: 0,
      anomalyCount: 0
    };

    const s1 = evaluateDriverPerformance({ ...baseHigh, driverName: 'Burak', actualLiters: 240 }, DEFAULT_PERFORMANCE_SETTINGS);
    const s2 = evaluateDriverPerformance({ ...baseHigh, driverName: 'Can', actualLiters: 260 }, DEFAULT_PERFORMANCE_SETTINGS);
    const s3 = evaluateDriverPerformance({ ...baseHigh, driverName: 'Ayşe', actualLiters: 260 }, DEFAULT_PERFORMANCE_SETTINGS);
    const low = evaluateDriverPerformance({
      ...baseHigh,
      driverName: 'Derya',
      transactionAmounts: [10, 200, 15, 250],
      actualLiters: 450,
      anomalyCount: 3
    }, DEFAULT_PERFORMANCE_SETTINGS);

    const ordered = rankAndBadgeScores([low, s2, s3, s1, motorInsufficient, motorInsufficientA], {});
    // s1 (en yüksek tasarruf), sonra eşit skor+tasarrufta alfabetik (Ayşe < Can), sonra düşük skorlu Derya
    expect(ordered.map((r) => r.driverName)).toEqual(['Burak', 'Ayşe', 'Can', 'Derya', 'Ahmet Demir', 'Zeynep Arslan']);
    expect(ordered[0].previousRank).toBeNull();
    expect(ordered[0].rankChange).toBeNull();
    expect(ordered[3].badges).toEqual([]);
    expect(ordered[4].status).toBe('YETERSIZ_VERI');
    expect(ordered[5].status).toBe('YETERSIZ_VERI');
  });

  it('sayaç okuması olmayan şoförü 3+ ikmali olsa bile YETERSIZ_VERI sayar ve karma/çoklu araç beklenen yakıtını kullanır', () => {
    const noMeter = evaluateDriverPerformance({
      driverName: 'Sayaçsız Şoför',
      siteName: 'Gebze',
      primaryVehiclePlate: '34 KMY 99',
      primaryVehicleType: 'Kamyon',
      meterType: 'KM',
      transactionCount: 6,
      transactionAmounts: [50, 50, 50, 50, 50, 50],
      usageAmount: 0,
      actualLiters: 300,
      targetConsumption: 30,
      idleBurnRateLph: 2.5,
      fuelUnitPriceTl: 40,
      telemetryIdleMinutes: 0,
      telemetryIdleWasteLiters: 0,
      telemetryIdleWasteCostTl: 0,
      telemetryEventCount: 0,
      anomalyCount: 0
    }, DEFAULT_PERFORMANCE_SETTINGS);

    expect(noMeter.status).toBe('YETERSIZ_VERI');
    expect(noMeter.insufficientReason).toContain('sayaç okuması');
    expect(noMeter.bonusAmountTl).toBe(0);
    expect(noMeter.detail.bonusEligible).toBe(false);

    const mixed = evaluateDriverPerformance({
      driverName: 'Karma Araç Şoförü',
      siteName: 'Gebze',
      primaryVehiclePlate: '34 KMY 01',
      primaryVehicleType: 'Kamyon',
      meterType: 'KM',
      transactionCount: 5,
      transactionAmounts: [60, 60, 60, 60, 60],
      usageAmount: 500,
      actualLiters: 300,
      targetConsumption: 30,
      idleBurnRateLph: 2.5,
      fuelUnitPriceTl: 40,
      telemetryIdleMinutes: 0,
      telemetryIdleWasteLiters: 0,
      telemetryIdleWasteCostTl: 0,
      telemetryEventCount: 0,
      anomalyCount: 0,
      precomputedExpectedLiters: 360,
      hasMixedMeterTypes: true
    }, DEFAULT_PERFORMANCE_SETTINGS);

    expect(mixed.status).toBe('SIRALAMADA');
    expect(mixed.expectedLiters).toBe(360);
    expect(mixed.actualConsumption).toBeNull();
    expect(mixed.detail.hasMixedMeterTypes).toBe(true);
    expect(mixed.netSavedLiters).toBe(60);
  });
});
