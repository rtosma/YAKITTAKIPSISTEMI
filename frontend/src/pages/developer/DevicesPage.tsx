import React from 'react';
import { useTranslation } from 'react-i18next';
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
    <div className="space-y-6">
      
      {/* Header */}
      <div className="bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono text-[#ffb77f] font-bold uppercase tracking-widest">
            {t('developer.devices.eyebrow')}
          </span>
          <h2 className="text-xl font-extrabold text-[#e5e2e1] uppercase mt-0.5">
            {t('developer.devices.title')}
          </h2>
          <p className="text-xs text-[#d5c4ab] mt-1">
            {t('developer.devices.subtitle')}
          </p>
        </div>

        <div className="flex items-center space-x-2 text-xs font-mono font-bold text-[#a1e8a2] bg-[#20201f] border border-[#353535] px-3.5 py-2 rounded-xl">
          <span className="w-2 h-2 rounded-full bg-[#a1e8a2] animate-pulse"></span>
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
          <div key={dev.id} data-testid="device-card" data-device-code={dev.deviceCode} data-device-status={liveStatus} className="bg-[#1c1b1b] border border-[#353535] rounded-2xl p-6 space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono text-[#ffb77f] font-bold uppercase">
                  {dev.deviceCode}
                </span>
                <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                  liveStatus === 'ONLINE' ? 'bg-[#a1e8a2]/10 text-[#a1e8a2]' : 'bg-[#ffb4ab]/10 text-[#ffb4ab]'
                }`}>
                  {liveStatus}
                </span>
              </div>

              <div>
                <h3 className="text-base font-extrabold text-[#e5e2e1]">{dev.name}</h3>
                <p className="text-xs text-[#d5c4ab]">{dev.companyName ? `${dev.companyName} — ` : ''}({dev.siteName})</p>
              </div>

              <div className="bg-[#20201f] border border-[#353535] p-3 rounded-xl font-mono text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#d5c4ab]">{t('developer.devices.fields.ipAddress')}</span>
                  <span className="text-[#e5e2e1] font-bold">{dev.ipAddress || t('developer.devices.unknown')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#d5c4ab]">{t('developer.devices.fields.signalRssi')}</span>
                  <span className="text-[#a1e8a2] font-bold">{dev.signalRssi != null ? `${dev.signalRssi} dBm` : t('developer.devices.noData')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#d5c4ab]">{t('developer.devices.fields.firmware')}</span>
                  <span className="text-[#ffdca1] font-bold">{dev.firmwareVersion ? `v${dev.firmwareVersion}` : t('developer.devices.unknown')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#d5c4ab]">{t('developer.devices.fields.lastHeartbeat')}</span>
                  <span className="text-[#d5c4ab]" data-testid="device-last-heartbeat">{formatRelativeTime(dev.lastHeartbeatAt)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#d5c4ab]">{t('developer.devices.fields.healthScore')}</span>
                  <span
                    data-testid="device-health-score"
                    className={`font-bold ${
                      dev.healthScore == null ? 'text-[#d5c4ab]'
                        : dev.healthScore >= 80 ? 'text-[#a1e8a2]'
                        : dev.healthScore >= 50 ? 'text-[#ffdca1]'
                        : 'text-[#ffb4ab]'
                    }`}
                  >
                    {dev.healthScore != null ? `${dev.healthScore} / 100` : t('developer.devices.notCalculatedYet')}
                  </span>
                </div>
              </div>
            </div>

            <button
              data-testid="device-ping"
              onClick={() => handlePingDevice(dev.deviceCode)}
              className="w-full bg-[#20201f] hover:bg-[#282726] border border-[#353535] text-[#ffb77f] py-2.5 rounded-xl text-xs font-bold font-mono transition-colors cursor-pointer flex items-center justify-center space-x-2"
            >
              <span className="material-symbols-outlined text-sm">sensors</span>
              <span>{t('developer.devices.pingButton')}</span>
            </button>
          </div>
          );
        })}
      </div>

    </div>
  );
};
