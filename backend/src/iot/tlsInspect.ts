import net from 'net';
import tls from 'tls';

/**
 * FW-1307 AC: "Sertifika süre bitimi yaklaşınca uyarı raporlanmalıdır."
 *
 * Cihazların bağlandığı broker adresine (DEVICE_MQTT_URL, mqtts://) cihazın göreceği gibi bağlanır:
 * sunulan zincirdeki EN ERKEN biten sertifikanın kalan süresi ve zincirin bu sunucunun kök deposuyla
 * (özel CA: NODE_EXTRA_CA_CERTS) ad dahil doğrulanıp doğrulanmadığı (services/brokerTlsService.ts) metrik olur; uyarıyı Prometheus
 * kuralı üretir (BrokerTlsCertExpiring / BrokerTlsCertInvalid). Cihazlar süresi dolmuş ya da adı
 * tutmayan sertifikaya bağlanmaz — sorun önce burada görünmeli.
 */
export interface TlsInspection {
  /** Zincirdeki en erken bitiş. Bağlanılamadıysa null. */
  expiresAt: Date | null;
  /** Zincir + ad doğrulandı. */
  valid: boolean;
  error?: string;
}

export function parseMqttsTarget(url: string | undefined): { host: string; port: number } | null {
  if (!url) return null;
  const m = /^mqtts:\/\/([^/:\s]+|\[[^\]]+\])(?::(\d{1,5}))?\/?$/.exec(url);
  if (!m) return null;
  return { host: m[1].replace(/^\[|\]$/g, ''), port: m[2] ? Number(m[2]) : 8883 };
}

export function earliestExpiry(cert: tls.DetailedPeerCertificate): Date | null {
  let min: Date | null = null;
  const seen = new Set<string>();
  for (let c: tls.DetailedPeerCertificate | undefined = cert; c && c.valid_to && !seen.has(c.fingerprint256); c = c.issuerCertificate) {
    seen.add(c.fingerprint256);
    const t = new Date(c.valid_to);
    if (!Number.isNaN(t.getTime()) && (!min || t < min)) min = t;
  }
  return min;
}

/** ca: yalnızca test (üretimde sistem kökleri + NODE_EXTRA_CA_CERTS). */
export function inspectTls(host: string, port: number, timeoutMs = 10000, ca?: Buffer): Promise<TlsInspection> {
  return new Promise((resolve) => {
    const socket = tls.connect({ host, port, servername: net.isIP(host) ? undefined : host, rejectUnauthorized: false, timeout: timeoutMs, ...(ca ? { ca } : {}) });
    const done = (r: TlsInspection) => {
      socket.destroy();
      resolve(r);
    };
    socket.once('secureConnect', () => {
      const cert = socket.getPeerCertificate(true);
      const identityError = cert && Object.keys(cert).length ? tls.checkServerIdentity(host, cert) : new Error('sertifika yok');
      const valid = socket.authorized && !identityError;
      done({ expiresAt: cert && Object.keys(cert).length ? earliestExpiry(cert) : null, valid, error: valid ? undefined : String(socket.authorizationError ?? identityError?.message) });
    });
    socket.once('timeout', () => done({ expiresAt: null, valid: false, error: 'zaman aşımı' }));
    socket.once('error', (err) => done({ expiresAt: null, valid: false, error: err.message }));
  });
}
