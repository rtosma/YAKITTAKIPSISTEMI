import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const NotFoundPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isAuthenticated } = useApp();

  return (
    <main className="min-h-screen bg-surface text-on-surface flex flex-col items-center justify-center p-6 text-center select-none font-sans antialiased relative overflow-hidden">
      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary via-secondary to-primary opacity-50" />
      <div className="max-w-md w-full bg-surface-container-low border border-outline-variant/20 p-8 rounded-2xl shadow-2xl space-y-6 relative z-10">
        <div className="w-16 h-16 rounded-2xl bg-primary-container/15 border border-primary/20 text-primary flex items-center justify-center mx-auto">
          <AlertTriangle className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <span className="text-[10px] font-black text-primary uppercase tracking-widest bg-primary-container/10 px-3 py-1 rounded border border-primary/20 inline-block">
            {t('errors.notFoundPage.badge')}
          </span>
          <h1 className="text-2xl font-black text-on-surface uppercase tracking-tight">
            {t('errors.notFoundPage.title')}
          </h1>
          <p className="text-xs text-on-surface-variant font-medium leading-relaxed">
            <Trans
              i18nKey="errors.notFoundPage.description"
              values={{ path: window.location.pathname }}
              components={{
                code: <code className="text-primary font-mono bg-surface-container-lowest px-1.5 py-0.5 rounded" />
              }}
            />
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate(isAuthenticated ? '/panel' : '/')}
          className="w-full py-3.5 bg-primary text-on-primary-container hover:brightness-110 font-black rounded-xl text-xs uppercase tracking-widest transition-all shadow-lg shadow-primary/10 cursor-pointer flex items-center justify-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isAuthenticated ? t('errors.backToPanel') : t('errors.backToLogin')}</span>
        </button>
      </div>
    </main>
  );
};
