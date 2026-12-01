// FE-809 Kapsam: "Pompa/tabanca tanımı ve tank ilişkisi" + "Cihaz durumu,
// son telemetri." Bu tenant'ın KENDİ GET /hardware-devices'ı — SUPER_ADMIN'in
// çapraz-tenant /devices'ından (FE-806, types.ts HardwareDevice) AYRI.
export interface TenantHardwareDevice {
  id: string;
  deviceId: string;
  name: string;
  siteName: string;
  status: string;
  tankName: string | null;
  firmwareVersion: string | null;
  lastSeenAt: string | null;
  lastReportedRssi: number | null;
  // FE-814 — FUEL-404.1'in GERÇEKTEN uygulanmış (ack'lenmiş) k_factor'ü;
  // önceden bu listede hiç yoktu.
  kFactor: number | null;
}

// FE-814 Kapsam: "Cihaz kalibrasyon ekranı." FUEL-404.1 — APPEND-ONLY komut
// geçmişi. `status`: IKINCI_ONAY_BEKLIYOR (±%20 eşiği aşıldı, cihaza HENÜZ
// gönderilmedi) | BEKLIYOR (gönderildi, ack bekleniyor) | ONAYLANDI (cihaz
// ack'ledi, k_factor GERÇEKTEN uygulandı) | REDDEDILDI (cihaz NACK) |
// ZAMAN_ASIMI (5 dk içinde ack gelmedi — "ulaşmadı", BAŞARI DEĞİL).
export type CalibrationCommandStatus = 'IKINCI_ONAY_BEKLIYOR' | 'BEKLIYOR' | 'ONAYLANDI' | 'REDDEDILDI' | 'ZAMAN_ASIMI';

export interface CalibrationCommand {
  id: string;
  deviceId: string;
  previousKFactor: number | null;
  newKFactor: number;
  reason: string;
  referenceMeasurement: { referenceVolumeLiters?: number; measuredLiters?: number; ambientTemperatureCelsius?: number } | null;
  requestedBy: string;
  requiresSecondApproval: boolean;
  approvedBy: string | null;
  approvedAt: string | null;
  status: CalibrationCommandStatus;
  sentAt: string | null;
  ackedAt: string | null;
  isRollback: boolean;
  createdAt: string;
}

// FE-814 Kapsam: "Test alım sihirbazı ... sapma ... önerilen K-factor."
// FUEL-404.2 — referans kap ölçümünün backend'de sapma/öneri hesabı.
export interface CalibrationTestIntake {
  id: string;
  deviceId: string;
  tankName: string;
  referenceVolumeLiters: number;
  measuredLiters: number;
  ambientTemperatureCelsius: number | null;
  kFactorAtTest: number;
  deviationRatio: number;
  proposedKFactor: number;
  verifiesCalibrationCommandId: string | null;
  requestedBy: string;
  createdAt: string;
}

/** FE-809 Kapsam: "Cihaz eşleştirme (provisioning) akışı ve QR/claim kodu gösterimi." IOT-304. */
export interface DeviceClaimCode {
  id: string;
  code: string;
  siteName: string;
  deviceName: string;
  tankName: string | null;
  status: string; // 'PENDING' | 'REDEEMED' | 'EXPIRED' (bkz. backend)
  expiresAt: string;
  redeemedDeviceId: string | null;
  redeemedAt: string | null;
  createdAt: string;
}

/** FE-809 AC: "Strapping table yüklemesi hata raporuyla birlikte çalışmalıdır." FUEL-403.1. */
export interface StrappingUploadError {
  row: number;
  message: string;
}

export interface HardwareDevice {
  id: string;
  deviceCode: string;
  name: string;
  type: 'Debimetre & Solenoid' | 'Ultrasonik Tank Sensörü' | 'RFID Okuyucu' | 'Master Gateway';
  siteName: string;
  status: 'ONLINE' | 'OFFLINE' | 'SİNYAL_ZAYIF';
  // Bu alanlar yalnızca cihaz gerçekten MQTT üzerinden veri gönderdiğinde
  // dolar (IOT-302 binary payload'ından); hiç bağlanmamış bir cihaz için
  // bilinmez — sahte değer üretmek yerine undefined bırakılır.
  companyName?: string;
  firmwareVersion?: string;
  ipAddress?: string;
  signalRssi?: number;
  lastPing?: string;
  // FE-806: device_presence_events/device_health_scores'tan (GET /devices) — hiç veri yoksa null.
  lastHeartbeatAt: string | null;
  healthScore: number | null;
}

/** FE-806: GET /admin/system-metrics — OPS-1107'nin ZATEN var olan Prometheus registry'sinden okunan özet. */
export interface SystemMetricsSnapshot {
  mqtt: { messagesTotal: number; errorsTotal: number; rejectedTotal: number };
  devices: Record<string, number>; // state -> count (registered/active/offline/blocked)
  despatchQueue: Record<string, number> & { oldestQueuedAgeSeconds: number }; // status -> count + yaş
  notifications: { retryQueue: number; circuitOpenChannels: number };
  despatchIntegratorCircuitOpen: boolean;
  http: { totalRequests: number; errorRequests: number; errorRatePct: number };
  dbPool: Record<string, number>; // state -> count (total/idle/waiting)
}

export interface HardwareLog {
  id: string;
  timestamp: string;
  deviceCode: string;
  tag: 'MQTT' | 'RFID' | 'PUMP' | 'SENSOR' | 'WARN' | 'ERR' | string;
  message: string;
  siteName?: string;
}
