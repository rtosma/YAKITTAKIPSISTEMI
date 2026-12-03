import React from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../../components/EmptyState';
import { ErrorState } from '../../../components/ErrorState';
import { ListSkeleton } from '../../../components/ListSkeleton';
import { DespatchAdviceStatus, FuelTransaction } from '../../../types';
import { formatLiters } from '../../../utils/format';
import { SortableHeader } from './SortableHeader';
import { UseTransactionFiltersState } from './useTransactionFilters';

interface TransactionsTableProps extends UseTransactionFiltersState {
  isPlaceholderData: boolean;
  isCompactDensity: boolean;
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

  return (
    <div className={`bg-[#1c1b1b] border border-[#514532]/25 rounded-xl p-6 space-y-4 overflow-hidden transition-opacity ${isPlaceholderData ? 'opacity-60' : 'opacity-100'}`}>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse" data-testid="transactions-table" data-density={isCompactDensity ? 'compact' : 'comfortable'}>
          <thead>
            <tr className="border-b border-[#514532]/30 text-[#d5c4ab] uppercase text-[10px] tracking-wider font-mono">
              <SortableHeader column="created_at" label={t('customer.transactions.table.colDateTime')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              <SortableHeader column="site_name" label={t('customer.transactions.table.colSite')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              <SortableHeader column="vehicle_plate" label={t('customer.transactions.table.colVehiclePlate')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              <SortableHeader column="driver_name" label={t('customer.transactions.table.colDriver')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              <SortableHeader column="tank_name" label={t('customer.transactions.table.colTank')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              <th className="py-3.5 px-4">{t('customer.transactions.table.colFlowRate')}</th>
              <SortableHeader column="type" label={t('customer.transactions.table.colType')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              <SortableHeader column="pump_status" label={t('customer.transactions.table.colPumpStatus')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              <SortableHeader column="amount_liters" label={t('customer.transactions.table.colAmount')} sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} align="right" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#514532]/20 font-mono">
            {isLoading && (
              <tr>
                <td colSpan={9} className="py-4"><ListSkeleton rows={6} columns={9} testId="transactions-skeleton" /></td>
              </tr>
            )}

            {isError && !isLoading && (
              <tr>
                <td colSpan={9} className="py-4"><ErrorState error={error} onRetry={() => refetch()} testId="transactions-error" /></td>
              </tr>
            )}

            {!isLoading && !isError && transactions.map(tx => {
              const cellPad = isCompactDensity ? 'py-1.5 px-4' : 'py-3.5 px-4';
              const isExpanded = expandedRowId === tx.id;
              return (
                <React.Fragment key={tx.id}>
                  <tr
                    data-testid="transaction-row"
                    onClick={() => handleToggleRowDetail(tx.id)}
                    className={`hover:bg-[#20201f] transition-colors cursor-pointer ${isExpanded ? 'bg-[#20201f]' : ''}`}
                  >
                    <td className={`${cellPad} text-[#d5c4ab]`}>{tx.timestamp}</td>
                    <td className={`${cellPad} font-bold text-[#e5e2e1]`}>{tx.siteName}</td>
                    <td className={`${cellPad} font-black text-[#ffdca1] text-sm`}>{tx.vehiclePlate}</td>
                    <td className={`${cellPad} text-[#e5e2e1]`}>{tx.driverName}</td>
                    <td className={`${cellPad} text-[#d5c4ab]`}>{tx.tankName}</td>
                    <td className={`${cellPad} text-[#a1e8a2]`}>{t('customer.transactions.table.flowRateValue', { rate: tx.flowRateLpm })}</td>
                    <td className={cellPad}>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#20201f] text-[#d5c4ab] border border-[#514532]/30">
                        {tx.type}
                      </span>
                    </td>
                    <td className={cellPad}>
                      <span className={`text-[10px] font-bold px-2.5 py-1 rounded border ${
                        tx.pumpStatus === 'TAMAMLANDI'
                          ? 'bg-[#ffb800]/10 text-[#ffdca1] border-[#ffb800]/30'
                          : tx.pumpStatus === 'ANOMALİ'
                          ? 'bg-[#93000a]/20 text-[#ffb4ab] border-[#93000a]'
                          : 'bg-[#ff8a00]/10 text-[#ffb77f] border-[#ff8a00]/30'
                      }`}>
                        {tx.pumpStatus}
                      </span>
                    </td>
                    <td className={`${cellPad} text-right font-black text-[#e5e2e1] text-sm`}>
                      {formatLiters(tx.amountLiters)}
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr data-testid="transaction-row-detail">
                      <td colSpan={9} className="bg-[#131313] px-6 py-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                          <div>
                            <span className="text-[10px] font-mono font-bold text-[#d5c4ab] uppercase block mb-1">{t('customer.transactions.table.despatchStatusTitle')}</span>
                            {despatchStatus === 'loading' ? (
                              <span className="text-[#d5c4ab] inline-flex items-center gap-2">
                                <span className="w-3 h-3 border-2 border-[#ffdca1] border-t-transparent rounded-full animate-spin" /> {t('customer.transactions.table.loading')}
                              </span>
                            ) : despatchStatus === 'forbidden' ? (
                              <span className="text-[#d5c4ab]/70" data-testid="despatch-status-forbidden">{t('customer.transactions.table.despatchForbidden')}</span>
                            ) : despatchStatus === null ? (
                              <span className="text-[#d5c4ab]/70" data-testid="despatch-status-none">{t('customer.transactions.table.despatchNone')}</span>
                            ) : (
                              <div className="space-y-1" data-testid="despatch-status-value">
                                <p className="text-[#e5e2e1] font-bold">{despatchStatus.documentNumber} — {despatchStatus.status}</p>
                                {despatchStatus.rejectReason && <p className="text-[#ffb4ab]">{t('customer.transactions.table.despatchRejectReason', { reason: despatchStatus.rejectReason })}</p>}
                                {despatchStatus.cancelReason && <p className="text-[#ffb4ab]">{t('customer.transactions.table.despatchCancelReason', { reason: despatchStatus.cancelReason })}</p>}
                              </div>
                            )}
                          </div>
                          <div>
                            <span className="text-[10px] font-mono font-bold text-[#d5c4ab] uppercase block mb-1">{t('customer.transactions.table.telemetryChartTitle')}</span>
                            {/* KAPSAM UYARLAMASI (disclosed): backend'de bu ikmale ait bir
                                zaman serisi (ör. debi örneklemesi) hiç SAKLANMIYOR — schema.sql'de
                                telemetry/sample tablosu yok, telemetry:data Socket.io olayı
                                canlı/geçici, kalıcı değil. Araştırıldı; sahte veriyle grafik
                                göstermek yerine durum açıkça bildiriliyor. */}
                            <span className="text-[#d5c4ab]/70" data-testid="telemetry-chart-unavailable">
                              {t('customer.transactions.table.telemetryUnavailable')}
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
                <td colSpan={9}><EmptyState icon="receipt_long" title={t('customer.transactions.table.emptyTitle')} testId="transactions-empty" /></td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-4 border-t border-[#514532]/20 font-mono text-xs">
          <span className="text-[#d5c4ab]">
            {t('customer.transactions.table.paginationSummary', {
              currentPage,
              totalPages,
              total: t('customer.transactions.table.totalRecords', { count: totalCount })
            })}
          </span>

          <div className="flex items-center space-x-2">
            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              className="px-3 py-1.5 bg-[#20201f] hover:bg-[#2a2a2a] disabled:opacity-40 text-[#e5e2e1] rounded-md text-xs cursor-pointer"
            >
              {t('customer.transactions.table.previous')}
            </button>
            <button
              disabled={currentPage === totalPages || isPlaceholderData}
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              className="px-3 py-1.5 bg-[#20201f] hover:bg-[#2a2a2a] disabled:opacity-40 text-[#e5e2e1] rounded-md text-xs cursor-pointer"
            >
              {t('customer.transactions.table.next')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
