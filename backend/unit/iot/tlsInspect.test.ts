import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import tls from 'tls';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { earliestExpiry, inspectTls, parseMqttsTarget } from '../../src/iot/tlsInspect';

describe('broker TLS adresi', () => {
  it.each([
    ['mqtts://mqtt.example.com:8883', { host: 'mqtt.example.com', port: 8883 }],
    ['mqtts://mqtt.example.com', { host: 'mqtt.example.com', port: 8883 }],
    ['mqtts://10.0.0.5:18883/', { host: '10.0.0.5', port: 18883 }],
    ['mqtts://[::1]:8883', { host: '::1', port: 8883 }]
  ])('%s', (url, want) => expect(parseMqttsTarget(url)).toEqual(want));
  it.each([undefined, '', 'mqtt://x:1883', 'https://x', 'mqtts://u:p@x:8883', 'mqtts://x:8883/yol'])('ölçülmez: %s', (url) => expect(parseMqttsTarget(url)).toBeNull());
});

describe('zincirde en erken bitiş', () => {
  it('yaprak ve ara sertifikadan erken olanı; kendi kendini imzalayan kökte döngüye girmez', () => {
    const root: any = { valid_to: 'Jan  1 00:00:00 2035 GMT', fingerprint256: 'R' };
    root.issuerCertificate = root;
    const mid: any = { valid_to: 'Mar  1 00:00:00 2027 GMT', fingerprint256: 'M', issuerCertificate: root };
    const leaf: any = { valid_to: 'Jun  1 00:00:00 2027 GMT', fingerprint256: 'L', issuerCertificate: mid };
    expect(earliestExpiry(leaf)?.toISOString()).toBe('2027-03-01T00:00:00.000Z');
  });
});

// Gerçek el sıkışma: test CA'sıyla imzalı sunucu (openssl ile üretilir).
const hasOpenssl = (() => { try { execFileSync('openssl', ['version']); return true; } catch { return false; } })();
describe.skipIf(!hasOpenssl)('gerçek TLS sunucusu', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-tls-'));
  let server: tls.Server;
  let port = 0;
  beforeAll(async () => {
    const o = (args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: 'ignore' });
    o(['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '30', '-subj', '/CN=YT Test CA']);
    o(['req', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-keyout', 'srv.key', '-out', 'srv.csr', '-subj', '/CN=localhost']);
    fs.writeFileSync(path.join(dir, 'ext.cnf'), 'subjectAltName=DNS:localhost\n');
    o(['x509', '-req', '-in', 'srv.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'srv.pem', '-days', '10', '-extfile', 'ext.cnf']);
    server = tls.createServer({ key: fs.readFileSync(path.join(dir, 'srv.key')), cert: fs.readFileSync(path.join(dir, 'srv.pem')) }, (s) => s.end());
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as any).port;
  });
  afterAll(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }); });

  it('bilinmeyen CA: süre ölçülür ama geçersiz', async () => {
    const r = await inspectTls('localhost', port);
    expect(r.valid).toBe(false);
    const days = (r.expiresAt!.getTime() - Date.now()) / 86400000;
    expect(days).toBeGreaterThan(9);
    expect(days).toBeLessThan(11);
  });
  it('bilinen CA ve doğru ad: geçerli; yanlış ad: geçersiz', async () => {
    const ca = fs.readFileSync(path.join(dir, 'ca.pem'));
    expect((await inspectTls('localhost', port, 5000, ca)).valid).toBe(true);
    const wrong = await inspectTls('127.0.0.1', port, 5000, ca); // sertifikada IP yok
    expect(wrong.valid).toBe(false);
    expect(wrong.expiresAt).not.toBeNull();
  });
  it('bağlanılamayan adres: geçersiz, süre yok', async () => {
    const r = await inspectTls('127.0.0.1', 1, 2000);
    expect(r).toMatchObject({ valid: false, expiresAt: null });
  });
});
