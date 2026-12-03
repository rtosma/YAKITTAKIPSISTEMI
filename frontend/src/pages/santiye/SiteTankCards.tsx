import React from 'react';
import { useTranslation } from 'react-i18next';
import { Database, Thermometer, Cpu } from 'lucide-react';
import { EmptyState } from '../../components/EmptyState';
import { Tank } from '../../types';
import { formatLiters } from '../../utils/format';

interface SiteTankCardsProps {
  siteTanks: Tank[];
}

export const SiteTankCards: React.FC<SiteTankCardsProps> = ({ siteTanks }) => {
  const { t } = useTranslation();

  return (
    <div className="lg:col-span-2 bg-surface-container-low border border-outline-variant/10 rounded-lg p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-black text-on-surface uppercase tracking-[0.2em] flex items-center gap-2">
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
              className="bg-surface-container-lowest border border-outline-variant/15 border-l-4 border-l-primary rounded-lg p-5 space-y-4 relative overflow-hidden"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-sm text-on-surface">{tank.name}</h3>
                  <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-wider mt-0.5">{tank.fuelType}</p>
                </div>
                <span className={`text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded border ${
                  isCritical
                    ? 'bg-red-500/10 border-red-500/20 text-red-500'
                    : isWarning
                      ? 'bg-amber-500/10 border-amber-500/20 text-amber-700'
                      : 'bg-primary-container/10 border-primary/20 text-primary'
                }`}>
                  {t('santiye.tanks.filledPercent', { percentage })}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-mono font-bold">
                  <span className="text-primary font-black">{formatLiters(tank.currentLevelLiters, 0)}</span>
                  <span className="text-on-surface-variant">{formatLiters(tank.capacityLiters, 0)}</span>
                </div>
                <div className="w-full h-2.5 bg-surface-container-high rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${
                      isCritical
                        ? 'from-red-600 to-red-400'
                        : isWarning
                          ? 'from-secondary-container to-amber-400'
                          : 'from-primary to-[#43a3be]'
                    }`}
                    style={{ width: `${Math.min(100, percentage)}%` }}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-outline-variant/10 flex items-center justify-between text-[10px] font-mono text-on-surface-variant">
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
