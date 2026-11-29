import { withTenant } from '../../withTenant';

// FE-815 Kapsam: "Alarm atama." updateAlarm'ın assigneeId'si zaten var olan
// bir `users.id`'yi şart koşuyor ama bu tenant'ın kullanıcılarını (isim/rol
// görmek için) döndüren HİÇBİR uç yoktu — atama dropdown'u yalnızca ham
// kullanıcı ID'si olmadan kurulamazdı. Parola/hash hiç seçilmiyor.
export interface TenantUserRecord {
  id: string;
  username: string;
  role: string;
  siteName: string | null;
}
export async function getTenantUsers(): Promise<TenantUserRecord[]> {
  return withTenant(async (client) => {
    const res = await client.query(
      `SELECT id, username, role, site_name FROM users ORDER BY role, username`
    );
    return res.rows.map((r) => ({ id: r.id, username: r.username, role: r.role, siteName: r.site_name }));
  });
}
