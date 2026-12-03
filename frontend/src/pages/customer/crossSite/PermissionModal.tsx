import React, { Dispatch, FormEvent, SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { Field } from '../../../components/ui/form';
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
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 max-w-md w-full space-y-6">
        <div className="flex items-center justify-between border-b border-[#353535] pb-4">
          <h3 className="text-base font-extrabold text-[#e5e2e1] uppercase tracking-wider flex items-center space-x-2">
            <span className="material-symbols-outlined text-[#ffdca1]">add_moderator</span>
            <span>{t('customer.crossSite.permissionModal.title')}</span>
          </h3>
          <button onClick={() => setIsModalOpen(false)} className="text-[#d5c4ab] hover:text-[#e5e2e1]">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <form onSubmit={handleCreatePermission} className="space-y-4">
          <Field label={t('customer.crossSite.permissionModal.vehiclePlate')}>
            <select
              data-testid="crosssite-plate-select"
              value={selectedPlate}
              onChange={(e) => setSelectedPlate(e.target.value)}
              className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-xl p-3 focus:outline-none focus:border-[#ffdca1]"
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
              className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-xl p-3 focus:outline-none focus:border-[#ffdca1]"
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
              className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] font-mono text-xs rounded-xl p-3 focus:outline-none focus:border-[#ffdca1]"
              required
            />
          </Field>

          <div className="pt-4 border-t border-[#353535] flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2.5 bg-[#20201f] text-[#d5c4ab] rounded-xl text-xs font-bold"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              data-testid="crosssite-save"
              className="px-5 py-2.5 bg-[#ffdca1] text-[#412d00] rounded-xl text-xs font-black"
            >
              {t('customer.crossSite.permissionModal.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
