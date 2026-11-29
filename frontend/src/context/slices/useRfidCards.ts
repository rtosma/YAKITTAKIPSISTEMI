import { useState } from 'react';
import { RfidBlacklistRecord, UnmatchedRfidAlert } from '../../types';
import { apiFetch } from '../../utils/api';
import { ShowToast } from '../appContextTypes';
import { FleetLists } from './fleet/useFleetLists';

type Deps = Pick<FleetLists, 'fetchVehicles' | 'fetchDrivers'> & { showToast: ShowToast };

/** Eşleşmemiş kart uyarıları ve kayıp/bloke/değiştirilmiş kart listesi. */
export function useRfidCards({ showToast, fetchVehicles, fetchDrivers }: Deps) {
  const [unmatchedRfidAlerts, setUnmatchedRfidAlerts] = useState<UnmatchedRfidAlert[]>([]);
  const [rfidDenylist, setRfidDenylist] = useState<RfidBlacklistRecord[]>([]);

  const dismissRfidAlert = (cardUid: string) => {
    setUnmatchedRfidAlerts(prev => prev.filter(a => a.cardUid !== cardUid));
  };

  // FE-808: AUTH-210'un kayıp/blokaj/değiştirme akışının frontend karşılığı.
  const fetchRfidDenylist = async () => {
    try {
      const response = await apiFetch('/rfid-cards/denylist');
      if (response.success && response.data) {
        setRfidDenylist(response.data);
      }
    } catch (err: any) {
      console.error('RFID kara listesi getirilirken hata:', err);
    }
  };

  const reportRfidCardLost = async (cardUid: string, status: 'LOST' | 'BLOCKED', reason?: string): Promise<boolean> => {
    try {
      const response = await apiFetch(`/rfid-cards/${encodeURIComponent(cardUid)}/block`, {
        method: 'POST',
        body: JSON.stringify({ status, reason })
      });
      if (response.success) {
        showToast(`Kart ${status === 'LOST' ? 'kayıp' : 'bloke'} olarak işaretlendi: ${cardUid}`, 'warning');
        await fetchRfidDenylist();
        return true;
      }
      return false;
    } catch (err: any) {
      showToast(`Kart işaretlenirken hata: ${err.message}`, 'error');
      return false;
    }
  };

  const unblockRfidCardByUid = async (cardUid: string): Promise<boolean> => {
    try {
      const response = await apiFetch(`/rfid-cards/${encodeURIComponent(cardUid)}/unblock`, { method: 'POST' });
      if (response.success) {
        showToast(`Kart blokesi kaldırıldı: ${cardUid}`);
        await fetchRfidDenylist();
        return true;
      }
      return false;
    } catch (err: any) {
      showToast(`Blokesi kaldırılırken hata: ${err.message}`, 'error');
      return false;
    }
  };

  const replaceRfidCardByUid = async (oldCardUid: string, newCardUid: string): Promise<boolean> => {
    try {
      const response = await apiFetch('/rfid-cards/replace', {
        method: 'POST',
        body: JSON.stringify({ oldCardUid, newCardUid })
      });
      if (response.success) {
        showToast(`Kart değiştirildi: ${oldCardUid} → ${newCardUid}`);
        await fetchRfidDenylist();
        // Eski kart artık REPLACED; yeni uid aracın/şoförün kaydına ZATEN
        // backend tarafında yazıldı (replaceRfidCard) — listeleri tazele.
        await fetchVehicles();
        await fetchDrivers();
        return true;
      }
      return false;
    } catch (err: any) {
      showToast(`Kart değiştirilirken hata: ${err.message}`, 'error');
      return false;
    }
  };

  return {
    unmatchedRfidAlerts,
    setUnmatchedRfidAlerts,
    dismissRfidAlert,
    rfidDenylist,
    fetchRfidDenylist,
    reportRfidCardLost,
    unblockRfidCardByUid,
    replaceRfidCardByUid
  };
}
