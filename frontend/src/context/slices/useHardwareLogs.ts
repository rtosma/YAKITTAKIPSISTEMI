import { useEffect, useRef, useState } from 'react';
import { HardwareLog } from '../../types';
import { formatTime } from '../../utils/format';
import { ShowToast } from '../appContextTypes';

// FE-806 Teknik Not: "Canlı log ekranı sınırsız birikmemelidir; sabit
// tampon (öneri: son 500 satır)." Önceden bu dizi HİÇBİR sınır olmadan
// büyüyordu (bellek sızıntısı, AC ihlali) — artık en eski satırlar atılır.
const MAX_HARDWARE_LOG_LINES = 500;

/** Geliştirici paneli: canlı IoT log terminali + gecikme göstergesi. */
export function useHardwareLogs(showToast: ShowToast) {
  // NOT: Sahte IoT log akışı simülasyonu kaldırıldı. hardwareLogs yalnızca gerçek
  // soket olayları ve kullanıcı eylemleriyle (addHardwareLog) dolar.
  const [hardwareLogs, setHardwareLogs] = useState<HardwareLog[]>([]);
  const hardwareLogSeq = useRef(0);
  const [simulatedLatencyMs, setSimulatedLatencyMs] = useState<number>(14);
  const [isLogStreamActive, setIsLogStreamActive] = useState<boolean>(true);
  // FE-806 Teknik Not: "duraklat düğmesi olmalıdır." Soket bağlantısının
  // KENDİSİ duraklatmayla kesilmez (telemetri/tank/pompa ekranları hâlâ
  // canlı kalmalı) — yalnızca CANLI LOG TERMİNALİNE yeni satır eklenmesi
  // duraklatılır. Ref kullanılıyor ki bu ayarı değiştirmek soket
  // useEffect'ini yeniden çalıştırıp bağlantıyı KOPARMASIN.
  const isLogStreamActiveRef = useRef(true);
  useEffect(() => { isLogStreamActiveRef.current = isLogStreamActive; }, [isLogStreamActive]);

  // Simulate network ping latency oscillation (for Developer Dashboard)
  useEffect(() => {
    const interval = setInterval(() => {
      setSimulatedLatencyMs(prev => Math.max(8, Math.min(38, prev + Math.floor(Math.random() * 5) - 2)));
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  const addHardwareLog = (log: Omit<HardwareLog, 'id' | 'timestamp'>) => {
    const now = new Date();
    const timeStr = formatTime(now, { seconds: true });
    hardwareLogSeq.current += 1;
    setHardwareLogs(prev => {
      const next = [
        ...prev,
        {
          ...log,
          id: `${Date.now()}-${hardwareLogSeq.current}`,
          timestamp: timeStr
        }
      ];
      return next.length > MAX_HARDWARE_LOG_LINES ? next.slice(next.length - MAX_HARDWARE_LOG_LINES) : next;
    });
  };

  const clearHardwareLogs = () => {
    setHardwareLogs([]);
    showToast('IoT log ekranı temizlendi', 'info');
  };

  return {
    hardwareLogs,
    addHardwareLog,
    clearHardwareLogs,
    simulatedLatencyMs,
    setSimulatedLatencyMs,
    isLogStreamActive,
    setIsLogStreamActive,
    isLogStreamActiveRef
  };
}
