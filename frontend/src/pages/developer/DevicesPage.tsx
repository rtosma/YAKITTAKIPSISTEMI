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
    <div className="space-y-8">

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono text-secondary font-black uppercase tracking-[0.2em]">
            {t('developer.devices.eyebrow')}
          </span>
          <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase mt-0.5">
            {t('developer.devices.title')}
          </h1>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">
              {t('developer.devices.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono font-bold text-emerald-700 bg-green-500/10 border border-green-500/20 px-3.5 py-2 rounded-lg shrink-0">
          <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
          <span>{t('developer.devices.brokerStatus')}</span>
        </div>
      </div>

      {/* Devices Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {hardwareDevices.map(dev => {
          // FE-806 AC: "Cihaz sağlık tablosu canlı güncellenmelidir." —
          // sayfa açılışında REST'ten gelen `dev.status` bir SNAPSHOT'tır;
          // FE-801'in zaten dinlediği GERÇEK `device:status` soket olayı
          // (deviceOnlineStatus) varsa o ÖNCELİKLİDİR (sayfa yeniden
          // yüklenmeden anlık yansır).
          const liveOnline = deviceOnlineStatus[dev.deviceCode];
          const liveStatus: string = liveOnline === undefined ? dev.status : (liveOnline ? 'ONLINE' : 'OFFLINE');
          return (
            <div
              key={dev.id}
              data-testid="device-card"
              data-device-code={dev.deviceCode}
              data-device-status={liveStatus}
              className={`bg-surface-container-low border border-outline-variant/10 border-l-4 ${
                liveStatus === 'ONLINE' ? 'border-l-green-500' : 'border-l-red-500'
              } rounded-xl p-6 space-y-4 flex flex-col justify-between shadow-sm`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-secondary font-black uppercase tracking-widest">
                    {dev.deviceCode}
                  </span>
                  <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                    liveStatus === 'ONLINE'
                      ? 'bg-green-500/10 text-emerald-700 border-green-500/20'
                      : 'bg-red-500/10 text-red-600 border-red-500/20'
                  }`}>
                    {liveStatus}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-extrabold text-on-surface">{dev.name}</h3>
                  <p className="text-xs text-on-surface-variant">{dev.companyName ? `${dev.companyName} — ` : ''}({dev.siteName})</p>
                </div>

                <div className="bg-surface-container-lowest border border-outline-variant/20 p-3.5 rounded-lg font-mono text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">{t('developer.devices.fields.ipAddress')}</span>
                    <span className="text-on-surface font-bold">{dev.ipAddress || t('developer.devices.unknown')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">{t('developer.devices.fields.signalRssi')}</span>
                    <span className="text-emerald-700 font-bold">{dev.signalRssi != null ? `${dev.signalRssi} dBm` : t('developer.devices.noData')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">{t('developer.devices.fields.firmware')}</span>
                    <span className="text-primary font-bold">{dev.firmwareVersion ? `v${dev.firmwareVersion}` : t('developer.devices.unknown')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">{t('developer.devices.fields.lastHeartbeat')}</span>
                    <span className="text-on-surface-variant" data-testid="device-last-heartbeat">{formatRelativeTime(dev.lastHeartbeatAt)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">{t('developer.devices.fields.healthScore')}</span>
                    <span
                      data-testid="device-health-score"
                      className={`font-bold ${
                        dev.healthScore == null ? 'text-on-surface-variant'
                          : dev.healthScore >= 80 ? 'text-emerald-700'
                          : dev.healthScore >= 50 ? 'text-primary'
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
                className="w-full bg-surface-container-high hover:bg-surface-bright border border-outline-variant/20 text-primary py-2.5 rounded-lg text-xs font-bold font-mono transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <Radio className="w-4 h-4" />
                <span>{t('developer.devices.pingButton')}</span>
              </button>
            </div>
          );
        })}
      </div>

    </div>
  );
};
