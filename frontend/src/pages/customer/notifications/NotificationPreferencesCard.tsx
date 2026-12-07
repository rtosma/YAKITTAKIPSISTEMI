import React, { Dispatch, SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_CHANNEL_LABELS,
  NOTIFICATION_EVENT_TYPES,
  NOTIFICATION_EVENT_TYPE_LABELS
} from '../../../hooks/useNotificationPreferences';
import { UserNotificationMute } from '../../../types';
import { formatDateTime } from '../../../utils/format';

interface NotificationPreferencesCardProps {
  preferences: Record<string, Record<string, boolean>>;
  handleTogglePreference: (eventType: string, channel: string, current: boolean) => Promise<void>;
  handleToggleRow: (eventType: string, enable: boolean) => Promise<void>;
  mutes: UserNotificationMute[];
  muteMinutes: string;
  setMuteMinutes: Dispatch<SetStateAction<string>>;
  handleMuteAll: () => Promise<void>;
}

export const NotificationPreferencesCard: React.FC<NotificationPreferencesCardProps> = ({ preferences, handleTogglePreference, handleToggleRow, mutes, muteMinutes, setMuteMinutes, handleMuteAll }) => {
  const { t } = useTranslation();
  return (
    <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-6 overflow-x-auto" data-testid="preferences-section">
      <h3 className="text-xs font-black text-on-surface uppercase tracking-[0.2em] mb-4">{t('customer.notifications.preferences.title')}</h3>
      <table className="w-full text-left text-xs border-collapse">
        <thead>
          <tr className="bg-surface-container-lowest/60 border-b border-outline-variant/10 text-[10px] font-black uppercase tracking-widest text-on-surface-variant">
            <th className="py-2.5 px-3">{t('customer.notifications.preferences.colEventType')}</th>
            {NOTIFICATION_CHANNELS.map(c => <th key={c} className="py-2.5 px-3 text-center">{NOTIFICATION_CHANNEL_LABELS[c]}</th>)}
            <th className="py-2.5 px-3 text-right">{t('customer.notifications.preferences.colAll')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant/10 font-mono">
          {NOTIFICATION_EVENT_TYPES.map((eventType) => (
            <tr key={eventType} data-testid="preference-row" data-event-type={eventType} className="hover:bg-surface-container/50 transition-colors">
              <td className="py-2.5 px-3 text-on-surface">{NOTIFICATION_EVENT_TYPE_LABELS[eventType]}</td>
              {NOTIFICATION_CHANNELS.map((channel) => {
                const enabled = preferences[eventType]?.[channel] ?? true;
                return (
                  <td key={channel} className="py-2.5 px-3 text-center">
                    <input
                      type="checkbox"
                      data-testid={`pref-${eventType}-${channel}`}
                      checked={enabled}
                      onChange={() => handleTogglePreference(eventType, channel, enabled)}
                      className="cursor-pointer accent-primary-container"
                    />
                  </td>
                );
              })}
              <td className="py-2.5 px-3 text-right space-x-2">
                <button onClick={() => handleToggleRow(eventType, true)} className="text-[10px] font-bold text-emerald-700 hover:underline cursor-pointer">{t('customer.notifications.preferences.selectAll')}</button>
                <button onClick={() => handleToggleRow(eventType, false)} className="text-[10px] font-bold text-red-600 hover:underline cursor-pointer">{t('customer.notifications.preferences.disableAll')}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-6 pt-4 border-t border-outline-variant/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-[10px] font-black text-on-surface uppercase tracking-widest">{t('customer.notifications.preferences.muteTitle')}</h4>
          {mutes.length > 0 ? (
            <ul className="text-[11px] text-on-surface-variant mt-1 space-y-0.5">
              {mutes.map(m => (
                <li key={m.id} data-testid="active-mute-row">
                  {t('customer.notifications.preferences.mutedUntil', {
                    target: m.eventType ? NOTIFICATION_EVENT_TYPE_LABELS[m.eventType] || m.eventType : t('customer.notifications.preferences.allNotifications'),
                    until: formatDateTime(m.mutedUntil)
                  })}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11px] text-on-surface-variant/60 mt-1">{t('customer.notifications.preferences.noActiveMutes')}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            data-testid="mute-minutes-input"
            value={muteMinutes}
            onChange={(e) => setMuteMinutes(e.target.value)}
            className="w-20 bg-surface-container-lowest border border-outline-variant/20 text-on-surface text-xs font-mono rounded-lg p-2 focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all"
          />
          <span className="text-[11px] text-on-surface-variant">{t('customer.notifications.preferences.minutesUnit')}</span>
          <button data-testid="mute-all" onClick={handleMuteAll} className="px-3.5 py-2 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant hover:text-on-surface rounded-lg text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer">
            {t('customer.notifications.preferences.muteAllBtn')}
          </button>
        </div>
      </div>
    </div>
  );
};
