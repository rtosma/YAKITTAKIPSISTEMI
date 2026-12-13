import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Construction, Lock, ArrowRight, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { apiFetch } from '../../utils/api';
import { AnimatedContent, SpotlightCard } from '../../components/reactbits';

const TOKEN_REGEX = /^[0-9a-fA-F]{64}$/;

export const ResetPasswordPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { token } = useParams<{ token: string }>();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const tokenValid = !!token && TOKEN_REGEX.test(token);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!tokenValid) {
      setErrorMessage(t('auth.resetPassword.errors.invalidToken'));
      return;
    }
    if (newPassword.length < 8) {
      setErrorMessage(t('auth.passwordValidation.minLength'));
      return;
    }
    if (newPassword.length > 128) {
      setErrorMessage(t('auth.passwordValidation.maxLength'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage(t('auth.passwordValidation.mismatch'));
      return;
    }

    setIsLoading(true);
    try {
      await apiFetch('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword })
      });
      navigate('/login?reset=success', { replace: true });
    } catch (err: any) {
      setErrorMessage(err.message || t('auth.resetPassword.errors.submitFailed'));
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
            <h1 className="text-2xl font-black text-primary tracking-tighter uppercase">{t('auth.resetPassword.title')}</h1>
            <p className="text-[10px] text-on-surface-variant tracking-[0.25em] uppercase font-bold opacity-70 mt-1">
              {t('auth.passwordResetEyebrow')}
            </p>
          </div>

          {!tokenValid && (
            <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-start gap-3 text-xs text-red-500 font-bold">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{t('auth.resetPassword.invalidTokenBanner')}</span>
            </div>
          )}

          {errorMessage && (
            <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-start gap-3 text-xs text-red-500 font-bold">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {tokenValid && (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="reset-new-pw" className="text-[10px] font-black text-on-surface-variant uppercase tracking-widest ml-1">
                    {t('auth.newPasswordLabel')}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="text-[10px] font-bold uppercase tracking-wider text-primary hover:underline cursor-pointer flex items-center gap-1"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showPassword ? t('auth.passwordToggle.hide') : t('auth.passwordToggle.show')}</span>
                  </button>
                </div>
                <div className="relative group">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-on-surface-variant group-focus-within:text-primary transition-colors pointer-events-none" />
                  <input
                    id="reset-new-pw"
                    type={showPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={t('auth.newPasswordPlaceholder')}
                    className="w-full bg-surface-container-lowest border border-outline-variant/20 rounded-xl py-4 pl-12 pr-4 text-sm text-on-surface focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all outline-none placeholder:text-on-surface-variant/40 font-medium"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="reset-confirm-pw" className="text-[10px] font-black text-on-surface-variant uppercase tracking-widest ml-1 block">
                  {t('auth.confirmPasswordLabel')}
                </label>
                <div className="relative group">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-on-surface-variant group-focus-within:text-primary transition-colors pointer-events-none" />
                  <input
                    id="reset-confirm-pw"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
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
                    <span>{t('auth.resetPassword.submit')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          <div className="pt-4 border-t border-outline-variant/10 text-center">
            <button
              type="button"
              onClick={() => navigate('/parola-unuttum')}
              className="text-[10px] font-bold uppercase tracking-widest text-primary hover:underline cursor-pointer"
            >
              {t('auth.resetPassword.requestNewLink')}
            </button>
          </div>
        </SpotlightCard>
      </AnimatedContent>
    </main>
  );
};
