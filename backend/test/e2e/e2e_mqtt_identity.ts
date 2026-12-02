import crypto from 'crypto';
import mqtt, { MqttClient } from 'mqtt';
import { Reporter, createTenant, cleanupTenant, deviceCall, call, openMqtt, redis, topic, sleep, ENV, E2ETenant } from './lib';

/**
 * Cihaz başına MQTT kimliği (IOT-304 devamı) — GERÇEK EMQX (docker/emqx, üretimle aynı ayar) ↔ GERÇEK backend.
 *
 * Cihaz kendi kimliğiyle (kullanıcı = istemci = deviceId, parola secret'tan türetilmiş) bağlanır; broker onu yalnızca kendi konularına
 * sınırlar. Ele geçirilmiş bir cihaz (ya da onun parolası) başka cihaza komut gönderemez, başka firmanın verisini göremez/yazamaz.
 */
const passwordOf = (deviceId: string, secret: string) => crypto.createHmac('sha256', secret).update(`YT-MQTT-1:${deviceId}`).digest('hex');

async function connect(username: string, password: string, clientId = username, version: 4 | 5 = 5): Promise<{ client: MqttClient | null; error: string }> {
  return new Promise((resolve) => {
    const c = mqtt.connect(ENV.mqtt, { username, password, clientId, protocolVersion: version, reconnectPeriod: 0, connectTimeout: 10000 });
    c.on('connect', () => resolve({ client: c, error: '' }));
    c.on('error', (e) => { c.end(true); resolve({ client: null, error: e.message }); });
  });
}
const subscribe = (c: MqttClient, t: string): Promise<string> => c.subscribeAsync(t, { qos: 1 }).then(() => 'ok', () => 'ret');
const publish = (c: MqttClient, t: string, p = 'x', retain = false): Promise<string> => c.publishAsync(t, p, { qos: 1, retain }).then(() => 'ok', () => 'ret');

async function main() {
  const r = new Reporter('🪪 [MQTT] CİHAZ BAŞINA KİMLİK VE YETKİ — gerçek EMQX + gerçek backend');
  let A: E2ETenant | undefined; let B: E2ETenant | undefined;
  const open: MqttClient[] = [];
  const be = await openMqtt();
  const rd = redis();
  try {
    [A, B] = await Promise.all([createTenant('mqa', { plate: '34 MQA 01' }), createTenant('mqb', { plate: '06 MQB 02' })]);
    const a = A; const b = B;
    const pass = passwordOf(a.pump.id, a.pump.secret);

    // EMQX, backend'den ÖNCE açıldıysa onu "erişilemez" sayıp 15 sn'de bir yeniden dener; o arada cihazlar reddedilir (fail-closed).
    let good = await connect(a.pump.id, pass);
    for (let i = 0; i < 25 && !good.client; i++) { await sleep(2000); good = await connect(a.pump.id, pass); }
    if (good.client) open.push(good.client);
    r.check('1. Cihaz, secret\'ından türettiği parolayla kendi kimliğiyle bağlanır', !!good.client, good.error || 'bağlandı');
    const dev = good.client as MqttClient;
    const inbox: string[] = [];
    dev.on('message', (t) => inbox.push(t));

    const bad = await Promise.all([
      connect(a.pump.id, 'yanlis'), connect(a.pump.id, a.pump.secret), connect(a.pump.id, passwordOf(a.pump.id, b.pump.secret)),
      connect(b.pump.id, pass), connect(`YOK-${a.tag}`, pass), connect('', ''), connect(a.pump.id, '')
    ]);
    r.check('2. Yanlış parola, secret\'ın kendisi, başka cihazın parolası, kayıtsız cihaz ve anonim bağlantı reddedilir', bad.every((x) => !x.client), bad.map((x) => x.error).join(' | '));
    const steal = await connect(a.pump.id, pass, b.pump.id);
    const stealBackend = await connect(a.pump.id, pass, 'backend_service_1');
    r.check('3. Cihaz başka bir cihazın ya da backend\'in istemci kimliğini kullanamaz (onu broker\'dan düşüremez)', !steal.client && !stealBackend.client, `${steal.error} | ${stealBackend.error}`);

    const own = await subscribe(dev, `command/v1/${a.pump.id}`);
    const others = await Promise.all([`command/v1/${b.pump.id}`, 'command/v1/+', 'command/v1/#', '#', `$share/x/command/v1/${b.pump.id}`, `telemetry/v1/${b.tenantId}/+/+/+/data`, 'telemetry/v1/+/+/+/+/status', '$SYS/#']
      .map((t) => subscribe(dev, t)));
    r.check('4. Yalnızca kendi komut konusuna abone olabilir; başka cihazın komutu, joker, başka firmanın telemetrisi reddedilir', own === 'ok' && others.every((x) => x === 'ret'), `kendi=${own}, diğerleri=${others.join(',')}`);

    await rd.del(`device:${a.pump.id}:state`);
    const status = await publish(dev, topic(a, 'saha', 'pump', a.pump.id, 'status'), 'ONLINE');
    let seen: string | null = null;
    for (let i = 0; i < 50 && seen !== 'ONLINE'; i++) { seen = await rd.get(`device:${a.pump.id}:state`); await sleep(100); }
    r.check('5. Kendi durumunu yayınlar, backend görür (ONLINE)', status === 'ok' && seen === 'ONLINE', `yayın=${status}, durum=${seen}`);

    await rd.del(`device:${b.pump.id}:state`);
    const pubs = await Promise.all([
      publish(dev, topic(b, 'saha', 'pump', b.pump.id, 'status'), 'ONLINE'), publish(dev, topic(a, 'saha', 'pump', a.tankSensorA.id, 'status'), 'ONLINE'),
      publish(dev, `telemetry/v1/${b.tenantId}/saha/pump/${a.pump.id}/data`, '{}'), publish(dev, `command/v1/${b.pump.id}`, '{"command":"FORCE_CUTOFF"}'),
      publish(dev, `command/v1/${a.pump.id}`, '{"command":"SET_K_FACTOR"}'), publish(dev, `command/v1/${b.pump.id}/ack`, '{}')
    ]);
    await sleep(1000);
    r.check('6. Başka cihaz/firma adına yayın ve HERHANGİ bir cihaza komut gönderme reddedilir; backend\'e ulaşmaz', pubs.every((x) => x === 'ret') && (await rd.get(`device:${b.pump.id}:state`)) !== 'ONLINE', pubs.join(','));
    const retained = await publish(dev, topic(a, 'saha', 'pump', a.pump.id, 'status'), 'ONLINE', true);
    r.check('7. Kalıcı (retain) mesaj bırakamaz', retained === 'ret', retained);

    await be.publishAsync(`command/v1/${a.pump.id}`, '{"command":"X"}', { qos: 1 });
    await be.publishAsync(`command/v1/${b.pump.id}`, '{"command":"X"}', { qos: 1 });
    await sleep(1000);
    r.check('8. Cihaz yalnızca kendisine gönderilen komutu alır', inbox.length === 1 && inbox[0] === `command/v1/${a.pump.id}`, inbox.join(',') || 'yok');

    const v4 = await connect(b.pump.id, passwordOf(b.pump.id, b.pump.secret), b.pump.id, 4); // referans firmware MQTT 3.1.1
    if (v4.client) open.push(v4.client);
    r.check('9. MQTT 3.1.1 ile de aynı: kendi konusu açık, başkasınınki kapalı', !!v4.client && (await subscribe(v4.client, `command/v1/${b.pump.id}`)) === 'ok' && (await subscribe(v4.client, `command/v1/${a.pump.id}`)) === 'ret', v4.error || 'bağlandı');

    const block = await call('POST', `/hardware-devices/${b.pump.id}/block`, { token: b.ownerToken });
    await v4.client?.endAsync(true);
    const blocked = await connect(b.pump.id, passwordOf(b.pump.id, b.pump.secret));
    const unblock = await call('POST', `/hardware-devices/${b.pump.id}/unblock`, { token: b.ownerToken });
    const back = await connect(b.pump.id, passwordOf(b.pump.id, b.pump.secret));
    if (back.client) open.push(back.client);
    r.check('10. Bloke edilen cihaz bağlanamaz; bloke kalkınca bağlanır', block.status === 200 && !blocked.client && unblock.status === 200 && !!back.client, `${block.status} ${blocked.error} ${unblock.status} ${back.error}`);

    const rot = await call('POST', `/hardware-devices/${b.pump.id}/rotate-secret`, { token: b.ownerToken });
    await back.client?.endAsync(true);
    const oldPass = await connect(b.pump.id, passwordOf(b.pump.id, b.pump.secret));
    await oldPass.client?.endAsync(true);
    const newPass = await connect(b.pump.id, passwordOf(b.pump.id, rot.body?.data?.secret ?? ''));
    await newPass.client?.endAsync(true);
    r.check('11. Secret rotasyonunda (geçiş penceresi) eski ve yeni secret\'tan türeyen parolaların ikisi de geçerli', rot.status === 200 && !!oldPass.client && !!newPass.client, `${rot.status} eski=${oldPass.error || 'ok'} yeni=${newPass.error || 'ok'}`);

    // Broker'ın sorduğu uç: belirteçsiz kullanılamaz (parola denemesine açık kapı olmasın).
    const direct = async (token?: string) => {
      const res = await fetch(`${ENV.api}/internal/mqtt/auth`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { 'X-MQTT-Auth-Token': token } : {}) },
        body: JSON.stringify({ username: a.pump.id, password: pass, clientid: a.pump.id })
      });
      return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
    };
    const token = crypto.createHash('sha256').update(`yt-mqtt-auth-1:${ENV.mqttPass}`).digest('hex');
    const [none, wrong, okay] = [await direct(), await direct('x'.repeat(64)), await direct(token)];
    r.check('12. İç uç belirteçsiz/yanlış belirteçle 401; doğru belirteçle karar ve yetki listesi döner', none.status === 401 && wrong.status === 401 && okay.status === 200 && okay.body.result === 'allow' && okay.body.acl?.length === 5, `${none.status}, ${wrong.status}, ${okay.status}/${okay.body.result}`);

    const http = await deviceCall(a.pump.id, a.pump.secret, '/telemetry/hardware-data', { ping: true });
    r.check('13. Aynı secret HTTP imzasında da çalışmayı sürdürür', http.status === 200, `${http.status}`);
  } finally {
    for (const c of open) await c.endAsync(true).catch(() => undefined);
    await be.endAsync(true).catch(() => undefined);
    rd.disconnect();
    await cleanupTenant(A);
    await cleanupTenant(B);
  }
  r.finish(13);
}

main().catch((e) => { console.error('💥', e); process.exit(1); });
