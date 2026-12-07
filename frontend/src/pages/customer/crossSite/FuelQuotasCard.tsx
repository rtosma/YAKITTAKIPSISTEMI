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
    <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-6" data-testid="fuel-quota-section">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
        <div>
          <span className="text-[10px] font-mono text-primary font-bold uppercase tracking-widest">
            {t('customer.crossSite.quotas.eyebrow')}
          </span>
          <h3 className="text-sm font-black text-on-surface uppercase tracking-wider mt-0.5">{t('customer.crossSite.quotas.title')}</h3>
          <p className="text-xs text-on-surface-variant mt-1">
            {t('customer.crossSite.quotas.subtitle')}
          </p>
        </div>
        <button
          data-testid="quota-add-open"
          onClick={() => setIsQuotaModalOpen(true)}
          className="bg-primary-container text-on-primary-container hover:bg-primary font-black px-4 py-2.5 rounded-lg text-xs uppercase tracking-widest flex items-center gap-2 transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer shrink-0"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>{t('customer.crossSite.quotas.addBtn')}</span>
        </button>
      </div>

      <div className="bg-surface-container-lowest overflow-x-auto rounded-lg border border-outline-variant/10">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-surface-container-high/30 border-b border-outline-variant/10 text-on-surface-variant uppercase text-[10px] font-bold tracking-widest">
              <th className="py-3.5 px-4">{t('customer.crossSite.quotas.colScope')}</th>
              <th className="py-3.5 px-4">{t('customer.crossSite.quotas.colPeriod')}</th>
              <th className="py-3.5 px-4">{t('customer.crossSite.quotas.colLimit')}</th>
              <th className="py-3.5 px-4">{t('customer.crossSite.quotas.colCarryover')}</th>
              <th className="py-3.5 px-4">{t('customer.crossSite.quotas.colUsage')}</th>
              <th className="py-3.5 px-4">{t('customer.crossSite.quotas.colStatus')}</th>
              <th className="py-3.5 px-4 text-right">{t('customer.crossSite.quotas.colAction')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/10 font-mono">
            {fuelQuotas.length === 0 && (
              <tr><td colSpan={7} className="py-6 px-4 text-center text-on-surface-variant/60">{t('customer.crossSite.quotas.empty')}</td></tr>
            )}
            {fuelQuotas.map((q) => {
              const balance = quotaBalances[q.id];
              const usagePct = balance ? Math.min(100, Math.round(((balance.effectiveLimitLiters - balance.remainingLiters) / (balance.effectiveLimitLiters || 1)) * 100)) : 0;
              return (
                <tr key={q.id} data-testid="quota-row" data-quota-status={q.status} className="hover:bg-surface-container-low transition-colors">
                  <td className="py-3.5 px-4 text-on-surface font-bold">
                    {q.vehiclePlate || q.siteName || t('customer.crossSite.quotas.allFleet')}
                  </td>
                  <td className="py-3.5 px-4 text-on-surface-variant">{PERIOD_LABELS[q.periodType]}</td>
                  <td className="py-3.5 px-4 text-on-surface">{q.limitLiters} L</td>
                  <td className="py-3.5 px-4 text-on-surface-variant">{CARRYOVER_LABELS[q.carryoverPolicy]}</td>
                  <td className="py-3.5 px-4 min-w-[140px]" data-testid="quota-balance">
                    {balance ? (
                      <div>
                        <div className="w-full bg-surface-container-highest rounded-full h-1.5 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${usagePct >= 100 ? 'bg-red-500' : usagePct >= 80 ? 'bg-secondary' : 'bg-green-400'}`}
                            style={{ width: `${usagePct}%` }}
                          />
                        </div>
                        <p className="text-[10px] text-on-surface-variant mt-1">{t('customer.crossSite.quotas.remainingOf', { remaining: formatNumber(balance.remainingLiters, { digits: 0 }), total: formatLiters(balance.effectiveLimitLiters, 0) })}</p>
                      </div>
                    ) : (
                      <span className="text-on-surface-variant/50">{t('common.loading')}</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                      q.status === 'AKTİF' ? 'bg-green-500/10 border-green-500/20 text-emerald-700' : 'bg-red-500/10 border-red-500/20 text-red-600'
                    }`}>
                      {q.status}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      data-testid="quota-toggle-status"
                      onClick={() => setFuelQuotaStatus(q.id, q.status === 'AKTİF' ? 'PASİF' : 'AKTİF')}
                      className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-primary text-[11px] font-bold rounded-lg transition-colors cursor-pointer"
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
