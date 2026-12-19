import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { t } from './i18n';
import { AppProvider } from './context/AppContext';
import { Toast } from './components/ui/Toast';
import { RfidUnmatchedAlerts } from './components/widgets/RfidUnmatchedAlerts';
import { QuotaExhaustedAlerts } from './components/widgets/QuotaExhaustedAlerts';
import { SmoothScrollProvider } from './components/motion/SmoothScrollProvider';

// FE-802 — TransactionsPage'in sunucu taraflı sayfalı/filtreli sorguları
// için tek bir global QueryClient. staleTime > 0: aynı filtre/sayfa
// kombinasyonuna kısa sürede geri dönüldüğünde (ör. sayfalar arası ileri-geri)
// gereksiz tekrar istek atılmaz; refetchOnWindowFocus kapalı çünkü bu liste
// zaten Socket.io ile dispense:completed olayında AppContext tarafında ayrıca
// canlı güncelleniyor (bkz. AppContext.tsx socket effect'i).
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: 1
    }
  }
});

// Pages & Layouts
import { LoginPage } from './pages/auth/LoginPage';
import { SiteLoginPage } from './pages/auth/SiteLoginPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { ForcedPasswordChangePage } from './pages/auth/ForcedPasswordChangePage';
import { WelcomeScreen } from './pages/system/WelcomeScreen';
import { NotFoundPage } from './pages/system/NotFoundPage';
import { ForbiddenPage } from './pages/system/ForbiddenPage';
import { CustomerLayout } from './layouts/CustomerLayout';
import { DeveloperLayout } from './layouts/DeveloperLayout';
import { SiteOperatorPanel } from './pages/santiye/SiteOperatorPanel';
import { PermissionRoute } from './components/auth/PermissionRoute';
import { PANELS } from './utils/permissions';

// Customer Pages
import { OverviewPage } from './pages/customer/OverviewPage';
import { SitesPage } from './pages/customer/SitesPage';
import { VehiclesPage } from './pages/customer/VehiclesPage';
import { MeterReadingsPage } from './pages/customer/MeterReadingsPage';
import { DriversPage } from './pages/customer/DriversPage';
import { DriverPerformancePage } from './pages/customer/DriverPerformancePage';
import { TransactionsPage } from './pages/customer/TransactionsPage';
import { TankStatusPage } from './pages/customer/TankStatusPage';
import { DeviceManagementPage } from './pages/customer/DeviceManagementPage';
import { ArchivePage } from './pages/customer/ArchivePage';
import { NotificationsPage } from './pages/customer/NotificationsPage';
import { ReportsPage } from './pages/customer/ReportsPage';
import { SettingsPage } from './pages/customer/SettingsPage';
import { CrossSitePage } from './pages/customer/CrossSitePage';
import { ModulesPage } from './pages/customer/ModulesPage';

// Developer Pages
import { DeveloperOverviewPage } from './pages/developer/DeveloperOverviewPage';
import { TenantsPage } from './pages/developer/TenantsPage';
import { DevicesPage } from './pages/developer/DevicesPage';
import { LiveLogsPage } from './pages/developer/LiveLogsPage';
import { SystemHealthPage } from './pages/developer/SystemHealthPage';

/**
 * FE-817 — test seam for the error boundary (frontend/e2e/error-states.spec.ts).
 * A genuine render crash can't be forced generically from outside the app
 * in Playwright, so this component does nothing in normal use and throws
 * ONLY when the URL explicitly carries `?__e2e_throw=1` — zero risk in
 * production since nothing sets that param during real use.
 *
 * MUST stay a PURE function of the URL (no side-effecting "throw once"
 * flag): an earlier sessionStorage-flag version made it behave differently
 * across React's two invocations of the same render (it double-invokes a
 * component that just threw, to tell a genuine render bug apart from a
 * one-off fluke) — because the flag changed BETWEEN those two calls, React
 * got an inconsistent result and errored internally ("Should not already be
 * working", minified error #520) instead of reaching this boundary at all.
 * The test clears the query param itself (history.replaceState) before
 * retrying, which is also the more honest test: "Tekrar Dene" can only
 * recover once the triggering condition is actually gone, same as a real
 * transient-data crash.
 */
function DevErrorTrigger() {
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('__e2e_throw') === '1') {
    throw new Error(t('errors.e2eRenderError'));
  }
  return null;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
    <AppProvider>
      <BrowserRouter>
        <SmoothScrollProvider>
        <Toast />
        <DevErrorTrigger />
        <RfidUnmatchedAlerts />
        <QuotaExhaustedAlerts />
        <Routes>
          {/* Home Login Page */}
          <Route path="/" element={<LoginPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/santiye-login" element={<SiteLoginPage />} />
          {/* FE-804: parola sıfırlama — token'sız (talep formu) ve token'lı (yeni parola) ekranlar. */}
          <Route path="/parola-unuttum" element={<ForgotPasswordPage />} />
          <Route path="/parola-sifirla/:token" element={<ResetPasswordPage />} />
          {/* FE-803: Saha paneli — SITE_MANAGER / PUMP_OPERATOR (+ üst roller).
              DRIVER gibi yetkisiz bir rol doğrudan URL yazsa /403'e düşer. */}
          <Route
            path="/santiye-panel"
            element={
              <PermissionRoute need={PANELS.SITE}>
                <SiteOperatorPanel />
              </PermissionRoute>
            }
          />
          <Route path="/parola-degistir" element={<ForcedPasswordChangePage />} />
          <Route path="/welcome" element={<WelcomeScreen />} />
          <Route path="/403" element={<ForbiddenPage />} />

          {/* Customer Panel Routes (/panel/*) — FE-803: yalnızca COMPANY_OWNER /
              SUPER_ADMIN. SITE_MANAGER'ın yeri /santiye-panel; buraya doğrudan
              URL ile gelmeye çalışırsa /403. */}
          <Route
            path="/panel"
            element={
              <PermissionRoute need={PANELS.COMPANY}>
                <CustomerLayout />
              </PermissionRoute>
            }
          >
            <Route index element={<OverviewPage />} />
            <Route path="overview" element={<OverviewPage />} />
            <Route path="sites" element={<SitesPage />} />
            <Route path="santiye-yonetimi" element={<SitesPage />} />
            <Route path="vehicles" element={<VehiclesPage />} />
            <Route path="arac-yonetimi" element={<VehiclesPage />} />
            <Route path="meter-readings" element={<MeterReadingsPage />} />
            <Route path="sayac-girisi" element={<MeterReadingsPage />} />
            <Route path="drivers" element={<DriversPage />} />
            <Route path="sofor-yonetimi" element={<DriversPage />} />
            <Route path="driver-performance" element={<DriverPerformancePage />} />
            <Route path="sofor-performans" element={<DriverPerformancePage />} />
            {/* Eski birleşik ekran: yerini Araç/Şoför Yönetimi aldı (kayıtlı bağlantılar kırılmasın). */}
            <Route path="vehicles-drivers" element={<Navigate to="/panel/vehicles" replace />} />
            <Route path="transactions" element={<TransactionsPage />} />
            <Route path="yakit-hareketleri" element={<TransactionsPage />} />
            <Route path="tanks" element={<TankStatusPage />} />
            <Route path="tank-durumu" element={<TankStatusPage />} />
            <Route path="devices" element={<DeviceManagementPage />} />
            <Route path="archive" element={<ArchivePage />} />
            <Route path="arsiv" element={<ArchivePage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="bildirimler" element={<NotificationsPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="raporlar" element={<ReportsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="ayarlar" element={<SettingsPage />} />
            <Route path="cross-site" element={<CrossSitePage />} />
            <Route path="modules" element={<ModulesPage />} />
            {/* Unknown sub-route under /panel -> 404 */}
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* Developer Super Admin Panel Routes (/admin/*) — FE-803: SUPER_ADMIN only.
              DeveloperLayout içinde de aynı kontrol var (defense-in-depth). */}
          <Route
            path="/admin"
            element={
              <PermissionRoute need={PANELS.ADMIN}>
                <DeveloperLayout />
              </PermissionRoute>
            }
          >
            <Route index element={<DeveloperOverviewPage />} />
            <Route path="overview" element={<DeveloperOverviewPage />} />
            <Route path="tenants" element={<TenantsPage />} />
            <Route path="modules" element={<DeveloperOverviewPage />} />
            <Route path="devices" element={<DevicesPage />} />
            <Route path="logs" element={<LiveLogsPage />} />
            <Route path="health" element={<SystemHealthPage />} />
            {/* Unknown sub-route under /admin -> 404 */}
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* Global Fallback Catch-All -> Modern 404 Page */}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        </SmoothScrollProvider>
      </BrowserRouter>
    </AppProvider>
    </QueryClientProvider>
  );
}

export default App;
