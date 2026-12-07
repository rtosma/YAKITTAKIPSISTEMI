import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate } from 'react-router-dom';
import { ShieldAlert, WifiOff } from 'lucide-react';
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

  const { can } = usePermissions();
  const canDispense = can('DISPENSE_FUEL');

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

  const siteTanks = tanks.filter(t => t.siteName === activeSiteName || selectedSiteFilter === 'TÜMÜ');
  const siteVehicles = vehicles.filter(v => v.siteName === activeSiteName || selectedSiteFilter === 'TÜMÜ');
  const siteDrivers = drivers.filter(d => d.siteName === activeSiteName || selectedSiteFilter === 'TÜMÜ');
  const siteTransactions = transactions.filter(t => t.siteName === activeSiteName || selectedSiteFilter === 'TÜMÜ');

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
    <div data-testid="site-panel" className="min-h-screen bg-surface text-on-surface flex flex-col font-sans antialiased">

      <SitePanelHeader
        activeSiteName={activeSiteName}
        currentUser={currentUser}
        logoutCompany={logoutCompany}
        navigate={navigate}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto p-6 md:p-8 space-y-8">
        {initialLoadError ? (
          <ErrorState error={{ message: initialLoadError }} onRetry={retryInitialDataLoad} testId="site-panel-initial-load-error" />
        ) : isLoadingInitialData ? (
          <ListSkeleton rows={6} testId="site-panel-initial-load-skeleton" />
        ) : (
        <>
          {!isSocketConnected && (
            <div data-testid="site-connection-lost-warning" className="bg-red-500/10 border border-red-500/20 rounded-lg p-4 flex items-center gap-3 text-xs font-bold text-red-500 uppercase tracking-wider">
              <WifiOff className="w-5 h-5 shrink-0" />
              <span>{t('santiye.panel.connectionLostWarning')}</span>
            </div>
          )}

          {siteEmergencyStatus?.isStopped && (
            <div data-testid="site-emergency-stopped-banner" className="bg-red-500/15 border border-red-500/30 rounded-lg p-4 flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-3 text-red-500">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <span className="text-xs font-black uppercase tracking-wider">
                  {t('santiye.panel.emergencyStoppedBanner', { count: siteEmergencyStatus.blockedDeviceCount })}
                </span>
              </div>
              <button
                type="button"
                data-testid="site-emergency-resume"
                onClick={handleResume}
                disabled={isStopActionBusy}
                className="min-h-[44px] px-5 py-2.5 bg-primary text-on-primary-container font-black text-xs uppercase tracking-widest rounded-lg hover:brightness-110 transition-all cursor-pointer disabled:opacity-50"
              >
                {isStopActionBusy ? t('santiye.panel.processing') : t('santiye.panel.resume')}
              </button>
            </div>
          )}

          {/* Kuşak Beton SiteDashboard tarzı başlık + Acil Durdurma */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase">
                {activeSiteName}
              </h1>
              <div className="flex flex-wrap items-center gap-3">
                <div className="h-1 w-12 bg-primary-container" />
                <span className="text-[10px] font-black px-2.5 py-0.5 rounded border uppercase tracking-widest bg-primary-container/10 border-primary/20 text-primary">
                  {t('santiye.panel.terminalBadge')}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              {!siteEmergencyStatus?.isStopped && (
                <div className="flex items-center gap-2 px-3.5 py-2 bg-surface-container-low border border-outline-variant/20 rounded-lg">
                  <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                  <span className="text-[10px] font-black uppercase tracking-widest text-primary">{t('santiye.panel.solenoidReady')}</span>
                </div>
              )}
              <button
                type="button"
                data-testid="site-emergency-stop-open"
                onClick={() => setIsStopConfirmOpen(true)}
                disabled={siteEmergencyStatus?.isStopped}
                className="min-h-[44px] px-5 py-3 bg-red-600 hover:bg-red-500 text-white font-black text-xs uppercase tracking-widest rounded-lg flex items-center gap-2 shadow-lg shadow-red-600/20 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed transition-all"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>{t('santiye.panel.emergencyStopButton')}</span>
              </button>
            </div>
          </div>

          {/* Top Grid: Tank Status & Quick Refuel Activation */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <SiteTankCards siteTanks={siteTanks} />
            <QuickRefuelForm
              {...refuel}
              siteVehicles={siteVehicles}
              siteDrivers={siteDrivers}
              calibrationMultiplier={calibrationMultiplier}
              calculateCalibratedLiters={calculateCalibratedLiters}
              canDispense={canDispense}
            />
          </div>

          <RecentSiteTransactions
            siteTransactions={siteTransactions}
            activeSiteName={activeSiteName}
            handleDownloadReport={handleDownloadReport}
            reportError={reportError}
          />

          <SiteMeterEntryCard {...meter} siteVehicles={siteVehicles} />
        </>
        )}
      </main>

      <footer className="px-8 py-6 border-t border-outline-variant/10 flex flex-col md:flex-row justify-between items-center gap-4 text-on-surface-variant text-[10px] font-bold uppercase tracking-[0.2em]">
        <div>{t('santiye.panel.footer')}</div>
        <div>{activeSiteName}</div>
      </footer>

      {isStopConfirmOpen && (
        <EmergencyStopDialog {...emergency} activeSiteName={activeSiteName} />
      )}

    </div>
  );
};
