import { redisPool } from '../db/redisPool';
import { AlarmCategory, AlarmSeverity, raiseAlarmForCurrentTenant } from '../db/tenantDb';
import { DeviceFaultDTO } from '../schemas/deviceFaultSchema';
import { logger } from '../utils/logger';

/**
 * FW-1315 — Cihazın bildirdiği akışmetre arızası / müdahale olayı → birleşik alarm (AI-507).
 * AI-501'in (sunucu tarafı seviye↔debi korelasyonu) cihaz seviyesindeki tamamlayıcısıdır.
 * FW-1312 — aynı uçtan harici RTC arızaları (DEVICE_CLOCK_FAULT).
 * FW-1313 — açılışta görülen anormal reset (DEVICE_RESET): yazılım çökmesi ile besleme sorunu ayrı alarmdır,
 * çünkü sahada yapılacak iş farklıdır (firmware hatası ↔ güç kaynağı/kablo).
 */
type AlarmSpec = { category: AlarmCategory; severity: AlarmSeverity; key: string; title: string };

const RESET_ALARMS: Record<'CRASH' | 'BROWNOUT', AlarmSpec> = {
  CRASH: {
    category: 'DEVICE_RESET',
    severity: 'WARNING',
    key: 'DEVICE_RESET:CRASH',
    title: 'Cihaz beklenmedik şekilde yeniden başladı (yazılım çökmesi / watchdog)'
  },
  BROWNOUT: {
    category: 'DEVICE_RESET',
    severity: 'WARNING',
    key: 'DEVICE_RESET:BROWNOUT',
    title: 'Cihazın besleme gerilimi düştü ve yeniden başladı — güç kaynağı ve kablolar kontrol edilmeli'
  }
};

const FAULT_ALARMS: Record<Exclude<DeviceFaultDTO['type'], 'UNEXPECTED_RESET'>, AlarmSpec> = {
  // FUEL-406 (oturumsuz akış telemetrisi) ile AYNI olayın cihazdan görülen hâli: aynı alarmda toplanır.
  UNEXPECTED_FLOW: {
    category: 'UNAUTHORIZED_FLOW',
    severity: 'CRITICAL',
    key: 'UNAUTHORIZED_FLOW',
    title: 'Pompa kapalıyken akış'
  },
  FLOW_RATE_IMPLAUSIBLE: {
    category: 'FLOW_METER_FAULT',
    severity: 'CRITICAL',
    key: 'FLOW_METER_FAULT:RATE',
    title: 'Akışmetre imkânsız debi gösterdi, pompa kesildi'
  },
  NO_FLOW: {
    category: 'FLOW_METER_FAULT',
    severity: 'WARNING',
    key: 'FLOW_METER_FAULT:NO_FLOW',
    title: 'Pompa açık, sayaçtan akış yok — kesildi'
  },
  // FW-1312: harici pilli RTC. İkmali kesmez; ama saat ağ gelene kadar güvenilmez olduğundan cihaz
  // güç kesintisinden sonra çevrimdışı yetki veremez (ya da RTC_DRIFT'te zaman damgaları şüphelidir).
  RTC_LOST_POWER: {
    category: 'DEVICE_CLOCK_FAULT',
    severity: 'WARNING',
    key: 'DEVICE_CLOCK_FAULT:LOST_POWER',
    title: 'Cihaz saat pili bitmiş/çıkarılmış (RTC durmuş) — pil değiştirilmeli'
  },
  RTC_NOT_RESPONDING: {
    category: 'DEVICE_CLOCK_FAULT',
    severity: 'WARNING',
    key: 'DEVICE_CLOCK_FAULT:NOT_RESPONDING',
    title: 'Cihaz saat modülü (RTC) yanıt vermiyor'
  },
  RTC_INVALID_TIME: {
    category: 'DEVICE_CLOCK_FAULT',
    severity: 'WARNING',
    key: 'DEVICE_CLOCK_FAULT:INVALID',
    title: 'Cihaz saat modülü (RTC) geçersiz zaman gösterdi'
  },
  RTC_DRIFT: {
    category: 'DEVICE_CLOCK_FAULT',
    severity: 'WARNING',
    key: 'DEVICE_CLOCK_FAULT:DRIFT',
    title: 'Cihaz saati (RTC) tolerans dışında kaymış — çevrimdışı kayıt saatleri şüpheli'
  }
};

const DEDUP_TTL_SECONDS = 30 * 24 * 60 * 60;

export interface DeviceFaultReporter {
  deviceId: string;
  siteName: string;
  tenantId: string;
}

/** Tenant bağlamında çağrılır. */
export async function reportDeviceFault(
  hw: DeviceFaultReporter,
  fault: DeviceFaultDTO
): Promise<{ status: 'RECORDED' | 'DUPLICATE' }> {
  const dedupKey = `device-fault:${hw.deviceId}:${fault.faultId}`;
  const fresh = await redisPool.client.set(dedupKey, '1', 'EX', DEDUP_TTL_SECONDS, 'NX');
  if (fresh !== 'OK') return { status: 'DUPLICATE' };

  const spec =
    fault.type === 'UNEXPECTED_RESET'
      ? RESET_ALARMS[fault.resetReason === 'BROWNOUT' ? 'BROWNOUT' : 'CRASH']
      : FAULT_ALARMS[fault.type];
  try {
    await raiseAlarmForCurrentTenant({
      alarmKey: `${spec.key}:${hw.deviceId}`,
      category: spec.category,
      severity: spec.severity,
      title: `${spec.title}: ${hw.deviceId}`,
      siteName: hw.siteName,
      subjectType: 'DEVICE',
      subjectId: hw.deviceId,
      detail: {
        source: 'DEVICE',
        type: fault.type,
        faultId: fault.faultId,
        occurredAt: fault.occurredAt ?? null,
        sessionId: fault.sessionId ?? null,
        liters: fault.liters ?? null,
        flowRateLpm: fault.flowRateLpm ?? null,
        count: fault.count ?? 1,
        clockDriftMs: fault.clockDriftMs ?? null,
        resetReason: fault.resetReason ?? null
      }
    });
  } catch (err) {
    // Alarm yazılamadı: cihaz yeniden göndersin, "mükerrer" sayılmasın.
    await redisPool.client.del(dedupKey).catch(() => undefined);
    throw err;
  }
  logger.warn({ deviceId: hw.deviceId, tenantId: hw.tenantId, fault }, `🚨 [FW-1315] Cihaz arıza bildirdi: ${fault.type}`);
  return { status: 'RECORDED' };
}
