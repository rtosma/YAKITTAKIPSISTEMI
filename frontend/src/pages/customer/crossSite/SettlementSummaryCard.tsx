import React from 'react';
import { CrossSiteSettlementSummaryRow } from '../../../types';
import { formatCurrency } from '../../../utils/format';

interface SettlementSummaryCardProps {
  crossSiteSettlementSummary: CrossSiteSettlementSummaryRow[];
}

export const SettlementSummaryCard: React.FC<SettlementSummaryCardProps> = ({ crossSiteSettlementSummary }) => {
  return (
    <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6" data-testid="settlement-summary-section">
      <span className="text-[10px] font-mono text-[#ffdca1] font-bold uppercase tracking-widest">HIZLI ERİŞİM</span>
      <h3 className="text-base font-extrabold text-[#e5e2e1] uppercase mt-0.5 mb-4">Şantiye Mahsuplaşma Özeti (REP-715)</h3>
      {crossSiteSettlementSummary.length === 0 ? (
        <p className="text-xs text-[#d5c4ab]/60">Bu ay henüz çapraz şantiye hareketi yok.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#353535] text-[#d5c4ab] uppercase text-[10px] tracking-wider font-mono">
                <th className="py-2.5 px-4">Şantiye Çifti</th>
                <th className="py-2.5 px-4">Ay</th>
                <th className="py-2.5 px-4">Hareket</th>
                <th className="py-2.5 px-4">Net Tutar</th>
                <th className="py-2.5 px-4">Borçlu → Alacaklı</th>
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
