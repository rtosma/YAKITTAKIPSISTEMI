import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchFleetComplianceDashboard, FleetComplianceItem } from '../hooks/useFleetComplianceDashboard';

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
    <div className="bg-surface-container-low border border-outline-variant/10 rounded-lg p-6 space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-black text-on-surface uppercase tracking-[0.2em] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-primary" />
          {t('components.fleetCompliance.title')}
        </span>
        {critical.length > 0 && (
          <span className="text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded bg-red-500/10 text-red-500 border border-red-500/20">
            {t('components.fleetCompliance.overdueCount', { count: critical.length })}
          </span>
        )}
      </div>

      {sorted.length === 0 ? (
        <p className="text-xs text-on-surface-variant font-medium">{t('components.fleetCompliance.allCompliant')}</p>
      ) : (
        <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
          {sorted.map((item) => (
            <div
              key={`${item.vehicleId}-${item.type}-${item.subKey}`}
              data-testid="fleet-compliance-row"
              className={`flex items-center justify-between gap-3 p-3 rounded-lg border text-xs ${
                item.severity === 'CRITICAL'
                  ? 'bg-red-500/10 border-red-500/20 border-l-4 border-l-red-500'
                  : 'bg-amber-500/10 border-amber-500/20 border-l-4 border-l-amber-500'
              }`}
            >
              <div className="min-w-0">
                <span className={`font-black font-mono ${item.severity === 'CRITICAL' ? 'text-red-500' : 'text-amber-700'}`}>
                  {item.vehiclePlate}
                </span>
                <span className="text-on-surface-variant font-medium"> — {item.label}</span>
              </div>
              <span className="font-mono text-[10px] text-on-surface-variant font-bold shrink-0">{item.dueInfo}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
