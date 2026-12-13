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
    <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5 overflow-x-auto" data-testid="preferences-section">
      <h3 className="text-sm font-semibold text-on-surface mb-4">{t('customer.notifications.preferences.title')}</h3>
      <table className="w-full text-left text-xs border-collapse">
        <thead>
          <tr className="bg-slate-50/80 border-b border-slate-100 text-xs font-medium text-on-surface-variant">
            <th className="py-2.5 px-3 font-medium">{t('customer.notifications.preferences.colEventType')}</th>
            {NOTIFICATION_CHANNELS.map(c => <th key={c} className="py-2.5 px-3 text-center font-medium">{NOTIFICATION_CHANNEL_LABELS[c]}</th>)}
            <th className="py-2.5 px-3 text-right font-medium">{t('customer.notifications.preferences.colAll')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {NOTIFICATION_EVENT_TYPES.map((eventType) => (
            <tr key={eventType} data-testid="preference-row" data-event-type={eventType} className="hover:bg-slate-50/70 transition-colors">
              <td className="py-2.5 px-3 text-on-surface font-medium">{NOTIFICATION_EVENT_TYPE_LABELS[eventType]}</td>
              {NOTIFICATION_CHANNELS.map((channel) => {
                const enabled = preferences[eventType]?.[channel] ?? true;
                return (
                  <td key={channel} className="py-2.5 px-3 text-center">
                    <input
                      type="checkbox"
                      data-testid={`pref-${eventType}-${channel}`}
                      checked={enabled}
                      onChange={() => handleTogglePreference(eventType, channel, enabled)}
                      className="cursor-pointer accent-primary"
                    />
                  </td>
                );
              })}
              <td className="py-2.5 px-3 text-right space-x-2">
                <button onClick={() => handleToggleRow(eventType, true)} className="text-xs font-medium text-emerald-700 hover:underline cursor-pointer">{t('customer.notifications.preferences.selectAll')}</button>
                <button onClick={() => handleToggleRow(eventType, false)} className="text-xs font-medium text-red-600 hover:underline cursor-pointer">{t('customer.notifications.preferences.disableAll')}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-5 pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-xs font-semibold text-on-surface">{t('customer.notifications.preferences.muteTitle')}</h4>
          {mutes.length > 0 ? (
            <ul className="text-xs text-on-surface-variant mt-1 space-y-0.5">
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
            <p className="text-xs text-on-surface-variant mt-1">{t('customer.notifications.preferences.noActiveMutes')}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            data-testid="mute-minutes-input"
            value={muteMinutes}
            onChange={(e) => setMuteMinutes(e.target.value)}
            className="w-20 bg-white border border-slate-200 text-on-surface text-xs font-mono rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors tabular-nums"
          />
          <span className="text-xs text-on-surface-variant">{t('customer.notifications.preferences.minutesUnit')}</span>
          <button data-testid="mute-all" onClick={handleMuteAll} className="px-3.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-medium transition-colors cursor-pointer">
            {t('customer.notifications.preferences.muteAllBtn')}
          </button>
        </div>
      </div>
    </div>
  );
};
