import { useEffect, useState } from 'react';
import { Company } from '../../types';
import { API_BASE_URL, UNAUTHORIZED_EVENT, apiFetch } from '../../utils/api';
import { PANELS, permissionGranted, type Permission } from '../../utils/permissions';
import { CurrentUser, LoginResult, ShowToast, UserRole } from '../appContextTypes';

interface Deps {
  showToast: ShowToast;
  fetchCompanyProfile: () => Promise<Company | null>;
}

interface LoginMessages {
  missing: string;
  rejected: string;
  unauthorized: string;
}

/** Giriş/çıkış, oturum durumu (F5'te korunur) ve şantiye filtresi. */
export function useSession({ showToast, fetchCompanyProfile }: Deps) {
  const [rawSelectedSiteFilter, setRawSelectedSiteFilter] = useState<string>(() => {
    return localStorage.getItem('YAKIT_SITE_FILTER') || 'TÜMÜ';
  });

  // Authentication state & Manager Mode toggle (Persisted across F5 reloads)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return localStorage.getItem('YAKIT_IS_AUTH') === 'true';
  });

  const [isManagerMode, setIsManagerMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('YAKIT_IS_MANAGER_MODE');
    return saved !== null ? saved === 'true' : true;
  });

  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(() => {
    const saved = localStorage.getItem('YAKIT_CURRENT_USER');
    if (!saved) return null;
    try {
      return JSON.parse(saved);
    } catch {
      return null;
    }
  });

  // FE-4: kayıtlı (F5 sonrası) oturumun izinleri sunucudan tazelenene kadar false.
  // Oturum yoksa doğrulanacak bir şey yok → true. Login yanıtı zaten taze → login'de true.
  const [isSessionVerified, setIsSessionVerified] = useState<boolean>(() => {
    return localStorage.getItem('YAKIT_IS_AUTH') !== 'true';
  });

  // Automatically sync Auth & Mode state changes to localStorage
  useEffect(() => {
    localStorage.setItem('YAKIT_IS_AUTH', isAuthenticated ? 'true' : 'false');
  }, [isAuthenticated]);

  useEffect(() => {
    localStorage.setItem('YAKIT_IS_MANAGER_MODE', isManagerMode ? 'true' : 'false');
  }, [isManagerMode]);

  useEffect(() => {
    if (currentUser) {
      localStorage.setItem('YAKIT_CURRENT_USER', JSON.stringify(currentUser));
    } else {
      localStorage.removeItem('YAKIT_CURRENT_USER');
    }
  }, [currentUser]);

  useEffect(() => {
    localStorage.setItem('YAKIT_SITE_FILTER', rawSelectedSiteFilter);
  }, [rawSelectedSiteFilter]);

  // Enforce selected site filter lock for Site Operator mode
  const selectedSiteFilter = (!isManagerMode && currentUser?.siteName) ? currentUser.siteName : rawSelectedSiteFilter;

  const setSelectedSiteFilter = (site: string) => {
    if (!isManagerMode && currentUser?.siteName) {
      setRawSelectedSiteFilter(currentUser.siteName);
      return;
    }
    setRawSelectedSiteFilter(site);
  };

  const storeTokens = (accessToken: string, refreshToken: string) => {
    localStorage.setItem('YAKIT_ACCESS_TOKEN', accessToken);
    localStorage.setItem('YAKIT_REFRESH_TOKEN', refreshToken);
  };

  /** Firma ve şantiye girişinin ortak akışı: doğrula → panel iznini kontrol et → token'ları sakla → firma profilini çek → panele geç. */
  const login = async (
    username: string,
    password: string,
    requiredPermission: Permission,
    messages: LoginMessages,
    enterPanel: (user: any, profile: Company | null) => void
  ): Promise<LoginResult> => {
    const trimmedUsername = username.trim().toLowerCase();
    const trimmedPassword = password.trim();

    if (!trimmedUsername || !trimmedPassword) {
      return { success: false, error: messages.missing };
    }

    try {
      // Send login request to Backend API (PostgreSQL + Argon2id Verification)
      const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmedUsername, password: trimmedPassword })
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        return { success: false, error: data.message || messages.rejected };
      }

      // Kullanıcı hedef panelin iznine sahip değilse oturum açma,
      // token saklama ve yönlendirme yapma; sunucuda oluşan refresh token'ı iptal et.
      // İzin listesi login yanıtında (backend roles.ts'ten çözüyor); rol adına bakılmaz.
      if (!permissionGranted(data.user?.permissions, requiredPermission)) {
        if (data.refreshToken) {
          fetch(`${API_BASE_URL}/auth/logout`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken: data.refreshToken }),
            keepalive: true
          }).catch(() => {});
        }
        return { success: false, error: messages.unauthorized };
      }

      storeTokens(data.accessToken, data.refreshToken);
      setIsSessionVerified(true);

      // Firma bilgisi mock eşleştirmeyle değil, DB'den (/companies/me) çekiliyor.
      enterPanel(data.user, await fetchCompanyProfile());
      return { success: true };
    } catch (err: any) {
      console.error('Backend API Hatası:', err);
      return { success: false, error: 'Sunucuya bağlanılamadı veya şifre doğrulaması başarısız oldu.' };
    }
  };

  const loginCompany = (username: string, password: string): Promise<LoginResult> =>
    login(
      username,
      password,
      PANELS.COMPANY,
      {
        missing: 'Firma kullanıcı adı ve şifre zorunludur.',
        rejected: 'Girilen kullanıcı adı veya şifre hatalı.',
        unauthorized: 'Yönetici paneline giriş yetkiniz bulunmuyor. Lütfen Şantiye Girişi ekranını kullanın.'
      },
      (user, profile) => {
        const companyName = profile?.name || user?.username || username.trim();

        setIsAuthenticated(true);
        setIsManagerMode(true);
        setRawSelectedSiteFilter('TÜMÜ');
        setCurrentUser({
          username: user?.username || username.trim(),
          companyName,
          // Backend'in JWT'de imzaladığı GERÇEK rol (SUPER_ADMIN/COMPANY_OWNER/...) —
          // önceden burada sabit "Firma Yöneticisi" metni tutuluyordu ve hiçbir rol
          // kontrolü mümkün değildi (FE-803 ihlali). Fallback yalnızca beklenmeyen
          // bir API yanıtına karşı son çare.
          role: (user?.role as UserRole) || 'COMPANY_OWNER',
          // AUTH-204: true ise (geçici parolayla giriş) route guard'ları
          // kullanıcıyı doğrudan panele değil parola değiştirme ekranına
          // yönlendirir — bkz. CustomerLayout/DeveloperLayout.
          mustChangePassword: user?.mustChangePassword === true,
          permissions: Array.isArray(user?.permissions) ? user.permissions : []
        });

        showToast(`PostgreSQL Giriş Başarılı: ${companyName} Yönetici paneline yönlendiriliyorsunuz`, 'success');
      }
    );

  const loginSiteOperator = (username: string, password: string): Promise<LoginResult> =>
    login(
      username,
      password,
      PANELS.SITE,
      {
        missing: 'Şantiye kullanıcı adı ve şifre zorunludur.',
        rejected: 'Girilen şantiye kullanıcı adı veya şifre hatalı.',
        unauthorized: 'Şantiye paneline giriş yetkiniz bulunmuyor.'
      },
      (user, profile) => {
        // Şantiye operatörünün firması ve şantiyesi DB'den (/companies/me) geliyor;
        // SITE_MANAGER token'ında yalnızca kendi şantiyesi döner.
        const activeSiteName = user?.siteName || profile?.sites[0]?.name || '';
        const companyName = profile?.name || username.trim();

        setRawSelectedSiteFilter(activeSiteName);
        setIsAuthenticated(true);
        setIsManagerMode(false);
        setCurrentUser({
          username: user?.username || username.trim(),
          companyName,
          siteName: activeSiteName,
          // bkz. loginCompany yorumu — backend'in gerçek rolü kullanılır.
          role: (user?.role as UserRole) || 'SITE_MANAGER',
          // AUTH-204: şantiye yöneticisi hesapları hep geçici parolayla
          // provizyonlanır (bkz. backend createSiteWithManager) — bu akış
          // gerçekte en sık BURADA tetiklenir.
          mustChangePassword: user?.mustChangePassword === true,
          permissions: Array.isArray(user?.permissions) ? user.permissions : []
        });

        showToast(`PostgreSQL Şantiye Girişi Başarılı: ${activeSiteName || companyName} modunda panele yönlendiriliyorsunuz`, 'success');
      }
    );

  const completePasswordChange = (accessToken: string, refreshToken: string) => {
    storeTokens(accessToken, refreshToken);
    setCurrentUser(prev => (prev ? { ...prev, mustChangePassword: false } : prev));
    showToast('Parolanız güncellendi. Panele yönlendiriliyorsunuz.', 'success');
  };

  const logoutCompany = () => {
    // Sunucudaki oturumu da kapat (refresh ailesi iptal + access token
    // deny-list). Önceden çıkış yalnızca localStorage'ı siliyordu; refresh
    // token 7 gün geçerli kalıyordu. Yanıt beklenmez — çıkış ağ hatasında da
    // yerelde tamamlanmalı; keepalive sayfa kapanırken de isteği gönderir.
    const refreshToken = localStorage.getItem('YAKIT_REFRESH_TOKEN');
    if (refreshToken) {
      fetch(`${API_BASE_URL}/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
        keepalive: true
      }).catch(() => {});
    }
    setIsAuthenticated(false);
    setIsManagerMode(true);
    setCurrentUser(null);
    localStorage.removeItem('YAKIT_IS_AUTH');
    localStorage.removeItem('YAKIT_IS_MANAGER_MODE');
    localStorage.removeItem('YAKIT_CURRENT_USER');
    localStorage.removeItem('YAKIT_COMPANY_IDX');
    localStorage.removeItem('YAKIT_SITE_FILTER');
    localStorage.removeItem('YAKIT_ACCESS_TOKEN');
    localStorage.removeItem('YAKIT_REFRESH_TOKEN');
    showToast('Oturum kapatıldı. Giriş sayfasına dönüldü.', 'info');
  };

  // 401 (token süresi dolmuş/geçersiz) durumunda önceden sadece console.warn
  // basılıyordu; kullanıcı oturumu düşmeden sonsuza kadar başarısız istek
  // toast'ları görmeye devam ediyordu. apiFetch artık bu durumda bir olay
  // yayınlıyor (bkz. utils/api.ts), burada onu dinleyip otomatik logout
  // yapıyoruz — mevcut layout guard'ları (isAuthenticated kontrolü) kullanıcıyı
  // otomatik olarak giriş ekranına yönlendirir.
  useEffect(() => {
    const handleUnauthorized = () => {
      logoutCompany();
      showToast('Oturum süreniz doldu. Lütfen tekrar giriş yapın.', 'warning');
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, []);

  // FE-4: açılışta kayıtlı oturum varsa kimlik ve izinler GET /auth/me ile tazelenir.
  // Kazanç: roles.ts'te izin değişince açık oturumlar F5'te güncellenir; izin listesi
  // olmayan eski oturumlar da düzelir. HERHANGİ bir hata (401, ağ, 5xx, beklenmeyen
  // yanıt) → güvenilir bir izin listesi yok demektir → çıkış, kullanıcı yeniden girer.
  useEffect(() => {
    if (isSessionVerified) return;
    let cancelled = false;
    const fail = () => {
      if (cancelled) return;
      logoutCompany();
      showToast('Oturumunuz doğrulanamadı. Lütfen tekrar giriş yapın.', 'warning');
    };
    if (!currentUser) {
      fail();
      return;
    }
    apiFetch('/auth/me')
      .then((data) => {
        if (cancelled) return;
        if (!Array.isArray(data?.permissions)) return fail();
        setCurrentUser((prev) => prev && {
          ...prev,
          role: data.user?.role ?? prev.role,
          siteName: data.user?.siteName ?? prev.siteName,
          mustChangePassword: data.user?.mustChangePassword === true,
          permissions: data.permissions
        });
        setIsSessionVerified(true);
      })
      .catch(fail);
    return () => { cancelled = true; };
  }, []);

  return {
    isAuthenticated,
    isSessionVerified,
    isManagerMode,
    currentUser,
    selectedSiteFilter,
    setSelectedSiteFilter,
    loginCompany,
    loginSiteOperator,
    logoutCompany,
    completePasswordChange
  };
}
