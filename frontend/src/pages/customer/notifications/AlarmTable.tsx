import React from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ListSkeleton } from '../../../components/ui/ListSkeleton';
import { ALARM_STATUS_LABELS, categoryLabel } from '../../../hooks/useAlarms';
import { Alarm } from '../../../types';
import { SEVERITY_STYLES, STATUS_STYLES, formatDuration } from './alarmStyles';

interface AlarmTableProps {
  isLoadingAlarms: boolean;
  alarms: Alarm[];
  openDetail: (alarm: Alarm) => Promise<void>;
  userLabel: (id: string | null) => string;
}

export const AlarmTable: React.FC<AlarmTableProps> = ({ isLoadingAlarms, alarms, openDetail, userLabel }) => {
  const { t } = useTranslation();
  return (
    <div className="bg-surface-container-low border border-slate-200/90 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse" data-testid="alarm-table">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-100 text-xs font-medium text-on-surface-variant">
              <th className="py-2.5 px-4 font-medium">{t('customer.notifications.table.severity')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.notifications.table.type')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.notifications.table.title')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.notifications.table.site')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.notifications.table.assignee')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.notifications.table.duration')}</th>
              <th className="py-2.5 px-4 font-medium">{t('customer.notifications.table.status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoadingAlarms ? (
              <tr><td colSpan={7} className="py-4 px-6"><ListSkeleton rows={4} columns={7} testId="alarms-skeleton" /></td></tr>
            ) : alarms.length === 0 ? (
              <tr><td colSpan={7}><EmptyState icon="notifications_off" title={t('customer.notifications.table.empty')} testId="alarms-empty" /></td></tr>
            ) : alarms.map((a) => (
              <tr key={a.id} data-testid="alarm-row" data-alarm-id={a.id} data-status={a.status} onClick={() => openDetail(a)} className="hover:bg-slate-50/70 transition-colors cursor-pointer">
                <td className="py-3 px-4"><span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${SEVERITY_STYLES[a.severity]}`}>{a.severity}</span></td>
                <td className="py-3 px-4 text-on-surface-variant">{categoryLabel(a.category)}</td>
                <td className="py-3 px-4 text-on-surface font-medium">
                  {a.title}
                  {a.eventCount > 1 && <span className="text-on-surface-variant font-normal"> ({a.eventCount})</span>}
                  {a.snoozedUntil && new Date(a.snoozedUntil).getTime() > Date.now() && <span className="ml-2 text-[11px] text-primary">{t('customer.notifications.table.snoozedBadge')}</span>}
                </td>
                <td className="py-3 px-4 text-on-surface-variant">{a.siteName || '—'}</td>
                <td className="py-3 px-4 text-on-surface-variant">{userLabel(a.assigneeId)}</td>
                <td className="py-3 px-4 font-mono text-on-surface-variant tabular-nums">{formatDuration(a.lastSeenAt)}</td>
                <td className="py-3 px-4"><span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${STATUS_STYLES[a.status]}`}>{ALARM_STATUS_LABELS[a.status]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
