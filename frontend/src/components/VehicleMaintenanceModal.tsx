import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Vehicle, VehicleMaintenanceRecord } from '../types';
import { fetchVehicleMaintenanceRecords, createVehicleMaintenanceRecord } from '../hooks/useVehicleMaintenanceRecords';
import { useApp } from '../context/AppContext';
import { formatNumber, formatCurrency } from '../utils/format';

interface Props {
  vehicle: Vehicle;
  onClose: () => void;
}

// Backend'in createVehicleMaintenanceRecordSchema'sındaki (zod enum) SABİT
// değerlerle BİREBİR aynı olmalı — serbest metin gönderirse 400 alır.
const MAINTENANCE_TYPE_VALUES = [
  'PERİYODİK_BAKIM',
  'LASTİK',
  'YAĞ_DEĞİŞİMİ',
  'ARIZA_ONARIMI',
  'DİĞER'
] as const;

/**
 * FLEET-1407 AC: "Bakım kayıtları araç kartında listelenmelidir." Backend
 * (createVehicleMaintenanceRecord/getVehicleMaintenanceRecords, bakım
 * öncesi/sonrası tüketim karşılaştırması, hatırlatma sweep'i) ZATEN
 * tamamdı — eksik olan yalnızca bu ekrandı.
 */
export const VehicleMaintenanceModal: React.FC<Props> = ({ vehicle, onClose }) => {
  const { t } = useTranslation();
  const { showToast } = useApp();
  const [records, setRecords] = useState<VehicleMaintenanceRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [maintenanceType, setMaintenanceType] = useState<string>(MAINTENANCE_TYPE_VALUES[0]);
  const [performedAt, setPerformedAt] = useState(new Date().toISOString().slice(0, 10));
  const [odometerValue, setOdometerValue] = useState('');
  const [costAmount, setCostAmount] = useState('');
  const [operationsDescription, setOperationsDescription] = useState('');
  const [nextDueDate, setNextDueDate] = useState('');
  const [nextDueMeterValue, setNextDueMeterValue] = useState('');

  const load = async () => {
    setIsLoading(true);
    try {
      setRecords(await fetchVehicleMaintenanceRecords(vehicle.id));
    } catch (err: any) {
      showToast(t('components.vehicleMaintenance.toast.fetchError', { message: err.message }), 'error');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle.id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!operationsDescription.trim() || !costAmount) return;
    setIsSaving(true);
    try {
      await createVehicleMaintenanceRecord(vehicle.id, {
        maintenanceType,
        performedAt,
        odometerValue: odometerValue ? Number(odometerValue) : undefined,
        costAmount: Number(costAmount),
        operationsDescription: operationsDescription.trim(),
        nextDueDate: nextDueDate || undefined,
        nextDueMeterValue: nextDueMeterValue ? Number(nextDueMeterValue) : undefined
      });
      showToast(t('components.vehicleMaintenance.toast.created'));
      setOperationsDescription('');
      setCostAmount('');
      setOdometerValue('');
      setNextDueDate('');
      setNextDueMeterValue('');
      setIsFormOpen(false);
      await load();
    } catch (err: any) {
      showToast(t('components.vehicleMaintenance.toast.createError', { message: err.message }), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#1c1b1b] border border-[#514532]/30 rounded-xl p-6 max-w-2xl w-full space-y-5 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#514532]/20 pb-4">
          <div>
            <h3 className="text-base font-bold text-[#e5e2e1] uppercase flex items-center space-x-2">
              <span className="material-symbols-outlined text-[#ffdca1]">build</span>
              <span>{t('components.vehicleMaintenance.title')}</span>
            </h3>
            <p className="text-xs text-[#d5c4ab] mt-1">{vehicle.plate} — {vehicle.brandModel}</p>
          </div>
          <button onClick={onClose} className="text-[#d5c4ab] hover:text-[#e5e2e1] cursor-pointer">
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        {isLoading ? (
          <div className="py-8 text-center text-[#d5c4ab] text-xs font-mono">
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 border-2 border-[#ffdca1] border-t-transparent rounded-full animate-spin" />
              {t('components.vehicleMaintenance.loading')}
            </span>
          </div>
        ) : (
          <div className="space-y-2">
            {records.length === 0 && (
              <p className="text-xs text-[#d5c4ab] text-center py-6">{t('components.vehicleMaintenance.empty')}</p>
            )}
            {records.map((r) => (
              <div key={r.id} className="bg-[#0e0e0e] border border-[#514532]/20 rounded-lg p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#ffdca1]">
                    {t(`components.vehicleMaintenance.types.${r.maintenanceType}`, { defaultValue: r.maintenanceType })}
                  </span>
                  <span className="text-[#d5c4ab] font-mono">{r.performedAt}</span>
                </div>
                <p className="text-[#e5e2e1] mt-1.5">{r.operationsDescription}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-[#d5c4ab] font-mono text-[11px]">
                  <span>{t('components.vehicleMaintenance.costDisplay', { amount: formatCurrency(r.costAmount) })}</span>
                  {r.odometerValue !== null && <span>{t('components.vehicleMaintenance.meterDisplay', { value: formatNumber(r.odometerValue) })}</span>}
                  {r.nextDueDate && <span>{t('components.vehicleMaintenance.nextDueDisplay', { date: r.nextDueDate })}</span>}
                </div>
              </div>
            ))}
          </div>
        )}

        {isFormOpen ? (
          <form onSubmit={handleSave} className="space-y-3 border-t border-[#514532]/20 pt-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] font-mono text-[#d5c4ab] block mb-1">{t('components.vehicleMaintenance.form.typeLabel')}</label>
                <select
                  value={maintenanceType}
                  onChange={(e) => setMaintenanceType(e.target.value)}
                  className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2.5 focus:outline-none focus:border-[#ffdca1]"
                  required
                >
                  {MAINTENANCE_TYPE_VALUES.map((value) => (
                    <option key={value} value={value}>{t(`components.vehicleMaintenance.types.${value}`)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-mono text-[#d5c4ab] block mb-1">{t('components.vehicleMaintenance.form.dateLabel')}</label>
                <input
                  type="date"
                  value={performedAt}
                  onChange={(e) => setPerformedAt(e.target.value)}
                  className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2.5 focus:outline-none focus:border-[#ffdca1]"
                  required
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] font-mono text-[#d5c4ab] block mb-1">{t('components.vehicleMaintenance.form.operationsLabel')}</label>
              <textarea
                value={operationsDescription}
                onChange={(e) => setOperationsDescription(e.target.value)}
                className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2.5 focus:outline-none focus:border-[#ffdca1]"
                rows={2}
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-[10px] font-mono text-[#d5c4ab] block mb-1">{t('components.vehicleMaintenance.form.costLabel')}</label>
                <input
                  type="number"
                  value={costAmount}
                  onChange={(e) => setCostAmount(e.target.value)}
                  className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] font-mono text-xs rounded-md p-2.5 focus:outline-none focus:border-[#ffdca1]"
                  required
                />
              </div>
              <div>
                <label className="text-[10px] font-mono text-[#d5c4ab] block mb-1">{t('components.vehicleMaintenance.form.meterLabel')}</label>
                <input
                  type="number"
                  value={odometerValue}
                  onChange={(e) => setOdometerValue(e.target.value)}
                  className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] font-mono text-xs rounded-md p-2.5 focus:outline-none focus:border-[#ffdca1]"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono text-[#d5c4ab] block mb-1">{t('components.vehicleMaintenance.form.nextDueDateLabel')}</label>
                <input
                  type="date"
                  value={nextDueDate}
                  onChange={(e) => setNextDueDate(e.target.value)}
                  className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2.5 focus:outline-none focus:border-[#ffdca1]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end space-x-3 pt-1">
              <button type="button" onClick={() => setIsFormOpen(false)} className="px-4 py-2 bg-[#20201f] text-[#d5c4ab] rounded-md text-xs font-bold cursor-pointer">
                {t('components.vehicleMaintenance.form.cancel')}
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 bg-gradient-to-r from-[#ffb800] to-[#ff8a00] hover:from-[#ffdca1] hover:to-[#ffb77f] disabled:opacity-50 text-[#412d00] rounded-md text-xs font-black cursor-pointer transition-all"
              >
                {isSaving ? t('components.vehicleMaintenance.form.saving') : t('components.vehicleMaintenance.form.save')}
              </button>
            </div>
          </form>
        ) : (
          <button
            onClick={() => setIsFormOpen(true)}
            className="w-full px-4 py-2.5 bg-[#20201f] hover:bg-[#2a2a2a] border border-[#514532]/30 text-[#e5e2e1] hover:text-[#ffdca1] rounded-md text-xs font-bold transition-colors flex items-center justify-center space-x-2 cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">add</span>
            <span>{t('components.vehicleMaintenance.addNew')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
