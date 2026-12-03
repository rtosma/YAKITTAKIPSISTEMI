import React from 'react';
import { useTranslation } from 'react-i18next';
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
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#1c1b1b] border border-[#514532]/30 rounded-xl p-6 max-w-2xl w-full space-y-4 max-h-[85vh] overflow-y-auto" data-testid="bulk-modal">
        <div className="flex items-center justify-between border-b border-[#514532]/20 pb-4">
          <div>
            <h3 className="text-base font-bold text-[#e5e2e1] uppercase">{t('customer.meterReadings.bulkModal.title')}</h3>
            <p className="text-xs text-[#d5c4ab] mt-1">{t('customer.meterReadings.bulkModal.subtitle')}</p>
          </div>
          <button type="button" onClick={() => setIsBulkModalOpen(false)} aria-label={t('common.close')} className="text-[#d5c4ab] hover:text-[#e5e2e1] cursor-pointer p-2.5 -m-2.5">
            <span className="material-symbols-outlined text-lg" aria-hidden="true">close</span>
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
            <p className="text-[10px] font-mono text-[#d5c4ab] uppercase mb-2">{t('customer.meterReadings.bulkModal.parsedRows', { count: bulkPreview.length })}</p>
            <div className="max-h-40 overflow-y-auto space-y-1">
              {bulkPreview.map((item, i) => (
                <div key={i} className="text-xs text-[#e5e2e1] font-mono flex justify-between bg-[#0e0e0e] px-3 py-1.5 rounded">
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
                className={`text-xs font-mono flex justify-between px-3 py-1.5 rounded ${r.ok ? 'bg-[#a1e8a2]/10 text-[#a1e8a2]' : 'bg-[#ffb4ab]/10 text-[#ffb4ab]'}`}
              >
                <span>{r.vehiclePlate}</span>
                <span>{r.ok ? (r.suspicious ? t('customer.meterReadings.bulkModal.statusApprovedSuspicious') : t('customer.meterReadings.bulkModal.statusOk')) : (r.error === 'METER_READING_SUSPICIOUS' ? t('customer.meterReadings.bulkModal.statusSuspiciousHint') : r.message || r.error)}</span>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-end space-x-3 pt-2 border-t border-[#514532]/20">
          <button onClick={() => setIsBulkModalOpen(false)} className="px-4 py-2 bg-[#20201f] text-[#d5c4ab] rounded-md text-xs font-bold cursor-pointer">
            {t('common.close')}
          </button>
          <button
            data-testid="bulk-save"
            onClick={handleBulkSave}
            disabled={bulkPreview.length === 0 || isBulkSaving}
            className="px-5 py-2 bg-gradient-to-r from-[#ffb800] to-[#ff8a00] disabled:opacity-50 text-[#412d00] rounded-md text-xs font-black cursor-pointer transition-all"
          >
            {isBulkSaving ? t('common.saving') : t('customer.meterReadings.bulkModal.saveAll', { count: bulkPreview.length })}
          </button>
        </div>
      </div>
    </div>
  );
};
