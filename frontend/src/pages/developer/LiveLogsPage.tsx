import React, { useMemo, useRef, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext';

// FE-806 Kapsam: "seviye/tenant/cihaz filtreleri." "Tenant" filtresi
// BİLİNÇLİ OLARAK eklenmedi: SUPER_ADMIN'in soketi yalnızca KENDİ
// tenant'ının odasına (`tenant:{id}`) katılıyor (socketServer.ts) — çapraz
// tenant yayını yok, bu yüzden şu an akışta zaten TEK bir tenant'ın verisi
// var; işlevsiz bir filtre eklemek yanıltıcı olur. Bu, ayrı ve daha büyük
// bir altyapı işi (SUPER_ADMIN soketinin TÜM tenant odalarına katılması)
// olarak bildiriliyor.
const ALL = 'HEPSİ';

export const LiveLogsPage: React.FC = () => {
  const { t } = useTranslation();
  const { hardwareLogs, isLogStreamActive, setIsLogStreamActive, clearHardwareLogs } = useApp();
  const terminalEndRef = useRef<HTMLDivElement>(null);
  const [levelFilter, setLevelFilter] = useState<string>(ALL);
  const [deviceFilter, setDeviceFilter] = useState<string>(ALL);

  const knownLevels = useMemo(() => Array.from(new Set(hardwareLogs.map((l) => l.tag))).sort(), [hardwareLogs]);
  const knownDevices = useMemo(() => Array.from(new Set(hardwareLogs.map((l) => l.deviceCode))).sort(), [hardwareLogs]);
  const filteredLogs = useMemo(
    () => hardwareLogs.filter((l) => (levelFilter === ALL || l.tag === levelFilter) && (deviceFilter === ALL || l.deviceCode === deviceFilter)),
    [hardwareLogs, levelFilter, deviceFilter]
  );

  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [filteredLogs]);

  return (
    <div className="space-y-4">

      {/* Header */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-on-surface tracking-tight">
            {t('developer.liveLogs.title')}
          </h1>
          <p className="text-xs text-on-surface-variant mt-0.5">
            {t('developer.liveLogs.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsLogStreamActive(!isLogStreamActive)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer border ${
              isLogStreamActive
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100/70'
                : 'bg-white text-on-surface-variant border-slate-200 hover:bg-slate-50'
            }`}
          >
            {isLogStreamActive ? t('developer.liveLogs.stopStream') : t('developer.liveLogs.startStream')}
          </button>
          <button
            type="button"
            onClick={clearHardwareLogs}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-on-surface-variant hover:text-on-surface rounded-lg text-xs font-medium transition-colors cursor-pointer"
          >
            {t('developer.liveLogs.clearTerminal')}
          </button>
        </div>
      </div>

      {/* Filtreler */}
      <div className="bg-surface-container-low border border-slate-200/90 px-4 py-3 rounded-xl flex flex-wrap items-center gap-4 text-xs">
        <label className="flex items-center gap-2 text-on-surface-variant font-medium">
          <span>{t('developer.liveLogs.levelFilterLabel')}</span>
          <select
            data-testid="log-filter-level"
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="bg-white border border-slate-200 text-on-surface font-mono rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
          >
            <option value={ALL}>{t('developer.liveLogs.allOption')}</option>
            {knownLevels.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-on-surface-variant font-medium">
          <span>{t('developer.liveLogs.deviceFilterLabel')}</span>
          <select
            data-testid="log-filter-device"
            value={deviceFilter}
            onChange={(e) => setDeviceFilter(e.target.value)}
            className="bg-white border border-slate-200 text-on-surface font-mono rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
          >
            <option value={ALL}>{t('developer.liveLogs.allOption')}</option>
            {knownDevices.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
      </div>

      {/* Terminal Container */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl p-5 font-mono text-xs space-y-3 min-h-[480px]">
        <div className="pb-3 border-b border-slate-100 text-primary font-semibold flex flex-wrap items-center justify-between gap-2">
          <span>ROOT@AKILLI-SANTIYE-MQTT-BROKER:~$ tail -f /var/log/iot-telemetry.log</span>
          <span data-testid="log-count" className="text-on-surface-variant font-normal tabular-nums">{t('developer.liveLogs.logCount', { filtered: filteredLogs.length, total: hardwareLogs.length, bufferLimit: 500 })}</span>
        </div>

        <div className="space-y-1.5 leading-relaxed bg-slate-50/70 border border-slate-200/70 rounded-lg p-3 min-h-[380px]" data-testid="log-terminal-lines">
          {filteredLogs.map(log => (
            <div key={log.id} data-testid="log-line" className="flex items-start gap-3 hover:bg-white p-1 rounded font-mono">
              <span className="text-on-surface-variant">[{log.timestamp}]</span>
              <span className="text-secondary font-semibold">[{log.deviceCode}]</span>
              <span className="text-primary">[{log.tag}]</span>
              <span className="text-emerald-700 flex-1">{log.message}</span>
            </div>
          ))}
          <div ref={terminalEndRef} />
        </div>
      </div>

    </div>
  );
};
