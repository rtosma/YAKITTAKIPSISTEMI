import React from 'react';
import { useTranslation } from 'react-i18next';
import { Database, Thermometer, Cpu } from 'lucide-react';
import { EmptyState } from '../../components/ui/EmptyState';
import { Tank } from '../../types';
import { formatLiters } from '../../utils/format';

interface SiteTankCardsProps {
  siteTanks: Tank[];
}

export const SiteTankCards: React.FC<SiteTankCardsProps> = ({ siteTanks }) => {
  const { t } = useTranslation();

  return (
    <div className="lg:col-span-2 bg-surface-container-low border border-slate-200/90 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-on-surface flex items-center gap-2">
          <Database className="w-4 h-4 text-primary" />
          <span>{t('santiye.tanks.title', { count: siteTanks.length })}</span>
        </h2>
      </div>

      {siteTanks.length === 0 && (
        <EmptyState icon="oil_barrel" title={t('santiye.tanks.emptyTitle')} description={t('santiye.tanks.emptyDescription')} testId="site-tanks-empty" />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {siteTanks.map((tank) => {
          const percentage = tank.capacityLiters > 0 ? Math.round((tank.currentLevelLiters / tank.capacityLiters) * 100) : 0;
          const isCritical = tank.status === 'KRİTİK' || percentage < 20;
          const isWarning = tank.status === 'UYARI' || (percentage >= 20 && percentage < 40);

          return (
            <div
              key={tank.id}
              data-testid="site-tank"
              data-tank-name={tank.name}
              data-level-liters={tank.currentLevelLiters}
              className={`bg-slate-50/60 border ${isCritical ? 'border-red-200' : 'border-slate-200/80'} rounded-xl p-4 space-y-3.5 relative overflow-hidden`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-sm text-on-surface">{tank.name}</h3>
                  <p className="text-xs text-on-surface-variant mt-0.5">{tank.fuelType}</p>
                </div>
                <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full tabular-nums ${
                  isCritical
                    ? 'bg-red-50 text-red-600'
                    : isWarning
                      ? 'bg-amber-50 text-amber-700'
                      : 'bg-primary/8 text-primary'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${isCritical ? 'bg-red-500' : isWarning ? 'bg-amber-500' : 'bg-primary'}`} />
                  {t('santiye.tanks.filledPercent', { percentage })}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-mono tabular-nums">
                  <span className="text-on-surface font-semibold">{formatLiters(tank.currentLevelLiters, 0)}</span>
                  <span className="text-on-surface-variant">{formatLiters(tank.capacityLiters, 0)}</span>
                </div>
                <div className="w-full h-2 bg-slate-200/80 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      isCritical
                        ? 'bg-red-500'
                        : isWarning
                          ? 'bg-amber-500'
                          : 'bg-primary'
                    }`}
                    style={{ width: `${Math.min(100, percentage)}%` }}
                  />
                </div>
              </div>

              <div className="pt-2.5 border-t border-slate-200/70 flex items-center justify-between text-[11px] font-mono text-on-surface-variant tabular-nums">
                <span className="flex items-center gap-1">
                  <Thermometer className="w-3.5 h-3.5 text-primary" />
                  <span>{tank.temperatureC}°C</span>
                </span>
                <span className="flex items-center gap-1">
                  <Cpu className="w-3.5 h-3.5 text-on-surface-variant" />
                  <span>{tank.sensorId}</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
