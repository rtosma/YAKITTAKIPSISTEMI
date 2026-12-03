import React, { useState } from 'react';
import { Outlet, useNavigate, useLocation, Navigate } from 'react-router-dom';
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
import { useApp } from '../context/AppContext';
import { ROLE_GROUPS, roleAllowed } from '../utils/permissions';

export const DeveloperLayout: React.FC = () => {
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

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (currentUser?.mustChangePassword) {
    return <Navigate to="/parola-degistir" replace />;
  }

  if (!roleAllowed(currentUser?.role, ROLE_GROUPS.ADMIN)) {
    return <Navigate to="/403" replace />;
  }

  const navItems = [
    { label: 'Sistem Genel Bakış', path: '/admin', icon: LayoutDashboard },
    { label: 'Tüm Firmalar', path: '/admin/tenants', icon: Building2 },
    { label: 'Lisanslar & Modüller', path: '/admin/modules', icon: Blocks },
    { label: 'ESP32 Cihaz Yönetimi', path: '/admin/devices', icon: Cpu },
    { label: 'Canlı Sistem Logları', path: '/admin/logs', icon: Terminal },
    { label: 'Sistem Sağlığı', path: '/admin/health', icon: Activity },
  ];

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

      {/* DEVELOPER SIDEBAR */}
      <aside className={`fixed left-0 top-0 h-screen w-64 bg-surface-container-lowest border-r border-outline-variant/20 flex flex-col z-50 select-none transition-transform duration-200 md:translate-x-0 ${
        isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
      }`}>
        <div className="p-6 flex flex-col items-center gap-2 shrink-0">
          <div className="w-12 h-12 bg-primary-container flex items-center justify-center rounded-xl shadow-xs">
            <Terminal className="text-on-primary-container w-7 h-7" />
          </div>
          <div className="text-center mt-2">
            <h1 className="text-lg font-bold text-primary tracking-tight uppercase">SAHA YAKIT</h1>
            <p className="text-[10px] text-on-surface-variant tracking-widest uppercase opacity-70">Süper Admin Paneli</p>
          </div>
        </div>

        {/* Navigation Menu */}
        <nav className="flex-1 mt-4 px-2 space-y-1 overflow-y-auto custom-scrollbar">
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
                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-lg transition-all duration-150 font-semibold text-sm cursor-pointer ${
                  isActive
                    ? 'bg-surface-container-low text-primary shadow-xs border border-outline-variant/20'
                    : 'text-on-surface-variant hover:bg-surface-container-low/70 hover:text-on-surface border border-transparent'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer - Hardware status */}
        <div className="p-4 border-t border-outline-variant/10 space-y-3 shrink-0">
          <div className="bg-surface-container-low p-3 rounded-lg border border-outline-variant/10 text-xs font-mono space-y-1">
            <div className="flex items-center justify-between text-on-surface-variant font-bold text-[10px] tracking-wider">
              <span>MQTT BROKER</span>
              <span className="text-emerald-700">ONLINE</span>
            </div>
            <p className="text-[10px] text-on-surface-variant/70">{hardwareDevices.length} Cihaz Bağlı | Port: 1883</p>
          </div>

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

        {/* DEVELOPER HEADER */}
        <header className="h-16 bg-surface-container-low/90 backdrop-blur-md border-b border-outline-variant/20 flex justify-between items-center px-6 md:px-8 sticky top-0 z-30 select-none">

          <div className="flex items-center gap-4 md:gap-6">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              aria-label="Menüyü aç"
              className="md:hidden p-2 text-on-surface hover:bg-surface-container rounded-lg cursor-pointer"
            >
              <Menu className="w-6 h-6" />
            </button>

            <span className="text-lg md:text-xl font-black text-primary tracking-tighter uppercase">
              GELİŞTİRİCİ MERKEZİ
            </span>
            <div className="h-4 w-px bg-outline-variant/30 hidden md:block" />
            <div className="hidden md:flex items-center gap-2 px-3 py-1 bg-surface-container-low border border-primary/20 rounded">
              <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
              <span className="text-[10px] text-primary font-bold uppercase tracking-wider">PLATFORM ÇEVRİMİÇİ</span>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">

            {/* Simüle Gecikme Dropdown */}
            <div className="hidden lg:flex items-center gap-2 bg-surface-container-low border border-outline-variant/10 px-3 py-1.5 rounded-lg text-xs font-mono">
              <span className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Gecikme:</span>
              <select
                aria-label="Simüle Gecikme"
                value={simulatedLatencyMs}
                onChange={(e) => setSimulatedLatencyMs(Number(e.target.value))}
                className="bg-transparent text-primary font-bold outline-none cursor-pointer"
              >
                <option value={50} className="bg-surface-container-low">50 ms</option>
                <option value={200} className="bg-surface-container-low">200 ms</option>
                <option value={500} className="bg-surface-container-low">500 ms</option>
                <option value={1200} className="bg-surface-container-low">1200 ms</option>
              </select>
            </div>

            {/* Log Akışı Toggle Switch */}
            <button
              type="button"
              onClick={() => setIsLogStreamActive(!isLogStreamActive)}
              className={`hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer border ${
                isLogStreamActive
                  ? 'bg-green-500/10 text-emerald-700 border-green-500/20'
                  : 'bg-surface-container-low text-on-surface-variant border-outline-variant/10'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isLogStreamActive ? 'bg-green-500 animate-pulse' : 'bg-on-surface-variant/40'}`} />
              <span>{isLogStreamActive ? 'Log Akışı AÇIK' : 'Log Akışı KAPALI'}</span>
            </button>

            {/* "Müşteri Paneline Geç" Primary Button */}
            <button
              type="button"
              onClick={() => navigate('/panel')}
              className="px-4 py-2 bg-primary-container text-on-primary-container font-black rounded-lg text-xs uppercase tracking-wider flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer shadow-lg shadow-primary-container/10"
            >
              <span>Müşteri Paneline Geç</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>

          </div>

        </header>

        {/* PAGE CONTENT ROUTER OUTLET */}
        <main className="p-6 md:p-8 flex-1 overflow-y-auto custom-scrollbar space-y-8">
          <Outlet />
        </main>

        <footer className="px-8 py-6 border-t border-outline-variant/10 flex flex-col md:flex-row justify-between items-center gap-4 text-on-surface-variant text-[10px] font-bold uppercase tracking-[0.2em]">
          <div>© 2026 SAHA YAKIT — Süper Admin Kontrol Merkezi</div>
        </footer>

      </div>

    </div>
  );
};
