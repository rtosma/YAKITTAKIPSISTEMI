import React, { Dispatch, SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { SlidersHorizontal } from 'lucide-react';
import { FuelQuota, QuotaBalance } from '../../../types';
import { formatLiters, formatNumber } from '../../../utils/format';
import { CARRYOVER_LABELS, PERIOD_LABELS } from './quotaLabels';

interface FuelQuotasCardProps {
  setIsQuotaModalOpen: Dispatch<SetStateAction<boolean>>;
  fuelQuotas: FuelQuota[];
  quotaBalances: Record<string, QuotaBalance>;
  setFuelQuotaStatus: (quotaId: string, status: 'AKT\u0130F' | 'PAS\u0130F') => Promise<void>;
}

export const FuelQuotasCard: React.FC<FuelQuotasCardProps> = ({ setIsQuotaModalOpen, fuelQuotas, quotaBalances, setFuelQuotaStatus }) => {
  const { t } = useTranslation();
  return (
    <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5" data-testid="fuel-quota-section">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
        <div>
          <span className="text-[11px] font-medium text-primary">
            {t('customer.crossSite.quotas.eyebrow')}
          </span>
          <h3 className="text-sm font-semibold text-on-surface mt-0.5">{t('customer.crossSite.quotas.title')}</h3>
          <p className="text-xs text-on-surface-variant mt-0.5">
            {t('customer.crossSite.quotas.subtitle')}
          </p>
        </div>
        <button
          data-testid="quota-add-open"
          onClick={() => setIsQuotaModalOpen(true)}
          className="bg-primary text-on-primary-container hover:bg-primary-container font-medium px-3.5 py-2 rounded-lg text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer shrink-0"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{t('customer.crossSite.quotas.addBtn')}</span>
        </button>
      </div>

      <div className="bg-white overflow-x-auto rounded-lg border border-slate-200/80">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-100 text-on-surface-variant text-xs font-medium">
              <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.quotas.colScope')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.quotas.colPeriod')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.quotas.colLimit')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.quotas.colCarryover')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.quotas.colUsage')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.quotas.colStatus')}</th>
              <th className="py-2.5 px-4 font-medium text-right">{t('customer.crossSite.quotas.colAction')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {fuelQuotas.length === 0 && (
              <tr><td colSpan={7} className="py-6 px-4 text-center text-on-surface-variant">{t('customer.crossSite.quotas.empty')}</td></tr>
            )}
            {fuelQuotas.map((q) => {
              const balance = quotaBalances[q.id];
              const usagePct = balance ? Math.min(100, Math.round(((balance.effectiveLimitLiters - balance.remainingLiters) / (balance.effectiveLimitLiters || 1)) * 100)) : 0;
              return (
                <tr key={q.id} data-testid="quota-row" data-quota-status={q.status} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-4 text-on-surface font-semibold">
                    {q.vehiclePlate || q.siteName || t('customer.crossSite.quotas.allFleet')}
                  </td>
                  <td className="py-3 px-4 text-on-surface-variant">{PERIOD_LABELS[q.periodType]}</td>
                  <td className="py-3 px-4 font-mono text-on-surface tabular-nums">{q.limitLiters} L</td>
                  <td className="py-3 px-4 text-on-surface-variant">{CARRYOVER_LABELS[q.carryoverPolicy]}</td>
                  <td className="py-3 px-4 min-w-[140px]" data-testid="quota-balance">
                    {balance ? (
                      <div>
                        <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${usagePct >= 100 ? 'bg-red-500' : usagePct >= 80 ? 'bg-amber-500' : 'bg-primary'}`}
                            style={{ width: `${usagePct}%` }}
                          />
                        </div>
                        <p className="text-[11px] font-mono text-on-surface-variant mt-1 tabular-nums">{t('customer.crossSite.quotas.remainingOf', { remaining: formatNumber(balance.remainingLiters, { digits: 0 }), total: formatLiters(balance.effectiveLimitLiters, 0) })}</p>
                      </div>
                    ) : (
                      <span className="text-on-surface-variant">{t('common.loading')}</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                      q.status === 'AKTİF' ? 'text-emerald-700' : 'text-red-600'
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${q.status === 'AKTİF' ? 'bg-emerald-500' : 'bg-red-500'}`} />
                      {q.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      data-testid="quota-toggle-status"
                      onClick={() => setFuelQuotaStatus(q.id, q.status === 'AKTİF' ? 'PASİF' : 'AKTİF')}
                      className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface-variant hover:text-primary text-xs font-medium rounded-lg transition-colors cursor-pointer"
                    >
                      {q.status === 'AKTİF' ? t('customer.crossSite.quotas.deactivate') : t('customer.crossSite.quotas.activate')}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
