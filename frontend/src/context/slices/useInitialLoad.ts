import { useEffect, useState } from 'react';
import { Company } from '../../types';
import { CurrentUser } from '../appContextTypes';

type Loader = () => Promise<void>;

interface Deps {
  isAuthenticated: boolean;
  currentUser: CurrentUser | null;
  load: {
    fetchCompanyProfile: () => Promise<Company | null>;
    fetchSites: Loader;
    fetchSiteDetails: Loader;
    fetchVehicles: Loader;
    fetchDrivers: Loader;
    fetchTanks: Loader;
    fetchTransactions: Loader;
    fetchCrossSitePermissions: Loader;
    fetchCompanies: Loader;
    fetchHardwareDevices: Loader;
    fetchSystemMetrics: Loader;
    fetchRfidDenylist: Loader;
    fetchTenantHardwareDevices: Loader;
    fetchDeviceClaimCodes: Loader;
    fetchFuelQuotas: Loader;
    fetchCrossSiteSettlementSummary: Loader;
  };
}

/** Girişten (veya F5'ten) sonra panelin ilk veri yüklemesi. */
export function useInitialLoad({ isAuthenticated, currentUser, load }: Deps) {
  // FE-817: isAuthenticated true olduğu HER an (ilk giriş veya F5 sonrası
  // token rehydrate) true'dan başlar — panel/santiye layout'ları bu bayrak
  // true iken tam sayfa skeleton gösterir, Outlet'i DEĞİL.
  const [isLoadingInitialData, setIsLoadingInitialData] = useState(true);
  const [initialLoadError, setInitialLoadError] = useState<string | null>(null);

  // Automatically fetch DB company profile, sites, vehicles, drivers, tanks &
  // transactions when user is authenticated
  // (F5 sonrası token localStorage'da kaldığından bu effect firma bilgisini yeniden kurar)
  //
  // FE-817: `fetchCompanyProfile()` başarısız olursa (ÖNCEDEN) hiçbir şey
  // değişmiyordu — `companies` state'i mount'ta seed edilen
  // `INITIAL_COMPANIES` mock'unda SESSİZCE kalıyor, kullanıcı gerçek
  // firmasıymış gibi SAHTE veri görüyordu (gerçek bulunan hata). Artık bu
  // çağrının sonucu `initialLoadError`'a yansır; panel/santiye layout'ları
  // bu alanı `isLoadingInitialData` ile birlikte okuyup skeleton/hata
  // ekranı gösterir — diğer fetch'ler (sites/vehicles/...) kendi mevcut
  // sessiz-log/toast davranışını KORUR (her biri zaten kendi boş-liste
  // durumuna güvenle düşer, bu ticket'ın kapsamı yalnızca "hangisi
  // KRİTİK" olan companyProfile).
  const loadInitialData = async () => {
    setIsLoadingInitialData(true);
    setInitialLoadError(null);
    const company = await load.fetchCompanyProfile();
    if (!company) {
      setInitialLoadError('Firma bilgileri yüklenemedi. İnternet bağlantınızı kontrol edip tekrar deneyin.');
      setIsLoadingInitialData(false);
      return;
    }
    load.fetchSites();
    load.fetchSiteDetails();
    load.fetchVehicles();
    load.fetchDrivers();
    load.fetchTanks();
    load.fetchTransactions();
    load.fetchCrossSitePermissions();
    // Yalnızca SUPER_ADMIN — /companies tüm tenant'ları döndürür, diğer
    // roller zaten 403 alır.
    if (currentUser?.role === 'SUPER_ADMIN') {
      load.fetchCompanies();
      load.fetchHardwareDevices();
      load.fetchSystemMetrics();
    }
    // FE-808: RFID kara listesi yönetimi RfidUnmatchedAlerts İLE AYNI rol
    // kümesine açık (backend RFID_CARD_MANAGER_ROLES) — diğer roller
    // (PUMP_OPERATOR) zaten 403 alır, gereksiz çağrı yapılmıyor.
    if (currentUser && ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'].includes(currentUser.role)) {
      load.fetchRfidDenylist();
    }
    // FE-809: cihaz yönetimi (hardware-devices/claim-codes) backend'in
    // HARDWARE_DEVICE_MANAGER_ROLES İLE AYNI kısıtı — SITE_MANAGER burada
    // YOK (yalnızca SUPER_ADMIN/COMPANY_OWNER cihaz provizyonlayabilir).
    if (currentUser && ['SUPER_ADMIN', 'COMPANY_OWNER'].includes(currentUser.role)) {
      load.fetchTenantHardwareDevices();
      load.fetchDeviceClaimCodes();
    }
    // FE-810: backend QUOTA_MANAGER_ROLES İLE AYNI kısıt (/quotas,
    // rep-715-mahsup de aynı rol kümesine açık).
    if (currentUser && ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'].includes(currentUser.role)) {
      load.fetchFuelQuotas();
      load.fetchCrossSiteSettlementSummary();
    }
    setIsLoadingInitialData(false);
  };

  // FE-817: `mustChangePassword` true iken (ForcedPasswordChangePage'e
  // yönlendirilir, bkz. CustomerLayout/SiteOperatorPanel'in erken return'ü)
  // hiçbir panel verisi anlamlı değildir. ÖNCEDEN bu effect yalnızca
  // `isAuthenticated`'a bakıyordu — geçici parolayla giriş ANINDA
  // `fetchCompanyProfile()` ateşleniyordu, parola değişimi İSE AYNI ANDA
  // token'ı YENİLİYORDU (gerçek bir yarış: bazen eski token'la giden bu
  // istek net bir 401 değil, ÇİĞ bir ağ hatası olarak başarısız oluyordu —
  // E2E'de bulundu, bkz. commit mesajı). ÖNCEDEN bunun hiçbir sonucu
  // GÖRÜNMÜYORDU çünkü bu çağrının başarısı/başarısızlığı HİÇBİR ŞEYİ
  // engellemiyordu — artık `initialLoadError` tüm paneli kapsadığından
  // (AC: "boş beyaz sayfa/donmuş arayüz" DEĞİL, gerçek bir hata ekranı),
  // bu önceden görünmez yarış durumu artık GERÇEKTEN paneli bloke ederdi.
  // Çözüm: parola değişimi bitene (mustChangePassword false olana) kadar
  // hiç tetikleme — bu effect o geçiş için de YENİDEN çalışır.
  useEffect(() => {
    if (isAuthenticated && !currentUser?.mustChangePassword) {
      loadInitialData();
    } else if (!isAuthenticated) {
      setIsLoadingInitialData(false);
    }
  }, [isAuthenticated, currentUser?.mustChangePassword]);

  const retryInitialDataLoad = () => { loadInitialData(); };

  return { isLoadingInitialData, initialLoadError, retryInitialDataLoad };
}
