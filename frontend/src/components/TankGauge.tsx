import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Database, Trash2, Upload, Edit3 } from 'lucide-react';
import { Tank } from '../types';
import { formatLiters } from '../utils/format';

interface TankGaugeProps {
  tank: Tank;
  index?: number;
  variant?: 'compact' | 'detailed';
  siteFilter?: string;
  refreshKey?: number;
  onEdit?: (tank: Tank) => void;
  onDelete?: (tank: Tank) => void;
  onUploadStrapping?: (tank: Tank) => void;
}

export const TankGauge: React.FC<TankGaugeProps> = ({
  tank,
  index = 0,
  variant = 'detailed',
  siteFilter = 'TÜMÜ',
  refreshKey = 0,
  onEdit,
  onDelete,
  onUploadStrapping
}) => {
  const { t } = useTranslation();
  const [displayLiters, setDisplayLiters] = useState(tank.currentLevelLiters);
  const [displayPct, setDisplayPct] = useState(0);

  const pct = tank.capacityLiters > 0
    ? Math.min(100, Math.max(0, Math.round((tank.currentLevelLiters / tank.capacityLiters) * 100)))
    : 0;
  const isCritical = pct < 20;
  const isWarning = pct >= 20 && pct < 40;
  const isAdblue = tank.name.toLowerCase().includes('adblue') || tank.fuelType.toLowerCase().includes('adblue');

  useEffect(() => {
    setDisplayLiters(0);
    setDisplayPct(0);

    const staggerDelayMs = index * 80;
    const durationMs = 800;
    const startTime = performance.now();
    let animationFrameId: number;

    const timeoutId = setTimeout(() => {
      const targetLiters = tank.currentLevelLiters;
      const targetPct = pct;

      const step = (currentTime: number) => {
        const elapsed = currentTime - (startTime + staggerDelayMs);
        if (elapsed <= 0) {
          animationFrameId = requestAnimationFrame(step);
          return;
        }
        const progress = Math.min(1, elapsed / durationMs);
        const easedProgress = 1 - Math.pow(1 - progress, 3);
        setDisplayLiters(Math.round(targetLiters * easedProgress));
        setDisplayPct(Math.round(targetPct * easedProgress));
        if (progress < 1) {
          animationFrameId = requestAnimationFrame(step);
        }
      };

      animationFrameId = requestAnimationFrame(step);
    }, staggerDelayMs);

    return () => {
      clearTimeout(timeoutId);
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
    };
  }, [tank.currentLevelLiters, tank.capacityLiters, siteFilter, index, pct, refreshKey]);

  const fluidGradient = isCritical
    ? 'from-red-600 to-red-400'
    : isWarning
      ? 'from-secondary-container to-amber-400'
      : isAdblue
        ? 'from-sky-600 to-sky-400'
        : 'from-primary to-[#43a3be]';

  const statusLabel = isCritical
    ? t('components.tankGauge.statusCriticalUpper')
    : isWarning
      ? t('components.tankGauge.statusWarningUpper')
      : t('components.tankGauge.statusSafeUpper');
  const staggerDelaySec = (index * 80) / 1000;

  // COMPACT Variant — Kuşak Beton Dashboard Depo Rezerv Durumları stili
  if (variant === 'compact') {
    return (
      <div className="flex flex-col items-center shrink-0 min-w-[96px] group/tank">
        <div className="relative w-16 h-36 bg-surface-container-lowest border-4 border-surface-container-highest rounded-b-xl flex items-end overflow-hidden p-0.5 cursor-help">
          <motion.div
            initial={{ height: '0%' }}
            animate={{ height: `${pct}%` }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: staggerDelaySec }}
            className={`w-full bg-gradient-to-t transition-all duration-1000 relative ${fluidGradient}`}
          >
            <div className="absolute top-0 left-0 w-full h-1 bg-white/20" />
          </motion.div>
          {/* Hover Overlay */}
          <div className="absolute inset-0 bg-black/85 opacity-0 group-hover/tank:opacity-100 transition-opacity flex flex-col items-center justify-center text-center p-1">
            <p className="text-[8px] font-bold text-white/70 uppercase tracking-wider">{t('components.tankGauge.capacityLabel')}</p>
            <p className="text-[10px] font-black text-white">{formatLiters(tank.capacityLiters, 0)}</p>
            <p className="text-[9px] font-bold text-primary mt-0.5">{t('components.tankGauge.percentValue', { value: displayPct })}</p>
          </div>
        </div>
        <div className="mt-3 text-center w-full">
          <p className="text-[9px] text-on-surface-variant font-black uppercase tracking-widest truncate max-w-[120px] mx-auto" title={tank.name}>
            {tank.name}
          </p>
          <p className={`text-sm font-black mt-0.5 ${isCritical ? 'text-red-500' : isAdblue ? 'text-sky-700' : 'text-primary'}`}>
            {formatLiters(displayLiters, 0)}
          </p>
          <div className={`mt-1 px-1.5 py-0.5 text-[8px] font-black uppercase border tracking-widest inline-block rounded ${
            isCritical
              ? 'bg-red-500/10 border-red-500/20 text-red-500'
              : isWarning
                ? 'bg-amber-500/10 border-amber-500/20 text-amber-700'
                : isAdblue
                  ? 'bg-blue-400/10 border-blue-400/20 text-sky-700'
                  : 'bg-primary-container/10 border-primary/20 text-primary'
          }`}>
            {statusLabel}
          </div>
        </div>
      </div>
    );
  }

  // DETAILED Variant — Kuşak Beton TankStatus.tsx stili
  const tankCode = tank.name.includes('(')
    ? tank.name.substring(tank.name.indexOf('(') + 1, tank.name.indexOf(')'))
    : `T-0${index + 1}`;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: staggerDelaySec }}
      data-testid="tank-card"
      data-tank-name={tank.name}
      className="bg-surface-container-low p-8 rounded-xl border border-outline-variant/10 hover:border-outline-variant/30 flex flex-col items-center relative overflow-hidden transition-colors"
    >
      {isCritical && (
        <div className="absolute top-0 right-0 bg-red-500 text-white px-4 py-1 text-[10px] font-black uppercase tracking-widest rotate-45 translate-x-4 translate-y-2 pointer-events-none">
          {t('components.tankGauge.statusCriticalUpper')}
        </div>
      )}

      {/* Üst Satır */}
      <div className="w-full flex justify-between items-start mb-6">
        <div className="min-w-0 pr-2">
          <span className="text-[10px] font-black text-primary uppercase tracking-[0.2em] block">
            {tankCode} • {tank.siteName}
          </span>
          <h3 className="text-lg font-bold text-on-surface mt-1 truncate" title={tank.name}>
            {tank.name}
          </h3>
          <p className="text-[11px] text-on-surface-variant font-medium mt-0.5">
            {tank.fuelType} • <span className="text-primary font-bold">{t('components.tankGauge.temperatureValue', { value: tank.temperatureC })}</span>
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onUploadStrapping && (
            <button
              type="button"
              onClick={() => onUploadStrapping(tank)}
              title={t('components.tankGauge.uploadStrappingTitle')}
              aria-label={t('components.tankGauge.uploadStrappingAriaLabel')}
              data-testid="tank-strapping-upload-open"
              className="p-1.5 text-on-surface-variant hover:text-primary hover:bg-surface-bright rounded transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
            </button>
          )}
          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(tank)}
              title={t('components.tankGauge.editTankTitle')}
              aria-label={t('components.tankGauge.editTankAriaLabel')}
              className="p-1.5 text-on-surface-variant hover:text-primary hover:bg-surface-bright rounded transition-colors cursor-pointer"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(tank)}
              title={t('components.tankGauge.deleteTankTitle')}
              aria-label={t('components.tankGauge.deleteTankTitle')}
              className="p-1.5 hover:bg-red-500/10 text-on-surface-variant hover:text-red-500 rounded transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <Database className={`w-5 h-5 shrink-0 ml-1 ${isCritical ? 'text-red-500' : 'text-primary'}`} />
        </div>
      </div>

      {/* Tank Visualization (Kuşak Beton flat-top rounded-bottom industrial cylinder) */}
      <div className="relative w-32 h-64 bg-surface-container-lowest border-4 border-surface-container-highest rounded-b-3xl flex items-end overflow-hidden p-1 my-2">
        <motion.div
          initial={{ height: 0 }}
          animate={{ height: `${pct}%` }}
          transition={{ duration: 1.0, ease: 'easeOut', delay: staggerDelaySec }}
          className={`w-full bg-gradient-to-t transition-all duration-1000 relative ${fluidGradient}`}
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-white/20 animate-pulse" />
        </motion.div>

        {/* Measurement Lines */}
        <div className="absolute inset-0 flex flex-col justify-between py-4 px-2 pointer-events-none opacity-45">
          {[100, 75, 50, 25, 0].map((line) => (
            <div key={line} className="w-full border-t border-on-surface-variant/40 flex justify-end">
              <span className="text-[8px] font-bold text-on-surface-variant pr-1">{t('components.tankGauge.percentValue', { value: line })}</span>
            </div>
          ))}
        </div>

        {/* Center Percentage */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span className="font-mono font-black text-xl text-on-surface bg-surface-container-low/90 border border-outline-variant/20 px-2.5 py-0.5 rounded-full shadow-xs">
            {t('components.tankGauge.percentValue', { value: displayPct })}
          </span>
        </div>
      </div>

      {/* Alt Bilgi Alanı */}
      <div className="w-full grid grid-cols-2 gap-4 pt-6 mt-4 border-t border-outline-variant/10 text-xs">
        <div className="space-y-2">
          <div>
            <span className="text-[10px] text-on-surface-variant font-bold block uppercase tracking-widest">
              {t('components.tankGauge.currentAmount')}
            </span>
            <span className="text-base font-black text-on-surface font-mono">
              {formatLiters(displayLiters, 0)}
            </span>
          </div>
          <div>
            <span className="text-[10px] text-on-surface-variant font-bold block uppercase tracking-widest">
              {t('components.tankGauge.lastRefill')}
            </span>
            <span className="text-xs text-on-surface font-semibold font-mono">
              {tank.lastRefillDate}
            </span>
          </div>
        </div>

        <div className="space-y-2 text-right">
          <div>
            <span className="text-[10px] text-on-surface-variant font-bold block uppercase tracking-widest">
              {t('components.tankGauge.capacity')}
            </span>
            <span className="text-base font-black text-on-surface font-mono">
              {formatLiters(tank.capacityLiters, 0)}
            </span>
          </div>
          <div>
            <span className="text-[10px] text-on-surface-variant font-bold block uppercase tracking-widest">
              {t('components.tankGauge.status')}
            </span>
            <span className={`inline-block text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded border ${
              isCritical
                ? 'bg-red-500/10 border-red-500/20 text-red-500'
                : isWarning
                  ? 'bg-amber-500/10 border-amber-500/20 text-amber-700'
                  : 'bg-primary-container/10 border-primary/20 text-primary'
            }`}>
              {isCritical
                ? t('components.tankGauge.statusCritical')
                : isWarning
                  ? t('components.tankGauge.statusWarning')
                  : t('components.tankGauge.statusNormal')}
            </span>
          </div>
        </div>
      </div>
    </motion.div>
  );
};
