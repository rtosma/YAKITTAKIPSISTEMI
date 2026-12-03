import React from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { EmptyState } from '../../components/EmptyState';
import { Tank } from '../../types';
import { formatLiters } from '../../utils/format';

interface SiteTankCardsProps {
  siteTanks: Tank[];
}

export const SiteTankCards: React.FC<SiteTankCardsProps> = ({ siteTanks }) => {
  const { t } = useTranslation();

  return (
    <div className="lg:col-span-2 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-extrabold text-[#e5e2e1] uppercase tracking-wider flex items-center space-x-2">
          <span className="material-symbols-outlined text-base text-[#a1e8a2]">oil_barrel</span>
          <span>{t('santiye.tanks.title', { count: siteTanks.length })}</span>
        </h2>
      </div>

      {siteTanks.length === 0 && (
        <EmptyState icon="oil_barrel" title={t('santiye.tanks.emptyTitle')} description={t('santiye.tanks.emptyDescription')} testId="site-tanks-empty" />
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {siteTanks.map((tank) => {
          const percentage = Math.round((tank.currentLevelLiters / tank.capacityLiters) * 100);
          return (
            <motion.div
              key={tank.id}
              data-testid="site-tank"
              data-tank-name={tank.name}
              data-level-liters={tank.currentLevelLiters}
              whileHover={{ y: -2 }}
              className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-5 space-y-4 relative overflow-hidden"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-extrabold text-sm text-[#e5e2e1]">{tank.name}</h3>
                  <p className="text-[10px] text-[#d5c4ab] font-mono">{tank.fuelType}</p>
                </div>
                <span className={`text-[10px] font-mono font-bold px-2.5 py-1 rounded-full border ${
                  tank.status === 'KRİTİK' ? 'bg-[#ffb4ab]/10 border-[#ffb4ab]/40 text-[#ffb4ab]' :
                  tank.status === 'UYARI' ? 'bg-[#ffdca1]/10 border-[#ffdca1]/40 text-[#ffdca1]' :
                  'bg-[#a1e8a2]/10 border-[#a1e8a2]/40 text-[#a1e8a2]'
                }`}>
                  {t('santiye.tanks.filledPercent', { percentage })}
                </span>
              </div>

              {/* Progress Bar */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-mono font-bold">
                  <span className="text-[#e5e2e1]">{formatLiters(tank.currentLevelLiters, 0)}</span>
                  <span className="text-[#d5c4ab]">{formatLiters(tank.capacityLiters, 0)}</span>
                </div>
                <div className="w-full h-3 bg-[#20201f] border border-[#353535] rounded-full overflow-hidden p-0.5">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      percentage < 20 ? 'bg-[#ffb4ab]' : percentage < 40 ? 'bg-[#ffdca1]' : 'bg-[#a1e8a2]'
                    }`}
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#353535] flex items-center justify-between text-[11px] font-mono text-[#d5c4ab]">
                <span className="flex items-center space-x-1">
                  <span className="material-symbols-outlined text-sm">thermostat</span>
                  <span>{tank.temperatureC}°C</span>
                </span>
                <span className="flex items-center space-x-1">
                  <span className="material-symbols-outlined text-sm">sensors</span>
                  <span>{tank.sensorId}</span>
                </span>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};
