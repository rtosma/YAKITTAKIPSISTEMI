import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2, Upload, Edit3 } from 'lucide-react';
import { Tank } from '../../types';
import { formatLiters } from '../../utils/format';
import { gsap, useGSAP, prefersReducedMotion, isJsdomEnv } from '../../utils/gsap';
import { SpotlightCard } from '../reactbits';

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
  const skipAnim = prefersReducedMotion() || isJsdomEnv();
  const [displayLiters, setDisplayLiters] = useState(tank.currentLevelLiters);
  const [displayPct, setDisplayPct] = useState(() =>
    tank.capacityLiters > 0
      ? Math.min(100, Math.max(0, Math.round((tank.currentLevelLiters / tank.capacityLiters) * 100)))
      : 0
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const fluidRef = useRef<HTMLDivElement>(null);

  const pct = tank.capacityLiters > 0
    ? Math.min(100, Math.max(0, Math.round((tank.currentLevelLiters / tank.capacityLiters) * 100)))
    : 0;
  const isCritical = pct < 20;
  const isWarning = pct >= 20 && pct < 40;
  const isAdblue = tank.name.toLowerCase().includes('adblue') || tank.fuelType.toLowerCase().includes('adblue');
  const staggerDelaySec = (index * 80) / 1000;

  useGSAP(
    () => {
      if (skipAnim) {
        setDisplayLiters(tank.currentLevelLiters);
        setDisplayPct(pct);
        if (fluidRef.current) {
          if (variant === 'compact') {
            fluidRef.current.style.height = `${pct}%`;
          } else {
            fluidRef.current.style.width = `${pct}%`;
          }
        }
        return;
      }

      if (containerRef.current && variant === 'detailed') {
        gsap.fromTo(
          containerRef.current,
          { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: 0.35, delay: staggerDelaySec, ease: 'power3.out', clearProps: 'transform,opacity' }
        );
      }

      if (fluidRef.current) {
        if (variant === 'compact') {
          gsap.fromTo(
            fluidRef.current,
            { height: '0%' },
            { height: `${pct}%`, duration: 0.55, delay: staggerDelaySec, ease: 'power2.out' }
          );
        } else {
          gsap.fromTo(
            fluidRef.current,
            { width: '0%' },
            { width: `${pct}%`, duration: 0.55, delay: staggerDelaySec, ease: 'power2.out' }
          );
        }
      }

      const counter = { liters: 0, pct: 0 };
      setDisplayLiters(0);
      setDisplayPct(0);
      gsap.to(counter, {
        liters: tank.currentLevelLiters,
        pct,
        duration: 0.55,
        delay: staggerDelaySec,
        ease: 'power2.out',
        onUpdate: () => {
          setDisplayLiters(Math.round(counter.liters));
          setDisplayPct(Math.round(counter.pct));
        }
      });
    },
    { scope: containerRef, dependencies: [tank.currentLevelLiters, tank.capacityLiters, siteFilter, index, pct, refreshKey, variant] }
  );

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

  // COMPACT Variant — Kuşak Beton Dashboard Depo Rezerv Durumları stili
  if (variant === 'compact') {
    return (
      <div ref={containerRef} className="flex flex-col items-center shrink-0 min-w-[96px] group/tank">
        <div className="relative w-16 h-36 bg-surface-container-lowest border-4 border-surface-container-highest rounded-b-xl flex items-end overflow-hidden p-0.5 cursor-help">
          <div
            ref={fluidRef}
            style={{ height: `${pct}%` }}
            className={`w-full bg-gradient-to-t relative ${fluidGradient}`}
          >
            <div className="absolute top-0 left-0 w-full h-1 bg-white/20" />
          </div>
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

  // DETAILED Variant — Sade B2B SaaS yatay seviye çubuklu tank kartı
  const barColor = isCritical
    ? 'bg-red-500'
    : isWarning
      ? 'bg-amber-500'
      : isAdblue
        ? 'bg-sky-600'
        : 'bg-primary';

  const statusPillClass = isCritical
    ? 'bg-red-50 text-red-700'
    : isWarning
      ? 'bg-amber-50 text-amber-700'
      : 'bg-emerald-50 text-emerald-700';

  const statusDotClass = isCritical
    ? 'bg-red-500'
    : isWarning
      ? 'bg-amber-500'
      : 'bg-emerald-500';

  return (
    <div ref={containerRef}>
      <SpotlightCard
        spotlightColor={isCritical ? 'rgba(220, 38, 38, 0.08)' : 'rgba(15, 76, 92, 0.07)'}
        data-testid="tank-card"
        data-tank-name={tank.name}
        className={`bg-surface-container-low rounded-xl border transition-colors overflow-hidden flex flex-col p-5 space-y-4 ${
          isCritical ? 'border-red-200 hover:border-red-300' : 'border-slate-200/90 hover:border-slate-300'
        }`}
      >
        {/* Kart Başlığı */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-on-surface truncate leading-tight" title={tank.name}>
              {tank.name}
            </h3>
            <p className="text-xs text-on-surface-variant truncate mt-0.5">
              {tank.siteName} · {tank.fuelType}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full ${statusPillClass}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${statusDotClass}`} />
              {isCritical
                ? t('components.tankGauge.statusCritical')
                : isWarning
                  ? t('components.tankGauge.statusWarning')
                  : t('components.tankGauge.statusNormal')}
            </span>
            {onUploadStrapping && (
              <button
                type="button"
                onClick={() => onUploadStrapping(tank)}
                title={t('components.tankGauge.uploadStrappingTitle')}
                aria-label={t('components.tankGauge.uploadStrappingAriaLabel')}
                data-testid="tank-strapping-upload-open"
                className="p-1.5 text-on-surface-variant hover:text-primary hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
              </button>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(tank)}
                title={t('components.tankGauge.editTankTitle')}
                aria-label={t('components.tankGauge.editTankAriaLabel')}
                className="p-1.5 text-on-surface-variant hover:text-primary hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(tank)}
                title={t('components.tankGauge.deleteTankTitle')}
                aria-label={t('components.tankGauge.deleteTankTitle')}
                className="p-1.5 text-on-surface-variant hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Yatay Doluluk Metriği + Bar */}
        <div>
          <div className="flex items-baseline justify-between gap-2 mb-2">
            <span className={`font-mono font-semibold text-2xl tracking-tight tabular-nums ${isCritical ? 'text-red-600' : 'text-on-surface'}`}>
              {formatLiters(displayLiters, 0)}
            </span>
            <span className="text-xs font-mono text-on-surface-variant tabular-nums">
              {t('components.tankGauge.percentValue', { value: displayPct })} · {formatLiters(tank.capacityLiters, 0)}
            </span>
          </div>
          <div className={`w-full h-2.5 rounded-full overflow-hidden ${isCritical ? 'bg-red-50' : 'bg-slate-100'}`}>
            <div
              ref={fluidRef}
              style={{ width: `${pct}%` }}
              className={`h-full rounded-full ${barColor}`}
            />
          </div>
        </div>

        {/* Sade 3 Sütunlu Teknik Alt Bilgi */}
        <div className="pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-xs">
          <div>
            <div className="text-[11px] text-on-surface-variant">{t('components.tankGauge.shortCapacity')}</div>
            <div className="font-mono font-medium text-on-surface tabular-nums mt-0.5">{formatLiters(tank.capacityLiters, 0)}</div>
          </div>
          <div>
            <div className="text-[11px] text-on-surface-variant">{t('components.tankGauge.shortTemp')}</div>
            <div className="font-mono font-medium text-on-surface tabular-nums mt-0.5">{t('components.tankGauge.temperatureValue', { value: tank.temperatureC })}</div>
          </div>
          <div>
            <div className="text-[11px] text-on-surface-variant">{t('components.tankGauge.shortRefill')}</div>
            <div className="font-mono font-medium text-on-surface truncate mt-0.5">{tank.lastRefillDate}</div>
          </div>
        </div>
      </SpotlightCard>
    </div>
  );
};
