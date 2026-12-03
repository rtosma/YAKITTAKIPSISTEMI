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
    <div className="bg-[#1c1b1b] border border-[#514532]/25 rounded-xl p-6 overflow-x-auto">
      <table className="w-full text-left text-xs border-collapse" data-testid="alarm-table">
        <thead>
          <tr className="border-b border-[#514532]/20 text-[#d5c4ab] uppercase text-[10px] tracking-wider font-mono">
            <th className="py-3 px-4">{t('customer.notifications.table.severity')}</th>
            <th className="py-3 px-4">{t('customer.notifications.table.type')}</th>
            <th className="py-3 px-4">{t('customer.notifications.table.title')}</th>
            <th className="py-3 px-4">{t('customer.notifications.table.site')}</th>
            <th className="py-3 px-4">{t('customer.notifications.table.assignee')}</th>
            <th className="py-3 px-4">{t('customer.notifications.table.duration')}</th>
            <th className="py-3 px-4">{t('customer.notifications.table.status')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#514532]/15 font-mono">
          {isLoadingAlarms ? (
            <tr><td colSpan={7} className="py-4"><ListSkeleton rows={4} columns={7} testId="alarms-skeleton" /></td></tr>
          ) : alarms.length === 0 ? (
            <tr><td colSpan={7}><EmptyState icon="notifications_off" title={t('customer.notifications.table.empty')} testId="alarms-empty" /></td></tr>
          ) : alarms.map((a) => (
            <tr key={a.id} data-testid="alarm-row" data-alarm-id={a.id} data-status={a.status} onClick={() => openDetail(a)} className="hover:bg-[#20201f] transition-colors cursor-pointer">
              <td className="py-3 px-4"><span className={`text-[10px] font-bold px-2 py-0.5 rounded ${SEVERITY_STYLES[a.severity]}`}>{a.severity}</span></td>
              <td className="py-3 px-4 text-[#d5c4ab]">{categoryLabel(a.category)}</td>
              <td className="py-3 px-4 text-[#e5e2e1] font-bold">
                {a.title}
                {a.eventCount > 1 && <span className="text-[#d5c4ab] font-normal"> ({a.eventCount})</span>}
                {a.snoozedUntil && new Date(a.snoozedUntil).getTime() > Date.now() && <span className="ml-2 text-[10px] text-[#ffdca1]">{t('customer.notifications.table.snoozedBadge')}</span>}
              </td>
              <td className="py-3 px-4 text-[#d5c4ab]">{a.siteName || '—'}</td>
              <td className="py-3 px-4 text-[#d5c4ab]">{userLabel(a.assigneeId)}</td>
              <td className="py-3 px-4 text-[#d5c4ab]">{formatDuration(a.lastSeenAt)}</td>
              <td className="py-3 px-4"><span className={`text-[10px] font-bold px-2 py-0.5 rounded ${STATUS_STYLES[a.status]}`}>{ALARM_STATUS_LABELS[a.status]}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
