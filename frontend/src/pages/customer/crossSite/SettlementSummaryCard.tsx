import React from 'react';
import { CrossSiteSettlementSummaryRow } from '../../../types';
import { formatCurrency } from '../../../utils/format';

interface SettlementSummaryCardProps {
  crossSiteSettlementSummary: CrossSiteSettlementSummaryRow[];
}

export const SettlementSummaryCard: React.FC<SettlementSummaryCardProps> = ({ crossSiteSettlementSummary }) => {
  return (
    <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-6" data-testid="settlement-summary-section">
      <span className="text-[10px] font-mono text-primary font-bold uppercase tracking-widest">HIZLI ERİŞİM</span>
      <h3 className="text-sm font-black text-on-surface uppercase tracking-wider mt-0.5 mb-4">Şantiye Mahsuplaşma Özeti (REP-715)</h3>
      {crossSiteSettlementSummary.length === 0 ? (
        <p className="text-xs text-on-surface-variant/60">Bu ay henüz çapraz şantiye hareketi yok.</p>
      ) : (
        <div className="bg-surface-container-lowest overflow-x-auto rounded-lg border border-outline-variant/10">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-surface-container-high/30 border-b border-outline-variant/10 text-on-surface-variant uppercase text-[10px] font-bold tracking-widest">
                <th className="py-3 px-4">Şantiye Çifti</th>
                <th className="py-3 px-4">Ay</th>
                <th className="py-3 px-4">Hareket</th>
                <th className="py-3 px-4">Net Tutar</th>
                <th className="py-3 px-4">Borçlu → Alacaklı</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10 font-mono">
              {crossSiteSettlementSummary.map((r) => (
                <tr key={r.id} data-testid="settlement-summary-row" className="hover:bg-surface-container-low transition-colors">
                  <td className="py-3 px-4 text-on-surface">{r.siteA} ↔ {r.siteB}</td>
                  <td className="py-3 px-4 text-on-surface-variant">{r.monthLabel}</td>
                  <td className="py-3 px-4 text-on-surface-variant">{r.movementCount}</td>
                  <td className="py-3 px-4 text-on-surface font-bold">{formatCurrency(r.netAmount)}</td>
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
