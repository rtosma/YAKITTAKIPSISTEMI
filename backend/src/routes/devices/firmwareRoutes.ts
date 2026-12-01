import { Router, Request, Response } from 'express';
import { runWithTenant } from '../../context/tenantContext';
import { createFirmwareArtifact, getFirmwareArtifacts } from '../../db/adminDb';
import {
  startFirmwareRollout,
  getFirmwareRollouts,
  getFirmwareRollout,
  reportRolloutDeviceRollback,
  reportDeviceFirmwareStatus,
  haltFirmwareRollout
} from '../../services/firmwareRolloutService';
import {
  createFirmwareArtifactSchema,
  listFirmwareArtifactQuerySchema,
  startFirmwareRolloutSchema,
  listFirmwareRolloutQuerySchema,
  reportRolloutRollbackSchema,
  firmwareStatusReportSchema,
  haltFirmwareRolloutSchema
} from '../../schemas/firmwareRolloutSchema';
import { validateRequest } from '../../middleware/validateMiddleware';
import { asyncHandler } from '../../middleware/asyncHandler';
import { hardwareAuthMiddleware } from '../../middleware/hardwareAuthMiddleware';
import { hardwareRateLimiter } from '../../middleware/rateLimitMiddleware';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';

const router = Router();

// ── IOT-306: OTA firmware dağıtım servisi (sürüm, kanal, kademeli rollout) ─
const FIRMWARE_ARTIFACT_MANAGER_ROLES = ['SUPER_ADMIN'] as const;
const FIRMWARE_ROLLOUT_MANAGER_ROLES = ['SUPER_ADMIN', 'COMPANY_OWNER'] as const;

/**
 * @swagger
 * /firmware-artifacts:
 *   post:
 *     summary: Firmware Artefaktı Kaydet (IOT-306)
 *     description: >
 *       Donanım envanteri gibi platform genelinde (tenant'a özel değil) —
 *       yalnızca SUPER_ADMIN. sha256 + imza zorunlu.
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Firmware Artefakt Kataloğu (IOT-306)
 *     description: '?hardwareRevision, ?channel'
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/firmware-artifacts',
  authenticateJWT,
  authorizeRoles(...FIRMWARE_ARTIFACT_MANAGER_ROLES),
  validateRequest({ body: createFirmwareArtifactSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const artifact = await createFirmwareArtifact(req.body, req.user!.userId);
    res.status(201).json({ success: true, data: artifact });
  })
);

router.get(
  '/firmware-artifacts',
  authenticateJWT,
  authorizeRoles(...FIRMWARE_ROLLOUT_MANAGER_ROLES),
  validateRequest({ query: listFirmwareArtifactQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { hardwareRevision?: string; channel?: string };
    const rows = await getFirmwareArtifacts(q);
    res.json({ success: true, totalCount: rows.length, data: rows });
  })
);

/**
 * @swagger
 * /firmware-rollouts:
 *   post:
 *     summary: Kademeli OTA Rollout Başlat (IOT-306)
 *     description: >
 *       AC: "Cihaz grubuna kademeli dağıtım (%10→%50→%100) yapılabilmelidir."
 *       Yalnızca ilk aşama gönderilir (ACK'ler beklenir); sonraki aşamaya, bu
 *       aşamadaki cihazlar kurulum sonucunu bildirince geçilir (FW-1311). İkmal
 *       yapan cihaz ertelenir. Bir aşamanın başarısızlık oranı %20'yi
 *       (varsayılan) aşarsa dağıtım DURDURULDU'ya düşer, alarm üretilir ve
 *       sonraki aşamaya HİÇ geçilmez. Aynı donanıma süren bir dağıtım varsa 409.
 *     security:
 *       - bearerAuth: []
 *   get:
 *     summary: Rollout Listesi (IOT-306)
 *     description: '?status'
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/firmware-rollouts',
  authenticateJWT,
  authorizeRoles(...FIRMWARE_ROLLOUT_MANAGER_ROLES),
  validateRequest({ body: startFirmwareRolloutSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const result = await startFirmwareRollout(req.body.firmwareArtifactId, req.body.siteName ?? null, req.user!.userId);
    res.status(201).json({ success: true, data: result });
  })
);

router.get(
  '/firmware-rollouts',
  authenticateJWT,
  authorizeRoles(...FIRMWARE_ROLLOUT_MANAGER_ROLES),
  validateRequest({ query: listFirmwareRolloutQuerySchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query as unknown as { status?: string };
    const rows = await getFirmwareRollouts(q);
    res.json({ success: true, totalCount: rows.length, data: rows });
  })
);

router.get(
  '/firmware-rollouts/:id',
  authenticateJWT,
  authorizeRoles(...FIRMWARE_ROLLOUT_MANAGER_ROLES),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await getFirmwareRollout(req.params.id) });
  })
);

/**
 * @swagger
 * /firmware-rollouts/{id}/halt:
 *   post:
 *     summary: Süren Dağıtımı Durdur (IOT-306)
 *     description: >
 *       Yeni cihaza komut gönderilmez. Komutu almış cihazlar güncellemeyi
 *       tamamlar; sonuçları kaydedilmeye devam eder.
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/firmware-rollouts/:id/halt',
  authenticateJWT,
  authorizeRoles(...FIRMWARE_ROLLOUT_MANAGER_ROLES),
  validateRequest({ body: haltFirmwareRolloutSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await haltFirmwareRollout(req.params.id, req.body.reason) });
  })
);

/**
 * @swagger
 * /firmware-rollouts/{id}/devices/{deviceId}/report-rollback:
 *   post:
 *     summary: Cihaz Tarafı A/B Rollback Bildirimi (IOT-306, FW-1311 bağımlılığı)
 *     description: >
 *       AC: "Cihaz tarafı rollback sinyalinin izlenmesi." Operatörün elle
 *       kaydı içindir; cihazlar sonucu POST /telemetry/firmware-status ile
 *       kendileri bildirir (FW-1311).
 *     security:
 *       - bearerAuth: []
 */
router.post(
  '/firmware-rollouts/:id/devices/:deviceId/report-rollback',
  authenticateJWT,
  authorizeRoles(...FIRMWARE_ROLLOUT_MANAGER_ROLES),
  validateRequest({ body: reportRolloutRollbackSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const record = await reportRolloutDeviceRollback(req.params.id, req.params.deviceId, req.body.reason);
    res.json({ success: true, data: record });
  })
);

/**
 * @swagger
 * /telemetry/firmware-status:
 *   post:
 *     summary: Cihazın Güncelleme Sonucu Bildirimi (FW-1311)
 *     description: >
 *       HMAC-doğrulamalı cihaz; OTA_UPDATE komutunun kesin sonucunu bildirir:
 *       INSTALLED (yeni imaj sağlık denetimini geçti), FAILED (kurulmadı; ör.
 *       BAD_SIGNATURE, HASH_MISMATCH, DOWNGRADE), ROLLED_BACK (çalışmadı, eski
 *       sürüme dönüldü). Dağıtım satırı ve cihazın sürümü güncellenir.
 *     security: []
 *     responses:
 *       200:
 *         description: Kaydedildi (rolloutUpdated, komutun bir dağıtıma ait olup olmadığı).
 *       400:
 *         description: Geçersiz gövde.
 */
router.post(
  '/telemetry/firmware-status',
  hardwareRateLimiter,
  hardwareAuthMiddleware,
  validateRequest({ body: firmwareStatusReportSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const hw = (req as any).authenticatedHardware as { deviceId: string; tenantId: string };
    const data = await runWithTenant({ tenantId: hw.tenantId }, () => reportDeviceFirmwareStatus(hw.deviceId, req.body));
    res.json({ success: true, data });
  })
);

export default router;
