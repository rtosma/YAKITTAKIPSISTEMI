import React, { ReactNode } from 'react';

interface ModalProps {
  icon: string;
  title: ReactNode;
  onClose: () => void;
  /** Kartın genişliği ve dikey aralığı. */
  sizeClass?: string;
  testId?: string;
  children: ReactNode;
}

/** Panelin standart modal çerçevesi: karartma + kart + başlık satırı (simge, ad, kapat). */
export const Modal: React.FC<ModalProps> = ({ icon, title, onClose, sizeClass = 'max-w-md w-full space-y-6', testId, children }) => (
  <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
    <div className={`bg-[#1c1b1b] border border-[#514532]/30 rounded-xl p-6 ${sizeClass}`} data-testid={testId}>
      <div className="flex items-center justify-between border-b border-[#514532]/20 pb-4">
        <h3 className="text-base font-bold text-[#e5e2e1] uppercase flex items-center space-x-2">
          <span className="material-symbols-outlined text-[#ffdca1]">{icon}</span>
          <span>{title}</span>
        </h3>
        <button onClick={onClose} className="text-[#d5c4ab] hover:text-[#e5e2e1]">
          <span className="material-symbols-outlined text-lg">close</span>
        </button>
      </div>
      {children}
    </div>
  </div>
);
