import { Dispatch, RefObject, SetStateAction, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlarmRaisedEvent, FuelTransaction, HardwareLog, QuotaExhaustedAlert, Tank, UnmatchedRfidAlert } from '../../types';
import { playAlertBeep } from '../../utils/alertSound';
import { connectSocket, disconnectSocket, socket } from '../../utils/socket';
import { toTank, toTransaction } from '../apiMappers';
import { ShowToast } from '../appContextTypes';

interface Deps {
  isAuthenticated: boolean;
  showToast: ShowToast;
  setTanks: Dispatch<SetStateAction<Tank[]>>;
  setTransactions: Dispatch<SetStateAction<FuelTransaction[]>>;
  setUnmatchedRfidAlerts: Dispatch<SetStateAction<UnmatchedRfidAlert[]>>;
  setQuotaExhaustedAlerts: Dispatch<SetStateAction<QuotaExhaustedAlert[]>>;
  addHardwareLog: (log: Omit<HardwareLog, 'id' | 'timestamp'>) => void;
  isLogStreamActiveRef: RefObject<boolean>;
}

// FE-801: Socket.io canlı bağlantı. Bir ikmal tamamlandığında (başka bir
// sekmede/kullanıcıda dahi olsa) tank seviyeleri ve işlem geçmişi sayfa
// yenilenmeden anında güncellenir.
export function useLiveSocket({
  isAuthenticated,
  showToast,
  setTanks,
  setTransactions,
  setUnmatchedRfidAlerts,
  setQuotaExhaustedAlerts,
  addHardwareLog,
  isLogStreamActiveRef
}: Deps) {
  // FE-802: TransactionsPage kendi TanStack Query önbelleğinden okuyor — bir
  // dispense olayı Socket.io üzerinden geldiğinde o önbelleği de geçersiz
  // kılmak için (bkz. aşağıdaki handleDispenseCompleted).
  const queryClient = useQueryClient();
  const wasConnectedRef = useRef(false);
  // FE-801 AC: "Eski veri açıkça işaretlenmelidir." — bağlantı henüz hiç
  // kurulmamışken (ilk render) bir "eski veri" yanıp sönmesin diye iyimser
  // (true) başlar; İLK gerçek 'disconnect' onu false'a çeker.
  const [isSocketConnected, setIsSocketConnected] = useState<boolean>(true);
  const [deviceOnlineStatus, setDeviceOnlineStatus] = useState<Record<string, boolean>>({});
  const [unreadAlarmCount, setUnreadAlarmCount] = useState(0);

  useEffect(() => {
    if (!isAuthenticated) {
      disconnectSocket();
      return;
    }

    const handleDispenseCompleted = (payload: { transaction: any; tanks: any[] }) => {
      setTanks(payload.tanks.map(toTank));

      const newTx = toTransaction(payload.transaction);
      // Aynı işlem zaten local olarak eklenmiş olabilir (ikmali BEN
      // başlattıysam addFuelTransaction kendi fetchTransactions'ını zaten
      // çağırdı) — id'ye göre tekilleştir.
      setTransactions(prev => prev.some(p => p.id === newTx.id) ? prev : [newTx, ...prev]);

      // TransactionsPage'in sunucu taraflı sayfalı sorgusu ayrı bir önbellekte
      // yaşıyor (bkz. useTransactionsQuery) — o sayfa açıksa yeni ikmali
      // görebilsin diye geçersiz kılınıyor (React Query açık sorguları
      // otomatik olarak arka planda yeniden çeker).
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
    };

    // FLEET-1402 AC: "Eşleşmemiş kart okutulduğunda uyarı... panele anlık
    // düşmelidir." Aynı UID kısa aralıkla tekrar okutulursa (kart sahibi
    // ısrarla deniyor) listeyi ŞİŞİRMEMEK için cardUid'e göre tekilleştirilir
    // — YENİ okutma, aynı UID'nin ESKİ girdisinin ÜZERİNE yazar (zaman damgası
    // güncellenir), yığılmaz.
    const handleUnmatchedRfid = (payload: UnmatchedRfidAlert) => {
      setUnmatchedRfidAlerts(prev => [payload, ...prev.filter(a => a.cardUid !== payload.cardUid)].slice(0, 10));
    };

    // FE-810 AC: "Kota tükendiğinde ekrana anlık uyarı düşmelidir." rfid:unmatched
    // İLE AYNI tekilleştirme deseni — permissionId'ye göre (aynı izin kısa
    // aralıkla tekrar tükenirse yığılmaz, güncellenir).
    const handleQuotaExhausted = (payload: QuotaExhaustedAlert) => {
      setQuotaExhaustedAlerts(prev => [payload, ...prev.filter(a => a.permissionId !== payload.permissionId)].slice(0, 10));
    };

    // FE-815 AC: "Kritik alarm ekranda anlık bildirim üretmelidir." + "okunmamış
    // sayacı." rfid:unmatched/quota:exhausted İLE AYNI toast deseni; sesli
    // uyarı SADECE CRITICAL için VE kullanıcı daha önce etkinleştirdiyse
    // (bkz. utils/alertSound.ts — tarayıcı autoplay politikası).
    const handleAlarmRaised = (payload: AlarmRaisedEvent) => {
      setUnreadAlarmCount(prev => prev + 1);
      showToast(`${payload.title}${payload.siteName ? ` — ${payload.siteName}` : ''}`, payload.severity === 'CRITICAL' ? 'error' : payload.severity === 'WARNING' ? 'warning' : 'info');
      if (payload.severity === 'CRITICAL') playAlertBeep();
    };

    // FE-801 AC: bağlantı koptuğunda "Bağlantı Yenileniyor..." uyarısı +
    // exponential backoff ile yeniden bağlanma (socket.io-client'ın
    // reconnectionDelay/reconnectionDelayMax ayarı bunu zaten yapar — bkz.
    // utils/socket.ts). Kasıtlı (logout / sekme gizlenme) kopmalarda toast
    // gösterilmez — yalnızca gerçek bağlantı sorunlarında.
    const handleConnect = () => {
      // TEST-1004: e2e testleri canlı olay enjekte etmeden ÖNCE gerçek bağlantıyı bu işaretten bekler (isSocketConnected başlangıçta iyimser true).
      document.documentElement.dataset.socket = 'connected';
      if (wasConnectedRef.current) {
        showToast('Canlı bağlantı yeniden sağlandı.', 'success');
      }
      wasConnectedRef.current = true;
      setIsSocketConnected(true);
    };
    const handleDisconnect = (reason: string) => {
      document.documentElement.dataset.socket = 'disconnected';
      // FE-801 AC: "Eski veri açıkça işaretlenmelidir." Nedeni ne olursa
      // olsun (kasıtlı sekme gizlenmesi dahil) — bağlantı canlı DEĞİLKEN
      // ekranda duran veri artık kanıtlanmış-güncel değildir, bu yüzden
      // toast'tan (yalnızca GERÇEK kopmalarda gösterilir) FARKLI olarak her
      // koşulda işaretleniyor.
      setIsSocketConnected(false);
      if (reason !== 'io client disconnect') {
        showToast('Bağlantı Yenileniyor...', 'warning');
      }
    };
    // FE-801 AC: "Pompa debisinin, tank seviyelerinin... gecikmesiz
    // güncellenmesi." Backend `telemetry:data`/`device:status`'ü ZATEN
    // `tenant:` odasına yayınlıyordu ama önceden burada HİÇ dinleyici yoktu.
    // Ham telemetri (distanceMm/batteryVoltage/...) cihaza göre değişen,
    // sunucu tarafında (strapping tablosu + ASTM D1250 düzeltmesi ile)
    // hacme çevrilmesi gereken bir sinyaldir — bu dönüşümü İSTEMCİDE
    // TEKRARLAMAK (yanlış/kalibrasyonsuz bir sayı göstermek riskiyle)
    // BİLİNÇLİ olarak YAPILMADI. Bunun yerine "hangi cihaz o an
    // çevrimiçi" bilgisi tutuluyor — tank/pompa
    // ekranlarının doğru sayıyı yine `dispense:completed`/REST'ten (mevcut,
    // doğrulanmış kaynak) aldığı, yalnızca CANLILIK sinyalinin buradan
    // geldiği bir model.
    const handleTelemetryData = (payload: { deviceId?: string; siteId?: string; deviceType?: string }) => {
      // FE-806 Kapsam: "Canlı log akışı (WebSocket)." Önceden bu terminal
      // yalnızca UI'dan tetiklenen SAHTE olaylarla (ping butonu, kalibrasyon
      // sihirbazı) doluyordu — GERÇEK bir WebSocket akışı yoktu. Artık
      // backend'in zaten yayınladığı bu olay (FE-801'in tank/pompa
      // canlılığı için kullandığı KAYNAK) log terminaline de yansıyor.
      if (isLogStreamActiveRef.current && payload?.deviceId) {
        addHardwareLog({ deviceCode: payload.deviceId, siteName: payload.siteId, tag: 'SENSOR', message: `[TELEMETRY] ${payload.deviceType || 'cihaz'} veri paketi alındı.` });
      }
    };
    const handleDeviceStatusChanged = (payload: { deviceId: string; status: 'ONLINE' | 'OFFLINE'; siteId?: string }) => {
      if (!payload?.deviceId) return;
      setDeviceOnlineStatus((prev) => ({ ...prev, [payload.deviceId]: payload.status === 'ONLINE' }));
      if (isLogStreamActiveRef.current) {
        addHardwareLog({ deviceCode: payload.deviceId, siteName: payload.siteId, tag: payload.status === 'ONLINE' ? 'MQTT' : 'WARN', message: `[DEVICE_STATUS] Cihaz durumu → ${payload.status}` });
      }
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('dispense:completed', handleDispenseCompleted);
    socket.on('rfid:unmatched', handleUnmatchedRfid);
    socket.on('quota:exhausted', handleQuotaExhausted);
    socket.on('alarm:raised', handleAlarmRaised);
    socket.on('telemetry:data', handleTelemetryData);
    socket.on('device:status', handleDeviceStatusChanged);

    document.documentElement.dataset.socket = socket.connected ? 'connected' : 'connecting';
    connectSocket();

    // FE-801 AC: sekme arka plana alındığında bağlantıyı kapatıp gereksiz
    // render/bellek sızıntısını önle; tekrar görünür olunca sessizce (toast
    // göstermeden) yeniden bağlan.
    const handleVisibilityChange = () => {
      if (document.hidden) {
        socket.disconnect();
        setIsSocketConnected(false);
      } else {
        wasConnectedRef.current = false;
        connectSocket();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('dispense:completed', handleDispenseCompleted);
      socket.off('rfid:unmatched', handleUnmatchedRfid);
      socket.off('quota:exhausted', handleQuotaExhausted);
      socket.off('alarm:raised', handleAlarmRaised);
      socket.off('telemetry:data', handleTelemetryData);
      socket.off('device:status', handleDeviceStatusChanged);
      disconnectSocket();
      wasConnectedRef.current = false;
    };
  }, [isAuthenticated]);

  const clearUnreadAlarmCount = () => setUnreadAlarmCount(0);

  return { isSocketConnected, deviceOnlineStatus, unreadAlarmCount, clearUnreadAlarmCount };
}
