import React from 'react';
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
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-surface-container-low border border-outline-variant/20 rounded-2xl p-6 max-w-2xl w-full space-y-4 max-h-[85vh] overflow-y-auto shadow-2xl" data-testid="bulk-modal">
        <div className="flex items-center justify-between border-b border-outline-variant/10 pb-4">
          <div>
            <h3 className="text-base font-black text-on-surface uppercase tracking-tight">Toplu Sayaç Girişi</h3>
            <p className="text-xs text-on-surface-variant mt-1">Excel'den kopyalayıp yapıştırın: her satır "PLAKA[TAB/VİRGÜL]DEĞER" (en fazla 50 araç).</p>
          </div>
          <button type="button" onClick={() => setIsBulkModalOpen(false)} aria-label="Kapat" className="text-on-surface-variant hover:text-on-surface hover:bg-surface-bright rounded-full cursor-pointer p-2 transition-colors">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <textarea
          data-testid="bulk-paste-textarea"
          value={bulkPasteText}
          onChange={(e) => { setBulkPasteText(e.target.value); setBulkResults(null); }}
          placeholder={'34 ABC 123\t45000\n34 DEF 456\t12800'}
          rows={8}
          className={monoInputClass}
        />

        {bulkPreview.length > 0 && !bulkResults && (
          <div data-testid="bulk-preview">
            <p className="text-[10px] font-bold font-mono text-on-surface-variant uppercase tracking-widest mb-2">{bulkPreview.length} satır ayrıştırıldı</p>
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
                <span>{r.ok ? (r.suspicious ? 'ONAYLI (şüpheli)' : 'OK') : (r.error === 'METER_READING_SUSPICIOUS' ? 'Şüpheli — tekil girişle onaylayın' : r.message || r.error)}</span>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-outline-variant/10">
          <button onClick={() => setIsBulkModalOpen(false)} className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer">
            Kapat
          </button>
          <button
            data-testid="bulk-save"
            onClick={handleBulkSave}
            disabled={bulkPreview.length === 0 || isBulkSaving}
            className="bg-primary-container text-on-primary-container hover:bg-primary font-black px-5 py-2.5 rounded-lg text-xs uppercase tracking-widest transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer disabled:opacity-50"
          >
            {isBulkSaving ? 'Kaydediliyor...' : `Topluca Kaydet (${bulkPreview.length})`}
          </button>
        </div>
      </div>
    </div>
  );
};
