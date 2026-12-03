import React, { useEffect, useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext';
import { ALARM_STATUS_LABELS, fetchAlarm, fetchAlarms, fetchTenantUsers, snoozeAlarm, updateAlarm } from '../../hooks/useAlarms';
import {
  NOTIFICATION_CHANNELS,
  createMute,
  fetchActiveMutes,
  fetchNotificationPreferences,
  setNotificationPreference
} from '../../hooks/useNotificationPreferences';
import { Alarm, AlarmStatus, TenantUser, UserNotificationMute } from '../../types';
import { enableAlertSound, isAlertSoundEnabled } from '../../utils/alertSound';
import { AlarmDetailModal } from './notifications/AlarmDetailModal';
import { AlarmFiltersBar } from './notifications/AlarmFiltersBar';
import { AlarmTable } from './notifications/AlarmTable';
import { NotificationPreferencesCard } from './notifications/NotificationPreferencesCard';

/**
 * FE-815 (#146) — Alarm/anomali merkezi ve bildirim tercihleri. AI-507
 * (birleşik alarm yaşam döngüsü: gruplama/durum/atama/susturma/eskalasyon)
 * + NOTIF-1605 (kullanıcı bazlı kanal tercihi + sessize alma) ZATEN TAMDI —
 * bu sayfa önceden tanks'tan TÜRETİLMİŞ bir mock'tu (gerçek /alarms ucunu
 * hiç kullanmıyordu), Teknik Yığın'ın işaret ettiği ÜZERİNE yeniden yazıldı.
 */
export const NotificationsPage: React.FC = () => {
  const { t } = useTranslation();
  const { showToast, sites, clearUnreadAlarmCount } = useApp();

  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [isLoadingAlarms, setIsLoadingAlarms] = useState(true);
  const [users, setUsers] = useState<TenantUser[]>([]);
  const userLabel = (id: string | null) => (id ? users.find(u => u.id === id)?.username ?? id : '—');

  const [severityFilter, setSeverityFilter] = useState('TÜMÜ');
  const [statusFilter, setStatusFilter] = useState('TÜMÜ');
  const [siteFilter, setSiteFilter] = useState('TÜMÜ');
  // FE-815 Teknik Not: "Alarm listesi varsayılan olarak açık alarmları
  // göstermelidir. Kapalılar filtreyle gelmelidir."
  const [includeResolved, setIncludeResolved] = useState(false);

  const [selectedAlarm, setSelectedAlarm] = useState<Alarm | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [resolutionNote, setResolutionNote] = useState('');
  const [assigneeSelect, setAssigneeSelect] = useState('');
  const [snoozeMinutes, setSnoozeMinutes] = useState('60');
  const [isSavingAlarm, setIsSavingAlarm] = useState(false);

  const [preferences, setPreferences] = useState<Record<string, Record<string, boolean>>>({});
  const [mutes, setMutes] = useState<UserNotificationMute[]>([]);
  const [muteMinutes, setMuteMinutes] = useState('60');
  const [soundEnabled, setSoundEnabled] = useState(isAlertSoundEnabled());

  const loadAlarms = async () => {
    setIsLoadingAlarms(true);
    try {
      const rows = await fetchAlarms({
        severity: severityFilter !== 'TÜMÜ' ? severityFilter : undefined,
        status: statusFilter !== 'TÜMÜ' ? (statusFilter as AlarmStatus) : undefined,
        siteName: siteFilter !== 'TÜMÜ' ? siteFilter : undefined,
        includeResolved,
        includeSnoozed: true
      });
      setAlarms(rows);
    } catch (err: any) {
      showToast(t('customer.notifications.toasts.loadAlarmsError', { message: err.message }), 'error');
    } finally {
      setIsLoadingAlarms(false);
    }
  };

  useEffect(() => {
    clearUnreadAlarmCount();
    // FE-817: üçü de ÖNCEDEN hatayı tamamen SESSİZCE yutuyordu (`.catch(() =>
    // {})`) — bu sayfanın kendi `loadAlarms`'ı (yukarıda) zaten hata toast'ı
    // gösterdiğinden, aynı tutarlılık burada da uygulanıyor; kullanıcı en
    // azından bir şeyin başarısız olduğunu görür (örn. atama listesi boş
    // kalır ama neden boş olduğunu anlayamazdı).
    fetchTenantUsers().then(setUsers).catch((err) => showToast(t('customer.notifications.toasts.loadUsersError', { message: err.message }), 'error'));
    fetchNotificationPreferences().then((rows) => {
      const map: Record<string, Record<string, boolean>> = {};
      for (const row of rows) {
        if (!map[row.eventType]) map[row.eventType] = {};
        map[row.eventType][row.channel] = row.enabled;
      }
      setPreferences(map);
    }).catch((err) => showToast(t('customer.notifications.toasts.loadPreferencesError', { message: err.message }), 'error'));
    fetchActiveMutes().then(setMutes).catch((err) => showToast(t('customer.notifications.toasts.loadMutesError', { message: err.message }), 'error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadAlarms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [severityFilter, statusFilter, siteFilter, includeResolved]);

  const openDetail = async (alarm: Alarm) => {
    setIsLoadingDetail(true);
    setSelectedAlarm(alarm);
    setResolutionNote('');
    setAssigneeSelect(alarm.assigneeId || '');
    try {
      setSelectedAlarm(await fetchAlarm(alarm.id));
    } catch (err: any) {
      showToast(t('customer.notifications.toasts.loadDetailError', { message: err.message }), 'error');
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleAssign = async () => {
    if (!selectedAlarm) return;
    setIsSavingAlarm(true);
    try {
      const updated = await updateAlarm(selectedAlarm.id, { assigneeId: assigneeSelect || null });
      setSelectedAlarm(prev => prev ? { ...prev, ...updated } : updated);
      await loadAlarms();
      showToast(t('customer.notifications.toasts.assigned'));
    } catch (err: any) {
      showToast(t('customer.notifications.toasts.assignError', { message: err.message }), 'error');
    } finally {
      setIsSavingAlarm(false);
    }
  };

  // FE-815 AC: "Alarmlar ... kapatılabilmelidir." Backend RESOLVED/
  // FALSE_POSITIVE için resolutionNote (≥3 karakter) ZORUNLU kılıyor — aynı
  // kısıt burada da (sunucuya boş istek atmadan) uygulanıyor.
  const handleStatusChange = async (status: AlarmStatus) => {
    if (!selectedAlarm) return;
    const terminal = status === 'RESOLVED' || status === 'FALSE_POSITIVE';
    if (terminal && resolutionNote.trim().length < 3) {
      showToast(t('customer.notifications.toasts.resolutionNoteRequired'), 'error');
      return;
    }
    setIsSavingAlarm(true);
    try {
      const updated = await updateAlarm(selectedAlarm.id, { status, resolutionNote: terminal ? resolutionNote.trim() : undefined });
      setSelectedAlarm(prev => prev ? { ...prev, ...updated } : updated);
      await loadAlarms();
      showToast(t('customer.notifications.toasts.statusUpdated', { status: ALARM_STATUS_LABELS[status] }));
    } catch (err: any) {
      showToast(t('customer.notifications.toasts.statusUpdateError', { message: err.message }), 'error');
    } finally {
      setIsSavingAlarm(false);
    }
  };

  const handleSnooze = async () => {
    if (!selectedAlarm) return;
    const minutes = Number(snoozeMinutes);
    if (!minutes || minutes <= 0) return;
    setIsSavingAlarm(true);
    try {
      const updated = await snoozeAlarm(selectedAlarm.id, minutes);
      setSelectedAlarm(prev => prev ? { ...prev, ...updated } : updated);
      await loadAlarms();
      showToast(t('customer.notifications.toasts.snoozed', { count: minutes }));
    } catch (err: any) {
      showToast(t('customer.notifications.toasts.snoozeError', { message: err.message }), 'error');
    } finally {
      setIsSavingAlarm(false);
    }
  };

  const handleTogglePreference = async (eventType: string, channel: string, current: boolean) => {
    setPreferences(prev => ({ ...prev, [eventType]: { ...prev[eventType], [channel]: !current } }));
    try {
      await setNotificationPreference(eventType, channel as any, !current);
    } catch (err: any) {
      showToast(t('customer.notifications.toasts.savePreferenceError', { message: err.message }), 'error');
      setPreferences(prev => ({ ...prev, [eventType]: { ...prev[eventType], [channel]: current } }));
    }
  };

  const handleToggleRow = async (eventType: string, enable: boolean) => {
    for (const channel of NOTIFICATION_CHANNELS) {
      const cur = preferences[eventType]?.[channel] ?? true;
      if (cur !== enable) await handleTogglePreference(eventType, channel, cur);
    }
  };

  const handleMuteAll = async () => {
    const minutes = Number(muteMinutes);
    if (!minutes || minutes <= 0) return;
    try {
      await createMute(null, minutes);
      setMutes(await fetchActiveMutes());
      showToast(t('customer.notifications.toasts.mutedAll', { count: minutes }));
    } catch (err: any) {
      showToast(t('customer.notifications.toasts.muteError', { message: err.message }), 'error');
    }
  };

  const handleEnableSound = () => {
    enableAlertSound();
    setSoundEnabled(true);
    showToast(t('customer.notifications.toasts.soundEnabled'));
  };

  const siteOptions = useMemo(() => ['TÜMÜ', ...sites], [sites]);
  const openCount = alarms.filter(a => !['RESOLVED', 'FALSE_POSITIVE'].includes(a.status)).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 bg-[#1c1b1b] border border-[#514532]/25 p-6 rounded-xl">
        <div className="space-y-1">
          <span className="text-xs font-mono font-bold text-[#ffdca1] uppercase tracking-widest block">{t('customer.notifications.eyebrow')}</span>
          <h1 className="text-2xl font-black text-[#e5e2e1] uppercase tracking-tight">{t('customer.notifications.title')}</h1>
          <p className="text-xs text-[#d5c4ab]">
            <Trans
              i18nKey="customer.notifications.headerSubtitle"
              count={openCount}
              values={{ count: openCount }}
              components={{ strong: <strong className="text-[#ffdca1]" /> }}
            />
          </p>
        </div>
        {!soundEnabled && (
          <button
            data-testid="enable-sound"
            onClick={handleEnableSound}
            className="px-4 py-2.5 bg-[#20201f] hover:bg-[#2a2a2a] border border-[#514532]/30 text-[#d5c4ab] hover:text-[#ffdca1] rounded-xl text-xs font-bold flex items-center space-x-2 cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-base">volume_up</span>
            <span>{t('customer.notifications.enableSoundBtn')}</span>
          </button>
        )}
      </div>

      {/* Filtre Çubuğu */}
      <AlarmFiltersBar
        severityFilter={severityFilter}
        setSeverityFilter={setSeverityFilter}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        siteFilter={siteFilter}
        setSiteFilter={setSiteFilter}
        siteOptions={siteOptions}
        includeResolved={includeResolved}
        setIncludeResolved={setIncludeResolved}
      />

      {/* Alarm Listesi */}
      <AlarmTable
        isLoadingAlarms={isLoadingAlarms}
        alarms={alarms}
        openDetail={openDetail}
        userLabel={userLabel}
      />

      {/* Bildirim Tercihleri */}
      <NotificationPreferencesCard
        preferences={preferences}
        handleTogglePreference={handleTogglePreference}
        handleToggleRow={handleToggleRow}
        mutes={mutes}
        muteMinutes={muteMinutes}
        setMuteMinutes={setMuteMinutes}
        handleMuteAll={handleMuteAll}
      />

      {/* Alarm Detayı */}
      {selectedAlarm && (
        <AlarmDetailModal
          selectedAlarm={selectedAlarm}
          setSelectedAlarm={setSelectedAlarm}
          isLoadingDetail={isLoadingDetail}
          assigneeSelect={assigneeSelect}
          setAssigneeSelect={setAssigneeSelect}
          users={users}
          handleAssign={handleAssign}
          isSavingAlarm={isSavingAlarm}
          snoozeMinutes={snoozeMinutes}
          setSnoozeMinutes={setSnoozeMinutes}
          handleSnooze={handleSnooze}
          handleStatusChange={handleStatusChange}
          resolutionNote={resolutionNote}
          setResolutionNote={setResolutionNote}
        />
      )}
    </div>
  );
};
