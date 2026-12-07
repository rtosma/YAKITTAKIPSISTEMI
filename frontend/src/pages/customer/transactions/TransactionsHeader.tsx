import React, { Dispatch, SetStateAction, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlignJustify, Columns3, Download, FileText, FilterX, List } from 'lucide-react';
import { formatLiters } from '../../../utils/format';

export interface TransactionVisibleCols {
  tank: boolean;
  flowRate: boolean;
  type: boolean;
}

interface TransactionsHeaderProps {
  totalFilteredLiters: number;
  handleExportExcel: () => Promise<void>;
  isExportingFormat: 'csv' | 'pdf' | 'xlsx' | null;
  totalCount: number;
  isFetching: boolean;
  handleExportReport: (format: 'csv' | 'pdf') => Promise<void>;
  isCompactDensity: boolean;
  setIsCompactDensity: Dispatch<SetStateAction<boolean>>;
  visibleCols: TransactionVisibleCols;
  toggleCol: (key: keyof TransactionVisibleCols) => void;
  handleClearFilters: () => void;
}

export const TransactionsHeader: React.FC<TransactionsHeaderProps> = ({
  totalFilteredLiters,
  handleExportExcel,
  isExportingFormat,
  totalCount,
  isFetching,
  handleExportReport,
  isCompactDensity,
  setIsCompactDensity,
  visibleCols,
  toggleCol,
  handleClearFilters,
}) => {
  const { t } = useTranslation();
  const [colsOpen, setColsOpen] = useState(false);

  return (
    <div className="bg-surface-container-low border border-outline-variant/15 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <h1 className="text-base font-black text-on-surface uppercase tracking-tight">
          {t('layout.nav.transactions')}
        </h1>
        <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-md bg-surface-container text-on-surface-variant border border-outline-variant/15 inline-flex items-center gap-2">
          <span>
            {t('common.counts.refuel', { count: totalCount })} · <strong className="text-primary">{formatLiters(totalFilteredLiters)}</strong>
          </span>
          {isFetching && (
            <span className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" title={t('customer.transactions.filters.updating')} />
          )}
        </span>
      </div>

      {/* Tek Satır Araç Çubuğu (12.2 Rapor Ekranı stili) */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="relative">
          <button
            type="button"
            onClick={() => setColsOpen((v) => !v)}
            className="px-2.5 py-1.5 bg-surface-container hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Columns3 className="w-3.5 h-3.5" />
            <span>{t('common.columns')}</span>
          </button>
          {colsOpen && (
            <div className="absolute right-0 mt-1 w-44 bg-surface-container-low border border-outline-variant/20 rounded-lg shadow-lg p-2 z-20 space-y-1 text-xs">
              {([
                ['tank', t('customer.transactions.table.colTank')],
                ['flowRate', t('customer.transactions.table.colFlowRate')],
                ['type', t('customer.transactions.table.colType')],
              ] as const).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-surface-container cursor-pointer text-on-surface">
                  <input
                    type="checkbox"
                    checked={visibleCols[key]}
                    onChange={() => toggleCol(key)}
                    className="accent-primary-container rounded cursor-pointer"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="density-toggle"
          onClick={() => setIsCompactDensity((prev) => !prev)}
          className="px-2.5 py-1.5 bg-surface-container hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          title={t('customer.transactions.filters.toggleDensityTitle')}
        >
          {isCompactDensity ? <AlignJustify className="w-3.5 h-3.5" /> : <List className="w-3.5 h-3.5" />}
          <span className="hidden sm:inline">
            {isCompactDensity ? t('customer.transactions.density.compactShort') : t('customer.transactions.density.comfortableShort')}
          </span>
        </button>

        <button
          type="button"
          onClick={handleClearFilters}
          className="px-2.5 py-1.5 bg-surface-container hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          title={t('customer.transactions.filters.clearFilters')}
        >
          <FilterX className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t('common.clear')}</span>
        </button>

        <div className="h-5 w-px bg-outline-variant/20 mx-0.5 hidden sm:block" />

        <button
          type="button"
          data-testid="export-excel"
          onClick={handleExportExcel}
          disabled={isExportingFormat !== null || totalCount === 0}
          className="bg-primary-container text-on-primary-container hover:bg-primary font-bold px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
        >
          {isExportingFormat === 'xlsx' ? (
            <span className="w-3.5 h-3.5 border-2 border-on-primary-container border-t-transparent rounded-full animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
          <span>{t('customer.transactions.header.exportExcel')}</span>
        </button>

        <button
          type="button"
          data-testid="export-csv"
          onClick={() => handleExportReport('csv')}
          disabled={isExportingFormat !== null || totalCount === 0}
          className="px-2.5 py-1.5 bg-surface-container hover:bg-surface-bright border border-outline-variant/20 text-on-surface font-semibold rounded-lg text-xs flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
        >
          {isExportingFormat === 'csv' ? (
            <span className="w-3.5 h-3.5 border-2 border-on-surface border-t-transparent rounded-full animate-spin" />
          ) : (
            <FileText className="w-3.5 h-3.5" />
          )}
          <span>{t('customer.transactions.header.exportCsv')}</span>
        </button>

        <button
          type="button"
          data-testid="export-pdf"
          onClick={() => handleExportReport('pdf')}
          disabled={isExportingFormat !== null || totalCount === 0}
          className="px-2.5 py-1.5 bg-surface-container hover:bg-surface-bright border border-outline-variant/20 text-on-surface font-semibold rounded-lg text-xs flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
        >
          {isExportingFormat === 'pdf' ? (
            <span className="w-3.5 h-3.5 border-2 border-on-surface border-t-transparent rounded-full animate-spin" />
          ) : (
            <FileText className="w-3.5 h-3.5" />
          )}
          <span>{t('customer.transactions.header.exportPdf')}</span>
        </button>
      </div>
    </div>
  );
};
