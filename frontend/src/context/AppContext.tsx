import React, { createContext, useContext, ReactNode } from 'react';
import { AppContextType } from './appContextTypes';
import { createDriverActions } from './slices/fleet/driverActions';
import { createSiteActions } from './slices/fleet/siteActions';
import { createTankActions } from './slices/fleet/tankActions';
import { createTransactionActions } from './slices/fleet/transactionActions';
import { createVehicleActions } from './slices/fleet/vehicleActions';
import { useFleetLists } from './slices/fleet/useFleetLists';
import { useCompanies } from './slices/useCompanies';
import { useCrossSite } from './slices/useCrossSite';
import { useEepromCalibration } from './slices/useEepromCalibration';
import { useHardwareLogs } from './slices/useHardwareLogs';
import { useInitialLoad } from './slices/useInitialLoad';
import { useLiveSocket } from './slices/useLiveSocket';
import { usePlatformAdmin } from './slices/usePlatformAdmin';
import { useQuotas } from './slices/useQuotas';
import { useRfidCards } from './slices/useRfidCards';
import { useSession } from './slices/useSession';
import { useSiteEmergency } from './slices/useSiteEmergency';
import { useTenantDevices } from './slices/useTenantDevices';
import { useToast } from './slices/useToast';

export type { UserRole } from './appContextTypes';

const AppContext = createContext<AppContextType | undefined>(undefined);

/**
 * Panelin ortak durumu. Her alan kendi dosyasındadır (slices/): state + o alanın API
 * çağrıları birlikte durur. Burada yalnızca birbirlerine bağlanırlar.
 */
export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { toast, showToast } = useToast();
  const { companies, setCompanies, currentCompany, fetchCompanyProfile } = useCompanies();
  const session = useSession({ showToast, fetchCompanyProfile });
  const { isLogStreamActiveRef, ...logs } = useHardwareLogs(showToast);
  const calibration = useEepromCalibration({ showToast, addHardwareLog: logs.addHardwareLog });

  const fleet = useFleetLists(showToast);
  const { setTanks, setTransactions } = fleet;
  const actionDeps = { ...fleet, showToast };

  const { setUnmatchedRfidAlerts, ...rfid } = useRfidCards(actionDeps);
  const { setQuotaExhaustedAlerts, ...quotas } = useQuotas(showToast);
  const crossSite = useCrossSite(showToast);
  const tenantDevices = useTenantDevices(showToast);
  const emergency = useSiteEmergency(showToast);
  const platform = usePlatformAdmin({ showToast, companies, setCompanies });

  const live = useLiveSocket({
    isAuthenticated: session.isAuthenticated,
    showToast,
    setTanks,
    setTransactions,
    setUnmatchedRfidAlerts,
    setQuotaExhaustedAlerts,
    addHardwareLog: logs.addHardwareLog,
    isLogStreamActiveRef
  });

  const initialLoad = useInitialLoad({
    isAuthenticated: session.isAuthenticated && session.isSessionVerified,
    currentUser: session.currentUser,
    load: { fetchCompanyProfile, ...fleet, ...rfid, ...quotas, ...crossSite, ...tenantDevices, ...platform }
  });

  return (
    <AppContext.Provider
      value={{
        toast,
        showToast,
        companies,
        currentCompany,
        ...session,
        ...logs,
        ...calibration,
        ...fleet,
        ...createSiteActions(actionDeps),
        ...createVehicleActions(actionDeps),
        ...createDriverActions(actionDeps),
        ...createTankActions(actionDeps),
        ...createTransactionActions(actionDeps),
        ...rfid,
        ...quotas,
        ...crossSite,
        ...tenantDevices,
        ...emergency,
        ...platform,
        ...live,
        ...initialLoad
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
