import React from 'react';
import { REPORT_DELIVERY_STATUS_LABELS, REPORT_SCHEDULE_PERIOD_LABELS, dayOfWeekLabel } from '../../../hooks/useReports';
import { ReportCatalogEntry, ReportSchedulePeriod } from '../../../types';
import { formatDateTime } from '../../../utils/format';
import { UseReportSchedulesState } from './useReportSchedules';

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
  return (
    <div className="space-y-6" data-testid="schedules-panel">
      <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-6 space-y-4">
        <h3 className="text-xs font-black text-on-surface uppercase tracking-[0.2em]">Yeni Zamanlama</h3>
        <form onSubmit={handleCreateSchedule} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">Rapor</label>
              <select data-testid="schedule-report-select" value={newScheduleReportId} onChange={(e) => setNewScheduleReportId(e.target.value)} className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2.5 outline-none focus:ring-1 focus:ring-primary focus:border-primary">
                <option value="">Seçin…</option>
                {catalog.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">Periyot</label>
              <select data-testid="schedule-period-select" value={newSchedulePeriod} onChange={(e) => setNewSchedulePeriod(e.target.value as ReportSchedulePeriod)} className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2.5 outline-none focus:ring-1 focus:ring-primary focus:border-primary">
                {(['DAILY', 'WEEKLY', 'MONTHLY'] as const).map((p) => <option key={p} value={p}>{REPORT_SCHEDULE_PERIOD_LABELS[p]}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">Saat (0-23, Europe/Istanbul)</label>
              <input type="number" min={0} max={23} data-testid="schedule-hour-input" value={newScheduleHour} onChange={(e) => setNewScheduleHour(Number(e.target.value))} className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface font-mono text-xs rounded-lg p-2.5 outline-none focus:ring-1 focus:ring-primary focus:border-primary" />
            </div>
            {newSchedulePeriod === 'WEEKLY' && (
              <div>
                <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">Gün</label>
                <select data-testid="schedule-day-of-week-select" value={newScheduleDayOfWeek} onChange={(e) => setNewScheduleDayOfWeek(Number(e.target.value))} className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2.5 outline-none focus:ring-1 focus:ring-primary focus:border-primary">
                  {[0, 1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{dayOfWeekLabel(d)}</option>)}
                </select>
              </div>
            )}
            {newSchedulePeriod === 'MONTHLY' && (
              <div>
                <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">Ayın Günü (1-28)</label>
                <input type="number" min={1} max={28} data-testid="schedule-day-of-month-input" value={newScheduleDayOfMonth} onChange={(e) => setNewScheduleDayOfMonth(Number(e.target.value))} className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface font-mono text-xs rounded-lg p-2.5 outline-none focus:ring-1 focus:ring-primary focus:border-primary" />
              </div>
            )}
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant block mb-1">Alıcılar</label>
            <div className="flex flex-wrap gap-2" data-testid="schedule-recipients">
              {users.map((u) => (
                <label key={u.id} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${newScheduleRecipients.includes(u.id) ? 'border-primary bg-surface-container-high text-on-surface font-bold' : 'border-outline-variant/20 bg-surface-container-lowest text-on-surface-variant hover:text-on-surface'}`}>
                  <input type="checkbox" className="hidden" checked={newScheduleRecipients.includes(u.id)} onChange={() => toggleRecipient(u.id)} />
                  {u.username} ({u.role})
                </label>
              ))}
              {users.length === 0 && <span className="text-xs text-on-surface-variant">Kullanıcı listesi yükleniyor…</span>}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
            <input type="checkbox" checked={newScheduleSkipIfEmpty} onChange={(e) => setNewScheduleSkipIfEmpty(e.target.checked)} data-testid="schedule-skip-if-empty" className="accent-primary-container" />
            Boş raporda gönderim yapılmasın
          </label>

          <button type="submit" disabled={isSavingSchedule} data-testid="schedule-create-submit" className="px-5 py-3 bg-primary-container text-on-primary-container hover:bg-primary rounded-lg text-xs font-black uppercase tracking-widest transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer disabled:opacity-60">
            {isSavingSchedule ? 'Oluşturuluyor…' : 'Zamanlamayı Oluştur'}
          </button>
        </form>
      </div>

      <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-6 space-y-3">
        <h3 className="text-xs font-black text-on-surface uppercase tracking-[0.2em]">Mevcut Zamanlamalar</h3>
        {isLoadingSchedules && <p className="text-xs text-on-surface-variant">Yükleniyor…</p>}
        <div className="space-y-2">
          {schedules.map((s) => (
            <div key={s.id} data-testid="schedule-row" className="bg-surface-container-lowest border border-outline-variant/10 rounded-xl">
              <div className="flex items-center justify-between p-3.5 text-xs gap-4">
                <div>
                  <div className="font-bold text-on-surface">{catalogById.get(s.reportId)?.title ?? s.reportId}</div>
                  <div className="text-on-surface-variant font-mono mt-0.5">
                    {REPORT_SCHEDULE_PERIOD_LABELS[s.periodType]} · Saat {s.sendHourLocal}:00
                    {s.dayOfWeek !== null ? ` · ${dayOfWeekLabel(s.dayOfWeek)}` : ''}
                    {s.dayOfMonth !== null ? ` · Ayın ${s.dayOfMonth}. günü` : ''}
                    {' · '}Sonraki: {formatDateTime(s.nextRunAt)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button data-testid="schedule-toggle-enabled" onClick={() => handleToggleEnabled(s)} className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${s.enabled ? 'bg-green-500/10 border border-green-500/20 text-emerald-700' : 'bg-surface-container-high text-on-surface-variant'}`}>
                    {s.enabled ? 'Etkin' : 'Devre Dışı'}
                  </button>
                  <button data-testid="schedule-expand-deliveries" onClick={() => handleExpandDeliveries(s.id)} className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-bright text-on-surface-variant hover:text-on-surface rounded-lg transition-colors cursor-pointer">Gönderimler</button>
                  <button data-testid="schedule-delete" onClick={() => handleDeleteSchedule(s.id)} className="px-3 py-1.5 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-600 rounded-lg transition-colors cursor-pointer">Sil</button>
                </div>
              </div>
              {expandedScheduleId === s.id && (
                <div className="border-t border-outline-variant/10 p-3.5 space-y-1.5" data-testid="schedule-deliveries-list">
                  {(deliveriesByScheduleId[s.id] ?? []).map((d) => (
                    <div key={d.id} className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-on-surface-variant">{formatDateTime(d.createdAt)}</span>
                      <span className="text-on-surface">{REPORT_DELIVERY_STATUS_LABELS[d.status] ?? d.status}</span>
                      <span className="text-on-surface-variant">{d.rowCount ?? '—'} satır</span>
                    </div>
                  ))}
                  {(deliveriesByScheduleId[s.id] ?? []).length === 0 && <span className="text-[11px] text-on-surface-variant">Henüz gönderim yok.</span>}
                </div>
              )}
            </div>
          ))}
          {!isLoadingSchedules && schedules.length === 0 && <p className="text-xs text-on-surface-variant">Henüz zamanlanmış rapor yok.</p>}
        </div>
      </div>
    </div>
  );
};
