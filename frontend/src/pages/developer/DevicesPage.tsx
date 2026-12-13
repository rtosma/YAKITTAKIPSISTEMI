import React from 'react';
import { useTranslation } from 'react-i18next';
import { Radio } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatRelative } from '../../utils/format';

// FE-806 AC: "Cihaz sağlık tablosu canlı güncellenmelidir." — göreli/okunur
// Türkçe biçim (TenantsPage.tsx'teki formatLastActivity İLE AYNI ilke, farklı
// dosya — iki çağrı yeri için ayrı bir paylaşılan yardımcı modül eklemeye değmez).
export const DevicesPage: React.FC = () => {
  const { t } = useTranslation();
  const { hardwareDevices, deviceOnlineStatus, addHardwareLog, showToast } = useApp();

  const formatRelativeTime = (iso: string | null): string => {
    if (!iso) return t('developer.devices.neverSeen');
    return formatRelative(iso);
  };

  const handlePingDevice = (deviceCode: string) => {
    addHardwareLog({
      deviceCode: deviceCode,
      tag: 'MQTT',
      message: `[PING_REQ] Topic: /devices/${deviceCode}/ping -> ACK 14ms (RSSI: -64dBm)`
    });
    showToast(t('developer.devices.pingToast', { deviceCode }));
  };

  return (
    <div className="space-y-4">

      {/* Header */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-on-surface tracking-tight">
            {t('developer.devices.title')}
          </h1>
          <p className="text-xs text-on-surface-variant mt-0.5">
            {t('developer.devices.subtitle')}
          </p>
        </div>

        <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-3 py-1.5 rounded-full shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          <span>{t('developer.devices.brokerStatus')}</span>
        </div>
      </div>

      {/* Devices Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {hardwareDevices.map(dev => {
          const liveOnline = deviceOnlineStatus[dev.deviceCode];
          const liveStatus: string = liveOnline === undefined ? dev.status : (liveOnline ? 'ONLINE' : 'OFFLINE');
          return (
            <div
              key={dev.id}
              data-testid="device-card"
              data-device-code={dev.deviceCode}
              data-device-status={liveStatus}
              className={`bg-surface-container-low border ${
                liveStatus === 'ONLINE' ? 'border-slate-200/90' : 'border-red-200'
              } rounded-xl p-5 space-y-4 flex flex-col justify-between transition-colors hover:border-slate-300`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono text-primary font-semibold">
                    {dev.deviceCode}
                  </span>
                  <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full ${
                    liveStatus === 'ONLINE'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-red-50 text-red-600'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${liveStatus === 'ONLINE' ? 'bg-emerald-500' : 'bg-red-500'}`} />
                    {liveStatus}
                  </span>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-on-surface">{dev.name}</h3>
                  <p className="text-xs text-on-surface-variant mt-0.5">{dev.companyName ? `${dev.companyName} — ` : ''}({dev.siteName})</p>
                </div>

                <div className="bg-slate-50/70 border border-slate-200/70 p-3 rounded-lg text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">{t('developer.devices.fields.ipAddress')}</span>
                    <span className="font-mono text-on-surface font-medium">{dev.ipAddress || t('developer.devices.unknown')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">{t('developer.devices.fields.signalRssi')}</span>
                    <span className="font-mono text-emerald-700 font-medium tabular-nums">{dev.signalRssi != null ? `${dev.signalRssi} dBm` : t('developer.devices.noData')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">{t('developer.devices.fields.firmware')}</span>
                    <span className="font-mono text-primary font-medium">{dev.firmwareVersion ? `v${dev.firmwareVersion}` : t('developer.devices.unknown')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">{t('developer.devices.fields.lastHeartbeat')}</span>
                    <span className="font-mono text-on-surface-variant tabular-nums" data-testid="device-last-heartbeat">{formatRelativeTime(dev.lastHeartbeatAt)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">{t('developer.devices.fields.healthScore')}</span>
                    <span
                      data-testid="device-health-score"
                      className={`font-mono font-semibold tabular-nums ${
                        dev.healthScore == null ? 'text-on-surface-variant'
                          : dev.healthScore >= 80 ? 'text-emerald-700'
                          : dev.healthScore >= 50 ? 'text-amber-700'
                          : 'text-red-600'
                      }`}
                    >
                      {dev.healthScore != null ? `${dev.healthScore} / 100` : t('developer.devices.notCalculatedYet')}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                data-testid="device-ping"
                onClick={() => handlePingDevice(dev.deviceCode)}
                className="w-full bg-white hover:bg-slate-50 border border-slate-200 text-on-surface py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Radio className="w-3.5 h-3.5 text-primary" />
                <span>{t('developer.devices.pingButton')}</span>
              </button>
            </div>
          );
        })}
      </div>

    </div>
  );
};
