import React from 'react';
import { Download, History } from 'lucide-react';
import { EmptyState } from '../../components/EmptyState';
import { FuelTransaction } from '../../types';

interface RecentSiteTransactionsProps {
  siteTransactions: FuelTransaction[];
  activeSiteName: string;
  handleDownloadReport: () => Promise<void>;
  reportError: string | null;
}

export const RecentSiteTransactions: React.FC<RecentSiteTransactionsProps> = ({ siteTransactions, activeSiteName, handleDownloadReport, reportError }) => {
  return (
    <div className="bg-surface-container-low border border-outline-variant/10 rounded-lg p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xs font-black text-on-surface uppercase tracking-[0.2em] flex items-center gap-2">
          <History className="w-4 h-4 text-primary" />
          <span>SON SAHA İKMAL KAYITLARI ({siteTransactions.length})</span>
        </h2>
        <div className="flex items-center gap-3">
          <span className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant hidden sm:inline">
            Şantiye: {activeSiteName}
          </span>
          <button
            type="button"
            data-testid="site-report-download"
            onClick={handleDownloadReport}
            className="min-h-[44px] flex items-center gap-2 bg-primary-container text-on-primary-container hover:brightness-110 px-4 py-2.5 rounded-lg text-xs font-black uppercase tracking-wider cursor-pointer transition-all shadow-lg shadow-primary-container/10"
          >
            <Download className="w-4 h-4" />
            <span>İkmal Raporunu İndir (CSV)</span>
          </button>
        </div>
        {reportError && <span data-testid="site-report-error" className="text-xs text-red-500 font-bold">{reportError}</span>}
      </div>

      <div className="bg-surface-container-lowest rounded-lg overflow-x-auto border border-outline-variant/10">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-surface-container-high/30 text-[10px] font-bold text-on-surface-variant tracking-widest uppercase">
              <th className="py-3.5 px-4">Tarih / Saat</th>
              <th className="py-3.5 px-4">Plaka</th>
              <th className="py-3.5 px-4">Şoför</th>
              <th className="py-3.5 px-4 text-right">Miktar (Litre)</th>
              <th className="py-3.5 px-4 text-right">Debi (L/dk)</th>
              <th className="py-3.5 px-4 text-center">Durum</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/5 text-xs">
            {siteTransactions.slice(0, 8).map((tx) => (
              <tr
                key={tx.id}
                data-testid="site-tx-row"
                data-tx-id={tx.id}
                data-plate={tx.vehiclePlate}
                data-liters={tx.amountLiters}
                className="hover:bg-surface-container-low transition-colors"
              >
                <td className="py-3.5 px-4 font-mono text-on-surface-variant">{tx.timestamp}</td>
                <td className="py-3.5 px-4 font-bold text-primary font-mono">{tx.vehiclePlate}</td>
                <td className="py-3.5 px-4 font-medium text-on-surface">{tx.driverName}</td>
                <td className="py-3.5 px-4 text-right font-mono font-bold text-secondary">
                  {tx.amountLiters} L
                </td>
                <td className="py-3.5 px-4 text-right font-mono text-on-surface-variant">{tx.flowRateLpm}</td>
                <td className="py-3.5 px-4 text-center">
                  <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-primary-container/10 text-primary">
                    {tx.pumpStatus}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {siteTransactions.length === 0 && (
          <EmptyState icon="receipt_long" title="Henüz ikmal kaydı yok." description="Yukarıdaki formla ilk ikmalinizi başlatın." testId="site-transactions-empty" />
        )}
      </div>
    </div>
  );
};
