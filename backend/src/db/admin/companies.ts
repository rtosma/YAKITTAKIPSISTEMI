import type { Pool, PoolClient } from 'pg';
import { pool } from '../postgresPool';
import { hashPassword } from '../../utils/password';
import { generateId } from '../../utils/id';
import { ConflictError } from '../../utils/errors';
import { generateTempPassword } from '../../utils/tempCredentials';
import { PACKAGE_MODULE_DEFAULTS, isPackageTier } from './packages';
import type { PackageTier } from './packages';

/**
 * SUPER_ADMIN'e özel, tek bir tenant'a kısıtlı OLMAYAN sorgular. Diğer
 * tenantDb.ts fonksiyonlarının aksine burada `SET LOCAL ROLE app_user` /
 * RLS akışı YOKTUR — `companies` tablosunun kendisi zaten RLS'siz (tenant
 * kaydının kendisidir), diğer tablolarda ise `pool` doğrudan superuser
 * (postgres) olarak bağlandığından RLS'i bypass eder; bu dosyadaki her route
 * routes.ts içinde authorizeRoles('SUPER_ADMIN') ile kilitlenmelidir.
 */

export interface AdminCompanySite {
  id: string;
  name: string;
  location: string;
  activeVehiclesCount: number;
  activeTanksCount: number;
}

export interface AdminCompanyProfile {
  id: string;
  name: string;
  code: string | null;
  taxNumber: string;
  city: string | null;
  licenseStatus: string;
  licenseExpiry: string | null;
  modules: Record<string, boolean>;
  package: PackageTier;
  sites: AdminCompanySite[];
  activeVehiclesCount: number;
  totalFuelThisMonth: number;
  /** FE-805: geliştirici panelindeki firma listesinde "son aktivite" sütunu — bu tenant'ın en son ikmal işleminin zamanı (hiç ikmal yoksa null). */
  lastActivityAt: string | null;
}

function slugifyCompanyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u')
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 32) || 'firma';
}

async function buildAdminCompanyProfile(c: any): Promise<AdminCompanyProfile> {
  // Bu 3 sorgu birbirinden bağımsız (hepsi yalnızca c.id ile filtreleniyor) —
  // sırayla await etmek yerine birlikte çalıştırılır. pool.query() her
  // çağrıda kendi bağlantısını aldığından (tek bir client üzerinde değil) bu
  // gerçekten paralel çalışır.
  const [sitesRes, vehRes, fuelRes, activityRes] = await Promise.all([
    pool.query(
      `SELECT s.id, s.name, s.location,
         (SELECT COUNT(*)::int FROM tanks t    WHERE t.tenant_id = $1 AND t.site_name = s.name) AS active_tanks_count,
         (SELECT COUNT(*)::int FROM vehicles v WHERE v.tenant_id = $1 AND v.site_name = s.name) AS active_vehicles_count
       FROM sites s WHERE s.tenant_id = $1 ORDER BY s.name ASC`,
      [c.id]
    ),
    pool.query('SELECT COUNT(*)::int AS cnt FROM vehicles WHERE tenant_id = $1', [c.id]),
    pool.query(
      `SELECT COALESCE(SUM(amount_liters), 0)::numeric AS total FROM transactions
       WHERE tenant_id = $1 AND created_at >= date_trunc('month', CURRENT_TIMESTAMP)`,
      [c.id]
    ),
    // FE-805: "son aktivite" — ayrı bir tracking mekanizması (ör. son giriş
    // zamanı) eklemek yerine, zaten var olan transactions.created_at'ten en
    // sonuncusu kullanılıyor (bu tenant'ın gerçekten kullanıldığının en
    // güvenilir göstergesi — bir giriş yapıp hiçbir şey yapmamaktan farklı olarak).
    pool.query('SELECT MAX(created_at) AS last FROM transactions WHERE tenant_id = $1', [c.id])
  ]);

  return {
    id: c.id,
    name: c.name,
    code: c.code,
    taxNumber: c.tax_number,
    city: c.city,
    licenseStatus: c.license_status || 'AKTİF',
    licenseExpiry: c.license_expiry ? new Date(c.license_expiry).toISOString().slice(0, 10) : null,
    modules: c.modules || {},
    package: isPackageTier(c.package) ? c.package : 'TEMEL',
    sites: sitesRes.rows.map((s) => ({
      id: s.id,
      name: s.name,
      location: s.location,
      activeTanksCount: s.active_tanks_count,
      activeVehiclesCount: s.active_vehicles_count
    })),
    activeVehiclesCount: vehRes.rows[0].cnt,
    totalFuelThisMonth: Number(fuelRes.rows[0].total),
    lastActivityAt: activityRes.rows[0].last ? new Date(activityRes.rows[0].last).toISOString() : null
  };
}

export async function getAllCompanies(): Promise<AdminCompanyProfile[]> {
  const companiesRes = await pool.query(
    `SELECT id, name, tax_number, code, city, license_status, license_expiry, modules, package FROM companies ORDER BY name ASC`
  );

  // Şirketler arası da bağımsız — hepsini birlikte kur (sırayla N tur yerine).
  return Promise.all(companiesRes.rows.map(buildAdminCompanyProfile));
}

// tenantDb.ts'deki createSiteWithManager (AUTH-204) İLE AYNI değer — o
// sabit dışa aktarılmadığından (private const) burada YİNELENDİ, tek bir
// paylaşılan "geçici parola" politikası kavramsal olarak İKİ farklı akışta.
const TEMP_PASSWORD_TTL_HOURS = 72;

export interface ProvisionedCompany extends AdminCompanyProfile {
  ownerUsername: string;
  /** ARCH-105 AC: "Üretilen parola yanıtta yalnızca BİR KEZ dönmeli." Bu satır bir daha üretilemez — kaybedilirse parola sıfırlama akışı kullanılır. */
  temporaryPassword: string;
  passwordExpiresAt: string;
}

/**
 * ARCH-105 (#24) — yeni bir kiracı (tenant) firma oluşturur: şirket kaydı +
 * ilk şantiye + COMPANY_OWNER giriş hesabı, TEK transaction'da (hata halinde
 * TAM geri alınır — kısmi/"yarım tenant" kalmaz).
 *
 * İlk parola: `createSiteWithManager`nin (AUTH-204, tenantDb.ts) AYNI
 * deseni — kriptografik rastgele geçici parola (generateTempPassword),
 * müşteri hesabı zorunlu parola değişikliğiyle (must_change_password) açılır,
 * düz metin yalnızca BU dönüş değerinde bir kez görünür, veritabanına yalnızca
 * hash yazılır. Önceki davranış (SABİT '123456') AUTH-204'ün kendi kod
 * yorumunda "aynı desen" olarak zaten işaret ediyordu ama hiç uygulanmamıştı.
 */
export async function createCompanyWithOwner(
  data: {
    name: string;
    city?: string;
    taxNumber?: string;
    package?: PackageTier;
  },
  actorUserId: string
): Promise<ProvisionedCompany> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const countRes = await client.query('SELECT COUNT(*)::int AS cnt FROM companies');
    const code = 'COMP-' + (countRes.rows[0].cnt + 1).toString().padStart(2, '0');
    const companyId = generateId('comp');
    const taxNumber = data.taxNumber?.trim() || '0000000000';
    const city = data.city?.trim() || 'İstanbul';
    const packageTier: PackageTier = isPackageTier(data.package) ? data.package : 'TEMEL';
    const initialModules = PACKAGE_MODULE_DEFAULTS[packageTier];

    try {
      await client.query(
        `INSERT INTO companies (id, name, tax_number, code, city, license_status, license_expiry, modules, package)
         VALUES ($1, $2, $3, $4, $5, 'AKTİF', $6, $7::jsonb, $8)`,
        [companyId, data.name.trim(), taxNumber, code, city, '2027-12-31', JSON.stringify(initialModules), packageTier]
      );
    } catch (err: any) {
      // AC: "VKN benzersiz olmalı; aynı VKN ile ikinci tenant açılmaya
      // çalışılırsa 409 dönmelidir." (uq_companies_tax_number — '0000000000'
      // yer tutucusu HARİÇ, bkz. schema.sql).
      if (err?.code === '23505' && String(err?.constraint).includes('tax_number')) {
        throw new ConflictError(`'${taxNumber}' VKN'si ile kayıtlı bir firma zaten var.`, { error: 'TAX_NUMBER_TAKEN' });
      }
      throw err;
    }

    const siteId = generateId('site');
    const siteName = `${data.name.trim()} Ana Şantiye`;
    await client.query(
      `INSERT INTO sites (id, tenant_id, name, location) VALUES ($1, $2, $3, $4)`,
      [siteId, companyId, siteName, city]
    );

    const usernameBase = slugifyCompanyName(data.name);
    let username = usernameBase;
    let suffix = 1;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const existing = await client.query('SELECT 1 FROM users WHERE username = $1', [username]);
      if (existing.rows.length === 0) break;
      username = `${usernameBase}${suffix++}`;
    }

    const temporaryPassword = generateTempPassword();
    const passwordHash = await hashPassword(temporaryPassword);
    const passwordExpiresAt = new Date(Date.now() + TEMP_PASSWORD_TTL_HOURS * 60 * 60 * 1000);
    const ownerId = generateId('usr');
    await client.query(
      `INSERT INTO users (id, tenant_id, username, password_hash, role, site_name, must_change_password, temp_password_expires_at)
       VALUES ($1, $2, $3, $4, 'COMPANY_OWNER', NULL, TRUE, $5)`,
      [ownerId, companyId, username, passwordHash, passwordExpiresAt.toISOString()]
    );

    // AC: "Oluşturma işlemi audit log'a TENANT_PROVISIONED olarak yazılmalıdır."
    // writeAuditLog() (utils/auditLog.ts) KULLANILAMAZ — çağıranın (SUPER_ADMIN)
    // AsyncLocalStorage tenant context'i YENİ oluşturulan tenant'a ait DEĞİLDİR
    // (SUPER_ADMIN hiçbir tenant'a bağlı değildir). Bunun yerine RLS bağlamı bu
    // transaction'a ÖZEL (SET LOCAL ile aynı etki) YENİ tenant'a ayarlanır —
    // withTenant() ile TAM AYNI mekanizma (bkz. db/withTenant.ts).
    await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [companyId]);
    await client.query(
      `INSERT INTO audit_logs (id, tenant_id, user_id, action, target_type, target_id, after_value)
       VALUES ($1, $2, $3, 'TENANT_PROVISIONED', 'company', $2, $4::jsonb)`,
      [
        generateId('audit'), companyId, actorUserId,
        JSON.stringify({ name: data.name.trim(), code, package: packageTier, city, ownerUsername: username })
      ]
    );

    await client.query('COMMIT');

    return {
      id: companyId,
      name: data.name.trim(),
      code,
      taxNumber,
      city,
      licenseStatus: 'AKTİF',
      licenseExpiry: '2027-12-31',
      modules: initialModules,
      package: packageTier,
      sites: [{ id: siteId, name: siteName, location: city, activeTanksCount: 0, activeVehiclesCount: 0 }],
      activeVehiclesCount: 0,
      totalFuelThisMonth: 0,
      lastActivityAt: null,
      ownerUsername: username,
      temporaryPassword,
      passwordExpiresAt: passwordExpiresAt.toISOString()
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * BILL-1703: `getTenantStore()`'a bağımlı `writeAuditLog` (utils/auditLog.ts)
 * burada kullanılamaz — bu dosyadaki fonksiyonlar tenant context AÇMADAN
 * (SUPER_ADMIN'in KENDİ tenant'ıyla değil, HEDEF firmayla) çalışır. Aynı
 * gerekçeyle zaten var olan `insertAuthAuditLog` (AUTH-207) ile AYNI desen,
 * ama target_type sabit kodlu olmadığından genel amaçlı.
 */
export async function insertCompanyAuditLog(
  tenantId: string,
  actorUserId: string,
  action: string,
  targetType: string,
  targetId: string,
  beforeValue: Record<string, unknown> | null,
  afterValue: Record<string, unknown> | null,
  // Çağıran bir transaction içindeyse denetim kaydı da AYNI transaction'a
  // girmeli — işlem geri alınırsa "yapıldı" diyen bir kayıt kalmasın.
  db: Pool | PoolClient = pool
): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs (id, tenant_id, user_id, action, target_type, target_id, before_value, after_value)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb)`,
    [generateId('audit'), tenantId, actorUserId, action, targetType, targetId, JSON.stringify(beforeValue), JSON.stringify(afterValue)]
  );
}

export async function getCompanyModuleAddonNames(tenantId: string): Promise<string[]> {
  const res = await pool.query('SELECT module_name FROM company_module_addons WHERE tenant_id = $1', [tenantId]);
  return res.rows.map((r) => r.module_name);
}

export async function updateCompanyAdmin(
  id: string,
  data: {
    licenseStatus?: string;
    licenseExpiry?: string | null;
    package?: PackageTier;
    modules?: Partial<Record<string, boolean>>;
  },
  actorUserId: string
): Promise<AdminCompanyProfile> {
  const current = await pool.query('SELECT license_status, license_expiry, package, modules FROM companies WHERE id = $1', [id]);
  if (current.rows.length === 0) throw new Error('Firma bulunamadı.');
  const before = current.rows[0];

  // BILL-1701: paket değişimi `modules`'u o paketin VARSAYILAN demedine
  // sıfırlar — admin aynı istekte açık `modules` de göndermişse (ör. paketi
  // değiştirirken tek bir özelliği manuel açık bırakmak), o üzerine biner.
  // BILL-1703: ek modül satın alımları (company_module_addons) paket
  // değişiminden ETKİLENMEMELİ — paket varsayılanlarının HEMEN üstüne,
  // admin'in açık `modules`'undan ÖNCE uygulanır (admin yine de bilerek
  // bir addon'u bu istekte kapatmak isterse en son o kazanır).
  let baseModules = isPackageTier(data.package) ? PACKAGE_MODULE_DEFAULTS[data.package] : before.modules || {};
  if (isPackageTier(data.package)) {
    const addonNames = await getCompanyModuleAddonNames(id);
    if (addonNames.length > 0) {
      baseModules = { ...baseModules, ...Object.fromEntries(addonNames.map((m) => [m, true])) };
    }
  }
  const mergedModules = data.package || data.modules ? { ...baseModules, ...(data.modules || {}) } : undefined;

  const fields: string[] = [];
  const values: any[] = [];
  let idx = 1;

  if (data.licenseStatus) {
    fields.push(`license_status = $${idx++}`);
    values.push(data.licenseStatus);
  }
  if (data.licenseExpiry !== undefined) {
    fields.push(`license_expiry = $${idx++}`);
    values.push(data.licenseExpiry);
  }
  if (isPackageTier(data.package)) {
    fields.push(`package = $${idx++}`);
    values.push(data.package);
  }
  if (mergedModules) {
    fields.push(`modules = $${idx++}::jsonb`);
    values.push(JSON.stringify(mergedModules));
  }

  if (fields.length === 0) throw new Error('Güncellenecek alan bulunamadı.');

  values.push(id);
  await pool.query(`UPDATE companies SET ${fields.join(', ')} WHERE id = $${idx}`, values);

  // BILL-1703 AC: "manuel modül aktivasyonlarının audit'lenmesi" — bu uç
  // (PATCH /companies/:id) şimdiye kadar HİÇ audit_logs'a yazmıyordu.
  await insertCompanyAuditLog(id, actorUserId, 'COMPANY_ADMIN_UPDATE', 'company', id, before, {
    licenseStatus: data.licenseStatus ?? before.license_status,
    licenseExpiry: data.licenseExpiry !== undefined ? data.licenseExpiry : before.license_expiry,
    package: isPackageTier(data.package) ? data.package : before.package,
    modules: mergedModules ?? before.modules
  });

  const all = await getAllCompanies();
  const updated = all.find((c) => c.id === id);
  if (!updated) throw new Error('Firma bulunamadı.');
  return updated;
}

// ============================================================================
// BILL-1703 — Ek Modül Satın Alımları (Paket Bağımsız, Kalıcı)
// ============================================================================

export interface CompanyModuleAddon {
  moduleName: string;
  addedAt: string;
  addedBy: string;
}
