import React from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Droplets, FileText } from 'lucide-react';
import { formatLiters } from '../../../utils/format';

interface TransactionsHeaderProps {
  totalFilteredLiters: number;
  handleExportExcel: () => Promise<void>;
  isExportingFormat: 'csv' | 'pdf' | 'xlsx';
  totalCount: number;
  handleExportReport: (format: 'csv' | 'pdf') => Promise<void>;
}

export const TransactionsHeader: React.FC<TransactionsHeaderProps> = ({ totalFilteredLiters, handleExportExcel, isExportingFormat, totalCount, handleExportReport }) => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
      <div>
        <span className="text-[10px] font-black text-primary uppercase tracking-[0.2em] block mb-1">
          {t('customer.transactions.header.eyebrow')}
        </span>
        <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase">
          {t('customer.transactions.header.title')}
        </h1>
        <div className="flex items-center gap-3">
          <div className="h-1 w-12 bg-primary-container" />
          <p className="text-xs font-medium text-on-surface-variant">
            {t('customer.transactions.header.subtitle')}
          </p>
        </div>
      </div>

      {/* Liters Total & Excel Export Button */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="bg-surface-container-low border-l-4 border-primary px-4 py-2.5 rounded-r-lg flex items-center gap-3 shadow-sm">
          <Droplets className="w-5 h-5 text-primary shrink-0" />
          <div>
            <span className="text-[10px] text-on-surface-variant font-black uppercase tracking-[0.2em] block">{t('customer.transactions.header.filteredTotalVolume')}</span>
            <span className="text-lg font-black font-mono text-on-surface">
              {formatLiters(totalFilteredLiters)}
            </span>
          </div>
        </div>

        {/* Section 6.3 Export Buttons — Excel (zaten var, dokunulmadı) + FE-812: YENİ CSV/PDF */}
        <div className="flex items-center gap-2">
          <button
            data-testid="export-excel"
            onClick={handleExportExcel}
            disabled={isExportingFormat !== null || totalCount === 0}
            className="bg-primary-container text-on-primary-container hover:bg-primary font-black px-5 py-3 rounded-lg text-xs uppercase tracking-widest flex items-center gap-2 transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer disabled:opacity-50"
          >
            {isExportingFormat === 'xlsx' ? (
              <>
                <span className="w-4 h-4 border-2 border-on-primary-container border-t-transparent rounded-full animate-spin" />
                <span>{t('customer.transactions.header.preparing')}</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>{t('customer.transactions.header.exportExcel')}</span>
              </>
            )}
          </button>
          <button
            data-testid="export-csv"
            onClick={() => handleExportReport('csv')}
            disabled={isExportingFormat !== null || totalCount === 0}
            className="px-4 py-3 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface font-bold rounded-lg text-xs uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
          >
            {isExportingFormat === 'csv' ? (
              <span className="w-4 h-4 border-2 border-on-surface border-t-transparent rounded-full animate-spin" />
            ) : (
              <FileText className="w-4 h-4" />
            )}
            <span>{t('customer.transactions.header.exportCsv')}</span>
          </button>
          <button
            data-testid="export-pdf"
            onClick={() => handleExportReport('pdf')}
            disabled={isExportingFormat !== null || totalCount === 0}
            className="px-4 py-3 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface font-bold rounded-lg text-xs uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
          >
            {isExportingFormat === 'pdf' ? (
              <span className="w-4 h-4 border-2 border-on-surface border-t-transparent rounded-full animate-spin" />
            ) : (
              <FileText className="w-4 h-4" />
            )}
            <span>{t('customer.transactions.header.exportPdf')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
