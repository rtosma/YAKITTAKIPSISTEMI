import { ForbiddenError } from '../../../utils/errors';
import { withTenant } from '../../withTenant';
import { isModuleOn, MODULE_LABELS } from '../../../modules/moduleGate';

export interface CompanySiteProfile {
  id: string;
  name: string;
  location: string;
  activeTanksCount: number;
  activeVehiclesCount: number;
}

export interface CompanyProfile {
  id: string;
  name: string;
  code: string | null;
  taxNumber: string;
  city: string | null;
  licenseStatus: string;
  licenseExpiry: string | null;
  modules: Record<string, boolean>;
  package: string;
  sites: CompanySiteProfile[];
  activeVehiclesCount: number;
  totalFuelThisMonth: number;
}

/**
 * Oturum açmış tenant'ın firma profilini döndürür.
 * - COMPANY_OWNER / SUPER_ADMIN: firmanın tüm şantiyelerini görür.
 * - SITE_MANAGER: yalnızca kendi şantiyesini (token'daki site_name) görür.
 * `companies` tablosu tenant kaydının kendisidir; RLS yerine doğrudan
 * id = tenantId ile filtrelenir, diğer tablolar tenant_id ile kısıtlanır.
 *
 * ARCH-101.2 düzeltmesi: bu fonksiyon önceden `withTenant()` DIŞINDA, çıplak
 * `pool.query` ile çalışıyordu — pool'un bağlandığı `postgres` kullanıcısı
 * superuser olduğundan bu üç sorgu RLS'i tamamen bypass edip yalnızca elle
 * yazılmış tenant_id/id eşleşmesine güveniyordu (bkz. git geçmişi). Artık
 * diğer tüm fonksiyonlarla aynı desende: app_user rolüne düşüp
 * app.current_tenant_id ayarlanmış bir transaction içinde çalışıyor.
 */
export async function getTenantCompanyProfile(opts?: { role?: string; siteName?: string }): Promise<CompanyProfile> {
  return withTenant(async (client, tenantId) => {
    const companyRes = await client.query(
      `SELECT id, name, tax_number, code, city, license_status, license_expiry, modules, package
       FROM companies WHERE id = $1`,
      [tenantId]
    );
    if (companyRes.rows.length === 0) throw new Error('COMPANY_NOT_FOUND');
    const c = companyRes.rows[0];

    const restrictSite = opts?.role === 'SITE_MANAGER' && opts?.siteName ? opts.siteName : null;

    const sitesRes = await client.query(
      `SELECT s.id, s.name, s.location,
         (SELECT COUNT(*)::int FROM tanks t   WHERE t.tenant_id = $1 AND t.site_name = s.name)   AS active_tanks_count,
         (SELECT COUNT(*)::int FROM vehicles v WHERE v.tenant_id = $1 AND v.site_name = s.name) AS active_vehicles_count
       FROM sites s
       WHERE s.tenant_id = $1 AND ($2::text IS NULL OR s.name = $2)
       ORDER BY s.name ASC`,
      [tenantId, restrictSite]
    );

    const vehRes = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM vehicles
       WHERE tenant_id = $1 AND ($2::text IS NULL OR site_name = $2)`,
      [tenantId, restrictSite]
    );

    return {
      id: c.id,
      name: c.name,
      code: c.code,
      taxNumber: c.tax_number,
      city: c.city,
      licenseStatus: c.license_status || 'AKTİF',
      licenseExpiry: c.license_expiry
        ? new Date(c.license_expiry).toISOString().slice(0, 10)
        : null,
      modules: c.modules || {},
      package: c.package || 'TEMEL',
      sites: sitesRes.rows.map((s) => ({
        id: s.id,
        name: s.name,
        location: s.location,
        activeTanksCount: s.active_tanks_count,
        activeVehiclesCount: s.active_vehicles_count
      })),
      activeVehiclesCount: vehRes.rows[0].cnt,
      totalFuelThisMonth: 0
    };
  });
}

/**
 * AI-502: `companies.modules` (SUPER_ADMIN'in TenantDetailModal'dan aç/kapa
 * yaptığı JSONB) üzerinden bir modülün bu tenant için etkin olup olmadığını
 * kontrol eder. Anahtar hiç yoksa (eski/önceden oluşturulmuş bir firma
 * kaydı) VARSAYILAN AÇIK sayılır — DEFAULT_MODULES (adminDb.ts) yeni
 * firmalarda zaten aiAnomaly:true ile başlıyor, burası yalnızca "false diye
 * AÇIKÇA işaretlenmiş" durumu kapalı sayıyor.
 */
export async function isTenantModuleEnabled(moduleName: string): Promise<boolean> {
  return withTenant(async (client, tenantId) => {
    const result = await client.query('SELECT modules FROM companies WHERE id = $1', [tenantId]);
    const modules: Record<string, boolean> = result.rows[0]?.modules || {};
    return modules[moduleName] !== false;
  });
}

/**
 * ARCH-106: çapraz şantiye ikmali, yetki tanımları API'de kapatılsa bile
 * cihaz/manuel ikmal yolunda MEVCUT izinlerle sürebilirdi — yetki kararının
 * verildiği iki noktada (createTransactionCore, authorizeDispenseRequestCore)
 * modül de sorulur. Kapalıysa "izin yok" yerine açık bir MODULE_DISABLED döner.
 */
export async function assertCrossSiteModuleEnabled(client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> }, tenantId: string, plate: string, targetSite: string): Promise<void> {
  const r = await client.query('SELECT modules FROM companies WHERE id = $1', [tenantId]);
  if (!isModuleOn(r.rows[0]?.modules, 'crossSiteAuth')) {
    throw new ForbiddenError(
      `'${plate}' plakalı araç '${targetSite}' şantiyesinden çapraz ikmal alamaz: "${MODULE_LABELS.crossSiteAuth}" modülü firmanız için etkin değil.`,
      { error: 'MODULE_DISABLED', module: 'crossSiteAuth' }
    );
  }
}
