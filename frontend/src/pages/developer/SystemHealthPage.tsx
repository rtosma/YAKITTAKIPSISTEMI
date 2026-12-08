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
      <div className="bg-surface-container-low border border-slate-200/90 p-5 rounded-xl text-xs text-on-surface-variant">
        {t('developer.systemHealth.loading')}
      </div>
    );
  }

  const m = systemMetrics;

  return (
    <div className="space-y-4">

      {/* Header */}
      <div className="bg-surface-container-low border border-slate-200/90 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-on-surface tracking-tight">
            {t('developer.systemHealth.title')}
          </h1>
          <p className="text-xs text-on-surface-variant mt-0.5">
            {t('developer.systemHealth.subtitle')}
          </p>
        </div>

        <button
          type="button"
          data-testid="system-metrics-refresh"
          onClick={fetchSystemMetrics}
          className="bg-white hover:bg-slate-50 border border-slate-200 text-on-surface font-medium px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5 text-primary" />
          <span>{t('developer.systemHealth.refresh')}</span>
        </button>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">

        <div className={`bg-surface-container-low border ${
          m.mqtt.errorsTotal > 0 ? 'border-red-200' : 'border-slate-200/90'
        } p-5 rounded-xl space-y-3`}>
          <div className="flex justify-between items-center gap-2">
            <span className="font-semibold text-sm text-on-surface">{t('developer.systemHealth.mqtt.title')}</span>
            <span className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-full font-medium ${
              m.mqtt.errorsTotal > 0
                ? 'bg-red-50 text-red-600'
                : 'bg-emerald-50 text-emerald-700'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${m.mqtt.errorsTotal > 0 ? 'bg-red-500' : 'bg-emerald-500'}`} />
              {m.mqtt.errorsTotal > 0 ? t('developer.systemHealth.mqtt.statusError') : t('developer.systemHealth.mqtt.statusHealthy')}
            </span>
          </div>
          <p className="text-xs text-on-surface-variant">{t('developer.systemHealth.mqtt.description')}</p>
          <div className="pt-2.5 border-t border-slate-100 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>{t('developer.systemHealth.mqtt.totalMessages')}</span><span className="font-mono text-emerald-700 font-semibold tabular-nums" data-testid="metric-mqtt-messages">{m.mqtt.messagesTotal}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.mqtt.rejected')}</span><span className="font-mono text-primary font-semibold tabular-nums">{m.mqtt.rejectedTotal}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.mqtt.processingErrors')}</span><span className="font-mono text-red-600 font-semibold tabular-nums">{m.mqtt.errorsTotal}</span></div>
          </div>
        </div>

        <div className="bg-surface-container-low border border-slate-200/90 p-5 rounded-xl space-y-3">
          <div className="flex justify-between items-center gap-2">
            <span className="font-semibold text-sm text-on-surface">{t('developer.systemHealth.dbPool.title')}</span>
            <span className="inline-flex items-center gap-1.5 text-[11px] bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              {t('developer.systemHealth.dbPool.statusLive')}
            </span>
          </div>
          <p className="text-xs text-on-surface-variant">{t('developer.systemHealth.dbPool.description')}</p>
          <div className="pt-2.5 border-t border-slate-100 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>{t('developer.systemHealth.dbPool.total')}</span><span className="font-mono text-on-surface font-semibold tabular-nums">{m.dbPool.total ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.dbPool.idle')}</span><span className="font-mono text-emerald-700 font-semibold tabular-nums">{m.dbPool.idle ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.dbPool.waiting')}</span><span className={`font-mono font-semibold tabular-nums ${(m.dbPool.waiting ?? 0) > 0 ? 'text-red-600' : 'text-on-surface-variant'}`}>{m.dbPool.waiting ?? 0}</span></div>
          </div>
        </div>

        <div className={`bg-surface-container-low border ${
          m.despatchIntegratorCircuitOpen ? 'border-red-200' : 'border-slate-200/90'
        } p-5 rounded-xl space-y-3`}>
          <div className="flex justify-between items-center gap-2">
            <span className="font-semibold text-sm text-on-surface">{t('developer.systemHealth.despatch.title')}</span>
            <span className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-full font-medium ${
              m.despatchIntegratorCircuitOpen
                ? 'bg-red-50 text-red-600'
                : 'bg-emerald-50 text-emerald-700'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${m.despatchIntegratorCircuitOpen ? 'bg-red-500' : 'bg-emerald-500'}`} />
              {m.despatchIntegratorCircuitOpen ? t('developer.systemHealth.despatch.statusCircuitOpen') : t('developer.systemHealth.despatch.statusReady')}
            </span>
          </div>
          <p className="text-xs text-on-surface-variant">{t('developer.systemHealth.despatch.description')}</p>
          <div className="pt-2.5 border-t border-slate-100 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>{t('developer.systemHealth.despatch.queued')}</span><span className="font-mono text-primary font-semibold tabular-nums">{m.despatchQueue.QUEUED ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.despatch.failed')}</span><span className="font-mono text-red-600 font-semibold tabular-nums" data-testid="metric-despatch-failed">{m.despatchQueue.FAILED ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.despatch.oldestAgeSeconds')}</span><span className="font-mono text-on-surface-variant font-medium tabular-nums">{m.despatchQueue.oldestQueuedAgeSeconds}</span></div>
          </div>
        </div>

        <div className="bg-surface-container-low border border-slate-200/90 p-5 rounded-xl space-y-3">
          <div className="flex justify-between items-center gap-2">
            <span className="font-semibold text-sm text-on-surface">{t('developer.systemHealth.devices.title')}</span>
          </div>
          <p className="text-xs text-on-surface-variant">{t('developer.systemHealth.devices.description')}</p>
          <div className="pt-2.5 border-t border-slate-100 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>{t('developer.systemHealth.devices.registered')}</span><span className="font-mono text-on-surface font-semibold tabular-nums">{m.devices.registered ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.devices.activeLast10Min')}</span><span className="font-mono text-emerald-700 font-semibold tabular-nums">{m.devices.active ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.devices.offline')}</span><span className="font-mono text-primary font-semibold tabular-nums">{m.devices.offline ?? 0}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.devices.blocked')}</span><span className="font-mono text-red-600 font-semibold tabular-nums">{m.devices.blocked ?? 0}</span></div>
          </div>
        </div>

        <div className={`bg-surface-container-low border ${
          m.notifications.circuitOpenChannels > 0 ? 'border-red-200' : 'border-slate-200/90'
        } p-5 rounded-xl space-y-3`}>
          <div className="flex justify-between items-center gap-2">
            <span className="font-semibold text-sm text-on-surface">{t('developer.systemHealth.notifications.title')}</span>
          </div>
          <p className="text-xs text-on-surface-variant">{t('developer.systemHealth.notifications.description')}</p>
          <div className="pt-2.5 border-t border-slate-100 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>{t('developer.systemHealth.notifications.retryQueue')}</span><span className="font-mono text-primary font-semibold tabular-nums" data-testid="metric-notification-retry">{m.notifications.retryQueue}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.notifications.circuitOpenChannels')}</span><span className={`font-mono font-semibold tabular-nums ${m.notifications.circuitOpenChannels > 0 ? 'text-red-600' : 'text-emerald-700'}`}>{m.notifications.circuitOpenChannels}</span></div>
          </div>
        </div>

        <div className={`bg-surface-container-low border ${
          m.http.errorRatePct > 5 ? 'border-red-200' : 'border-slate-200/90'
        } p-5 rounded-xl space-y-3`}>
          <div className="flex justify-between items-center gap-2">
            <span className="font-semibold text-sm text-on-surface">{t('developer.systemHealth.http.title')}</span>
            <span className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-full font-medium ${
              m.http.errorRatePct > 5
                ? 'bg-red-50 text-red-600'
                : 'bg-emerald-50 text-emerald-700'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${m.http.errorRatePct > 5 ? 'bg-red-500' : 'bg-emerald-500'}`} />
              {m.http.errorRatePct > 5 ? t('developer.systemHealth.http.statusHigh') : t('developer.systemHealth.http.statusNormal')}
            </span>
          </div>
          <p className="text-xs text-on-surface-variant">{t('developer.systemHealth.http.description')}</p>
          <div className="pt-2.5 border-t border-slate-100 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>{t('developer.systemHealth.http.totalRequests')}</span><span className="font-mono text-on-surface font-semibold tabular-nums">{m.http.totalRequests}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.http.errorRequests')}</span><span className="font-mono text-red-600 font-semibold tabular-nums">{m.http.errorRequests}</span></div>
            <div className="flex justify-between"><span>{t('developer.systemHealth.http.errorRate')}</span><span className="font-mono text-primary font-semibold tabular-nums" data-testid="metric-error-rate">{t('developer.systemHealth.http.errorRateValue', { pct: m.http.errorRatePct })}</span></div>
          </div>
        </div>

      </div>

    </div>
  );
};
