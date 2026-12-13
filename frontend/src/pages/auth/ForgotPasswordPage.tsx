import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Construction, User, ArrowRight, AlertCircle, CheckCircle2, KeyRound } from 'lucide-react';
import { apiFetch } from '../../utils/api';
import { AnimatedContent, SpotlightCard } from '../../components/reactbits';

export const ForgotPasswordPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [devResetToken, setDevResetToken] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!username.trim()) {
      setErrorMessage(t('auth.forgotPassword.errors.usernameRequired'));
      return;
    }

    setIsLoading(true);
    try {
      const data = await apiFetch('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim() })
      });
      setSubmitted(true);
      setDevResetToken(data?.devResetToken ?? null);
    } catch (err: any) {
      setErrorMessage(err.message || t('auth.forgotPassword.errors.submitFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-6 relative overflow-hidden font-sans antialiased">
      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary via-secondary to-primary opacity-50" />
      <div className="absolute -top-24 -left-24 w-96 h-96 bg-primary/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-secondary/5 rounded-full blur-3xl pointer-events-none" />

      <AnimatedContent
        distance={10}
        scale={0.99}
        duration={0.22}
        className="w-full max-w-md relative z-10"
      >
        <SpotlightCard className="bg-surface-container-low border border-outline-variant/20 rounded-2xl p-8 shadow-2xl space-y-6 relative">
          <div className="flex flex-col items-center">
            <div className="w-16 h-16 bg-primary-container flex items-center justify-center rounded-2xl shadow-inner mb-4">
              <Construction className="text-on-primary-container w-10 h-10" />
            </div>
            <h1 className="text-2xl font-black text-primary tracking-tighter uppercase">{t('auth.forgotPassword.title')}</h1>
            <p className="text-[10px] text-on-surface-variant tracking-[0.25em] uppercase font-bold opacity-70 mt-1 text-center">
              {t('auth.forgotPassword.subtitle')}
            </p>
          </div>

          {errorMessage && (
            <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-center gap-3 text-red-500 text-xs font-bold">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {submitted ? (
            <div className="space-y-4">
              <div className="bg-green-500/10 border border-green-500/20 p-4 rounded-xl flex items-start gap-3 text-xs text-emerald-700 font-medium leading-relaxed">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                <span>
                  {t('auth.forgotPassword.submittedMessage')}
                </span>
              </div>

              {devResetToken && (
                <div className="bg-surface-container-lowest border border-dashed border-secondary/40 p-4 rounded-xl space-y-2.5">
                  <p className="text-[10px] font-black uppercase tracking-widest text-secondary">
                    {t('auth.forgotPassword.devModeLabel')}
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate(`/parola-sifirla/${devResetToken}`)}
                    className="w-full py-3 px-4 bg-secondary/10 hover:bg-secondary/20 border border-secondary/30 text-secondary font-black uppercase tracking-wider rounded-xl text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>{t('auth.forgotPassword.devResetLinkCta')}</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => navigate('/login')}
                className="w-full py-3.5 px-4 bg-surface-container-high hover:bg-surface-bright text-on-surface font-bold uppercase tracking-wider rounded-xl text-xs transition-all cursor-pointer"
              >
                {t('auth.forgotPassword.backToLoginButton')}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2">
                <label htmlFor="forgot-username" className="text-[10px] font-black text-on-surface-variant uppercase tracking-widest ml-1 block">
                  {t('auth.forgotPassword.usernameLabel')}
                </label>
                <div className="relative group">
                  <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-on-surface-variant group-focus-within:text-primary transition-colors pointer-events-none" />
                  <input
                    id="forgot-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={t('auth.forgotPassword.usernamePlaceholder')}
                    className="w-full bg-surface-container-lowest border border-outline-variant/20 rounded-xl py-4 pl-12 pr-4 text-sm text-on-surface focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all outline-none placeholder:text-on-surface-variant/40 font-medium"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full bg-primary text-on-primary-container py-4 rounded-xl text-xs font-black uppercase tracking-widest flex items-center justify-center gap-3 hover:brightness-110 active:scale-[0.98] transition-all shadow-lg shadow-primary/10 disabled:opacity-50 cursor-pointer"
              >
                {isLoading ? (
                  <div className="w-5 h-5 border-2 border-on-primary-container border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <span>{t('auth.forgotPassword.submit')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {!submitted && (
            <div className="pt-4 border-t border-outline-variant/10 text-center">
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="text-[10px] font-bold uppercase tracking-widest text-primary hover:underline cursor-pointer"
              >
                {t('auth.forgotPassword.backToLoginLink')}
              </button>
            </div>
          )}
        </SpotlightCard>
      </AnimatedContent>
    </main>
  );
};
