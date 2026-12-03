import React from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorState } from '../../../components/ErrorState';
import { ListSkeleton } from '../../../components/ListSkeleton';
import { t as i18nT } from '../../../i18n';
import { formatDateTime, formatNumber } from '../../../utils/format';
import { UseReportRunnerState } from './useReportRunner';

export function formatCell(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'boolean') return value ? i18nT('customer.reports.catalog.boolYes') : i18nT('customer.reports.catalog.boolNo');
  const s = String(value);
  if (/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})/.test(s)) {
    const formatted = formatDateTime(s); // UTC zaman damgası → İstanbul
    if (formatted !== '—') return formatted;
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    // Yalnız tarih (DATE kolonu): saat dilimi dönüşümü YOK — gün kaymasın.
    const [y, m, d] = s.split('-');
    return `${d}.${m}.${y}`;
  }
  return s;
}

interface CatalogTabProps extends UseReportRunnerState {
  isLoadingCatalog: boolean;
  catalogError: unknown;
  loadCatalog: () => void;
}

export const CatalogTab: React.FC<CatalogTabProps> = ({
  catalogSearch,
  setCatalogSearch,
  isLoadingCatalog,
  catalogError,
  loadCatalog,
  filteredCatalog,
  selectReport,
  selectedReportId,
  selectedReport,
  handleFilterSubmit,
  filterValues,
  setFilterValues,
  isRunning,
  handleExport,
  exportingFormat,
  runError,
  runSelectedReport,
  page,
  sort,
  runResult,
  handleSortClick,
  handlePageChange
}) => {
  const { t } = useTranslation();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6" data-testid="catalog-panel">
      <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-4 space-y-3 h-fit">
        <input
          type="text"
          value={catalogSearch}
          onChange={(e) => setCatalogSearch(e.target.value)}
          placeholder={t('customer.reports.catalog.searchPlaceholder')}
          data-testid="catalog-search"
          className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-xl p-3 focus:outline-none focus:border-[#ffdca1]"
        />
        {isLoadingCatalog && <ListSkeleton rows={6} testId="catalog-skeleton" />}
        {catalogError && !isLoadingCatalog && <ErrorState error={catalogError} onRetry={loadCatalog} testId="catalog-error" />}
        {!isLoadingCatalog && !catalogError && (
          <div className="space-y-2 max-h-[600px] overflow-y-auto">
            {filteredCatalog.map((r) => (
              <button
                key={r.id}
                data-testid="catalog-report-card"
                data-report-id={r.id}
                onClick={() => selectReport(r.id)}
                className={`w-full text-left p-3 rounded-xl border transition-colors ${
                  selectedReportId === r.id ? 'border-[#ffdca1] bg-[#282726]' : 'border-[#353535] hover:bg-[#282726]'
                }`}
              >
                <div className="text-xs font-bold text-[#e5e2e1]">{r.title}</div>
                <div className="text-[10px] text-[#d5c4ab] mt-0.5 line-clamp-2">{r.description}</div>
              </button>
            ))}
            {filteredCatalog.length === 0 && <p className="text-xs text-[#d5c4ab]">{t('customer.reports.catalog.emptyCatalog')}</p>}
          </div>
        )}
      </div>

      <div className="lg:col-span-2 space-y-4">
        {!selectedReport && (
          <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-10 text-center text-xs text-[#d5c4ab]">
            {t('customer.reports.catalog.selectPrompt')}
          </div>
        )}

        {selectedReport && (
          <>
            <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-4">
              <h3 className="text-sm font-extrabold text-[#e5e2e1] uppercase">{selectedReport.title}</h3>
              <form onSubmit={handleFilterSubmit} className="grid grid-cols-2 md:grid-cols-3 gap-3" data-testid="report-filter-form">
                {selectedReport.filters.map((f) => (
                  <div key={f.key}>
                    <label className="text-[10px] text-[#d5c4ab] block mb-1">{f.label}</label>
                    <input
                      type={f.type === 'dateFrom' || f.type === 'dateToExclusiveNextDay' ? 'date' : f.type === 'numberGte' || f.type === 'numberLte' ? 'number' : 'text'}
                      data-testid={`report-filter-${f.key}`}
                      value={filterValues[f.key] ?? ''}
                      onChange={(e) => setFilterValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      placeholder={f.type === 'in' ? t('customer.reports.catalog.filterPlaceholderIn') : f.type === 'ilike' ? t('customer.reports.catalog.filterPlaceholderContains') : undefined}
                      className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-lg p-2 focus:outline-none focus:border-[#ffdca1]"
                    />
                  </div>
                ))}
                <div className="flex items-end">
                  <button type="submit" data-testid="report-filter-apply" disabled={isRunning} className="px-4 py-2 bg-[#ffdca1] text-[#412d00] rounded-xl text-xs font-black disabled:opacity-60">
                    {isRunning ? t('customer.reports.catalog.loadingEllipsis') : t('customer.reports.catalog.filterButton')}
                  </button>
                </div>
              </form>

              <div className="flex gap-2 pt-2 border-t border-[#353535]">
                {(['csv', 'pdf', 'xlsx'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    data-testid={`report-export-${fmt}`}
                    onClick={() => handleExport(fmt)}
                    disabled={exportingFormat !== null}
                    className="px-4 py-2 bg-[#20201f] text-[#d5c4ab] rounded-xl text-xs font-bold hover:text-[#e5e2e1] disabled:opacity-60"
                  >
                    {exportingFormat === fmt ? t('customer.reports.catalog.downloading') : t('customer.reports.catalog.downloadFormat', { format: fmt.toUpperCase() })}
                  </button>
                ))}
              </div>
            </div>

            {runError && (
              <ErrorState
                error={runError}
                onRetry={() => selectedReportId && runSelectedReport(selectedReportId, filterValues, page, sort)}
                testId="report-run-error"
              />
            )}

            {runResult && (
              <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-4">
                {Object.keys(runResult.aggregates).length > 0 && (
                  <div className="flex gap-4 flex-wrap text-xs font-mono text-[#d5c4ab]" data-testid="report-aggregates">
                    {Object.entries(runResult.aggregates).map(([k, v]) => (
                      <span key={k}>{k}: <strong className="text-[#e5e2e1]">{formatCell(v)}</strong></span>
                    ))}
                  </div>
                )}
                <div className="overflow-x-auto rounded-xl border border-[#353535]">
                  <table className="w-full text-left text-xs border-collapse" data-testid="report-preview-table">
                    <thead>
                      <tr className="bg-[#131313] border-b border-[#353535] text-[#d5c4ab] uppercase text-[10px] tracking-wider font-mono">
                        {selectedReport.columns.map((c) => (
                          <th key={c.key} className="py-3 px-3 cursor-pointer select-none" onClick={() => handleSortClick(c.key)}>
                            {c.header}{sort.sortBy === c.key ? (sort.sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#353535] font-mono">
                      {runResult.data.map((row, idx) => (
                        <tr key={idx} data-testid="report-row" className="hover:bg-[#282726]">
                          {selectedReport.columns.map((c) => (
                            <td key={c.key} className="py-2.5 px-3 text-[#e5e2e1]">{formatCell(row[c.key])}</td>
                          ))}
                        </tr>
                      ))}
                      {runResult.data.length === 0 && (
                        <tr><td colSpan={selectedReport.columns.length} className="py-6 text-center text-[#d5c4ab]">{t('customer.reports.catalog.noRecords')}</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-between text-xs text-[#d5c4ab]">
                  <span>{t('customer.reports.catalog.totalRecords', { count: runResult.pagination.totalCount })}</span>
                  <div className="flex items-center gap-2">
                    <button data-testid="report-page-prev" disabled={page <= 1} onClick={() => handlePageChange(page - 1)} className="px-3 py-1.5 bg-[#20201f] rounded-lg disabled:opacity-40">{t('customer.reports.catalog.previous')}</button>
                    <span>{t('customer.reports.catalog.pageInfo', { page: runResult.pagination.page, totalPages: Math.max(1, runResult.pagination.totalPages) })}</span>
                    <button data-testid="report-page-next" disabled={page >= runResult.pagination.totalPages} onClick={() => handlePageChange(page + 1)} className="px-3 py-1.5 bg-[#20201f] rounded-lg disabled:opacity-40">{t('customer.reports.catalog.next')}</button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
