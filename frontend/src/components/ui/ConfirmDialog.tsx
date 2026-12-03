import React, { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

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

/** Geri dönüşü önemli işlemler (silme, pasife alma) için onay penceresi. */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ title, confirmLabel, onCancel, onConfirm, confirmTestId, warning, children }) => {
  const { t } = useTranslation();
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#1c1b1b] border border-[#514532]/30 rounded-xl p-6 max-w-sm w-full space-y-4 text-center">
        <div className="w-12 h-12 bg-[#93000a]/20 border border-[#93000a] text-[#ffb4ab] rounded-full flex items-center justify-center mx-auto">
          <span className="material-symbols-outlined text-2xl">warning</span>
        </div>

        <h3 className="text-base font-bold text-[#e5e2e1]">{title}</h3>
        <p className="text-xs text-[#d5c4ab]">{children}</p>

        {warning && (
          <div className="p-2.5 bg-[#514532]/20 border border-[#ffdca1]/30 rounded text-[11px] text-[#ffdca1] text-left">{warning}</div>
        )}

        <div className="pt-4 flex items-center justify-center space-x-3">
          <button onClick={onCancel} className="px-4 py-2 bg-[#20201f] text-[#d5c4ab] rounded-md text-xs font-bold">
            {t('components.confirmDialog.cancel')}
          </button>
          <button
            onClick={onConfirm}
            data-testid={confirmTestId}
            className="px-5 py-2 bg-[#93000a] hover:bg-[#b5000d] text-[#ffdad6] rounded-md text-xs font-black"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
