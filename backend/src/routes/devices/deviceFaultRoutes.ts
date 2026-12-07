import { Router, Request, Response } from 'express';
import { runWithTenant } from '../../context/tenantContext';
import { asyncHandler } from '../../middleware/asyncHandler';
import { hardwareAuthMiddleware } from '../../middleware/hardwareAuthMiddleware';
import { hardwareRateLimiter } from '../../middleware/rateLimitMiddleware';
import { validateRequest } from '../../middleware/validateMiddleware';
import { deviceFaultSchema } from '../../schemas/deviceFaultSchema';
import { DeviceFaultReporter, reportDeviceFault } from '../../services/deviceFaultService';

const router = Router();

/**
 * @swagger
 * /telemetry/device-fault:
 *   post:
 *     summary: Cihazın Akışmetre / Saat (RTC) Arızası Bildirimi (FW-1315, FW-1312)
 *     description: >
 *       HMAC-doğrulamalı cihaz; röle açıkken akış olmamasını (NO_FLOW), röle
 *       kapalıyken akışı (UNEXPECTED_FLOW) ya da imkânsız debiyi
 *       (FLOW_RATE_IMPLAUSIBLE) bildirir ve alarma dönüşür. FW-1312: harici
 *       pilli saatin yanıt vermemesi (RTC_NOT_RESPONDING), pilinin bitmesi
 *       (RTC_LOST_POWER), geçersiz zaman (RTC_INVALID_TIME) ya da ağ saatine
 *       göre tolerans dışı kayması (RTC_DRIFT, clockDriftMs ile) DEVICE_CLOCK_FAULT
 *       alarmına dönüşür. FW-1313: açılışta görülen anormal reset (UNEXPECTED_RESET,
 *       resetReason zorunlu: PANIC, TASK_WATCHDOG, INTERRUPT_WATCHDOG, OTHER_WATCHDOG, BROWNOUT) DEVICE_RESET alarmına
 *       dönüşür; çökmeler ve düşük gerilim ayrı alarmlarda toplanır. Aynı faultId ikinci kez gelirse DUPLICATE döner, alarm
 *       sayacı artmaz.
 *     security: []
 *     responses:
 *       200:
 *         description: Bildirim alındı (RECORDED) ya da daha önce alınmıştı (DUPLICATE).
 *       400:
 *         description: Geçersiz gövde.
 */
router.post(
  '/telemetry/device-fault',
  hardwareRateLimiter,
  hardwareAuthMiddleware,
  validateRequest({ body: deviceFaultSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    // Kiracı ve şantiye gövdeden DEĞİL, doğrulanmış cihaz kaydından alınır.
    const hw = (req as any).authenticatedHardware as DeviceFaultReporter;
    const result = await runWithTenant({ tenantId: hw.tenantId }, () => reportDeviceFault(hw, req.body));
    res.json({ success: true, data: result });
  })
);

export default router;
