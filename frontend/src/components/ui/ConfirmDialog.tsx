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
    <div role="dialog" aria-modal="true" data-lenis-prevent="" className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="relative w-full max-w-md bg-surface-container-low border border-slate-200 rounded-2xl shadow-xl p-6 overflow-hidden">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 bg-red-50 rounded-full flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-red-600" />
          </div>
          <div className="flex-1 space-y-1.5">
            <h3 className="text-base font-semibold text-on-surface tracking-tight">{title}</h3>
            <p className="text-sm text-on-surface-variant leading-relaxed">{children}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t('common.close')}
            className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors text-on-surface-variant cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {warning && (
          <div className="mt-4 p-3 bg-amber-50 border border-amber-200/80 rounded-lg text-xs text-amber-800 font-medium text-left">
            {warning}
          </div>
        )}

        <div className="mt-6 flex gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 px-4 py-2 bg-slate-100 text-on-surface text-xs font-medium rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
          >
            {t('components.confirmDialog.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            data-testid={confirmTestId}
            className="flex-1 px-4 py-2 bg-red-600 text-white text-xs font-medium rounded-lg hover:bg-red-700 transition-colors cursor-pointer"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
