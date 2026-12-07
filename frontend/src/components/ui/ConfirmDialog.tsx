import React, { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  title: ReactNode;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  confirmTestId?: string;
  /** Açıklamanın altındaki ek uyarı kutusu. */
  warning?: ReactNode;
  children: ReactNode;
}

/** Geri dönüşü önemli işlemler (silme, pasife alma) için onay penceresi (Tektonik Komuta teması). */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ title, confirmLabel, onCancel, onConfirm, confirmTestId, warning, children }) => {
  const { t } = useTranslation();
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="relative w-full max-w-md bg-surface-container-low border border-outline-variant/20 rounded-2xl shadow-2xl p-6 overflow-hidden">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 bg-red-500/10 rounded-full flex items-center justify-center shrink-0">
            <AlertTriangle className="w-6 h-6 text-red-500" />
          </div>
          <div className="flex-1 space-y-2">
            <h3 className="text-lg font-black text-on-surface uppercase tracking-tight">{title}</h3>
            <p className="text-sm text-on-surface-variant font-medium leading-relaxed">{children}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t('common.close')}
            className="p-1 hover:bg-surface-container-high rounded-lg transition-colors text-on-surface-variant cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {warning && (
          <div className="mt-4 p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg text-xs text-amber-700 font-medium text-left">
            {warning}
          </div>
        )}

        <div className="mt-8 flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 px-4 py-2.5 bg-surface-container-high text-on-surface text-xs font-bold rounded-lg hover:bg-surface-bright transition-all uppercase tracking-wider cursor-pointer"
          >
            {t('components.confirmDialog.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            data-testid={confirmTestId}
            className="flex-1 px-4 py-2.5 bg-red-500 text-white text-xs font-bold rounded-lg hover:bg-red-600 transition-all uppercase tracking-wider shadow-lg shadow-red-500/20 cursor-pointer"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
