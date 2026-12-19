import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { permissionGranted, PANELS, homePathFor, type Permission } from './permissions';
import { ROLE_DEFINITIONS } from '../../../backend/src/auth/roles';
import { hasPermission, permissionListOf } from '../../../backend/src/auth/resolvePermissions';

/**
 * TEST_PLAN.md §3.2 — arayüz izinleri ↔ backend sözleşmesi.
 *
 * İki yönde de kayma gerçek bir hata:
 *  - FE daha GENİŞ → kullanıcı butonu görür, basınca 403 alır.
 *  - FE daha DAR  → yetkili kullanıcı işlemi hiç göremez (sessiz özellik kaybı).
 *
 * İki kaynak karşılaştırılır: FE'nin sorduğu iznin rolleri (backend'in kendi
 * çözümleyicisi, roles.ts) ve ucun ETKİN rol kümesi (authz-snapshot.json,
 * `npm run authz:snapshot`). Backend'i çalıştırmadan, saniyeler içinde.
 */

const SNAPSHOT_PATH = resolve(__dirname, '../../../backend/scripts/authz-snapshot.json');

/** "METHOD /path" → izin verilen roller (dizi) ya da JWT dışı kimlik ("PUBLIC", "hardwareAuthMiddleware"...). */
const snapshot: Record<string, string[] | string> = JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8'));

const ROLES = Object.keys(ROLE_DEFINITIONS);
/** Backend'in kendi çözümleyicisine göre bu izne sahip roller (kalıtım dahil). */
const rolesWith = (p: Permission) => ROLES.filter((r) => hasPermission(r, p)).sort();

/** Uç snapshot'ta var ve kullanıcı JWT'siyle korunuyor mu? Sıralı rol listesini döndürür. */
function snapshotRoles(endpoint: string): string[] {
  const access = snapshot[endpoint];
  expect(access, `${endpoint} snapshot'ta yok (rota adı değişti mi?)`).toBeDefined();
  expect(Array.isArray(access), `${endpoint} kullanıcı JWT'siyle korunmuyor: ${String(access)}`).toBe(true);
  return [...(access as string[])].sort();
}

it('snapshot gerçekten okunuyor (boş dosyayla sahte geçiş yok)', () => {
  expect(Object.keys(snapshot).length).toBeGreaterThan(100);
  expect(snapshot['GET /companies']).toEqual(['SUPER_ADMIN']);
});

it('permissionGranted: liste yoksa (eski oturum) reddeder, varsa içeriğe bakar', () => {
  expect(permissionGranted(undefined, 'companies.view')).toBe(false);
  expect(permissionGranted([], 'companies.view')).toBe(false);
  expect(permissionGranted(['system.view'], 'companies.view')).toBe(false);
  expect(permissionGranted(['companies.view'], 'companies.view')).toBe(true);
});

describe('PANELS ↔ backend', () => {
  it('ADMIN paneli GET /companies ile aynı rollere açık', () => {
    expect(rolesWith(PANELS.ADMIN)).toEqual(snapshotRoles('GET /companies'));
  });
  it('SITE paneli POST /dispense ile aynı rollere açık', () => {
    expect(rolesWith(PANELS.SITE)).toEqual(snapshotRoles('POST /dispense'));
  });
  it('COMPANY paneli yalnızca COMPANY_OWNER ve SUPER_ADMIN (hiçbir uç bu izni istemez → davranış kilidi)', () => {
    expect(rolesWith(PANELS.COMPANY)).toEqual(['COMPANY_OWNER', 'SUPER_ADMIN']);
  });
});

describe('homePathFor', () => {
  it.each([
    ['SUPER_ADMIN', '/admin'],
    ['COMPANY_OWNER', '/panel'],
    ['SITE_MANAGER', '/santiye-panel'],
    ['PUMP_OPERATOR', '/santiye-panel'],
    ['DRIVER', '/'],
  ])('%s → %s', (role, home) => {
    expect(homePathFor(permissionListOf(role))).toBe(home);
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