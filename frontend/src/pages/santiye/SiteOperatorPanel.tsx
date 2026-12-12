import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate } from 'react-router-dom';
import { ShieldAlert, WifiOff } from 'lucide-react';
import { ErrorState } from '../../components/ui/ErrorState';
import { ListSkeleton } from '../../components/ui/ListSkeleton';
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
import { AnimatedContent } from '../../components/reactbits';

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

      <main className="flex-1 max-w-7xl w-full mx-auto p-5 md:p-7 space-y-6">
        {initialLoadError ? (
          <ErrorState error={{ message: initialLoadError }} onRetry={retryInitialDataLoad} testId="site-panel-initial-load-error" />
        ) : isLoadingInitialData ? (
          <ListSkeleton rows={6} testId="site-panel-initial-load-skeleton" />
        ) : (
        <>
          {!isSocketConnected && (
            <div data-testid="site-connection-lost-warning" className="bg-red-50 border border-red-200 rounded-xl p-3.5 flex items-center gap-3 text-xs font-medium text-red-700">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>{t('santiye.panel.connectionLostWarning')}</span>
            </div>
          )}

          {siteEmergencyStatus?.isStopped && (
            <div data-testid="site-emergency-stopped-banner" className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-3 text-red-700">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <span className="text-xs font-semibold">
                  {t('santiye.panel.emergencyStoppedBanner', { count: siteEmergencyStatus.blockedDeviceCount })}
                </span>
              </div>
              <button
                type="button"
                data-testid="site-emergency-resume"
                onClick={handleResume}
                disabled={isStopActionBusy}
                className="min-h-[44px] px-4 py-2 bg-primary hover:bg-primary-container text-on-primary-container font-medium text-xs rounded-lg transition-colors cursor-pointer disabled:opacity-50 shadow-xs"
              >
                {isStopActionBusy ? t('santiye.panel.processing') : t('santiye.panel.resume')}
              </button>
            </div>
          )}

          {/* Başlık + Acil Durdurma */}
          <div className="bg-surface-container-low border border-slate-200/90 rounded-xl px-5 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-lg font-semibold text-on-surface tracking-tight">
                {activeSiteName}
              </h1>
              <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-primary/8 text-primary">
                {t('santiye.panel.terminalBadge')}
              </span>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              {!siteEmergencyStatus?.isStopped && (
                <div className="inline-flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200/80 rounded-lg">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-xs font-medium text-emerald-700">{t('santiye.panel.solenoidReady')}</span>
                </div>
              )}
              <button
                type="button"
                data-testid="site-emergency-stop-open"
                onClick={() => setIsStopConfirmOpen(true)}
                disabled={siteEmergencyStatus?.isStopped}
                className="min-h-[44px] px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white font-semibold text-xs rounded-lg flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>{t('santiye.panel.emergencyStopButton')}</span>
              </button>
            </div>
          </div>

          {/* Top Grid: Tank Status & Quick Refuel Activation */}
          <AnimatedContent distance={8} duration={0.22} className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <SiteTankCards siteTanks={siteTanks} />
            <QuickRefuelForm
              {...refuel}
              siteVehicles={siteVehicles}
              siteDrivers={siteDrivers}
              calibrationMultiplier={calibrationMultiplier}
              calculateCalibratedLiters={calculateCalibratedLiters}
              canDispense={canDispense}
            />
          </AnimatedContent>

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

      <footer className="px-6 py-4 border-t border-slate-200/80 flex flex-col md:flex-row justify-between items-center gap-3 text-on-surface-variant text-xs">
        <div>{t('santiye.panel.footer')}</div>
        <div className="font-medium text-on-surface">{activeSiteName}</div>
      </footer>

      {isStopConfirmOpen && (
        <EmergencyStopDialog {...emergency} activeSiteName={activeSiteName} />
      )}

    </div>
  );
};
