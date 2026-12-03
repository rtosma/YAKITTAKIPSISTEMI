import { z } from 'zod';

/** FW-1315 akışmetre + FW-1312 harici RTC + FW-1313 anormal reset (firmware yt_fault_name ile aynı adlar). */
export const DEVICE_FAULT_TYPES = [
  'NO_FLOW',
  'UNEXPECTED_FLOW',
  'FLOW_RATE_IMPLAUSIBLE',
  'RTC_NOT_RESPONDING',
  'RTC_LOST_POWER',
  'RTC_INVALID_TIME',
  'RTC_DRIFT',
  'UNEXPECTED_RESET'
] as const;

/** FW-1313: firmware yt_reset_name — normal açılışlar (güç verme, OTA/kurulum yeniden başlatması) bildirilmez. */
export const DEVICE_RESET_REASONS = ['PANIC', 'TASK_WATCHDOG', 'INTERRUPT_WATCHDOG', 'OTHER_WATCHDOG', 'BROWNOUT'] as const;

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
  clockDriftMs: z.number().int().min(-315_360_000_000).max(315_360_000_000).optional(),
  // FW-1313 UNEXPECTED_RESET: hangi reset (count: bildirilemeden üst üste kaç kez — çökme döngüsü).
  resetReason: z.enum(DEVICE_RESET_REASONS, { message: `resetReason şunlardan biri olmalıdır: ${DEVICE_RESET_REASONS.join(', ')}.` }).optional()
}).refine((f) => f.type !== 'UNEXPECTED_RESET' || f.resetReason !== undefined, {
  message: 'UNEXPECTED_RESET için resetReason zorunludur.',
  path: ['resetReason']
});

export type DeviceFaultDTO = z.infer<typeof deviceFaultSchema>;
