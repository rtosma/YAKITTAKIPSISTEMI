import { pool } from '../postgresPool';
import { logger } from '../../utils/logger';
import type { ModuleName } from '../../modules/moduleGate';

/**
 * AI-502 — index.ts'teki haftalık tüketim anomali süpürücüsünün, hangi
 * tenant'lar için analiz üreteceğini bulmak için kullandığı sistem geneli
 * sorgu (yukarıdaki getAllHardwareDevices ile AYNI gerekçe: bir bakım işi,
 * tek bir tenant context'ine kısıtlı değil). `modules->>'aiAnomaly'` NULL
 * (hiç ayarlanmamış) VEYA 'true' ise dahil edilir — yalnızca AÇIKÇA
 * 'false' yapılmış tenant'lar hariç tutulur (bkz. tenantDb.ts
 * isTenantModuleEnabled'daki AYNI varsayılan-açık mantığı).
 */
export async function getAllTenantIdsWithAiAnomalyEnabled(): Promise<string[]> {
  return getAllTenantIdsWithModuleEnabled('aiAnomaly');
}

/**
 * ARCH-106 Teknik Not: "Modül kapalıyken ilgili tekrarlı job'lar da durmalı;
 * yalnızca API'yi kapatmak yetmez." Modüle özgü süpürücüler (index.ts) tenant
 * listesini buradan alır. isModuleOn ile AYNI anlam: yalnızca açıkça `false`
 * kapalı sayılır.
 */
export async function getAllTenantIdsWithModuleEnabled(module: ModuleName): Promise<string[]> {
  const result = await pool.query(
    `SELECT id FROM companies WHERE (modules->>$1) IS DISTINCT FROM 'false'`,
    [module]
  );
  return result.rows.map((r) => r.id);
}

/**
 * ARCH-106 — HTTP isteği DIŞINDAKİ yüksek frekanslı yollar (MQTT telemetri →
 * AI-501 hırsızlık motoru) için modül durumu. Her sensör mesajında DB'ye
 * gitmemek için süreç içi kısa TTL'li önbellek: değişiklik en geç TTL kadar
 * sonra etkili olur (AC: "60 saniye içinde tüm sunucu örneklerinde").
 * Okuma hatasında önbellekteki son değer, o da yoksa "açık" kullanılır —
 * geçici bir DB kesintisi hırsızlık tespitini sessizce kapatmasın.
 */
const MODULE_CACHE_TTL_MS = 30_000;
const tenantModuleCache = new Map<string, { modules: Record<string, unknown>; at: number }>();

export async function isModuleEnabledForTenantCached(tenantId: string, module: ModuleName): Promise<boolean> {
  const hit = tenantModuleCache.get(tenantId);
  if (hit && Date.now() - hit.at < MODULE_CACHE_TTL_MS) return hit.modules[module] !== false;
  try {
    const r = await pool.query('SELECT modules FROM companies WHERE id = $1', [tenantId]);
    const modules = (r.rows[0]?.modules ?? {}) as Record<string, unknown>;
    tenantModuleCache.set(tenantId, { modules, at: Date.now() });
    return modules[module] !== false;
  } catch (err) {
    logger.warn({ err, tenantId, module }, '[ARCH-106] Modül durumu okunamadı; son bilinen değer / açık varsayıldı.');
    return hit ? hit.modules[module] !== false : true;
  }
}

/**
 * FUEL-402.1 — kota dönem sıfırlama sweep'i (index.ts) hangi tenant'lar için
 * çalışacağını buradan alır. getAllHardwareDevices ile AYNI gerekçe: sistem
 * geneli bir bakım işi, tek tenant context'ine kısıtlı değil.
 */
export async function getAllTenantIds(): Promise<string[]> {
  const result = await pool.query('SELECT id FROM companies');
  return result.rows.map((r) => r.id);
}
