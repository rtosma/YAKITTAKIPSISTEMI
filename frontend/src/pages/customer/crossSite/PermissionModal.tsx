import React, { Dispatch, FormEvent, SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck, X } from 'lucide-react';
import { Field, inputClass, monoInputClass } from '../../../components/ui/form';
import { Company, Vehicle } from '../../../types';

interface PermissionModalProps {
  setIsModalOpen: Dispatch<SetStateAction<boolean>>;
  handleCreatePermission: (e: FormEvent) => void;
  selectedPlate: string;
  setSelectedPlate: Dispatch<SetStateAction<string>>;
  vehicles: Vehicle[];
  targetSite: string;
  setTargetSite: Dispatch<SetStateAction<string>>;
  currentCompany: Company;
  allowedLiters: number;
  setAllowedLiters: Dispatch<SetStateAction<number>>;
}

export const PermissionModal: React.FC<PermissionModalProps> = ({
  setIsModalOpen,
  handleCreatePermission,
  selectedPlate,
  setSelectedPlate,
  vehicles,
  targetSite,
  setTargetSite,
  currentCompany,
  allowedLiters,
  setAllowedLiters
}) => {
  const { t } = useTranslation();
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-surface-container-low border border-outline-variant/20 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-outline-variant/10 bg-surface-container flex items-center justify-between">
          <h3 className="text-lg font-black text-primary tracking-tight uppercase flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-primary" />
            <span>{t('customer.crossSite.permissionModal.title')}</span>
          </h3>
          <button
            type="button"
            onClick={() => setIsModalOpen(false)}
            aria-label={t('common.close')}
            className="p-2 hover:bg-surface-bright rounded-full transition-colors text-on-surface-variant cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleCreatePermission} className="p-6 space-y-4">
          <Field label={t('customer.crossSite.permissionModal.vehiclePlate')}>
            <select
              data-testid="crosssite-plate-select"
              value={selectedPlate}
              onChange={(e) => setSelectedPlate(e.target.value)}
              className={inputClass}
            >
              {vehicles.map(v => (
                <option key={v.id} value={v.plate}>{v.plate} ({v.siteName})</option>
              ))}
            </select>
          </Field>

          <Field label={t('customer.crossSite.permissionModal.targetSite')}>
            <select
              data-testid="crosssite-target-select"
              value={targetSite}
              onChange={(e) => setTargetSite(e.target.value)}
              className={inputClass}
            >
              {currentCompany.sites.map(s => (
                <option key={s.id} value={s.name}>{s.name}</option>
              ))}
            </select>
          </Field>

          <Field label={t('customer.crossSite.permissionModal.allowedLiters')}>
            <input
              type="number"
              data-testid="crosssite-liters-input"
              value={allowedLiters}
              onChange={(e) => setAllowedLiters(Number(e.target.value))}
              min={50}
              max={2000}
              className={monoInputClass}
              required
            />
          </Field>

          <div className="pt-4 border-t border-outline-variant/10 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              data-testid="crosssite-save"
              className="px-5 py-2.5 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer"
            >
              {t('customer.crossSite.permissionModal.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
