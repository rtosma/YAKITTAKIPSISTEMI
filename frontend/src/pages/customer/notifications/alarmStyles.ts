

import { t } from '../../../i18n';

export const SEVERITY_STYLES: Record<string, string> = {
  INFO: 'bg-[#20201f] text-[#d5c4ab] border border-[#514532]/30',
  WARNING: 'bg-[#ffb800]/10 text-[#ffdca1]',
  CRITICAL: 'bg-[#ffb4ab]/15 text-[#ffb4ab]'
};

export const STATUS_STYLES: Record<string, string> = {
  OPEN: 'bg-[#ffb4ab]/10 text-[#ffb4ab]',
  ACKNOWLEDGED: 'bg-[#ffb800]/10 text-[#ffdca1]',
  INVESTIGATING: 'bg-[#ffb800]/10 text-[#ffdca1]',
  RESOLVED: 'bg-[#a1e8a2]/10 text-[#a1e8a2]',
  FALSE_POSITIVE: 'bg-[#d5c4ab]/10 text-[#d5c4ab]'
};

export function formatDuration(iso: string): string {
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return t('customer.notifications.duration.justNow');
  if (diffMin < 60) return t('customer.notifications.duration.minutesAgo', { count: diffMin });
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return t('customer.notifications.duration.hoursAgo', { count: diffHour });
  return t('customer.notifications.duration.daysAgo', { count: Math.floor(diffHour / 24) });
}
