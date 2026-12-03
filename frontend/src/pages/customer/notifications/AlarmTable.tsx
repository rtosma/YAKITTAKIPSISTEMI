import React from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../../components/EmptyState';
import { ListSkeleton } from '../../../components/ListSkeleton';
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
    <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse" data-testid="alarm-table">
          <thead>
            <tr className="bg-surface-container-lowest/60 border-b border-outline-variant/10 text-[10px] font-black uppercase tracking-widest text-on-surface-variant">
              <th className="py-3.5 px-4">{t('customer.notifications.table.severity')}</th>
              <th className="py-3.5 px-4">{t('customer.notifications.table.type')}</th>
              <th className="py-3.5 px-4">{t('customer.notifications.table.title')}</th>
              <th className="py-3.5 px-4">{t('customer.notifications.table.site')}</th>
              <th className="py-3.5 px-4">{t('customer.notifications.table.assignee')}</th>
              <th className="py-3.5 px-4">{t('customer.notifications.table.duration')}</th>
              <th className="py-3.5 px-4">{t('customer.notifications.table.status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/10 font-mono">
            {isLoadingAlarms ? (
              <tr><td colSpan={7} className="py-4 px-6"><ListSkeleton rows={4} columns={7} testId="alarms-skeleton" /></td></tr>
            ) : alarms.length === 0 ? (
              <tr><td colSpan={7}><EmptyState icon="notifications_off" title={t('customer.notifications.table.empty')} testId="alarms-empty" /></td></tr>
            ) : alarms.map((a) => (
              <tr key={a.id} data-testid="alarm-row" data-alarm-id={a.id} data-status={a.status} onClick={() => openDetail(a)} className="hover:bg-surface-container/50 transition-colors cursor-pointer">
                <td className="py-3.5 px-4"><span className={`text-[10px] font-bold px-2 py-0.5 rounded ${SEVERITY_STYLES[a.severity]}`}>{a.severity}</span></td>
                <td className="py-3.5 px-4 text-on-surface-variant">{categoryLabel(a.category)}</td>
                <td className="py-3.5 px-4 text-on-surface font-bold">
                  {a.title}
                  {a.eventCount > 1 && <span className="text-on-surface-variant font-normal"> ({a.eventCount})</span>}
                  {a.snoozedUntil && new Date(a.snoozedUntil).getTime() > Date.now() && <span className="ml-2 text-[10px] text-primary">{t('customer.notifications.table.snoozedBadge')}</span>}
                </td>
                <td className="py-3.5 px-4 text-on-surface-variant">{a.siteName || '—'}</td>
                <td className="py-3.5 px-4 text-on-surface-variant">{userLabel(a.assigneeId)}</td>
                <td className="py-3.5 px-4 text-on-surface-variant">{formatDuration(a.lastSeenAt)}</td>
                <td className="py-3.5 px-4"><span className={`text-[10px] font-bold px-2 py-0.5 rounded ${STATUS_STYLES[a.status]}`}>{ALARM_STATUS_LABELS[a.status]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
