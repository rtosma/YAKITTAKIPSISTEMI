import React, { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Construction, Building2, Terminal, ArrowRight } from 'lucide-react';
import { gsap, useGSAP, prefersReducedMotion, isJsdomEnv } from '../../utils/gsap';
import { SpotlightCard } from '../../components/reactbits';

export const WelcomeScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const scopeRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (!scopeRef.current || prefersReducedMotion() || isJsdomEnv()) return;
      gsap.fromTo(
        '[data-welcome-card]',
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: 0.25,
          stagger: 0.06,
          ease: 'power2.out',
          clearProps: 'transform,opacity'
        }
      );
    },
    { scope: scopeRef }
  );

  return (
    <div ref={scopeRef} className="min-h-screen bg-surface text-on-surface flex flex-col justify-between p-6 md:p-12 font-sans antialiased relative overflow-hidden">
      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary via-secondary to-primary opacity-50" />
      <div className="absolute -top-24 -left-24 w-96 h-96 bg-primary/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-secondary/5 rounded-full blur-3xl pointer-events-none" />

      {/* Brand Header */}
      <header className="flex items-center justify-between border-b border-outline-variant/20 pb-6 max-w-5xl w-full mx-auto relative z-10">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-lg bg-primary-container text-on-primary-container flex items-center justify-center shadow-inner">
            <Construction className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-black text-primary text-lg tracking-tight uppercase">{t('layout.brand.name')}</h1>
            <p className="text-[10px] text-on-surface-variant uppercase tracking-widest font-bold opacity-70">
              {t('auth.welcome.brandTagline')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 px-3 py-1 bg-surface-container-low border border-primary/20 rounded">
          <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
          <span className="text-[10px] text-primary font-bold uppercase tracking-wider">{t('common.systemOnline')}</span>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-5xl w-full mx-auto my-12 space-y-12 relative z-10">
        <div className="text-center space-y-2 max-w-2xl mx-auto">
          <span className="text-[10px] font-black text-primary uppercase tracking-[0.3em]">
            {t('auth.welcome.eyebrow')}
          </span>
          <h2 className="text-3xl md:text-4xl font-black text-on-surface tracking-tight uppercase">
            {t('auth.welcome.title')}
          </h2>
          <p className="text-sm text-on-surface-variant font-medium leading-relaxed">
            {t('auth.welcome.description')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <SpotlightCard
            data-welcome-card=""
            spotlightColor="rgba(46, 135, 164, 0.18)"
            onClick={() => navigate('/panel')}
            className="bg-surface-container-low border border-outline-variant/20 hover:border-primary hover:-translate-y-1 border-l-4 border-l-primary rounded-xl p-8 cursor-pointer group transition-all duration-200 shadow-xs hover:shadow-lg"
          >
            <div className="flex flex-col justify-between space-y-8 h-full">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-lg bg-primary-container text-on-primary-container flex items-center justify-center shadow-inner">
                  <Building2 className="w-6 h-6" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded bg-primary-container/10 text-primary border border-primary/20">
                  {t('auth.welcome.customerBadge')}
                </span>
              </div>

              <div>
                <h3 className="text-xl font-black text-on-surface uppercase tracking-tight group-hover:text-primary transition-colors">
                  {t('auth.welcome.customerTitle')}
                </h3>
                <p className="text-xs text-on-surface-variant font-bold uppercase tracking-wider mt-1">
                  {t('auth.welcome.customerSubtitle')}
                </p>
              </div>

              <p className="text-xs text-on-surface-variant font-medium leading-relaxed">
                {t('auth.welcome.customerDescription')}
              </p>
            </div>

            <div className="pt-4 border-t border-outline-variant/10 flex items-center justify-between text-xs font-black uppercase tracking-widest text-primary">
              <span>{t('auth.welcome.customerCta')}</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </div>
            </div>
          </SpotlightCard>

          <SpotlightCard
            data-welcome-card=""
            spotlightColor="rgba(224, 109, 6, 0.18)"
            onClick={() => navigate('/admin')}
            className="bg-surface-container-low border border-outline-variant/20 hover:border-secondary hover:-translate-y-1 border-l-4 border-l-secondary rounded-xl p-8 cursor-pointer group transition-all duration-200 shadow-xs hover:shadow-lg"
          >
            <div className="flex flex-col justify-between space-y-8 h-full">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-lg bg-secondary-container text-on-primary-container flex items-center justify-center shadow-inner">
                  <Terminal className="w-6 h-6" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded bg-secondary/10 text-secondary border border-secondary/20">
                  {t('auth.welcome.developerBadge')}
                </span>
              </div>

              <div>
                <h3 className="text-xl font-black text-on-surface uppercase tracking-tight group-hover:text-secondary transition-colors">
                  {t('auth.welcome.developerTitle')}
                </h3>
                <p className="text-xs text-on-surface-variant font-bold uppercase tracking-wider mt-1">
                  {t('auth.welcome.developerSubtitle')}
                </p>
              </div>

              <p className="text-xs text-on-surface-variant font-medium leading-relaxed">
                {t('auth.welcome.developerDescription')}
              </p>
            </div>

            <div className="pt-4 border-t border-outline-variant/10 flex items-center justify-between text-xs font-black uppercase tracking-widest text-secondary">
              <span>{t('auth.welcome.developerCta')}</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </div>
            </div>
          </SpotlightCard>
        </div>
      </main>

      <footer className="text-center text-[10px] text-on-surface-variant/60 font-bold uppercase tracking-[0.2em] max-w-5xl w-full mx-auto pt-6 border-t border-outline-variant/10 relative z-10">
        {t('auth.welcome.footer')}
      </footer>
    </div>
  );
};
