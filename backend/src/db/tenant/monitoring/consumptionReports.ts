import { generateId } from '../../../utils/id';
import { withTenant } from '../../withTenant';

// ============================================================================
// AI-502: GEMİNİ İLE ŞOFÖR/ARAÇ TÜKETİM ANOMALİ ANALİZİ
// ============================================================================

export interface VehicleConsumptionStat {
  vehiclePlate: string;
  driverName: string | null;
  totalLiters: number;
  dispenseCount: number;
  avgLitersPerDispense: number;
  distinctSites: number;
}

/**
 * Trailing `periodDays` içindeki ikmalleri (araç plakası, sürücü) çiftine
 * göre gruplar — ticket hem "aşırı yakan iş makinelerini" (araç) hem
 * "şüpheli şoför tüketimlerini" (sürücü) hedefliyor; aynı aracı farklı
 * şoförlerin kullanması mümkün olduğundan tek bir grup anahtarı ikisini de
 * ayrı ayrı temsil edemezdi.
 */
export async function aggregateVehicleConsumption(periodDays: number): Promise<VehicleConsumptionStat[]> {
  return withTenant(async (client) => {
    const result = await client.query(
      `SELECT
         vehicle_plate,
         driver_name,
         SUM(amount_liters)::numeric AS total_liters,
         COUNT(*)::int AS dispense_count,
         COUNT(DISTINCT site_name)::int AS distinct_sites
       FROM transactions
       WHERE created_at > NOW() - ($1 || ' days')::interval
       GROUP BY vehicle_plate, driver_name
       ORDER BY total_liters DESC`,
      [periodDays]
    );
    return result.rows.map((r) => ({
      vehiclePlate: r.vehicle_plate,
      driverName: r.driver_name,
      totalLiters: Number(r.total_liters),
      dispenseCount: r.dispense_count,
      avgLitersPerDispense: r.dispense_count > 0 ? Number(r.total_liters) / r.dispense_count : 0,
      distinctSites: r.distinct_sites
    }));
  });
}

export interface ConsumptionAnomalyReportRecord {
  id: string;
  tenant_id: string;
  period_days: number;
  period_start: string;
  period_end: string;
  vehicle_count: number;
  anomaly_count: number;
  anomalies: unknown;
  model_name: string;
  generated_by: string;
  created_at: string;
}

/**
 * Yalnızca ZATEN Zod ile doğrulanmış (bkz. consumptionAnomalyService.ts
 * requestAnomalyAnalysis) bir sonuç buraya yazılmalı — bu fonksiyon kendisi
 * bir doğrulama yapmaz, çağıranın sözleşmesine güvenir.
 */
export async function saveConsumptionAnomalyReport(data: {
  periodDays: number;
  periodStart: Date;
  periodEnd: Date;
  vehicleCount: number;
  anomalies: unknown[];
  modelName: string;
  generatedBy: string;
}): Promise<ConsumptionAnomalyReportRecord> {
  return withTenant(async (client, tenantId) => {
    const id = generateId('anomaly');
    const result = await client.query(
      `INSERT INTO consumption_anomaly_reports
         (id, tenant_id, period_days, period_start, period_end, vehicle_count, anomaly_count, anomalies, model_name, generated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10) RETURNING *`,
      [
        id, tenantId, data.periodDays, data.periodStart, data.periodEnd, data.vehicleCount,
        data.anomalies.length, JSON.stringify(data.anomalies), data.modelName, data.generatedBy
      ]
    );
    return result.rows[0];
  });
}

export async function getConsumptionAnomalyReports(): Promise<ConsumptionAnomalyReportRecord[]> {
  return withTenant(async (client) => {
    const result = await client.query(
      'SELECT * FROM consumption_anomaly_reports ORDER BY created_at DESC'
    );
    return result.rows;
  });
}
