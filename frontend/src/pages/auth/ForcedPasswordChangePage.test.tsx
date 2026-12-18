import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../utils/socket', () => ({
  socket: { on: vi.fn(), off: vi.fn(), connected: false },
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn()
}));

import { AppProvider, useApp } from '../../context/AppContext';
import { ForcedPasswordChangePage } from './ForcedPasswordChangePage';
import { permissionListOf } from '../../../../backend/src/auth/resolvePermissions';

let app: ReturnType<typeof useApp>;
function Probe() {
  app = useApp();
  return null;
}

/** Kayıtlı oturum (F5 sonrası gibi) + sahte backend: /auth/me o rolün izinlerini, /auth/change-password yeni tokenları döner. */
function seed(role: string, mustChangePassword = true) {
  localStorage.clear();
  localStorage.setItem('YAKIT_IS_AUTH', 'true');
  localStorage.setItem('YAKIT_ACCESS_TOKEN', 'stored-access');
  localStorage.setItem(
    'YAKIT_CURRENT_USER',
    JSON.stringify({ username: 'u', companyName: 'F', role, mustChangePassword, permissions: permissionListOf(role) })
  );
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const u = String(url);
    const body = u.includes('/auth/me')
      ? { success: true, user: { username: 'u', role, mustChangePassword }, permissions: permissionListOf(role) }
      : u.includes('/auth/change-password')
        ? { success: true, accessToken: 'new-access', refreshToken: 'new-refresh' }
        : { success: true, data: {} };
    return new Response(JSON.stringify(body), { status: 200 });
  }));
}

beforeEach(() => seed('SITE_MANAGER'));

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AppProvider>
        <Probe />
        <MemoryRouter initialEntries={['/parola-degistir']}>
          <Routes>
            <Route path="/parola-degistir" element={<ForcedPasswordChangePage />} />
            <Route path="/login" element={<div>GİRİŞ</div>} />
            <Route path="/admin" element={<div>HEDEF:/admin</div>} />
            <Route path="/panel" element={<div>HEDEF:/panel</div>} />
            <Route path="/santiye-panel" element={<div>HEDEF:/santiye-panel</div>} />
          </Routes>
        </MemoryRouter>
      </AppProvider>
    </QueryClientProvider>
  );
}

// Erken `return`'ler hook'lardan ÖNCE geliyordu: oturum düşünce (çıkış ya da 401) React
// "Rendered fewer hooks than expected" ile tüm uygulamayı düşürüyordu.
it('ekran açıkken oturum düşerse çökmeden giriş sayfasına döner', async () => {
  renderPage();
  await act(async () => {});
  // FE-4 sonrası: oturum /auth/me ile doğrulandı, form gerçekten açık (düşüş aşağıdaki çıkıştan gelmeli).
  expect(screen.getByTestId('pwchange-submit')).toBeInTheDocument();
  await act(async () => app.logoutCompany());
  expect(screen.getByText('GİRİŞ')).toBeInTheDocument();
});

/**
 * FE-5 — parola değiştirildikten sonra (ve parola zaten değiştirilmişse ekrana
 * girildiğinde) kullanıcı GİREBİLDİĞİ panele gider. Önceden rol adına bakılıyordu ve
 * PUMP_OPERATOR /panel'e gönderilip /403 alıyordu.
 */
const HOME: Array<[string, string]> = [
  ['SUPER_ADMIN', '/admin'],
  ['COMPANY_OWNER', '/panel'],
  ['SITE_MANAGER', '/santiye-panel'],
  ['PUMP_OPERATOR', '/santiye-panel']
];

it.each(HOME)('%s parolasını değiştirince %s paneline gider', async (role, home) => {
  seed(role);
  renderPage();
  await act(async () => {});
  fireEvent.change(screen.getByTestId('pwchange-current'), { target: { value: 'gecici-parola' } });
  fireEvent.change(screen.getByTestId('pwchange-new'), { target: { value: 'yeni-parola-123' } });
  fireEvent.change(screen.getByTestId('pwchange-confirm'), { target: { value: 'yeni-parola-123' } });
  await act(async () => {
    fireEvent.click(screen.getByTestId('pwchange-submit'));
  });
  await waitFor(() => expect(screen.getByText(`HEDEF:${home}`)).toBeInTheDocument());
});

it.each(HOME)('%s parolası zaten değiştirilmişse ekrana girince %s paneline yönlenir', async (role, home) => {
  seed(role, false);
  renderPage();
  await waitFor(() => expect(screen.getByText(`HEDEF:${home}`)).toBeInTheDocument());
});