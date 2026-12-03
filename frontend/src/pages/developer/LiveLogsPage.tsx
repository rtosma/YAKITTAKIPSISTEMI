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
    <div className="space-y-8">

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono text-secondary font-black uppercase tracking-[0.2em]">
            {t('developer.liveLogs.eyebrow')}
          </span>
          <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase mt-0.5">
            {t('developer.liveLogs.title')}
          </h1>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">
              {t('developer.liveLogs.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setIsLogStreamActive(!isLogStreamActive)}
            className={`px-4 py-2.5 rounded-lg text-xs font-black font-mono uppercase tracking-wider transition-all cursor-pointer border ${
              isLogStreamActive
                ? 'bg-green-500/15 text-emerald-700 border-green-500/30 hover:bg-green-500/25'
                : 'bg-surface-container-low text-on-surface-variant border-outline-variant/20 hover:bg-surface-bright'
            }`}
          >
            {isLogStreamActive ? t('developer.liveLogs.stopStream') : t('developer.liveLogs.startStream')}
          </button>
          <button
            type="button"
            onClick={clearHardwareLogs}
            className="px-4 py-2.5 bg-surface-container-low hover:bg-surface-bright border border-outline-variant/20 text-on-surface-variant rounded-lg text-xs font-bold font-mono transition-colors cursor-pointer"
          >
            {t('developer.liveLogs.clearTerminal')}
          </button>
        </div>
      </div>

      {/* Filtreler — FE-806 Kapsam: "seviye/tenant/cihaz filtreleri" */}
      <div className="bg-surface-container-low border border-outline-variant/10 p-4 rounded-xl flex flex-wrap items-center gap-4 font-mono text-xs">
        <label className="flex items-center gap-2 text-on-surface-variant">
          <span>{t('developer.liveLogs.levelFilterLabel')}</span>
          <select
            data-testid="log-filter-level"
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="bg-surface-container-lowest border border-outline-variant/20 text-on-surface rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-primary"
          >
            <option value={ALL}>{t('developer.liveLogs.allOption')}</option>
            {knownLevels.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-on-surface-variant">
          <span>{t('developer.liveLogs.deviceFilterLabel')}</span>
          <select
            data-testid="log-filter-device"
            value={deviceFilter}
            onChange={(e) => setDeviceFilter(e.target.value)}
            className="bg-surface-container-lowest border border-outline-variant/20 text-on-surface rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-primary"
          >
            <option value={ALL}>{t('developer.liveLogs.allOption')}</option>
            {knownDevices.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
      </div>

      {/* Terminal Container */}
      <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-xl p-6 font-mono text-xs space-y-3 min-h-[500px] shadow-2xl">
        <div className="pb-3 border-b border-outline-variant/10 text-emerald-700 font-bold flex flex-wrap items-center justify-between gap-2">
          <span>ROOT@AKILLI-SANTIYE-MQTT-BROKER:~$ tail -f /var/log/iot-telemetry.log</span>
          <span data-testid="log-count">{t('developer.liveLogs.logCount', { filtered: filteredLogs.length, total: hardwareLogs.length, bufferLimit: 500 })}</span>
        </div>

        <div className="space-y-2 leading-relaxed" data-testid="log-terminal-lines">
          {filteredLogs.map(log => (
            <div key={log.id} data-testid="log-line" className="flex items-start gap-3 hover:bg-surface-container/60 p-1 rounded font-mono">
              <span className="text-on-surface-variant/60">[{log.timestamp}]</span>
              <span className="text-secondary font-bold">[{log.deviceCode}]</span>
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
