import { Router, Response, NextFunction } from 'express';
import {
  getTenantHardwareDevices,
  createHardwareDevice,
  rotateHardwareDeviceSecret,
  blockHardwareDevice,
  unblockHardwareDevice,
  relocateHardwareDevice,
  setHardwareDeviceTank
} from '../../db/tenantDb';
import { setDeviceTankSchema } from '../../schemas/fuelTypeSchema';
import { getAllHardwareDevices, isPackageLimitReached } from '../../db/adminDb';
import { validateRequest } from '../../middleware/validateMiddleware';
import { createHardwareDeviceSchema, relocateHardwareDeviceSchema } from '../../schemas/hardwareDeviceSchema';
import { ConflictError } from '../../utils/errors';
import { authenticateJWT, authorizeRoles, AuthenticatedRequest } from '../../middleware/authMiddleware';
import { redisPool } from '../../db/redisPool';
import { HARDWARE_DEVICE_MANAGER_ROLES } from '../shared/accessRules';

const router = Router();

/**
 * @swagger
 * /devices:
 *   get:
 *     summary: Kayıtlı IoT Donanımları (Süper Admin)
 *     description: >
 *       HMAC-SHA256 ile kayıtlı ESP32/debimetre cihazlarını, Redis'teki
 *       gerçek son bilinen bağlantı durumuyla (MQTT LWT/veri akışından)
 *       birlikte listeler. Hiç bağlanmamış bir cihaz OFFLINE görünür —
 *       bu, önceki mock veriden farklı olarak sistemin gerçek durumudur.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Cihaz listesi başarıyla getirildi.
 */
router.get('/devices', authenticateJWT, authorizeRoles('SUPER_ADMIN'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const registeredDevices = await getAllHardwareDevices();
    const devices = await Promise.all(
      registeredDevices.map(async (d) => {
        const status = await redisPool.getDeviceState(d.device_id);
        return {
          deviceCode: d.device_id,
          name: d.name,
          siteName: d.site_name,
          tenantId: d.tenant_id,
          registrationStatus: d.status,
          status,
          lastHeartbeatAt: d.last_heartbeat_at ? new Date(d.last_heartbeat_at).toISOString() : null,
          healthScore: d.health_score,
          firmwareVersion: d.firmware_version,
          signalRssi: d.last_reported_rssi
        };
      })
    );
    res.json({ success: true, totalCount: devices.length, data: devices });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /hardware-devices:
 *   get:
 *     summary: Kendi Tenant'ının Cihaz Kayıtları (AUTH-202.3)
 *     description: Secret'lar ASLA döndürülmez — yalnızca provisioning/rotasyon anında, tek seferlik.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Cihaz listesi başarıyla getirildi.
 */
router.get('/hardware-devices', authenticateJWT, authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const devices = await getTenantHardwareDevices();
    res.json({ success: true, totalCount: devices.length, data: devices });
  } catch (error: any) {
    next(error);
  }
});

/**
 * @swagger
 * /hardware-devices:
 *   post:
 *     summary: Yeni Cihaz Provisioning (AUTH-202.3)
 *     description: >
 *       256-bit rastgele bir secret üretir, AES-256-GCM ile şifreleyip saklar.
 *       Üretilen secret yalnızca BU yanıtta düz metin olarak döner — bir daha
 *       asla geri okunamaz, cihaza güvenli bir kanaldan (QR/tek seferlik) aktarılmalıdır.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Cihaz oluşturuldu, secret tek seferlik döndü.
 */
router.post(
  '/hardware-devices',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  validateRequest({ body: createHardwareDeviceSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      // BILL-1702 AC: "limit aşımında yeni kayıt engelleme."
      const deviceLimit = await isPackageLimitReached(req.user!.tenantId, 'devices');
      if (deviceLimit.reached) {
        throw new ConflictError(
          `Paket limitine ulaşıldı: cihaz sayısı (${deviceLimit.current}/${deviceLimit.limit}). Devam etmek için paketinizi yükseltin.`
        );
      }

      const { device, secret } = await createHardwareDevice(req.body);
      res.json({
        success: true,
        message: 'Cihaz kaydedildi. Secret yalnızca bu yanıtta gösterilecek, tekrar alınamaz.',
        data: { ...device, secret }
      });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /hardware-devices/{deviceId}/rotate-secret:
 *   post:
 *     summary: Cihaz Secret Rotasyonu (AUTH-202.3)
 *     description: >
 *       Yeni bir secret üretir; eski secret 24 saatlik bir geçiş penceresi
 *       boyunca da geçerli kalır (henüz komutu almamış cihazlar sahada
 *       kilitlenmesin diye). Yeni secret yalnızca bu yanıtta döner.
 *     parameters:
 *       - in: path
 *         name: deviceId
 *         required: true
 *         schema: { type: string }
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Secret rotasyonu tamamlandı.
 */
router.post(
  '/hardware-devices/:deviceId/rotate-secret',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { device, secret } = await rotateHardwareDeviceSecret(req.params.deviceId);
      res.json({
        success: true,
        message: 'Secret rotasyonu tamamlandı. Yeni secret yalnızca bu yanıtta gösterilecek.',
        data: { ...device, secret }
      });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /hardware-devices/{deviceId}/block:
 *   post:
 *     summary: Cihazı Bloke Et (AUTH-202.3)
 *     description: Sızıntı şüphesinde cihazın paketlerini anında (403) reddetmeye başlar.
 *     parameters:
 *       - in: path
 *         name: deviceId
 *         required: true
 *         schema: { type: string }
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Cihaz bloke edildi.
 */
router.post(
  '/hardware-devices/:deviceId/block',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const device = await blockHardwareDevice(req.params.deviceId);
      res.json({ success: true, message: 'Cihaz bloke edildi.', data: device });
    } catch (error: any) {
      next(error);
    }
  }
);

router.post(
  '/hardware-devices/:deviceId/unblock',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const device = await unblockHardwareDevice(req.params.deviceId);
      res.json({ success: true, message: 'Cihazın bloku kaldırıldı.', data: device });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /hardware-devices/{deviceId}/relocate:
 *   post:
 *     summary: Cihazı Başka Şantiyeye Nakil Et (IOT-304)
 *     description: >
 *       Yalnızca cihazın GELECEKTEKİ site_name'ini günceller — geçmiş
 *       ikmal/denetim kayıtları kendi satırlarındaki site_name'i taşıdığından
 *       (canlı bir referans değil) bozulmaz.
 *     parameters:
 *       - in: path
 *         name: deviceId
 *         required: true
 *         schema: { type: string }
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Cihaz nakledildi.
 */
router.post(
  '/hardware-devices/:deviceId/relocate',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  validateRequest({ body: relocateHardwareDeviceSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const device = await relocateHardwareDevice(req.params.deviceId, req.body.siteName);
      res.json({ success: true, message: 'Cihaz nakledildi.', data: device });
    } catch (error: any) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /hardware-devices/{deviceId}/tank:
 *   patch:
 *     summary: Pompa-Tank Eşlemesi (FUEL-407)
 *     description: >
 *       `{ tankName }` — bu pompanın beslendiği tank. Bir tank birden çok
 *       pompaya bağlanabilir. `tankName: null` eşlemeyi kaldırır. Eşleme
 *       varsa request-auth istekteki tankName ile karşılaştırılır.
 *     security:
 *       - bearerAuth: []
 */
router.patch(
  '/hardware-devices/:deviceId/tank',
  authenticateJWT,
  authorizeRoles(...HARDWARE_DEVICE_MANAGER_ROLES),
  validateRequest({ body: setDeviceTankSchema }),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await setHardwareDeviceTank(req.params.deviceId, req.body.tankName ?? null);
      res.json({ success: true, data: result });
    } catch (error: any) {
      next(error);
    }
  }
);

export default router;
