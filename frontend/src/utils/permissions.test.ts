import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACTIONS, ActionKey, ROLE_GROUPS, homePathForRole, roleAllowed, permissionGranted, PANELS, homePathFor, type Permission } from './permissions';
import type { UserRole } from '../context/AppContext';
import { ROLE_DEFINITIONS } from '../../../backend/src/auth/roles';
import { hasPermission, permissionListOf } from '../../../backend/src/auth/resolvePermissions';

/**
 * TEST_PLAN.md §3.2 — FE-803 yetki matrisi ↔ backend sözleşmesi.
 *
 * İki yönde de kayma gerçek bir hata:
 *  - FE daha GENİŞ → kullanıcı butonu görür, basınca 403 alır.
 *  - FE daha DAR  → yetkili kullanıcı işlemi hiç göremez (sessiz özellik kaybı).
 *
 * Kaynak: backend'in yetki matrisi snapshot'ı (backend/scripts/authz-snapshot.json,
 * `npm run authz:snapshot`). Snapshot her ucun ETKİN rol kümesini tutar —
 * requirePermission + rol kalıtımının ETKİN sonucunu tutar; bu yüzden
 * backend'in yetki mekanizması değişse de bu test kırılmaz, yalnızca ERİŞİM
 * değişirse kırılır. CI'da backend'i çalıştırmadan, saniyeler içinde.
 */

const SNAPSHOT_PATH = resolve(__dirname, '../../../backend/scripts/authz-snapshot.json');

/** "METHOD /path" → izin verilen roller (dizi) ya da JWT dışı kimlik ("PUBLIC", "hardwareAuthMiddleware"...). */
const snapshot: Record<string, string[] | string> = JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8'));

/** Her FE işleminin karşılık geldiği backend uçları (permissions.ts yorumlarıyla aynı). */
const ACTION_ENDPOINTS: Record<ActionKey, string[]> = {
  CREATE_COMPANY: ['POST /companies'],
  TOGGLE_COMPANY_MODULE: ['PATCH /companies/:id'],
  SET_COMPANY_LICENSE: ['PATCH /companies/:id'],
  MANAGE_SITES: ['POST /sites', 'DELETE /sites/:siteName'],
  MANAGE_FLEET: ['vehicles', 'drivers', 'tanks'].flatMap((r) => [`POST /${r}`, `PUT /${r}/:id`, `DELETE /${r}/:id`]),
  MANAGE_CROSS_SITE: ['POST /cross-site-permissions', 'PATCH /cross-site-permissions/:id'],
  DISPENSE_FUEL: ['POST /dispense'],
  MANAGE_HARDWARE: ['GET /hardware-devices', 'POST /hardware-devices', 'POST /hardware-devices/:deviceId/block'],
  VIEW_AUDIT_LOG: ['GET /audit-logs']
};

const ROLE_GROUP_ENDPOINTS: Partial<Record<keyof typeof ROLE_GROUPS, string>> = {
  ADMIN: 'GET /companies',
  SITE_PANEL: 'POST /dispense'
};

const sorted = (roles: readonly string[]) => [...new Set(roles)].sort();

describe('FE-803 yetki matrisi ↔ backend yetki snapshot sözleşmesi', () => {
  /** Uç snapshot'ta var ve kullanıcı JWT'siyle korunuyor mu? Rol listesini döndürür. */
  function rolesOf(endpoint: string): string[] {
    const access = snapshot[endpoint];
    expect(access, `${endpoint} snapshot'ta yok (rota adı değişti mi?)`).toBeDefined();
    expect(Array.isArray(access), `${endpoint} kullanıcı JWT'siyle korunmuyor: ${String(access)}`).toBe(true);
    return access as string[];
  }

  it('snapshot gerçekten okunuyor (boş dosyayla sahte geçiş yok)', () => {
    expect(Object.keys(snapshot).length).toBeGreaterThan(100);
    expect(snapshot['GET /companies']).toEqual(['SUPER_ADMIN']);
  });

  for (const [action, endpoints] of Object.entries(ACTION_ENDPOINTS) as [ActionKey, string[]][]) {
    it(`${action} backend'in izin verdiği rollerle birebir aynı`, () => {
      for (const endpoint of endpoints) {
        expect(sorted(ACTIONS[action]), `${action} ↔ ${endpoint}`).toEqual(sorted(rolesOf(endpoint)));
      }
    });
  }

  for (const [group, endpoint] of Object.entries(ROLE_GROUP_ENDPOINTS) as [keyof typeof ROLE_GROUPS, string][]) {
    it(`ROLE_GROUPS.${group} ↔ ${endpoint}`, () => {
      expect(sorted(ROLE_GROUPS[group])).toEqual(sorted(rolesOf(endpoint)));
    });
  }
});

describe('roleAllowed / homePathForRole', () => {
  it('rol yoksa hiçbir işleme izin vermez', () => {
    for (const allowed of Object.values(ACTIONS)) expect(roleAllowed(undefined, allowed)).toBe(false);
  });

  it('listede olmayan rol reddedilir, olan kabul edilir', () => {
    expect(roleAllowed('PUMP_OPERATOR', ACTIONS.MANAGE_FLEET)).toBe(false);
    expect(roleAllowed('SITE_MANAGER', ACTIONS.MANAGE_FLEET)).toBe(true);
    expect(roleAllowed('COMPANY_OWNER', ACTIONS.CREATE_COMPANY)).toBe(false);
  });

  it('her rolün ana sayfası kendi girebildiği rota grubunda (403 → ana sayfa döngüsü yok)', () => {
    const groupOfPath: Record<string, readonly string[]> = {
      '/admin': ROLE_GROUPS.ADMIN,
      '/panel': ROLE_GROUPS.PANEL,
      '/santiye-panel': ROLE_GROUPS.SITE_PANEL
    };
    for (const role of ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER', 'PUMP_OPERATOR'] as const) {
      const home = homePathForRole(role);
      expect(groupOfPath[home], `${role} → ${home}`).toContain(role);
    }
    expect(homePathForRole(undefined)).toBe('/');
  });

  it('permissionGranted: liste yoksa (eski oturum) reddeder, varsa içeriğe bakar', () => {
    expect(permissionGranted(undefined, 'companies.view')).toBe(false);
    expect(permissionGranted([], 'companies.view')).toBe(false);
    expect(permissionGranted(['system.view'], 'companies.view')).toBe(false);
    expect(permissionGranted(['companies.view'], 'companies.view')).toBe(true);
  });
});

const ROLES = Object.keys(ROLE_DEFINITIONS);
/** Backend'in kendi çözümleyicisine göre bu izne sahip roller (kalıtım dahil). */
const rolesWith = (p: Permission) => ROLES.filter((r) => hasPermission(r, p)).sort();
const snapshotRoles = (endpoint: string) => sorted(snapshot[endpoint] as string[]);

describe('PANELS ↔ backend', () => {
  it('ADMIN paneli GET /companies ile aynı rollere açık', () => {
    expect(rolesWith(PANELS.ADMIN)).toEqual(snapshotRoles('GET /companies'));
  });
  it('SITE paneli POST /dispense ile aynı rollere açık', () => {
    expect(rolesWith(PANELS.SITE)).toEqual(snapshotRoles('POST /dispense'));
  });
  it('COMPANY paneli bugünkü gibi yalnızca COMPANY_OWNER ve SUPER_ADMIN (hiçbir uç bu izni istemez → davranış kilidi)', () => {
    expect(rolesWith(PANELS.COMPANY)).toEqual(['COMPANY_OWNER', 'SUPER_ADMIN']);
  });
  it('geçiş kilidi: PANELS eski ROLE_GROUPS ile birebir aynı (FE-3 ile silinecek)', () => {
    expect(rolesWith(PANELS.ADMIN)).toEqual(sorted(ROLE_GROUPS.ADMIN));
    expect(rolesWith(PANELS.COMPANY)).toEqual(sorted(ROLE_GROUPS.PANEL));
    expect(rolesWith(PANELS.SITE)).toEqual(sorted(ROLE_GROUPS.SITE_PANEL));
  });
});

describe('homePathFor', () => {
  it('her rol, eski homePathForRole ile aynı ana sayfaya gider (geçiş kilidi)', () => {
    for (const role of ROLES) {
      expect(homePathFor(permissionListOf(role)), role).toBe(homePathForRole(role as UserRole));
    }
  });
  it('ana sayfa, kullanıcının girebildiği bir panel (403 → ana sayfa → 403 döngüsü yok)', () => {
    const panelOf: Record<string, Permission> = { '/admin': PANELS.ADMIN, '/panel': PANELS.COMPANY, '/santiye-panel': PANELS.SITE };
    for (const role of ROLES) {
      const home = homePathFor(permissionListOf(role));
      if (home !== '/') expect(hasPermission(role, panelOf[home]), `${role} → ${home}`).toBe(true);
    }
  });
  it('izin listesi yoksa ya da boşsa ana sayfa /', () => {
    expect(homePathFor(undefined)).toBe('/');
    expect(homePathFor([])).toBe('/');
  });
});

/**
 * FE'nin bir butonu/çağrıyı gate ettiği her izin → o iznin koruduğu backend uçları.
 * FE ve backend aynı izni sormalı; bu tablo, iznin gerçekten o ucu açtığını snapshot'la kanıtlar.
 * FE'de yeni bir can('...') eklerken buraya da satır ekle.
 */
const FE_PERMISSION_ENDPOINTS: Partial<Record<Permission, string[]>> = {
  'companies.view': ['GET /companies'],
  'companies.update': ['PATCH /companies/:id'],
  'devices.viewAll': ['GET /devices'],
  'system.view': ['GET /admin/system-metrics'],
  'fuel.dispense': ['POST /dispense'],
  'rfidCards.view': ['GET /rfid-cards/denylist'],
  'hardwareDevices.view': ['GET /hardware-devices'],
  'hardwareDevices.claim': ['GET /devices/claim-codes'],
  'quotas.view': ['GET /quotas'],
  'operationsReports.view': ['REPORT rep-715-mahsup'],
  'compliance.view': ['GET /fleet/compliance/dashboard'],
  'vehicles.manage': ['PUT /vehicles/:id'],
  'drivers.manage': ['PUT /drivers/:id'],
  'meters.remind': ['POST /meter-readings/missing/remind'],
  'despatch.view': ['GET /transactions/:id/e-irsaliye/status'],
};

describe('FE izinleri ↔ backend uçları', () => {
  for (const [permission, endpoints] of Object.entries(FE_PERMISSION_ENDPOINTS) as [Permission, string[]][]) {
    it(`${permission} → ${endpoints.join(', ')}`, () => {
      for (const endpoint of endpoints) {
        expect(rolesWith(permission), `${permission} ↔ ${endpoint}`).toEqual(snapshotRoles(endpoint));
      }
    });
  }
});