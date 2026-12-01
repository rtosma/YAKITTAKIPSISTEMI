import { Router, Request, Response } from 'express';
import { config } from '../../config/env';
import { deriveBrokerAuthToken, safeEqual } from '../../iot/mqttIdentity';
import { asyncHandler } from '../../middleware/asyncHandler';
import { mqttAuthSchema } from '../../schemas/mqttAuthSchema';
import { authenticateMqttDevice } from '../../services/mqttAuthService';

const router = Router();

/**
 * @swagger
 * /internal/mqtt/auth:
 *   post:
 *     summary: MQTT Broker'ın Cihaz Kimlik Doğrulaması (yalnızca EMQX → backend, iç ağ)
 *     description: >
 *       EMQX bağlanan her cihaz için çağırır; kullanıcı adı deviceId, parola cihazın
 *       secret'ından türetilir. Yanıt, cihazın izinli olduğu konuları (ACL) da içerir.
 *       Belirteç (X-MQTT-Auth-Token) zorunludur; nginx bu yolu dışarıya kapatır.
 *     security: []
 *     responses:
 *       200:
 *         description: 'result: allow (acl ile) ya da deny.'
 *       401:
 *         description: Belirteç yok ya da yanlış.
 */
router.post(
  '/internal/mqtt/auth',
  asyncHandler(async (req: Request, res: Response) => {
    const token = req.headers['x-mqtt-auth-token'];
    if (typeof token !== 'string' || !safeEqual(token, deriveBrokerAuthToken(config.MQTT_PASSWORD))) {
      res.status(401).json({ success: false, error: 'UNAUTHORIZED' });
      return;
    }
    // EMQX'in beklediği biçim: hata gövdesi değil, açık "deny".
    const body = mqttAuthSchema.safeParse(req.body);
    if (!body.success) {
      res.json({ result: 'deny' });
      return;
    }
    res.json(await authenticateMqttDevice(body.data.username, body.data.password, body.data.clientid));
  })
);

export default router;
