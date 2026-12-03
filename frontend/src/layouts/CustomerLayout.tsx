import React, { useState } from 'react';
import { Outlet, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { ListSkeleton } from '../components/ListSkeleton';
import { ErrorState } from '../components/ErrorState';
import type { CompanyModule } from '../types';

export const CustomerLayout: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    currentCompany,
    selectedSiteFilter,
    setSelectedSiteFilter,
    logoutCompany,
    currentUser,
    isManagerMode,
    isAuthenticated,
    sites,
    unreadAlarmCount,
    isLoadingInitialData,
    initialLoadError,
    retryInitialDataLoad
  } = useApp();

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (currentUser?.mustChangePassword) {
    return <Navigate to="/parola-degistir" replace />;
  }

  const allNavItems = [
    { labelKey: 'layout.nav.overview', path: '/panel', icon: 'dashboard', id: 'overview' },
    { labelKey: 'layout.nav.sites', path: '/panel/sites', icon: 'location_city', id: 'sites' },
    { labelKey: 'layout.nav.vehicles', path: '/panel/vehicles', icon: 'local_shipping', id: 'vehicles' },
    { labelKey: 'layout.nav.meterReadings', path: '/panel/meter-readings', icon: 'speed', id: 'meter-readings' },
    { labelKey: 'layout.nav.drivers', path: '/panel/drivers', icon: 'badge', id: 'drivers' },
    { labelKey: 'layout.nav.transactions', path: '/panel/transactions', icon: 'receipt_long', id: 'transactions' },
    { labelKey: 'layout.nav.tanks', path: '/panel/tanks', icon: 'oil_barrel', id: 'tanks' },
    { labelKey: 'layout.nav.devices', path: '/panel/devices', icon: 'developer_board', id: 'devices' },
    { labelKey: 'layout.nav.archive', path: '/panel/archive', icon: 'folder_zip', id: 'archive' },
    { labelKey: 'layout.nav.reports', path: '/panel/reports', icon: 'summarize', id: 'reports' },
    { labelKey: 'layout.nav.notifications', path: '/panel/notifications', icon: 'notifications', id: 'notifications' },
    { labelKey: 'layout.nav.settings', path: '/panel/settings', icon: 'settings', id: 'settings' },
    { labelKey: 'layout.nav.crossSite', path: '/panel/cross-site', icon: 'verified', id: 'cross-site', requiresModule: 'crossSiteAuth' as const },
    { labelKey: 'layout.nav.modules', path: '/panel/modules', icon: 'extension', id: 'modules' },
  ];

  // Restricted list for Şantiye Girişi (Şantiye Modu):
  // Araç Yönetimi, Şoför Yönetimi, Yakıt Hareketleri, Tank Durumu, Bildirimler, Sistem Ayarları
  const santiyeAllowedIds = ['vehicles', 'meter-readings', 'drivers', 'transactions', 'tanks', 'reports', 'notifications', 'settings'];

  // ARCH-106: firmanın paketinde olmayan modülün menü öğesi gösterilmez
  // (backend o modülün uçlarına zaten 403 MODULE_DISABLED döner).
  const moduleAllowed = (item: { requiresModule?: keyof CompanyModule }) =>
    !item.requiresModule || currentCompany?.modules?.[item.requiresModule] !== false;
  const navItems = (isManagerMode
    ? allNavItems
    : allNavItems.filter(item => santiyeAllowedIds.includes(item.id))
  ).filter(moduleAllowed);

  const currentPath = location.pathname;

  return (
    <div className="flex min-h-screen bg-[#131313] text-[#e5e2e1] font-sans antialiased">
      
      {/* MOBILE MENU BACKDROP OVERLAY */}
      {isMobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-30 md:hidden transition-opacity"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* CUSTOMER SIDEBAR */}
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 h-screen max-h-screen bg-[#1c1b1b] border-r border-[#353535] p-5 flex flex-col justify-between shrink-0 select-none overflow-y-auto transition-transform duration-200 md:translate-x-0 ${
        isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
      }`}>
        <div className="space-y-5">
          
          {/* Logo & Company Name */}
          <div className="space-y-3">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-[#ffdca1] text-[#412d00] flex items-center justify-center font-black shadow shrink-0">
                <span className="material-symbols-outlined text-2xl">local_gas_station</span>
              </div>
              <div className="min-w-0">
                <h1 className="font-black text-[#e5e2e1] text-xs uppercase tracking-widest truncate">
                  {t('layout.brand.name')}
                </h1>
                <p className="text-[10px] text-[#ffdca1] font-bold font-mono uppercase tracking-wider truncate">
                  {t('layout.brand.subtitle')}
                </p>
              </div>
            </div>

            {/* Current Firm Name Box */}
            <div className="bg-[#20201f] border border-[#353535] p-2.5 rounded-xl">
              <span className="text-[10px] font-mono text-[#d5c4ab] font-semibold uppercase block">
                {t('layout.customer.companyLabel')}
              </span>
              <h2 className="text-xs font-bold text-[#e5e2e1] truncate mt-0.5">
                {isLoadingInitialData ? t('layout.customer.loadingCompany') : currentCompany.name}
              </h2>
            </div>
          </div>

          {/* Mode Indicator Pill inside Sidebar */}
          <div className={`p-2.5 rounded-xl border flex items-center justify-between text-xs font-bold transition-all ${
            isManagerMode
              ? 'bg-[#ffdca1]/10 border-[#ffdca1]/30 text-[#ffdca1]'
              : 'bg-[#a1e8a2]/10 border-[#a1e8a2]/30 text-[#a1e8a2]'
          }`}>
            <div className="flex items-center space-x-2">
              <span className="material-symbols-outlined text-base">
                {isManagerMode ? 'admin_panel_settings' : 'construction'}
              </span>
              <span className="text-[11px] font-extrabold uppercase">
                {isManagerMode ? t('layout.customer.managerModeUpper') : t('layout.customer.siteModeUpper')}
              </span>
            </div>
            <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-[#20201f] text-[#d5c4ab]">
              {t('layout.customer.menuCount', { count: navItems.length })}
            </span>
          </div>

          {/* Navigation Menu */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const isActive = currentPath === item.path || (item.path === '/panel' && currentPath === '/panel/overview');
              return (
                <button
                  key={item.path}
                  onClick={() => {
                    navigate(item.path);
                    setIsMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? isManagerMode
                        ? 'bg-[#ffdca1] text-[#412d00] shadow-md'
                        : 'bg-[#a1e8a2] text-[#0d3811] shadow-md'
                      : 'text-[#e5e2e1] hover:bg-[#20201f] hover:text-[#ffdca1]'
                  }`}
                >
                  <span className="material-symbols-outlined text-lg shrink-0">{item.icon}</span>
                  <span className="truncate flex-1 text-left">{t(item.labelKey)}</span>
                  {item.id === 'notifications' && unreadAlarmCount > 0 && (
                    <span data-testid="unread-alarm-badge" className="bg-[#ffb4ab] text-[#412d00] text-[10px] font-black rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1 shrink-0">
                      {unreadAlarmCount > 99 ? '99+' : unreadAlarmCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

        </div>

        {/* Sidebar Footer */}
        <div className="pt-4 mt-6 border-t border-[#353535] space-y-2 shrink-0">
          <button
            onClick={() => {
              logoutCompany();
              navigate('/');
            }}
            className="w-full flex items-center justify-center space-x-2 bg-[#ffb4ab]/10 hover:bg-[#ffb4ab]/20 border border-[#ffb4ab]/30 text-[#ffb4ab] py-3.5 rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">logout</span>
            <span>{t('common.logout')}</span>
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT WRAPPER */}
      <div className="flex-1 flex flex-col min-w-0 md:pl-64">
        
        {/* CUSTOMER HEADER */}
        <header className="h-16 bg-[#131313] border-b border-[#353535] px-6 flex items-center justify-between sticky top-0 z-30 select-none">
          
          <div className="flex items-center space-x-4">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              aria-label={isMobileMenuOpen ? t('layout.menu.close') : t('layout.menu.open')}
              aria-expanded={isMobileMenuOpen}
              className="md:hidden p-2.5 text-[#e5e2e1] hover:bg-[#20201f] rounded-lg"
            >
              <span className="material-symbols-outlined text-2xl" aria-hidden="true">menu</span>
            </button>

            {/* "SİSTEM ÇEVRİMİÇİ" Green Live Badge */}
            <div className="flex items-center space-x-2 text-xs font-mono font-bold text-[#a1e8a2] bg-[#1c1b1b] border border-[#353535] px-3 py-1.5 rounded-xl">
              <span className="w-2 h-2 rounded-full bg-[#a1e8a2] animate-ping"></span>
              <span className="hidden sm:inline">{t('common.systemOnline')}</span>
            </div>
          </div>

          {/* RIGHT HEADER ACTIONS: Mode Toggle, Site Filter, User Profile */}
          <div className="flex items-center space-x-3 sm:space-x-4">
            
            {/* STATIC ROLE / MODE STATUS BADGE (NO TOGGLE) */}
            <div className={`px-3 py-1.5 rounded-xl border flex items-center space-x-2 text-xs font-extrabold select-none ${
              isManagerMode
                ? 'bg-[#ffdca1]/10 border-[#ffdca1]/30 text-[#ffdca1]'
                : 'bg-[#a1e8a2]/10 border-[#a1e8a2]/30 text-[#a1e8a2]'
            }`}>
              <span className="material-symbols-outlined text-base">
                {isManagerMode ? 'admin_panel_settings' : 'construction'}
              </span>
              <span className="hidden sm:inline uppercase">
                {isManagerMode ? t('layout.customer.managerModeUpper') : t('layout.customer.siteFieldModeUpper')}
              </span>
            </div>

            {/* Şantiye Filtresi: Firma Yöneticisi için Seçilebilir Dropdown, Şantiye Operatörü için Kilitli Rozet */}
            {isManagerMode ? (
              <div className="hidden lg:flex items-center space-x-2 bg-[#1c1b1b] border border-[#353535] px-3 py-1.5 rounded-xl">
                <span className="material-symbols-outlined text-sm text-[#ffdca1]" aria-hidden="true">location_on</span>
                <span className="text-xs font-mono text-[#d5c4ab]" id="site-filter-label">{t('layout.customer.siteFilterLabel')}</span>
                <select
                  aria-labelledby="site-filter-label"
                  value={selectedSiteFilter}
                  onChange={(e) => setSelectedSiteFilter(e.target.value)}
                  className="bg-transparent text-xs font-bold text-[#e5e2e1] focus:outline-none cursor-pointer"
                >
                  <option value="TÜMÜ" className="bg-[#1c1b1b] text-[#e5e2e1]">{t('layout.customer.allSites', { count: sites.length })}</option>
                  {sites.map(siteName => (
                    <option key={siteName} value={siteName} className="bg-[#1c1b1b] text-[#e5e2e1]">
                      {siteName}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="hidden lg:flex items-center space-x-2 bg-[#a1e8a2]/10 border border-[#a1e8a2]/30 px-3 py-1.5 rounded-xl select-none" title={t('layout.customer.siteSessionLocked')}>
                <span className="material-symbols-outlined text-sm text-[#a1e8a2]">lock</span>
                <span className="text-xs font-mono text-[#d5c4ab]">{t('layout.customer.activeSiteLabel')}</span>
                <span className="text-xs font-extrabold text-[#a1e8a2]">
                  {currentUser?.siteName || selectedSiteFilter}
                </span>
              </div>
            )}

            {/* User Avatar */}
            <div className="flex items-center space-x-3 pl-2 border-l border-[#353535]">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-xs uppercase ${
                isManagerMode ? 'bg-[#ffdca1] text-[#412d00]' : 'bg-[#a1e8a2] text-[#0d3811]'
              }`}>
                {currentUser?.username ? currentUser.username.substring(0, 2) : t('layout.customer.defaultAvatarInitials')}
              </div>
              <div className="hidden xl:block">
                <p className="text-xs font-extrabold text-[#e5e2e1] leading-tight">
                  {currentUser?.username ? currentUser.username : t('layout.customer.defaultUserName')}
                </p>
                <p className="text-[10px] text-[#d5c4ab] font-mono">
                  {isManagerMode ? t('layout.customer.managerModeRole') : t('layout.customer.siteOperatorRole')}
                </p>
              </div>
            </div>

          </div>

        </header>

        {/* PAGE CONTENT ROUTER OUTLET */}
        <main className="flex-1 p-6 md:p-8 space-y-8 overflow-y-auto">
          {initialLoadError ? (
            <ErrorState error={{ message: initialLoadError }} onRetry={retryInitialDataLoad} testId="panel-initial-load-error" />
          ) : isLoadingInitialData ? (
            <ListSkeleton rows={6} testId="panel-initial-load-skeleton" />
          ) : (
            <Outlet />
          )}
        </main>

      </div>

    </div>
  );
};
