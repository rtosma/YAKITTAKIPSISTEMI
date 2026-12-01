import { z } from 'zod';

/** FW-1315 — POST /telemetry/device-fault gövdesi (HMAC korumalı cihaz ucu). */
export const deviceFaultSchema = z.object({
  // Tekrar gönderimde aynı kalır: yanıt yolda kaybolursa olay iki kez sayılmaz.
  faultId: z.string({ message: 'faultId zorunludur.' }).min(1).max(64),
  type: z.enum(['NO_FLOW', 'UNEXPECTED_FLOW', 'FLOW_RATE_IMPLAUSIBLE'], {
    message: 'type NO_FLOW, UNEXPECTED_FLOW veya FLOW_RATE_IMPLAUSIBLE olmalıdır.'
  }),
  // Cihaz saati güvenilmezse gönderilmez; alış zamanı esas alınır.
  occurredAt: z.iso.datetime().optional(),
  sessionId: z.string().max(128).optional(),
  liters: z.number().min(0).max(1_000_000).optional(),
  flowRateLpm: z.number().min(0).max(1_000_000).optional(),
  count: z.number().int().min(1).max(1_000_000).optional()
});

export type DeviceFaultDTO = z.infer<typeof deviceFaultSchema>;
