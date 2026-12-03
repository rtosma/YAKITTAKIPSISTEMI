import React, { useState } from 'react';
import { useNavigate, useSearchParams, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { useApp } from '../context/AppContext';

export const LoginPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { loginCompany, isAuthenticated } = useApp();
  // FE-804: ResetPasswordPage başarıda buraya /login?reset=success ile
  // yönlendirir — backend parola sıfırlanınca TÜM oturumları düşürdüğü
  // için burada otomatik giriş YOK, kullanıcı bilerek yeni parolasıyla
  // tekrar giriş yapmalı; bu sadece bunu doğrulayan küçük bir bilgi kutusu.
  const [searchParams] = useSearchParams();
  const resetSuccess = searchParams.get('reset') === 'success';

  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Hook kuralı: erken return TÜM hook'lardan sonra olmalı — önceden
  // useState'lerden ÖNCEydi; giriş sonrası isAuthenticated değişince React
  // "Rendered fewer hooks than expected" hatası verebilirdi.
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
    } catch (err: any) {
      setIsLoading(false);
      setErrorMessage(t('auth.errors.systemError'));
    }
  };


  return (
    <div className="min-h-screen bg-[#131313] text-[#e5e2e1] flex flex-col justify-between p-6 md:p-12 font-sans antialiased">

      {/* Brand Header */}
      <header className="flex items-center justify-between border-b border-[#353535] pb-6 max-w-6xl w-full mx-auto select-none">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-[#ffdca1] text-[#412d00] flex items-center justify-center font-black shadow">
            <span className="material-symbols-outlined text-2xl font-bold">local_gas_station</span>
          </div>
          <div>
            <h1 className="font-extrabold text-[#e5e2e1] text-base tracking-widest uppercase">
              {t('layout.brand.name')}
            </h1>
            <p className="text-xs text-[#d5c4ab] font-medium">{t('auth.brandTagline')}</p>
          </div>
        </div>

        <div className="flex items-center space-x-2 text-xs font-mono text-[#a1e8a2] bg-[#1c1b1b] border border-[#353535] px-3.5 py-1.5 rounded-full">
          <span className="w-2 h-2 rounded-full bg-[#a1e8a2] animate-pulse"></span>
          <span>{t('auth.systemOnlineVersion')}</span>
        </div>
      </header>

      {/* Main Login Card Area */}
      <main className="max-w-md w-full mx-auto my-12">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="bg-[#1c1b1b] border border-[#353535] rounded-3xl p-8 shadow-2xl space-y-6 relative overflow-hidden"
        >
          {/* Subtle Accent Top Border Glow */}
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-[#ffdca1] to-transparent opacity-80" />

          {/* Form Title & Icon */}
          <div className="text-center space-y-2 select-none">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#ffdca1]/10 border border-[#ffdca1]/30 text-[#ffdca1] mb-2">
              <span className="material-symbols-outlined text-3xl">storefront</span>
            </div>
            <span className="block text-[10px] font-mono font-bold uppercase tracking-widest text-[#ffdca1]">
              {t('auth.login.eyebrow')}
            </span>
            <h2 className="text-2xl font-extrabold text-[#e5e2e1] tracking-tight">
              {t('auth.login.title')}
            </h2>
            <p className="text-xs text-[#d5c4ab]">
              {t('auth.login.description')}
            </p>
          </div>

          {/* Parola sıfırlama sonrası başarı bilgisi (FE-804) */}
          {resetSuccess && !errorMessage && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-[#a1e8a2]/10 border border-[#a1e8a2]/30 p-3.5 rounded-xl flex items-start space-x-3 text-xs text-[#a1e8a2]"
            >
              <span className="material-symbols-outlined text-lg shrink-0 mt-0.5">check_circle</span>
              <span>{t('auth.login.resetSuccess')}</span>
            </motion.div>
          )}

          {/* Error Alert Box */}
          {errorMessage && (
            <motion.div
              data-testid="login-error"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-[#ffb4ab]/10 border border-[#ffb4ab]/30 p-3.5 rounded-xl flex items-start space-x-3 text-xs text-[#ffb4ab]"
            >
              <span className="material-symbols-outlined text-lg shrink-0 mt-0.5">error</span>
              <span>{errorMessage}</span>
            </motion.div>
          )}

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4">

            {/* Username Input */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#d5c4ab] block">
                {t('auth.login.usernameLabel')}
              </label>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[#d5c4ab] text-lg pointer-events-none">
                  domain
                </span>
                <input
                  type="text"
                  data-testid="login-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={t('auth.login.usernamePlaceholder')}
                  className="w-full pl-11 pr-4 py-3 bg-[#20201f] border border-[#353535] focus:border-[#ffdca1] focus:ring-1 focus:ring-[#ffdca1] rounded-xl text-xs font-semibold text-[#e5e2e1] placeholder-[#d5c4ab]/40 outline-none transition-all"
                />
              </div>
            </div>

            {/* Password Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-[#d5c4ab]">
                  {t('auth.login.passwordLabel')}
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-[11px] font-mono text-[#ffdca1] hover:underline cursor-pointer"
                >
                  {showPassword ? t('auth.passwordToggle.hide') : t('auth.passwordToggle.show')}
                </button>
              </div>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[#d5c4ab] text-lg pointer-events-none">
                  lock
                </span>
                <input
                  data-testid="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-11 pr-11 py-3 bg-[#20201f] border border-[#353535] focus:border-[#ffdca1] focus:ring-1 focus:ring-[#ffdca1] rounded-xl text-xs font-semibold text-[#e5e2e1] placeholder-[#d5c4ab]/40 outline-none transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#d5c4ab] hover:text-[#e5e2e1] transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-lg">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
              <div className="text-right">
                <button
                  type="button"
                  onClick={() => navigate('/parola-unuttum')}
                  className="text-[11px] font-semibold text-[#d5c4ab] hover:text-[#ffdca1] hover:underline cursor-pointer"
                >
                  {t('auth.forgotPasswordLink')}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              data-testid="login-submit"
              disabled={isLoading}
              className="w-full py-3.5 px-4 bg-[#ffdca1] hover:bg-[#ffe5b8] active:scale-[0.99] text-[#412d00] font-extrabold rounded-xl text-xs flex items-center justify-center space-x-2 transition-all shadow-lg cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <span className="w-4 h-4 border-2 border-[#412d00] border-t-transparent rounded-full animate-spin"></span>
                  <span>{t('auth.login.submitting')}</span>
                </>
              ) : (
                <>
                  <span>{t('auth.login.submit')}</span>
                  <span className="material-symbols-outlined text-base">arrow_forward</span>
                </>
              )}
            </button>

          </form>

          {/* Şantiye Personeli & Developer Navigation Buttons */}
          <div className="pt-5 border-t border-[#353535] space-y-3 select-none">

            {/* Şantiye Saha Girişi Button */}
            <button
              type="button"
              onClick={() => navigate('/santiye-login')}
              className="w-full py-3 px-4 bg-[#20201f] hover:bg-[#282726] border border-[#353535] hover:border-[#a1e8a2]/60 text-[#a1e8a2] font-bold rounded-xl text-xs flex items-center justify-between transition-all cursor-pointer group"
            >
              <div className="flex items-center space-x-2.5">
                <span className="material-symbols-outlined text-lg">construction</span>
                <div className="text-left">
                  <span className="block leading-tight font-extrabold text-[#e5e2e1] group-hover:text-[#a1e8a2]">
                    {t('auth.login.siteLoginTitle')}
                  </span>
                  <span className="text-[10px] text-[#d5c4ab] font-mono">
                    {t('auth.login.siteLoginSubtitle')}
                  </span>
                </div>
              </div>
              <span className="material-symbols-outlined text-base group-hover:translate-x-1 transition-transform">
                chevron_right
              </span>
            </button>

            {/* Switch to Developer Admin */}
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="w-full py-2.5 px-3 text-xs font-semibold text-[#ffb77f] hover:bg-[#ffb77f]/10 rounded-xl flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm">terminal</span>
              <span>{t('auth.login.developerPanelCta')}</span>
            </button>

          </div>

        </motion.div>
      </main>

      {/* Footer */}
      <footer className="text-center text-xs text-[#d5c4ab]/60 font-mono max-w-6xl w-full mx-auto pt-6 border-t border-[#353535] select-none">
        {t('auth.footer')}
      </footer>

    </div>
  );
};
