import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Wifi, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatTime } from '../../utils/format';
import { inputClass } from '../ui/form';
import { usePermissions } from '../../hooks/usePermissions';

/**
 * FLEET-1402 AC: "Eşleşmemiş kart okutulduğunda uyarı ve hızlı tanımlama
 * akışı." Pompada okutulan bir kart hiçbir şoföre bağlı DEĞİLSE (backend
 * `rfid:unmatched` Socket.io olayı, bkz. tenantDb.ts authorizeDispenseRequest)
 * burada canlı bir uyarı kartı belirir; "Hızlı Tanımla" bu UID'yi VAR OLAN
 * bir araca (rfidTag) ya da şoföre (rfidCardId) atamak için mevcut
 * updateVehicle/updateDriver uçlarını (YENİ bir endpoint İCAT EDİLMEDİ)
 * doğrudan çağıran küçük bir modal açar.
 *
 * Yalnızca araç/şoför yönetebilen roller görür (backend'in PUT /vehicles,
 * PUT /drivers route'larıyla AYNI rol kümesi) — PUMP_OPERATOR/DRIVER'a
 * gösterilmesi zaten yetkisiz bir aksiyona (atama) davetiye çıkarırdı.
 */
export const RfidUnmatchedAlerts: React.FC = () => {
  const { t } = useTranslation();
  const { unmatchedRfidAlerts, dismissRfidAlert, vehicles, drivers, updateVehicle, updateDriver } = useApp();
  const [assigningUid, setAssigningUid] = useState<string | null>(null);
  const [assignTarget, setAssignTarget] = useState<'vehicle' | 'driver'>('vehicle');
  const [selectedId, setSelectedId] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);
  const { can } = usePermissions();

  if (!can('vehicles.manage') && !can('drivers.manage')) return null;
  if (unmatchedRfidAlerts.length === 0) return null;

  const openAssign = (uid: string) => {
    setAssigningUid(uid);
    setAssignTarget('vehicle');
    setSelectedId('');
  };

  const handleConfirmAssign = async () => {
    if (!assigningUid || !selectedId) return;
    setIsAssigning(true);
    try {
      if (assignTarget === 'vehicle') {
        await updateVehicle(selectedId, { rfidTag: assigningUid });
      } else {
        await updateDriver(selectedId, { rfidCardId: assigningUid });
      }
      dismissRfidAlert(assigningUid);
      setAssigningUid(null);
    } finally {
      setIsAssigning(false);
    }
  };

  return (
    <>
      <div className="fixed top-6 right-6 z-40 space-y-2 w-80 max-w-[calc(100vw-3rem)]">
        {unmatchedRfidAlerts.map((alert) => (
          <div key={alert.cardUid} className="bg-surface-container-low border border-red-500/40 rounded-xl p-4 shadow-2xl font-mono text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                <Wifi className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-bold text-red-600">{t('components.rfidUnmatched.title')}</p>
                  <p className="text-on-surface-variant mt-0.5 truncate">{alert.cardUid}</p>
                  <p className="text-on-surface-variant/70 text-[10px] mt-0.5">
                    {alert.siteName} — {formatTime(alert.detectedAt, { seconds: true })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => dismissRfidAlert(alert.cardUid)}
                aria-label={t('common.close')}
                className="text-on-surface-variant hover:text-red-600 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <button
              onClick={() => openAssign(alert.cardUid)}
              className="mt-3 w-full px-3 py-2 bg-primary-container hover:bg-primary text-on-primary-container font-black rounded-lg text-[11px] uppercase tracking-wider cursor-pointer transition-all active:scale-95"
            >
              {t('components.rfidUnmatched.quickAssign')}
            </button>
          </div>
        ))}
      </div>

      {assigningUid && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-low border border-outline-variant/20 rounded-2xl max-w-sm w-full shadow-2xl overflow-hidden">
            <div className="px-6 py-5 border-b border-outline-variant/10 bg-surface-container flex items-center justify-between">
              <h3 className="text-lg font-black text-primary tracking-tight uppercase">{t('components.rfidUnmatched.modalTitle')}</h3>
              <button
                type="button"
                onClick={() => setAssigningUid(null)}
                aria-label={t('common.close')}
                className="p-2 hover:bg-surface-bright rounded-full transition-colors text-on-surface-variant cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs text-on-surface-variant font-mono break-all">{assigningUid}</p>

              <div className="flex gap-2">
                <button
                  onClick={() => { setAssignTarget('vehicle'); setSelectedId(''); }}
                  className={`flex-1 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    assignTarget === 'vehicle'
                      ? 'bg-primary-container text-on-primary-container'
                      : 'bg-surface-container-high text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {t('components.rfidUnmatched.assignToVehicle')}
                </button>
                <button
                  onClick={() => { setAssignTarget('driver'); setSelectedId(''); }}
                  className={`flex-1 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    assignTarget === 'driver'
                      ? 'bg-primary-container text-on-primary-container'
                      : 'bg-surface-container-high text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {t('components.rfidUnmatched.assignToDriver')}
                </button>
              </div>

              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className={inputClass}
              >
                <option value="">{t('components.rfidUnmatched.selectPlaceholder')}</option>
                {assignTarget === 'vehicle'
                  ? vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plate} — {v.brandModel}
                      </option>
                    ))
                  : drivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
              </select>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-outline-variant/10">
                <button
                  onClick={() => setAssigningUid(null)}
                  className="px-4 py-2 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer"
                >
                  {t('components.rfidUnmatched.cancel')}
                </button>
                <button
                  onClick={handleConfirmAssign}
                  disabled={!selectedId || isAssigning}
                  className="px-5 py-2 bg-primary-container hover:bg-primary disabled:opacity-40 disabled:cursor-not-allowed text-on-primary-container rounded-lg text-xs font-black uppercase tracking-widest cursor-pointer transition-all"
                >
                  {isAssigning ? t('components.rfidUnmatched.assigning') : t('components.rfidUnmatched.assign')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
