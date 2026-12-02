import { getHardwareDeviceByDeviceId } from '../db/adminDb';
import { deriveMqttPassword, mqttAclFor, safeEqual, type MqttAclRule } from '../iot/mqttIdentity';
import { recordMqttAuth } from '../observability/metrics';
import { logger } from '../utils/logger';
import { decryptDeviceSecret } from '../utils/hardwareSecretCrypto';

export type MqttAuthResult = { result: 'deny' } | { result: 'allow'; is_superuser: false; acl: MqttAclRule[] };

/**
 * EMQX'in bağlanan her cihaz için sorduğu karar. Tenant bağlamı yoktur (cihaz kimliği henüz
 * doğrulanmadı): hardwareAuthMiddleware ile aynı gerekçeyle cihaz deviceId'den bulunur.
 */
export async function authenticateMqttDevice(username: string, password: string, clientId: string): Promise<MqttAuthResult> {
  const deny = (reason: 'unknown_device' | 'blocked_device' | 'bad_password' | 'client_id_mismatch' | 'invalid_id'): MqttAuthResult => {
    recordMqttAuth(reason);
    logger.warn({ deviceId: username, clientId, reason }, '🚫 [MQTT] Cihaz bağlantısı reddedildi.');
    return { result: 'deny' };
  };

  const device = await getHardwareDeviceByDeviceId(username);
  if (!device) return deny('unknown_device');
  if (device.status === 'BLOKE') return deny('blocked_device');

  const secrets = [device.encrypted_secret];
  // AUTH-202.3: rotasyon geçiş penceresinde önceki secret da geçerli (HTTP imzasıyla aynı kural).
  if (device.encrypted_secret_previous && device.previous_secret_expires_at && new Date(device.previous_secret_expires_at).getTime() > Date.now()) {
    secrets.push(device.encrypted_secret_previous);
  }
  const ok = secrets.some((s) => safeEqual(deriveMqttPassword(decryptDeviceSecret(s), device.device_id), password));
  if (!ok) return deny('bad_password');

  // Bir cihaz, başka bir cihazın istemci kimliğini kullanıp onu broker'dan düşüremesin.
  if (clientId !== device.device_id) return deny('client_id_mismatch');

  const acl = mqttAclFor(device.tenant_id, device.device_id);
  if (!acl) return deny('invalid_id');
  recordMqttAuth('allowed');
  return { result: 'allow', is_superuser: false, acl };
}
