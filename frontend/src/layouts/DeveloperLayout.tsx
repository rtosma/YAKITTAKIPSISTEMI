import React, { useRef, useState } from 'react';
import { Outlet, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { gsap, useGSAP, prefersReducedMotion, isJsdomEnv } from '../utils/gsap';
import {
  LayoutDashboard,
  Building2,
  Blocks,
  Cpu,
  Terminal,
  Activity,
  LogOut,
  Menu,
  ArrowUpRight
} from 'lucide-react';
import { BrandLogo } from '../components/common/BrandLogo';
import { useApp } from '../context/AppContext';
import { PANELS, permissionGranted } from '../utils/permissions';

export const DeveloperLayout: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    simulatedLatencyMs,
    setSimulatedLatencyMs,
    isLogStreamActive,
    setIsLogStreamActive,
    hardwareDevices,
    isAuthenticated,
    currentUser,
    logoutCompany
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

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (currentUser?.mustChangePassword) {
    return <Navigate to="/parola-degistir" replace />;
  }

  if (!permissionGranted(currentUser?.permissions, PANELS.ADMIN)) {
    return <Navigate to="/403" replace />;
  }

  const navItems = [
    { labelKey: 'layout.developer.nav.overview', path: '/admin', icon: LayoutDashboard },
    { labelKey: 'layout.developer.nav.tenants', path: '/admin/tenants', icon: Building2 },
    { labelKey: 'layout.developer.nav.modules', path: '/admin/modules', icon: Blocks },
    { labelKey: 'layout.developer.nav.devices', path: '/admin/devices', icon: Cpu },
    { labelKey: 'layout.developer.nav.logs', path: '/admin/logs', icon: Terminal },
    { labelKey: 'layout.developer.nav.health', path: '/admin/health', icon: Activity },
  ];

  return (
    <div className="min-h-dvh bg-surface text-on-surface flex font-sans antialiased">

      {/* MOBILE MENU BACKDROP OVERLAY */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 md:hidden transition-opacity"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* DEVELOPER SIDEBAR */}
      <aside
        data-lenis-prevent=""
        className={`fixed left-0 top-0 h-dvh w-60 bg-surface-container-low border-r border-slate-200/80 flex flex-col z-50 select-none transition-transform duration-200 md:translate-x-0 ${
        isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
      }`}>
        <div className="h-14 px-4 border-b border-slate-200/80 flex items-center gap-2.5 shrink-0">
          <BrandLogo className="w-8 h-8 rounded-lg shadow-xs" />
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-on-surface tracking-tight truncate">{t('layout.brand.name')}</h1>
            <p className="text-[11px] text-on-surface-variant truncate">{t('layout.developer.superAdminSubtitle')}</p>
          </div>
        </div>

        {/* Navigation Menu */}
        <nav className="flex-1 py-3 px-2.5 space-y-1 overflow-y-auto custom-scrollbar">
          {navItems.map((item) => {
            const isActive = currentPath === item.path || (item.path === '/admin' && currentPath === '/admin/overview');
            const Icon = item.icon;
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => {
                  navigate(item.path);
                  setIsMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg transition-colors font-medium text-xs cursor-pointer ${
                  isActive
                    ? 'bg-primary/8 text-primary font-semibold'
                    : 'text-on-surface-variant hover:bg-slate-100/70 hover:text-on-surface'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t(item.labelKey)}</span>
                </span>
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isActive ? 'bg-primary' : 'bg-transparent'}`} />
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer - Hardware status */}
        <div className="p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] border-t border-slate-100 space-y-2.5 shrink-0">
          <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200/80 text-xs font-mono space-y-1">
            <div className="flex items-center justify-between text-on-surface-variant font-medium text-[11px]">
              <span>{t('layout.developer.mqttBroker')}</span>
              <span className="text-emerald-700 font-semibold">{t('layout.developer.mqttOnline')}</span>
            </div>
            <p className="text-[11px] text-on-surface-variant/80">{t('common.counts.deviceConnected', { count: hardwareDevices.length })} | {t('layout.developer.mqttPort', { port: 1883 })}</p>
          </div>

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
      <div className="flex-1 flex flex-col min-w-0 md:ml-60 min-h-dvh">

        {/* DEVELOPER HEADER */}
        <header className="h-14 bg-surface-container-low/95 backdrop-blur-md border-b border-slate-200/80 flex justify-between items-center px-4 md:px-6 sticky top-0 z-30 select-none">

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              aria-label={isMobileMenuOpen ? t('layout.menu.close') : t('layout.menu.open')}
              aria-expanded={isMobileMenuOpen}
              className="md:hidden p-1.5 text-on-surface hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <span className="text-sm font-semibold text-on-surface tracking-tight">
              {t('layout.developer.centerTitle')}
            </span>
            <div className="h-4 w-px bg-slate-200 hidden md:block" />
            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 border border-emerald-200/70 rounded-full">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span className="text-[11px] text-emerald-700 font-medium">{t('common.platformOnline')}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">

            {/* Simüle Gecikme Dropdown */}
            <div className="hidden lg:flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg text-xs font-mono">
              <span className="text-[11px] font-medium text-on-surface-variant">{t('layout.developer.latencyLabel')}</span>
              <select
                aria-label={t('layout.developer.latencyAriaLabel')}
                value={simulatedLatencyMs}
                onChange={(e) => setSimulatedLatencyMs(Number(e.target.value))}
                className="bg-transparent text-primary font-semibold outline-none cursor-pointer"
              >
                <option value={50} className="bg-surface-container-low">{t('layout.developer.latencyMs', { value: 50 })}</option>
                <option value={200} className="bg-surface-container-low">{t('layout.developer.latencyMs', { value: 200 })}</option>
                <option value={500} className="bg-surface-container-low">{t('layout.developer.latencyMs', { value: 500 })}</option>
                <option value={1200} className="bg-surface-container-low">{t('layout.developer.latencyMs', { value: 1200 })}</option>
              </select>
            </div>

            {/* Log Akışı Toggle Switch */}
            <button
              type="button"
              onClick={() => setIsLogStreamActive(!isLogStreamActive)}
              className={`hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer border ${
                isLogStreamActive
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-50 text-on-surface-variant border-slate-200'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${isLogStreamActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />
              <span>{isLogStreamActive ? t('layout.developer.logStreamOn') : t('layout.developer.logStreamOff')}</span>
            </button>

            {/* "Müşteri Paneline Geç" Primary Button */}
            <button
              type="button"
              onClick={() => navigate('/panel')}
              className="px-3.5 py-1.5 bg-primary hover:bg-primary-container text-on-primary-container font-medium rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <span>{t('layout.developer.switchToCustomer')}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>

          </div>

        </header>

        {/* PAGE CONTENT ROUTER OUTLET */}
        <main ref={mainRef} className="p-4 md:p-6 flex-1 space-y-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>

        <footer className="px-8 py-6 border-t border-outline-variant/10 flex flex-col md:flex-row justify-between items-center gap-4 text-on-surface-variant text-[10px] font-bold uppercase tracking-[0.2em]">
          <div>{t('layout.developer.footerCopyright')}</div>
        </footer>

      </div>

    </div>
  );
};
