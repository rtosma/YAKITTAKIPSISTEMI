import React, { useEffect, useState } from 'react';
import { Plus, Wrench, X } from 'lucide-react';
import { Vehicle, VehicleMaintenanceRecord } from '../types';
import { fetchVehicleMaintenanceRecords, createVehicleMaintenanceRecord } from '../hooks/useVehicleMaintenanceRecords';
import { useApp } from '../context/AppContext';
import { formatNumber, formatCurrency } from '../utils/format';
import { inputClass, monoInputClass } from './ui/form';

interface Props {
  vehicle: Vehicle;
  onClose: () => void;
}

// Backend'in createVehicleMaintenanceRecordSchema'sındaki (zod enum) SABİT
// değerlerle BİREBİR aynı olmalı — serbest metin gönderirse 400 alır.
const MAINTENANCE_TYPES: { value: string; label: string }[] = [
  { value: 'PERİYODİK_BAKIM', label: 'Periyodik Bakım' },
  { value: 'LASTİK', label: 'Lastik' },
  { value: 'YAĞ_DEĞİŞİMİ', label: 'Yağ Değişimi' },
  { value: 'ARIZA_ONARIMI', label: 'Arıza Onarımı' },
  { value: 'DİĞER', label: 'Diğer' }
];

/**
 * FLEET-1407 AC: "Bakım kayıtları araç kartında listelenmelidir." Backend
 * (createVehicleMaintenanceRecord/getVehicleMaintenanceRecords, bakım
 * öncesi/sonrası tüketim karşılaştırması, hatırlatma sweep'i) ZATEN
 * tamamdı — eksik olan yalnızca bu ekrandı.
 */
export const VehicleMaintenanceModal: React.FC<Props> = ({ vehicle, onClose }) => {
  const { showToast } = useApp();
  const [records, setRecords] = useState<VehicleMaintenanceRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [maintenanceType, setMaintenanceType] = useState(MAINTENANCE_TYPES[0].value);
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
      showToast(`Bakım geçmişi getirilirken hata: ${err.message}`, 'error');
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
      showToast('Bakım kaydı eklendi.');
      setOperationsDescription('');
      setCostAmount('');
      setOdometerValue('');
      setNextDueDate('');
      setNextDueMeterValue('');
      setIsFormOpen(false);
      await load();
    } catch (err: any) {
      showToast(`Bakım kaydı eklenirken hata: ${err.message}`, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-surface-container-low border border-outline-variant/20 rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
        <div className="px-6 py-5 border-b border-outline-variant/10 bg-surface-container flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-lg font-black text-primary tracking-tight uppercase flex items-center gap-2.5">
              <Wrench className="w-5 h-5 text-primary" />
              <span>Bakım Geçmişi</span>
            </h3>
            <p className="text-xs text-on-surface-variant mt-1">{vehicle.plate} — {vehicle.brandModel}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-2 hover:bg-surface-bright rounded-full transition-colors text-on-surface-variant cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto custom-scrollbar">
          {isLoading ? (
            <div className="py-8 text-center text-on-surface-variant text-xs font-mono">
              <span className="inline-flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                Yükleniyor...
              </span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {records.length === 0 && (
                <p className="text-xs text-on-surface-variant text-center py-6">Bu araç için kayıtlı bakım geçmişi yok.</p>
              )}
              {records.map((r) => (
                <div key={r.id} className="bg-surface-container-lowest border border-outline-variant/10 rounded-lg p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-primary">{MAINTENANCE_TYPES.find((t) => t.value === r.maintenanceType)?.label || r.maintenanceType}</span>
                    <span className="text-on-surface-variant font-mono">{r.performedAt}</span>
                  </div>
                  <p className="text-on-surface mt-1.5">{r.operationsDescription}</p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-on-surface-variant font-mono text-[11px]">
                    <span>Maliyet: {formatCurrency(r.costAmount)}</span>
                    {r.odometerValue !== null && <span>Sayaç: {formatNumber(r.odometerValue)}</span>}
                    {r.nextDueDate && <span>Sonraki: {r.nextDueDate}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {isFormOpen ? (
            <form onSubmit={handleSave} className="space-y-3 border-t border-outline-variant/10 pt-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">Bakım Türü</label>
                  <select
                    value={maintenanceType}
                    onChange={(e) => setMaintenanceType(e.target.value)}
                    className={inputClass}
                    required
                  >
                    {MAINTENANCE_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">Tarih</label>
                  <input
                    type="date"
                    value={performedAt}
                    onChange={(e) => setPerformedAt(e.target.value)}
                    className={inputClass}
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">Yapılan İşlemler</label>
                <textarea
                  value={operationsDescription}
                  onChange={(e) => setOperationsDescription(e.target.value)}
                  className={inputClass}
                  rows={2}
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">Maliyet (TL)</label>
                  <input
                    type="number"
                    value={costAmount}
                    onChange={(e) => setCostAmount(e.target.value)}
                    className={monoInputClass}
                    required
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">Sayaç (opsiyonel)</label>
                  <input
                    type="number"
                    value={odometerValue}
                    onChange={(e) => setOdometerValue(e.target.value)}
                    className={monoInputClass}
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">Sonraki Tarih (opsiyonel)</label>
                  <input
                    type="date"
                    value={nextDueDate}
                    onChange={(e) => setNextDueDate(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-outline-variant/10">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 bg-primary-container hover:bg-primary disabled:opacity-50 text-on-primary-container rounded-lg text-xs font-black uppercase tracking-widest cursor-pointer transition-all active:scale-95 shadow-lg shadow-primary-container/10"
                >
                  {isSaving ? 'Kaydediliyor...' : 'Kaydet'}
                </button>
              </div>
            </form>
          ) : (
            <button
              onClick={() => setIsFormOpen(true)}
              className="w-full px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface hover:text-primary rounded-lg text-xs font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Yeni Bakım Kaydı Ekle</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
