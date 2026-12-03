import React, { useState } from 'react';
import { Outlet, useNavigate, useLocation, Navigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  Truck,
  Gauge,
  BadgeCheck,
  Fuel,
  Database,
  Cpu,
  Archive,
  FileBarChart,
  Bell,
  Settings,
  ShieldCheck,
  Blocks,
  LogOut,
  Construction,
  Menu,
  Lock
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ListSkeleton } from '../components/ListSkeleton';
import { ErrorState } from '../components/ErrorState';
import type { CompanyModule } from '../types';

export const CustomerLayout: React.FC = () => {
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
    { label: 'Genel Bakış', path: '/panel', icon: LayoutDashboard, id: 'overview' },
    { label: 'Şantiye Yönetimi', path: '/panel/sites', icon: Building2, id: 'sites' },
    { label: 'Araç Yönetimi', path: '/panel/vehicles', icon: Truck, id: 'vehicles' },
    { label: 'Km/Motor-Saat Girişi', path: '/panel/meter-readings', icon: Gauge, id: 'meter-readings' },
    { label: 'Şoför Yönetimi', path: '/panel/drivers', icon: BadgeCheck, id: 'drivers' },
    { label: 'Yakıt Hareketleri', path: '/panel/transactions', icon: Fuel, id: 'transactions' },
    { label: 'Tank Durumu', path: '/panel/tanks', icon: Database, id: 'tanks' },
    { label: 'Cihaz Yönetimi', path: '/panel/devices', icon: Cpu, id: 'devices' },
    { label: 'Veri Arşivleme', path: '/panel/archive', icon: Archive, id: 'archive' },
    { label: 'Rapor Merkezi', path: '/panel/reports', icon: FileBarChart, id: 'reports' },
    { label: 'Bildirimler', path: '/panel/notifications', icon: Bell, id: 'notifications' },
    { label: 'Sistem Ayarları', path: '/panel/settings', icon: Settings, id: 'settings' },
    { label: 'Yetkilendirme (Çapraz)', path: '/panel/cross-site', icon: ShieldCheck, id: 'cross-site', requiresModule: 'crossSiteAuth' as const },
    { label: 'Modüllerim', path: '/panel/modules', icon: Blocks, id: 'modules' },
  ];

  const santiyeAllowedIds = ['vehicles', 'meter-readings', 'drivers', 'transactions', 'tanks', 'reports', 'notifications', 'settings'];

  const moduleAllowed = (item: { requiresModule?: keyof CompanyModule }) =>
    !item.requiresModule || currentCompany?.modules?.[item.requiresModule] !== false;
  const navItems = (isManagerMode
    ? allNavItems
    : allNavItems.filter(item => santiyeAllowedIds.includes(item.id))
  ).filter(moduleAllowed);

  const currentPath = location.pathname;

  return (
    <div className="min-h-screen bg-surface text-on-surface flex font-sans antialiased">

      {/* MOBILE MENU BACKDROP OVERLAY */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 md:hidden transition-opacity"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* SAHA YAKIT SIDEBAR */}
      <aside className={`fixed left-0 top-0 h-screen w-64 bg-surface-container-lowest border-r border-outline-variant/20 flex flex-col z-50 select-none transition-transform duration-200 md:translate-x-0 ${
        isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
      }`}>
        <div className="p-6 flex flex-col items-center gap-2 shrink-0">
          <div className="w-12 h-12 bg-primary-container flex items-center justify-center rounded-xl shadow-xs">
            <Construction className="text-on-primary-container w-7 h-7" />
          </div>
          <div className="text-center mt-2 max-w-full">
            <h1 className="text-lg font-bold text-primary tracking-tight uppercase">SAHA YAKIT</h1>
            <p className="text-[10px] text-on-surface-variant tracking-widest uppercase opacity-70 truncate max-w-[13rem]" title={currentCompany.name}>
              {isLoadingInitialData ? 'Yakıt Takip Sistemi' : currentCompany.name}
            </p>
          </div>
        </div>

        {/* Navigation Menu */}
        <nav className="flex-1 mt-2 px-2 space-y-1 overflow-y-auto custom-scrollbar">
          {navItems.map((item) => {
            const isActive = currentPath === item.path || (item.path === '/panel' && currentPath === '/panel/overview');
            const Icon = item.icon;
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => {
                  navigate(item.path);
                  setIsMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-lg transition-all duration-150 font-semibold text-sm cursor-pointer ${
                  isActive
                    ? 'bg-surface-container-low text-primary shadow-xs border border-outline-variant/20'
                    : 'text-on-surface-variant hover:bg-surface-container-low/70 hover:text-on-surface border border-transparent'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="truncate flex-1 text-left">{item.label}</span>
                {item.id === 'notifications' && unreadAlarmCount > 0 && (
                  <span
                    data-testid="unread-alarm-badge"
                    className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-red-500 text-white min-w-[18px] text-center shrink-0"
                  >
                    {unreadAlarmCount > 99 ? '99+' : unreadAlarmCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        <div className="p-4 border-t border-outline-variant/10 shrink-0">
          <button
            type="button"
            onClick={() => {
              logoutCompany();
              navigate('/');
            }}
            className="w-full flex items-center gap-3 px-4 py-3 text-on-surface-variant hover:bg-red-500/10 hover:text-red-500 rounded-sm transition-all font-semibold text-sm cursor-pointer"
          >
            <LogOut className="w-5 h-5" aria-hidden="true" />
            <span>Çıkış Yap</span>
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT WRAPPER */}
      <div className="flex-1 flex flex-col min-w-0 md:ml-64 min-h-screen">

        {/* TOP BAR */}
        <header className="h-16 bg-surface-container-low/90 backdrop-blur-md border-b border-outline-variant/20 flex justify-between items-center px-6 md:px-8 sticky top-0 z-30 select-none">

          <div className="flex items-center gap-4 md:gap-6 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              aria-label={isMobileMenuOpen ? 'Menüyü kapat' : 'Menüyü aç'}
              aria-expanded={isMobileMenuOpen}
              className="md:hidden p-2 text-on-surface hover:bg-surface-container rounded-lg cursor-pointer"
            >
              <Menu className="w-6 h-6" aria-hidden="true" />
            </button>

            <span className="text-lg md:text-xl font-black text-primary tracking-tighter uppercase truncate max-w-[200px] sm:max-w-xs">
              {isLoadingInitialData ? 'YAKIT TAKİP' : currentCompany.name}
            </span>

            <div className="h-4 w-px bg-outline-variant/30 hidden md:block" />

            <div className="hidden md:flex items-center gap-2 px-3 py-1 bg-surface-container-low border border-primary/20 rounded">
              <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
              <span className="text-[10px] text-primary font-bold uppercase tracking-wider">SİSTEM ÇEVRİMİÇİ</span>
            </div>
          </div>

          <div className="flex items-center gap-4">

            {/* Şantiye Filtresi */}
            {isManagerMode ? (
              <div className="hidden lg:flex items-center gap-2 bg-surface-container-low border border-outline-variant/10 px-4 py-2 rounded-lg">
                <span className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant" id="site-filter-label">
                  Şantiye:
                </span>
                <select
                  aria-labelledby="site-filter-label"
                  value={selectedSiteFilter}
                  onChange={(e) => setSelectedSiteFilter(e.target.value)}
                  className="bg-transparent text-xs font-bold text-on-surface outline-none border-none cursor-pointer pr-2"
                >
                  <option value="TÜMÜ" className="bg-surface-container-low text-on-surface">
                    Tüm Şantiyeler ({sites.length})
                  </option>
                  {sites.map(siteName => (
                    <option key={siteName} value={siteName} className="bg-surface-container-low text-on-surface">
                      {siteName}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div
                className="hidden lg:flex items-center gap-2 px-3 py-1.5 bg-surface-container-low border border-outline-variant/20 rounded-lg select-none"
                title="Şantiye Oturumu Kilitlidir"
              >
                <Lock className="w-3.5 h-3.5 text-primary" />
                <span className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Aktif Şantiye:</span>
                <span className="text-xs font-bold text-primary">
                  {currentUser?.siteName || selectedSiteFilter}
                </span>
              </div>
            )}

            {/* User Profile */}
            <div className="flex items-center gap-3 pl-4 border-l border-outline-variant/20">
              <div className="text-right hidden sm:block">
                <p className="text-xs text-on-surface font-bold">
                  {isManagerMode ? 'Yönetici Paneli' : 'Şantiye Paneli'}
                </p>
                <p className="text-[10px] text-on-surface-variant font-medium">
                  {currentUser?.username ? currentUser.username : 'Firma Yetkilisi'}
                </p>
              </div>
              <div className="w-10 h-10 rounded bg-primary-container/15 border border-outline-variant/30 flex items-center justify-center text-primary font-black text-sm uppercase">
                {currentUser?.username ? currentUser.username.substring(0, 2) : 'FY'}
              </div>
            </div>

          </div>

        </header>

        {/* PAGE CONTENT ROUTER OUTLET */}
        <main className="p-6 md:p-8 flex-1 overflow-y-auto custom-scrollbar space-y-8">
          {initialLoadError ? (
            <ErrorState error={{ message: initialLoadError }} onRetry={retryInitialDataLoad} testId="panel-initial-load-error" />
          ) : isLoadingInitialData ? (
            <ListSkeleton rows={6} testId="panel-initial-load-skeleton" />
          ) : (
            <Outlet />
          )}
        </main>

        <footer className="px-8 py-6 border-t border-outline-variant/10 flex flex-col md:flex-row justify-between items-center gap-4 text-on-surface-variant text-[10px] font-bold uppercase tracking-[0.2em]">
          <div>© 2026 SAHA YAKIT — Tüm Hakları Saklıdır.</div>
          <div className="flex gap-6">
            <span>{isLoadingInitialData ? '' : currentCompany.name}</span>
          </div>
        </footer>

      </div>

    </div>
  );
};
