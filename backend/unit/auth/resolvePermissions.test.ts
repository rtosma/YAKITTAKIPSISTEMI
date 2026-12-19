import { describe, it, expect } from 'vitest';
import { resolveRoles, permissionsOf, hasPermission, isPlatformRole, permissionListOf, requiresTwoFactor } from '../../src/auth/resolvePermissions';
import { PERMISSIONS } from '../../src/auth/permissions';
import { ROLE_DEFINITIONS } from '../../src/auth/roles';

describe('resolveRoles (kalıtım çözümleyici)', () => {
  it('rolün kendi izinleri sonuçta var', () => {
    const defs = {
      A: { label: 'A', permissions: ['system.view', 'companies.view'] }
    } as const;

    const result = resolveRoles(defs);

    const a = result.get('A');
    expect(a).toBeDefined();
    expect([...a!].sort()).toEqual(['companies.view', 'system.view']);
  });

  it('Tek seviye kalıtım (B -> A)', () => {
    const defs = {
      A: { label: 'A', permissions: ['system.view', 'companies.view'] },
      B: { label: 'B', inherits: ['A'], permissions: [] }
    } as const;

    const result = resolveRoles<'A' | 'B'>(defs);

    const b = result.get('B');
    expect(b).toBeDefined();
    expect([...b!].sort()).toEqual(['companies.view', 'system.view']);
  });

  it('Zincir (C -> B -> A)', () => {
    const defs = {
      A: { label: 'A', permissions: ['system.view'] },
      B: { label: 'B', inherits: ['A'], permissions: ['companies.view'] },
      C: { label: 'C', inherits: ['B'], permissions: [] }
    } as const;

    const result = resolveRoles<'A' | 'B' | 'C'>(defs);
    
    const c = result.get('C');
    expect(c).toBeDefined();
    expect([...c!].sort()).toEqual(['companies.view', 'system.view']);
  });

  it('Elmas D -> B, C -> A', () => {
    const defs = {
      A: { label: 'A', permissions: ['system.view'] },
      B: { label: 'B', inherits: ['A'], permissions: ['companies.view'] },
      C: { label: 'C', inherits: ['A'], permissions: ['companies.create']},
      D: { label: 'D', inherits: ['B', 'C'], permissions: []}
    } as const;

    const result = resolveRoles<'A' | 'B' | 'C' | 'D'>(defs);

    const d = result.get('D');
    expect(d).toBeDefined();
    expect([...d!].sort()).toEqual(['companies.create', 'companies.view', 'system.view']);
  });

  it('Kalıtım tek yönlü', () => {
    const defs = {
      A: { label: 'A', permissions: ['system.view'] },
      B: { label: 'B', inherits: ['A'], permissions: ['companies.view']}
    } as const;

    const result = resolveRoles<'A' | 'B'>(defs);

    const a = result.get('A');
    expect(a).toBeDefined();
    expect([...a!].sort()).toEqual(['system.view']);
  });

  it('Döngü hata fırlatır, mesajda yol var', () => {
    const defs = {
      A: { label: 'A', inherits: ['B'], permissions: ['system.view'] },
      B: { label: 'B', inherits: ['A'], permissions: ['companies.view'] }
    } as const;

    expect(() => resolveRoles<'A' | 'B'>(defs)).toThrow('A → B → A');
  });

  it('Kendine kalıtım hata fırlatır', () => {
    const defs = {
      A: { label: 'A', inherits: ['A'], permissions: ['system.view']}
    } as const;

    expect(() => resolveRoles(defs)).toThrow('A → A');
  });

  it('Bilinmeyen ebeveyn hata fırlatır', () => {
    const defs = {
      A: { label: 'A', inherits: ['X'], permissions: [] }
    } as const;
    
    // @ts-expect-error - bilerek var olmayan rol
    expect(() => resolveRoles(defs)).toThrow('Bilinmeyen rol');
  });
});

describe('gerçek rol tanımları', () => {
  it.each([
    ['PUMP_OPERATOR', 'SITE_MANAGER'],
    ['SITE_MANAGER', 'COMPANY_OWNER'],
    ['COMPANY_OWNER', 'SUPER_ADMIN'],
  ])('merdiven: %s rolünün her izni %s rolünde de var', (lower, upper) => {
    const lowerPermissions = permissionsOf(lower);
    const upperPermissions = permissionsOf(upper);

    for (const permission of lowerPermissions) {
      expect(upperPermissions.has(permission), `${permission} ${upper} rolünde yok`).toBe(true);
    }

    // Üst rolde en az alt roldeki kadar izin olmalı
    expect(upperPermissions.size).toBeGreaterThanOrEqual(lowerPermissions.size);
  });

  it.each([
    'HACKER',
    'toString',
    '__proto__',
    'constructor',
    '',
    'super_admin',
  ])('tanınmayan rol "%s" hiç izin almaz', (role) => {
    expect(permissionsOf(role).size).toBe(0);
    expect(hasPermission(role, 'companies.view')).toBe(false);
  });

  it('DRIVERın hiç izni yok', () => {
    expect(permissionsOf('DRIVER').size).toBe(0);
  });

  it('Admin her admin iznine sahip', () => {
    for (const permission of PERMISSIONS) {
      expect(hasPermission('SUPER_ADMIN', permission), `SUPER_ADMIN'de ${permission} yok`).toBe(true);
    }
  });

  it('yalnızca SUPER_ADMIN platform rolüdür', () => {
    expect(isPlatformRole('SUPER_ADMIN')).toBe(true);
    for (const role of ['COMPANY_OWNER', 'SITE_MANAGER', 'PUMP_OPERATOR', 'DRIVER']) {
      expect(isPlatformRole(role), role).toBe(false);
    }
  });

  it.each(['HACKER', 'toString', '__proto__', '', 'super_admin'])('bilinmeyen rol "%s" platform sayılmaz', (role) => {
    expect(isPlatformRole(role)).toBe(false);
  });

  it('hiçbir müşteri rolü bir platform rolünden kalıtım almaz', () => {
    for (const def of Object.values(ROLE_DEFINITIONS)) {
      if (def.scope !== 'tenant') continue;
      for (const parent of ('inherits' in def ? def.inherits : [])) {
        expect(ROLE_DEFINITIONS[parent].scope, `${def.label} → ${parent}`).toBe('tenant');
      }
    }
  });

  it('permissionListOf sıralı dizi döndürür, bilinmeyen rol için boş dizi', () => {
    const list = permissionListOf('SUPER_ADMIN');
    expect(list).toEqual([...list].sort());
    expect(list).toHaveLength(PERMISSIONS.length);
    expect(permissionListOf('HACKER')).toEqual([]);
  });
});

describe('zorunlu 2FA (rol özelliği, kalıtımsız)', () => {
  it.each(['SUPER_ADMIN', 'COMPANY_OWNER'])('%s için zorunlu', (role) => {
    expect(requiresTwoFactor(role)).toBe(true);
  });
  it.each(['SITE_MANAGER', 'PUMP_OPERATOR', 'DRIVER', 'HACKER', '__proto__', ''])('%s için zorunlu değil', (role) => {
    expect(requiresTwoFactor(role)).toBe(false);
  });
  it('her platform rolü 2FA ister (yol haritası: platform kullanıcıları için zorunlu)', () => {
    for (const [role, def] of Object.entries(ROLE_DEFINITIONS)) {
      if (def.scope === 'platform') expect(def.requires2fa, role).toBe(true);
    }
  });
});
