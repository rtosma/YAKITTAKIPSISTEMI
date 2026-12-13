import React, { useEffect, useRef, useState } from 'react';
import { Outlet, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { gsap, useGSAP, prefersReducedMotion, isJsdomEnv } from '../utils/gsap';
import {
  LayoutDashboard,
  Building2,
  Truck,
  Gauge,
  BadgeCheck,
  Award,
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
  Lock,
  ChevronDown
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ListSkeleton } from '../components/ui/ListSkeleton';
import { ErrorState } from '../components/ui/ErrorState';
import type { CompanyModule } from '../types';

type NavItem = {
  labelKey: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  id: string;
  requiresModule?: keyof CompanyModule;
};

type NavGroup = {
  id: string;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
  items: NavItem[];
};

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'reports',
    labelKey: 'layout.groups.reports',
    icon: LayoutDashboard,
    items: [
      { labelKey: 'layout.nav.overview', path: '/panel', icon: LayoutDashboard, id: 'overview' },
      { labelKey: 'layout.nav.transactions', path: '/panel/transactions', icon: Fuel, id: 'transactions' },
      { labelKey: 'layout.nav.reports', path: '/panel/reports', icon: FileBarChart, id: 'reports' },
      { labelKey: 'layout.nav.archive', path: '/panel/archive', icon: Archive, id: 'archive' },
    ],
  },
  {
    id: 'equipment',
    labelKey: 'layout.groups.equipment',
    icon: Truck,
    items: [
      { labelKey: 'layout.nav.vehicles', path: '/panel/vehicles', icon: Truck, id: 'vehicles' },
      { labelKey: 'layout.nav.drivers', path: '/panel/drivers', icon: BadgeCheck, id: 'drivers' },
      { labelKey: 'layout.nav.driverPerformance', path: '/panel/driver-performance', icon: Award, id: 'driver-performance', requiresModule: 'driverScore' },
      { labelKey: 'layout.nav.meterReadings', path: '/panel/meter-readings', icon: Gauge, id: 'meter-readings' },
      { labelKey: 'layout.nav.crossSite', path: '/panel/cross-site', icon: ShieldCheck, id: 'cross-site', requiresModule: 'crossSiteAuth' },
    ],
  },
  {
    id: 'stock',
    labelKey: 'layout.groups.stock',
    icon: Database,
    items: [
      { labelKey: 'layout.nav.tanks', path: '/panel/tanks', icon: Database, id: 'tanks' },
      { labelKey: 'layout.nav.sites', path: '/panel/sites', icon: Building2, id: 'sites' },
      { labelKey: 'layout.nav.devices', path: '/panel/devices', icon: Cpu, id: 'devices' },
    ],
  },
  {
    id: 'settings',
    labelKey: 'layout.groups.settings',
    icon: Settings,
    items: [
      { labelKey: 'layout.nav.settings', path: '/panel/settings', icon: Settings, id: 'settings' },
      { labelKey: 'layout.nav.modules', path: '/panel/modules', icon: Blocks, id: 'modules' },
    ],
  },
];

const SANTIYE_ALLOWED_IDS = ['vehicles', 'meter-readings', 'drivers', 'driver-performance', 'transactions', 'tanks', 'reports', 'notifications', 'settings'];

function isItemActive(itemPath: string, currentPath: string) {
  return currentPath === itemPath || (itemPath === '/panel' && currentPath === '/panel/overview');
}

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
  const mainRef = useRef<HTMLElement>(null);

  const currentPath = location.pathname;

  useGSAP(
    () => {
      if (!mainRef.current || prefersReducedMotion() || isJsdomEnv()) return;
      gsap.fromTo(
        mainRef.current,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.28, ease: 'power2.out', clearProps: 'transform,opacity' }
      );
    },
    { scope: mainRef, dependencies: [currentPath] }
  );

  const activeGroupId =
    NAV_GROUPS.find((g) => g.items.some((item) => isItemActive(item.path, currentPath)))?.id ?? 'reports';

  const [openGroupId, setOpenGroupId] = useState<string>(activeGroupId);

  useEffect(() => {
    if (activeGroupId) {
      setOpenGroupId(activeGroupId);
    }
  }, [activeGroupId]);

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (currentUser?.mustChangePassword) {
    return <Navigate to="/parola-degistir" replace />;
  }

  const moduleAllowed = (item: { requiresModule?: keyof CompanyModule }) =>
    !item.requiresModule || currentCompany?.modules?.[item.requiresModule] !== false;

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items
      .filter((item) => (isManagerMode ? true : SANTIYE_ALLOWED_IDS.includes(item.id)))
      .filter(moduleAllowed),
  })).filter((group) => group.items.length > 0);

  const isNotificationsActive = currentPath === '/panel/notifications';

  return (
    <div className="min-h-screen bg-surface text-on-surface flex font-sans antialiased">

      {/* MOBILE MENU BACKDROP OVERLAY */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-xs z-40 md:hidden transition-opacity"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* COMPACT ACCORDION SIDEBAR */}
      <aside
        data-lenis-prevent=""
        className={`fixed left-0 top-0 h-screen w-60 bg-surface-container-low border-r border-slate-200/80 flex flex-col z-50 select-none transition-transform duration-200 md:translate-x-0 ${
        isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
      }`}>
        {/* Compact Brand Header */}
        <div className="h-14 px-4 border-b border-slate-200/80 flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 bg-primary text-on-primary-container flex items-center justify-center rounded-lg shrink-0 shadow-xs">
            <Construction className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-on-surface tracking-tight leading-tight truncate">{t('layout.brand.name')}</h1>
            <p className="text-[11px] text-on-surface-variant truncate leading-tight" title={currentCompany.name}>
              {isLoadingInitialData ? t('layout.brand.subtitle') : currentCompany.name}
            </p>
          </div>
        </div>

        {/* Grouped Accordion Navigation */}
        <nav className="flex-1 py-3 px-2.5 space-y-1 overflow-y-auto custom-scrollbar">
          {visibleGroups.map((group) => {
            const GroupIcon = group.icon;
            const isOpen = openGroupId === group.id;
            const hasActiveChild = group.items.some((item) => isItemActive(item.path, currentPath));
            return (
              <div key={group.id} className="space-y-0.5">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenGroupId((prev) => (prev === group.id ? '' : group.id))}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    hasActiveChild
                      ? 'bg-primary/8 text-primary'
                      : isOpen
                        ? 'bg-slate-100/90 text-on-surface'
                        : 'text-on-surface-variant hover:bg-slate-100/70 hover:text-on-surface'
                  }`}
                >
                  <GroupIcon className="w-4 h-4 shrink-0" />
                  <span className="truncate flex-1 text-left">{t(group.labelKey)}</span>
                  <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180 opacity-80' : 'opacity-50'}`} />
                </button>

                {isOpen && (
                  <div className="pl-3 py-1 space-y-0.5 border-l border-slate-200 ml-4">
                    {group.items.map((item) => {
                      const active = isItemActive(item.path, currentPath);
                      return (
                        <button
                          key={item.path}
                          type="button"
                          onClick={() => {
                            navigate(item.path);
                            setIsMobileMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                            active
                              ? 'text-primary font-semibold bg-primary/8'
                              : 'text-on-surface-variant font-medium hover:text-on-surface hover:bg-slate-100/70'
                          }`}
                        >
                          <span className="truncate text-left">{t(item.labelKey)}</span>
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${active ? 'bg-primary' : 'bg-transparent'}`} />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {/* Direct Top-Level Notifications Item (unread badge always visible) */}
          <div className="pt-2 border-t border-slate-100 mt-2">
            <button
              type="button"
              onClick={() => {
                navigate('/panel/notifications');
                setIsMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                isNotificationsActive
                  ? 'bg-primary/8 text-primary'
                  : 'text-on-surface-variant hover:bg-slate-100/70 hover:text-on-surface'
              }`}
            >
              <Bell className="w-4 h-4 shrink-0" />
              <span className="truncate flex-1 text-left">{t('layout.nav.notifications')}</span>
              {unreadAlarmCount > 0 && (
                <span
                  data-testid="unread-alarm-badge"
                  className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-red-500 text-white min-w-[18px] text-center shrink-0 tabular-nums"
                >
                  {unreadAlarmCount > 99 ? '99+' : unreadAlarmCount}
                </span>
              )}
            </button>
          </div>
        </nav>

        {/* Sidebar Footer */}
        <div className="p-2.5 border-t border-slate-100 shrink-0">
          <button
            type="button"
            onClick={() => {
              logoutCompany();
              navigate('/');
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 text-on-surface-variant hover:bg-red-50 hover:text-red-600 rounded-lg transition-colors font-medium text-xs cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>{t('common.logout')}</span>
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT WRAPPER */}
      <div className="flex-1 flex flex-col min-w-0 md:ml-60 min-h-screen">

        {/* SLIM TOP BAR */}
        <header className="h-14 bg-surface-container-low/95 backdrop-blur-md border-b border-slate-200/80 flex justify-between items-center px-4 md:px-6 sticky top-0 z-30 select-none">

          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              aria-label={isMobileMenuOpen ? t('layout.menu.close') : t('layout.menu.open')}
              aria-expanded={isMobileMenuOpen}
              className="md:hidden p-1.5 text-on-surface hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title={t('common.systemOnline')} />
              <span className="text-sm font-semibold text-on-surface tracking-tight truncate max-w-[200px] sm:max-w-xs">
                {isLoadingInitialData ? t('layout.brand.shortName') : currentCompany.name}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Şantiye Filtresi */}
            {isManagerMode ? (
              <div className="hidden sm:flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg">
                <span className="text-[11px] font-medium text-on-surface-variant" id="site-filter-label">
                  {t('layout.customer.siteFilterLabel')}
                </span>
                <select
                  aria-labelledby="site-filter-label"
                  value={selectedSiteFilter}
                  onChange={(e) => setSelectedSiteFilter(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-on-surface outline-none border-none cursor-pointer pr-1"
                >
                  <option value="TÜMÜ" className="bg-surface-container-low text-on-surface">
                    {t('layout.customer.allSites', { count: sites.length })}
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
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg select-none"
                title={t('layout.customer.siteSessionLocked')}
              >
                <Lock className="w-3 h-3 text-primary" />
                <span className="text-xs font-medium text-primary">
                  {currentUser?.siteName || selectedSiteFilter}
                </span>
              </div>
            )}

            {/* Compact User Profile */}
            <div className="flex items-center gap-2.5 pl-3 border-l border-slate-200">
              <div className="text-right hidden md:block">
                <p className="text-xs text-on-surface font-medium leading-tight">
                  {currentUser?.username ? currentUser.username : t('layout.customer.defaultUserName')}
                </p>
                <p className="text-[11px] text-on-surface-variant leading-tight">
                  {isManagerMode ? t('layout.customer.managerShort') : t('layout.customer.siteShort')}
                </p>
              </div>
              <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/15 flex items-center justify-center text-primary font-semibold text-xs uppercase">
                {currentUser?.username ? currentUser.username.substring(0, 2) : t('layout.customer.defaultAvatarInitials')}
              </div>
            </div>
          </div>

        </header>

        {/* PAGE CONTENT ROUTER OUTLET */}
        <main ref={mainRef} className="p-4 md:p-6 flex-1 space-y-5 max-w-[1440px] w-full mx-auto">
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
