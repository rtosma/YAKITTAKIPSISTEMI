import React, { useEffect, useMemo, useState } from 'react';
import { Volume2 } from 'lucide-react';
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
      showToast(`Alarmlar getirilirken hata: ${err.message}`, 'error');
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
    fetchTenantUsers().then(setUsers).catch((err) => showToast(`Kullanıcı listesi getirilirken hata: ${err.message}`, 'error'));
    fetchNotificationPreferences().then((rows) => {
      const map: Record<string, Record<string, boolean>> = {};
      for (const row of rows) {
        if (!map[row.eventType]) map[row.eventType] = {};
        map[row.eventType][row.channel] = row.enabled;
      }
      setPreferences(map);
    }).catch((err) => showToast(`Bildirim tercihleri getirilirken hata: ${err.message}`, 'error'));
    fetchActiveMutes().then(setMutes).catch((err) => showToast(`Sessize alınanlar getirilirken hata: ${err.message}`, 'error'));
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
      showToast(`Alarm detayı getirilirken hata: ${err.message}`, 'error');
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
      showToast('Alarm atandı.');
    } catch (err: any) {
      showToast(`Atama sırasında hata: ${err.message}`, 'error');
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
      showToast('Çözüm notu en az 3 karakter olmalıdır.', 'error');
      return;
    }
    setIsSavingAlarm(true);
    try {
      const updated = await updateAlarm(selectedAlarm.id, { status, resolutionNote: terminal ? resolutionNote.trim() : undefined });
      setSelectedAlarm(prev => prev ? { ...prev, ...updated } : updated);
      await loadAlarms();
      showToast(`Alarm durumu güncellendi: ${ALARM_STATUS_LABELS[status]}`);
    } catch (err: any) {
      showToast(`Durum güncellenirken hata: ${err.message}`, 'error');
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
      showToast(`Alarm ${minutes} dakika susturuldu.`);
    } catch (err: any) {
      showToast(`Susturma sırasında hata: ${err.message}`, 'error');
    } finally {
      setIsSavingAlarm(false);
    }
  };

  const handleTogglePreference = async (eventType: string, channel: string, current: boolean) => {
    setPreferences(prev => ({ ...prev, [eventType]: { ...prev[eventType], [channel]: !current } }));
    try {
      await setNotificationPreference(eventType, channel as any, !current);
    } catch (err: any) {
      showToast(`Tercih kaydedilirken hata: ${err.message}`, 'error');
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
      showToast(`Tüm bildirimler ${minutes} dakika sessize alındı.`);
    } catch (err: any) {
      showToast(`Sessize alma sırasında hata: ${err.message}`, 'error');
    }
  };

  const handleEnableSound = () => {
    enableAlertSound();
    setSoundEnabled(true);
    showToast('Sesli uyarılar etkinleştirildi.');
  };

  const siteOptions = useMemo(() => ['TÜMÜ', ...sites], [sites]);
  const openCount = alarms.filter(a => !['RESOLVED', 'FALSE_POSITIVE'].includes(a.status)).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div>
          <span className="text-[10px] font-black text-primary uppercase tracking-[0.2em] block mb-1">ALARM/ANOMALİ MERKEZİ</span>
          <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase">BİLDİRİMLER</h1>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">
              <strong className="text-primary">{openCount}</strong> açık alarm — hırsızlık/anomali/stok/bakım/mevzuat kaynaklı tüm uyarılar tek yerde.
            </p>
          </div>
        </div>
        {!soundEnabled && (
          <button
            data-testid="enable-sound"
            onClick={handleEnableSound}
            className="px-4 py-2.5 bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant hover:text-primary rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer shrink-0"
          >
            <Volume2 className="w-4 h-4" />
            <span>Sesli Uyarıları Etkinleştir</span>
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
