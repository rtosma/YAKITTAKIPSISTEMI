

import { t } from '../../../i18n';

export const SEVERITY_STYLES: Record<string, string> = {
  INFO: 'bg-blue-500/10 text-sky-700 border border-blue-500/20',
  WARNING: 'bg-amber-500/10 text-amber-700 border border-amber-500/20',
  CRITICAL: 'bg-red-500/10 text-red-600 border border-red-500/20'
};

export const STATUS_STYLES: Record<string, string> = {
  OPEN: 'bg-red-500/10 text-red-600 border border-red-500/20',
  ACKNOWLEDGED: 'bg-amber-500/10 text-amber-700 border border-amber-500/20',
  INVESTIGATING: 'bg-primary-container/10 text-primary border border-primary-container/20',
  RESOLVED: 'bg-green-500/10 text-emerald-700 border border-green-500/20',
  FALSE_POSITIVE: 'bg-surface-container-high text-on-surface-variant border border-outline-variant/20'
};

export function formatDuration(iso: string): string {
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return t('customer.notifications.duration.justNow');
  if (diffMin < 60) return t('customer.notifications.duration.minutesAgo', { count: diffMin });
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return t('customer.notifications.duration.hoursAgo', { count: diffHour });
  return t('customer.notifications.duration.daysAgo', { count: Math.floor(diffHour / 24) });
}
