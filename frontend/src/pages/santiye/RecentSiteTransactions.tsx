import React from 'react';
import { useTranslation } from 'react-i18next';
import { Download, History } from 'lucide-react';
import { EmptyState } from '../../components/ui/EmptyState';
import { FuelTransaction } from '../../types';

interface RecentSiteTransactionsProps {
  siteTransactions: FuelTransaction[];
  activeSiteName: string;
  handleDownloadReport: () => Promise<void>;
  reportError: string | null;
}

export const RecentSiteTransactions: React.FC<RecentSiteTransactionsProps> = ({ siteTransactions, activeSiteName, handleDownloadReport, reportError }) => {
  const { t } = useTranslation();

  return (
    <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-on-surface flex items-center gap-2">
          <History className="w-4 h-4 text-primary" />
          <span>{t('santiye.recentTransactions.title', { count: siteTransactions.length })}</span>
        </h2>
        <div className="flex items-center gap-3">
          <span className="text-xs text-on-surface-variant hidden sm:inline">
            {t('santiye.recentTransactions.siteLabel', { siteName: activeSiteName })}
          </span>
          <button
            type="button"
            data-testid="site-report-download"
            onClick={handleDownloadReport}
            className="min-h-[44px] flex items-center gap-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-primary" />
            <span>{t('santiye.recentTransactions.downloadCsv')}</span>
          </button>
        </div>
        {reportError && <span data-testid="site-report-error" className="text-xs text-red-600 font-medium">{reportError}</span>}
      </div>

      <div className="bg-white rounded-lg overflow-x-auto border border-slate-200/80">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-100 text-xs font-medium text-on-surface-variant">
              <th className="py-2.5 px-4 font-medium">{t('santiye.recentTransactions.columns.dateTime')}</th>
              <th className="py-2.5 px-4 font-medium">{t('santiye.recentTransactions.columns.plate')}</th>
              <th className="py-2.5 px-4 font-medium">{t('santiye.recentTransactions.columns.driver')}</th>
              <th className="py-2.5 px-4 font-medium text-right">{t('santiye.recentTransactions.columns.amount')}</th>
              <th className="py-2.5 px-4 font-medium text-right">{t('santiye.recentTransactions.columns.flowRate')}</th>
              <th className="py-2.5 px-4 font-medium text-center">{t('santiye.recentTransactions.columns.status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {siteTransactions.slice(0, 8).map((tx) => (
              <tr
                key={tx.id}
                data-testid="site-tx-row"
                data-tx-id={tx.id}
                data-plate={tx.vehiclePlate}
                data-liters={tx.amountLiters}
                className="hover:bg-slate-50/70 transition-colors"
              >
                <td className="py-3 px-4 font-mono text-on-surface-variant tabular-nums">{tx.timestamp}</td>
                <td className="py-3 px-4 font-semibold text-on-surface font-mono whitespace-nowrap">{tx.vehiclePlate}</td>
                <td className="py-3 px-4 font-medium text-on-surface">{tx.driverName}</td>
                <td className="py-3 px-4 text-right font-mono font-semibold text-primary tabular-nums">
                  {t('santiye.recentTransactions.litersShort', { value: tx.amountLiters })}
                </td>
                <td className="py-3 px-4 text-right font-mono text-on-surface-variant tabular-nums">{tx.flowRateLpm}</td>
                <td className="py-3 px-4 text-center">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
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
