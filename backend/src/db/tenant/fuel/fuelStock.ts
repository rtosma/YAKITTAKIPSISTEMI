import { NotFoundError } from '../../../utils/errors';
import { writeAuditLog } from '../../../utils/auditLog';
import { withTenant } from '../../withTenant';
import { resolveFuelType } from '../../../fuel/fuelTypes';

// ============================================================================
// FUEL-407: ÇOKLU TANK/POMPA/YAKIT TİPİ — POMPA-TANK EŞLEMESİ + YAKIT TİPİ STOK
// ============================================================================

/**
 * FUEL-407 — bir pompanın (hardware_devices) hangi tanktan beslendiğini
 * ayarlar. Bir tank BİRDEN ÇOK pompaya bağlanabilir (benzersizlik yok).
 * tankName null → eşleme kaldırılır.
 */
export async function setHardwareDeviceTank(deviceId: string, tankName: string | null): Promise<{ deviceId: string; tankName: string | null }> {
  return withTenant(async (client) => {
    if (tankName) {
      const t = await client.query('SELECT 1 FROM tanks WHERE name = $1', [tankName]);
      if (t.rows.length === 0) throw new NotFoundError(`'${tankName}' tankı bu firmada bulunamadı.`, { error: 'TANK_NOT_FOUND' });
    }
    const res = await client.query(
      'UPDATE hardware_devices SET tank_name = $2 WHERE device_id = $1 RETURNING device_id, tank_name',
      [deviceId, tankName]
    );
    if (res.rows.length === 0) throw new NotFoundError(`'${deviceId}' cihazı bulunamadı.`, { error: 'DEVICE_NOT_FOUND' });
    await writeAuditLog(client, {
      action: 'DEVICE_TANK_MAPPED',
      targetType: 'hardware_device',
      targetId: deviceId,
      afterValue: { tankName }
    });
    return { deviceId: res.rows[0].device_id, tankName: res.rows[0].tank_name };
  });
}

export interface FuelStockByType {
  fuelType: string;
  group: string;
  isFuel: boolean;
  gtip: string;
  tankCount: number;
  currentStockLiters: number;
  dispensedLiters: number;
  transactionCount: number;
}

/**
 * FUEL-407 AC: "Stok ve raporlar yakıt tipi bazında ayrışmalıdır."
 * Tank stoğu (o anki) + son `days` günün ikmal toplamı, yakıt tipi bazında.
 */
export async function getFuelStockSummary(days: number): Promise<{ periodDays: number; byFuelType: FuelStockByType[] }> {
  return withTenant(async (client) => {
    const tankRows = await client.query(
      `SELECT COALESCE(fuel_type, 'Tanımsız') AS ft, COUNT(*)::int AS n, COALESCE(SUM(current_level_liters), 0)::numeric AS lvl
         FROM tanks GROUP BY COALESCE(fuel_type, 'Tanımsız')`
    );
    const txRows = await client.query(
      `SELECT COALESCE(fuel_type, 'Tanımsız') AS ft, COUNT(*)::int AS n, COALESCE(SUM(amount_liters), 0)::numeric AS lit
         FROM transactions WHERE created_at >= NOW() - ($1 || ' days')::interval
        GROUP BY COALESCE(fuel_type, 'Tanımsız')`,
      [String(days)]
    );
    const txMap = new Map<string, { n: number; lit: number }>();
    for (const r of txRows.rows) txMap.set(r.ft, { n: Number(r.n), lit: Number(r.lit) });

    const keys = new Set<string>([...tankRows.rows.map((r: any) => r.ft), ...txMap.keys()]);
    const byFuelType: FuelStockByType[] = [];
    for (const ft of keys) {
      const info = resolveFuelType(ft === 'Tanımsız' ? null : ft);
      const tank = tankRows.rows.find((r: any) => r.ft === ft);
      const tx = txMap.get(ft);
      byFuelType.push({
        fuelType: ft,
        group: info.group,
        isFuel: info.isFuel,
        gtip: info.gtip,
        tankCount: tank ? Number(tank.n) : 0,
        currentStockLiters: tank ? Math.round(Number(tank.lvl) * 100) / 100 : 0,
        dispensedLiters: tx ? Math.round(tx.lit * 100) / 100 : 0,
        transactionCount: tx ? tx.n : 0
      });
    }
    byFuelType.sort((a, b) => b.currentStockLiters - a.currentStockLiters);
    return { periodDays: days, byFuelType };
  });
}
