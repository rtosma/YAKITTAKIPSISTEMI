import { z } from 'zod';

const periodMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Dönem YYYY-MM biçiminde olmalıdır.');

export const driverPerformanceLeaderboardQuerySchema = z.object({
  periodMonth: periodMonthSchema.optional(),
  siteName: z.string().trim().min(1).max(128).optional()
});

export const computeDriverPerformanceBodySchema = z.object({
  periodMonth: periodMonthSchema,
  siteName: z.string().trim().min(1).max(128).optional()
});

export const updateDriverScoreSettingsBodySchema = z.object({
  incentiveSharePct: z.coerce.number().min(0).max(100).optional(),
  minTransactions: z.coerce.number().int().min(1).max(500).optional(),
  minUsageKm: z.coerce.number().min(0).max(100000).optional(),
  minUsageHours: z.coerce.number().min(0).max(10000).optional(),
  idleThresholdMinutes: z.coerce.number().int().min(1).max(240).optional(),
  defaultFuelPriceTl: z.coerce.number().positive().max(1000).optional(),
  minBonusScore: z.coerce.number().min(0).max(100).optional(),
  deductIdleWasteFromSavings: z.boolean().optional(),
  idleAlarmMinutesThreshold: z.coerce.number().int().min(5).max(1440).optional()
});

export const upsertVehicleBaselineBodySchema = z.object({
  vehicleId: z.string().trim().min(1).max(64).nullable().optional(),
  vehiclePlate: z.string().trim().min(1).max(32).nullable().optional(),
  vehicleType: z.string().trim().min(1).max(64),
  meterType: z.enum(['KM', 'MOTOR_SAAT']).default('KM'),
  targetConsumption: z.coerce.number().positive().max(500),
  idleBurnRateLph: z.coerce.number().min(0).max(100).default(2.5)
});

export const listIdleEventsQuerySchema = z.object({
  periodMonth: periodMonthSchema.optional(),
  driverName: z.string().trim().min(1).max(128).optional(),
  siteName: z.string().trim().min(1).max(128).optional()
});

export const createIdleEventBodySchema = z.object({
  driverName: z.string().trim().min(2).max(128),
  vehiclePlate: z.string().trim().min(2).max(32),
  siteName: z.string().trim().min(1).max(128).nullable().optional(),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime(),
  durationMinutes: z.coerce.number().positive().max(1440).optional(),
  source: z.enum(['TELEMETRY', 'MANUAL']).default('MANUAL'),
  note: z.string().trim().max(500).nullable().optional()
}).refine(
  (v) => v.durationMinutes !== undefined || new Date(v.endedAt).getTime() > new Date(v.startedAt).getTime(),
  { message: 'Bitiş zamanı başlangıç zamanından büyük olmalıdır.', path: ['endedAt'] }
);

export const idParamSchema = z.object({
  id: z.string().trim().min(1).max(64)
});

export const periodMonthParamSchema = z.object({
  periodMonth: periodMonthSchema
});

export const driverNameParamSchema = z.object({
  driverName: z.string().trim().min(1).max(128)
});

export const driverPerformanceHistoryQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(24).default(12)
});

export const updatePerformancePeriodStatusBodySchema = z.object({
  status: z.enum(['TASLAK', 'ONAYLANDI', 'ODENDI']),
  note: z.string().trim().max(500).nullable().optional()
});
