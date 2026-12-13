import React from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { ListSkeleton } from '../../../components/ui/ListSkeleton';
import { DespatchAdviceStatus, FuelTransaction } from '../../../types';
import { formatLiters } from '../../../utils/format';
import { SortableHeader } from './SortableHeader';
import { TransactionVisibleCols } from './TransactionsHeader';
import { UseTransactionFiltersState } from './useTransactionFilters';

interface TransactionsTableProps extends UseTransactionFiltersState {
  isPlaceholderData: boolean;
  isCompactDensity: boolean;
  visibleCols: TransactionVisibleCols;
  isLoading: boolean;
  isError: boolean;
  error: Error;
  refetch: () => void;
  transactions: FuelTransaction[];
  expandedRowId: string;
  handleToggleRowDetail: (transactionId: string) => Promise<void>;
  despatchStatus: DespatchAdviceStatus | 'loading' | 'forbidden';
  totalPages: number;
  totalCount: number;
}

export const TransactionsTable: React.FC<TransactionsTableProps> = ({
  isPlaceholderData,
  isCompactDensity,
  visibleCols,
  sortBy,
  sortDir,
  handleSortClick,
  isLoading,
  isError,
  error,
  refetch,
  transactions,
  expandedRowId,
  handleToggleRowDetail,
  despatchStatus,
  totalPages,
  currentPage,
  totalCount,
  setCurrentPage
}) => {
  const { t } = useTranslation();
  const colSpan = 6 + (visibleCols.tank ? 1 : 0) + (visibleCols.flowRate ? 1 : 0) + (visibleCols.type ? 1 : 0);

  return (
    <div className={`bg-surface-container-low border border-slate-200/90 rounded-xl overflow-hidden transition-opacity ${isPlaceholderData ? 'opacity-60' : 'opacity-100'}`}>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse" data-testid="transactions-table" data-density={isCompactDensity ? 'compact' : 'comfortable'}>
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-100 text-xs font-medium text-on-surface-variant">
              <SortableHeader column="created_at" label={t('customer.transactions.table.colDateTime')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              <SortableHeader column="site_name" label={t('customer.transactions.table.colSite')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              <SortableHeader column="vehicle_plate" label={t('customer.transactions.table.plateShort')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              <SortableHeader column="driver_name" label={t('customer.transactions.table.colDriver')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              {visibleCols.tank && <SortableHeader column="tank_name" label={t('customer.transactions.table.tankShort')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />}
              {visibleCols.flowRate && <th className="py-2.5 px-3">{t('customer.transactions.table.flowShort')}</th>}
              {visibleCols.type && <SortableHeader column="type" label={t('customer.transactions.table.typeShort')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />}
              <SortableHeader column="pump_status" label={t('customer.transactions.table.statusShort')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              <SortableHeader column="amount_liters" label={t('customer.transactions.table.amountShort')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} align="right" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-mono">
            {isLoading && (
              <tr>
                <td colSpan={colSpan} className="py-4 px-6"><ListSkeleton rows={6} columns={colSpan} testId="transactions-skeleton" /></td>
              </tr>
            )}

            {isError && !isLoading && (
              <tr>
                <td colSpan={colSpan} className="py-4 px-6"><ErrorState error={error} onRetry={() => refetch()} testId="transactions-error" /></td>
              </tr>
            )}

            {!isLoading && !isError && transactions.map(tx => {
              const cellPad = isCompactDensity ? 'py-2 px-3.5' : 'py-3 px-4';
              const isExpanded = expandedRowId === tx.id;
              return (
                <React.Fragment key={tx.id}>
                  <tr
                    data-testid="transaction-row"
                    onClick={() => handleToggleRowDetail(tx.id)}
                    className={`hover:bg-slate-50/70 transition-colors cursor-pointer ${isExpanded ? 'bg-slate-50' : ''}`}
                  >
                    <td className={`${cellPad} text-on-surface-variant whitespace-nowrap tabular-nums`}>{tx.timestamp}</td>
                    <td className={`${cellPad} font-sans font-medium text-on-surface`}>{tx.siteName}</td>
                    <td className={`${cellPad} font-semibold text-on-surface`}>{tx.vehiclePlate}</td>
                    <td className={`${cellPad} font-sans text-on-surface-variant`}>{tx.driverName}</td>
                    {visibleCols.tank && <td className={`${cellPad} font-sans text-on-surface-variant`}>{tx.tankName}</td>}
                    {visibleCols.flowRate && <td className={`${cellPad} text-emerald-700 whitespace-nowrap tabular-nums`}>{t('customer.transactions.table.flowRateValue', { rate: tx.flowRateLpm })}</td>}
                    {visibleCols.type && (
                      <td className={cellPad}>
                        <span className="text-[11px] font-sans font-medium px-2 py-0.5 rounded-full bg-slate-100 text-on-surface-variant">
                          {tx.type}
                        </span>
                      </td>
                    )}
                    <td className={cellPad}>
                      <span className={`inline-flex items-center gap-1.5 font-sans text-xs font-medium ${
                        tx.pumpStatus === 'TAMAMLANDI'
                          ? 'text-emerald-700'
                          : tx.pumpStatus === 'ANOMALİ'
                          ? 'text-red-600'
                          : 'text-amber-700'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${
                          tx.pumpStatus === 'TAMAMLANDI'
                            ? 'bg-emerald-500'
                            : tx.pumpStatus === 'ANOMALİ'
                            ? 'bg-red-500'
                            : 'bg-amber-500'
                        }`} />
                        {tx.pumpStatus}
                      </span>
                    </td>
                    <td className={`${cellPad} text-right font-semibold text-on-surface whitespace-nowrap tabular-nums`}>
                      {formatLiters(tx.amountLiters)}
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr data-testid="transaction-row-detail">
                      <td colSpan={colSpan} className="bg-surface-container-lowest px-5 py-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-sans">
                          <div>
                            <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider block mb-1">{t('customer.transactions.table.despatchStatusTitle')}</span>
                            {despatchStatus === 'loading' ? (
                              <span className="text-on-surface-variant inline-flex items-center gap-2">
                                <span className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" /> {t('customer.transactions.table.loading')}
                              </span>
                            ) : despatchStatus === 'forbidden' ? (
                              <span className="text-on-surface-variant/70" data-testid="despatch-status-forbidden">{t('customer.transactions.table.despatchForbidden')}</span>
                            ) : despatchStatus === null ? (
                              <span className="text-on-surface-variant/70" data-testid="despatch-status-none">{t('customer.transactions.table.despatchNone')}</span>
                            ) : (
                              <div className="space-y-1" data-testid="despatch-status-value">
                                <p className="text-on-surface font-bold">{despatchStatus.documentNumber} — {despatchStatus.status}</p>
                                {despatchStatus.rejectReason && <p className="text-red-600">{t('customer.transactions.table.despatchRejectReason', { reason: despatchStatus.rejectReason })}</p>}
                                {despatchStatus.cancelReason && <p className="text-red-600">{t('customer.transactions.table.despatchCancelReason', { reason: despatchStatus.cancelReason })}</p>}
                              </div>
                            )}
                          </div>
                          <div>
                            <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider block mb-1">{t('customer.transactions.detail.summaryTitle')}</span>
                            <p className="text-on-surface-variant">
                              {t('customer.transactions.detail.typeLabel')} <strong className="text-on-surface">{tx.type}</strong> · {t('customer.transactions.detail.flowLabel')} <strong className="text-on-surface">{t('customer.transactions.table.flowRateValue', { rate: tx.flowRateLpm })}</strong> · {t('customer.transactions.detail.tankLabel')} <strong className="text-on-surface">{tx.tankName}</strong>
                            </p>
                            <span className="text-[11px] text-on-surface-variant/70 block mt-1" data-testid="telemetry-chart-unavailable">
                              {t('customer.transactions.detail.telemetryUnavailableShort')}
                            </span>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}

            {!isLoading && !isError && transactions.length === 0 && (
              <tr>
                <td colSpan={colSpan}><EmptyState icon="receipt_long" title={t('customer.transactions.table.emptyTitle')} testId="transactions-empty" /></td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-6 py-4 border-t border-outline-variant/10 bg-surface-container-lowest/30 font-mono text-xs">
          <span className="text-on-surface-variant">
            {t('customer.transactions.table.paginationSummary', {
              currentPage,
              totalPages,
              total: t('customer.transactions.table.totalRecords', { count: totalCount })
            })}
          </span>

          <div className="flex items-center gap-2">
            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 disabled:opacity-40 text-on-surface rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              {t('customer.transactions.table.previous')}
            </button>
            <button
              disabled={currentPage === totalPages || isPlaceholderData}
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 disabled:opacity-40 text-on-surface rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              {t('customer.transactions.table.next')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
