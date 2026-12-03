import React from 'react';
import { useTranslation } from 'react-i18next';
import { Field } from '../../../components/ui/form';
import { Company, FuelQuota, Vehicle } from '../../../types';
import { CARRYOVER_LABELS, PERIOD_LABELS } from './quotaLabels';
import { UseQuotaFormState } from './useQuotaForm';

interface QuotaModalProps extends UseQuotaFormState {
  vehicles: Vehicle[];
  currentCompany: Company;
}

export const QuotaModal: React.FC<QuotaModalProps> = ({
  setIsQuotaModalOpen,
  handleCreateQuota,
  setQuotaScope,
  quotaScope,
  quotaVehiclePlate,
  setQuotaVehiclePlate,
  vehicles,
  quotaSiteName,
  setQuotaSiteName,
  currentCompany,
  quotaPeriodType,
  setQuotaPeriodType,
  quotaCarryoverPolicy,
  setQuotaCarryoverPolicy,
  quotaLimitLiters,
  setQuotaLimitLiters,
  quotaValidUntil,
  setQuotaValidUntil,
  isSavingQuota
}) => {
  const { t } = useTranslation();
  const scopeOptions = [
    ['VEHICLE', t('customer.crossSite.quotaModal.scopeVehicle')],
    ['SITE', t('customer.crossSite.quotaModal.scopeSite')],
    ['ALL', t('customer.crossSite.quotaModal.scopeAll')]
  ] as const;

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 max-w-md w-full space-y-6" data-testid="quota-create-modal">
        <div className="flex items-center justify-between border-b border-[#353535] pb-4">
          <h3 className="text-base font-extrabold text-[#e5e2e1] uppercase tracking-wider flex items-center space-x-2">
            <span className="material-symbols-outlined text-[#ffdca1]">rule</span>
            <span>{t('customer.crossSite.quotaModal.title')}</span>
          </h3>
          <button onClick={() => setIsQuotaModalOpen(false)} className="text-[#d5c4ab] hover:text-[#e5e2e1]">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <form onSubmit={handleCreateQuota} className="space-y-4">
          <Field label={t('customer.crossSite.quotaModal.scope')}>
            <div className="flex space-x-2">
              {scopeOptions.map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  data-testid={`quota-scope-${val.toLowerCase()}`}
                  onClick={() => setQuotaScope(val)}
                  className={`flex-1 px-3 py-2 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                    quotaScope === val ? 'bg-[#ffdca1] text-[#412d00]' : 'bg-[#131313] text-[#d5c4ab] border border-[#353535]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </Field>

          {quotaScope === 'VEHICLE' && (
            <Field label={t('customer.crossSite.quotaModal.vehiclePlate')}>
              <select
                data-testid="quota-vehicle-select"
                value={quotaVehiclePlate}
                onChange={(e) => setQuotaVehiclePlate(e.target.value)}
                className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-xl p-3 focus:outline-none focus:border-[#ffdca1]"
              >
                {vehicles.map(v => (
                  <option key={v.id} value={v.plate}>{v.plate} ({v.siteName})</option>
                ))}
              </select>
            </Field>
          )}

          {quotaScope === 'SITE' && (
            <Field label={t('customer.crossSite.quotaModal.site')}>
              <select
                data-testid="quota-site-select"
                value={quotaSiteName}
                onChange={(e) => setQuotaSiteName(e.target.value)}
                className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-xl p-3 focus:outline-none focus:border-[#ffdca1]"
              >
                {currentCompany.sites.map(s => (
                  <option key={s.id} value={s.name}>{s.name}</option>
                ))}
              </select>
            </Field>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label={t('customer.crossSite.quotaModal.period')}>
              <select
                data-testid="quota-period-select"
                value={quotaPeriodType}
                onChange={(e) => setQuotaPeriodType(e.target.value as FuelQuota['periodType'])}
                className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-xl p-3 focus:outline-none focus:border-[#ffdca1]"
              >
                {Object.entries(PERIOD_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>{label}</option>
                ))}
              </select>
            </Field>
            <Field label={t('customer.crossSite.quotaModal.carryoverPolicy')}>
              <select
                data-testid="quota-carryover-select"
                value={quotaCarryoverPolicy}
                onChange={(e) => setQuotaCarryoverPolicy(e.target.value as FuelQuota['carryoverPolicy'])}
                className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-xl p-3 focus:outline-none focus:border-[#ffdca1]"
              >
                {Object.entries(CARRYOVER_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>{label}</option>
                ))}
              </select>
            </Field>
          </div>

          <Field label={t('customer.crossSite.quotaModal.limitLiters')}>
            <input
              type="number"
              data-testid="quota-limit-input"
              value={quotaLimitLiters}
              onChange={(e) => setQuotaLimitLiters(Number(e.target.value))}
              min={1}
              max={10_000_000}
              className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] font-mono text-xs rounded-xl p-3 focus:outline-none focus:border-[#ffdca1]"
              required
            />
          </Field>

          <Field label={t('customer.crossSite.quotaModal.validUntil')}>
            <input
              type="date"
              data-testid="quota-valid-until-input"
              value={quotaValidUntil}
              onChange={(e) => setQuotaValidUntil(e.target.value)}
              className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] font-mono text-xs rounded-xl p-3 focus:outline-none focus:border-[#ffdca1]"
            />
          </Field>

          <div className="pt-4 border-t border-[#353535] flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={() => setIsQuotaModalOpen(false)}
              className="px-4 py-2.5 bg-[#20201f] text-[#d5c4ab] rounded-xl text-xs font-bold"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              data-testid="quota-save"
              disabled={isSavingQuota}
              className="px-5 py-2.5 bg-[#ffdca1] text-[#412d00] rounded-xl text-xs font-black disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isSavingQuota ? t('common.saving') : t('customer.crossSite.quotaModal.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
