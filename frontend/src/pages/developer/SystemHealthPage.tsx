import React from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../context/AppContext';

// FE-806 Kapsam: "Sistem metrikleri: kuyruk derinlikleri, MQTT mesaj hızı,
// DLQ sayısı, API hata oranı." Bu sayfa ÖNCEDEN tamamen SABİT/uydurma
// değerler gösteriyordu ("UPTIME %99.98", "24/100 Connection", "0 Bekleyen"
// — hiçbiri gerçek bir API çağrısına dayanmıyordu). Artık OPS-1107'nin
// ZATEN var olan Prometheus registry'sinden (GET /admin/system-metrics)
// gerçek sayılar gösteriliyor. "DLQ sayısı" harfiyen karşılığı YOK (bu
// projede klasik bir mesaj kuyruğu/DLQ altyapısı değil, e-İrsaliye
// iletim kuyruğu + bildirim yeniden deneme kuyruğu var) — en yakın
// GERÇEK eşdeğerleri (despatchQueue.FAILED, notifications.retryQueue)
// kullanıldı, uydurma bir "DLQ" sayısı ÜRETİLMEDİ.
export const SystemHealthPage: React.FC = () => {
  const { t } = useTranslation();
  const { systemMetrics, fetchSystemMetrics } = useApp();

  if (!systemMetrics) {
    return (
      <div className="bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl text-xs font-mono text-[#d5c4ab]">
        {t('developer.systemHealth.loading')}
      </div>
    );
  }

  const m = systemMetrics;

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono text-[#ffb77f] font-bold uppercase tracking-widest">
            {t('developer.systemHealth.eyebrow')}
          </span>
          <h2 className="text-xl font-extrabold text-[#e5e2e1] uppercase mt-0.5">
            {t('developer.systemHealth.title')}
          </h2>
          <p className="text-xs text-[#d5c4ab] mt-1">
            {t('developer.systemHealth.subtitle')}
          </p>
        </div>

        <button
          data-testid="system-metrics-refresh"
          onClick={fetchSystemMetrics}
          className="text-xs font-mono font-bold text-[#ffb77f] bg-[#20201f] border border-[#353535] hover:bg-[#282726] px-4 py-2 rounded-xl flex items-center space-x-2 cursor-pointer"
        >
          <span className="material-symbols-outlined text-base">refresh</span>
          <span>{t('developer.systemHealth.refresh')}</span>
        </button>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 font-mono text-xs">

        <div className="bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl space-y-3">
          <div className="flex justify-between items-center">
            <span className="font-bold text-[#e5e2e1]">{t('developer.systemHealth.mqtt.title')}</span>
            <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${m.mqtt.errorsTotal > 0 ? 'bg-[#ffb4ab]/10 text-[#ffb4ab]' : 'bg-[#a1e8a2]/10 text-[#a1e8a2]'}`}>
              {m.mqtt.errorsTotal > 0 ? t('developer.systemHealth.mqtt.statusError') : t('developer.systemHealth.mqtt.statusHealthy')}
            </span>
          </div>
          <p className="text-[11px] text-[#d5c4ab]">{t('developer.systemHealth.mqtt.description')}</p>
          <div className="pt-2 border-t border-[#353535] space-y-1 text-[#d5c4ab]">
            <div className="flex justify-between"><span>{t('developer.systemHealth.mqtt.totalMessages')}</span><span className="text-[#a1e8a2] font-bold" data-testid="metric-mqtt-messages">{m.mqtt.messagesTotal}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.mqtt.rejected')}</span><span className="text-[#ffdca1] font-bold">{m.mqtt.rejectedTotal}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.mqtt.processingErrors')}</span><span className="text-[#ffb4ab] font-bold">{m.mqtt.errorsTotal}</span></div>
          </div>
        </div>

        <div className="bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl space-y-3">
          <div className="flex justify-between items-center">
            <span className="font-bold text-[#e5e2e1]">{t('developer.systemHealth.dbPool.title')}</span>
            <span className="text-[10px] bg-[#a1e8a2]/10 text-[#a1e8a2] px-2 py-0.5 rounded font-bold">{t('developer.systemHealth.dbPool.statusLive')}</span>
          </div>
          <p className="text-[11px] text-[#d5c4ab]">{t('developer.systemHealth.dbPool.description')}</p>
          <div className="pt-2 border-t border-[#353535] space-y-1 text-[#d5c4ab]">
            <div className="flex justify-between"><span>{t('developer.systemHealth.dbPool.total')}</span><span className="text-[#e5e2e1] font-bold">{m.dbPool.total ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.dbPool.idle')}</span><span className="text-[#a1e8a2] font-bold">{m.dbPool.idle ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.dbPool.waiting')}</span><span className={`font-bold ${(m.dbPool.waiting ?? 0) > 0 ? 'text-[#ffb4ab]' : 'text-[#d5c4ab]'}`}>{m.dbPool.waiting ?? 0}</span></div>
          </div>
        </div>

        <div className="bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl space-y-3">
          <div className="flex justify-between items-center">
            <span className="font-bold text-[#e5e2e1]">{t('developer.systemHealth.despatch.title')}</span>
            <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${m.despatchIntegratorCircuitOpen ? 'bg-[#ffb4ab]/10 text-[#ffb4ab]' : 'bg-[#a1e8a2]/10 text-[#a1e8a2]'}`}>
              {m.despatchIntegratorCircuitOpen ? t('developer.systemHealth.despatch.statusCircuitOpen') : t('developer.systemHealth.despatch.statusReady')}
            </span>
          </div>
          <p className="text-[11px] text-[#d5c4ab]">{t('developer.systemHealth.despatch.description')}</p>
          <div className="pt-2 border-t border-[#353535] space-y-1 text-[#d5c4ab]">
            <div className="flex justify-between"><span>{t('developer.systemHealth.despatch.queued')}</span><span className="text-[#ffdca1] font-bold">{m.despatchQueue.QUEUED ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.despatch.failed')}</span><span className="text-[#ffb4ab] font-bold" data-testid="metric-despatch-failed">{m.despatchQueue.FAILED ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.despatch.oldestAgeSeconds')}</span><span className="text-[#d5c4ab] font-bold">{m.despatchQueue.oldestQueuedAgeSeconds}</span></div>
          </div>
        </div>

        <div className="bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl space-y-3">
          <div className="flex justify-between items-center">
            <span className="font-bold text-[#e5e2e1]">{t('developer.systemHealth.devices.title')}</span>
          </div>
          <p className="text-[11px] text-[#d5c4ab]">{t('developer.systemHealth.devices.description')}</p>
          <div className="pt-2 border-t border-[#353535] space-y-1 text-[#d5c4ab]">
            <div className="flex justify-between"><span>{t('developer.systemHealth.devices.registered')}</span><span className="text-[#e5e2e1] font-bold">{m.devices.registered ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.devices.activeLast10Min')}</span><span className="text-[#a1e8a2] font-bold">{m.devices.active ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.devices.offline')}</span><span className="text-[#ffdca1] font-bold">{m.devices.offline ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.devices.blocked')}</span><span className="text-[#ffb4ab] font-bold">{m.devices.blocked ?? 0}</span></div>
          </div>
        </div>

        <div className="bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl space-y-3">
          <div className="flex justify-between items-center">
            <span className="font-bold text-[#e5e2e1]">{t('developer.systemHealth.notifications.title')}</span>
          </div>
          <p className="text-[11px] text-[#d5c4ab]">{t('developer.systemHealth.notifications.description')}</p>
          <div className="pt-2 border-t border-[#353535] space-y-1 text-[#d5c4ab]">
            <div className="flex justify-between"><span>{t('developer.systemHealth.notifications.retryQueue')}</span><span className="text-[#ffdca1] font-bold" data-testid="metric-notification-retry">{m.notifications.retryQueue}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.notifications.circuitOpenChannels')}</span><span className={`font-bold ${m.notifications.circuitOpenChannels > 0 ? 'text-[#ffb4ab]' : 'text-[#a1e8a2]'}`}>{m.notifications.circuitOpenChannels}</span></div>
          </div>
        </div>

        <div className="bg-[#1c1b1b] border border-[#353535] p-6 rounded-2xl space-y-3">
          <div className="flex justify-between items-center">
            <span className="font-bold text-[#e5e2e1]">{t('developer.systemHealth.http.title')}</span>
            <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${m.http.errorRatePct > 5 ? 'bg-[#ffb4ab]/10 text-[#ffb4ab]' : 'bg-[#a1e8a2]/10 text-[#a1e8a2]'}`}>
              {m.http.errorRatePct > 5 ? t('developer.systemHealth.http.statusHigh') : t('developer.systemHealth.http.statusNormal')}
            </span>
          </div>
          <p className="text-[11px] text-[#d5c4ab]">{t('developer.systemHealth.http.description')}</p>
          <div className="pt-2 border-t border-[#353535] space-y-1 text-[#d5c4ab]">
            <div className="flex justify-between"><span>{t('developer.systemHealth.http.totalRequests')}</span><span className="text-[#e5e2e1] font-bold">{m.http.totalRequests}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.http.errorRequests')}</span><span className="text-[#ffb4ab] font-bold">{m.http.errorRequests}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.http.errorRate')}</span><span className="text-[#ffdca1] font-bold" data-testid="metric-error-rate">{t('developer.systemHealth.http.errorRateValue', { pct: m.http.errorRatePct })}</span></div>
          </div>
        </div>

      </div>

    </div>
  );
};
