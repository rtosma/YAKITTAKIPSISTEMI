import React, { Dispatch, SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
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
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div data-testid="alarm-detail-modal" className="bg-[#1c1b1b] border border-[#514532]/30 rounded-xl p-6 max-w-2xl w-full space-y-5 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#514532]/20 pb-4">
          <div>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${SEVERITY_STYLES[selectedAlarm.severity]}`}>{selectedAlarm.severity}</span>
            <h3 className="text-base font-bold text-[#e5e2e1] mt-1">{selectedAlarm.title}</h3>
            <p className="text-xs text-[#d5c4ab] mt-0.5">{categoryLabel(selectedAlarm.category)} — {selectedAlarm.siteName || t('customer.notifications.detail.noSite')}</p>
          </div>
          <button data-testid="alarm-detail-close" onClick={() => setSelectedAlarm(null)} className="text-[#d5c4ab] hover:text-[#e5e2e1] cursor-pointer">
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className={`font-bold px-2 py-0.5 rounded ${STATUS_STYLES[selectedAlarm.status]}`}>{ALARM_STATUS_LABELS[selectedAlarm.status]}</span>
          <span className="text-[#d5c4ab]">{t('customer.notifications.detail.eventSummary', { count: selectedAlarm.eventCount, firstSeen: formatDateTime(selectedAlarm.firstSeenAt) })}</span>
        </div>

        {/* FE-815 Kapsam: "Delil paketi (telemetri grafiği)." KAPSAM
            UYARLAMASI (disclosed): alarm_events.detail serbest-formatlı
            bir JSON'dur (20+ farklı kategori, HER birinin KENDİ şekli —
            tek bir "telemetri grafiği" bileşeni bunların hepsini anlamlı
            çizemez). Burada ham ama OKUNABİLİR biçimde (anahtar: değer)
            gösteriliyor — sahte/varsayımsal bir grafik ÇİZİLMEDİ. */}
        <div>
          <h4 className="text-[11px] font-bold text-[#d5c4ab] uppercase mb-2">{t('customer.notifications.detail.evidenceTitle')}</h4>
          {isLoadingDetail ? (
            <p className="text-xs text-[#d5c4ab]">{t('common.loading')}</p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {(selectedAlarm.events || []).map((ev) => (
                <div key={ev.id} data-testid="alarm-event-row" className="bg-[#0e0e0e] border border-[#514532]/20 rounded-md p-3 text-[11px]">
                  <p className="text-[#d5c4ab] font-mono">{formatDateTime(ev.occurredAt)}</p>
                  {Object.keys(ev.detail || {}).length > 0 ? (
                    <dl className="grid grid-cols-2 gap-1 mt-1">
                      {Object.entries(ev.detail).map(([k, v]) => (
                        <React.Fragment key={k}>
                          <dt className="text-[#d5c4ab]/70">{k}</dt>
                          <dd className="text-[#e5e2e1]">{String(v)}</dd>
                        </React.Fragment>
                      ))}
                    </dl>
                  ) : <p className="text-[#d5c4ab]/50 mt-1">{t('customer.notifications.detail.noExtraDetail')}</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#514532]/20">
          <div>
            <label className="text-[10px] font-mono text-[#d5c4ab] block mb-1">{t('customer.notifications.detail.assignLabel')}</label>
            <div className="flex gap-2">
              <select data-testid="alarm-assignee-select" value={assigneeSelect} onChange={(e) => setAssigneeSelect(e.target.value)} className="flex-1 min-w-0 bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]">
                <option value="">{t('customer.notifications.detail.unassignedOption')}</option>
                {users.map(u => <option key={u.id} value={u.id}>{u.username} ({u.role})</option>)}
              </select>
              <button data-testid="alarm-assign" onClick={handleAssign} disabled={isSavingAlarm} className="px-3 py-2 bg-[#ffdca1] text-[#412d00] rounded-md text-[11px] font-bold cursor-pointer disabled:opacity-40">{t('customer.notifications.detail.assignBtn')}</button>
            </div>
          </div>
          <div>
            <label className="text-[10px] font-mono text-[#d5c4ab] block mb-1">{t('customer.notifications.detail.snoozeLabel')}</label>
            <div className="flex gap-2">
              <input type="number" data-testid="alarm-snooze-minutes" value={snoozeMinutes} onChange={(e) => setSnoozeMinutes(e.target.value)} className="flex-1 min-w-0 bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]" />
              <button data-testid="alarm-snooze" onClick={handleSnooze} disabled={isSavingAlarm} className="px-3 py-2 bg-[#20201f] border border-[#514532]/30 text-[#d5c4ab] rounded-md text-[11px] font-bold cursor-pointer disabled:opacity-40">{t('customer.notifications.detail.snoozeBtn')}</button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button data-testid="alarm-status-acknowledged" onClick={() => handleStatusChange('ACKNOWLEDGED')} disabled={isSavingAlarm} className="px-3 py-2 bg-[#20201f] border border-[#514532]/30 text-[#d5c4ab] rounded-md text-[11px] font-bold cursor-pointer disabled:opacity-40">{t('customer.notifications.detail.acknowledgeBtn')}</button>
          <button data-testid="alarm-status-investigating" onClick={() => handleStatusChange('INVESTIGATING')} disabled={isSavingAlarm} className="px-3 py-2 bg-[#20201f] border border-[#514532]/30 text-[#d5c4ab] rounded-md text-[11px] font-bold cursor-pointer disabled:opacity-40">{t('customer.notifications.detail.investigatingBtn')}</button>
        </div>

        <div className="space-y-2 pt-2 border-t border-[#514532]/20">
          <label className="text-[10px] font-mono text-[#d5c4ab] block">{t('customer.notifications.detail.resolutionNoteLabel')}</label>
          <textarea
            data-testid="alarm-resolution-note"
            value={resolutionNote}
            onChange={(e) => setResolutionNote(e.target.value)}
            rows={2}
            placeholder={t('customer.notifications.detail.resolutionNotePlaceholder')}
            className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2.5 focus:outline-none focus:border-[#ffdca1]"
          />
          <div className="flex items-center justify-end gap-2">
            <button data-testid="alarm-status-false-positive" onClick={() => handleStatusChange('FALSE_POSITIVE')} disabled={isSavingAlarm || resolutionNote.trim().length < 3} className="px-4 py-2 bg-[#20201f] border border-[#514532]/30 text-[#d5c4ab] rounded-md text-xs font-bold cursor-pointer disabled:opacity-40">{t('customer.notifications.detail.falsePositiveBtn')}</button>
            <button data-testid="alarm-status-resolved" onClick={() => handleStatusChange('RESOLVED')} disabled={isSavingAlarm || resolutionNote.trim().length < 3} className="px-4 py-2 bg-gradient-to-r from-[#ffb800] to-[#ff8a00] text-[#412d00] rounded-md text-xs font-black cursor-pointer disabled:opacity-40">{t('customer.notifications.detail.resolveBtn')}</button>
          </div>
        </div>
      </div>
    </div>
  );
};
