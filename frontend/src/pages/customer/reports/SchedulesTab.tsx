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
      <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-4">
        <h3 className="text-sm font-extrabold text-[#e5e2e1] uppercase">Yeni Zamanlama</h3>
        <form onSubmit={handleCreateSchedule} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="text-[10px] text-[#d5c4ab] block mb-1">Rapor</label>
              <select data-testid="schedule-report-select" value={newScheduleReportId} onChange={(e) => setNewScheduleReportId(e.target.value)} className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-lg p-2">
                <option value="">Seçin…</option>
                {catalog.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-[#d5c4ab] block mb-1">Periyot</label>
              <select data-testid="schedule-period-select" value={newSchedulePeriod} onChange={(e) => setNewSchedulePeriod(e.target.value as ReportSchedulePeriod)} className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-lg p-2">
                {(['DAILY', 'WEEKLY', 'MONTHLY'] as const).map((p) => <option key={p} value={p}>{REPORT_SCHEDULE_PERIOD_LABELS[p]}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-[#d5c4ab] block mb-1">Saat (0-23, Europe/Istanbul)</label>
              <input type="number" min={0} max={23} data-testid="schedule-hour-input" value={newScheduleHour} onChange={(e) => setNewScheduleHour(Number(e.target.value))} className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-lg p-2" />
            </div>
            {newSchedulePeriod === 'WEEKLY' && (
              <div>
                <label className="text-[10px] text-[#d5c4ab] block mb-1">Gün</label>
                <select data-testid="schedule-day-of-week-select" value={newScheduleDayOfWeek} onChange={(e) => setNewScheduleDayOfWeek(Number(e.target.value))} className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-lg p-2">
                  {[0, 1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{dayOfWeekLabel(d)}</option>)}
                </select>
              </div>
            )}
            {newSchedulePeriod === 'MONTHLY' && (
              <div>
                <label className="text-[10px] text-[#d5c4ab] block mb-1">Ayın Günü (1-28)</label>
                <input type="number" min={1} max={28} data-testid="schedule-day-of-month-input" value={newScheduleDayOfMonth} onChange={(e) => setNewScheduleDayOfMonth(Number(e.target.value))} className="w-full bg-[#131313] border border-[#353535] text-[#e5e2e1] text-xs rounded-lg p-2" />
              </div>
            )}
          </div>

          <div>
            <label className="text-[10px] text-[#d5c4ab] block mb-1">Alıcılar</label>
            <div className="flex flex-wrap gap-2" data-testid="schedule-recipients">
              {users.map((u) => (
                <label key={u.id} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${newScheduleRecipients.includes(u.id) ? 'border-[#ffdca1] bg-[#282726] text-[#e5e2e1]' : 'border-[#353535] text-[#d5c4ab]'}`}>
                  <input type="checkbox" className="hidden" checked={newScheduleRecipients.includes(u.id)} onChange={() => toggleRecipient(u.id)} />
                  {u.username} ({u.role})
                </label>
              ))}
              {users.length === 0 && <span className="text-xs text-[#d5c4ab]">Kullanıcı listesi yükleniyor…</span>}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[#d5c4ab]">
            <input type="checkbox" checked={newScheduleSkipIfEmpty} onChange={(e) => setNewScheduleSkipIfEmpty(e.target.checked)} data-testid="schedule-skip-if-empty" />
            Boş raporda gönderim yapılmasın
          </label>

          <button type="submit" disabled={isSavingSchedule} data-testid="schedule-create-submit" className="px-5 py-2.5 bg-[#ffdca1] text-[#412d00] rounded-xl text-xs font-black disabled:opacity-60">
            {isSavingSchedule ? 'Oluşturuluyor…' : 'Zamanlamayı Oluştur'}
          </button>
        </form>
      </div>

      <div className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-3">
        <h3 className="text-sm font-extrabold text-[#e5e2e1] uppercase">Mevcut Zamanlamalar</h3>
        {isLoadingSchedules && <p className="text-xs text-[#d5c4ab]">Yükleniyor…</p>}
        <div className="space-y-2">
          {schedules.map((s) => (
            <div key={s.id} data-testid="schedule-row" className="border border-[#353535] rounded-xl">
              <div className="flex items-center justify-between p-3 text-xs">
                <div>
                  <div className="font-bold text-[#e5e2e1]">{catalogById.get(s.reportId)?.title ?? s.reportId}</div>
                  <div className="text-[#d5c4ab] font-mono mt-0.5">
                    {REPORT_SCHEDULE_PERIOD_LABELS[s.periodType]} · Saat {s.sendHourLocal}:00
                    {s.dayOfWeek !== null ? ` · ${dayOfWeekLabel(s.dayOfWeek)}` : ''}
                    {s.dayOfMonth !== null ? ` · Ayın ${s.dayOfMonth}. günü` : ''}
                    {' · '}Sonraki: {formatDateTime(s.nextRunAt)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button data-testid="schedule-toggle-enabled" onClick={() => handleToggleEnabled(s)} className={`px-3 py-1.5 rounded-lg font-bold ${s.enabled ? 'bg-[#a1e8a2]/10 text-[#a1e8a2]' : 'bg-[#20201f] text-[#d5c4ab]'}`}>
                    {s.enabled ? 'Etkin' : 'Devre Dışı'}
                  </button>
                  <button data-testid="schedule-expand-deliveries" onClick={() => handleExpandDeliveries(s.id)} className="px-3 py-1.5 bg-[#20201f] text-[#d5c4ab] rounded-lg">Gönderimler</button>
                  <button data-testid="schedule-delete" onClick={() => handleDeleteSchedule(s.id)} className="px-3 py-1.5 bg-[#20201f] text-[#ffb4ab] rounded-lg">Sil</button>
                </div>
              </div>
              {expandedScheduleId === s.id && (
                <div className="border-t border-[#353535] p-3 space-y-1" data-testid="schedule-deliveries-list">
                  {(deliveriesByScheduleId[s.id] ?? []).map((d) => (
                    <div key={d.id} className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-[#d5c4ab]">{formatDateTime(d.createdAt)}</span>
                      <span className="text-[#e5e2e1]">{REPORT_DELIVERY_STATUS_LABELS[d.status] ?? d.status}</span>
                      <span className="text-[#d5c4ab]">{d.rowCount ?? '—'} satır</span>
                    </div>
                  ))}
                  {(deliveriesByScheduleId[s.id] ?? []).length === 0 && <span className="text-[11px] text-[#d5c4ab]">Henüz gönderim yok.</span>}
                </div>
              )}
            </div>
          ))}
          {!isLoadingSchedules && schedules.length === 0 && <p className="text-xs text-[#d5c4ab]">Henüz zamanlanmış rapor yok.</p>}
        </div>
      </div>
    </div>
  );
};
