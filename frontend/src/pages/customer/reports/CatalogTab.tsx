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
      <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-4 space-y-3 h-fit">
        <input
          type="text"
          value={catalogSearch}
          onChange={(e) => setCatalogSearch(e.target.value)}
          placeholder={t('customer.reports.catalog.searchPlaceholder')}
          data-testid="catalog-search"
          className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-3 outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
        />
        {isLoadingCatalog && <ListSkeleton rows={6} testId="catalog-skeleton" />}
        {catalogError && !isLoadingCatalog && <ErrorState error={catalogError} onRetry={loadCatalog} testId="catalog-error" />}
        {!isLoadingCatalog && !catalogError && (
          <div className="space-y-2 max-h-[600px] overflow-y-auto custom-scrollbar">
            {filteredCatalog.map((r) => (
              <button
                key={r.id}
                data-testid="catalog-report-card"
                data-report-id={r.id}
                onClick={() => selectReport(r.id)}
                className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                  selectedReportId === r.id
                    ? 'border-primary bg-surface-container-high'
                    : 'border-outline-variant/10 bg-surface-container-lowest/50 hover:bg-surface-container-high'
                }`}
              >
                <div className="text-xs font-bold text-on-surface">{r.title}</div>
                <div className="text-[10px] text-on-surface-variant mt-0.5 line-clamp-2">{r.description}</div>
              </button>
            ))}
            {filteredCatalog.length === 0 && <p className="text-xs text-on-surface-variant">{t('customer.reports.catalog.emptyCatalog')}</p>}
          </div>
        )}
      </div>

      <div className="lg:col-span-2 space-y-4">
        {!selectedReport && (
          <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-10 text-center text-xs text-on-surface-variant">
            {t('customer.reports.catalog.selectPrompt')}
          </div>
        )}

        {selectedReport && (
          <>
            <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-6 space-y-4">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-[0.2em]">{selectedReport.title}</h3>
              <form onSubmit={handleFilterSubmit} className="grid grid-cols-2 md:grid-cols-3 gap-3" data-testid="report-filter-form">
                {selectedReport.filters.map((f) => (
                  <div key={f.key}>
                    <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">{f.label}</label>
                    <input
                      type={f.type === 'dateFrom' || f.type === 'dateToExclusiveNextDay' ? 'date' : f.type === 'numberGte' || f.type === 'numberLte' ? 'number' : 'text'}
                      data-testid={`report-filter-${f.key}`}
                      value={filterValues[f.key] ?? ''}
                      onChange={(e) => setFilterValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      placeholder={f.type === 'in' ? t('customer.reports.catalog.filterPlaceholderIn') : f.type === 'ilike' ? t('customer.reports.catalog.filterPlaceholderContains') : undefined}
                      className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2.5 outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
                    />
                  </div>
                ))}
                <div className="flex items-end">
                  <button
                    type="submit"
                    data-testid="report-filter-apply"
                    disabled={isRunning}
                    className="px-5 py-2.5 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer disabled:opacity-60"
                  >
                    {isRunning ? t('customer.reports.catalog.loadingEllipsis') : t('customer.reports.catalog.filterButton')}
                  </button>
                </div>
              </form>

              <div className="flex flex-wrap gap-2 pt-3 border-t border-outline-variant/10">
                {(['csv', 'pdf', 'xlsx'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    data-testid={`report-export-${fmt}`}
                    onClick={() => handleExport(fmt)}
                    disabled={exportingFormat !== null}
                    className="px-4 py-2 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/10 text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-60"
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
              <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-6 space-y-4">
                {Object.keys(runResult.aggregates).length > 0 && (
                  <div className="flex gap-4 flex-wrap text-xs font-mono text-on-surface-variant" data-testid="report-aggregates">
                    {Object.entries(runResult.aggregates).map(([k, v]) => (
                      <span key={k}>{k}: <strong className="text-primary">{formatCell(v)}</strong></span>
                    ))}
                  </div>
                )}
                <div className="bg-surface-container-lowest overflow-x-auto rounded-lg border border-outline-variant/10">
                  <table className="w-full text-left text-xs border-collapse" data-testid="report-preview-table">
                    <thead>
                      <tr className="bg-surface-container-high/30 border-b border-outline-variant/10 text-on-surface-variant uppercase text-[10px] font-bold tracking-widest">
                        {selectedReport.columns.map((c) => (
                          <th key={c.key} className="py-3 px-3 cursor-pointer select-none hover:text-on-surface" onClick={() => handleSortClick(c.key)}>
                            {c.header}{sort.sortBy === c.key ? (sort.sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/10 font-mono">
                      {runResult.data.map((row, idx) => (
                        <tr key={idx} data-testid="report-row" className="hover:bg-surface-container-low transition-colors">
                          {selectedReport.columns.map((c) => (
                            <td key={c.key} className="py-2.5 px-3 text-on-surface">{formatCell(row[c.key])}</td>
                          ))}
                        </tr>
                      ))}
                      {runResult.data.length === 0 && (
                        <tr><td colSpan={selectedReport.columns.length} className="py-6 text-center text-on-surface-variant">{t('customer.reports.catalog.noRecords')}</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-between text-xs text-on-surface-variant">
                  <span>{t('customer.reports.catalog.totalRecords', { count: runResult.pagination.totalCount })}</span>
                  <div className="flex items-center gap-2">
                    <button
                      data-testid="report-page-prev"
                      disabled={page <= 1}
                      onClick={() => handlePageChange(page - 1)}
                      className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                    >
                      {t('customer.reports.catalog.previous')}
                    </button>
                    <span>{t('customer.reports.catalog.pageInfo', { page: runResult.pagination.page, totalPages: Math.max(1, runResult.pagination.totalPages) })}</span>
                    <button
                      data-testid="report-page-next"
                      disabled={page >= runResult.pagination.totalPages}
                      onClick={() => handlePageChange(page + 1)}
                      className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                    >
                      {t('customer.reports.catalog.next')}
                    </button>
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
