import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { fetchFleetComplianceDashboard, FleetComplianceItem } from '../../hooks/useFleetComplianceDashboard';

export const FleetComplianceWidget: React.FC = () => {
  const { t } = useTranslation();
  const { currentUser } = useApp();
  const [items, setItems] = useState<FleetComplianceItem[] | null>(null);

  const canView = !!currentUser && ['SUPER_ADMIN', 'COMPANY_OWNER', 'SITE_MANAGER'].includes(currentUser.role);

  useEffect(() => {
    if (!canView) return;
    fetchFleetComplianceDashboard().then(setItems).catch(() => setItems([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView]);

  if (!canView || items === null) return null;

  const critical = items.filter((i) => i.severity === 'CRITICAL');
  const warning = items.filter((i) => i.severity === 'WARNING');
  const sorted = [...critical, ...warning];

  return (
    <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5 space-y-3.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-on-surface flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-primary" />
          {t('components.fleetCompliance.title')}
        </span>
        {critical.length > 0 && (
          <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200/70">
            {t('components.fleetCompliance.overdueCount', { count: critical.length })}
          </span>
        )}
      </div>

      {sorted.length === 0 ? (
        <p className="text-xs text-on-surface-variant">{t('components.fleetCompliance.allCompliant')}</p>
      ) : (
        <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
          {sorted.map((item) => (
            <div
              key={`${item.vehicleId}-${item.type}-${item.subKey}`}
              data-testid="fleet-compliance-row"
              className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border text-xs ${
                item.severity === 'CRITICAL'
                  ? 'bg-red-50/70 border-red-200/80'
                  : 'bg-amber-50/70 border-amber-200/80'
              }`}
            >
              <div className="min-w-0 flex items-center gap-2">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${item.severity === 'CRITICAL' ? 'bg-red-500' : 'bg-amber-500'}`} />
                <span className={`font-semibold font-mono ${item.severity === 'CRITICAL' ? 'text-red-700' : 'text-amber-800'}`}>
                  {item.vehiclePlate}
                </span>
                <span className="text-on-surface-variant truncate">— {item.label}</span>
              </div>
              <span className="font-mono text-[11px] text-on-surface-variant font-medium shrink-0 tabular-nums">{item.dueInfo}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
