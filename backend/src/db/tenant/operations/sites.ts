import { ConflictError, NotFoundError } from '../../../utils/errors';
import { generateId } from '../../../utils/id';
import { hashPassword } from '../../../utils/password';
import { generateReadableUsername, generateTempPassword } from '../../../utils/tempCredentials';
import { writeAuditLog } from '../../../utils/auditLog';
import { withTenant } from '../../withTenant';

export interface SiteRecord {
  id: string;
  tenant_id: string;
  name: string;
  location: string;
  created_at: Date;
}

export async function getTenantSites(): Promise<string[]> {
  return withTenant(async (client) => {
    // RLS will ensure we only see the current tenant's data in these queries
    const result = await client.query(`
      SELECT DISTINCT site_name FROM (
        SELECT name AS site_name FROM sites
        UNION
        SELECT site_name FROM users WHERE site_name IS NOT NULL
        UNION
        SELECT site_name FROM tanks WHERE site_name IS NOT NULL
        UNION
        SELECT site_name FROM vehicles WHERE site_name IS NOT NULL
        UNION
        SELECT site_name FROM drivers WHERE site_name IS NOT NULL
      ) AS all_sites
      ORDER BY site_name ASC
    `);

    return result.rows.map(row => row.site_name);
  });
}

export interface TenantSiteDetail {
  id: string;
  name: string;
  location: string;
}

// FE-807: getTenantSites() (üstte) BİLEREK bir string[] — vehicles/tanks/
// drivers/users'ta REFERANS edilen ama `sites` tablosunda hiç kaydı olmayan
// "hayalet" şantiye adlarını da (dropdown/filtre amaçlı) kapsıyor; onu zengin
// kayıtlara çevirmek uygulama genelindeki TÜM tüketicilerini (filtre/dropdown)
// kırardı. Bu yüzden AYRI, dar amaçlı bir sorgu: yalnızca GERÇEKTEN `sites`
// tablosunda kaydı olan şantiyelerin id/ad/konumunu döner (SitesPage'in kart
// listesi için — AUTH-204'ün kaydettiği GERÇEK location'ı göstermek için).
export async function getTenantSiteDetails(): Promise<TenantSiteDetail[]> {
  return withTenant(async (client) => {
    const result = await client.query(
      `SELECT id, name, location FROM sites ORDER BY name ASC`
    );
    return result.rows.map((row) => ({ id: row.id, name: row.name, location: row.location || 'Türkiye' }));
  });
}

export interface ProvisionedSite {
  site: SiteRecord;
  username: string;
  temporaryPassword: string;
  passwordExpiresAt: string;
}

const TEMP_PASSWORD_TTL_HOURS = 72;

/**
 * AUTH-204 — "Yeni şantiye ekle" TEK işlemde hem şantiyeyi HEM de o
 * şantiyenin SITE_MANAGER kullanıcısını (okunabilir kullanıcı adı + rastgele
 * geçici parola) oluşturur, aynı transaction'da (biri başarısızsa ikisi de
 * geri alınır). Geçici parola yalnızca burada, TEK SEFERLİK olarak düz metin
 * döner — veritabanında yalnızca hash'i tutulur, sonradan görüntüleme ucu
 * kasıtlı olarak YOK.
 *
 * AUTH-203: SITE_CREATED + USER_PROVISIONED denetim kayıtları aynı
 * transaction'da yazılır — audit_logs INSERT'i başarısız olursa (örn. DB
 * kısıtlaması) TÜM işlem (şantiye + kullanıcı dahil) rollback olur.
 */
export async function createSiteWithManager(siteName: string, location: string = 'Türkiye'): Promise<ProvisionedSite> {
  return withTenant(async (client, tenantId) => {
    const existingSite = await client.query('SELECT id FROM sites WHERE tenant_id = $1 AND name = $2', [tenantId, siteName]);
    if (existingSite.rows.length > 0) {
      throw new ConflictError(`'${siteName}' adında bir şantiye zaten mevcut.`);
    }

    const siteId = generateId('site');
    const siteResult = await client.query(
      `INSERT INTO sites (id, tenant_id, name, location) VALUES ($1, $2, $3, $4) RETURNING *`,
      [siteId, tenantId, siteName, location]
    );

    // `users.username` tüm tenant'lar genelinde UNIQUE — çakışırsa artan
    // sayısal sonek eklenir (bkz. adminDb.ts'teki createCompanyWithOwner'da
    // kurulan aynı desen).
    const usernameBase = generateReadableUsername(siteName);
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
    const userId = generateId('usr');

    await client.query(
      `INSERT INTO users (id, tenant_id, username, password_hash, role, site_name, must_change_password, temp_password_expires_at)
       VALUES ($1, $2, $3, $4, 'SITE_MANAGER', $5, TRUE, $6)`,
      [userId, tenantId, username, passwordHash, siteName, passwordExpiresAt.toISOString()]
    );

    await writeAuditLog(client, {
      action: 'SITE_CREATED',
      targetType: 'site',
      targetId: siteId,
      afterValue: { name: siteName, location }
    });
    await writeAuditLog(client, {
      action: 'USER_PROVISIONED',
      targetType: 'user',
      targetId: userId,
      afterValue: { username, role: 'SITE_MANAGER', siteName, mustChangePassword: true }
    });

    return {
      site: siteResult.rows[0],
      username,
      temporaryPassword,
      passwordExpiresAt: passwordExpiresAt.toISOString()
    };
  });
}

export async function deleteTenantSite(siteName: string): Promise<boolean> {
  return withTenant(async (client) => {
    // TEST-1003'te deleteVehicle/deleteDriver/deleteTank'ta yakalanan aynı
    // desen: silinen satır sayısı kontrol edilmezse var olmayan (ya da RLS'in
    // gizlediği başka bir tenant'a ait) bir şantiye adı için bile yanıltıcı
    // bir "başarılı" dönülür.
    const result = await client.query('DELETE FROM sites WHERE name = $1', [siteName]);
    if (result.rowCount === 0) throw new NotFoundError('Şantiye bulunamadı veya yetkiniz yok.');

    // Disassociate site_name from vehicles, drivers, tanks, users
    await client.query("UPDATE vehicles SET site_name = 'Atanmadı' WHERE site_name = $1", [siteName]);
    await client.query("UPDATE drivers SET site_name = 'Atanmadı' WHERE site_name = $1", [siteName]);
    await client.query("UPDATE tanks SET site_name = 'Atanmadı' WHERE site_name = $1", [siteName]);
    await client.query("UPDATE users SET site_name = NULL WHERE site_name = $1", [siteName]);

    return true;
  });
}

// ============================================================================
// AI-504: MESAİ DIŞI / GECE ALIMI + KISA ARALIKLI MÜKERRER ALIM TESPİTİ
// ============================================================================

export const DEFAULT_WORKING_HOURS = {
  start_minute: 420,   // 07:00
  end_minute: 1140,    // 19:00
  working_days: [1, 2, 3, 4, 5, 6] as number[], // Pzt-Cmt
  is_24_7: false,
  rapid_repeat_window_minutes: 30
};

export interface SiteWorkingHoursRecord {
  id: string;
  tenant_id: string;
  site_name: string;
  start_minute: number;
  end_minute: number;
  working_days: number[];
  is_24_7: boolean;
  rapid_repeat_window_minutes: number;
  updated_by: string;
  updated_at: string;
  created_at: string;
}

export async function setSiteWorkingHours(
  siteName: string,
  data: { startMinute: number; endMinute: number; workingDays: number[]; is247: boolean; rapidRepeatWindowMinutes: number },
  updatedByUserId: string
): Promise<SiteWorkingHoursRecord> {
  return withTenant(async (client, tenantId) => {
    const res = await client.query(
      `INSERT INTO site_working_hours
         (id, tenant_id, site_name, start_minute, end_minute, working_days, is_24_7, rapid_repeat_window_minutes, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (tenant_id, site_name) DO UPDATE SET
         start_minute = EXCLUDED.start_minute,
         end_minute = EXCLUDED.end_minute,
         working_days = EXCLUDED.working_days,
         is_24_7 = EXCLUDED.is_24_7,
         rapid_repeat_window_minutes = EXCLUDED.rapid_repeat_window_minutes,
         updated_by = EXCLUDED.updated_by,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [
        generateId('swh'), tenantId, siteName, data.startMinute, data.endMinute,
        data.workingDays, data.is247, data.rapidRepeatWindowMinutes, updatedByUserId
      ]
    );
    await writeAuditLog(client, {
      action: 'SITE_WORKING_HOURS_SET',
      targetType: 'site_working_hours',
      targetId: siteName,
      afterValue: { ...data }
    });
    return res.rows[0];
  });
}

export async function getSiteWorkingHours(siteName: string): Promise<SiteWorkingHoursRecord & { isDefault: boolean }> {
  return withTenant(async (client, tenantId) => {
    const res = await client.query('SELECT * FROM site_working_hours WHERE site_name = $1', [siteName]);
    if (res.rows.length > 0) return { ...res.rows[0], isDefault: false };
    return {
      id: '', tenant_id: tenantId, site_name: siteName,
      ...DEFAULT_WORKING_HOURS,
      updated_by: '', updated_at: '', created_at: '', isDefault: true
    };
  });
}
