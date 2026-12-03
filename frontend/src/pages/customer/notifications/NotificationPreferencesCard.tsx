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
    <div className="bg-[#1c1b1b] border border-[#514532]/25 rounded-xl p-6 overflow-x-auto" data-testid="preferences-section">
      <h3 className="text-xs font-extrabold text-[#e5e2e1] uppercase tracking-wider mb-4">{t('customer.notifications.preferences.title')}</h3>
      <table className="w-full text-left text-xs border-collapse">
        <thead>
          <tr className="border-b border-[#514532]/20 text-[#d5c4ab] uppercase text-[10px] tracking-wider font-mono">
            <th className="py-2 px-3">{t('customer.notifications.preferences.colEventType')}</th>
            {NOTIFICATION_CHANNELS.map(c => <th key={c} className="py-2 px-3 text-center">{NOTIFICATION_CHANNEL_LABELS[c]}</th>)}
            <th className="py-2 px-3 text-right">{t('customer.notifications.preferences.colAll')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#514532]/15 font-mono">
          {NOTIFICATION_EVENT_TYPES.map((eventType) => (
            <tr key={eventType} data-testid="preference-row" data-event-type={eventType}>
              <td className="py-2.5 px-3 text-[#e5e2e1]">{NOTIFICATION_EVENT_TYPE_LABELS[eventType]}</td>
              {NOTIFICATION_CHANNELS.map((channel) => {
                const enabled = preferences[eventType]?.[channel] ?? true;
                return (
                  <td key={channel} className="py-2.5 px-3 text-center">
                    <input
                      type="checkbox"
                      data-testid={`pref-${eventType}-${channel}`}
                      checked={enabled}
                      onChange={() => handleTogglePreference(eventType, channel, enabled)}
                      className="cursor-pointer"
                    />
                  </td>
                );
              })}
              <td className="py-2.5 px-3 text-right space-x-1">
                <button onClick={() => handleToggleRow(eventType, true)} className="text-[10px] text-[#a1e8a2] hover:underline cursor-pointer">{t('customer.notifications.preferences.selectAll')}</button>
                <button onClick={() => handleToggleRow(eventType, false)} className="text-[10px] text-[#ffb4ab] hover:underline cursor-pointer">{t('customer.notifications.preferences.disableAll')}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-6 pt-4 border-t border-[#514532]/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-[11px] font-bold text-[#e5e2e1] uppercase">{t('customer.notifications.preferences.muteTitle')}</h4>
          {mutes.length > 0 ? (
            <ul className="text-[11px] text-[#d5c4ab] mt-1 space-y-0.5">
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
            <p className="text-[11px] text-[#d5c4ab]/60 mt-1">{t('customer.notifications.preferences.noActiveMutes')}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            data-testid="mute-minutes-input"
            value={muteMinutes}
            onChange={(e) => setMuteMinutes(e.target.value)}
            className="w-20 bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]"
          />
          <span className="text-[11px] text-[#d5c4ab]">{t('customer.notifications.preferences.minutesUnit')}</span>
          <button data-testid="mute-all" onClick={handleMuteAll} className="px-3 py-2 bg-[#20201f] hover:bg-[#2a2a2a] border border-[#514532]/30 text-[#d5c4ab] rounded-md text-[11px] font-bold cursor-pointer">
            {t('customer.notifications.preferences.muteAllBtn')}
          </button>
        </div>
      </div>
    </div>
  );
};
