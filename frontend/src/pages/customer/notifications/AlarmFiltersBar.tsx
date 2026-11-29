import React, { Dispatch, SetStateAction } from 'react';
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
  return (
    <div className="bg-[#1c1b1b] border border-[#514532]/25 p-4 rounded-xl">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="text-[10px] font-mono font-bold text-[#d5c4ab] uppercase block mb-1">Şiddet</label>
          <select data-testid="filter-severity" value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)} className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]">
            <option value="TÜMÜ">Tümü</option>
            <option value="CRITICAL">Kritik</option>
            <option value="WARNING">Uyarı</option>
            <option value="INFO">Bilgi</option>
          </select>
        </div>
        <div>
          <label className="text-[10px] font-mono font-bold text-[#d5c4ab] uppercase block mb-1">Durum</label>
          <select data-testid="filter-status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]">
            <option value="TÜMÜ">Tümü</option>
            {Object.entries(ALARM_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label className="text-[10px] font-mono font-bold text-[#d5c4ab] uppercase block mb-1">Şantiye</label>
          <select data-testid="filter-site" value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)} className="w-full bg-[#0e0e0e] border border-[#514532]/30 text-[#e5e2e1] text-xs rounded-md p-2 focus:outline-none focus:border-[#ffdca1]">
            {siteOptions.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="flex items-end">
          <label className="flex items-center gap-2 text-xs text-[#d5c4ab] cursor-pointer">
            <input type="checkbox" data-testid="filter-include-resolved" checked={includeResolved} onChange={(e) => setIncludeResolved(e.target.checked)} className="cursor-pointer" />
            <span>Çözülenleri de göster</span>
          </label>
        </div>
      </div>
    </div>
  );
};
