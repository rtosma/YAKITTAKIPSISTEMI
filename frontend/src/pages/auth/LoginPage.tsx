import React, { useState } from 'react';
import { useNavigate, useSearchParams, Navigate } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { Construction, Lock, User, ArrowRight, AlertCircle, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AnimatedContent, SpotlightCard } from '../../components/reactbits';

export const LoginPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { loginCompany, isAuthenticated } = useApp();
  const [searchParams] = useSearchParams();
  const resetSuccess = searchParams.get('reset') === 'success';

  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  if (isAuthenticated) {
    return <Navigate to="/panel" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!username.trim()) {
      setErrorMessage(t('auth.login.errors.usernameRequired'));
      return;
    }

    if (!password.trim()) {
      setErrorMessage(t('auth.login.errors.passwordRequired'));
      return;
    }

    setIsLoading(true);

    try {
      const result = await loginCompany(username, password);
      setIsLoading(false);

      if (result.success) {
        navigate('/panel');
      } else {
        setErrorMessage(result.error || t('auth.login.errors.loginFailed'));
      }
    } catch {
      setIsLoading(false);
      setErrorMessage(t('auth.errors.systemError'));
    }
  };

  return (
    <main className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-6 relative overflow-hidden font-sans antialiased">
      {/* Background Accents (Kuşak Beton Tektonik Komuta stili) */}
      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary via-secondary to-primary opacity-50" />
      <div className="absolute -top-24 -left-24 w-96 h-96 bg-primary/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-secondary/5 rounded-full blur-3xl pointer-events-none" />

      <AnimatedContent
        distance={10}
        scale={0.99}
        duration={0.22}
        className="w-full max-w-md relative z-10"
      >
        <SpotlightCard className="bg-surface-container-low border border-outline-variant/20 rounded-2xl p-8 shadow-2xl relative">
          <div className="flex flex-col items-center mb-8">
            <div className="w-16 h-16 bg-primary-container flex items-center justify-center rounded-2xl shadow-inner mb-4">
              <Construction className="text-on-primary-container w-10 h-10" />
            </div>
            <h1 className="text-2xl font-black text-primary tracking-tighter uppercase">{t('layout.brand.name')}</h1>
            <p className="text-[10px] text-on-surface-variant tracking-[0.3em] uppercase font-bold opacity-70 mt-1">
              {t('auth.login.subtitle')}
            </p>
          </div>

          {resetSuccess && !errorMessage && (
            <AnimatedContent
              distance={10}
              reverse
              duration={0.25}
              className="mb-6 p-4 bg-green-500/10 border border-green-500/20 rounded-xl flex items-center gap-3 text-emerald-700"
            >
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <p className="text-xs font-bold">{t('auth.login.resetSuccess')}</p>
            </AnimatedContent>
          )}

          {errorMessage && (
            <AnimatedContent
              data-testid="login-error"
              distance={10}
              reverse
              duration={0.25}
              className="mb-6 p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-center gap-3 text-red-500"
            >
              <AlertCircle className="w-5 h-5 shrink-0" />
              <p className="text-xs font-bold uppercase tracking-wider">{errorMessage}</p>
            </AnimatedContent>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <label htmlFor="login-username-input" className="text-[10px] font-black text-on-surface-variant uppercase tracking-widest ml-1 block">
                {t('auth.login.usernameLabel')}
              </label>
              <div className="relative group">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-on-surface-variant group-focus-within:text-primary transition-colors pointer-events-none" />
                <input
                  id="login-username-input"
                  type="text"
                  data-testid="login-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={t('auth.login.usernamePlaceholder')}
                  className="w-full bg-surface-container-lowest border border-outline-variant/20 rounded-xl py-4 pl-12 pr-4 text-sm text-on-surface focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all outline-none placeholder:text-on-surface-variant/40 font-medium"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="login-password-input" className="text-[10px] font-black text-on-surface-variant uppercase tracking-widest ml-1">
                  {t('auth.login.passwordLabel')}
                </label>
                <button
                  type="button"
                  onClick={() => navigate('/parola-unuttum')}
                  className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant hover:text-primary hover:underline cursor-pointer"
                >
                  {t('auth.forgotPasswordLink')}
                </button>
              </div>
              <div className="relative group">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-on-surface-variant group-focus-within:text-primary transition-colors pointer-events-none" />
                <input
                  id="login-password-input"
                  data-testid="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-surface-container-lowest border border-outline-variant/20 rounded-xl py-4 pl-12 pr-12 text-sm text-on-surface focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all outline-none placeholder:text-on-surface-variant/40 font-medium"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? t('common.hidePassword') : t('common.showPassword')}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              data-testid="login-submit"
              disabled={isLoading}
              className="w-full bg-primary text-on-primary-container py-4 rounded-xl text-xs font-black uppercase tracking-widest flex items-center justify-center gap-3 hover:brightness-110 active:scale-[0.98] transition-all shadow-lg shadow-primary/10 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isLoading ? (
                <div className="w-5 h-5 border-2 border-on-primary-container border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>{t('auth.login.submit')}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-outline-variant/10 text-center space-y-3">
            <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-widest">
              <Trans
                i18nKey="auth.login.securityNotice"
                components={{
                  protocol: <span className="text-primary" />
                }}
              />
            </p>
            <div className="flex items-center justify-center gap-6 pt-1">
              <button
                type="button"
                onClick={() => navigate('/santiye-login')}
                className="text-[10px] text-primary font-bold uppercase tracking-widest hover:underline cursor-pointer"
              >
                {t('auth.login.siteLoginLink')}
              </button>
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="text-[10px] text-secondary font-bold uppercase tracking-widest hover:underline cursor-pointer"
              >
                {t('auth.login.developerPanelLink')}
              </button>
            </div>
          </div>
        </SpotlightCard>

        <p className="text-center mt-8 text-[10px] text-on-surface-variant/50 font-bold uppercase tracking-[0.2em]">
          {t('auth.footer')}
        </p>
      </AnimatedContent>
    </main>
  );
};
