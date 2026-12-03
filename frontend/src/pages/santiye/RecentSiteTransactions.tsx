import React from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/EmptyState';
import { FuelTransaction } from '../../types';

interface RecentSiteTransactionsProps {
  siteTransactions: FuelTransaction[];
  activeSiteName: string;
  handleDownloadReport: () => Promise<void>;
  reportError: string;
}

export const RecentSiteTransactions: React.FC<RecentSiteTransactionsProps> = ({ siteTransactions, activeSiteName, handleDownloadReport, reportError }) => {
  const { t } = useTranslation();

  return (
    <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-extrabold text-[#e5e2e1] uppercase tracking-wider flex items-center space-x-2">
          <span className="material-symbols-outlined text-base text-[#a1e8a2]">receipt_long</span>
          <span>{t('santiye.recentTransactions.title', { count: siteTransactions.length })}</span>
        </h2>
        <div className="flex items-center space-x-3">
          <span className="text-xs font-mono text-[#d5c4ab]">{t('santiye.recentTransactions.siteLabel', { siteName: activeSiteName })}</span>
          <button
            type="button"
            data-testid="site-report-download"
            onClick={handleDownloadReport}
            className="flex items-center space-x-1.5 bg-[#20201f] hover:bg-[#282726] border border-[#353535] text-[#a1e8a2] px-3.5 py-3.5 rounded-xl text-xs font-bold cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm">download</span>
            <span>{t('santiye.recentTransactions.downloadCsv')}</span>
          </button>
        </div>
        {reportError && <span data-testid="site-report-error" className="text-xs text-[#ffb4ab]">{reportError}</span>}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#353535] text-[11px] font-mono text-[#d5c4ab] uppercase">
              <th className="py-2.5 px-3">{t('santiye.recentTransactions.columns.dateTime')}</th>
              <th className="py-2.5 px-3">{t('santiye.recentTransactions.columns.plate')}</th>
              <th className="py-2.5 px-3">{t('santiye.recentTransactions.columns.driver')}</th>
              <th className="py-2.5 px-3 text-right">{t('santiye.recentTransactions.columns.amount')}</th>
              <th className="py-2.5 px-3 text-right">{t('santiye.recentTransactions.columns.flowRate')}</th>
              <th className="py-2.5 px-3 text-center">{t('santiye.recentTransactions.columns.status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#353535] text-xs">
            {siteTransactions.slice(0, 8).map((tx) => (
              <tr key={tx.id} data-testid="site-tx-row" data-tx-id={tx.id} data-plate={tx.vehiclePlate} data-liters={tx.amountLiters} className="hover:bg-[#20201f] transition-colors">
                <td className="py-3 px-3 font-mono text-[#d5c4ab]">{tx.timestamp}</td>
                <td className="py-3 px-3 font-extrabold text-[#e5e2e1]">{tx.vehiclePlate}</td>
                <td className="py-3 px-3 text-[#d5c4ab]">{tx.driverName}</td>
                <td className="py-3 px-3 text-right font-mono font-bold text-[#a1e8a2]">
                  {t('santiye.recentTransactions.litersShort', { value: tx.amountLiters })}
                </td>
                <td className="py-3 px-3 text-right font-mono text-[#d5c4ab]">{tx.flowRateLpm}</td>
                <td className="py-3 px-3 text-center">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#a1e8a2]/10 text-[#a1e8a2] border border-[#a1e8a2]/30">
                    {tx.pumpStatus}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {siteTransactions.length === 0 && (
          <EmptyState icon="receipt_long" title={t('santiye.recentTransactions.emptyTitle')} description={t('santiye.recentTransactions.emptyDescription')} testId="site-transactions-empty" />
        )}
      </div>
    </div>
  );
};
