import React from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { monoInputClass } from '../../../components/ui/form';
import { UseBulkMeterEntryState } from './useBulkMeterEntry';

type BulkMeterEntryModalProps = UseBulkMeterEntryState;

export const BulkMeterEntryModal: React.FC<BulkMeterEntryModalProps> = ({
  setIsBulkModalOpen,
  bulkPasteText,
  setBulkPasteText,
  setBulkResults,
  bulkPreview,
  bulkResults,
  handleBulkSave,
  isBulkSaving
}) => {
  const { t } = useTranslation();
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-surface-container-low border border-outline-variant/20 rounded-2xl p-6 max-w-2xl w-full space-y-4 max-h-[85vh] overflow-y-auto shadow-2xl" data-testid="bulk-modal">
        <div className="flex items-center justify-between border-b border-outline-variant/10 pb-4">
          <div>
            <h3 className="text-base font-black text-on-surface uppercase tracking-tight">{t('customer.meterReadings.bulkModal.title')}</h3>
            <p className="text-xs text-on-surface-variant mt-1">{t('customer.meterReadings.bulkModal.subtitle')}</p>
          </div>
          <button type="button" onClick={() => setIsBulkModalOpen(false)} aria-label={t('common.close')} className="text-on-surface-variant hover:text-on-surface hover:bg-surface-bright rounded-full cursor-pointer p-2 transition-colors">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <textarea
          data-testid="bulk-paste-textarea"
          value={bulkPasteText}
          onChange={(e) => { setBulkPasteText(e.target.value); setBulkResults(null); }}
          placeholder={t('customer.meterReadings.bulkModal.placeholder')}
          rows={8}
          className={monoInputClass}
        />

        {bulkPreview.length > 0 && !bulkResults && (
          <div data-testid="bulk-preview">
            <p className="text-[10px] font-bold font-mono text-on-surface-variant uppercase tracking-widest mb-2">{t('customer.meterReadings.bulkModal.parsedRows', { count: bulkPreview.length })}</p>
            <div className="max-h-40 overflow-y-auto space-y-1 custom-scrollbar">
              {bulkPreview.map((item, i) => (
                <div key={i} className="text-xs text-on-surface font-mono flex justify-between bg-surface-container-lowest border border-outline-variant/10 px-3 py-1.5 rounded-lg">
                  <span>{item.vehiclePlate}</span>
                  <span>{item.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {bulkResults && (
          <div data-testid="bulk-results" className="space-y-1">
            {bulkResults.map((r, i) => (
              <div
                key={i}
                data-testid="bulk-result-row"
                data-ok={r.ok}
                className={`text-xs font-mono flex justify-between px-3 py-1.5 rounded-lg border ${r.ok ? 'bg-green-500/10 text-emerald-700 border-green-500/20' : 'bg-red-500/10 text-red-600 border-red-500/20'}`}
              >
                <span>{r.vehiclePlate}</span>
                <span>{r.ok ? (r.suspicious ? t('customer.meterReadings.bulkModal.statusApprovedSuspicious') : t('customer.meterReadings.bulkModal.statusOk')) : (r.error === 'METER_READING_SUSPICIOUS' ? t('customer.meterReadings.bulkModal.statusSuspiciousHint') : r.message || r.error)}</span>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-outline-variant/10">
          <button onClick={() => setIsBulkModalOpen(false)} className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer">
            {t('common.close')}
          </button>
          <button
            data-testid="bulk-save"
            onClick={handleBulkSave}
            disabled={bulkPreview.length === 0 || isBulkSaving}
            className="bg-primary-container text-on-primary-container hover:bg-primary font-black px-5 py-2.5 rounded-lg text-xs uppercase tracking-widest transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer disabled:opacity-50"
          >
            {isBulkSaving ? t('common.saving') : t('customer.meterReadings.bulkModal.saveAll', { count: bulkPreview.length })}
          </button>
        </div>
      </div>
    </div>
  );
};
