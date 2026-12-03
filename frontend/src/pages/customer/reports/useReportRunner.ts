import React, { useCallback, useMemo, useState } from 'react';
import { ShowToast } from '../../../context/appContextTypes';
import { fetchReport, reportExportEndpoint } from '../../../hooks/useReports';
import { t } from '../../../i18n';
import { ReportCatalogEntry, ReportRunResult } from '../../../types';
import { downloadAuthenticatedFile } from '../../../utils/api';

interface UseReportRunnerDeps {
  catalogById: Map<string, ReportCatalogEntry>;
  showToast: ShowToast;
  catalog: ReportCatalogEntry[];
}

/** Rapor kataloğu: seçim, filtre, sıralama, sayfalama ve dışa aktarma. */
export function useReportRunner({ catalogById, showToast, catalog }: UseReportRunnerDeps) {
  // ── Rapor çalıştırma (katalog sekmesi) ──
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const selectedReport = selectedReportId ? catalogById.get(selectedReportId) : undefined;
  const [catalogSearch, setCatalogSearch] = useState('');
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [runResult, setRunResult] = useState<ReportRunResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [runError, setRunError] = useState<unknown>(null);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ sortBy?: string; sortDir?: 'asc' | 'desc' }>({});
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);

  const runSelectedReport = useCallback((reportId: string, filters: Record<string, string>, pageArg: number, sortArg: typeof sort) => {
    setIsRunning(true);
    setRunError(null);
    fetchReport(reportId, { page: pageArg, pageSize: 20, sortBy: sortArg.sortBy, sortDir: sortArg.sortDir, filters })
      .then(setRunResult)
      .catch((err) => { setRunResult(null); setRunError(err); })
      .finally(() => setIsRunning(false));
  }, []);

  const selectReport = (reportId: string, prefillFilters: Record<string, string> = {}) => {
    setSelectedReportId(reportId);
    setFilterValues(prefillFilters);
    setPage(1);
    setSort({});
    setRunResult(null);
    runSelectedReport(reportId, prefillFilters, 1, {});
  };

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReportId) return;
    setPage(1);
    runSelectedReport(selectedReportId, filterValues, 1, sort);
  };

  const handleSortClick = (columnKey: string) => {
    if (!selectedReportId) return;
    const nextDir: 'asc' | 'desc' = sort.sortBy === columnKey && sort.sortDir === 'asc' ? 'desc' : 'asc';
    const nextSort = { sortBy: columnKey, sortDir: nextDir };
    setSort(nextSort);
    runSelectedReport(selectedReportId, filterValues, page, nextSort);
  };

  const handlePageChange = (nextPage: number) => {
    if (!selectedReportId) return;
    setPage(nextPage);
    runSelectedReport(selectedReportId, filterValues, nextPage, sort);
  };

  const handleExport = async (format: 'csv' | 'pdf' | 'xlsx') => {
    if (!selectedReportId || !selectedReport) return;
    setExportingFormat(format);
    try {
      const endpoint = reportExportEndpoint(selectedReportId, format, filterValues);
      await downloadAuthenticatedFile(endpoint, `${selectedReport.id}-${new Date().toISOString().slice(0, 10)}.${format}`);
      showToast(t('customer.reports.runner.exportSuccess', { format: format.toUpperCase() }), 'success');
    } catch (err: any) {
      showToast(err.message || t('customer.reports.runner.exportError'), 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLocaleLowerCase('tr-TR');
    if (!q) return catalog;
    return catalog.filter((r) => r.title.toLocaleLowerCase('tr-TR').includes(q) || r.description.toLocaleLowerCase('tr-TR').includes(q));
  }, [catalog, catalogSearch]);

  return {
    selectedReportId,
    selectedReport,
    catalogSearch,
    setCatalogSearch,
    filterValues,
    setFilterValues,
    runResult,
    isRunning,
    runError,
    page,
    sort,
    exportingFormat,
    runSelectedReport,
    selectReport,
    handleFilterSubmit,
    handleSortClick,
    handlePageChange,
    handleExport,
    filteredCatalog
  };
}

export type UseReportRunnerState = ReturnType<typeof useReportRunner>;
