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
      className="py-14 px-6 bg-surface-container-low rounded-xl border border-dashed border-slate-300 flex flex-col items-center text-center gap-3"
    >
      <div className="w-11 h-11 rounded-full bg-slate-50 border border-slate-200 text-slate-400 flex items-center justify-center">
        {IconComponent ? <IconComponent className="w-5 h-5" aria-hidden="true" /> : icon}
      </div>
      <div className="space-y-1">
        <p className="text-sm font-semibold text-on-surface">{title}</p>
        {description && <p className="text-xs text-on-surface-variant">{description}</p>}
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          data-testid={`${testId ?? 'empty-state'}-action`}
          className="mt-1 px-4 py-2 bg-primary text-on-primary-container rounded-lg text-xs font-medium hover:bg-primary-container transition-colors cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};
