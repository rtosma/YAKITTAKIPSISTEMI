import React from 'react';
import { useTranslation } from 'react-i18next';
import { NavigateFunction } from 'react-router-dom';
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
    <header className="h-16 bg-[#1c1b1b] border-b border-[#353535] px-6 flex items-center justify-between sticky top-0 z-30 select-none">
      
      <div className="flex items-center space-x-3">
        <div className="w-9 h-9 rounded-xl bg-[#a1e8a2] text-[#0d3811] flex items-center justify-center font-black shadow">
          <span className="material-symbols-outlined text-xl">construction</span>
        </div>
        <div>
          <h1 className="font-extrabold text-[#e5e2e1] text-xs tracking-wider uppercase">
            {t('santiye.header.title')}
          </h1>
          <p data-testid="site-panel-site-name" className="text-[10px] text-[#a1e8a2] font-mono font-bold">{activeSiteName}</p>
        </div>
      </div>

      <div className="flex items-center space-x-4">
        
        {/* User badge */}
        <div className="flex items-center space-x-2.5 bg-[#20201f] border border-[#353535] px-3 py-1.5 rounded-xl">
          <div className="w-6 h-6 rounded-full bg-[#a1e8a2] text-[#0d3811] flex items-center justify-center text-[10px] font-black uppercase">
            {currentUser?.username ? currentUser.username.substring(0, 2) : t('santiye.header.defaultInitials')}
          </div>
          <div className="hidden sm:block">
            <p className="text-xs font-bold text-[#e5e2e1] leading-tight">
              {currentUser?.username || t('santiye.header.defaultOperatorName')}
            </p>
            <p className="text-[9px] text-[#d5c4ab] font-mono">{t('santiye.header.roleLabel')}</p>
          </div>
        </div>

        {/* Logout button */}
        <button
          data-testid="site-logout"
          onClick={() => {
            logoutCompany();
            navigate('/santiye-login');
          }}
          aria-label={t('santiye.header.logout')}
          className="flex items-center space-x-1.5 bg-[#ffb4ab]/10 hover:bg-[#ffb4ab]/20 border border-[#ffb4ab]/30 text-[#ffb4ab] px-3.5 py-3.5 rounded-xl text-xs font-bold transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-sm" aria-hidden="true">logout</span>
          <span className="hidden sm:inline">{t('santiye.header.logout')}</span>
        </button>

      </div>

    </header>
  );
};
