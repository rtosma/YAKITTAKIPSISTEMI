import React from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';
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
      <div className="bg-surface-container-low border border-outline-variant/10 p-6 rounded-xl text-xs font-mono text-on-surface-variant">
        {t('developer.systemHealth.loading')}
      </div>
    );
  }

  const m = systemMetrics;

  return (
    <div className="space-y-8">

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono text-secondary font-black uppercase tracking-[0.2em]">
            {t('developer.systemHealth.eyebrow')}
          </span>
          <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase mt-0.5">
            {t('developer.systemHealth.title')}
          </h1>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">
              {t('developer.systemHealth.subtitle')}
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="system-metrics-refresh"
          onClick={fetchSystemMetrics}
          className="bg-primary-container text-on-primary-container hover:bg-primary font-black px-5 py-3 rounded-lg text-xs uppercase tracking-widest flex items-center gap-2 transition-all active:scale-95 shadow-lg shadow-primary-container/10 cursor-pointer shrink-0"
        >
          <RefreshCw className="w-4 h-4" />
          <span>{t('developer.systemHealth.refresh')}</span>
        </button>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 font-mono text-xs">

        <div className={`bg-surface-container-low border border-outline-variant/10 border-l-4 ${
          m.mqtt.errorsTotal > 0 ? 'border-l-red-500' : 'border-l-green-500'
        } p-6 rounded-xl space-y-3 shadow-sm`}>
          <div className="flex justify-between items-center gap-2">
            <span className="font-bold text-on-surface uppercase tracking-wider">{t('developer.systemHealth.mqtt.title')}</span>
            <span className={`text-[10px] px-2 py-0.5 rounded font-bold border ${
              m.mqtt.errorsTotal > 0
                ? 'bg-red-500/10 text-red-600 border-red-500/20'
                : 'bg-green-500/10 text-emerald-700 border-green-500/20'
            }`}>
              {m.mqtt.errorsTotal > 0 ? t('developer.systemHealth.mqtt.statusError') : t('developer.systemHealth.mqtt.statusHealthy')}
            </span>
          </div>
          <p className="text-[11px] text-on-surface-variant">{t('developer.systemHealth.mqtt.description')}</p>
          <div className="pt-2 border-t border-outline-variant/10 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>{t('developer.systemHealth.mqtt.totalMessages')}</span><span className="text-emerald-700 font-bold" data-testid="metric-mqtt-messages">{m.mqtt.messagesTotal}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.mqtt.rejected')}</span><span className="text-primary font-bold">{m.mqtt.rejectedTotal}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.mqtt.processingErrors')}</span><span className="text-red-600 font-bold">{m.mqtt.errorsTotal}</span></div>
          </div>
        </div>

        <div className="bg-surface-container-low border border-outline-variant/10 border-l-4 border-l-primary p-6 rounded-xl space-y-3 shadow-sm">
          <div className="flex justify-between items-center gap-2">
            <span className="font-bold text-on-surface uppercase tracking-wider">{t('developer.systemHealth.dbPool.title')}</span>
            <span className="text-[10px] bg-green-500/10 text-emerald-700 border border-green-500/20 px-2 py-0.5 rounded font-bold">{t('developer.systemHealth.dbPool.statusLive')}</span>
          </div>
          <p className="text-[11px] text-on-surface-variant">{t('developer.systemHealth.dbPool.description')}</p>
          <div className="pt-2 border-t border-outline-variant/10 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>{t('developer.systemHealth.dbPool.total')}</span><span className="text-on-surface font-bold">{m.dbPool.total ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.dbPool.idle')}</span><span className="text-emerald-700 font-bold">{m.dbPool.idle ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.dbPool.waiting')}</span><span className={`font-bold ${(m.dbPool.waiting ?? 0) > 0 ? 'text-red-600' : 'text-on-surface-variant'}`}>{m.dbPool.waiting ?? 0}</span></div>
          </div>
        </div>

        <div className={`bg-surface-container-low border border-outline-variant/10 border-l-4 ${
          m.despatchIntegratorCircuitOpen ? 'border-l-red-500' : 'border-l-primary-container'
        } p-6 rounded-xl space-y-3 shadow-sm`}>
          <div className="flex justify-between items-center gap-2">
            <span className="font-bold text-on-surface uppercase tracking-wider">{t('developer.systemHealth.despatch.title')}</span>
            <span className={`text-[10px] px-2 py-0.5 rounded font-bold border ${
              m.despatchIntegratorCircuitOpen
                ? 'bg-red-500/10 text-red-600 border-red-500/20'
                : 'bg-green-500/10 text-emerald-700 border-green-500/20'
            }`}>
              {m.despatchIntegratorCircuitOpen ? t('developer.systemHealth.despatch.statusCircuitOpen') : t('developer.systemHealth.despatch.statusReady')}
            </span>
          </div>
          <p className="text-[11px] text-on-surface-variant">{t('developer.systemHealth.despatch.description')}</p>
          <div className="pt-2 border-t border-outline-variant/10 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>{t('developer.systemHealth.despatch.queued')}</span><span className="text-primary font-bold">{m.despatchQueue.QUEUED ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.despatch.failed')}</span><span className="text-red-600 font-bold" data-testid="metric-despatch-failed">{m.despatchQueue.FAILED ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.despatch.oldestAgeSeconds')}</span><span className="text-on-surface-variant font-bold">{m.despatchQueue.oldestQueuedAgeSeconds}</span></div>
          </div>
        </div>

        <div className="bg-surface-container-low border border-outline-variant/10 border-l-4 border-l-secondary p-6 rounded-xl space-y-3 shadow-sm">
          <div className="flex justify-between items-center gap-2">
            <span className="font-bold text-on-surface uppercase tracking-wider">{t('developer.systemHealth.devices.title')}</span>
          </div>
          <p className="text-[11px] text-on-surface-variant">{t('developer.systemHealth.devices.description')}</p>
          <div className="pt-2 border-t border-outline-variant/10 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>{t('developer.systemHealth.devices.registered')}</span><span className="text-on-surface font-bold">{m.devices.registered ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.devices.activeLast10Min')}</span><span className="text-emerald-700 font-bold">{m.devices.active ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.devices.offline')}</span><span className="text-primary font-bold">{m.devices.offline ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.devices.blocked')}</span><span className="text-red-600 font-bold">{m.devices.blocked ?? 0}</span></div>
          </div>
        </div>

        <div className={`bg-surface-container-low border border-outline-variant/10 border-l-4 ${
          m.notifications.circuitOpenChannels > 0 ? 'border-l-red-500' : 'border-l-primary'
        } p-6 rounded-xl space-y-3 shadow-sm`}>
          <div className="flex justify-between items-center gap-2">
            <span className="font-bold text-on-surface uppercase tracking-wider">{t('developer.systemHealth.notifications.title')}</span>
          </div>
          <p className="text-[11px] text-on-surface-variant">{t('developer.systemHealth.notifications.description')}</p>
          <div className="pt-2 border-t border-outline-variant/10 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>{t('developer.systemHealth.notifications.retryQueue')}</span><span className="text-primary font-bold" data-testid="metric-notification-retry">{m.notifications.retryQueue}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.notifications.circuitOpenChannels')}</span><span className={`font-bold ${m.notifications.circuitOpenChannels > 0 ? 'text-red-600' : 'text-emerald-700'}`}>{m.notifications.circuitOpenChannels}</span></div>
          </div>
        </div>

        <div className={`bg-surface-container-low border border-outline-variant/10 border-l-4 ${
          m.http.errorRatePct > 5 ? 'border-l-red-500' : 'border-l-green-500'
        } p-6 rounded-xl space-y-3 shadow-sm`}>
          <div className="flex justify-between items-center gap-2">
            <span className="font-bold text-on-surface uppercase tracking-wider">{t('developer.systemHealth.http.title')}</span>
            <span className={`text-[10px] px-2 py-0.5 rounded font-bold border ${
              m.http.errorRatePct > 5
                ? 'bg-red-500/10 text-red-600 border-red-500/20'
                : 'bg-green-500/10 text-emerald-700 border-green-500/20'
            }`}>
              {m.http.errorRatePct > 5 ? t('developer.systemHealth.http.statusHigh') : t('developer.systemHealth.http.statusNormal')}
            </span>
          </div>
          <p className="text-[11px] text-on-surface-variant">{t('developer.systemHealth.http.description')}</p>
          <div className="pt-2 border-t border-outline-variant/10 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>{t('developer.systemHealth.http.totalRequests')}</span><span className="text-on-surface font-bold">{m.http.totalRequests}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.http.errorRequests')}</span><span className="text-red-600 font-bold">{m.http.errorRequests}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.http.errorRate')}</span><span className="text-primary font-bold" data-testid="metric-error-rate">{t('developer.systemHealth.http.errorRateValue', { pct: m.http.errorRatePct })}</span></div>
          </div>
        </div>

      </div>

    </div>
  );
};
