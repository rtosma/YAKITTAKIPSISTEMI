import type { MeterType } from './meterValidation';

/**
 * Şoför Performans Skoru — saf hesaplama motoru (DB/ağ bağımlılığı yok).
 *
 * Puanlama dağılımı (100 puan):
 *  - Yakıt Verimlilik Skoru : %60 (0–60 puan) — araç/sınıf hedef tüketimine göre normalize
 *  - Rölanti Disiplin Skoru : %30 (0–30 puan) — telemetri idle_events veya sayaç/anomali kestirimi
 *  - Kullanım İstikrar Skoru: %10 (0–10 puan) — tüketim/ikmal dalgalanma tutarlılığı (CV)
 */

export interface DriverScoreSettings {
  incentiveSharePct: number;
  minTransactions: number;
  minUsageKm: number;
  minUsageHours: number;
  idleThresholdMinutes: number;
  defaultFuelPriceTl: number;
}

export const DEFAULT_PERFORMANCE_SETTINGS: DriverScoreSettings = {
  incentiveSharePct: 15,
  minTransactions: 3,
  minUsageKm: 100,
  minUsageHours: 10,
  idleThresholdMinutes: 5,
  defaultFuelPriceTl: 44.5
};

export interface VehicleBaselineSpec {
  targetConsumption: number;
  idleBurnRateLph: number;
  meterType: MeterType;
  source: 'VEHICLE_BASELINE' | 'CLASS_BASELINE' | 'VEHICLE_EXPECTATION' | 'SYSTEM_DEFAULT';
}

export type DriverBadgeCode =
  | 'TASARRUF_SAMPIYONU'
  | 'ALTIN_PERFORMANS'
  | 'ROLANTI_DISIPLINI'
  | 'ISTIKRAR_LIDERI'
  | 'YUKSELEN_YILDIZ';

export interface DriverPerformanceInput {
  driverName: string;
  siteName: string | null;
  primaryVehiclePlate: string | null;
  primaryVehicleType: string | null;
  meterType: MeterType;
  transactionCount: number;
  transactionAmounts: number[];
  usageAmount: number;
  actualLiters: number;
  targetConsumption: number;
  idleBurnRateLph: number;
  fuelUnitPriceTl: number;
  /** idle_events tablosundan gelen toplam rölanti süresi (dakika). */
  telemetryIdleMinutes: number;
  telemetryIdleWasteLiters: number;
  telemetryIdleWasteCostTl: number;
  telemetryEventCount: number;
  /** Anomali bayrak sayısı (mesai dışı + kısa aralık mükerrer). */
  anomalyCount: number;
}

export interface ComputedDriverScore {
  driverName: string;
  siteName: string | null;
  primaryVehiclePlate: string | null;
  primaryVehicleType: string | null;
  meterType: MeterType;
  status: 'SIRALAMADA' | 'YETERSIZ_VERI';
  insufficientReason: string | null;
  transactionCount: number;
  usageAmount: number;
  actualLiters: number;
  expectedLiters: number;
  actualConsumption: number | null;
  targetConsumption: number;
  efficiencyScore: number;
  idleScore: number;
  consistencyScore: number;
  totalScore: number;
  rank: number | null;
  previousRank: number | null;
  rankChange: number | null;
  idleDataSource: 'TELEMETRY' | 'ESTIMATED';
  idleMinutes: number;
  idleWasteLiters: number;
  idleWasteCostTl: number;
  netSavedLiters: number;
  savedAmountTl: number;
  incentiveSharePct: number;
  bonusAmountTl: number;
  fuelUnitPriceTl: number;
  badges: DriverBadgeCode[];
  detail: {
    consumptionRatio: number | null;
    coefficientOfVariation: number | null;
    anomalyCount: number;
    telemetryEventCount: number;
    idleBurnRateLph: number;
  };
}

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function previousPeriodMonth(periodMonth: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(periodMonth);
  if (!m) return periodMonth;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month === 1) return `${year - 1}-12`;
  return `${year}-${String(month - 1).padStart(2, '0')}`;
}

export function resolveDefaultClassBaseline(vehicleType: string | null | undefined, meterType: MeterType): { targetConsumption: number; idleBurnRateLph: number } {
  const t = (vehicleType || '').toLocaleLowerCase('tr-TR');
  if (t.includes('ekskavatör') || t.includes('ekskavator')) return { targetConsumption: 18, idleBurnRateLph: 4.0 };
  if (t.includes('dozer')) return { targetConsumption: 22, idleBurnRateLph: 4.5 };
  if (t.includes('loder') || t.includes('yükleyici') || t.includes('yukleyici')) return { targetConsumption: 15, idleBurnRateLph: 3.5 };
  if (t.includes('vinç') || t.includes('vinc')) return { targetConsumption: 14, idleBurnRateLph: 3.0 };
  if (t.includes('pikap') || t.includes('binek') || t.includes('hafif')) return { targetConsumption: 10, idleBurnRateLph: 1.0 };
  if (t.includes('tır') || t.includes('tir') || t.includes('çekici') || t.includes('cekici')) return { targetConsumption: 34, idleBurnRateLph: 2.8 };
  if (t.includes('kamyon') || t.includes('damper') || t.includes('mikser')) return { targetConsumption: 32, idleBurnRateLph: 2.5 };
  return meterType === 'MOTOR_SAAT'
    ? { targetConsumption: 16, idleBurnRateLph: 3.5 }
    : { targetConsumption: 28, idleBurnRateLph: 2.5 };
}

export function resolveVehicleBaseline(params: {
  meterType: MeterType;
  vehicleType: string | null | undefined;
  vehicleBaseline?: { targetConsumption: number; idleBurnRateLph: number } | null;
  classBaseline?: { targetConsumption: number; idleBurnRateLph: number } | null;
  vehicleExpectation?: number | null;
}): VehicleBaselineSpec {
  if (params.vehicleBaseline && params.vehicleBaseline.targetConsumption > 0) {
    return {
      targetConsumption: params.vehicleBaseline.targetConsumption,
      idleBurnRateLph: params.vehicleBaseline.idleBurnRateLph,
      meterType: params.meterType,
      source: 'VEHICLE_BASELINE'
    };
  }
  if (params.classBaseline && params.classBaseline.targetConsumption > 0) {
    return {
      targetConsumption: params.classBaseline.targetConsumption,
      idleBurnRateLph: params.classBaseline.idleBurnRateLph,
      meterType: params.meterType,
      source: 'CLASS_BASELINE'
    };
  }
  const defaults = resolveDefaultClassBaseline(params.vehicleType, params.meterType);
  if (params.vehicleExpectation && params.vehicleExpectation > 0) {
    return {
      targetConsumption: params.vehicleExpectation,
      idleBurnRateLph: defaults.idleBurnRateLph,
      meterType: params.meterType,
      source: 'VEHICLE_EXPECTATION'
    };
  }
  return {
    targetConsumption: defaults.targetConsumption,
    idleBurnRateLph: defaults.idleBurnRateLph,
    meterType: params.meterType,
    source: 'SYSTEM_DEFAULT'
  };
}

export function calculateIdleWaste(
  durationMinutes: number,
  idleBurnRateLph: number,
  fuelUnitPriceTl: number,
  thresholdMinutes = DEFAULT_PERFORMANCE_SETTINGS.idleThresholdMinutes
): { wastedLiters: number; wastedCostTl: number; isWaste: boolean } {
  if (durationMinutes <= thresholdMinutes || idleBurnRateLph <= 0) {
    return { wastedLiters: 0, wastedCostTl: 0, isWaste: false };
  }
  const wastedLiters = round2((durationMinutes / 60) * idleBurnRateLph);
  const wastedCostTl = round2(wastedLiters * Math.max(0, fuelUnitPriceTl));
  return { wastedLiters, wastedCostTl, isWaste: true };
}

export function calculateExpectedLiters(usageAmount: number, targetConsumption: number, meterType: MeterType): number {
  if (usageAmount <= 0 || targetConsumption <= 0) return 0;
  return meterType === 'MOTOR_SAAT'
    ? round2(usageAmount * targetConsumption)
    : round2((usageAmount / 100) * targetConsumption);
}

export function calculateActualConsumption(actualLiters: number, usageAmount: number, meterType: MeterType): number | null {
  if (usageAmount <= 0 || actualLiters < 0) return null;
  return meterType === 'MOTOR_SAAT'
    ? round2(actualLiters / usageAmount)
    : round2((actualLiters / usageAmount) * 100);
}

/** Yakıt Verimlilik Skoru (0–60 puan). Hedef ve altı tam 60 puan; %50 aşım 0 puan. */
export function calculateEfficiencyScore(actualConsumption: number | null, targetConsumption: number): { score: number; ratio: number | null } {
  if (actualConsumption === null || targetConsumption <= 0) {
    return { score: 30, ratio: null };
  }
  const ratio = actualConsumption / targetConsumption;
  if (ratio <= 1) {
    return { score: 60, ratio: round2(ratio) };
  }
  const penaltyFraction = clamp((ratio - 1) / 0.5, 0, 1);
  return { score: round2(60 * (1 - penaltyFraction)), ratio: round2(ratio) };
}

/** Rölanti Disiplin Skoru (0–30 puan) + telemetri yoksa sayaç/anomali tabanlı kestirim. */
export function calculateIdleDiscipline(params: {
  meterType: MeterType;
  usageAmount: number;
  actualLiters: number;
  expectedLiters: number;
  idleBurnRateLph: number;
  fuelUnitPriceTl: number;
  transactionCount: number;
  anomalyCount: number;
  telemetryEventCount: number;
  telemetryIdleMinutes: number;
  telemetryIdleWasteLiters: number;
  telemetryIdleWasteCostTl: number;
}): {
  score: number;
  source: 'TELEMETRY' | 'ESTIMATED';
  idleMinutes: number;
  idleWasteLiters: number;
  idleWasteCostTl: number;
} {
  if (params.telemetryEventCount > 0) {
    // Çalışma süresi tahmini: MOTOR_SAAT ise doğrudan dakika, KM ise ort. 40 km/s kabulü
    const estimatedWorkMinutes = params.meterType === 'MOTOR_SAAT'
      ? Math.max(params.usageAmount * 60, params.telemetryIdleMinutes, 60)
      : Math.max((params.usageAmount / 40) * 60, params.telemetryIdleMinutes, 60);
    const idleRatio = params.telemetryIdleMinutes / estimatedWorkMinutes;
    const score = round2(30 * (1 - clamp(idleRatio / 0.35, 0, 1)));
    return {
      score,
      source: 'TELEMETRY',
      idleMinutes: round2(params.telemetryIdleMinutes),
      idleWasteLiters: round2(params.telemetryIdleWasteLiters),
      idleWasteCostTl: round2(params.telemetryIdleWasteCostTl)
    };
  }

  // Kestirim modu: hedef üstü aşırı yakıt + mesai dışı/mükerrer anomali oranı
  const excessLiters = Math.max(0, params.actualLiters - params.expectedLiters);
  const excessRatio = params.expectedLiters > 0 ? excessLiters / params.expectedLiters : 0;
  const anomalyRatio = params.transactionCount > 0 ? params.anomalyCount / params.transactionCount : 0;
  const inefficiencyIndex = clamp(excessRatio * 0.7 + anomalyRatio * 0.6, 0, 1);
  const score = round2(30 * (1 - inefficiencyIndex));

  // Aşırı yakıtın %35'i rölanti kaynaklı israf olarak kestirilir (yalnızca hedef aşımında)
  const estimatedWasteLiters = round2(excessLiters * 0.35);
  const estimatedIdleMinutes = params.idleBurnRateLph > 0
    ? round2((estimatedWasteLiters / params.idleBurnRateLph) * 60)
    : 0;
  const estimatedWasteCostTl = round2(estimatedWasteLiters * Math.max(0, params.fuelUnitPriceTl));

  return {
    score,
    source: 'ESTIMATED',
    idleMinutes: estimatedIdleMinutes,
    idleWasteLiters: estimatedWasteLiters,
    idleWasteCostTl: estimatedWasteCostTl
  };
}

/** Kullanım İstikrar Skoru (0–10 puan). Varyasyon katsayısı ≤ 0.15 tam puan, ≥ 0.75 sıfır. */
export function calculateConsistencyScore(amounts: number[]): { score: number; cv: number | null } {
  const valid = amounts.filter((v) => Number.isFinite(v) && v > 0);
  if (valid.length < 2) {
    return { score: 7, cv: null };
  }
  const mean = valid.reduce((acc, v) => acc + v, 0) / valid.length;
  if (mean <= 0) return { score: 7, cv: null };
  const variance = valid.reduce((acc, v) => acc + (v - mean) ** 2, 0) / valid.length;
  const cv = Math.sqrt(variance) / mean;
  if (cv <= 0.15) return { score: 10, cv: round2(cv) };
  if (cv >= 0.75) return { score: 0, cv: round2(cv) };
  const normalized = (cv - 0.15) / (0.75 - 0.15);
  return { score: round2(10 * (1 - normalized)), cv: round2(cv) };
}

/** Net Tasarruf (Lt), Tasarruf Tutarı (₺) ve Teşvik Primi (₺). */
export function calculateSavingsAndBonus(
  actualLiters: number,
  expectedLiters: number,
  fuelUnitPriceTl: number,
  incentiveSharePct: number
): { netSavedLiters: number; savedAmountTl: number; bonusAmountTl: number } {
  const netSavedLiters = round2(Math.max(0, expectedLiters - actualLiters));
  const savedAmountTl = round2(netSavedLiters * Math.max(0, fuelUnitPriceTl));
  const share = clamp(incentiveSharePct, 0, 100);
  const bonusAmountTl = round2(savedAmountTl * (share / 100));
  return { netSavedLiters, savedAmountTl, bonusAmountTl };
}

export function evaluateDriverPerformance(
  input: DriverPerformanceInput,
  settings: DriverScoreSettings
): ComputedDriverScore {
  const minUsage = input.meterType === 'MOTOR_SAAT' ? settings.minUsageHours : settings.minUsageKm;
  const hasEnoughTx = input.transactionCount >= settings.minTransactions;
  const hasEnoughUsage = input.usageAmount >= minUsage;

  let status: 'SIRALAMADA' | 'YETERSIZ_VERI' = 'SIRALAMADA';
  let insufficientReason: string | null = null;
  if (!hasEnoughTx && !hasEnoughUsage) {
    status = 'YETERSIZ_VERI';
    insufficientReason = `En az ${settings.minTransactions} ikmal veya ${minUsage} ${input.meterType === 'MOTOR_SAAT' ? 'motor-saat' : 'km'} gerekli`;
  }

  const expectedLiters = input.usageAmount > 0
    ? calculateExpectedLiters(input.usageAmount, input.targetConsumption, input.meterType)
    : round2(input.actualLiters);
  const actualConsumption = calculateActualConsumption(input.actualLiters, input.usageAmount, input.meterType);

  const eff = calculateEfficiencyScore(actualConsumption, input.targetConsumption);
  const idle = calculateIdleDiscipline({
    meterType: input.meterType,
    usageAmount: input.usageAmount,
    actualLiters: input.actualLiters,
    expectedLiters,
    idleBurnRateLph: input.idleBurnRateLph,
    fuelUnitPriceTl: input.fuelUnitPriceTl,
    transactionCount: input.transactionCount,
    anomalyCount: input.anomalyCount,
    telemetryEventCount: input.telemetryEventCount,
    telemetryIdleMinutes: input.telemetryIdleMinutes,
    telemetryIdleWasteLiters: input.telemetryIdleWasteLiters,
    telemetryIdleWasteCostTl: input.telemetryIdleWasteCostTl
  });
  const cons = calculateConsistencyScore(input.transactionAmounts);
  const totalScore = round2(clamp(eff.score + idle.score + cons.score, 0, 100));

  const savings = input.usageAmount > 0
    ? calculateSavingsAndBonus(input.actualLiters, expectedLiters, input.fuelUnitPriceTl, settings.incentiveSharePct)
    : { netSavedLiters: 0, savedAmountTl: 0, bonusAmountTl: 0 };

  return {
    driverName: input.driverName,
    siteName: input.siteName,
    primaryVehiclePlate: input.primaryVehiclePlate,
    primaryVehicleType: input.primaryVehicleType,
    meterType: input.meterType,
    status,
    insufficientReason,
    transactionCount: input.transactionCount,
    usageAmount: round2(input.usageAmount),
    actualLiters: round2(input.actualLiters),
    expectedLiters,
    actualConsumption,
    targetConsumption: round2(input.targetConsumption),
    efficiencyScore: eff.score,
    idleScore: idle.score,
    consistencyScore: cons.score,
    totalScore,
    rank: null,
    previousRank: null,
    rankChange: null,
    idleDataSource: idle.source,
    idleMinutes: idle.idleMinutes,
    idleWasteLiters: idle.idleWasteLiters,
    idleWasteCostTl: idle.idleWasteCostTl,
    netSavedLiters: savings.netSavedLiters,
    savedAmountTl: savings.savedAmountTl,
    incentiveSharePct: settings.incentiveSharePct,
    bonusAmountTl: savings.bonusAmountTl,
    fuelUnitPriceTl: round2(input.fuelUnitPriceTl),
    badges: [],
    detail: {
      consumptionRatio: eff.ratio,
      coefficientOfVariation: cons.cv,
      anomalyCount: input.anomalyCount,
      telemetryEventCount: input.telemetryEventCount,
      idleBurnRateLph: input.idleBurnRateLph
    }
  };
}

export function rankAndBadgeScores(
  scores: ComputedDriverScore[],
  previousRanks: Record<string, number>
): ComputedDriverScore[] {
  const ranked = scores
    .filter((s) => s.status === 'SIRALAMADA')
    .sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.netSavedLiters !== a.netSavedLiters) return b.netSavedLiters - a.netSavedLiters;
      return a.driverName.localeCompare(b.driverName, 'tr');
    })
    .map((s, idx) => {
      const rank = idx + 1;
      const previousRank = previousRanks[s.driverName] ?? null;
      const rankChange = previousRank !== null ? previousRank - rank : null;
      const badges: DriverBadgeCode[] = [];
      if (rank === 1 && s.netSavedLiters > 0) badges.push('TASARRUF_SAMPIYONU');
      if (s.totalScore >= 90) badges.push('ALTIN_PERFORMANS');
      if (s.idleScore >= 27) badges.push('ROLANTI_DISIPLINI');
      if (s.consistencyScore >= 9) badges.push('ISTIKRAR_LIDERI');
      if (rankChange !== null && rankChange >= 2) badges.push('YUKSELEN_YILDIZ');
      return { ...s, rank, previousRank, rankChange, badges };
    });

  const insufficient = scores
    .filter((s) => s.status === 'YETERSIZ_VERI')
    .sort((a, b) => a.driverName.localeCompare(b.driverName, 'tr'))
    .map((s) => ({
      ...s,
      rank: null,
      previousRank: previousRanks[s.driverName] ?? null,
      rankChange: null,
      badges: [] as DriverBadgeCode[]
    }));

  return [...ranked, ...insufficient];
}
