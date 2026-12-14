import { API_BASE_URL, apiFetch } from '../utils/api';

export interface DriverScoreSettings {
  incentiveSharePct: number;
  minTransactions: number;
  minUsageKm: number;
  minUsageHours: number;
  idleThresholdMinutes: number;
  defaultFuelPriceTl: number;
  minBonusScore: number;
  deductIdleWasteFromSavings: boolean;
  idleAlarmMinutesThreshold: number;
}

export interface PerformancePeriodStatus {
  periodMonth: string;
  status: 'TASLAK' | 'ONAYLANDI' | 'ODENDI';
  approvedBy: string | null;
  approvedAt: string | null;
  paidBy: string | null;
  paidAt: string | null;
  note: string | null;
  updatedAt: string | null;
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
  detail: {
    consumptionRatio?: number | null;
    coefficientOfVariation?: number | null;
    anomalyCount?: number;
    telemetryEventCount?: number;
    idleBurnRateLph?: number;
    grossSavedLiters?: number;
    bonusEligible?: boolean;
    hasMixedMeterTypes?: boolean;
  } | null;
  computed_at: string;
}

export interface DriverPerformanceLeaderboard {
  periodMonth: string;
  periodStatus: PerformancePeriodStatus;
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

export interface DriverPerformanceHistory {
  driverName: string;
  months: DriverMonthlyScoreItem[];
  idleEvents: IdleEventItem[];
}

export async function fetchDriverLeaderboard(periodMonth: string, siteName?: string): Promise<DriverPerformanceLeaderboard> {
  const qs = new URLSearchParams({ periodMonth });
  if (siteName && siteName !== 'TÜMÜ' && siteName !== 'Tümü') qs.set('siteName', siteName);
  const res = await apiFetch(`/drivers/performance/leaderboard?${qs.toString()}`);
  return res.data;
}

export async function recomputeDriverLeaderboard(periodMonth: string, siteName?: string): Promise<DriverPerformanceLeaderboard> {
  const body: Record<string, string> = { periodMonth };
  if (siteName && siteName !== 'TÜMÜ' && siteName !== 'Tümü') body.siteName = siteName;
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

export async function deleteVehicleBaseline(id: string): Promise<void> {
  await apiFetch(`/drivers/performance/baselines/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
}

export async function fetchIdleEvents(opts: { periodMonth?: string; driverName?: string; siteName?: string }): Promise<IdleEventItem[]> {
  const qs = new URLSearchParams();
  if (opts.periodMonth) qs.set('periodMonth', opts.periodMonth);
  if (opts.driverName) qs.set('driverName', opts.driverName);
  if (opts.siteName && opts.siteName !== 'TÜMÜ' && opts.siteName !== 'Tümü') qs.set('siteName', opts.siteName);
  const res = await apiFetch(`/drivers/performance/idle-events?${qs.toString()}`);
  return res.data || [];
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

export async function deleteIdleEvent(id: string): Promise<void> {
  await apiFetch(`/drivers/performance/idle-events/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
}

export async function fetchDriverPerformanceHistory(driverName: string, months = 12): Promise<DriverPerformanceHistory> {
  const res = await apiFetch(`/drivers/performance/drivers/${encodeURIComponent(driverName)}/history?months=${months}`);
  return res.data;
}

export async function updatePerformancePeriodStatus(
  periodMonth: string,
  status: 'TASLAK' | 'ONAYLANDI' | 'ODENDI',
  note?: string
): Promise<PerformancePeriodStatus> {
  const res = await apiFetch(`/drivers/performance/periods/${encodeURIComponent(periodMonth)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, ...(note ? { note } : {}) })
  });
  return res.data;
}

export async function downloadDriverPerformanceCsv(periodMonth: string, siteName?: string): Promise<void> {
  const qs = new URLSearchParams({ periodMonth });
  if (siteName && siteName !== 'TÜMÜ' && siteName !== 'Tümü') qs.set('siteName', siteName);
  const res = await fetch(`${API_BASE_URL}/drivers/performance/export?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('YAKIT_ACCESS_TOKEN') ?? ''}` }
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = `sofor-performans-${periodMonth}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
