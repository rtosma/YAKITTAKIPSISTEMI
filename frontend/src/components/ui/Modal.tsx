import React, { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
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

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className={`bg-surface-container-low border border-outline-variant/20 rounded-2xl shadow-2xl overflow-hidden p-6 ${sizeClass}`}
        data-testid={testId}
      >
        <div className="-mx-6 -mt-6 px-6 py-5 border-b border-outline-variant/10 bg-surface-container flex items-center justify-between">
          <h3 className="text-lg font-black text-primary tracking-tight uppercase flex items-center gap-2.5">
            {IconComponent ? <IconComponent className="w-5 h-5 text-primary shrink-0" aria-hidden="true" /> : icon}
            <span>{title}</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="p-2 hover:bg-surface-bright rounded-full transition-colors text-on-surface-variant cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </motion.div>
    </div>
  );
};
