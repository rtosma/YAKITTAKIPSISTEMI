import React, { Dispatch, SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { ALARM_STATUS_LABELS } from '../../../hooks/useAlarms';

interface AlarmFiltersBarProps {
  severityFilter: string;
  setSeverityFilter: Dispatch<SetStateAction<string>>;
  statusFilter: string;
  setStatusFilter: Dispatch<SetStateAction<string>>;
  siteFilter: string;
  setSiteFilter: Dispatch<SetStateAction<string>>;
  siteOptions: string[];
  includeResolved: boolean;
  setIncludeResolved: Dispatch<SetStateAction<boolean>>;
}

export const AlarmFiltersBar: React.FC<AlarmFiltersBarProps> = ({
  severityFilter,
  setSeverityFilter,
  statusFilter,
  setStatusFilter,
  siteFilter,
  setSiteFilter,
  siteOptions,
  includeResolved,
  setIncludeResolved
}) => {
  const { t } = useTranslation();
  return (
    <div className="bg-surface-container-low border border-slate-200/90 p-4 rounded-xl">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="text-xs font-medium text-on-surface-variant block mb-1.5">{t('customer.notifications.filters.severity')}</label>
          <select data-testid="filter-severity" value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)} className="w-full bg-white border border-slate-200 text-on-surface text-xs rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors">
            <option value="TÜMÜ" className="bg-white text-on-surface">{t('common.allLabel')}</option>
            <option value="CRITICAL" className="bg-white text-on-surface">{t('customer.notifications.filters.severityCritical')}</option>
            <option value="WARNING" className="bg-white text-on-surface">{t('customer.notifications.filters.severityWarning')}</option>
            <option value="INFO" className="bg-white text-on-surface">{t('customer.notifications.filters.severityInfo')}</option>
          </select>
        </div>
        <div>
          <label className="text-xs font-medium text-on-surface-variant block mb-1.5">{t('customer.notifications.filters.status')}</label>
          <select data-testid="filter-status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-full bg-white border border-slate-200 text-on-surface text-xs rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors">
            <option value="TÜMÜ" className="bg-white text-on-surface">{t('common.allLabel')}</option>
            {Object.entries(ALARM_STATUS_LABELS).map(([k, v]) => <option key={k} value={k} className="bg-white text-on-surface">{v}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-medium text-on-surface-variant block mb-1.5">{t('customer.notifications.filters.site')}</label>
          <select data-testid="filter-site" value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)} className="w-full bg-white border border-slate-200 text-on-surface text-xs rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors">
            {siteOptions.map(s => <option key={s} value={s} className="bg-white text-on-surface">{s === 'TÜMÜ' ? t('common.all') : s}</option>)}
          </select>
        </div>
        <div className="flex items-end">
          <label className="flex items-center gap-2 text-xs text-on-surface-variant hover:text-on-surface pb-2 transition-colors cursor-pointer">
            <input type="checkbox" data-testid="filter-include-resolved" checked={includeResolved} onChange={(e) => setIncludeResolved(e.target.checked)} className="cursor-pointer accent-primary" />
            <span>{t('customer.notifications.filters.includeResolved')}</span>
          </label>
        </div>
      </div>
    </div>
  );
};
