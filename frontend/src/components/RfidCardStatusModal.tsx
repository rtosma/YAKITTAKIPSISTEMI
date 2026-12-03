import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatDateTime } from '../utils/format';
import { inputClass } from './ui/form';
import { Modal } from './ui/Modal';

/**
 * FE-808 Kapsam: "Araç/sürücü bloke etme ve kart kayıp bildirimi." AUTH-210
 * (backend rfid_card_blacklist: LOST/BLOCKED/REPLACED) zaten tam bir akış
 * sunuyordu — bu, onun TEK frontend arayüzü. VehiclesPage/DriversPage'den
 * her satırın kendi RFID kart UID'si (`v.rfidTag` / `d.rfidCardId`) ile
 * açılır. Rol kısıtı RfidUnmatchedAlerts İLE AYNI (backend
 * RFID_CARD_MANAGER_ROLES) — çağıran sayfa zaten bu rollerde render ediliyor.
 */
interface Props {
  cardUid: string;
  entityLabel: string; // "34 ABC 123" (araç) veya "Ahmet Yılmaz" (şoför)
  onClose: () => void;
}

export const RfidCardStatusModal: React.FC<Props> = ({ cardUid, entityLabel, onClose }) => {
  const { rfidDenylist, reportRfidCardLost, unblockRfidCardByUid, replaceRfidCardByUid } = useApp();
  const [mode, setMode] = useState<'VIEW' | 'REPORT' | 'REPLACE'>('VIEW');
  const [reportStatus, setReportStatus] = useState<'LOST' | 'BLOCKED'>('LOST');
  const [reason, setReason] = useState('');
  const [newCardUid, setNewCardUid] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const blacklistEntry = rfidDenylist.find((r) => r.card_uid === cardUid && r.status !== 'REPLACED');

  const handleReport = async () => {
    setIsBusy(true);
    try {
      if (await reportRfidCardLost(cardUid, reportStatus, reason.trim() || undefined)) onClose();
    } finally {
      setIsBusy(false);
    }
  };

  const handleUnblock = async () => {
    setIsBusy(true);
    try {
      if (await unblockRfidCardByUid(cardUid)) onClose();
    } finally {
      setIsBusy(false);
    }
  };

  const handleReplace = async () => {
    if (!newCardUid.trim()) return;
    setIsBusy(true);
    try {
      if (await replaceRfidCardByUid(cardUid, newCardUid.trim())) onClose();
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Modal icon="contactless" title="RFID Kart Durumu" onClose={onClose} sizeClass="max-w-md w-full space-y-5" testId="rfid-card-status-modal">
      <div className="text-xs font-mono text-on-surface-variant space-y-1">
        <div className="flex justify-between"><span>Bağlı:</span><span className="text-on-surface font-bold">{entityLabel}</span></div>
        <div className="flex justify-between"><span>Kart UID:</span><span className="text-secondary font-bold break-all">{cardUid}</span></div>
      </div>

      {blacklistEntry && (
        <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-[11px] text-red-600 font-mono space-y-1">
          <p className="font-bold">
            Bu kart şu anda {blacklistEntry.status === 'LOST' ? 'KAYIP' : 'BLOKE'} olarak işaretli.
          </p>
          {blacklistEntry.reason && <p className="text-on-surface-variant">Gerekçe: {blacklistEntry.reason}</p>}
          <p className="text-on-surface-variant/70">
            {formatDateTime(blacklistEntry.updated_at)}
          </p>
        </div>
      )}

      {mode === 'VIEW' && (
        <div className="space-y-2.5 pt-2">
          {!blacklistEntry ? (
            <button
              data-testid="rfid-card-report-open"
              onClick={() => setMode('REPORT')}
              className="w-full px-4 py-2.5 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-600 rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              Kayıp / Çalıntı Bildir
            </button>
          ) : (
            <button
              data-testid="rfid-card-unblock"
              onClick={handleUnblock}
              disabled={isBusy}
              className="w-full px-4 py-2.5 bg-green-500/10 hover:bg-green-500/20 border border-green-500/20 text-emerald-700 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-40"
            >
              {isBusy ? 'İşleniyor...' : 'Blokeyi Kaldır (Kart Bulundu)'}
            </button>
          )}
          <button
            data-testid="rfid-card-replace-open"
            onClick={() => setMode('REPLACE')}
            className="w-full px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface rounded-lg text-xs font-bold transition-colors cursor-pointer"
          >
            Kartı Değiştir
          </button>
        </div>
      )}

      {mode === 'REPORT' && (
        <div className="space-y-3 pt-2">
          <div className="flex gap-2">
            <button
              onClick={() => setReportStatus('LOST')}
              className={`flex-1 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${reportStatus === 'LOST' ? 'bg-red-600 text-white' : 'bg-surface-container-high text-on-surface-variant hover:text-on-surface'}`}
            >
              Kayıp
            </button>
            <button
              onClick={() => setReportStatus('BLOCKED')}
              className={`flex-1 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${reportStatus === 'BLOCKED' ? 'bg-red-600 text-white' : 'bg-surface-container-high text-on-surface-variant hover:text-on-surface'}`}
            >
              Çalıntı / Bloke
            </button>
          </div>
          <input
            type="text"
            data-testid="rfid-card-reason-input"
            placeholder="Gerekçe (opsiyonel)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={inputClass}
          />
          <div className="flex items-center justify-between pt-1">
            <button onClick={() => setMode('VIEW')} className="px-4 py-2 bg-surface-container-high hover:bg-surface-bright text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-bold transition-colors cursor-pointer">← Geri</button>
            <button
              data-testid="rfid-card-report-confirm"
              onClick={handleReport}
              disabled={isBusy}
              className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-black uppercase tracking-wider transition-all cursor-pointer disabled:opacity-40"
            >
              {isBusy ? 'İşleniyor...' : 'Bildir'}
            </button>
          </div>
        </div>
      )}

      {mode === 'REPLACE' && (
        <div className="space-y-3 pt-2">
          <p className="text-[10px] text-on-surface-variant/70 font-mono">
            Eski kart (yukarıdaki UID) otomatik olarak iptal edilir (REPLACED); geçmiş ikmal kayıtları korunur.
          </p>
          <input
            type="text"
            data-testid="rfid-card-new-uid-input"
            placeholder="Yeni kart UID"
            value={newCardUid}
            onChange={(e) => setNewCardUid(e.target.value)}
            autoFocus
            className={inputClass}
          />
          <div className="flex items-center justify-between pt-1">
            <button onClick={() => setMode('VIEW')} className="px-4 py-2 bg-surface-container-high hover:bg-surface-bright text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-bold transition-colors cursor-pointer">← Geri</button>
            <button
              data-testid="rfid-card-replace-confirm"
              onClick={handleReplace}
              disabled={isBusy || !newCardUid.trim()}
              className="px-5 py-2 bg-primary-container hover:bg-primary text-on-primary-container rounded-lg text-xs font-black uppercase tracking-wider transition-all cursor-pointer disabled:opacity-40"
            >
              {isBusy ? 'İşleniyor...' : 'Değiştir'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};
