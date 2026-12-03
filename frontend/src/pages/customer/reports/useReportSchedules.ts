import React, { useCallback, useEffect, useState } from 'react';
import { ShowToast } from '../../../context/appContextTypes';
import { fetchTenantUsers } from '../../../hooks/useAlarms';
import {
  createReportSchedule,
  deleteReportSchedule,
  fetchReportDeliveries,
  fetchReportSchedules,
  updateReportSchedule
} from '../../../hooks/useReports';
import { t } from '../../../i18n';
import { ReportDelivery, ReportSchedule, ReportSchedulePeriod, TenantUser } from '../../../types';
import { ReportTab } from './reportTabs';

interface UseReportSchedulesDeps {
  showToast: ShowToast;
  activeTab: ReportTab;
}

/** Zamanlanmış raporlar (REP-705). */
export function useReportSchedules({ showToast, activeTab }: UseReportSchedulesDeps) {
  // ── Zamanlanmış raporlar (REP-705) ──
  const [schedules, setSchedules] = useState<ReportSchedule[]>([]);
  const [isLoadingSchedules, setIsLoadingSchedules] = useState(false);
  const [users, setUsers] = useState<TenantUser[]>([]);
  const [expandedScheduleId, setExpandedScheduleId] = useState<string | null>(null);
  const [deliveriesByScheduleId, setDeliveriesByScheduleId] = useState<Record<string, ReportDelivery[]>>({});
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);

  const [newScheduleReportId, setNewScheduleReportId] = useState('');
  const [newSchedulePeriod, setNewSchedulePeriod] = useState<ReportSchedulePeriod>('DAILY');
  const [newScheduleHour, setNewScheduleHour] = useState(7);
  const [newScheduleDayOfWeek, setNewScheduleDayOfWeek] = useState(1);
  const [newScheduleDayOfMonth, setNewScheduleDayOfMonth] = useState(1);
  const [newScheduleRecipients, setNewScheduleRecipients] = useState<string[]>([]);
  const [newScheduleSkipIfEmpty, setNewScheduleSkipIfEmpty] = useState(true);

  const loadSchedules = useCallback(() => {
    setIsLoadingSchedules(true);
    fetchReportSchedules()
      .then(setSchedules)
      .catch((err) => showToast(err.message || t('customer.reports.schedules.toasts.loadError'), 'error'))
      .finally(() => setIsLoadingSchedules(false));
  }, []);

  useEffect(() => {
    if (activeTab !== 'schedules') return;
    loadSchedules();
    if (users.length === 0) {
      fetchTenantUsers().then(setUsers).catch(() => { /* kullanıcı listesi opsiyonel yardımcı, sessiz geç */ });
    }
  }, [activeTab, loadSchedules, users.length]);

  const toggleRecipient = (userId: string) => {
    setNewScheduleRecipients((prev) => (prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]));
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newScheduleReportId || newScheduleRecipients.length === 0) {
      showToast(t('customer.reports.schedules.toasts.missingFields'), 'warning');
      return;
    }
    setIsSavingSchedule(true);
    try {
      await createReportSchedule({
        reportId: newScheduleReportId,
        periodType: newSchedulePeriod,
        sendHourLocal: newScheduleHour,
        dayOfWeek: newSchedulePeriod === 'WEEKLY' ? newScheduleDayOfWeek : undefined,
        dayOfMonth: newSchedulePeriod === 'MONTHLY' ? newScheduleDayOfMonth : undefined,
        recipientUserIds: newScheduleRecipients,
        skipIfEmpty: newScheduleSkipIfEmpty
      });
      showToast(t('customer.reports.schedules.toasts.created'), 'success');
      setNewScheduleReportId('');
      setNewScheduleRecipients([]);
      loadSchedules();
    } catch (err: any) {
      showToast(err.message || t('customer.reports.schedules.toasts.createError'), 'error');
    } finally {
      setIsSavingSchedule(false);
    }
  };

  const handleToggleEnabled = async (schedule: ReportSchedule) => {
    try {
      await updateReportSchedule(schedule.id, { enabled: !schedule.enabled });
      loadSchedules();
    } catch (err: any) {
      showToast(err.message || t('customer.reports.schedules.toasts.updateError'), 'error');
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    if (!window.confirm(t('customer.reports.schedules.toasts.deleteConfirm'))) return;
    try {
      await deleteReportSchedule(id);
      showToast(t('customer.reports.schedules.toasts.deleted'), 'success');
      loadSchedules();
    } catch (err: any) {
      showToast(err.message || t('customer.reports.schedules.toasts.deleteError'), 'error');
    }
  };

  const handleExpandDeliveries = (scheduleId: string) => {
    if (expandedScheduleId === scheduleId) { setExpandedScheduleId(null); return; }
    setExpandedScheduleId(scheduleId);
    if (!deliveriesByScheduleId[scheduleId]) {
      fetchReportDeliveries(scheduleId)
        .then((rows) => setDeliveriesByScheduleId((prev) => ({ ...prev, [scheduleId]: rows })))
        .catch((err) => showToast(err.message || t('customer.reports.schedules.toasts.deliveriesError'), 'error'));
    }
  };

  return {
    schedules,
    isLoadingSchedules,
    users,
    expandedScheduleId,
    deliveriesByScheduleId,
    isSavingSchedule,
    newScheduleReportId,
    setNewScheduleReportId,
    newSchedulePeriod,
    setNewSchedulePeriod,
    newScheduleHour,
    setNewScheduleHour,
    newScheduleDayOfWeek,
    setNewScheduleDayOfWeek,
    newScheduleDayOfMonth,
    setNewScheduleDayOfMonth,
    newScheduleRecipients,
    newScheduleSkipIfEmpty,
    setNewScheduleSkipIfEmpty,
    toggleRecipient,
    handleCreateSchedule,
    handleToggleEnabled,
    handleDeleteSchedule,
    handleExpandDeliveries
  };
}

export type UseReportSchedulesState = ReturnType<typeof useReportSchedules>;
