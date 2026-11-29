import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../utils/socket', () => ({
  socket: { on: vi.fn(), off: vi.fn(), connected: false },
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn()
}));

import { AppProvider, useApp } from '../context/AppContext';
import { ForcedPasswordChangePage } from './ForcedPasswordChangePage';

let app: ReturnType<typeof useApp>;
function Probe() {
  app = useApp();
  return null;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('YAKIT_IS_AUTH', 'true');
  localStorage.setItem(
    'YAKIT_CURRENT_USER',
    JSON.stringify({ username: 'u', companyName: 'F', role: 'SITE_MANAGER', mustChangePassword: true })
  );
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"success":true,"data":{}}', { status: 200 })));
});

// Erken `return`'ler hook'lardan ÖNCE geliyordu: oturum düşünce (çıkış ya da 401) React
// "Rendered fewer hooks than expected" ile tüm uygulamayı düşürüyordu.
it('ekran açıkken oturum düşerse çökmeden giriş sayfasına döner', async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AppProvider>
        <Probe />
        <MemoryRouter initialEntries={['/parola-degistir']}>
          <Routes>
            <Route path="/parola-degistir" element={<ForcedPasswordChangePage />} />
            <Route path="/login" element={<div>GİRİŞ</div>} />
          </Routes>
        </MemoryRouter>
      </AppProvider>
    </QueryClientProvider>
  );
  await act(async () => {});
  await act(async () => app.logoutCompany());
  expect(screen.getByText('GİRİŞ')).toBeInTheDocument();
});
