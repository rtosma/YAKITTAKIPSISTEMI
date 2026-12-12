import React from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorState } from '../../../components/ui/ErrorState';
import { ListSkeleton } from '../../../components/ui/ListSkeleton';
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
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5" data-testid="catalog-panel">
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-4 space-y-3 h-fit">
        <input
          type="text"
          value={catalogSearch}
          onChange={(e) => setCatalogSearch(e.target.value)}
          placeholder={t('customer.reports.catalog.searchPlaceholder')}
          data-testid="catalog-search"
          className="w-full bg-white border border-slate-200 text-on-surface text-xs rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
        />
        {isLoadingCatalog && <ListSkeleton rows={6} testId="catalog-skeleton" />}
        {catalogError && !isLoadingCatalog && <ErrorState error={catalogError} onRetry={loadCatalog} testId="catalog-error" />}
        {!isLoadingCatalog && !catalogError && (
          <div className="space-y-1.5 max-h-[600px] overflow-y-auto custom-scrollbar">
            {filteredCatalog.map((r) => (
              <button
                key={r.id}
                data-testid="catalog-report-card"
                data-report-id={r.id}
                onClick={() => selectReport(r.id)}
                className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                  selectedReportId === r.id
                    ? 'border-primary/30 bg-primary/8'
                    : 'border-slate-200/70 bg-white hover:bg-slate-50'
                }`}
              >
                <div className={`text-xs font-semibold ${selectedReportId === r.id ? 'text-primary' : 'text-on-surface'}`}>{r.title}</div>
                <div className="text-[11px] text-on-surface-variant mt-0.5 line-clamp-2">{r.description}</div>
              </button>
            ))}
            {filteredCatalog.length === 0 && <p className="text-xs text-on-surface-variant">{t('customer.reports.catalog.emptyCatalog')}</p>}
          </div>
        )}
      </div>

      <div className="lg:col-span-2 space-y-4">
        {!selectedReport && (
          <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-10 text-center text-xs text-on-surface-variant">
            {t('customer.reports.catalog.selectPrompt')}
          </div>
        )}

        {selectedReport && (
          <>
            <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-semibold text-on-surface">{selectedReport.title}</h3>
              <form onSubmit={handleFilterSubmit} className="grid grid-cols-2 md:grid-cols-3 gap-3" data-testid="report-filter-form">
                {selectedReport.filters.map((f) => (
                  <div key={f.key}>
                    <label className="text-xs font-medium text-on-surface-variant block mb-1">{f.label}</label>
                    <input
                      type={f.type === 'dateFrom' || f.type === 'dateToExclusiveNextDay' ? 'date' : f.type === 'numberGte' || f.type === 'numberLte' ? 'number' : 'text'}
                      data-testid={`report-filter-${f.key}`}
                      value={filterValues[f.key] ?? ''}
                      onChange={(e) => setFilterValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      placeholder={f.type === 'in' ? t('customer.reports.catalog.filterPlaceholderIn') : f.type === 'ilike' ? t('customer.reports.catalog.filterPlaceholderContains') : undefined}
                      className="w-full bg-white border border-slate-200 text-on-surface text-xs rounded-lg px-2.5 py-2 outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
                    />
                  </div>
                ))}
                <div className="flex items-end">
                  <button
                    type="submit"
                    data-testid="report-filter-apply"
                    disabled={isRunning}
                    className="px-4 py-2 bg-primary text-on-primary-container hover:bg-primary-container rounded-lg text-xs font-medium transition-colors shadow-xs cursor-pointer disabled:opacity-60"
                  >
                    {isRunning ? t('customer.reports.catalog.loadingEllipsis') : t('customer.reports.catalog.filterButton')}
                  </button>
                </div>
              </form>

              <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-100">
                {(['csv', 'pdf', 'xlsx'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    data-testid={`report-export-${fmt}`}
                    onClick={() => handleExport(fmt)}
                    disabled={exportingFormat !== null}
                    className="px-3.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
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
              <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5 space-y-4">
                {Object.keys(runResult.aggregates).length > 0 && (
                  <div className="flex gap-4 flex-wrap text-xs font-mono text-on-surface-variant" data-testid="report-aggregates">
                    {Object.entries(runResult.aggregates).map(([k, v]) => (
                      <span key={k}>{k}: <strong className="text-primary">{formatCell(v)}</strong></span>
                    ))}
                  </div>
                )}
                <div className="bg-white overflow-x-auto rounded-lg border border-slate-200/80">
                  <table className="w-full text-left text-xs border-collapse" data-testid="report-preview-table">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-100 text-on-surface-variant text-xs font-medium">
                        {selectedReport.columns.map((c) => (
                          <th key={c.key} className="py-2.5 px-3 font-medium cursor-pointer select-none hover:text-on-surface" onClick={() => handleSortClick(c.key)}>
                            {c.header}{sort.sortBy === c.key ? (sort.sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {runResult.data.map((row, idx) => (
                        <tr key={idx} data-testid="report-row" className="hover:bg-slate-50/70 transition-colors">
                          {selectedReport.columns.map((c) => (
                            <td key={c.key} className="py-2.5 px-3 text-on-surface">{formatCell(row[c.key])}</td>
                          ))}
                        </tr>
                      ))}
                      {runResult.data.length === 0 && (
                        <tr><td colSpan={selectedReport.columns.length} className="py-6 text-center text-on-surface-variant font-sans">{t('customer.reports.catalog.noRecords')}</td></tr>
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
                      className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                    >
                      {t('customer.reports.catalog.previous')}
                    </button>
                    <span className="font-mono tabular-nums">{t('customer.reports.catalog.pageInfo', { page: runResult.pagination.page, totalPages: Math.max(1, runResult.pagination.totalPages) })}</span>
                    <button
                      data-testid="report-page-next"
                      disabled={page >= runResult.pagination.totalPages}
                      onClick={() => handlePageChange(page + 1)}
                      className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface rounded-lg transition-colors cursor-pointer disabled:opacity-40"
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
