import {
  Company,
  CrossSitePermission,
  CrossSiteSettlementSummaryRow,
  DeviceClaimCode,
  Driver,
  FuelQuota,
  FuelTransaction,
  HardwareDevice,
  Tank,
  TenantHardwareDevice,
  Vehicle
} from '../types';
import { formatDateTime } from '../utils/format';

// Backend satırları DB kolon adlarıyla (snake_case) döner; panel modelleri camelCase'dir.
// Dönüşümün TEK yeri burasıdır — REST yanıtları, Socket.io olayları ve React Query
// kancaları aynı eşleyiciyi kullanır.

/** GET /companies/me → panelin firma modeli. */
export function toCompanyProfile(d: any): Company {
  return {
    id: d.id,
    name: d.name,
    code: d.code || String(d.id || '').toUpperCase(),
    taxNumber: d.taxNumber || '',
    city: d.city || '',
    licenseStatus: d.licenseStatus || 'AKTİF',
    licenseExpiry: d.licenseExpiry || '',
    lastActivityAt: null, // FE-805: yalnızca SUPER_ADMIN firma listesinde (GET /companies) dolar, /companies/me'de yok
    sites: Array.isArray(d.sites)
      ? d.sites.map((s: any) => ({
          id: s.id,
          name: s.name,
          location: s.location || '',
          activeTanksCount: s.activeTanksCount ?? 0,
          activeVehiclesCount: s.activeVehiclesCount ?? 0
        }))
      : [],
    modules: {
      aiAnomaly: !!d.modules?.aiAnomaly,
      eInvoice: !!d.modules?.eInvoice,
      smartWarehouse: !!d.modules?.smartWarehouse,
      maintenanceTrack: !!d.modules?.maintenanceTrack,
      driverScore: !!d.modules?.driverScore,
      crossSiteAuth: !!d.modules?.crossSiteAuth
    },
    activeVehiclesCount: d.activeVehiclesCount ?? 0,
    totalFuelThisMonth: d.totalFuelThisMonth ?? 0
  };
}

export function toVehicle(v: any): Vehicle {
  return {
    id: v.id,
    plate: v.plate,
    brandModel: v.brand_model,
    type: v.vehicle_type,
    siteName: v.site_name || 'Gebze Ana Şantiye',
    assignedDriver: v.assigned_driver_name || 'Atanmadı',
    rfidTag: v.rfid_tag,
    fuelCapacityLiters: v.fuel_capacity_liters != null ? Number(v.fuel_capacity_liters) : 0,
    lastRefuelDate: 'Henüz yok', // TODO: Calculate from transactions
    lastRefuelLiters: 0,
    totalRefuelsCount: 0,
    status: v.status
  };
}

export function toDriver(d: any): Driver {
  return {
    id: d.id,
    name: d.name,
    tcNo: d.tc_no,
    phone: d.phone,
    licenseType: d.license_type,
    rfidCardId: d.rfid_card_id,
    status: d.status,
    siteName: d.site_name || 'Gebze Ana Şantiye',
    assignedVehiclePlate: d.assigned_vehicle_plate || 'Atanmadı',
    performanceScore: 100, // Mock
    totalFuelPumpedLiters: 0 // Mock
  };
}

export function toTank(t: any): Tank {
  return {
    id: t.id,
    name: t.name,
    siteName: t.site_name || 'Gebze Ana Şantiye',
    capacityLiters: Number(t.capacity_liters),
    currentLevelLiters: Number(t.current_level_liters),
    fuelType: t.fuel_type,
    temperatureC: 22.5, // Mock from hardware
    lastRefillDate: 'Bilinmiyor',
    sensorId: 'SEN-' + t.id.substring(4, 10),
    status: t.status
  };
}

export function toTransaction(t: any): FuelTransaction {
  return {
    id: t.id,
    timestamp: formatDateTime(t.created_at, { seconds: true }),
    siteName: t.site_name,
    vehiclePlate: t.vehicle_plate,
    driverName: t.driver_name || '',
    tankName: t.tank_name || '',
    amountLiters: Number(t.amount_liters),
    flowRateLpm: t.flow_rate_lpm != null ? Number(t.flow_rate_lpm) : 0,
    pumpStatus: t.pump_status,
    type: t.type,
    rfidAuth: t.rfid_auth
  };
}

export function toCrossSitePermission(p: any): CrossSitePermission {
  return {
    id: p.id,
    vehiclePlate: p.vehicle_plate,
    driverName: p.driver_name || '',
    homeSite: p.home_site,
    targetSite: p.target_site,
    allowedLiters: Number(p.allowed_liters),
    usedLiters: Number(p.used_liters),
    expiryDate: p.expiry_date,
    status: p.status
  };
}

export function toSettlementRow(r: any): CrossSiteSettlementSummaryRow {
  return {
    id: r.id,
    siteA: r.site_a,
    siteB: r.site_b,
    monthLabel: r.month_label,
    movementCount: Number(r.movement_count),
    netCost: Number(r.net_cost),
    debtor: r.debtor,
    creditor: r.creditor,
    netAmount: Number(r.net_amount)
  };
}

export function toFuelQuota(q: any): FuelQuota {
  return {
    id: q.id,
    vehiclePlate: q.vehicle_plate,
    siteName: q.site_name,
    periodType: q.period_type,
    limitLiters: Number(q.limit_liters),
    carryoverPolicy: q.carryover_policy,
    periodStart: q.period_start,
    periodEnd: q.period_end,
    carriedOverLiters: Number(q.carried_over_liters),
    validFrom: q.valid_from,
    validUntil: q.valid_until,
    status: q.status,
    createdBy: q.created_by
  };
}

export function toTenantHardwareDevice(d: any): TenantHardwareDevice {
  return {
    id: d.id,
    deviceId: d.device_id,
    name: d.name,
    siteName: d.site_name,
    status: d.status,
    tankName: d.tank_name,
    firmwareVersion: d.firmware_version,
    lastSeenAt: d.last_seen_at,
    lastReportedRssi: d.last_reported_rssi,
    kFactor: d.k_factor !== null && d.k_factor !== undefined ? Number(d.k_factor) : null
  };
}

export function toDeviceClaimCode(c: any): DeviceClaimCode {
  return {
    id: c.id,
    code: c.code,
    siteName: c.site_name,
    deviceName: c.device_name,
    tankName: c.tank_name ?? null,
    status: c.status,
    expiresAt: c.expires_at,
    redeemedDeviceId: c.redeemed_device_id,
    redeemedAt: c.redeemed_at,
    createdAt: c.created_at
  };
}

export function toHardwareDevice(d: any): HardwareDevice {
  return {
    id: d.deviceCode,
    deviceCode: d.deviceCode,
    name: d.name,
    type: d.deviceCode.includes('TANK') ? 'Ultrasonik Tank Sensörü' : 'Debimetre & Solenoid',
    siteName: d.siteName,
    status: d.status,
    lastHeartbeatAt: d.lastHeartbeatAt ?? null,
    healthScore: d.healthScore ?? null,
    firmwareVersion: d.firmwareVersion ?? undefined,
    signalRssi: d.signalRssi ?? undefined
  };
}
