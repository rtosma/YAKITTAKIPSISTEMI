import React, { Dispatch, SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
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
    <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6" data-testid="fuel-quota-section">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
        <div>
          <span className="text-[10px] font-mono text-[#ffdca1] font-bold uppercase tracking-widest">
            {t('customer.crossSite.quotas.eyebrow')}
          </span>
          <h3 className="text-base font-extrabold text-[#e5e2e1] uppercase mt-0.5">{t('customer.crossSite.quotas.title')}</h3>
          <p className="text-xs text-[#d5c4ab] mt-1">
            {t('customer.crossSite.quotas.subtitle')}
          </p>
        </div>
        <button
          data-testid="quota-add-open"
          onClick={() => setIsQuotaModalOpen(true)}
          className="bg-[#ffdca1] text-[#412d00] font-black px-4 py-2.5 rounded-xl text-xs flex items-center space-x-2 transition-all cursor-pointer shadow shrink-0"
        >
          <span className="material-symbols-outlined text-lg">rule</span>
          <span>{t('customer.crossSite.quotas.addBtn')}</span>
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-[#353535] text-[#d5c4ab] uppercase text-[10px] tracking-wider font-mono">
              <th className="py-3 px-4">{t('customer.crossSite.quotas.colScope')}</th>
              <th className="py-3 px-4">{t('customer.crossSite.quotas.colPeriod')}</th>
              <th className="py-3 px-4">{t('customer.crossSite.quotas.colLimit')}</th>
              <th className="py-3 px-4">{t('customer.crossSite.quotas.colCarryover')}</th>
              <th className="py-3 px-4">{t('customer.crossSite.quotas.colUsage')}</th>
              <th className="py-3 px-4">{t('customer.crossSite.quotas.colStatus')}</th>
              <th className="py-3 px-4 text-right">{t('customer.crossSite.quotas.colAction')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#353535] font-mono">
            {fuelQuotas.length === 0 && (
              <tr><td colSpan={7} className="py-6 px-4 text-center text-[#d5c4ab]/60">{t('customer.crossSite.quotas.empty')}</td></tr>
            )}
            {fuelQuotas.map((q) => {
              const balance = quotaBalances[q.id];
              const usagePct = balance ? Math.min(100, Math.round(((balance.effectiveLimitLiters - balance.remainingLiters) / (balance.effectiveLimitLiters || 1)) * 100)) : 0;
              return (
                <tr key={q.id} data-testid="quota-row" data-quota-status={q.status} className="hover:bg-[#282726] transition-colors">
                  <td className="py-3 px-4 text-[#e5e2e1] font-bold">
                    {q.vehiclePlate || q.siteName || t('customer.crossSite.quotas.allFleet')}
                  </td>
                  <td className="py-3 px-4 text-[#d5c4ab]">{PERIOD_LABELS[q.periodType]}</td>
                  <td className="py-3 px-4 text-[#e5e2e1]">{q.limitLiters} L</td>
                  <td className="py-3 px-4 text-[#d5c4ab]">{CARRYOVER_LABELS[q.carryoverPolicy]}</td>
                  <td className="py-3 px-4 min-w-[140px]" data-testid="quota-balance">
                    {balance ? (
                      <div>
                        <div className="w-full bg-[#20201f] rounded-full h-1.5 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${usagePct >= 100 ? 'bg-[#ffb4ab]' : usagePct >= 80 ? 'bg-[#ffdca1]' : 'bg-[#a1e8a2]'}`}
                            style={{ width: `${usagePct}%` }}
                          />
                        </div>
                        <p className="text-[10px] text-[#d5c4ab] mt-1">{t('customer.crossSite.quotas.remainingOf', { remaining: formatNumber(balance.remainingLiters, { digits: 0 }), total: formatLiters(balance.effectiveLimitLiters, 0) })}</p>
                      </div>
                    ) : (
                      <span className="text-[#d5c4ab]/50">{t('common.loading')}</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      q.status === 'AKTİF' ? 'bg-[#a1e8a2]/10 text-[#a1e8a2]' : 'bg-[#ffb4ab]/10 text-[#ffb4ab]'
                    }`}>
                      {q.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      data-testid="quota-toggle-status"
                      onClick={() => setFuelQuotaStatus(q.id, q.status === 'AKTİF' ? 'PASİF' : 'AKTİF')}
                      className="px-3 py-1 bg-[#20201f] hover:bg-[#282726] border border-[#353535] text-[#ffdca1] text-[11px] font-bold rounded-lg cursor-pointer"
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
