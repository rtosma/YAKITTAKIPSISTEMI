import React, { Dispatch, SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { ALARM_STATUS_LABELS, categoryLabel } from '../../../hooks/useAlarms';
import { Alarm, AlarmStatus, TenantUser } from '../../../types';
import { formatDateTime } from '../../../utils/format';
import { SEVERITY_STYLES, STATUS_STYLES } from './alarmStyles';

interface AlarmDetailModalProps {
  selectedAlarm: Alarm;
  setSelectedAlarm: Dispatch<SetStateAction<Alarm>>;
  isLoadingDetail: boolean;
  assigneeSelect: string;
  setAssigneeSelect: Dispatch<SetStateAction<string>>;
  users: TenantUser[];
  handleAssign: () => Promise<void>;
  isSavingAlarm: boolean;
  snoozeMinutes: string;
  setSnoozeMinutes: Dispatch<SetStateAction<string>>;
  handleSnooze: () => Promise<void>;
  handleStatusChange: (status: AlarmStatus) => Promise<void>;
  resolutionNote: string;
  setResolutionNote: Dispatch<SetStateAction<string>>;
}

export const AlarmDetailModal: React.FC<AlarmDetailModalProps> = ({
  selectedAlarm,
  setSelectedAlarm,
  isLoadingDetail,
  assigneeSelect,
  setAssigneeSelect,
  users,
  handleAssign,
  isSavingAlarm,
  snoozeMinutes,
  setSnoozeMinutes,
  handleSnooze,
  handleStatusChange,
  resolutionNote,
  setResolutionNote
}) => {
  const { t } = useTranslation();
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div data-testid="alarm-detail-modal" className="bg-surface-container-low border border-outline-variant/20 rounded-2xl p-6 max-w-2xl w-full space-y-5 max-h-[85vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between border-b border-outline-variant/10 pb-4">
          <div>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${SEVERITY_STYLES[selectedAlarm.severity]}`}>{selectedAlarm.severity}</span>
            <h3 className="text-base font-black text-on-surface mt-1">{selectedAlarm.title}</h3>
            <p className="text-xs text-on-surface-variant mt-0.5">{categoryLabel(selectedAlarm.category)} — {selectedAlarm.siteName || t('customer.notifications.detail.noSite')}</p>
          </div>
          <button data-testid="alarm-detail-close" onClick={() => setSelectedAlarm(null)} className="text-on-surface-variant hover:text-on-surface hover:bg-surface-bright rounded-full p-2 transition-colors cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className={`font-bold px-2 py-0.5 rounded ${STATUS_STYLES[selectedAlarm.status]}`}>{ALARM_STATUS_LABELS[selectedAlarm.status]}</span>
          <span className="text-on-surface-variant">{t('customer.notifications.detail.eventSummary', { count: selectedAlarm.eventCount, firstSeen: formatDateTime(selectedAlarm.firstSeenAt) })}</span>
        </div>

        {/* FE-815 Kapsam: "Delil paketi (telemetri grafiği)." KAPSAM
            UYARLAMASI (disclosed): alarm_events.detail serbest-formatlı
            bir JSON'dur (20+ farklı kategori, HER birinin KENDİ şekli —
            tek bir "telemetri grafiği" bileşeni bunların hepsini anlamlı
            çizemez). Burada ham ama OKUNABİLİR biçimde (anahtar: değer)
            gösteriliyor — sahte/varsayımsal bir grafik ÇİZİLMEDİ. */}
        <div>
          <h4 className="text-[10px] font-black text-on-surface-variant uppercase tracking-widest mb-2">{t('customer.notifications.detail.evidenceTitle')}</h4>
          {isLoadingDetail ? (
            <p className="text-xs text-on-surface-variant">{t('common.loading')}</p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar">
              {(selectedAlarm.events || []).map((ev) => (
                <div key={ev.id} data-testid="alarm-event-row" className="bg-surface-container-lowest border border-outline-variant/20 rounded-lg p-3 text-[11px]">
                  <p className="text-on-surface-variant font-mono">{formatDateTime(ev.occurredAt)}</p>
                  {Object.keys(ev.detail || {}).length > 0 ? (
                    <dl className="grid grid-cols-2 gap-1 mt-1">
                      {Object.entries(ev.detail).map(([k, v]) => (
                        <React.Fragment key={k}>
                          <dt className="text-on-surface-variant/70">{k}</dt>
                          <dd className="text-on-surface">{String(v)}</dd>
                        </React.Fragment>
                      ))}
                    </dl>
                  ) : <p className="text-on-surface-variant/50 mt-1">{t('customer.notifications.detail.noExtraDetail')}</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-outline-variant/10">
          <div>
            <label className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block mb-1.5">{t('customer.notifications.detail.assignLabel')}</label>
            <div className="flex gap-2">
              <select data-testid="alarm-assignee-select" value={assigneeSelect} onChange={(e) => setAssigneeSelect(e.target.value)} className="flex-1 min-w-0 bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all">
                <option value="" className="bg-surface-container-low text-on-surface">{t('customer.notifications.detail.unassignedOption')}</option>
                {users.map(u => <option key={u.id} value={u.id} className="bg-surface-container-low text-on-surface">{u.username} ({u.role})</option>)}
              </select>
              <button data-testid="alarm-assign" onClick={handleAssign} disabled={isSavingAlarm} className="px-3.5 py-2 bg-primary text-on-primary-container hover:brightness-110 rounded-lg text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer disabled:opacity-40">{t('customer.notifications.detail.assignBtn')}</button>
            </div>
          </div>
          <div>
            <label className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block mb-1.5">{t('customer.notifications.detail.snoozeLabel')}</label>
            <div className="flex gap-2">
              <input type="number" data-testid="alarm-snooze-minutes" value={snoozeMinutes} onChange={(e) => setSnoozeMinutes(e.target.value)} className="flex-1 min-w-0 bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs font-mono rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all" />
              <button data-testid="alarm-snooze" onClick={handleSnooze} disabled={isSavingAlarm} className="px-3.5 py-2 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant hover:text-on-surface rounded-lg text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-40">{t('customer.notifications.detail.snoozeBtn')}</button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button data-testid="alarm-status-acknowledged" onClick={() => handleStatusChange('ACKNOWLEDGED')} disabled={isSavingAlarm} className="px-3.5 py-2 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant hover:text-on-surface rounded-lg text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-40">{t('customer.notifications.detail.acknowledgeBtn')}</button>
          <button data-testid="alarm-status-investigating" onClick={() => handleStatusChange('INVESTIGATING')} disabled={isSavingAlarm} className="px-3.5 py-2 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant hover:text-on-surface rounded-lg text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-40">{t('customer.notifications.detail.investigatingBtn')}</button>
        </div>

        <div className="space-y-2 pt-4 border-t border-outline-variant/10">
          <label className="text-[10px] font-bold text-on-surface-variant uppercase tracking-widest block">{t('customer.notifications.detail.resolutionNoteLabel')}</label>
          <textarea
            data-testid="alarm-resolution-note"
            value={resolutionNote}
            onChange={(e) => setResolutionNote(e.target.value)}
            rows={2}
            placeholder={t('customer.notifications.detail.resolutionNotePlaceholder')}
            className="w-full bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
          />
          <div className="flex items-center justify-end gap-2">
            <button data-testid="alarm-status-false-positive" onClick={() => handleStatusChange('FALSE_POSITIVE')} disabled={isSavingAlarm || resolutionNote.trim().length < 3} className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-40">{t('customer.notifications.detail.falsePositiveBtn')}</button>
            <button data-testid="alarm-status-resolved" onClick={() => handleStatusChange('RESOLVED')} disabled={isSavingAlarm || resolutionNote.trim().length < 3} className="bg-primary-container text-on-primary-container hover:bg-primary font-black px-5 py-2.5 rounded-lg text-xs uppercase tracking-widest transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer disabled:opacity-40">{t('customer.notifications.detail.resolveBtn')}</button>
          </div>
        </div>
      </div>
    </div>
  );
};
