import { ConflictError, NotFoundError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { withTenant } from '../../withTenant';
import { round2 } from './quotas';
import { raiseAlarm } from '../monitoring/alarms';
import type { RaiseAlarmResult } from '../monitoring/alarms';
import { buildDynamicUpdate } from '../shared/sql';

export interface TankRecord {
  id: string;
  tenant_id: string;
  name: string;
  capacity_liters: number;
  current_level_liters: number;
  fuel_type: string;
  site_name: string;
  status: string;
  /** INV-1504 — bkz. tankStockAlertService.ts. */
  low_stock_threshold_liters: number | null;
  reorder_lead_days: number;
  /** INV-1501 — pompanın çekemediği, current_level_liters'a dahil ama dispense edilemeyen hacim. */
  dead_volume_liters: number;
  /** INV-1501 — LoRaWAN ultrasonik sensörünün EUI-64 kimliği (platform genelinde benzersiz). */
  sensor_dev_eui: string | null;
  sensor_mount_height_mm: number | null;
  /** INV-1501 — 'AKTİF' | 'BAKIMDA' | 'DEVRE_DIŞI'; STOK göstergesi olan `status`'tan AYRI. */
  operational_status: string;
  /** INV-1501 — türetilmiş SUNUM alanı (GREATEST(0, current_level_liters - dead_volume_liters)); yazılamaz. */
  usable_stock_liters?: number;
}

// ============================================================================
// TANKS CRUD
// ============================================================================

// INV-1501 AC: "kullanılabilir stok, ölü hacim düşülerek gösterilmelidir" — current_level_liters'ın
// KENDİSİ değiştirilmez (dispense/mutabakat/rapor matematiği ona dayanıyor); bu yalnızca bir SUNUM
// alanıdır. `sensor_dev_eui'nin BAŞKA bir tanka atanmış olması` gibi cross-tenant sızıntı riski
// TAŞIMAYAN, salt-okunur bir SQL ifadesi olduğu için tek satırlık ifade her SELECT'e eklenir.
const USABLE_STOCK_SQL = 'GREATEST(0, current_level_liters - dead_volume_liters) AS usable_stock_liters';

export async function getTenantTanks(siteRestriction?: string): Promise<TankRecord[]> {
  return withTenant(async (client) => {
    const result = siteRestriction
      ? await client.query(`SELECT *, ${USABLE_STOCK_SQL} FROM tanks WHERE site_name = $1 ORDER BY created_at DESC`, [siteRestriction])
      : await client.query(`SELECT *, ${USABLE_STOCK_SQL} FROM tanks ORDER BY created_at DESC`);
    return result.rows;
  });
}

/**
 * AC: "Sensör eşleştirmesi benzersiz olmalıdır." `sensor_dev_eui` PLATFORM GENELİNDE (tenant_id'siz)
 * UNIQUE bir indekse sahiptir (bkz. schema.sql) — bu, RLS'in filtrelediği tenant-scoped bir SELECT'in
 * GÖREMEYECEĞİ başka bir tenant'ın tankıyla çakışmayı bile DB seviyesinde yakalar. Hangi tankın
 * çakıştığı BİLEREK SÖYLENMEZ (başka bir tenant'ın tank adını sızdırmamak için) — yalnızca "zaten
 * kullanımda" denir.
 */
function rethrowDevEuiConflict(err: any): never {
  if (err?.code === '23505' && String(err?.constraint).includes('sensor_dev_eui')) {
    throw new ConflictError('Bu LoRaWAN DevEUI zaten başka bir tanka atanmış — her sensör yalnızca tek bir tanka eşlenebilir.', { error: 'SENSOR_DEV_EUI_TAKEN' });
  }
  throw err;
}

export async function createTank(data: Omit<TankRecord, 'id' | 'tenant_id' | 'low_stock_threshold_liters' | 'reorder_lead_days' | 'dead_volume_liters' | 'sensor_dev_eui' | 'sensor_mount_height_mm' | 'operational_status' | 'usable_stock_liters'> & Partial<Pick<TankRecord, 'dead_volume_liters' | 'sensor_dev_eui' | 'sensor_mount_height_mm' | 'operational_status'>>): Promise<TankRecord> {
  return withTenant(async (client, tenantId) => {
    const id = generateId('tnk');
    try {
      const result = await client.query(
        `INSERT INTO tanks (id, tenant_id, name, capacity_liters, current_level_liters, fuel_type, site_name, status, dead_volume_liters, sensor_dev_eui, sensor_mount_height_mm, operational_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *, ${USABLE_STOCK_SQL}`,
        [
          id, tenantId, data.name, data.capacity_liters, data.current_level_liters, data.fuel_type, data.site_name, data.status,
          data.dead_volume_liters ?? 0, data.sensor_dev_eui ?? null, data.sensor_mount_height_mm ?? null, data.operational_status ?? 'AKTİF'
        ]
      );
      return result.rows[0];
    } catch (err: any) {
      rethrowDevEuiConflict(err);
    }
  });
}

export async function updateTank(id: string, data: Partial<TankRecord>): Promise<TankRecord> {
  return withTenant(async (client) => {
    const fields: Array<{ column: string; value: unknown }> = [];

    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue;
      if ([
        'name', 'capacity_liters', 'current_level_liters', 'fuel_type', 'site_name', 'status', 'low_stock_threshold_liters', 'reorder_lead_days',
        'dead_volume_liters', 'sensor_dev_eui', 'sensor_mount_height_mm', 'operational_status'
      ].includes(key)) {
        fields.push({ column: key, value });
      }
    }

    let updated: TankRecord;
    try {
      updated = await buildDynamicUpdate(client, 'tanks', id, fields, 'Tank bulunamadı veya yetkiniz yok.');
    } catch (err: any) {
      rethrowDevEuiConflict(err);
    }
    // buildDynamicUpdate vehicles/drivers ile PAYLAŞILIYOR — SELECT'e usable_stock_liters GÖMEMEZ;
    // burada aritmetik ikinci bir DB round-trip'i gerektirmez.
    return { ...updated, usable_stock_liters: Math.max(0, Number(updated.current_level_liters) - Number(updated.dead_volume_liters)) } as TankRecord;
  });
}

export async function deleteTank(id: string): Promise<void> {
  return withTenant(async (client) => {
    const result = await client.query('DELETE FROM tanks WHERE id = $1', [id]);
    if (result.rowCount === 0) throw new NotFoundError('Tank bulunamadı veya yetkiniz yok.');
  });
}

// ============================================================================
// INV-1504: MİNİMUM STOK EŞİĞİ VE OTOMATİK SİPARİŞ UYARISI
// ============================================================================
// Ticket "NOTIF-1601" (olay → şablon → kanal yönlendirme) öneriyor — bu kod
// tabanında yok. BILL-1702/licenseWarningService.ts'in ZATEN belgelediği
// desen: mevcut AI-507 birleşik alarm sistemi (raiseAlarm — kalıcı, panelde
// görülebilir, alarm_key ile dedupe zaten var) tek bildirim kanalı. INV-1506
// (checkAndRaiseCriticalStockAlarm) BİREBİR AYNI deseni envanter kalemleri
// için zaten kullanıyor — burası onun tank karşılığı.

const TANK_STOCK_LOOKBACK_DAYS = 14; // ticket notu: "son 7-14 günün ortalaması"

export interface TankStockForecast {
  tankId: string;
  tankName: string;
  siteName: string;
  currentLevelLiters: number;
  capacityLiters: number;
  lowStockThresholdLiters: number | null;
  reorderLeadDays: number;
  /** Son TANK_STOCK_LOOKBACK_DAYS günün günlük ortalama tüketimi (litre). */
  avgDailyConsumptionLiters: number;
  /** avgDailyConsumptionLiters=0 ise hesaplanamaz (yetersiz veri) → null. */
  estimatedDaysRemaining: number | null;
  belowThreshold: boolean;
  nearingEmpty: boolean;
}

async function computeTankForecast(client: any, tenantId: string, tank: TankRecord): Promise<TankStockForecast> {
  const consRes = await client.query(
    `SELECT COALESCE(SUM(amount_liters), 0)::numeric AS c
       FROM transactions
      WHERE tenant_id = $1 AND tank_name = $2 AND site_name = $3
        AND created_at >= NOW() - INTERVAL '${TANK_STOCK_LOOKBACK_DAYS} days'`,
    [tenantId, tank.name, tank.site_name]
  );
  const avgDailyConsumptionLiters = round2(Number(consRes.rows[0].c) / TANK_STOCK_LOOKBACK_DAYS);
  const currentLevelLiters = Number(tank.current_level_liters);
  const estimatedDaysRemaining = avgDailyConsumptionLiters > 0 ? round2(currentLevelLiters / avgDailyConsumptionLiters) : null;
  const lowStockThresholdLiters = tank.low_stock_threshold_liters === null ? null : Number(tank.low_stock_threshold_liters);
  const reorderLeadDays = tank.reorder_lead_days;

  return {
    tankId: tank.id,
    tankName: tank.name,
    siteName: tank.site_name,
    currentLevelLiters,
    capacityLiters: Number(tank.capacity_liters),
    lowStockThresholdLiters,
    reorderLeadDays,
    avgDailyConsumptionLiters,
    estimatedDaysRemaining,
    belowThreshold: lowStockThresholdLiters !== null && currentLevelLiters <= lowStockThresholdLiters,
    nearingEmpty: estimatedDaysRemaining !== null && estimatedDaysRemaining <= reorderLeadDays
  };
}

/** AC: "uyarının panelde gösterilmesi." Tüm tanklar için tahmin — eşiği aşanlar/aşmayanlar dahil. */
export async function getTankStockForecasts(): Promise<TankStockForecast[]> {
  return withTenant(async (client, tenantId) => {
    const tanksRes = await client.query('SELECT * FROM tanks WHERE tenant_id = $1', [tenantId]);
    return Promise.all(tanksRes.rows.map((t: TankRecord) => computeTankForecast(client, tenantId, t)));
  });
}

async function checkAndRaiseTankLowStockAlarm(client: any, tenantId: string, forecast: TankStockForecast): Promise<RaiseAlarmResult | null> {
  if (!forecast.belowThreshold && !forecast.nearingEmpty) return null;
  return raiseAlarm(client, tenantId, {
    alarmKey: `tank-low-stock:${forecast.tankId}`,
    category: 'TANK_LOW_STOCK_FORECAST',
    severity: forecast.belowThreshold || (forecast.estimatedDaysRemaining !== null && forecast.estimatedDaysRemaining <= 1) ? 'CRITICAL' : 'WARNING',
    title: forecast.nearingEmpty
      ? `${forecast.tankName} — tahmini ${forecast.estimatedDaysRemaining} gün içinde bitecek (mevcut ${forecast.currentLevelLiters} L, günlük ort. tüketim ${forecast.avgDailyConsumptionLiters} L)`
      : `${forecast.tankName} — stok eşiğin altında (${forecast.currentLevelLiters} L, eşik ${forecast.lowStockThresholdLiters} L)`,
    siteName: forecast.siteName,
    subjectType: 'tank',
    subjectId: forecast.tankId,
    detail: {
      currentLevelLiters: forecast.currentLevelLiters,
      lowStockThresholdLiters: forecast.lowStockThresholdLiters,
      avgDailyConsumptionLiters: forecast.avgDailyConsumptionLiters,
      estimatedDaysRemaining: forecast.estimatedDaysRemaining,
      reorderLeadDays: forecast.reorderLeadDays
    }
  });
}

/**
 * AC: "eşik altına düşen tanklar için uyarı üretilmelidir" + "aynı tank için
 * günde birden fazla uyarı gönderilmemelidir." raiseAlarm'ın alarm_key
 * dedupe'ı (INV-1506'daki AYNI desen) bunu doğal olarak sağlar: tank hâlâ
 * OPEN bir alarmdaysa tekrar çağrı yeni bir kullanıcı-görünür bildirim
 * ÜRETMEZ (alarmsRaised yalnızca isNew||reopened'ı sayar), sadece
 * alarm_events'e sessiz bir satır ekler.
 */
export async function runTankStockAlertSweepForCurrentTenant(): Promise<{ scanned: number; alarmsRaised: number }> {
  return withTenant(async (client, tenantId) => {
    const tanksRes = await client.query('SELECT * FROM tanks WHERE tenant_id = $1', [tenantId]);
    let alarmsRaised = 0;
    for (const tank of tanksRes.rows as TankRecord[]) {
      const forecast = await computeTankForecast(client, tenantId, tank);
      const result = await checkAndRaiseTankLowStockAlarm(client, tenantId, forecast);
      if (result && (result.isNew || result.reopened)) alarmsRaised++;
    }
    return { scanned: tanksRes.rows.length, alarmsRaised };
  });
}
