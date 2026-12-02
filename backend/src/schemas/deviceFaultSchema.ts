import { z } from 'zod';

/** FW-1315 akışmetre + FW-1312 harici RTC arıza türleri (firmware yt_fault_name ile aynı adlar). */
export const DEVICE_FAULT_TYPES = [
  'NO_FLOW',
  'UNEXPECTED_FLOW',
  'FLOW_RATE_IMPLAUSIBLE',
  'RTC_NOT_RESPONDING',
  'RTC_LOST_POWER',
  'RTC_INVALID_TIME',
  'RTC_DRIFT'
] as const;

/** FW-1315 — POST /telemetry/device-fault gövdesi (HMAC korumalı cihaz ucu). */
export const deviceFaultSchema = z.object({
  // Tekrar gönderimde aynı kalır: yanıt yolda kaybolursa olay iki kez sayılmaz.
  faultId: z.string({ message: 'faultId zorunludur.' }).min(1).max(64),
  type: z.enum(DEVICE_FAULT_TYPES, { message: `type şunlardan biri olmalıdır: ${DEVICE_FAULT_TYPES.join(', ')}.` }),
  // Cihaz saati güvenilmezse gönderilmez; alış zamanı esas alınır.
  occurredAt: z.iso.datetime().optional(),
  sessionId: z.string().max(128).optional(),
  liters: z.number().min(0).max(1_000_000).optional(),
  flowRateLpm: z.number().min(0).max(1_000_000).optional(),
  count: z.number().int().min(1).max(1_000_000).optional(),
  // FW-1312 RTC_DRIFT: RTC − ağ saati (ms; pozitif = RTC ileride). ±10 yıl üst sınır.
  clockDriftMs: z.number().int().min(-315_360_000_000).max(315_360_000_000).optional()
});

export type DeviceFaultDTO = z.infer<typeof deviceFaultSchema>;
