import { useEffect, useState } from 'react';
import { Company } from '../../types';
import { CurrentUser } from '../appContextTypes';
import { permissionGranted } from '../../utils/permissions';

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
        // Her çağrı, backend'deki ucunun izniyle korunur: izni olmayan kullanıcı
    // zaten 403 alır, gereksiz çağrı yapılmaz. İzinler roles.ts'ten (login yanıtı).
    const granted = currentUser?.permissions;
    if (permissionGranted(granted, 'companies.view')) load.fetchCompanies();          // GET /companies (tüm tenant'lar)
    if (permissionGranted(granted, 'devices.viewAll')) load.fetchHardwareDevices();   // GET /devices
    if (permissionGranted(granted, 'system.view')) load.fetchSystemMetrics();         // GET /admin/system-metrics
    // FE-808: RFID kara listesi (RfidUnmatchedAlerts ile aynı kitle).
    if (permissionGranted(granted, 'rfidCards.view')) load.fetchRfidDenylist();       // GET /rfid-cards/denylist
    // FE-809: cihaz yönetimi — SITE_MANAGER'da yok (cihaz kaydı firma seviyesinde).
    if (permissionGranted(granted, 'hardwareDevices.view')) load.fetchTenantHardwareDevices(); // GET /hardware-devices
    if (permissionGranted(granted, 'hardwareDevices.claim')) load.fetchDeviceClaimCodes();     // GET /devices/claim-codes
    // FE-810: kotalar ve çapraz şantiye mahsup özeti.
    if (permissionGranted(granted, 'quotas.view')) load.fetchFuelQuotas();            // GET /quotas
    if (permissionGranted(granted, 'operationsReports.view')) load.fetchCrossSiteSettlementSummary(); // rep-715-mahsup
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
