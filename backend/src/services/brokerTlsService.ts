import { config } from '../config/env';
import { inspectTls, parseMqttsTarget } from '../iot/tlsInspect';
import { setBrokerTlsStatus } from '../observability/metrics';
import { logger } from '../utils/logger';

/** FW-1307 — saatlik. DEVICE_MQTT_URL mqtts değilse ölçülmez (metrik -1 kalır, uyarı üretmez). */
export async function checkBrokerTls(): Promise<void> {
  const target = parseMqttsTarget(config.DEVICE_MQTT_URL);
  if (!target) return;
  const r = await inspectTls(target.host, target.port);
  const remaining = r.expiresAt ? Math.round((r.expiresAt.getTime() - Date.now()) / 1000) : null;
  setBrokerTlsStatus('mqtt', remaining, r.valid);
  if (!r.valid) logger.error({ target, error: r.error }, '🔒 [FW-1307] Broker TLS sertifikası doğrulanamadı — cihazlar bağlanamaz.');
  else logger.info({ target, expiresAt: r.expiresAt }, '🔒 [FW-1307] Broker TLS sertifikası geçerli.');
}
