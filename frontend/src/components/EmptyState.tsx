import React from 'react';
import {
  BadgeCheck,
  BellOff,
  Building2,
  Database,
  Inbox,
  ReceiptText,
  Truck,
  type LucideIcon
} from 'lucide-react';

const ICON_MAP: Record<string, LucideIcon> = {
  badge: BadgeCheck,
  location_city: Building2,
  oil_barrel: Database,
  local_shipping: Truck,
  notifications_off: BellOff,
  receipt_long: ReceiptText,
};

interface EmptyStateProps {
  icon: string | React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  testId?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, actionLabel, onAction, testId }) => {
  const IconComponent = typeof icon === 'string' ? (ICON_MAP[icon] ?? Inbox) : null;

  return (
    <div
      data-testid={testId ?? 'empty-state'}
      className="py-16 px-6 bg-surface-container-low rounded-xl border border-dashed border-outline-variant/40 flex flex-col items-center text-center gap-3"
    >
      <div className="w-12 h-12 rounded-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface-variant/60 flex items-center justify-center">
        {IconComponent ? <IconComponent className="w-6 h-6" aria-hidden="true" /> : icon}
      </div>
      <div className="space-y-1">
        <p className="text-sm font-bold text-on-surface uppercase tracking-wider">{title}</p>
        {description && <p className="text-xs text-on-surface-variant font-medium">{description}</p>}
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          data-testid={`${testId ?? 'empty-state'}-action`}
          className="mt-2 px-5 py-2.5 bg-primary text-on-primary-container rounded-lg text-xs font-black uppercase tracking-widest hover:brightness-110 transition-all cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};
