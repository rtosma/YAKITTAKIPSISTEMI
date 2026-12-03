import React from 'react';
import { useTranslation } from 'react-i18next';
import { CrossSiteSettlementSummaryRow } from '../../../types';
import { formatCurrency } from '../../../utils/format';

interface SettlementSummaryCardProps {
  crossSiteSettlementSummary: CrossSiteSettlementSummaryRow[];
}

export const SettlementSummaryCard: React.FC<SettlementSummaryCardProps> = ({ crossSiteSettlementSummary }) => {
  const { t } = useTranslation();
  return (
    <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6" data-testid="settlement-summary-section">
      <span className="text-[10px] font-mono text-[#ffdca1] font-bold uppercase tracking-widest">{t('customer.crossSite.settlement.eyebrow')}</span>
      <h3 className="text-base font-extrabold text-[#e5e2e1] uppercase mt-0.5 mb-4">{t('customer.crossSite.settlement.title')}</h3>
      {crossSiteSettlementSummary.length === 0 ? (
        <p className="text-xs text-[#d5c4ab]/60">{t('customer.crossSite.settlement.empty')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#353535] text-[#d5c4ab] uppercase text-[10px] tracking-wider font-mono">
                <th className="py-2.5 px-4">{t('customer.crossSite.settlement.colSitePair')}</th>
                <th className="py-2.5 px-4">{t('customer.crossSite.settlement.colMonth')}</th>
                <th className="py-2.5 px-4">{t('customer.crossSite.settlement.colMovements')}</th>
                <th className="py-2.5 px-4">{t('customer.crossSite.settlement.colNetAmount')}</th>
                <th className="py-2.5 px-4">{t('customer.crossSite.settlement.colDebtorCreditor')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#353535] font-mono">
              {crossSiteSettlementSummary.map((r) => (
                <tr key={r.id} data-testid="settlement-summary-row" className="hover:bg-[#282726] transition-colors">
                  <td className="py-2.5 px-4 text-[#e5e2e1]">{r.siteA} ↔ {r.siteB}</td>
                  <td className="py-2.5 px-4 text-[#d5c4ab]">{r.monthLabel}</td>
                  <td className="py-2.5 px-4 text-[#d5c4ab]">{r.movementCount}</td>
                  <td className="py-2.5 px-4 text-[#e5e2e1] font-bold">{formatCurrency(r.netAmount)}</td>
                  <td className="py-2.5 px-4 text-[#d5c4ab]">
                    {r.debtor && r.creditor ? <>{r.debtor} <span className="text-[#ffdca1]">→</span> {r.creditor}</> : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
