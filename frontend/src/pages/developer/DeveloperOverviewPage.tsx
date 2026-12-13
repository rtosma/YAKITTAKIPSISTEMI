import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Cpu, Gauge, ExternalLink } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { TenantDetailModal } from '../../components/modals/TenantDetailModal';
import { gsap, useGSAP, prefersReducedMotion, isJsdomEnv } from '../../utils/gsap';
import { CountUp, SpotlightCard } from '../../components/reactbits';

export const DeveloperOverviewPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    companies,
    hardwareDevices,
    hardwareLogs,
    simulatedLatencyMs,
    isLogStreamActive,
    setIsLogStreamActive,
    addHardwareLog,
    clearHardwareLogs,
    toggleCompanyModule,
    setSelectedTenantForDetail
  } = useApp();

  const [selectedCompanyId, setSelectedCompanyId] = useState<string>(companies[0]?.id || 'comp-camsa');
  const [terminalInput, setTerminalInput] = useState<string>('');
  const terminalEndRef = useRef<HTMLDivElement>(null);
  const scopeRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (!scopeRef.current || prefersReducedMotion() || isJsdomEnv()) return;
      gsap.fromTo(
        '[data-dev-kpi]',
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.24, stagger: 0.04, ease: 'power2.out', clearProps: 'transform,opacity' }
      );
    },
    { scope: scopeRef }
  );

  const activeCompany = companies.find(c => c.id === selectedCompanyId) || companies[0];

  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [hardwareLogs]);

  const handleTerminalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!terminalInput.trim()) return;

    const cmd = terminalInput.trim();
    addHardwareLog({
      deviceCode: 'ESP32_CLI',
      tag: 'MQTT',
      message: `> CLI EXECUTE: ${cmd}`
    });

    if (cmd === 'ping') {
      addHardwareLog({ deviceCode: 'ESP32_PUMP_01', tag: 'PUMP', message: `PING ACK: ESP32_PUMP_01 ping=12ms RSSI=-65dBm` });
    } else if (cmd === 'status') {
      addHardwareLog({ deviceCode: 'ESP32_GATEWAY_01', tag: 'SENSOR', message: 'BROKER ONLINE: 5 devices connected, 0 errors' });
    } else if (cmd === 'clear') {
      clearHardwareLogs();
    } else {
      addHardwareLog({ deviceCode: 'ESP32_TANK_01', tag: 'SENSOR', message: `Command '${cmd}' ACK received from hardware controller.` });
    }

    setTerminalInput('');
  };

  return (
    <div ref={scopeRef} className="space-y-6">

      {/* Page Header */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-base font-semibold text-on-surface tracking-tight">
            {t('developer.overview.title')}
          </h1>
          <p className="text-xs text-on-surface-variant mt-0.5">
            {t('developer.overview.subtitle')}
          </p>
        </div>
      </div>

      {/* 3 SYSTEM HEALTH METRICS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

        {/* Metric 1: Aktif Firma Sayısı */}
        <SpotlightCard
          data-dev-kpi=""
          spotlightColor="rgba(15, 76, 92, 0.06)"
          className="bg-surface-container-low p-5 rounded-xl border border-slate-200/90"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-on-surface-variant">{t('developer.overview.metrics.activeTenantsTitle')}</span>
              <span className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-center">
                <Building2 className="w-4 h-4 text-primary" />
              </span>
            </div>
            <div className="text-2xl font-semibold font-mono text-on-surface tabular-nums">
              <CountUp
                to={companies.length}
                formatter={(v) => t('developer.overview.metrics.companyCount', { count: Math.round(v) })}
              />
            </div>
            <p className="text-xs text-on-surface-variant">{t('developer.overview.metrics.activeTenantsSubtitle')}</p>
          </div>
        </SpotlightCard>

        {/* Metric 2: Yayındaki Cihaz Sayısı */}
        <SpotlightCard
          data-dev-kpi=""
          spotlightColor="rgba(217, 119, 6, 0.06)"
          className="bg-surface-container-low p-5 rounded-xl border border-slate-200/90"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-on-surface-variant">{t('developer.overview.metrics.onlineDevicesTitle')}</span>
              <span className="w-8 h-8 rounded-lg bg-amber-50/70 border border-amber-200/70 flex items-center justify-center">
                <Cpu className="w-4 h-4 text-secondary" />
              </span>
            </div>
            <div className="text-2xl font-semibold font-mono text-on-surface tabular-nums">
              <CountUp
                to={hardwareDevices.length}
                formatter={(v) => t('developer.overview.metrics.deviceCount', { count: Math.round(v) })}
              />
            </div>
            <p className="text-xs text-on-surface-variant">{t('developer.overview.metrics.onlineDevicesSubtitle')}</p>
          </div>
        </SpotlightCard>

        {/* Metric 3: Anlık Ağ Gecikmesi */}
        <SpotlightCard
          data-dev-kpi=""
          spotlightColor="rgba(16, 185, 129, 0.06)"
          className="bg-surface-container-low p-5 rounded-xl border border-slate-200/90"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-on-surface-variant">{t('developer.overview.metrics.latencyTitle')}</span>
              <span className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200/70 flex items-center justify-center">
                <Gauge className="w-4 h-4 text-emerald-700" />
              </span>
            </div>
            <div className="text-2xl font-semibold font-mono text-emerald-700 tabular-nums">
              <CountUp
                to={simulatedLatencyMs}
                formatter={(v) => t('developer.overview.metrics.latencyValue', { ms: Math.round(v) })}
              />
            </div>
            <p className="text-xs text-on-surface-variant">{t('developer.overview.metrics.latencySubtitle')}</p>
          </div>
        </SpotlightCard>

      </div>

      {/* IoT CANLI LOG TERMİNALİ */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5 font-mono text-xs space-y-3.5">

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-red-400"></span>
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400"></span>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400"></span>
            <span className="font-sans font-semibold text-xs text-on-surface ml-1.5">
              {t('developer.overview.terminal.title')}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs font-sans">
            <button
              type="button"
              onClick={() => setIsLogStreamActive(!isLogStreamActive)}
              className={`px-3 py-1 rounded-lg font-medium cursor-pointer transition-colors border ${
                isLogStreamActive
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100/70'
                  : 'bg-white text-on-surface-variant border-slate-200 hover:bg-slate-50'
              }`}
            >
              {isLogStreamActive ? t('developer.overview.terminal.stopStream') : t('developer.overview.terminal.startStream')}
            </button>
            <button
              type="button"
              onClick={clearHardwareLogs}
              className="px-3 py-1 bg-white hover:bg-slate-50 text-on-surface-variant hover:text-on-surface rounded-lg border border-slate-200 font-medium cursor-pointer transition-colors"
            >
              {t('developer.overview.terminal.clear')}
            </button>
          </div>
        </div>

        {/* Log Box Stream */}
        <div className="h-56 overflow-y-auto space-y-1 custom-scrollbar pr-2 text-[11px] leading-relaxed bg-slate-50/70 border border-slate-200/70 rounded-lg p-3">
          {hardwareLogs.length === 0 ? (
            <p className="text-on-surface-variant italic">{t('developer.overview.terminal.waitingLogs')}</p>
          ) : (
            hardwareLogs.map((log) => (
              <div key={log.id} className="flex items-start gap-2 font-mono hover:bg-white py-0.5 px-1.5 rounded">
                <span className="text-on-surface-variant">[{log.timestamp}]</span>
                <span className="text-secondary font-semibold">[{log.tag}]</span>
                <span className="text-emerald-700">{log.message}</span>
              </div>
            ))
          )}
          <div ref={terminalEndRef} />
        </div>

        {/* Interactive CLI Input */}
        <form onSubmit={handleTerminalSubmit} className="pt-2 border-t border-slate-100 flex items-center gap-2">
          <span className="text-primary font-semibold">$</span>
          <input
            type="text"
            value={terminalInput}
            onChange={(e) => setTerminalInput(e.target.value)}
            placeholder={t('developer.overview.terminal.cliPlaceholder')}
            className="flex-1 bg-transparent border-none text-on-surface font-mono text-xs focus:outline-none placeholder:text-on-surface-variant/60"
          />
          <button
            type="submit"
            className="px-3.5 py-1.5 bg-primary text-on-primary-container hover:bg-primary-container rounded-lg font-sans font-medium text-xs cursor-pointer transition-colors shadow-xs"
          >
            {t('developer.overview.terminal.runButton')}
          </button>
        </form>

      </div>

      {/* TÜM FİRMALAR TABLE & MODÜL YÖNETİMİ TOGGLES */}
      <div className="space-y-5">

        {/* Company Selection Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {companies.map(c => {
            const isSelected = c.id === selectedCompanyId;
            return (
              <div
                key={c.id}
                onClick={() => setSelectedCompanyId(c.id)}
                className={`p-4 rounded-xl border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-primary/5 border-primary/40 ring-1 ring-primary/15'
                    : 'bg-surface-container-low border-slate-200/90 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-xs text-primary font-semibold">{c.code}</span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    {c.licenseStatus}
                  </span>
                </div>
                <h3 className="font-semibold text-sm text-on-surface truncate">{c.name}</h3>
                <p className="text-xs text-on-surface-variant mt-1">
                  {t('developer.overview.tenantCard.siteCount', { count: c.sites.length })} / {t('developer.overview.tenantCard.vehicleCount', { count: c.activeVehiclesCount })}
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedTenantForDetail(c);
                  }}
                  className="mt-3 text-xs font-medium text-primary hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <span>{t('developer.overview.tenantCard.openDetail')}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>

        {/* MODÜL YÖNETİMİ TOGGLE LIST FOR SELECTED COMPANY */}
        <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5 space-y-5">
          <div className="pb-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-medium text-primary">
                {t('developer.overview.modules.eyebrow')}
              </span>
              <h2 className="text-base font-semibold text-on-surface mt-0.5">
                {activeCompany.name} ({activeCompany.code})
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                {t('developer.overview.modules.subtitle')}
              </p>
            </div>
            <span className="text-xs font-mono font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-3 py-1 rounded-full self-start sm:self-auto tabular-nums">
              {t('developer.overview.modules.licenseExpiry', { date: activeCompany.licenseExpiry })}
            </span>
          </div>

          {/* Module Toggle Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">

            {([
              ['eInvoice', activeCompany.modules.eInvoice],
              ['aiAnomaly', activeCompany.modules.aiAnomaly],
              ['smartWarehouse', activeCompany.modules.smartWarehouse],
              ['maintenanceTrack', activeCompany.modules.maintenanceTrack],
              ['driverScore', activeCompany.modules.driverScore],
              ['crossSiteAuth', activeCompany.modules.crossSiteAuth]
            ] as const).map(([modKey, enabled]) => (
              <div key={modKey} className="bg-slate-50/60 border border-slate-200/80 p-3.5 rounded-xl flex items-center justify-between gap-3">
                <div>
                  <h4 className="font-semibold text-xs text-on-surface">{t(`developer.overview.modules.items.${modKey}.title`)}</h4>
                  <p className="text-[11px] text-on-surface-variant mt-0.5">{t(`developer.overview.modules.items.${modKey}.description`)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleCompanyModule(activeCompany.id, modKey)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer border shrink-0 ${
                    enabled
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100/70'
                      : 'bg-white text-on-surface-variant border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {enabled ? t('developer.overview.modules.enabled') : t('developer.overview.modules.disabled')}
                </button>
              </div>
            ))}

          </div>
        </div>

      </div>

      {/* TENANT DETAIL MODAL */}
      <TenantDetailModal />

    </div>
  );
};
