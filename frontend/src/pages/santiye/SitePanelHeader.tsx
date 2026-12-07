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
    <header className="h-16 bg-surface-container-low/90 backdrop-blur-md border-b border-outline-variant/20 flex justify-between items-center px-6 md:px-8 sticky top-0 z-30 select-none">

      <div className="flex items-center gap-4 md:gap-6 min-w-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 bg-primary-container flex items-center justify-center rounded-lg shadow-xs shrink-0">
            <Construction className="text-on-primary-container w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-base md:text-lg font-black text-primary tracking-tighter uppercase block truncate">
              {t('santiye.header.brandName')}
            </span>
          </div>
        </div>

        <div className="h-4 w-px bg-outline-variant/30 hidden md:block" />

        <div className="hidden md:flex items-center gap-2 px-3 py-1 bg-surface-container-low border border-primary/20 rounded">
          <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
          <span className="text-[10px] text-primary font-bold uppercase tracking-wider">{t('common.systemOnline')}</span>
        </div>

        <div className="hidden lg:flex items-center gap-2 px-3 py-1 bg-surface-container-low border border-outline-variant/20 rounded">
          <Building2 className="w-3.5 h-3.5 text-on-surface-variant" />
          <span data-testid="site-panel-site-name" className="text-[10px] text-on-surface-variant font-bold uppercase tracking-wider">
            {activeSiteName}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block">
            <p className="text-xs text-on-surface font-bold">{t('santiye.header.panelTitle')}</p>
            <p className="text-[10px] text-on-surface-variant font-medium">
              {currentUser?.username || t('santiye.header.defaultOperatorName')}
            </p>
          </div>
          <div className="w-10 h-10 rounded bg-primary-container/15 border border-outline-variant/30 flex items-center justify-center text-primary font-black text-sm uppercase">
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
          className="min-h-[44px] flex items-center gap-2 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-500 px-3.5 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span className="hidden sm:inline">{t('santiye.header.logout')}</span>
        </button>
      </div>

    </header>
  );
};
