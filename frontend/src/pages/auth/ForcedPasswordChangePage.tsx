import React, { useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { KeyRound, Lock, ArrowRight, AlertCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../utils/api';
import { AnimatedContent, SpotlightCard } from '../../components/reactbits';
import { homePathFor } from '../../utils/permissions';

export const ForcedPasswordChangePage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isAuthenticated, currentUser, completePasswordChange, logoutCompany } = useApp();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (currentUser && !currentUser.mustChangePassword) {
    return <Navigate to={homePathFor(currentUser.permissions)} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!currentPassword.trim()) {
      setErrorMessage(t('auth.forcedPasswordChange.errors.currentRequired'));
      return;
    }
    if (newPassword.length < 8) {
      setErrorMessage(t('auth.passwordValidation.minLength'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage(t('auth.passwordValidation.mismatch'));
      return;
    }
    if (newPassword === currentPassword) {
      setErrorMessage(t('auth.forcedPasswordChange.errors.sameAsCurrent'));
      return;
    }

    setIsLoading(true);
    try {
      const data = await apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword })
      });
      completePasswordChange(data.accessToken, data.refreshToken);
      // Hedef, kullanıcının girebildiği panel (izinlerden). Rol adına bakmak PUMP_OPERATOR'ı
      // girmeye yetkisi olmayan /panel'e gönderiyordu → /403.
      navigate(homePathFor(currentUser?.permissions), { replace: true });
    } catch (err: any) {
      setErrorMessage(err.message || t('auth.forcedPasswordChange.errors.submitFailed'));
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
        className="max-w-md w-full relative z-10"
      >
        <SpotlightCard className="bg-surface-container-low border border-outline-variant/20 rounded-2xl p-8 shadow-2xl space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="w-16 h-16 bg-primary-container flex items-center justify-center rounded-2xl shadow-xs mb-4">
            <KeyRound className="text-on-primary-container w-9 h-9" />
          </div>
          <span className="text-[10px] font-black uppercase tracking-[0.25em] text-primary">
            {t('auth.forcedPasswordChange.eyebrow')}
          </span>
          <h2 className="text-2xl font-black text-on-surface tracking-tight uppercase mt-1">
            {t('auth.forcedPasswordChange.title')}
          </h2>
          <p className="text-xs text-on-surface-variant font-medium mt-2">
            {t('auth.forcedPasswordChange.description')}
          </p>
        </div>

        {errorMessage && (
          <div
            data-testid="pwchange-error"
            className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-start gap-3 text-xs text-red-500 font-bold"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="pw-current" className="text-[10px] font-black text-on-surface-variant uppercase tracking-widest ml-1 block">
              {t('auth.forcedPasswordChange.currentPasswordLabel')}
            </label>
            <div className="relative group">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-on-surface-variant pointer-events-none" />
              <input
                id="pw-current"
                type={showPasswords ? 'text' : 'password'}
                data-testid="pwchange-current"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-11 pr-4 py-3.5 bg-surface-container-lowest border border-outline-variant/20 focus:border-primary focus:ring-1 focus:ring-primary rounded-xl text-sm text-on-surface outline-none transition-all"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="pw-new" className="text-[10px] font-black text-on-surface-variant uppercase tracking-widest ml-1">
                {t('auth.newPasswordLabel')}
              </label>
              <button
                type="button"
                onClick={() => setShowPasswords(!showPasswords)}
                className="text-[10px] font-bold uppercase tracking-wider text-primary hover:underline cursor-pointer"
              >
                {showPasswords ? t('auth.passwordToggle.hide') : t('auth.passwordToggle.show')}
              </button>
            </div>
            <div className="relative group">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-on-surface-variant pointer-events-none" />
              <input
                id="pw-new"
                type={showPasswords ? 'text' : 'password'}
                data-testid="pwchange-new"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={t('auth.newPasswordPlaceholder')}
                className="w-full pl-11 pr-4 py-3.5 bg-surface-container-lowest border border-outline-variant/20 focus:border-primary focus:ring-1 focus:ring-primary rounded-xl text-sm text-on-surface outline-none transition-all"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pw-confirm" className="text-[10px] font-black text-on-surface-variant uppercase tracking-widest ml-1 block">
              {t('auth.confirmPasswordLabel')}
            </label>
            <div className="relative group">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-on-surface-variant pointer-events-none" />
              <input
                id="pw-confirm"
                type={showPasswords ? 'text' : 'password'}
                data-testid="pwchange-confirm"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-11 pr-4 py-3.5 bg-surface-container-lowest border border-outline-variant/20 focus:border-primary focus:ring-1 focus:ring-primary rounded-xl text-sm text-on-surface outline-none transition-all"
              />
            </div>
          </div>

          <button
            type="submit"
            data-testid="pwchange-submit"
            disabled={isLoading}
            className="w-full py-4 px-4 bg-primary text-on-primary-container hover:brightness-110 font-black uppercase tracking-widest rounded-xl text-xs flex items-center justify-center gap-2 transition-all shadow-lg shadow-primary/10 cursor-pointer disabled:opacity-50"
          >
            {isLoading ? (
              <span className="w-5 h-5 border-2 border-on-primary-container border-t-transparent rounded-full animate-spin" />
            ) : (
              <>
                <span>{t('auth.forcedPasswordChange.submit')}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="pt-4 border-t border-outline-variant/10 text-center">
          <button
            type="button"
            onClick={logoutCompany}
            className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant hover:text-primary hover:underline cursor-pointer"
          >
            {t('auth.forcedPasswordChange.logout')}
          </button>
        </div>
        </SpotlightCard>
      </AnimatedContent>
    </main>
  );
};
