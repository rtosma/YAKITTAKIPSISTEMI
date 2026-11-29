export interface Vehicle {
  id: string;
  plate: string;
  brandModel: string;
  type: 'Kamyon' | 'Ekskavatör' | 'Dozer' | 'Silindir' | 'Beton Mikseri' | 'Binek Hizmet';
  rfidTag: string;
  assignedDriver: string;
  siteName: string;
  fuelCapacityLiters: number;
  lastRefuelDate: string;
  lastRefuelLiters: number;
  totalRefuelsCount: number;
  // FLEET-1401: BLOKE, PASİF'ten anlam olarak ayrı (PASİF: filodan çıkmış,
  // BLOKE: filoda aktif ama yakıt alımı geçici durdurulmuş) — backend'de
  // teknik etkisi aynı (AKTİF dışı = ikmal reddi), bkz. vehicleSchema.ts.
  status: 'AKTİF' | 'BAKIMDA' | 'PASİF' | 'BLOKE';
}

// FLEET-1402 — pompada okutulan, ne bir şoför kartına ne bir araç etiketine
// eşleşen RFID UID'si (backend Socket.io 'rfid:unmatched' olayının payload'ı).
export interface UnmatchedRfidAlert {
  cardUid: string;
  siteName: string;
  deviceId: string | null;
  detectedAt: string;
}

// FE-808 Kapsam: "Araç/sürücü bloke etme ve kart kayıp bildirimi." AUTH-210
// (backend rfid_card_blacklist) zaten tam bir kayıp/blokaj/değiştirme akışı
// sunuyordu — frontend'de HİÇ arayüzü yoktu.
export interface RfidBlacklistRecord {
  id: string;
  card_uid: string;
  status: 'LOST' | 'BLOCKED' | 'REPLACED';
  reason: string | null;
  replaced_by_card_uid: string | null;
  reported_by: string;
  created_at: string;
  updated_at: string;
}

// FLEET-1407 — bir aracın bakım/servis geçmişi (append-only, backend
// vehicle_maintenance_records tablosu).
export interface VehicleMaintenanceRecord {
  id: string;
  vehicleId: string;
  vehiclePlate: string;
  maintenanceType: string;
  performedAt: string;
  odometerValue: number | null;
  costAmount: number;
  operationsDescription: string;
  nextDueDate: string | null;
  nextDueMeterValue: number | null;
  createdBy: string;
  createdAt: string;
}

// FE-813 Kapsam: "Km/motor-saat giriş ekranı." Backend (FLEET-1404 +
// RES-903, vehicle_meter_readings) zaten tamdı — APPEND-ONLY (bir düzeltme
// eski satırı SİLMEZ, correctsReadingId ile yeni bir satır ekler).
export type MeterType = 'KM' | 'MOTOR_SAAT';

export interface MeterReading {
  id: string;
  vehicleId: string;
  vehiclePlate: string;
  meterType: MeterType;
  value: number;
  readingAt: string;
  periodLabel: string;
  source: 'MANUEL' | 'TOPLU' | 'IKMAL';
  isSuspicious: boolean;
  suspicionReasons: string[];
  overrideApproved: boolean;
  overrideReason: string | null;
  approvedBy: string | null;
  correctsReadingId: string | null;
  note: string | null;
  enteredBy: string;
  createdAt: string;
}

/**
 * RES-903 AC: "Doğrulama uyarısı girişi engellememeli, onay isteyerek
 * geçişe izin vermelidir." Backend şüpheli bir girişi `overrideReason`
 * olmadan 409 METER_READING_SUSPICIOUS ile reddeder — bu, apiFetch'in
 * err.details'inde taşınan payload'ın şekli (bkz. useMeterReadings.ts).
 */
export interface MeterReadingSuspicionDetail {
  error: 'METER_READING_SUSPICIOUS';
  reasons: ('BACKWARD' | 'ABSURD_JUMP' | 'DUPLICATE_PERIOD')[];
  // backend/src/fleet/meterValidation.ts MeterCheckResult['detail'] — bir
  // metin DEĞİL, yapılandırılmış bir ölçüm nesnesi (doğrudan JSX child
  // olarak render edilemez — bkz. useMeterReadings.ts formatSuspicionDetail).
  detail: { dailyMax: number; elapsedDays?: number; deltaValue?: number; impliedDaily?: number };
  requiresOverride: true;
}

export interface BulkMeterResultRow {
  vehiclePlate: string;
  ok: boolean;
  readingId?: string;
  suspicious?: boolean;
  reasons?: string[];
  error?: string;
  message?: string;
}

export interface MissingMeterReadings {
  periodLabel: string;
  missingCount: number;
  bySite: Array<{ siteName: string; plates: string[] }>;
}

export interface Driver {
  id: string;
  name: string;
  tcNo: string;
  phone: string;
  licenseType: string;
  assignedVehiclePlate: string;
  rfidCardId: string;
  siteName: string;
  performanceScore: number; // 0 - 100
  totalFuelPumpedLiters: number;
  status: 'AKTİF' | 'SAHADA' | 'İZİNLİ' | 'PASİF';
}
