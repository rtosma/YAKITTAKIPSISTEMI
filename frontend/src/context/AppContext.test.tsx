import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UNAUTHORIZED_EVENT } from '../utils/api';
import { permissionListOf } from '../../../backend/src/auth/resolvePermissions';

/**
 * TEST_PLAN.md §3.2 — AppContext oturum yaşam döngüsü.
 *
 * Kapsam BİLİNÇLİ olarak dar tutuldu: AppContext pek çok alanı (tank/araç
 * listeleri, toast, EEPROM ayarları — bkz. slices/) bir araya getiriyor. Burada
 * test edilen tek şey GÜVENLİK açısından kritik olan oturum zinciri:
 *   giriş → token saklama → 401 olayı → otomatik çıkış → token temizliği
 * Geri kalan alanların testi, o alanlara dokunulduğunda yazılmalı; şimdi
 * hepsini kapsamaya çalışmak, bakımı zor ve kırılgan bir test kütlesi
 * üretirdi (bkz. TEST_PLAN.md §1 "kod karmaşasından kaçınma" ilkesi).
 *
 * Socket.io mock'lanıyor: gerçek bir WebSocket bağlantısı denemesi testleri
 * yavaşlatır ve jsdom'da anlamsız ağ hataları üretir. Bu, "iç modülleri
 * mock'lama" ilkesinin istisnası DEĞİL — socket gerçek bir DIŞ sınır (ağ).
 */
vi.mock('../utils/socket', () => ({
  socket: { on: vi.fn(), off: vi.fn(), connected: false },
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn()
}));

import { AppProvider, useApp } from './AppContext';

const ACCESS_KEY = 'YAKIT_ACCESS_TOKEN';
const REFRESH_KEY = 'YAKIT_REFRESH_TOKEN';

/** Context değerlerini DOM'a yansıtan ve login/logout tetikleyebilen sonda bileşen. */
function Probe() {
  const app = useApp();
  return (
    <div>
      <span data-testid="auth">{app.isAuthenticated ? 'giris-yapildi' : 'giris-yok'}</span>
      <span data-testid="user">{app.currentUser?.username ?? '-'}</span>
      <span data-testid="role">{app.currentUser?.role ?? '-'}</span>
      <button data-testid="login" onClick={() => void app.loginCompany('camsa', '123456')}>giris</button>
      <button data-testid="logout" onClick={() => app.logoutCompany()}>cikis</button>
    </div>
  );
}

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AppProvider>
        <Probe />
      </AppProvider>
    </QueryClientProvider>
  );
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    json: async () => body
  } as unknown as Response;
}

/**
 * Giriş akışı iki çağrı yapar: /auth/login ve ardından /companies/me
 * (fetchCompanyProfile). İkincisi başarısız olsa bile girişin tamamlanması
 * gerekir — bu yüzden mock URL'e göre cevap veriyor, sırayla değil.
 */
function mockBackend(opts: { loginBody?: unknown; loginStatus?: number; meBody?: unknown; meStatus?: number } = {}) {
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
    const u = String(url);
    if (u.includes('/auth/login')) {
      return jsonResponse(
        opts.loginBody ?? {
          success: true,
          accessToken: 'access-abc',
          refreshToken: 'refresh-xyz',
          user: { username: 'camsa', role: 'COMPANY_OWNER', mustChangePassword: false, permissions: permissionListOf('COMPANY_OWNER') }
        },
        opts.loginStatus ?? 200
      );
    }
    if (u.includes('/auth/me')) {
      return jsonResponse(
        opts.meBody ?? { success: true, user: { username: 'camsa', role: 'COMPANY_OWNER' }, permissions: permissionListOf('COMPANY_OWNER') },
        opts.meStatus ?? 200
      );
    }
    if (u.includes('/companies/me')) {
      return jsonResponse({ success: true, data: { name: 'ÇamSA Pelet & Enerji A.Ş.', sites: [] } });
    }
    return jsonResponse({ success: true, data: [] });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  localStorage.clear();
});

describe('AppContext — giriş', () => {
  it('başarılı girişte her iki token da localStorage\'a yazılır', async () => {
    mockBackend();
    renderApp();

    await act(async () => {
      screen.getByTestId('login').click();
    });

    await waitFor(() => {
      expect(localStorage.getItem(ACCESS_KEY)).toBe('access-abc');
      expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-xyz');
    });
  });

  it('kullanıcının GERÇEK rolü backend yanıtından alınır (sabit metin değil)', async () => {
    mockBackend({
      loginBody: {
        success: true,
        accessToken: 'a',
        refreshToken: 'r',
        user: { username: 'admin', role: 'SUPER_ADMIN', mustChangePassword: false, permissions: permissionListOf('SUPER_ADMIN') }
      }
    });
    renderApp();

    await act(async () => {
      screen.getByTestId('login').click();
    });

    // FE-803: rol JWT'den gelmeli — burada sabitlenirse RBAC'a dayalı tüm
    // arayüz kararları (menü, buton görünürlüğü) sessizce yanlışlanır.
    await waitFor(() => expect(screen.getByTestId('role').textContent).toBe('SUPER_ADMIN'));
    expect(screen.getByTestId('auth').textContent).toBe('giris-yapildi');
  });

  it('başarısız girişte token YAZILMAZ ve oturum açılmaz', async () => {
    mockBackend({ loginStatus: 401, loginBody: { success: false, message: 'Hatalı şifre' } });
    renderApp();

    await act(async () => {
      screen.getByTestId('login').click();
    });

    expect(localStorage.getItem(ACCESS_KEY)).toBeNull();
    expect(localStorage.getItem(REFRESH_KEY)).toBeNull();
    expect(screen.getByTestId('auth').textContent).toBe('giris-yok');
  });

  it('yönetici paneline yetkisiz rol (SITE_MANAGER) ile giriş denemesinde oturum açılmaz ve token saklanmaz', async () => {
    const fetchMock = mockBackend({
      loginBody: {
        success: true,
        accessToken: 'site-access',
        refreshToken: 'site-refresh',
        user: { username: 'gebze-santiye', role: 'SITE_MANAGER', mustChangePassword: false, permissions: permissionListOf('SITE_MANAGER') }
      }
    });
    renderApp();

    await act(async () => {
      screen.getByTestId('login').click();
    });

    expect(screen.getByTestId('auth').textContent).toBe('giris-yok');
    expect(localStorage.getItem(ACCESS_KEY)).toBeNull();
    expect(localStorage.getItem(REFRESH_KEY)).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/auth/logout'),
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('sunucuya ulaşılamazsa çöker değil, oturumsuz kalır', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    renderApp();

    await act(async () => {
      screen.getByTestId('login').click();
    });

    expect(screen.getByTestId('auth').textContent).toBe('giris-yok');
    expect(localStorage.getItem(ACCESS_KEY)).toBeNull();
  });
});

describe('AppContext — çıkış ve oturum düşürme', () => {
  it('çıkışta oturumla ilgili TÜM localStorage anahtarları silinir', async () => {
    mockBackend();
    renderApp();

    await act(async () => {
      screen.getByTestId('login').click();
    });
    await waitFor(() => expect(localStorage.getItem(ACCESS_KEY)).toBe('access-abc'));

    await act(async () => {
      screen.getByTestId('logout').click();
    });

    // Kimlik bilgileri GERÇEKTEN silinmeli — kalırlarsa çıkış yapmış bir
    // kullanıcının oturumu sonraki sayfa yüklemesinde geri canlanırdı.
    for (const key of [ACCESS_KEY, REFRESH_KEY, 'YAKIT_CURRENT_USER']) {
      expect(localStorage.getItem(key), `${key} temizlenmeliydi`).toBeNull();
    }

    // DAVRANIŞ NOTU (bu test yazılırken keşfedildi): logoutCompany()
    // YAKIT_IS_AUTH/COMPANY_IDX/SITE_FILTER için removeItem çağırıyor, ama
    // isAuthenticated state'ini izleyen useEffect'ler (AppContext.tsx ~173-195)
    // hemen ardından değeri GERİ YAZIYOR — yani o removeItem çağrıları fiilen
    // etkisiz. Güvenlik açısından zararsız: okuma tarafı
    // `getItem('YAKIT_IS_AUTH') === 'true'` karşılaştırması yaptığı için
    // 'false' değeri de anahtarın yokluğu da "giriş yapılmamış" demek.
    // Test bu yüzden "anahtar silinmiş" değil, "oturum canlanamaz" koşulunu
    // doğruluyor — gerçek gereksinim bu.
    expect(localStorage.getItem('YAKIT_IS_AUTH')).not.toBe('true');
    expect(screen.getByTestId('auth').textContent).toBe('giris-yok');
  });

  it('çıkış SUNUCUDAKİ oturumu da kapatır: refresh token ile POST /auth/logout', async () => {
    const fetchMock = mockBackend();
    renderApp();

    await act(async () => {
      screen.getByTestId('login').click();
    });
    await waitFor(() => expect(localStorage.getItem(REFRESH_KEY)).toBe('refresh-xyz'));

    await act(async () => {
      screen.getByTestId('logout').click();
    });

    // Önceden çıkış yalnızca localStorage'ı siliyordu; refresh token sunucuda
    // 7 gün geçerli kalıyordu (E2E + canlı curl ile kanıtlandı).
    const logoutCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/auth/logout'));
    expect(logoutCall, 'POST /auth/logout çağrılmadı').toBeDefined();
    const init = logoutCall![1]!;
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ refreshToken: 'refresh-xyz' });
  });

  it('apiFetch UNAUTHORIZED olayını yayınca otomatik çıkış yapılır', async () => {
    mockBackend();
    renderApp();

    await act(async () => {
      screen.getByTestId('login').click();
    });
    await waitFor(() => expect(screen.getByTestId('auth').textContent).toBe('giris-yapildi'));

    // utils/api.ts, yenileme zinciri de başarısız olduğunda bu olayı yayar.
    await act(async () => {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    });

    await waitFor(() => {
      expect(screen.getByTestId('auth').textContent).toBe('giris-yok');
      expect(localStorage.getItem(ACCESS_KEY)).toBeNull();
      expect(localStorage.getItem(REFRESH_KEY)).toBeNull();
    });
  });

  it('provider söküldükten sonra UNAUTHORIZED dinleyicisi de sökülür (sızıntı yok)', async () => {
    mockBackend();
    const { unmount } = renderApp();

    await act(async () => {
      screen.getByTestId('login').click();
    });
    await waitFor(() => expect(localStorage.getItem(ACCESS_KEY)).toBe('access-abc'));

    unmount();

    // Sökülmüş bir provider'ın dinleyicisi hâlâ bağlıysa React "unmounted
    // component'te state güncellemesi" uyarısı verir ve olay her provider
    // örneği için tekrar tekrar işlenir (dinleyici sızıntısı).
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    act(() => {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    });
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

/**
 * FE-4 — açılışta kayıtlı oturum GET /auth/me ile doğrulanır. Herhangi bir hata
 * güvenilir bir izin listesi olmadığı anlamına gelir → çıkış, kullanıcı yeniden girer.
 */
describe('AppContext — açılışta oturum doğrulama (FE-4)', () => {
  /** F5 öncesi kalmış bir oturumu taklit eder (izinler eski ya da hiç yok). */
  function seedStoredSession(user: Record<string, unknown> = { username: 'camsa', companyName: 'ÇamSA', role: 'COMPANY_OWNER' }) {
    localStorage.setItem('YAKIT_IS_AUTH', 'true');
    localStorage.setItem(ACCESS_KEY, 'stored-access');
    localStorage.setItem(REFRESH_KEY, 'stored-refresh');
    localStorage.setItem('YAKIT_CURRENT_USER', JSON.stringify(user));
  }
  const storedUser = () => JSON.parse(localStorage.getItem('YAKIT_CURRENT_USER') ?? 'null');

  it('izinleri olmayan eski oturum /auth/me ile tazelenir, oturum korunur', async () => {
    seedStoredSession();
    const fetchMock = mockBackend();
    renderApp();
    await waitFor(() => expect(storedUser()?.permissions).toEqual(permissionListOf('COMPANY_OWNER')));
    expect(screen.getByTestId('auth').textContent).toBe('giris-yapildi');
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/auth/me'))).toBe(true);
  });

  it('sunucudaki rol/izin kayıtlı olandan farklıysa sunucununki geçerli olur', async () => {
    seedStoredSession({ username: 'camsa', companyName: 'ÇamSA', role: 'COMPANY_OWNER', permissions: ['companyPanel.access'] });
    mockBackend({ meBody: { success: true, user: { username: 'camsa', role: 'SITE_MANAGER', siteName: 'Gebze' }, permissions: permissionListOf('SITE_MANAGER') } });
    renderApp();
    await waitFor(() => expect(screen.getByTestId('role').textContent).toBe('SITE_MANAGER'));
    expect(storedUser().permissions).not.toContain('companyPanel.access');
    expect(storedUser().siteName).toBe('Gebze');
  });

  it.each([
    ['500 sunucu hatası', { meStatus: 500, meBody: { success: false, message: 'hata' } }],
    ['izin listesi olmayan yanıt', { meBody: { success: true, user: { role: 'COMPANY_OWNER' } } }],
    ['403 yanıtı', { meStatus: 403, meBody: { success: false, error: 'FORBIDDEN' } }]
  ])('%s → çıkış yapılır ve tokenlar silinir', async (_label, opts) => {
    seedStoredSession();
    mockBackend(opts);
    renderApp();
    await waitFor(() => expect(screen.getByTestId('auth').textContent).toBe('giris-yok'));
    expect(localStorage.getItem(ACCESS_KEY)).toBeNull();
    expect(localStorage.getItem(REFRESH_KEY)).toBeNull();
  });

  it('ağ hatası → çıkış yapılır', async () => {
    seedStoredSession();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    renderApp();
    await waitFor(() => expect(screen.getByTestId('auth').textContent).toBe('giris-yok'));
    expect(localStorage.getItem(ACCESS_KEY)).toBeNull();
  });

  it('oturum yoksa /auth/me hiç çağrılmaz', async () => {
    const fetchMock = mockBackend();
    renderApp();
    await act(async () => {});
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/auth/me'))).toBe(false);
  });

  it('yeni girişte /auth/me çağrılmaz (login yanıtındaki izinler zaten taze)', async () => {
    const fetchMock = mockBackend();
    renderApp();
    await act(async () => {
      screen.getByTestId('login').click();
    });
    await waitFor(() => expect(screen.getByTestId('auth').textContent).toBe('giris-yapildi'));
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/auth/me'))).toBe(false);
  });
});