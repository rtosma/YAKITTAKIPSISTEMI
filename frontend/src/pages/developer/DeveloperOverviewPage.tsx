import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Cpu, Gauge, ExternalLink } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { TenantDetailModal } from '../../components/TenantDetailModal';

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
    <div className="space-y-8">

      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase">
            {t('developer.overview.title')}
          </h1>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">
              {t('developer.overview.subtitle')}
            </p>
          </div>
        </div>
      </div>

      {/* 3 SYSTEM HEALTH METRICS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

        {/* Metric 1: Aktif Firma Sayısı */}
        <div className="bg-surface-container-low p-6 border-l-4 border-primary shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black text-on-surface-variant uppercase tracking-[0.2em]">{t('developer.overview.metrics.activeTenantsTitle')}</span>
            <Building2 className="w-5 h-5 text-primary" />
          </div>
          <div className="text-3xl font-black font-mono text-on-surface">
            {t('developer.overview.metrics.companyCount', { count: companies.length })}
          </div>
          <p className="text-[11px] text-on-surface-variant">{t('developer.overview.metrics.activeTenantsSubtitle')}</p>
        </div>

        {/* Metric 2: Yayındaki Cihaz Sayısı */}
        <div className="bg-surface-container-low p-6 border-l-4 border-secondary shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black text-on-surface-variant uppercase tracking-[0.2em]">{t('developer.overview.metrics.onlineDevicesTitle')}</span>
            <Cpu className="w-5 h-5 text-secondary" />
          </div>
          <div className="text-3xl font-black font-mono text-on-surface">
            {t('developer.overview.metrics.deviceCount', { count: hardwareDevices.length })}
          </div>
          <p className="text-[11px] text-on-surface-variant">{t('developer.overview.metrics.onlineDevicesSubtitle')}</p>
        </div>

        {/* Metric 3: Anlık Ağ Gecikmesi */}
        <div className="bg-surface-container-low p-6 border-l-4 border-green-500 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black text-on-surface-variant uppercase tracking-[0.2em]">{t('developer.overview.metrics.latencyTitle')}</span>
            <Gauge className="w-5 h-5 text-emerald-700" />
          </div>
          <div className="text-3xl font-black font-mono text-emerald-700">
            {t('developer.overview.metrics.latencyValue', { ms: simulatedLatencyMs })}
          </div>
          <p className="text-[11px] text-on-surface-variant">{t('developer.overview.metrics.latencySubtitle')}</p>
        </div>

      </div>

      {/* IoT CANLI LOG TERMİNALİ */}
      <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-xl p-6 font-mono text-xs space-y-4 shadow-2xl">

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-outline-variant/10">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-red-500"></span>
            <span className="w-3 h-3 rounded-full bg-amber-400"></span>
            <span className="w-3 h-3 rounded-full bg-green-500"></span>
            <span className="font-bold text-xs text-emerald-700 uppercase tracking-wider ml-2">
              {t('developer.overview.terminal.title')}
            </span>
          </div>

          <div className="flex items-center gap-3 text-[11px]">
            <button
              type="button"
              onClick={() => setIsLogStreamActive(!isLogStreamActive)}
              className={`px-3 py-1 rounded-lg font-bold cursor-pointer transition-colors border ${
                isLogStreamActive
                  ? 'bg-green-500/10 text-emerald-700 border-green-500/20 hover:bg-green-500/20'
                  : 'bg-surface-container text-on-surface-variant border-outline-variant/20 hover:bg-surface-bright'
              }`}
            >
              {isLogStreamActive ? t('developer.overview.terminal.stopStream') : t('developer.overview.terminal.startStream')}
            </button>
            <button
              type="button"
              onClick={clearHardwareLogs}
              className="px-3 py-1 bg-surface-container hover:bg-surface-bright text-on-surface-variant rounded-lg border border-outline-variant/20 cursor-pointer transition-colors"
            >
              {t('developer.overview.terminal.clear')}
            </button>
          </div>
        </div>

        {/* Log Box Stream */}
        <div className="h-60 overflow-y-auto space-y-1.5 custom-scrollbar pr-2 text-[11px] leading-relaxed">
          {hardwareLogs.length === 0 ? (
            <p className="text-on-surface-variant/50 italic">{t('developer.overview.terminal.waitingLogs')}</p>
          ) : (
            hardwareLogs.map((log) => (
              <div key={log.id} className="flex items-start gap-2 font-mono hover:bg-surface-container/60 py-0.5 px-1 rounded">
                <span className="text-on-surface-variant/60">[{log.timestamp}]</span>
                <span className="text-secondary font-bold">[{log.tag}]</span>
                <span className="text-emerald-700">{log.message}</span>
              </div>
            ))
          )}
          <div ref={terminalEndRef} />
        </div>

        {/* Interactive CLI Input */}
        <form onSubmit={handleTerminalSubmit} className="pt-3 border-t border-outline-variant/10 flex items-center gap-2">
          <span className="text-emerald-700 font-bold">$</span>
          <input
            type="text"
            value={terminalInput}
            onChange={(e) => setTerminalInput(e.target.value)}
            placeholder={t('developer.overview.terminal.cliPlaceholder')}
            className="flex-1 bg-transparent border-none text-emerald-700 font-mono text-xs focus:outline-none placeholder:text-on-surface-variant/40"
          />
          <button
            type="submit"
            className="px-4 py-1.5 bg-green-500/10 text-emerald-700 border border-green-500/20 rounded-lg font-bold hover:bg-green-500/20 cursor-pointer transition-colors"
          >
            {t('developer.overview.terminal.runButton')}
          </button>
        </form>

      </div>

      {/* TÜM FİRMALAR TABLE & MODÜL YÖNETİMİ TOGGLES */}
      <div className="space-y-6">

        {/* Company Selection Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {companies.map(c => {
            const isSelected = c.id === selectedCompanyId;
            return (
              <div
                key={c.id}
                onClick={() => setSelectedCompanyId(c.id)}
                className={`p-5 rounded-xl border transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-surface-container-high border-primary shadow-lg'
                    : 'bg-surface-container-low border-outline-variant/10 hover:border-primary/40'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-[11px] text-secondary font-bold">{c.code}</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-green-500/10 text-emerald-700 border border-green-500/20">
                    {c.licenseStatus}
                  </span>
                </div>
                <h3 className="font-extrabold text-sm text-on-surface truncate">{c.name}</h3>
                <p className="text-xs text-on-surface-variant mt-1">
                  {t('developer.overview.tenantCard.siteCount', { count: c.sites.length })} / {t('developer.overview.tenantCard.vehicleCount', { count: c.activeVehiclesCount })}
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedTenantForDetail(c);
                  }}
                  className="mt-3 text-[11px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <span>{t('developer.overview.tenantCard.openDetail')}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>

        {/* MODÜL YÖNETİMİ TOGGLE LIST FOR SELECTED COMPANY */}
        <div className="bg-surface-container-low border border-outline-variant/10 rounded-xl p-6 space-y-6">
          <div className="pb-4 border-b border-outline-variant/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-mono text-secondary font-black uppercase tracking-[0.2em]">
                {t('developer.overview.modules.eyebrow')}
              </span>
              <h2 className="text-lg font-black text-on-surface uppercase mt-1">
                {activeCompany.name} ({activeCompany.code})
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                {t('developer.overview.modules.subtitle')}
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-emerald-700 bg-surface-container-lowest border border-outline-variant/20 px-3 py-1.5 rounded-lg self-start sm:self-auto">
              {t('developer.overview.modules.licenseExpiry', { date: activeCompany.licenseExpiry })}
            </span>
          </div>

          {/* Module Toggle Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">

            {/* Toggle: e-İrsaliye */}
            <div className="bg-surface-container-lowest border border-outline-variant/20 p-4 rounded-xl flex items-center justify-between gap-3">
              <div>
                <h4 className="font-bold text-xs text-on-surface">{t('developer.overview.modules.items.eInvoice.title')}</h4>
                <p className="text-[11px] text-on-surface-variant">{t('developer.overview.modules.items.eInvoice.description')}</p>
              </div>
              <button
                type="button"
                onClick={() => toggleCompanyModule(activeCompany.id, 'eInvoice')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono transition-all cursor-pointer border ${
                  activeCompany.modules.eInvoice
                    ? 'bg-green-500/15 text-emerald-700 border-green-500/30 hover:bg-green-500/25'
                    : 'bg-surface-container-low text-on-surface-variant border-outline-variant/20 hover:bg-surface-bright'
                }`}
              >
                {activeCompany.modules.eInvoice ? t('developer.overview.modules.enabled') : t('developer.overview.modules.disabled')}
              </button>
            </div>

            {/* Toggle: AI Anomali Motoru */}
            <div className="bg-surface-container-lowest border border-outline-variant/20 p-4 rounded-xl flex items-center justify-between gap-3">
              <div>
                <h4 className="font-bold text-xs text-on-surface">{t('developer.overview.modules.items.aiAnomaly.title')}</h4>
                <p className="text-[11px] text-on-surface-variant">{t('developer.overview.modules.items.aiAnomaly.description')}</p>
              </div>
              <button
                type="button"
                onClick={() => toggleCompanyModule(activeCompany.id, 'aiAnomaly')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono transition-all cursor-pointer border ${
                  activeCompany.modules.aiAnomaly
                    ? 'bg-green-500/15 text-emerald-700 border-green-500/30 hover:bg-green-500/25'
                    : 'bg-surface-container-low text-on-surface-variant border-outline-variant/20 hover:bg-surface-bright'
                }`}
              >
                {activeCompany.modules.aiAnomaly ? t('developer.overview.modules.enabled') : t('developer.overview.modules.disabled')}
              </button>
            </div>

            {/* Toggle: Akıllı Ambar */}
            <div className="bg-surface-container-lowest border border-outline-variant/20 p-4 rounded-xl flex items-center justify-between gap-3">
              <div>
                <h4 className="font-bold text-xs text-on-surface">{t('developer.overview.modules.items.smartWarehouse.title')}</h4>
                <p className="text-[11px] text-on-surface-variant">{t('developer.overview.modules.items.smartWarehouse.description')}</p>
              </div>
              <button
                type="button"
                onClick={() => toggleCompanyModule(activeCompany.id, 'smartWarehouse')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono transition-all cursor-pointer border ${
                  activeCompany.modules.smartWarehouse
                    ? 'bg-green-500/15 text-emerald-700 border-green-500/30 hover:bg-green-500/25'
                    : 'bg-surface-container-low text-on-surface-variant border-outline-variant/20 hover:bg-surface-bright'
                }`}
              >
                {activeCompany.modules.smartWarehouse ? t('developer.overview.modules.enabled') : t('developer.overview.modules.disabled')}
              </button>
            </div>

            {/* Toggle: Bakım & Arıza Takibi */}
            <div className="bg-surface-container-lowest border border-outline-variant/20 p-4 rounded-xl flex items-center justify-between gap-3">
              <div>
                <h4 className="font-bold text-xs text-on-surface">{t('developer.overview.modules.items.maintenanceTrack.title')}</h4>
                <p className="text-[11px] text-on-surface-variant">{t('developer.overview.modules.items.maintenanceTrack.description')}</p>
              </div>
              <button
                type="button"
                onClick={() => toggleCompanyModule(activeCompany.id, 'maintenanceTrack')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono transition-all cursor-pointer border ${
                  activeCompany.modules.maintenanceTrack
                    ? 'bg-green-500/15 text-emerald-700 border-green-500/30 hover:bg-green-500/25'
                    : 'bg-surface-container-low text-on-surface-variant border-outline-variant/20 hover:bg-surface-bright'
                }`}
              >
                {activeCompany.modules.maintenanceTrack ? t('developer.overview.modules.enabled') : t('developer.overview.modules.disabled')}
              </button>
            </div>

            {/* Toggle: Şoför Performans Skoru */}
            <div className="bg-surface-container-lowest border border-outline-variant/20 p-4 rounded-xl flex items-center justify-between gap-3">
              <div>
                <h4 className="font-bold text-xs text-on-surface">{t('developer.overview.modules.items.driverScore.title')}</h4>
                <p className="text-[11px] text-on-surface-variant">{t('developer.overview.modules.items.driverScore.description')}</p>
              </div>
              <button
                type="button"
                onClick={() => toggleCompanyModule(activeCompany.id, 'driverScore')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono transition-all cursor-pointer border ${
                  activeCompany.modules.driverScore
                    ? 'bg-green-500/15 text-emerald-700 border-green-500/30 hover:bg-green-500/25'
                    : 'bg-surface-container-low text-on-surface-variant border-outline-variant/20 hover:bg-surface-bright'
                }`}
              >
                {activeCompany.modules.driverScore ? t('developer.overview.modules.enabled') : t('developer.overview.modules.disabled')}
              </button>
            </div>

            {/* Toggle: Çapraz Şantiye */}
            <div className="bg-surface-container-lowest border border-outline-variant/20 p-4 rounded-xl flex items-center justify-between gap-3">
              <div>
                <h4 className="font-bold text-xs text-on-surface">{t('developer.overview.modules.items.crossSiteAuth.title')}</h4>
                <p className="text-[11px] text-on-surface-variant">{t('developer.overview.modules.items.crossSiteAuth.description')}</p>
              </div>
              <button
                type="button"
                onClick={() => toggleCompanyModule(activeCompany.id, 'crossSiteAuth')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono transition-all cursor-pointer border ${
                  activeCompany.modules.crossSiteAuth
                    ? 'bg-green-500/15 text-emerald-700 border-green-500/30 hover:bg-green-500/25'
                    : 'bg-surface-container-low text-on-surface-variant border-outline-variant/20 hover:bg-surface-bright'
                }`}
              >
                {activeCompany.modules.crossSiteAuth ? t('developer.overview.modules.enabled') : t('developer.overview.modules.disabled')}
              </button>
            </div>

          </div>
        </div>

      </div>

      {/* TENANT DETAIL MODAL */}
      <TenantDetailModal />

    </div>
  );
};
