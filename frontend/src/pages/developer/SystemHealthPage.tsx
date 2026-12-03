import React from 'react';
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
  const { systemMetrics, fetchSystemMetrics } = useApp();

  if (!systemMetrics) {
    return (
      <div className="bg-surface-container-low border border-outline-variant/10 p-6 rounded-xl text-xs font-mono text-on-surface-variant">
        Sistem metrikleri yükleniyor...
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
            MONİTÖR & SUNUCU METRİKLERİ
          </span>
          <h1 className="text-3xl font-black text-on-surface tracking-tight mb-1 uppercase mt-0.5">
            Sistem Sağlığı & Sunucu Durumu
          </h1>
          <div className="flex items-center gap-3">
            <div className="h-1 w-12 bg-primary-container" />
            <p className="text-xs font-medium text-on-surface-variant">
              OPS-1107 Prometheus registry'sinden gerçek zamanlı özet (istek üzerine)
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
          <span>Yenile</span>
        </button>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 font-mono text-xs">

        <div className={`bg-surface-container-low border border-outline-variant/10 border-l-4 ${
          m.mqtt.errorsTotal > 0 ? 'border-l-red-500' : 'border-l-green-500'
        } p-6 rounded-xl space-y-3 shadow-sm`}>
          <div className="flex justify-between items-center gap-2">
            <span className="font-bold text-on-surface uppercase tracking-wider">MQTT Mesaj Hızı</span>
            <span className={`text-[10px] px-2 py-0.5 rounded font-bold border ${
              m.mqtt.errorsTotal > 0
                ? 'bg-red-500/10 text-red-600 border-red-500/20'
                : 'bg-green-500/10 text-emerald-700 border-green-500/20'
            }`}>
              {m.mqtt.errorsTotal > 0 ? 'HATA VAR' : 'SAĞLIKLI'}
            </span>
          </div>
          <p className="text-[11px] text-on-surface-variant">Süreç başlangıcından bu yana toplam sayaç</p>
          <div className="pt-2 border-t border-outline-variant/10 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>Mesaj (toplam):</span><span className="text-emerald-700 font-bold" data-testid="metric-mqtt-messages">{m.mqtt.messagesTotal}</span></div>
            <div className="flex justify-between"><span>Reddedilen:</span><span className="text-primary font-bold">{m.mqtt.rejectedTotal}</span></div>
            <div className="flex justify-between"><span>İşleme hatası:</span><span className="text-red-600 font-bold">{m.mqtt.errorsTotal}</span></div>
          </div>
        </div>

        <div className="bg-surface-container-low border border-outline-variant/10 border-l-4 border-l-primary p-6 rounded-xl space-y-3 shadow-sm">
          <div className="flex justify-between items-center gap-2">
            <span className="font-bold text-on-surface uppercase tracking-wider">Veritabanı Bağlantı Havuzu</span>
            <span className="text-[10px] bg-green-500/10 text-emerald-700 border border-green-500/20 px-2 py-0.5 rounded font-bold">CANLI</span>
          </div>
          <p className="text-[11px] text-on-surface-variant">pg havuzu — anlık (scrape anında okunur)</p>
          <div className="pt-2 border-t border-outline-variant/10 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>Toplam:</span><span className="text-on-surface font-bold">{m.dbPool.total ?? 0}</span></div>
            <div className="flex justify-between"><span>Boşta:</span><span className="text-emerald-700 font-bold">{m.dbPool.idle ?? 0}</span></div>
            <div className="flex justify-between"><span>Bekleyen istek:</span><span className={`font-bold ${(m.dbPool.waiting ?? 0) > 0 ? 'text-red-600' : 'text-on-surface-variant'}`}>{m.dbPool.waiting ?? 0}</span></div>
          </div>
        </div>

        <div className={`bg-surface-container-low border border-outline-variant/10 border-l-4 ${
          m.despatchIntegratorCircuitOpen ? 'border-l-red-500' : 'border-l-primary-container'
        } p-6 rounded-xl space-y-3 shadow-sm`}>
          <div className="flex justify-between items-center gap-2">
            <span className="font-bold text-on-surface uppercase tracking-wider">e-İrsaliye İletim Kuyruğu</span>
            <span className={`text-[10px] px-2 py-0.5 rounded font-bold border ${
              m.despatchIntegratorCircuitOpen
                ? 'bg-red-500/10 text-red-600 border-red-500/20'
                : 'bg-green-500/10 text-emerald-700 border-green-500/20'
            }`}>
              {m.despatchIntegratorCircuitOpen ? 'DEVRE AÇIK' : 'HAZIR'}
            </span>
          </div>
          <p className="text-[11px] text-on-surface-variant">GİB Entegratör devre kesici (COMP-602.2)</p>
          <div className="pt-2 border-t border-outline-variant/10 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>Bekleyen (QUEUED):</span><span className="text-primary font-bold">{m.despatchQueue.QUEUED ?? 0}</span></div>
            <div className="flex justify-between"><span>Başarısız (FAILED):</span><span className="text-red-600 font-bold" data-testid="metric-despatch-failed">{m.despatchQueue.FAILED ?? 0}</span></div>
            <div className="flex justify-between"><span>En eski (sn):</span><span className="text-on-surface-variant font-bold">{m.despatchQueue.oldestQueuedAgeSeconds}</span></div>
          </div>
        </div>

        <div className="bg-surface-container-low border border-outline-variant/10 border-l-4 border-l-secondary p-6 rounded-xl space-y-3 shadow-sm">
          <div className="flex justify-between items-center gap-2">
            <span className="font-bold text-on-surface uppercase tracking-wider">Cihaz Envanteri</span>
          </div>
          <p className="text-[11px] text-on-surface-variant">Kayıtlı cihazların anlık durum dağılımı</p>
          <div className="pt-2 border-t border-outline-variant/10 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>Kayıtlı:</span><span className="text-on-surface font-bold">{m.devices.registered ?? 0}</span></div>
            <div className="flex justify-between"><span>Aktif (son 10 dk):</span><span className="text-emerald-700 font-bold">{m.devices.active ?? 0}</span></div>
            <div className="flex justify-between"><span>Çevrimdışı:</span><span className="text-primary font-bold">{m.devices.offline ?? 0}</span></div>
            <div className="flex justify-between"><span>Bloke:</span><span className="text-red-600 font-bold">{m.devices.blocked ?? 0}</span></div>
          </div>
        </div>

        <div className={`bg-surface-container-low border border-outline-variant/10 border-l-4 ${
          m.notifications.circuitOpenChannels > 0 ? 'border-l-red-500' : 'border-l-primary'
        } p-6 rounded-xl space-y-3 shadow-sm`}>
          <div className="flex justify-between items-center gap-2">
            <span className="font-bold text-on-surface uppercase tracking-wider">Bildirim Yeniden Deneme Kuyruğu</span>
          </div>
          <p className="text-[11px] text-on-surface-variant">En yakın "DLQ" eşdeğeri — klasik mesaj kuyruğu altyapısı yok</p>
          <div className="pt-2 border-t border-outline-variant/10 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>Beklemede:</span><span className="text-primary font-bold" data-testid="metric-notification-retry">{m.notifications.retryQueue}</span></div>
            <div className="flex justify-between"><span>Devresi açık kanal:</span><span className={`font-bold ${m.notifications.circuitOpenChannels > 0 ? 'text-red-600' : 'text-emerald-700'}`}>{m.notifications.circuitOpenChannels}</span></div>
          </div>
        </div>

        <div className={`bg-surface-container-low border border-outline-variant/10 border-l-4 ${
          m.http.errorRatePct > 5 ? 'border-l-red-500' : 'border-l-green-500'
        } p-6 rounded-xl space-y-3 shadow-sm`}>
          <div className="flex justify-between items-center gap-2">
            <span className="font-bold text-on-surface uppercase tracking-wider">REST API Hata Oranı</span>
            <span className={`text-[10px] px-2 py-0.5 rounded font-bold border ${
              m.http.errorRatePct > 5
                ? 'bg-red-500/10 text-red-600 border-red-500/20'
                : 'bg-green-500/10 text-emerald-700 border-green-500/20'
            }`}>
              {m.http.errorRatePct > 5 ? 'YÜKSEK' : 'NORMAL'}
            </span>
          </div>
          <p className="text-[11px] text-on-surface-variant">Süreç başlangıcından bu yana, tüm uçlar</p>
          <div className="pt-2 border-t border-outline-variant/10 space-y-1.5 text-on-surface-variant">
            <div className="flex justify-between"><span>Toplam istek:</span><span className="text-on-surface font-bold">{m.http.totalRequests}</span></div>
            <div className="flex justify-between"><span>5xx hata:</span><span className="text-red-600 font-bold">{m.http.errorRequests}</span></div>
            <div className="flex justify-between"><span>Hata oranı:</span><span className="text-primary font-bold" data-testid="metric-error-rate">%{m.http.errorRatePct}</span></div>
          </div>
        </div>

      </div>

    </div>
  );
};
