import { useEffect, useState } from 'react';
import { useEscapeToClose } from '../../hooks/useEscapeToClose';

interface UseEmergencyStopDeps {
  fetchSiteEmergencyStatus: (siteName: string) => Promise<void>;
  activeSiteName: string;
  emergencyStopSite: (siteName: string, reason: string) => Promise<boolean>;
  emergencyResumeSite: (siteName: string) => Promise<boolean>;
}

/** FE-811: şantiye acil durdurma / devam ettirme akışı. */
export function useEmergencyStop({ fetchSiteEmergencyStatus, activeSiteName, emergencyStopSite, emergencyResumeSite }: UseEmergencyStopDeps) {
  // FE-811 AC: "Acil durdurma ... onay gerektirmeli ve audit'lenmelidir."
  const [isStopConfirmOpen, setIsStopConfirmOpen] = useState(false);
  useEscapeToClose(() => { setIsStopConfirmOpen(false); setStopReason(''); }, isStopConfirmOpen);
  const [stopReason, setStopReason] = useState('');
  const [isStopActionBusy, setIsStopActionBusy] = useState(false);

  useEffect(() => {
    fetchSiteEmergencyStatus(activeSiteName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSiteName]);

  const handleConfirmEmergencyStop = async () => {
    if (stopReason.trim().length < 5) return;
    setIsStopActionBusy(true);
    try {
      if (await emergencyStopSite(activeSiteName, stopReason.trim())) {
        setIsStopConfirmOpen(false);
        setStopReason('');
      }
    } finally {
      setIsStopActionBusy(false);
    }
  };

  const handleResume = async () => {
    setIsStopActionBusy(true);
    try {
      await emergencyResumeSite(activeSiteName);
    } finally {
      setIsStopActionBusy(false);
    }
  };

  return {
    isStopConfirmOpen,
    setIsStopConfirmOpen,
    stopReason,
    setStopReason,
    isStopActionBusy,
    handleConfirmEmergencyStop,
    handleResume
  };
}

export type UseEmergencyStopState = ReturnType<typeof useEmergencyStop>;
