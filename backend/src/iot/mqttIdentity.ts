import crypto from 'crypto';

/**
 * Cihaz başına MQTT kimliği (IOT-304 devamı) — saf hesap; DB/HTTP yok.
 *
 * Kullanıcı adı = istemci kimliği = deviceId. Parola, cihazın HMAC secret'ından türetilir: ayrıca
 * dağıtılacak bir parola yoktur, secret broker'a hiç gitmez, secret rotasyonu MQTT'yi de kapsar.
 * Firmware karşılığı: components/yt_core/yt_hmac.c yt_mqtt_password.
 */
export function deriveMqttPassword(deviceSecret: string, deviceId: string): string {
  return crypto.createHmac('sha256', deviceSecret).update(`YT-MQTT-1:${deviceId}`).digest('hex');
}

/** EMQX'in kendisini tanıtması: iki tarafın da bildiği broker parolasından (docker/emqx/entrypoint.sh). */
export function deriveBrokerAuthToken(brokerPassword: string): string {
  return crypto.createHash('sha256').update(`yt-mqtt-auth-1:${brokerPassword}`).digest('hex');
}

/** Sabit zamanlı karşılaştırma (uzunluk sızdırmaz). */
export function safeEqual(a: string, b: string): boolean {
  const h = (s: string) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(h(a), h(b));
}

export interface MqttAclRule {
  permission: 'allow' | 'deny';
  action: 'publish' | 'subscribe' | 'all';
  topic: string;
  retain?: 'true' | 'false' | 'all';
}

/** Topic'e konabilir tek parça: joker/ayraç, EMQX yer tutucusu ya da boşluk yok. */
const TOPIC_SEGMENT = /^[A-Za-z0-9._-]{1,64}$/;

/**
 * Cihazın izinli olduğu konuların TAMAMI (rehber §3.2). Son kural geri kalan her şeyi reddeder.
 * retain kapalı: broker'da kalıcı sahte durum bırakılamaz.
 */
export function mqttAclFor(tenantId: string, deviceId: string): MqttAclRule[] | null {
  if (!TOPIC_SEGMENT.test(tenantId) || !TOPIC_SEGMENT.test(deviceId)) return null;
  return [
    { permission: 'allow', action: 'publish', topic: `telemetry/v1/${tenantId}/+/+/${deviceId}/data`, retain: 'false' },
    { permission: 'allow', action: 'publish', topic: `telemetry/v1/${tenantId}/+/+/${deviceId}/status`, retain: 'false' },
    { permission: 'allow', action: 'publish', topic: `command/v1/${deviceId}/ack`, retain: 'false' },
    { permission: 'allow', action: 'subscribe', topic: `command/v1/${deviceId}` },
    { permission: 'deny', action: 'all', topic: '#' }
  ];
}
