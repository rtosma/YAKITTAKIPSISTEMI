import React from 'react';
import { EmptyState } from '../../../components/EmptyState';
import { ErrorState } from '../../../components/ErrorState';
import { ListSkeleton } from '../../../components/ListSkeleton';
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
  const colSpan = 6 + (visibleCols.tank ? 1 : 0) + (visibleCols.flowRate ? 1 : 0) + (visibleCols.type ? 1 : 0);

  return (
    <div className={`bg-surface-container-low border border-outline-variant/15 rounded-xl overflow-hidden transition-opacity ${isPlaceholderData ? 'opacity-60' : 'opacity-100'}`}>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse" data-testid="transactions-table" data-density={isCompactDensity ? 'compact' : 'comfortable'}>
          <thead>
            <tr className="bg-surface-container-lowest/70 border-b border-outline-variant/15 text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
              <SortableHeader column="created_at" label="Tarih & Saat" sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              <SortableHeader column="site_name" label="Şantiye" sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              <SortableHeader column="vehicle_plate" label="Plaka" sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              <SortableHeader column="driver_name" label="Şoför" sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              {visibleCols.tank && <SortableHeader column="tank_name" label="Tank" sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />}
              {visibleCols.flowRate && <th className="py-2.5 px-3">Debi</th>}
              {visibleCols.type && <SortableHeader column="type" label="Tip" sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />}
              <SortableHeader column="pump_status" label="Durum" sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} />
              <SortableHeader column="amount_liters" label="Miktar (L)" sortBy={sortBy} sortDir={sortDir} onSort={handleSortClick} align="right" />
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/10 font-mono">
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

            {!isLoading && !isError && transactions.map(t => {
              const cellPad = isCompactDensity ? 'py-1.5 px-3' : 'py-2.5 px-3';
              const isExpanded = expandedRowId === t.id;
              return (
                <React.Fragment key={t.id}>
                  <tr
                    data-testid="transaction-row"
                    onClick={() => handleToggleRowDetail(t.id)}
                    className={`hover:bg-surface-container/60 transition-colors cursor-pointer ${isExpanded ? 'bg-surface-container-high/50' : ''}`}
                  >
                    <td className={`${cellPad} text-on-surface-variant whitespace-nowrap`}>{t.timestamp}</td>
                    <td className={`${cellPad} font-sans font-semibold text-on-surface`}>{t.siteName}</td>
                    <td className={`${cellPad} font-bold text-primary`}>{t.vehiclePlate}</td>
                    <td className={`${cellPad} font-sans text-on-surface`}>{t.driverName}</td>
                    {visibleCols.tank && <td className={`${cellPad} font-sans text-on-surface-variant`}>{t.tankName}</td>}
                    {visibleCols.flowRate && <td className={`${cellPad} text-emerald-700 whitespace-nowrap`}>{t.flowRateLpm} L/dk</td>}
                    {visibleCols.type && (
                      <td className={cellPad}>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-surface-container-high text-on-surface-variant border border-outline-variant/20">
                          {t.type}
                        </span>
                      </td>
                    )}
                    <td className={cellPad}>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                        t.pumpStatus === 'TAMAMLANTI'
                          ? 'bg-primary-container/10 text-primary border-primary-container/30'
                          : t.pumpStatus === 'ANOMALİ'
                          ? 'bg-red-500/10 text-red-600 border-red-500/20'
                          : 'bg-amber-500/10 text-amber-700 border-amber-500/20'
                      }`}>
                        {t.pumpStatus}
                      </span>
                    </td>
                    <td className={`${cellPad} text-right font-bold text-secondary whitespace-nowrap`}>
                      {formatLiters(t.amountLiters)}
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr data-testid="transaction-row-detail">
                      <td colSpan={colSpan} className="bg-surface-container-lowest px-5 py-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-sans">
                          <div>
                            <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider block mb-1">E-İrsaliye Durumu</span>
                            {despatchStatus === 'loading' ? (
                              <span className="text-on-surface-variant inline-flex items-center gap-2">
                                <span className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" /> Yükleniyor...
                              </span>
                            ) : despatchStatus === 'forbidden' ? (
                              <span className="text-on-surface-variant/70" data-testid="despatch-status-forbidden">Bu bilgiyi görüntüleme yetkiniz yok.</span>
                            ) : despatchStatus === null ? (
                              <span className="text-on-surface-variant/70" data-testid="despatch-status-none">Bu ikmal için henüz e-İrsaliye oluşturulmadı.</span>
                            ) : (
                              <div className="space-y-1" data-testid="despatch-status-value">
                                <p className="text-on-surface font-bold">{despatchStatus.documentNumber} — {despatchStatus.status}</p>
                                {despatchStatus.rejectReason && <p className="text-red-600">Red sebebi: {despatchStatus.rejectReason}</p>}
                                {despatchStatus.cancelReason && <p className="text-red-600">İptal sebebi: {despatchStatus.cancelReason}</p>}
                              </div>
                            )}
                          </div>
                          <div>
                            <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider block mb-1">İkmal Detayı</span>
                            <p className="text-on-surface-variant">
                              Tip: <strong className="text-on-surface">{t.type}</strong> · Debi: <strong className="text-on-surface">{t.flowRateLpm} L/dk</strong> · Tank: <strong className="text-on-surface">{t.tankName}</strong>
                            </p>
                            <span className="text-[11px] text-on-surface-variant/70 block mt-1" data-testid="telemetry-chart-unavailable">
                              Geçmişe dönük telemetri örneklemesi saklanmıyor.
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
                <td colSpan={colSpan}><EmptyState icon="receipt_long" title="Filtre kriterlerine uygun yakıt hareketi bulunamadı." testId="transactions-empty" /></td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-6 py-4 border-t border-outline-variant/10 bg-surface-container-lowest/30 font-mono text-xs">
          <span className="text-on-surface-variant">
            Sayfa {currentPage} / {totalPages} (Toplam {totalCount} Kayıt)
          </span>

          <div className="flex items-center gap-2">
            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 disabled:opacity-40 text-on-surface rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              Önceki
            </button>
            <button
              disabled={currentPage === totalPages || isPlaceholderData}
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 disabled:opacity-40 text-on-surface rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              Sonraki
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
