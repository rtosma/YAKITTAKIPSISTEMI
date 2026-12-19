
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { permissionListOf } from '../../../../backend/src/auth/resolvePermissions';
import { PANELS, type PanelKey, type Permission } from '../../utils/permissions';

/**
 * PermissionRoute: rota seviyesi izin koruması.
 *
 * AppContext mock'lanıyor: guard yalnızca `isAuthenticated` ve `currentUser`
 * okur. Kullanıcının izinleri backend'in kendi çözümleyicisinden
 * (permissionListOf) gelir, yani login yanıtının birebir aynısı.
 */
type MockUser = { role: string; permissions?: Permission[]; mustChangePassword?: boolean };
const appState: { isAuthenticated: boolean; isSessionVerified: boolean; currentUser: MockUser | null } = { isAuthenticated: false, isSessionVerified: true, currentUser: null };
vi.mock('../../context/AppContext', () => ({ useApp: () => appState }));

import { PermissionRoute } from './PermissionRoute';

function renderAt(need: Permission) {
  render(
    <MemoryRouter initialEntries={['/korunan']}>
      <Routes>
        <Route path="/login" element={<div>LOGIN</div>} />
        <Route path="/403" element={<div>FORBIDDEN</div>} />
        <Route path="/parola-degistir" element={<div>PAROLA</div>} />
        <Route path="/korunan" element={<PermissionRoute need={need}><div>GIZLI-ICERIK</div></PermissionRoute>} />
      </Routes>
    </MemoryRouter>
  );
}

const loginAs = (role: string, extra: Partial<MockUser> = {}) => {
  appState.isAuthenticated = true;
  appState.currentUser = { role, permissions: permissionListOf(role), ...extra };
};

/** Davranış kilidi: hangi rol hangi panele girer. Bu tablo ancak bilinçli bir kararla değişmeli. */
const EXPECTED: Record<PanelKey, string[]> = {
  ADMIN: ['SUPER_ADMIN'],
  COMPANY: ['SUPER_ADMIN', 'COMPANY_OWNER'],
  SITE: ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER', 'PUMP_OPERATOR'],
};
const ALL_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER', 'PUMP_OPERATOR', 'DRIVER'];

describe('PermissionRoute', () => {
  beforeEach(() => {
    appState.isAuthenticated = false;
    appState.isSessionVerified = true;
    appState.currentUser = null;
  });

  it("oturum yoksa içerik render EDİLMEZ, /login'e gider", () => {
    renderAt(PANELS.ADMIN);
    expect(screen.getByText('LOGIN')).toBeInTheDocument();
    expect(screen.queryByText('GIZLI-ICERIK')).not.toBeInTheDocument();
  });

  it('oturum sunucudan doğrulanırken (FE-4) ne içerik ne /403 — karar bekler', () => {
    loginAs('SUPER_ADMIN');
    appState.isSessionVerified = false;
    renderAt(PANELS.ADMIN);
    expect(screen.queryByText('GIZLI-ICERIK')).not.toBeInTheDocument();
    expect(screen.queryByText('FORBIDDEN')).not.toBeInTheDocument();
  });

  it('isAuthenticated=true ama currentUser yoksa (bozuk localStorage) içerik gösterilmez', () => {
    appState.isAuthenticated = true;
    renderAt(PANELS.COMPANY);
    expect(screen.getByText('FORBIDDEN')).toBeInTheDocument();
  });

  it('izin listesi olmayan eski oturum hiçbir panele giremez (fail-closed)', () => {
    appState.isAuthenticated = true;
    appState.currentUser = { role: 'SUPER_ADMIN' };
    renderAt(PANELS.SITE);
    expect(screen.getByText('FORBIDDEN')).toBeInTheDocument();
  });

  it('parola değişikliği zorunluysa YETKİLİ kullanıcı bile içeriğe erişemez (sıra: parola, sonra izin)', () => {
    loginAs('SUPER_ADMIN', { mustChangePassword: true });
    renderAt(PANELS.ADMIN);
    expect(screen.getByText('PAROLA')).toBeInTheDocument();
    expect(screen.queryByText('GIZLI-ICERIK')).not.toBeInTheDocument();
  });

  for (const panel of Object.keys(PANELS) as PanelKey[]) {
    for (const role of ALL_ROLES) {
      const permitted = EXPECTED[panel].includes(role);
      it(`${panel}: ${role} → ${permitted ? 'içerik' : '/403'}`, () => {
        loginAs(role);
        renderAt(PANELS[panel]);
        expect(screen.queryByText('GIZLI-ICERIK') !== null).toBe(permitted);
        expect(screen.queryByText('FORBIDDEN') !== null).toBe(!permitted);
      });
    }
  }
});