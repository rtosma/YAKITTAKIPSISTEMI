import React, { ReactNode, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { gsap, useGSAP, prefersReducedMotion, isJsdomEnv } from '../../utils/gsap';
import {
  BadgeCheck,
  Building2,
  Database,
  Edit2,
  Layers,
  QrCode,
  Radio,
  Truck,
  Upload,
  X,
  type LucideIcon
} from 'lucide-react';

const MODAL_ICON_MAP: Record<string, LucideIcon> = {
  contactless: Radio,
  qr_code_2: QrCode,
  badge: BadgeCheck,
  edit: Edit2,
  add_location_alt: Building2,
  database: Database,
  upload_file: Upload,
  local_shipping: Truck,
};

interface ModalProps {
  icon: string | ReactNode;
  title: ReactNode;
  onClose: () => void;
  /** Kartın genişliği ve dikey aralığı. */
  sizeClass?: string;
  testId?: string;
  children: ReactNode;
}

/** Panelin standart modal çerçevesi (Tektonik Komuta teması): karartma + kart + başlık satırı. */
export const Modal: React.FC<ModalProps> = ({ icon, title, onClose, sizeClass = 'max-w-lg w-full space-y-6', testId, children }) => {
  const { t } = useTranslation();
  const IconComponent = typeof icon === 'string' ? (MODAL_ICON_MAP[icon] ?? Layers) : null;
  const cardRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (!cardRef.current || prefersReducedMotion() || isJsdomEnv()) return;
      gsap.fromTo(
        cardRef.current,
        { opacity: 0, scale: 0.96, y: 18 },
        { opacity: 1, scale: 1, y: 0, duration: 0.24, ease: 'power3.out', clearProps: 'transform,opacity' }
      );
    },
    { scope: cardRef }
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-lenis-prevent=""
      className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        ref={cardRef}
        className={`bg-surface-container-low border border-slate-200 rounded-2xl shadow-xl overflow-hidden p-6 ${sizeClass}`}
        data-testid={testId}
      >
        <div className="-mx-6 -mt-6 px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
          <h3 className="text-base font-semibold text-on-surface tracking-tight flex items-center gap-2.5">
            {IconComponent ? <IconComponent className="w-4 h-4 text-primary shrink-0" aria-hidden="true" /> : icon}
            <span>{title}</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="p-1.5 hover:bg-slate-200/70 rounded-lg transition-colors text-on-surface-variant cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};
