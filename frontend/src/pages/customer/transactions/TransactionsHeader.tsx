import React from 'react';
import { useTranslation } from 'react-i18next';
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
    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 bg-[#1c1b1b] border border-[#514532]/25 p-6 rounded-xl">
      <div className="space-y-1">
        <span className="text-xs font-mono font-bold text-[#ffdca1] uppercase tracking-widest block">
          {t('customer.transactions.header.eyebrow')}
        </span>
        <h1 className="text-2xl font-black text-[#e5e2e1] uppercase tracking-tight">
          {t('customer.transactions.header.title')}
        </h1>
        <p className="text-xs text-[#d5c4ab]">
          {t('customer.transactions.header.subtitle')}
        </p>
      </div>

      {/* Liters Total & Excel Export Button */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="bg-[#0e0e0e] border border-[#514532]/30 px-4 py-2.5 rounded-md flex items-center space-x-3">
          <span className="material-symbols-outlined text-[#ffdca1] text-xl">water_drop</span>
          <div>
            <span className="text-[10px] text-[#d5c4ab] font-mono block">{t('customer.transactions.header.filteredTotalVolume')}</span>
            <span className="text-lg font-black font-mono text-[#e5e2e1]">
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
            className="px-5 py-3 bg-gradient-to-r from-[#ffb800] to-[#ff8a00] hover:from-[#ffdca1] hover:to-[#ffb77f] text-[#412d00] font-black rounded-md text-xs flex items-center space-x-2 transition-all cursor-pointer shadow-sm disabled:opacity-50"
          >
            {isExportingFormat === 'xlsx' ? (
              <>
                <span className="w-4 h-4 border-2 border-[#412d00] border-t-transparent rounded-full animate-spin" />
                <span>{t('customer.transactions.header.preparing')}</span>
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-base">download</span>
                <span>{t('customer.transactions.header.exportExcel')}</span>
              </>
            )}
          </button>
          <button
            data-testid="export-csv"
            onClick={() => handleExportReport('csv')}
            disabled={isExportingFormat !== null || totalCount === 0}
            className="px-4 py-3 bg-[#20201f] hover:bg-[#2a2a2a] border border-[#514532]/30 text-[#e5e2e1] font-bold rounded-md text-xs flex items-center space-x-2 transition-all cursor-pointer disabled:opacity-50"
          >
            {isExportingFormat === 'csv' ? (
              <span className="w-4 h-4 border-2 border-[#e5e2e1] border-t-transparent rounded-full animate-spin" />
            ) : (
              <span className="material-symbols-outlined text-base">description</span>
            )}
            <span>{t('customer.transactions.header.exportCsv')}</span>
          </button>
          <button
            data-testid="export-pdf"
            onClick={() => handleExportReport('pdf')}
            disabled={isExportingFormat !== null || totalCount === 0}
            className="px-4 py-3 bg-[#20201f] hover:bg-[#2a2a2a] border border-[#514532]/30 text-[#e5e2e1] font-bold rounded-md text-xs flex items-center space-x-2 transition-all cursor-pointer disabled:opacity-50"
          >
            {isExportingFormat === 'pdf' ? (
              <span className="w-4 h-4 border-2 border-[#e5e2e1] border-t-transparent rounded-full animate-spin" />
            ) : (
              <span className="material-symbols-outlined text-base">picture_as_pdf</span>
            )}
            <span>{t('customer.transactions.header.exportPdf')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
