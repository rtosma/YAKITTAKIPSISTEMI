import React from 'react';
import { useTranslation } from 'react-i18next';
import { NavigateFunction } from 'react-router-dom';
import { Building2, Construction, LogOut } from 'lucide-react';
import { CurrentUser } from '../../context/appContextTypes';

interface SitePanelHeaderProps {
  activeSiteName: string;
  currentUser: CurrentUser;
  logoutCompany: () => void;
  navigate: NavigateFunction;
}

export const SitePanelHeader: React.FC<SitePanelHeaderProps> = ({ activeSiteName, currentUser, logoutCompany, navigate }) => {
  const { t } = useTranslation();

  return (
    <header className="h-14 bg-white/95 backdrop-blur-sm border-b border-slate-200/90 flex justify-between items-center px-5 md:px-7 sticky top-0 z-30 select-none">

      <div className="flex items-center gap-3 md:gap-4 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 bg-primary flex items-center justify-center rounded-lg shadow-xs shrink-0">
            <Construction className="text-on-primary-container w-4 h-4" />
          </div>
          <div className="min-w-0">
            <span className="text-sm md:text-base font-semibold text-on-surface tracking-tight block truncate">
              {t('santiye.header.brandName')}
            </span>
          </div>
        </div>

        <div className="h-4 w-px bg-slate-200 hidden md:block" />

        <div className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 border border-emerald-200/70 rounded-full">
          <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-[11px] text-emerald-700 font-medium">{t('common.systemOnline')}</span>
        </div>

        <div className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 border border-slate-200/80 rounded-full">
          <Building2 className="w-3.5 h-3.5 text-on-surface-variant" />
          <span data-testid="site-panel-site-name" className="text-[11px] text-on-surface-variant font-medium">
            {activeSiteName}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2.5">
          <div className="text-right hidden sm:block">
            <p className="text-xs text-on-surface font-medium leading-tight">{t('santiye.header.panelTitle')}</p>
            <p className="text-[11px] text-on-surface-variant">
              {currentUser?.username || t('santiye.header.defaultOperatorName')}
            </p>
          </div>
          <div className="w-8 h-8 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-primary font-semibold text-xs uppercase">
            {currentUser?.username ? currentUser.username.substring(0, 2) : t('santiye.header.defaultInitials')}
          </div>
        </div>

        <button
          type="button"
          data-testid="site-logout"
          onClick={() => {
            logoutCompany();
            navigate('/santiye-login');
          }}
          aria-label={t('santiye.header.logout')}
          className="min-h-[44px] flex items-center gap-1.5 bg-white hover:bg-red-50 border border-slate-200 hover:border-red-200 text-on-surface-variant hover:text-red-600 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">{t('santiye.header.logout')}</span>
        </button>
      </div>

    </header>
  );
};
