import { generateId } from '../../../utils/id';
import { writeAuditLog } from '../../../utils/auditLog';
import { withTenant } from '../../withTenant';
import { resolveMeterType } from '../../../fleet/meterValidation';
import {
  DEFAULT_PERFORMANCE_SETTINGS,
  calculateIdleWaste,
  evaluateDriverPerformance,
  previousPeriodMonth,
  rankAndBadgeScores,
  resolveVehicleBaseline,
  round2,
  type ComputedDriverScore,
  type DriverScoreSettings
} from '../../../fleet/driverPerformanceEngine';
import { computeVehicleConsumptionWindow } from './fuelConsumption';

export interface VehicleBaselineRecord {
  id: string;
  tenant_id: string;
  vehicle_id: string | null;
  vehicle_plate: string | null;
  vehicle_type: string;
  meter_type: string;
  target_consumption: number;
  idle_burn_rate_lph: number;
  updated_by: string | null;
  updated_at: string;
}

export interface IdleEventRecord {
  id: string;
  tenant_id: string;
  driver_name: string;
  vehicle_id: string | null;
  vehicle_plate: string;
  site_name: string | null;
  started_at: string;
  ended_at: string;
  duration_minutes: number;
  idle_burn_rate_lph: number;
  wasted_liters: number;
  wasted_cost_tl: number;
  source: 'TELEMETRY' | 'MANUAL';
  note: string | null;
  created_at: string;
}

export interface DriverMonthlyScoreRow {
  id: string;
  tenant_id: string;
  period_month: string;
  driver_name: string;
  site_name: string | null;
  primary_vehicle_plate: string | null;
  primary_vehicle_type: string | null;
  meter_type: string;
  status: 'SIRALAMADA' | 'YETERSIZ_VERI';
  insufficient_reason: string | null;
  transaction_count: number;
  usage_amount: number;
  actual_liters: number;
  expected_liters: number;
  actual_consumption: number | null;
  target_consumption: number | null;
  efficiency_score: number;
  idle_score: number;
  consistency_score: number;
  total_score: number;
  rank: number | null;
  previous_rank: number | null;
  rank_change: number | null;
  idle_data_source: 'TELEMETRY' | 'ESTIMATED';
  idle_minutes: number;
  idle_waste_liters: number;
  idle_waste_cost_tl: number;
  net_saved_liters: number;
  saved_amount_tl: number;
  incentive_share_pct: number;
  bonus_amount_tl: number;
  fuel_unit_price_tl: number;
  badges: string[];
  detail: Record<string, unknown> | null;
  computed_at: string;
}

export interface DriverPerformanceLeaderboardResponse {
  periodMonth: string;
  settings: DriverScoreSettings;
  summary: {
    rankedDrivers: number;
    insufficientDataDrivers: number;
    averageScore: number;
    totalSavedLiters: number;
    totalSavedAmountTl: number;
    totalBonusAmountTl: number;
    totalIdleWasteLiters: number;
    totalIdleWasteCostTl: number;
  };
  ranked: DriverMonthlyScoreRow[];
  insufficientData: DriverMonthlyScoreRow[];
}

function monthBoundsUtc(periodMonth: string): { start: Date; end: Date } {
  const [yStr, mStr] = periodMonth.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(y, m, 1, 0, 0, 0, 0));
  return { start, end };
}

function mapSettingsRow(row: Record<string, unknown> | undefined): DriverScoreSettings {
  if (!row) return { ...DEFAULT_PERFORMANCE_SETTINGS };
  return {
    incentiveSharePct: Number(row.incentive_share_pct ?? DEFAULT_PERFORMANCE_SETTINGS.incentiveSharePct),
    minTransactions: Number(row.min_transactions ?? DEFAULT_PERFORMANCE_SETTINGS.minTransactions),
    minUsageKm: Number(row.min_usage_km ?? DEFAULT_PERFORMANCE_SETTINGS.minUsageKm),
    minUsageHours: Number(row.min_usage_hours ?? DEFAULT_PERFORMANCE_SETTINGS.minUsageHours),
    idleThresholdMinutes: Number(row.idle_threshold_minutes ?? DEFAULT_PERFORMANCE_SETTINGS.idleThresholdMinutes),
    defaultFuelPriceTl: Number(row.default_fuel_price_tl ?? DEFAULT_PERFORMANCE_SETTINGS.defaultFuelPriceTl)
  };
}

function mapMonthlyRow(r: Record<string, unknown>): DriverMonthlyScoreRow {
  return {
    id: String(r.id),
    tenant_id: String(r.tenant_id),
    period_month: String(r.period_month),
    driver_name: String(r.driver_name),
    site_name: r.site_name ? String(r.site_name) : null,
    primary_vehicle_plate: r.primary_vehicle_plate ? String(r.primary_vehicle_plate) : null,
    primary_vehicle_type: r.primary_vehicle_type ? String(r.primary_vehicle_type) : null,
    meter_type: String(r.meter_type || 'KM'),
    status: (r.status === 'YETERSIZ_VERI' ? 'YETERSIZ_VERI' : 'SIRALAMADA'),
    insufficient_reason: r.insufficient_reason ? String(r.insufficient_reason) : null,
    transaction_count: Number(r.transaction_count ?? 0),
    usage_amount: Number(r.usage_amount ?? 0),
    actual_liters: Number(r.actual_liters ?? 0),
    expected_liters: Number(r.expected_liters ?? 0),
    actual_consumption: r.actual_consumption !== null && r.actual_consumption !== undefined ? Number(r.actual_consumption) : null,
    target_consumption: r.target_consumption !== null && r.target_consumption !== undefined ? Number(r.target_consumption) : null,
    efficiency_score: Number(r.efficiency_score ?? 0),
    idle_score: Number(r.idle_score ?? 0),
    consistency_score: Number(r.consistency_score ?? 0),
    total_score: Number(r.total_score ?? 0),
    rank: r.rank !== null && r.rank !== undefined ? Number(r.rank) : null,
    previous_rank: r.previous_rank !== null && r.previous_rank !== undefined ? Number(r.previous_rank) : null,
    rank_change: r.rank_change !== null && r.rank_change !== undefined ? Number(r.rank_change) : null,
    idle_data_source: r.idle_data_source === 'TELEMETRY' ? 'TELEMETRY' : 'ESTIMATED',
    idle_minutes: Number(r.idle_minutes ?? 0),
    idle_waste_liters: Number(r.idle_waste_liters ?? 0),
    idle_waste_cost_tl: Number(r.idle_waste_cost_tl ?? 0),
    net_saved_liters: Number(r.net_saved_liters ?? 0),
    saved_amount_tl: Number(r.saved_amount_tl ?? 0),
    incentive_share_pct: Number(r.incentive_share_pct ?? 15),
    bonus_amount_tl: Number(r.bonus_amount_tl ?? 0),
    fuel_unit_price_tl: Number(r.fuel_unit_price_tl ?? DEFAULT_PERFORMANCE_SETTINGS.defaultFuelPriceTl),
    badges: Array.isArray(r.badges) ? (r.badges as string[]) : [],
    detail: (r.detail && typeof r.detail === 'object') ? (r.detail as Record<string, unknown>) : null,
    computed_at: String(r.computed_at)
  };
}

function buildSummary(rows: DriverMonthlyScoreRow[]): DriverPerformanceLeaderboardResponse['summary'] {
  const ranked = rows.filter((r) => r.status === 'SIRALAMADA');
  const insufficient = rows.filter((r) => r.status === 'YETERSIZ_VERI');
  const averageScore = ranked.length > 0
    ? round2(ranked.reduce((acc, r) => acc + r.total_score, 0) / ranked.length)
    : 0;
  return {
    rankedDrivers: ranked.length,
    insufficientDataDrivers: insufficient.length,
    averageScore,
    totalSavedLiters: round2(rows.reduce((acc, r) => acc + r.net_saved_liters, 0)),
    totalSavedAmountTl: round2(rows.reduce((acc, r) => acc + r.saved_amount_tl, 0)),
    totalBonusAmountTl: round2(rows.reduce((acc, r) => acc + r.bonus_amount_tl, 0)),
    totalIdleWasteLiters: round2(rows.reduce((acc, r) => acc + r.idle_waste_liters, 0)),
    totalIdleWasteCostTl: round2(rows.reduce((acc, r) => acc + r.idle_waste_cost_tl, 0))
  };
}

export async function getDriverScoreSettings(): Promise<DriverScoreSettings> {
  return withTenant(async (client, tenantId) => {
    const res = await client.query('SELECT * FROM driver_score_settings WHERE tenant_id = $1', [tenantId]);
    return mapSettingsRow(res.rows[0]);
  });
}

export async function upsertDriverScoreSettings(
  input: Partial<DriverScoreSettings>,
  actorUserId: string
): Promise<DriverScoreSettings> {
  return withTenant(async (client, tenantId) => {
    const current = mapSettingsRow(
      (await client.query('SELECT * FROM driver_score_settings WHERE tenant_id = $1', [tenantId])).rows[0]
    );
    const next: DriverScoreSettings = {
      incentiveSharePct: input.incentiveSharePct ?? current.incentiveSharePct,
      minTransactions: input.minTransactions ?? current.minTransactions,
      minUsageKm: input.minUsageKm ?? current.minUsageKm,
      minUsageHours: input.minUsageHours ?? current.minUsageHours,
      idleThresholdMinutes: input.idleThresholdMinutes ?? current.idleThresholdMinutes,
      defaultFuelPriceTl: input.defaultFuelPriceTl ?? current.defaultFuelPriceTl
    };
    await client.query(
      `INSERT INTO driver_score_settings (
         tenant_id, incentive_share_pct, min_transactions, min_usage_km,
         min_usage_hours, idle_threshold_minutes, default_fuel_price_tl, updated_by, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)
       ON CONFLICT (tenant_id) DO UPDATE SET
         incentive_share_pct = EXCLUDED.incentive_share_pct,
         min_transactions = EXCLUDED.min_transactions,
         min_usage_km = EXCLUDED.min_usage_km,
         min_usage_hours = EXCLUDED.min_usage_hours,
         idle_threshold_minutes = EXCLUDED.idle_threshold_minutes,
         default_fuel_price_tl = EXCLUDED.default_fuel_price_tl,
         updated_by = EXCLUDED.updated_by,
         updated_at = CURRENT_TIMESTAMP`,
      [
        tenantId,
        next.incentiveSharePct,
        next.minTransactions,
        next.minUsageKm,
        next.minUsageHours,
        next.idleThresholdMinutes,
        next.defaultFuelPriceTl,
        actorUserId
      ]
    );
    await writeAuditLog(client, {
      tenantId,
      userId: actorUserId,
      action: 'DRIVER_SCORE_SETTINGS_UPDATED',
      resourceType: 'driver_score_settings',
      resourceId: tenantId,
      details: next as unknown as Record<string, unknown>
    });
    return next;
  });
}

export async function listVehicleBaselines(): Promise<VehicleBaselineRecord[]> {
  return withTenant(async (client) => {
    const res = await client.query(
      `SELECT * FROM vehicle_baselines ORDER BY vehicle_plate NULLS LAST, vehicle_type ASC`
    );
    return res.rows.map((r) => ({
      id: r.id,
      tenant_id: r.tenant_id,
      vehicle_id: r.vehicle_id,
      vehicle_plate: r.vehicle_plate,
      vehicle_type: r.vehicle_type,
      meter_type: r.meter_type,
      target_consumption: Number(r.target_consumption),
      idle_burn_rate_lph: Number(r.idle_burn_rate_lph),
      updated_by: r.updated_by,
      updated_at: String(r.updated_at)
    }));
  });
}

export async function upsertVehicleBaseline(
  input: {
    vehicleId?: string | null;
    vehiclePlate?: string | null;
    vehicleType: string;
    meterType: 'KM' | 'MOTOR_SAAT';
    targetConsumption: number;
    idleBurnRateLph: number;
  },
  actorUserId: string
): Promise<VehicleBaselineRecord> {
  return withTenant(async (client, tenantId) => {
    const id = generateId('vbl');
    let existingId: string | null = null;
    if (input.vehicleId) {
      const ex = await client.query(
        'SELECT id FROM vehicle_baselines WHERE tenant_id = $1 AND vehicle_id = $2',
        [tenantId, input.vehicleId]
      );
      existingId = ex.rows[0]?.id ?? null;
    } else {
      const ex = await client.query(
        'SELECT id FROM vehicle_baselines WHERE tenant_id = $1 AND vehicle_id IS NULL AND vehicle_type = $2',
        [tenantId, input.vehicleType]
      );
      existingId = ex.rows[0]?.id ?? null;
    }

    let row: Record<string, unknown>;
    if (existingId) {
      const upd = await client.query(
        `UPDATE vehicle_baselines
            SET vehicle_plate = $2,
                vehicle_type = $3,
                meter_type = $4,
                target_consumption = $5,
                idle_burn_rate_lph = $6,
                updated_by = $7,
                updated_at = CURRENT_TIMESTAMP
          WHERE id = $1
          RETURNING *`,
        [
          existingId,
          input.vehiclePlate ?? null,
          input.vehicleType,
          input.meterType,
          input.targetConsumption,
          input.idleBurnRateLph,
          actorUserId
        ]
      );
      row = upd.rows[0];
    } else {
      const ins = await client.query(
        `INSERT INTO vehicle_baselines (
           id, tenant_id, vehicle_id, vehicle_plate, vehicle_type, meter_type,
           target_consumption, idle_burn_rate_lph, updated_by
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          id,
          tenantId,
          input.vehicleId ?? null,
          input.vehiclePlate ?? null,
          input.vehicleType,
          input.meterType,
          input.targetConsumption,
          input.idleBurnRateLph,
          actorUserId
        ]
      );
      row = ins.rows[0];
    }

    return {
      id: String(row.id),
      tenant_id: String(row.tenant_id),
      vehicle_id: row.vehicle_id ? String(row.vehicle_id) : null,
      vehicle_plate: row.vehicle_plate ? String(row.vehicle_plate) : null,
      vehicle_type: String(row.vehicle_type),
      meter_type: String(row.meter_type),
      target_consumption: Number(row.target_consumption),
      idle_burn_rate_lph: Number(row.idle_burn_rate_lph),
      updated_by: row.updated_by ? String(row.updated_by) : null,
      updated_at: String(row.updated_at)
    };
  });
}

export async function listIdleEvents(opts: { periodMonth?: string; driverName?: string; siteName?: string }): Promise<IdleEventRecord[]> {
  return withTenant(async (client) => {
    const params: unknown[] = [];
    const clauses: string[] = [];
    if (opts.periodMonth) {
      const { start, end } = monthBoundsUtc(opts.periodMonth);
      params.push(start.toISOString(), end.toISOString());
      clauses.push(`started_at >= $${params.length - 1} AND started_at < $${params.length}`);
    }
    if (opts.driverName) {
      params.push(opts.driverName);
      clauses.push(`driver_name = $${params.length}`);
    }
    if (opts.siteName) {
      params.push(opts.siteName);
      clauses.push(`site_name = $${params.length}`);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await client.query(
      `SELECT * FROM idle_events ${where} ORDER BY started_at DESC LIMIT 200`,
      params
    );
    return res.rows.map((r) => ({
      id: r.id,
      tenant_id: r.tenant_id,
      driver_name: r.driver_name,
      vehicle_id: r.vehicle_id,
      vehicle_plate: r.vehicle_plate,
      site_name: r.site_name,
      started_at: String(r.started_at),
      ended_at: String(r.ended_at),
      duration_minutes: Number(r.duration_minutes),
      idle_burn_rate_lph: Number(r.idle_burn_rate_lph),
      wasted_liters: Number(r.wasted_liters),
      wasted_cost_tl: Number(r.wasted_cost_tl),
      source: r.source === 'TELEMETRY' ? 'TELEMETRY' : 'MANUAL',
      note: r.note,
      created_at: String(r.created_at)
    }));
  });
}

export async function recordIdleEvent(
  input: {
    driverName: string;
    vehiclePlate: string;
    siteName?: string | null;
    startedAt: string;
    endedAt: string;
    durationMinutes?: number;
    source?: 'TELEMETRY' | 'MANUAL';
    note?: string | null;
  },
  actorUserId: string
): Promise<IdleEventRecord> {
  return withTenant(async (client, tenantId) => {
    const settings = mapSettingsRow(
      (await client.query('SELECT * FROM driver_score_settings WHERE tenant_id = $1', [tenantId])).rows[0]
    );
    const vehRes = await client.query(
      'SELECT id, plate, vehicle_type, meter_type, site_name, avg_consumption_expectation FROM vehicles WHERE plate = $1 LIMIT 1',
      [input.vehiclePlate]
    );
    const veh = vehRes.rows[0];
    const meterType = resolveMeterType(veh?.vehicle_type ?? 'Kamyon', veh?.meter_type ?? null);

    const blRes = await client.query('SELECT * FROM vehicle_baselines');
    const vehicleBl = veh ? blRes.rows.find((b) => b.vehicle_id === veh.id) : undefined;
    const classBl = veh ? blRes.rows.find((b) => !b.vehicle_id && b.vehicle_type === veh.vehicle_type) : undefined;
    const baseline = resolveVehicleBaseline({
      meterType,
      vehicleType: veh?.vehicle_type,
      vehicleBaseline: vehicleBl ? { targetConsumption: Number(vehicleBl.target_consumption), idleBurnRateLph: Number(vehicleBl.idle_burn_rate_lph) } : null,
      classBaseline: classBl ? { targetConsumption: Number(classBl.target_consumption), idleBurnRateLph: Number(classBl.idle_burn_rate_lph) } : null,
      vehicleExpectation: veh?.avg_consumption_expectation ? Number(veh.avg_consumption_expectation) : null
    });

    const startMs = new Date(input.startedAt).getTime();
    const endMs = new Date(input.endedAt).getTime();
    const derivedMin = endMs > startMs ? round2((endMs - startMs) / 60_000) : 0;
    const durationMinutes = input.durationMinutes ?? derivedMin;
    const waste = calculateIdleWaste(
      durationMinutes,
      baseline.idleBurnRateLph,
      settings.defaultFuelPriceTl,
      settings.idleThresholdMinutes
    );

    const id = generateId('idl');
    const ins = await client.query(
      `INSERT INTO idle_events (
         id, tenant_id, driver_name, vehicle_id, vehicle_plate, site_name,
         started_at, ended_at, duration_minutes, idle_burn_rate_lph,
         wasted_liters, wasted_cost_tl, source, note, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING *`,
      [
        id,
        tenantId,
        input.driverName,
        veh?.id ?? null,
        input.vehiclePlate,
        input.siteName ?? veh?.site_name ?? null,
        input.startedAt,
        input.endedAt,
        durationMinutes,
        baseline.idleBurnRateLph,
        waste.wastedLiters,
        waste.wastedCostTl,
        input.source ?? 'MANUAL',
        input.note ?? null,
        actorUserId
      ]
    );
    const r = ins.rows[0];
    return {
      id: r.id,
      tenant_id: r.tenant_id,
      driver_name: r.driver_name,
      vehicle_id: r.vehicle_id,
      vehicle_plate: r.vehicle_plate,
      site_name: r.site_name,
      started_at: String(r.started_at),
      ended_at: String(r.ended_at),
      duration_minutes: Number(r.duration_minutes),
      idle_burn_rate_lph: Number(r.idle_burn_rate_lph),
      wasted_liters: Number(r.wasted_liters),
      wasted_cost_tl: Number(r.wasted_cost_tl),
      source: r.source === 'TELEMETRY' ? 'TELEMETRY' : 'MANUAL',
      note: r.note,
      created_at: String(r.created_at)
    };
  });
}

export async function computeDriverMonthlyPerformance(opts: {
  periodMonth: string;
  siteName?: string;
}): Promise<DriverPerformanceLeaderboardResponse> {
  return withTenant(async (client, tenantId) => {
    const { start, end } = monthBoundsUtc(opts.periodMonth);
    const prevMonth = previousPeriodMonth(opts.periodMonth);

    const settings = mapSettingsRow(
      (await client.query('SELECT * FROM driver_score_settings WHERE tenant_id = $1', [tenantId])).rows[0]
    );

    const [vehRes, blRes, drvRes, txRes, flagRes, idleRes, prevRes] = await Promise.all([
      client.query('SELECT id, plate, vehicle_type, meter_type, site_name, assigned_driver_name, avg_consumption_expectation FROM vehicles'),
      client.query('SELECT * FROM vehicle_baselines'),
      client.query('SELECT id, name, site_name, status FROM drivers'),
      client.query(
        `SELECT id, site_name, vehicle_plate, driver_name, amount_liters, unit_cost_liters, created_at
           FROM transactions
          WHERE created_at >= $1 AND created_at < $2
            AND driver_name IS NOT NULL AND TRIM(driver_name) <> ''
            AND ($3::text IS NULL OR site_name = $3)`,
        [start.toISOString(), end.toISOString(), opts.siteName ?? null]
      ),
      client.query(
        `SELECT t.driver_name, COUNT(*)::int AS cnt
           FROM transaction_anomaly_flags f
           JOIN transactions t ON t.id = f.transaction_id
          WHERE t.created_at >= $1 AND t.created_at < $2
            AND t.driver_name IS NOT NULL
          GROUP BY t.driver_name`,
        [start.toISOString(), end.toISOString()]
      ),
      client.query(
        `SELECT driver_name,
                COUNT(*)::int AS cnt,
                COALESCE(SUM(duration_minutes), 0)::numeric AS total_min,
                COALESCE(SUM(wasted_liters), 0)::numeric AS total_liters,
                COALESCE(SUM(wasted_cost_tl), 0)::numeric AS total_cost
           FROM idle_events
          WHERE started_at >= $1 AND started_at < $2
          GROUP BY driver_name`,
        [start.toISOString(), end.toISOString()]
      ),
      client.query(
        `SELECT driver_name, rank
           FROM driver_monthly_scores
          WHERE period_month = $1 AND rank IS NOT NULL`,
        [prevMonth]
      )
    ]);

    const vehicleByPlate = new Map<string, Record<string, unknown>>();
    for (const v of vehRes.rows) vehicleByPlate.set(String(v.plate), v);

    const previousRanks: Record<string, number> = {};
    for (const p of prevRes.rows) previousRanks[String(p.driver_name)] = Number(p.rank);

    const anomalyByDriver = new Map<string, number>();
    for (const f of flagRes.rows) anomalyByDriver.set(String(f.driver_name), Number(f.cnt));

    const idleByDriver = new Map<string, { cnt: number; min: number; liters: number; cost: number }>();
    for (const i of idleRes.rows) {
      idleByDriver.set(String(i.driver_name), {
        cnt: Number(i.cnt),
        min: Number(i.total_min),
        liters: Number(i.total_liters),
        cost: Number(i.total_cost)
      });
    }

    // Araç başına aylık toplam yakıt + sayaç kullanımı (FLEET-1405 penceresi)
    const activePlates = new Set<string>();
    const vehicleTotalLiters = new Map<string, number>();
    for (const tx of txRes.rows) {
      const plate = String(tx.vehicle_plate);
      activePlates.add(plate);
      vehicleTotalLiters.set(plate, (vehicleTotalLiters.get(plate) ?? 0) + Number(tx.amount_liters));
    }

    const vehicleUsageByPlate = new Map<string, number>();
    for (const plate of activePlates) {
      const v = vehicleByPlate.get(plate);
      if (!v) continue;
      const cons = await computeVehicleConsumptionWindow(
        client,
        {
          id: String(v.id),
          plate,
          vehicle_type: String(v.vehicle_type),
          meter_type: v.meter_type ? String(v.meter_type) : null,
          site_name: v.site_name ? String(v.site_name) : null
        },
        start,
        end
      );
      if (cons.usageAmount !== null && cons.usageAmount > 0) {
        vehicleUsageByPlate.set(plate, cons.usageAmount);
      }
    }

    // Şoför bazlı toplama
    type DriverAgg = {
      driverName: string;
      siteName: string | null;
      txCount: number;
      amounts: number[];
      totalLiters: number;
      litersByPlate: Map<string, number>;
      weightedPriceNum: number;
      weightedPriceDen: number;
    };
    const byDriver = new Map<string, DriverAgg>();

    // Aktif şoförleri de listeye dahil et (hiç işlemi yoksa YETERSIZ_VERI görünebilsin)
    for (const d of drvRes.rows) {
      if (opts.siteName && d.site_name !== opts.siteName) continue;
      if (d.status === 'PASİF') continue;
      const name = String(d.name);
      if (!byDriver.has(name)) {
        byDriver.set(name, {
          driverName: name,
          siteName: d.site_name ? String(d.site_name) : null,
          txCount: 0,
          amounts: [],
          totalLiters: 0,
          litersByPlate: new Map(),
          weightedPriceNum: 0,
          weightedPriceDen: 0
        });
      }
    }

    for (const tx of txRes.rows) {
      const name = String(tx.driver_name);
      const plate = String(tx.vehicle_plate);
      const liters = Number(tx.amount_liters);
      const unitCost = tx.unit_cost_liters !== null && tx.unit_cost_liters !== undefined ? Number(tx.unit_cost_liters) : null;

      let agg = byDriver.get(name);
      if (!agg) {
        agg = {
          driverName: name,
          siteName: tx.site_name ? String(tx.site_name) : null,
          txCount: 0,
          amounts: [],
          totalLiters: 0,
          litersByPlate: new Map(),
          weightedPriceNum: 0,
          weightedPriceDen: 0
        };
        byDriver.set(name, agg);
      }
      agg.siteName = tx.site_name ? String(tx.site_name) : agg.siteName;
      agg.txCount += 1;
      agg.amounts.push(liters);
      agg.totalLiters += liters;
      agg.litersByPlate.set(plate, (agg.litersByPlate.get(plate) ?? 0) + liters);
      if (unitCost !== null && unitCost > 0) {
        agg.weightedPriceNum += liters * unitCost;
        agg.weightedPriceDen += liters;
      }
    }

    const rawScores: ComputedDriverScore[] = [];
    for (const agg of byDriver.values()) {
      // Birincil araç: ay içinde en çok yakıt alınan araç, yoksa vehicles.assigned_driver_name
      let primaryPlate: string | null = null;
      let maxPlateLiters = -1;
      for (const [plate, lts] of agg.litersByPlate.entries()) {
        if (lts > maxPlateLiters) {
          maxPlateLiters = lts;
          primaryPlate = plate;
        }
      }
      if (!primaryPlate) {
        const assignedVeh = vehRes.rows.find((v) => v.assigned_driver_name === agg.driverName);
        if (assignedVeh) primaryPlate = String(assignedVeh.plate);
      }

      const primaryVeh = primaryPlate ? vehicleByPlate.get(primaryPlate) : undefined;
      const primaryType = primaryVeh ? String(primaryVeh.vehicle_type) : null;
      const meterType = resolveMeterType(primaryType ?? 'Kamyon', primaryVeh?.meter_type ? String(primaryVeh.meter_type) : null);

      const vehicleBl = primaryVeh ? blRes.rows.find((b) => b.vehicle_id === primaryVeh.id) : undefined;
      const classBl = primaryType ? blRes.rows.find((b) => !b.vehicle_id && b.vehicle_type === primaryType) : undefined;
      const baseline = resolveVehicleBaseline({
        meterType,
        vehicleType: primaryType,
        vehicleBaseline: vehicleBl ? { targetConsumption: Number(vehicleBl.target_consumption), idleBurnRateLph: Number(vehicleBl.idle_burn_rate_lph) } : null,
        classBaseline: classBl ? { targetConsumption: Number(classBl.target_consumption), idleBurnRateLph: Number(classBl.idle_burn_rate_lph) } : null,
        vehicleExpectation: primaryVeh?.avg_consumption_expectation ? Number(primaryVeh.avg_consumption_expectation) : null
      });

      // Şoföre atfedilen kullanım (km / motor-saat): kullandığı araçların aylık sayaç artışından yakıt payı oranında
      let usageAmount = 0;
      for (const [plate, drvLiters] of agg.litersByPlate.entries()) {
        const vehUsage = vehicleUsageByPlate.get(plate) ?? 0;
        const vehTotal = vehicleTotalLiters.get(plate) ?? 0;
        if (vehUsage > 0 && vehTotal > 0) {
          usageAmount += vehUsage * (drvLiters / vehTotal);
        }
      }

      const fuelUnitPriceTl = agg.weightedPriceDen > 0
        ? agg.weightedPriceNum / agg.weightedPriceDen
        : settings.defaultFuelPriceTl;

      const idle = idleByDriver.get(agg.driverName);
      rawScores.push(
        evaluateDriverPerformance(
          {
            driverName: agg.driverName,
            siteName: agg.siteName,
            primaryVehiclePlate: primaryPlate,
            primaryVehicleType: primaryType,
            meterType,
            transactionCount: agg.txCount,
            transactionAmounts: agg.amounts,
            usageAmount,
            actualLiters: agg.totalLiters,
            targetConsumption: baseline.targetConsumption,
            idleBurnRateLph: baseline.idleBurnRateLph,
            fuelUnitPriceTl,
            telemetryEventCount: idle?.cnt ?? 0,
            telemetryIdleMinutes: idle?.min ?? 0,
            telemetryIdleWasteLiters: idle?.liters ?? 0,
            telemetryIdleWasteCostTl: idle?.cost ?? 0,
            anomalyCount: anomalyByDriver.get(agg.driverName) ?? 0
          },
          settings
        )
      );
    }

    const finalScores = rankAndBadgeScores(rawScores, previousRanks);
    const persisted: DriverMonthlyScoreRow[] = [];

    for (const s of finalScores) {
      const id = generateId('dms');
      const res = await client.query(
        `INSERT INTO driver_monthly_scores (
           id, tenant_id, period_month, driver_name, site_name,
           primary_vehicle_plate, primary_vehicle_type, meter_type,
           status, insufficient_reason, transaction_count, usage_amount,
           actual_liters, expected_liters, actual_consumption, target_consumption,
           efficiency_score, idle_score, consistency_score, total_score,
           rank, previous_rank, rank_change,
           idle_data_source, idle_minutes, idle_waste_liters, idle_waste_cost_tl,
           net_saved_liters, saved_amount_tl, incentive_share_pct, bonus_amount_tl,
           fuel_unit_price_tl, badges, detail, computed_at
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8,
           $9, $10, $11, $12,
           $13, $14, $15, $16,
           $17, $18, $19, $20,
           $21, $22, $23,
           $24, $25, $26, $27,
           $28, $29, $30, $31,
           $32, $33::jsonb, $34::jsonb, CURRENT_TIMESTAMP
         )
         ON CONFLICT (tenant_id, period_month, driver_name) DO UPDATE SET
           site_name = EXCLUDED.site_name,
           primary_vehicle_plate = EXCLUDED.primary_vehicle_plate,
           primary_vehicle_type = EXCLUDED.primary_vehicle_type,
           meter_type = EXCLUDED.meter_type,
           status = EXCLUDED.status,
           insufficient_reason = EXCLUDED.insufficient_reason,
           transaction_count = EXCLUDED.transaction_count,
           usage_amount = EXCLUDED.usage_amount,
           actual_liters = EXCLUDED.actual_liters,
           expected_liters = EXCLUDED.expected_liters,
           actual_consumption = EXCLUDED.actual_consumption,
           target_consumption = EXCLUDED.target_consumption,
           efficiency_score = EXCLUDED.efficiency_score,
           idle_score = EXCLUDED.idle_score,
           consistency_score = EXCLUDED.consistency_score,
           total_score = EXCLUDED.total_score,
           rank = EXCLUDED.rank,
           previous_rank = EXCLUDED.previous_rank,
           rank_change = EXCLUDED.rank_change,
           idle_data_source = EXCLUDED.idle_data_source,
           idle_minutes = EXCLUDED.idle_minutes,
           idle_waste_liters = EXCLUDED.idle_waste_liters,
           idle_waste_cost_tl = EXCLUDED.idle_waste_cost_tl,
           net_saved_liters = EXCLUDED.net_saved_liters,
           saved_amount_tl = EXCLUDED.saved_amount_tl,
           incentive_share_pct = EXCLUDED.incentive_share_pct,
           bonus_amount_tl = EXCLUDED.bonus_amount_tl,
           fuel_unit_price_tl = EXCLUDED.fuel_unit_price_tl,
           badges = EXCLUDED.badges,
           detail = EXCLUDED.detail,
           computed_at = CURRENT_TIMESTAMP
         RETURNING *`,
        [
          id, tenantId, opts.periodMonth, s.driverName, s.siteName,
          s.primaryVehiclePlate, s.primaryVehicleType, s.meterType,
          s.status, s.insufficientReason, s.transactionCount, s.usageAmount,
          s.actualLiters, s.expectedLiters, s.actualConsumption, s.targetConsumption,
          s.efficiencyScore, s.idleScore, s.consistencyScore, s.totalScore,
          s.rank, s.previousRank, s.rankChange,
          s.idleDataSource, s.idleMinutes, s.idleWasteLiters, s.idleWasteCostTl,
          s.netSavedLiters, s.savedAmountTl, s.incentiveSharePct, s.bonusAmountTl,
          s.fuelUnitPriceTl, JSON.stringify(s.badges), JSON.stringify(s.detail)
        ]
      );
      persisted.push(mapMonthlyRow(res.rows[0]));
    }

    return {
      periodMonth: opts.periodMonth,
      settings,
      summary: buildSummary(persisted),
      ranked: persisted.filter((r) => r.status === 'SIRALAMADA'),
      insufficientData: persisted.filter((r) => r.status === 'YETERSIZ_VERI')
    };
  });
}

export async function getDriverMonthlyLeaderboard(opts: {
  periodMonth: string;
  siteName?: string;
  autoCompute?: boolean;
}): Promise<DriverPerformanceLeaderboardResponse> {
  const existing = await withTenant(async (client, tenantId) => {
    const settings = mapSettingsRow(
      (await client.query('SELECT * FROM driver_score_settings WHERE tenant_id = $1', [tenantId])).rows[0]
    );
    const res = await client.query(
      `SELECT * FROM driver_monthly_scores
        WHERE period_month = $1
          AND ($2::text IS NULL OR site_name = $2)
        ORDER BY CASE WHEN status = 'SIRALAMADA' THEN 0 ELSE 1 END,
                 rank ASC NULLS LAST,
                 driver_name ASC`,
      [opts.periodMonth, opts.siteName ?? null]
    );
    return { settings, rows: res.rows.map(mapMonthlyRow) };
  });

  if (existing.rows.length === 0 && opts.autoCompute !== false) {
    return computeDriverMonthlyPerformance({ periodMonth: opts.periodMonth, siteName: opts.siteName });
  }

  return {
    periodMonth: opts.periodMonth,
    settings: existing.settings,
    summary: buildSummary(existing.rows),
    ranked: existing.rows.filter((r) => r.status === 'SIRALAMADA'),
    insufficientData: existing.rows.filter((r) => r.status === 'YETERSIZ_VERI')
  };
}
