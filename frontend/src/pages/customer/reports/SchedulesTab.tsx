import React from 'react';
import { useTranslation } from 'react-i18next';
import { ReportCatalogEntry, ReportSchedulePeriod } from '../../../types';
import { formatDateTime } from '../../../utils/format';
import { UseReportSchedulesState } from './useReportSchedules';

const PERIOD_KEY: Record<ReportSchedulePeriod, string> = {
  DAILY: 'customer.reports.schedules.period.daily',
  WEEKLY: 'customer.reports.schedules.period.weekly',
  MONTHLY: 'customer.reports.schedules.period.monthly'
};

const DELIVERY_STATUS_KEY: Record<string, string> = {
  BEKLIYOR: 'customer.reports.schedules.deliveryStatus.pending',
  'GÖNDERILDI': 'customer.reports.schedules.deliveryStatus.sent',
  'BAŞARISIZ': 'customer.reports.schedules.deliveryStatus.failed',
  'KALICI_BAŞARISIZ': 'customer.reports.schedules.deliveryStatus.permanentFailed',
  'ATLANDI_BOŞ': 'customer.reports.schedules.deliveryStatus.skippedEmpty'
};

const DAY_OF_WEEK_KEYS = [
  'customer.reports.schedules.days.sun',
  'customer.reports.schedules.days.mon',
  'customer.reports.schedules.days.tue',
  'customer.reports.schedules.days.wed',
  'customer.reports.schedules.days.thu',
  'customer.reports.schedules.days.fri',
  'customer.reports.schedules.days.sat'
] as const;

interface SchedulesTabProps extends UseReportSchedulesState {
  catalog: ReportCatalogEntry[];
  catalogById: Map<string, ReportCatalogEntry>;
}

export const SchedulesTab: React.FC<SchedulesTabProps> = ({
  handleCreateSchedule,
  newScheduleReportId,
  setNewScheduleReportId,
  catalog,
  newSchedulePeriod,
  setNewSchedulePeriod,
  newScheduleHour,
  setNewScheduleHour,
  newScheduleDayOfWeek,
  setNewScheduleDayOfWeek,
  newScheduleDayOfMonth,
  setNewScheduleDayOfMonth,
  users,
  newScheduleRecipients,
  toggleRecipient,
  newScheduleSkipIfEmpty,
  setNewScheduleSkipIfEmpty,
  isSavingSchedule,
  isLoadingSchedules,
  schedules,
  catalogById,
  handleToggleEnabled,
  handleExpandDeliveries,
  handleDeleteSchedule,
  expandedScheduleId,
  deliveriesByScheduleId
}) => {
  const { t } = useTranslation();

  const formatDayOfWeek = (dow: number) => {
    const key = DAY_OF_WEEK_KEYS[dow];
    return key ? t(key) : String(dow);
  };

  return (
    <div className="space-y-5" data-testid="schedules-panel">
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-on-surface">{t('customer.reports.schedules.newTitle')}</h3>
        <form onSubmit={handleCreateSchedule} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="text-xs font-medium text-on-surface-variant block mb-1">{t('customer.reports.schedules.reportLabel')}</label>
              <select data-testid="schedule-report-select" value={newScheduleReportId} onChange={(e) => setNewScheduleReportId(e.target.value)} className="w-full bg-white border border-slate-200 text-on-surface text-xs rounded-lg px-2.5 py-2 outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary">
                <option value="">{t('customer.reports.schedules.selectPlaceholder')}</option>
                {catalog.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-on-surface-variant block mb-1">{t('customer.reports.schedules.periodLabel')}</label>
              <select data-testid="schedule-period-select" value={newSchedulePeriod} onChange={(e) => setNewSchedulePeriod(e.target.value as ReportSchedulePeriod)} className="w-full bg-white border border-slate-200 text-on-surface text-xs rounded-lg px-2.5 py-2 outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary">
                {(['DAILY', 'WEEKLY', 'MONTHLY'] as const).map((p) => <option key={p} value={p}>{t(PERIOD_KEY[p])}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-on-surface-variant block mb-1">{t('customer.reports.schedules.hourLabel')}</label>
              <input type="number" min={0} max={23} data-testid="schedule-hour-input" value={newScheduleHour} onChange={(e) => setNewScheduleHour(Number(e.target.value))} className="w-full bg-white border border-slate-200 text-on-surface font-mono text-xs rounded-lg px-2.5 py-2 outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" />
            </div>
            {newSchedulePeriod === 'WEEKLY' && (
              <div>
                <label className="text-xs font-medium text-on-surface-variant block mb-1">{t('customer.reports.schedules.dayOfWeekLabel')}</label>
                <select data-testid="schedule-day-of-week-select" value={newScheduleDayOfWeek} onChange={(e) => setNewScheduleDayOfWeek(Number(e.target.value))} className="w-full bg-white border border-slate-200 text-on-surface text-xs rounded-lg px-2.5 py-2 outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary">
                  {[0, 1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{formatDayOfWeek(d)}</option>)}
                </select>
              </div>
            )}
            {newSchedulePeriod === 'MONTHLY' && (
              <div>
                <label className="text-xs font-medium text-on-surface-variant block mb-1">{t('customer.reports.schedules.dayOfMonthLabel')}</label>
                <input type="number" min={1} max={28} data-testid="schedule-day-of-month-input" value={newScheduleDayOfMonth} onChange={(e) => setNewScheduleDayOfMonth(Number(e.target.value))} className="w-full bg-white border border-slate-200 text-on-surface font-mono text-xs rounded-lg px-2.5 py-2 outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" />
              </div>
            )}
          </div>

          <div>
            <label className="text-xs font-medium text-on-surface-variant block mb-1.5">{t('customer.reports.schedules.recipientsLabel')}</label>
            <div className="flex flex-wrap gap-2" data-testid="schedule-recipients">
              {users.map((u) => (
                <label key={u.id} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${newScheduleRecipients.includes(u.id) ? 'border-primary/40 bg-primary/8 text-primary font-medium' : 'border-slate-200 bg-white text-on-surface-variant hover:text-on-surface hover:bg-slate-50'}`}>
                  <input type="checkbox" className="hidden" checked={newScheduleRecipients.includes(u.id)} onChange={() => toggleRecipient(u.id)} />
                  {u.username} ({u.role})
                </label>
              ))}
              {users.length === 0 && <span className="text-xs text-on-surface-variant">{t('customer.reports.schedules.loadingUsers')}</span>}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
            <input type="checkbox" checked={newScheduleSkipIfEmpty} onChange={(e) => setNewScheduleSkipIfEmpty(e.target.checked)} data-testid="schedule-skip-if-empty" className="accent-primary" />
            {t('customer.reports.schedules.skipIfEmpty')}
          </label>

          <button type="submit" disabled={isSavingSchedule} data-testid="schedule-create-submit" className="px-4 py-2 bg-primary text-on-primary-container hover:bg-primary-container rounded-lg text-xs font-medium transition-colors shadow-xs cursor-pointer disabled:opacity-60">
            {isSavingSchedule ? t('customer.reports.schedules.creating') : t('customer.reports.schedules.createButton')}
          </button>
        </form>
      </div>

      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-semibold text-on-surface">{t('customer.reports.schedules.existingTitle')}</h3>
        {isLoadingSchedules && <p className="text-xs text-on-surface-variant">{t('customer.reports.schedules.loading')}</p>}
        <div className="space-y-2">
          {schedules.map((s) => (
            <div key={s.id} data-testid="schedule-row" className="bg-slate-50/60 border border-slate-200/80 rounded-xl">
              <div className="flex items-center justify-between p-3.5 text-xs gap-4">
                <div>
                  <div className="font-semibold text-on-surface">{catalogById.get(s.reportId)?.title ?? s.reportId}</div>
                  <div className="text-on-surface-variant font-mono mt-0.5 tabular-nums">
                    {t(PERIOD_KEY[s.periodType])} · {t('customer.reports.schedules.hourAt', { hour: s.sendHourLocal })}
                    {s.dayOfWeek !== null ? ` · ${formatDayOfWeek(s.dayOfWeek)}` : ''}
                    {s.dayOfMonth !== null ? ` · ${t('customer.reports.schedules.dayOfMonthText', { day: s.dayOfMonth })}` : ''}
                    {' · '}{t('customer.reports.schedules.nextRun', { dateTime: formatDateTime(s.nextRunAt) })}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button data-testid="schedule-toggle-enabled" onClick={() => handleToggleEnabled(s)} className={`px-2.5 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${s.enabled ? 'bg-emerald-50 border border-emerald-200/80 text-emerald-700' : 'bg-white border border-slate-200 text-on-surface-variant'}`}>
                    {s.enabled ? t('customer.reports.schedules.enabled') : t('customer.reports.schedules.disabled')}
                  </button>
                  <button data-testid="schedule-expand-deliveries" onClick={() => handleExpandDeliveries(s.id)} className="px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface-variant hover:text-on-surface rounded-lg font-medium transition-colors cursor-pointer">{t('customer.reports.schedules.deliveriesButton')}</button>
                  <button data-testid="schedule-delete" onClick={() => handleDeleteSchedule(s.id)} className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100/70 border border-red-200/80 text-red-600 rounded-lg font-medium transition-colors cursor-pointer">{t('customer.reports.schedules.deleteButton')}</button>
                </div>
              </div>
              {expandedScheduleId === s.id && (
                <div className="border-t border-slate-200/70 p-3.5 space-y-1.5 bg-white rounded-b-xl" data-testid="schedule-deliveries-list">
                  {(deliveriesByScheduleId[s.id] ?? []).map((d) => (
                    <div key={d.id} className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-on-surface-variant">{formatDateTime(d.createdAt)}</span>
                      <span className="text-on-surface">{DELIVERY_STATUS_KEY[d.status] ? t(DELIVERY_STATUS_KEY[d.status]) : d.status}</span>
                      <span className="text-on-surface-variant">{d.rowCount !== null && d.rowCount !== undefined ? t('customer.reports.schedules.rowCount', { count: d.rowCount }) : t('customer.reports.schedules.rowCountUnknown')}</span>
                    </div>
                  ))}
                  {(deliveriesByScheduleId[s.id] ?? []).length === 0 && <span className="text-xs text-on-surface-variant">{t('customer.reports.schedules.emptyDeliveries')}</span>}
                </div>
              )}
            </div>
          ))}
          {!isLoadingSchedules && schedules.length === 0 && <p className="text-xs text-on-surface-variant">{t('customer.reports.schedules.emptySchedules')}</p>}
        </div>
      </div>
    </div>
  );
};
