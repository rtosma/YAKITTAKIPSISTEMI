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
    <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5" data-testid="settlement-summary-section">
      <span className="text-[11px] font-medium text-primary">{t('customer.crossSite.settlement.eyebrow')}</span>
      <h3 className="text-sm font-semibold text-on-surface mt-0.5 mb-3.5">{t('customer.crossSite.settlement.title')}</h3>
      {crossSiteSettlementSummary.length === 0 ? (
        <p className="text-xs text-on-surface-variant">{t('customer.crossSite.settlement.empty')}</p>
      ) : (
        <div className="bg-white overflow-x-auto rounded-lg border border-slate-200/80">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-on-surface-variant text-xs font-medium">
                <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.settlement.colSitePair')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.settlement.colMonth')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.settlement.colMovements')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.settlement.colNetAmount')}</th>
                <th className="py-2.5 px-4 font-medium">{t('customer.crossSite.settlement.colDebtorCreditor')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {crossSiteSettlementSummary.map((r) => (
                <tr key={r.id} data-testid="settlement-summary-row" className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-4 text-on-surface font-medium">{r.siteA} ↔ {r.siteB}</td>
                  <td className="py-3 px-4 font-mono text-on-surface-variant tabular-nums">{r.monthLabel}</td>
                  <td className="py-3 px-4 font-mono text-on-surface-variant tabular-nums">{r.movementCount}</td>
                  <td className="py-3 px-4 font-mono text-on-surface font-semibold tabular-nums">{formatCurrency(r.netAmount)}</td>
                  <td className="py-3 px-4 text-on-surface-variant">
                    {r.debtor && r.creditor ? <>{r.debtor} <span className="text-primary">→</span> {r.creditor}</> : '-'}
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
