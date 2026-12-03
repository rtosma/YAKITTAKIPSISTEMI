import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate } from 'react-router-dom';
import { ErrorState } from '../../components/ErrorState';
import { ListSkeleton } from '../../components/ListSkeleton';
import { useApp } from '../../context/AppContext';
import { usePermissions } from '../../hooks/usePermissions';
import { API_BASE_URL } from '../../utils/api';
import { EmergencyStopDialog } from './EmergencyStopDialog';
import { QuickRefuelForm } from './QuickRefuelForm';
import { RecentSiteTransactions } from './RecentSiteTransactions';
import { SiteMeterEntryCard } from './SiteMeterEntryCard';
import { SitePanelHeader } from './SitePanelHeader';
import { SiteTankCards } from './SiteTankCards';
import { useEmergencyStop } from './useEmergencyStop';
import { useSiteMeterEntry } from './useSiteMeterEntry';
import { useSiteRefuel } from './useSiteRefuel';

// FE-803: rota /santiye-panel App.tsx'te <RoleRoute allow={SITE_PANEL}> ile
// zaten sarılı; buradaki kontrol defense-in-depth (App.tsx sarmalayıcısı
// kaldırılsa bile korunur).
export const SiteOperatorPanel: React.FC = () => {
  const { isAuthenticated, currentUser } = useApp();

  if (!isAuthenticated) {
    return <Navigate to="/santiye-login" replace />;
  }
  if (currentUser?.mustChangePassword) {
    return <Navigate to="/parola-degistir" replace />;
  }

  return <SiteOperatorPanelContent />;
};

const SiteOperatorPanelContent: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    currentUser,
    logoutCompany,
    selectedSiteFilter,
    tanks,
    vehicles,
    drivers,
    transactions,
    addFuelTransaction,
    calibrationMultiplier,
    calculateCalibratedLiters,
    isSocketConnected,
    siteEmergencyStatus,
    fetchSiteEmergencyStatus,
    emergencyStopSite,
    emergencyResumeSite,
    isLoadingInitialData,
    initialLoadError,
    retryInitialDataLoad
  } = useApp();

  // "Pompayı Başlat & İkmal Et" butonu POST /dispense yetkisi olmayan bir role
  // hiç render edilmez.
  const { can } = usePermissions();
  const canDispense = can('DISPENSE_FUEL');

  // TEST-1004: şantiye yöneticisi kendi şantiyesinin ikmal raporunu (REP-711, CSV) indirebilir — sunucu kapsamı JWT'deki şantiyeye zorlar.
  const handleDownloadReport = async () => {
    setReportError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/reports/rep-711/export?format=csv`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('YAKIT_ACCESS_TOKEN') ?? ''}` }
      });
      if (!res.ok) throw new Error(t('santiye.panel.reportDownloadHttpError', { status: res.status }));
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `ikmal-raporu-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setReportError(err?.message ?? t('santiye.panel.reportDownloadError'));
    }
  };

  const activeSiteName = currentUser?.siteName || (selectedSiteFilter !== 'TÜMÜ' ? selectedSiteFilter : 'Gebze Ana Şantiye');

  // Filter site-specific tanks & vehicles
  const siteTanks = tanks.filter(tank => tank.siteName === activeSiteName || selectedSiteFilter === 'TÜMÜ');
  const siteVehicles = vehicles.filter(v => v.siteName === activeSiteName || selectedSiteFilter === 'TÜMÜ');
  const siteDrivers = drivers.filter(d => d.siteName === activeSiteName || selectedSiteFilter === 'TÜMÜ');
  const siteTransactions = transactions.filter(tx => tx.siteName === activeSiteName || selectedSiteFilter === 'TÜMÜ');

  const refuel = useSiteRefuel({
    siteVehicles,
    siteDrivers,
    vehicles,
    drivers,
    siteTanks,
    calculateCalibratedLiters,
    addFuelTransaction,
    activeSiteName,
    calibrationMultiplier
  });
  const [reportError, setReportError] = useState<string | null>(null);

  const emergency = useEmergencyStop({ fetchSiteEmergencyStatus, activeSiteName, emergencyStopSite, emergencyResumeSite });
  const { isStopConfirmOpen, setIsStopConfirmOpen, isStopActionBusy, handleResume } = emergency;

  const meter = useSiteMeterEntry(siteVehicles);

  return (
    <div data-testid="site-panel" className="min-h-screen bg-[#131313] text-[#e5e2e1] flex flex-col font-sans antialiased">
      
      {/* Top Header */}
      <SitePanelHeader
        activeSiteName={activeSiteName}
        currentUser={currentUser}
        logoutCompany={logoutCompany}
        navigate={navigate}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-6 md:p-8 space-y-6">
        {initialLoadError ? (
          <ErrorState error={{ message: initialLoadError }} onRetry={retryInitialDataLoad} testId="site-panel-initial-load-error" />
        ) : isLoadingInitialData ? (
          <ListSkeleton rows={6} testId="site-panel-initial-load-skeleton" />
        ) : (
        <>
        {/* FE-811 AC: "Bağlantı koptuğunda kullanıcı açıkça uyarılmalıdır."
            FE-801'in zaten dinlediği isSocketConnected — TankStatusPage İLE
            AYNI desen; bu panelde önceden HİÇ gösterilmiyordu. */}
        {!isSocketConnected && (
          <div data-testid="site-connection-lost-warning" className="bg-[#93000a]/10 border border-[#93000a]/40 rounded-xl p-3.5 flex items-center gap-2.5 text-xs font-bold text-[#ffb4ab]">
            <span className="material-symbols-outlined text-lg">wifi_off</span>
            <span>{t('santiye.panel.connectionLostWarning')}</span>
          </div>
        )}

        {/* FE-811 AC: "Acil durdurma onay gerektirmeli ve audit'lenmelidir." */}
        {siteEmergencyStatus?.isStopped && (
          <div data-testid="site-emergency-stopped-banner" className="bg-[#93000a]/15 border border-[#93000a]/50 rounded-xl p-4 flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center space-x-2.5 text-[#ffb4ab]">
              <span className="material-symbols-outlined text-xl">dangerous</span>
              <span className="text-xs font-bold">{t('santiye.panel.emergencyStoppedBanner', { count: siteEmergencyStatus.blockedDeviceCount })}</span>
            </div>
            <button
              data-testid="site-emergency-resume"
              onClick={handleResume}
              disabled={isStopActionBusy}
              className="px-4 py-2 bg-[#a1e8a2] hover:bg-[#bbf4bd] text-[#0d3811] font-black text-xs rounded-xl cursor-pointer disabled:opacity-50"
            >
              {isStopActionBusy ? t('santiye.panel.processing') : t('santiye.panel.resume')}
            </button>
          </div>
        )}

        {/* Notice Info Box for restricted site personnel */}
        <div className="bg-[#1c1b1b] border border-[#353535] p-4 rounded-2xl flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 rounded-xl bg-[#ffdca1]/10 text-[#ffdca1] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-lg">info</span>
            </div>
            <div>
              <p className="text-xs font-bold text-[#e5e2e1]">{t('santiye.panel.noticeTitle')}</p>
              <p className="text-[11px] text-[#d5c4ab]">
                {t('santiye.panel.noticeDescriptionPrefix')} <strong>{activeSiteName}</strong> {t('santiye.panel.noticeDescriptionSuffix')}
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-3">
            {!siteEmergencyStatus?.isStopped && (
              <div className="text-[11px] font-mono text-[#a1e8a2] bg-[#20201f] border border-[#353535] px-3 py-1 rounded-lg flex items-center space-x-2">
                <span className="w-2 h-2 rounded-full bg-[#a1e8a2] animate-ping"></span>
                <span>{t('santiye.panel.solenoidReady')}</span>
              </div>
            )}
            <button
              data-testid="site-emergency-stop-open"
              onClick={() => setIsStopConfirmOpen(true)}
              disabled={siteEmergencyStatus?.isStopped}
              className="px-4 py-3.5 bg-[#93000a] hover:bg-[#b5000d] text-[#ffdad6] font-black text-xs rounded-xl flex items-center space-x-1.5 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-base">emergency</span>
              <span>{t('santiye.panel.emergencyStopButton')}</span>
            </button>
          </div>
        </div>

        {/* Top Grid: Tank Status & Quick Refuel Activation */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          {/* Column 1 & 2: Active Site Tank Indicators */}
          <SiteTankCards siteTanks={siteTanks} />

          {/* Column 3: Quick Pump Refuel Trigger */}
          <QuickRefuelForm
            {...refuel}
            siteVehicles={siteVehicles}
            siteDrivers={siteDrivers}
            calibrationMultiplier={calibrationMultiplier}
            calculateCalibratedLiters={calculateCalibratedLiters}
            canDispense={canDispense}
          />

        </div>

        {/* Bottom Section: Recent Refuel Transactions Log */}
        <RecentSiteTransactions
          siteTransactions={siteTransactions}
          activeSiteName={activeSiteName}
          handleDownloadReport={handleDownloadReport}
          reportError={reportError}
        />

        {/* FE-813 — sahada tablet için büyük dokunma alanlı tekil km/motor-saat girişi. */}
        <SiteMeterEntryCard {...meter} siteVehicles={siteVehicles} />
        </>
        )}

      </main>

      {/* Footer */}
      <footer className="text-center text-xs text-[#d5c4ab]/60 font-mono max-w-6xl w-full mx-auto py-4 border-t border-[#353535] select-none">
        {t('santiye.panel.footer')}
      </footer>

      {/* FE-811: Acil Durdurma Onay Diyaloğu — Teknik Not: "yanlışlıkla
          basılmaya çok açıktır; onay diyaloğu ve 'kim durdurdu' kaydı
          zorunludur." Gerekçe metni ZORUNLU (sunucu da reddeder, bkz.
          emergencyStopSchema) — rastgele/dikkatsiz bir tıklama durduramaz. */}
      {isStopConfirmOpen && (
        <EmergencyStopDialog {...emergency} activeSiteName={activeSiteName} />
      )}

    </div>
  );
};
