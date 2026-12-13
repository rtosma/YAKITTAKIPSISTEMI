import { apiFetch } from '../utils/api';

export interface DriverScoreSettings {
  incentiveSharePct: number;
  minTransactions: number;
  minUsageKm: number;
  minUsageHours: number;
  idleThresholdMinutes: number;
  defaultFuelPriceTl: number;
}

export interface VehicleBaselineItem {
  id: string;
  vehicle_id: string | null;
  vehicle_plate: string | null;
  vehicle_type: string;
  meter_type: 'KM' | 'MOTOR_SAAT';
  target_consumption: number;
  idle_burn_rate_lph: number;
  updated_at: string;
}

export interface IdleEventItem {
  id: string;
  driver_name: string;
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
}

export interface DriverMonthlyScoreItem {
  id: string;
  period_month: string;
  driver_name: string;
  site_name: string | null;
  primary_vehicle_plate: string | null;
  primary_vehicle_type: string | null;
  meter_type: 'KM' | 'MOTOR_SAAT';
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
  computed_at: string;
}

export interface DriverPerformanceLeaderboard {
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
  ranked: DriverMonthlyScoreItem[];
  insufficientData: DriverMonthlyScoreItem[];
}

export async function fetchDriverLeaderboard(periodMonth: string, siteName?: string): Promise<DriverPerformanceLeaderboard> {
  const qs = new URLSearchParams({ periodMonth });
  if (siteName && siteName !== 'TÜMÜ') qs.set('siteName', siteName);
  const res = await apiFetch(`/drivers/performance/leaderboard?${qs.toString()}`);
  return res.data;
}

export async function recomputeDriverLeaderboard(periodMonth: string, siteName?: string): Promise<DriverPerformanceLeaderboard> {
  const body: Record<string, string> = { periodMonth };
  if (siteName && siteName !== 'TÜMÜ') body.siteName = siteName;
  const res = await apiFetch('/drivers/performance/compute', {
    method: 'POST',
    body: JSON.stringify(body)
  });
  return res.data;
}

export async function updateDriverScoreSettings(input: Partial<DriverScoreSettings>): Promise<DriverScoreSettings> {
  const res = await apiFetch('/drivers/performance/settings', {
    method: 'PUT',
    body: JSON.stringify(input)
  });
  return res.data;
}

export async function fetchVehicleBaselines(): Promise<VehicleBaselineItem[]> {
  const res = await apiFetch('/drivers/performance/baselines');
  return res.data || [];
}

export async function saveVehicleBaseline(input: {
  vehicleId?: string | null;
  vehiclePlate?: string | null;
  vehicleType: string;
  meterType: 'KM' | 'MOTOR_SAAT';
  targetConsumption: number;
  idleBurnRateLph: number;
}): Promise<VehicleBaselineItem> {
  const res = await apiFetch('/drivers/performance/baselines', {
    method: 'PUT',
    body: JSON.stringify(input)
  });
  return res.data;
}

export async function createIdleEvent(input: {
  driverName: string;
  vehiclePlate: string;
  siteName?: string | null;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  source?: 'TELEMETRY' | 'MANUAL';
  note?: string;
}): Promise<IdleEventItem> {
  const res = await apiFetch('/drivers/performance/idle-events', {
    method: 'POST',
    body: JSON.stringify(input)
  });
  return res.data;
}
