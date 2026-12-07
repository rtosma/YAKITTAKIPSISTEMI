import React from 'react';
import { useTranslation } from 'react-i18next';
import { SlidersHorizontal, X } from 'lucide-react';
import { Field, inputClass, monoInputClass } from '../../../components/ui/form';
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
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-surface-container-low border border-outline-variant/20 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden" data-testid="quota-create-modal">
        <div className="px-6 py-5 border-b border-outline-variant/10 bg-surface-container flex items-center justify-between">
          <h3 className="text-lg font-black text-primary tracking-tight uppercase flex items-center gap-2.5">
            <SlidersHorizontal className="w-5 h-5 text-primary" />
            <span>{t('customer.crossSite.quotaModal.title')}</span>
          </h3>
          <button
            type="button"
            onClick={() => setIsQuotaModalOpen(false)}
            aria-label={t('common.close')}
            className="p-2 hover:bg-surface-bright rounded-full transition-colors text-on-surface-variant cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleCreateQuota} className="p-6 space-y-4">
          <Field label={t('customer.crossSite.quotaModal.scope')}>
            <div className="flex gap-2">
              {scopeOptions.map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  data-testid={`quota-scope-${val.toLowerCase()}`}
                  onClick={() => setQuotaScope(val)}
                  className={`flex-1 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    quotaScope === val
                      ? 'bg-primary-container text-on-primary-container'
                      : 'bg-surface-container-lowest text-on-surface-variant border border-outline-variant/20 hover:text-on-surface'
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
                className={inputClass}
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
                className={inputClass}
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
                className={inputClass}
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
                className={inputClass}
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
              className={monoInputClass}
              required
            />
          </Field>

          <Field label={t('customer.crossSite.quotaModal.validUntil')}>
            <input
              type="date"
              data-testid="quota-valid-until-input"
              value={quotaValidUntil}
              onChange={(e) => setQuotaValidUntil(e.target.value)}
              className={monoInputClass}
            />
          </Field>

          <div className="pt-4 border-t border-outline-variant/10 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setIsQuotaModalOpen(false)}
              className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              data-testid="quota-save"
              disabled={isSavingQuota}
              className="px-5 py-2.5 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isSavingQuota ? t('common.saving') : t('customer.crossSite.quotaModal.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
