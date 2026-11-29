import { pool } from '../postgresPool';
import { getCompanyModuleAddonNames, insertCompanyAuditLog } from './companies';
import type { CompanyModuleAddon } from './companies';
import { PACKAGE_MODULE_DEFAULTS, isModuleName, isPackageTier } from './packages';
import type { PackageTier } from './packages';

export async function getCompanyModuleAddons(tenantId: string): Promise<CompanyModuleAddon[]> {
  const res = await pool.query(
    'SELECT module_name, added_at, added_by FROM company_module_addons WHERE tenant_id = $1 ORDER BY added_at ASC',
    [tenantId]
  );
  return res.rows.map((r) => ({ moduleName: r.module_name, addedAt: r.added_at, addedBy: r.added_by }));
}

/**
 * Bir modülü firmanın PAKETİNDEN bağımsız olarak kalıcı şekilde açar —
 * hemen `companies.modules`'a da yazılır (etkisi ANINDA başlar), VE
 * company_module_addons'a kaydedilir (paket değiştiğinde/yeniden
 * uygulandığında kaybolmasın diye, bkz. updateCompanyAdmin/reapplyPackageDefaults).
 */
export async function addCompanyModuleAddon(tenantId: string, moduleName: string, actorUserId: string): Promise<void> {
  if (!isModuleName(moduleName)) throw new Error(`Geçersiz modül adı: ${moduleName}`);
  const companyRes = await pool.query('SELECT modules FROM companies WHERE id = $1', [tenantId]);
  if (companyRes.rows.length === 0) throw new Error('Firma bulunamadı.');

  await pool.query(
    `INSERT INTO company_module_addons (tenant_id, module_name, added_by) VALUES ($1, $2, $3)
     ON CONFLICT (tenant_id, module_name) DO NOTHING`,
    [tenantId, moduleName, actorUserId]
  );
  const beforeModules = companyRes.rows[0].modules || {};
  const afterModules = { ...beforeModules, [moduleName]: true };
  await pool.query('UPDATE companies SET modules = $1::jsonb WHERE id = $2', [JSON.stringify(afterModules), tenantId]);

  await insertCompanyAuditLog(tenantId, actorUserId, 'MODULE_ADDON_GRANTED', 'company_module_addon', moduleName, { modules: beforeModules }, { modules: afterModules });
}

/**
 * Ek modülü kaldırır — `companies.modules`'daki değeri KÖRÜ KÖRÜNE false
 * yapmaz, firmanın PAKETİNİN o modül için varsayılanına DÖNDÜRÜR (paket zaten
 * o modülü içeriyorsa addon'u kaldırmak erişimi KESMEMELİ).
 */
export async function removeCompanyModuleAddon(tenantId: string, moduleName: string, actorUserId: string): Promise<void> {
  const companyRes = await pool.query('SELECT package, modules FROM companies WHERE id = $1', [tenantId]);
  if (companyRes.rows.length === 0) throw new Error('Firma bulunamadı.');
  const packageTier: PackageTier = isPackageTier(companyRes.rows[0].package) ? companyRes.rows[0].package : 'TEMEL';

  const deleteRes = await pool.query('DELETE FROM company_module_addons WHERE tenant_id = $1 AND module_name = $2', [tenantId, moduleName]);
  if (deleteRes.rowCount === 0) return; // zaten addon değildi — no-op

  const beforeModules = companyRes.rows[0].modules || {};
  const afterModules = { ...beforeModules, [moduleName]: PACKAGE_MODULE_DEFAULTS[packageTier][moduleName] ?? false };
  await pool.query('UPDATE companies SET modules = $1::jsonb WHERE id = $2', [JSON.stringify(afterModules), tenantId]);

  await insertCompanyAuditLog(tenantId, actorUserId, 'MODULE_ADDON_REVOKED', 'company_module_addon', moduleName, { modules: beforeModules }, { modules: afterModules });
}

// ============================================================================
// BILL-1703 — Paket Varsayılanlarının Mevcut Firmalara Kontrollü Yayılması
// ============================================================================

export interface PackageReapplyResult {
  companyId: string;
  companyName: string;
  changed: boolean;
  before: Record<string, boolean>;
  after: Record<string, boolean>;
}

/**
 * Bir paket tanımı (PACKAGE_MODULE_DEFAULTS) DEĞİŞTİĞİNDE (kod değişikliği,
 * deploy), o paketteki firmalar OTOMATİK/sessizce güncellenmez — BILL-1702
 * AC'sindeki "ani kesinti yok" ilkesiyle aynı ruh: SUPER_ADMIN bu fonksiyonu
 * BİLEREK/açıkça tetiklemeli (routes.ts'te ayrı bir uç). Her firma için
 * `modules = { ...PAKET_VARSAYILANI, ...ekModülAddonları }` olarak YENİDEN
 * kurulur — addon'lar HER ZAMAN hayatta kalır, ama daha önce elle yapılmış
 * (addon olmayan) ad-hoc `modules` override'ları bu işlemde KASITLI olarak
 * silinir (paket tanımının otoritesini geri kazanması budur).
 */
export async function reapplyPackageDefaults(packageTier: PackageTier, actorUserId: string): Promise<PackageReapplyResult[]> {
  const companiesRes = await pool.query('SELECT id, name, modules FROM companies WHERE package = $1', [packageTier]);
  const results: PackageReapplyResult[] = [];

  for (const row of companiesRes.rows) {
    const addonNames = await getCompanyModuleAddonNames(row.id);
    const newModules = {
      ...PACKAGE_MODULE_DEFAULTS[packageTier],
      ...Object.fromEntries(addonNames.map((m) => [m, true]))
    };
    const beforeModules = row.modules || {};
    const changed = JSON.stringify(beforeModules) !== JSON.stringify(newModules);

    if (changed) {
      await pool.query('UPDATE companies SET modules = $1::jsonb WHERE id = $2', [JSON.stringify(newModules), row.id]);
      await insertCompanyAuditLog(row.id, actorUserId, 'PACKAGE_DEFAULTS_REAPPLIED', 'company', row.id, { modules: beforeModules }, { modules: newModules });
    }

    results.push({ companyId: row.id, companyName: row.name, changed, before: beforeModules, after: newModules });
  }

  return results;
}
