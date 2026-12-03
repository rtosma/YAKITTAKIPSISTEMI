import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { homePathForRole } from '../utils/permissions';

export const ForbiddenPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isAuthenticated, currentUser } = useApp();

  // FE-803: kullanıcıyı kendi rolünün ana paneline geri gönder — yoksa
  // "/panel'e dön" butonu yetkisiz bir kullanıcıyı tekrar /403'e düşürür (döngü).
  const backPath = isAuthenticated ? homePathForRole(currentUser?.role) : '/';

  return (
    <div data-testid="forbidden-page" className="min-h-screen bg-[#131313] text-[#e5e2e1] flex flex-col items-center justify-center p-6 text-center select-none font-sans antialiased">
      <div className="max-w-md w-full bg-[#1c1b1b] border border-[#353535] p-8 rounded-3xl shadow-2xl space-y-6">

        {/* 403 Icon & Badge */}
        <div className="w-20 h-20 rounded-2xl bg-[#ffb4ab]/10 border border-[#ffb4ab]/30 text-[#ffb4ab] flex items-center justify-center mx-auto shadow-inner">
          <span className="material-symbols-outlined text-4xl">gpp_bad</span>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-mono font-bold text-[#ffb4ab] uppercase tracking-widest bg-[#20201f] px-3 py-1 rounded-full border border-[#353535]">
            {t('errors.forbiddenPage.badge')}
          </span>
          <h1 className="text-2xl font-black text-[#e5e2e1] uppercase tracking-wider">
            {t('errors.forbiddenPage.title')}
          </h1>
          <p className="text-xs text-[#d5c4ab] font-medium leading-relaxed">
            {t('errors.forbiddenPage.description')}
          </p>
        </div>

        {/* Action Button */}
        <button
          onClick={() => navigate(backPath)}
          className="w-full py-3 bg-gradient-to-r from-[#ffdca1] to-[#ffb77f] hover:from-[#ffe8c2] hover:to-[#ffc896] text-[#412d00] font-black rounded-xl text-xs uppercase tracking-wider transition-all shadow-md cursor-pointer flex items-center justify-center space-x-2"
        >
          <span className="material-symbols-outlined text-lg">
            {isAuthenticated ? 'dashboard' : 'arrow_back'}
          </span>
          <span>{isAuthenticated ? t('errors.backToPanel') : t('errors.backToLogin')}</span>
        </button>

      </div>
    </div>
  );
};
