import crypto from 'crypto';
import Redis from 'ioredis';
import mqtt from 'mqtt';
import { Client } from 'pg';
import { resetLoginRateLimit } from './helpers/loginRateLimit';

/**
 * IOT-306 (#156) / FW-1311 — kademeli firmware dağıtımı: aşama, cihazın KURULUM SONUCUNA bağlıdır.
 *
 * Gerçek backend + gerçek MQTT broker: simüle cihazlar command/v1/{id} komutuna ACK/NACK verir ve
 * kurulum sonucunu HMAC'li POST /telemetry/firmware-status ile bildirir. (Gerçek firmware ile tek
 * cihazlık akış: test_fw_qemu_e2e.ts G.) Backend'in bağlı olduğu broker MQTT_URL_TEST'te olmalıdır.
 */
const API_URL = process.env.API_URL_TEST || 'http://localhost:5000/api/v1';
const MQTT_URL = process.env.MQTT_URL_TEST || 'mqtt://localhost:1883';
const DEVICE_SECRET = process.env.HW_SECRET_ESP32_PUMP_01 || 'secret_gebze_pump_8849';
const TENANT = 'comp-camsa';
const RUN = crypto.randomBytes(4).toString('hex');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call(method: string, path: string, opts: { token?: string; body?: any } = {}): Promise<{ status: number; body: any }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const res = await fetch(`${API_URL}${path}`, { method, headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function login(username: string): Promise<string> {
  await resetLoginRateLimit();
  const res = await call('POST', '/auth/login', { body: { username, password: '123456' } });
  if (!res.body.accessToken) throw new Error(`'${username}' girişi başarısız: ${JSON.stringify(res.body)}`);
  return res.body.accessToken;
}

async function report(deviceId: string, body: Record<string, unknown>): Promise<{ status: number; body: any }> {
  const raw = JSON.stringify(body);
  const timestamp = Date.now().toString();
  const nonce = crypto.randomBytes(16).toString('hex');
  const signature = crypto.createHmac('sha256', DEVICE_SECRET).update(`${timestamp}.${nonce}.${raw}`).digest('hex');
  const res = await fetch(`${API_URL}/telemetry/firmware-status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-ID': deviceId, 'X-Timestamp': timestamp, 'X-Nonce': nonce, 'X-Hardware-Signature': signature },
    body: raw
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function run() {
  console.log('===========================================================');
  console.log('📦 [IOT-306] KADEMELİ FİRMWARE DAĞITIMI TESTİ');
  console.log('===========================================================\n');
  let passed = 0;
  let total = 0;
  const check = (name: string, ok: boolean, detail: string) => {
    total++;
    if (ok) passed++;
    console[ok ? 'log' : 'error'](`${ok ? '✅ [PASS]' : '❌ [FAIL]'} ${name}\n   ${detail}\n`);
  };

  const db = new Client({
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || 'postgres',
    database: process.env.POSTGRES_DB || 'yakittakip_db'
  });
  await db.connect();
  const q = async (sql: string, params: any[] = []) => (await db.query(sql, params)).rows;
  const redis = new Redis({ host: process.env.REDIS_HOST || 'localhost', port: parseInt(process.env.REDIS_PORT || '6379', 10) });
  const broker = await mqtt.connectAsync(MQTT_URL, {
    username: process.env.MQTT_USERNAME || undefined, password: process.env.MQTT_PASSWORD || undefined, protocolVersion: 5
  });

  // Simüle cihazlar: gelen OTA komutlarını sakla, ACK/NACK ver.
  const behaviour = new Map<string, 'ACK' | 'NACK'>();
  const commands = new Map<string, any[]>();
  const got = (id: string) => commands.get(id) ?? [];
  broker.on('message', (topic, payload) => {
    const id = topic.split('/')[2];
    const msg = JSON.parse(payload.toString());
    if (msg.command !== 'OTA_UPDATE' || !behaviour.has(id)) return;
    commands.set(id, [...got(id), msg]);
    broker.publish(`command/v1/${id}/ack`, JSON.stringify({ commandId: msg.commandId, status: behaviour.get(id) }), { qos: 1 });
  });
  const until = async (cond: () => boolean | Promise<boolean>, ms: number) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await cond()) return true;
      await sleep(100);
    }
    return false;
  };

  const owner = await login('camsa');
  const superAdmin = await login('admin');
  const other = await login('kusak');
  const devices: string[] = [];
  const revisions: string[] = [];
  const pumpUser = `iot306-pump-${RUN}`;

  /** Yeni donanım revizyonu: n cihaz (ortak secret) + imzalı artefakt. */
  const group = async (name: string, n: number, opts: { nack?: number[] } = {}) => {
    const hw = `HWREV-${name}-${RUN}`;
    revisions.push(hw);
    const ids: string[] = [];
    for (let i = 1; i <= n; i++) {
      const id = `iot306-${name}${i}-${RUN}`;
      ids.push(id);
      devices.push(id);
      behaviour.set(id, opts.nack?.includes(i) ? 'NACK' : 'ACK');
      await q(
        `INSERT INTO hardware_devices (id, tenant_id, device_id, name, site_name, encrypted_secret, hardware_revision, firmware_version, status)
         SELECT $1, $2, $1, $1, 'Gebze Ana Şantiye', encrypted_secret, $3, '1.0.0', 'AKTİF' FROM hardware_devices WHERE device_id = 'ESP32-PUMP-01'`,
        [id, TENANT, hw]);
      await broker.subscribeAsync(`command/v1/${id}`, { qos: 1 });
    }
    const art = await call('POST', '/firmware-artifacts', {
      token: superAdmin,
      body: { version: '2.0.0', hardwareRevision: hw, channel: 'stable', artifactUrl: 'https://cdn.example.com/fw.bin', sha256: 'a'.repeat(64), signature: 'c2ln' }
    });
    return { hw, ids, artifactId: art.body?.data?.id as string, artifactStatus: art.status };
  };
  const start = (artifactId: string, token = owner) => call('POST', '/firmware-rollouts', { token, body: { firmwareArtifactId: artifactId } });
  const state = async (id: string) => (await q('SELECT status, current_stage_pct, halted_reason FROM firmware_rollouts WHERE id = $1', [id]))[0];
  const rows = async (id: string): Promise<Record<string, any>> =>
    Object.fromEntries((await q('SELECT device_id, status, stage_pct, failure_reason FROM firmware_rollout_devices WHERE rollout_id = $1', [id])).map((r) => [r.device_id, r]));
  const result = (id: string, status: string, extra: Record<string, unknown> = {}) =>
    report(id, { commandId: got(id).at(-1)?.commandId, status, currentVersion: status === 'INSTALLED' ? '2.0.0' : '1.0.0', ...extra });

  try {
    // === RBAC ===
    const s = await group('s', 3);
    const denied = await call('POST', '/firmware-artifacts', {
      token: owner, body: { version: '9.0.0', hardwareRevision: s.hw, artifactUrl: 'https://cdn.example.com/x.bin', sha256: 'b'.repeat(64), signature: 'x' }
    });
    await q(`INSERT INTO users (id, tenant_id, username, password_hash, role) SELECT $1, $2, $3, password_hash, 'PUMP_OPERATOR' FROM users WHERE username = 'camsa'`, [`usr-${pumpUser}`, TENANT, pumpUser]);
    const pump = await login(pumpUser);
    const pumpStart = await start(s.artifactId, pump);
    check('Test 1: Artefaktı yalnızca SUPER_ADMIN kaydeder, pompa operatörü dağıtım başlatamaz',
      s.artifactStatus === 201 && denied.status === 403 && pumpStart.status === 403, `${s.artifactStatus}, ${denied.status}, ${pumpStart.status}`);

    // === Aşama, kurulum sonucunu bekler ===
    const r1 = await start(s.artifactId);
    const id1 = r1.body?.data?.rollout?.id as string;
    check('Test 2: Başlatınca yalnızca ilk aşama (1 cihaz) gönderilir; ACK = KURULUYOR',
      r1.status === 201 && r1.body.data.rollout.status === 'DEVAM_EDIYOR' && r1.body.data.stage.stagePct === 10 &&
        r1.body.data.stage.dispatched === 1 && r1.body.data.stage.accepted === 1 && (await rows(id1))[s.ids[0]]?.status === 'KURULUYOR',
      JSON.stringify(r1.body?.data?.stage));
    await sleep(3000);
    check('Test 3 (ASIL): ACK alınmış olsa da kurulum sonucu gelmeden ikinci cihaza komut GİTMEZ',
      got(s.ids[1]).length === 0 && got(s.ids[2]).length === 0 && (await state(id1)).current_stage_pct === 10, `${got(s.ids[1]).length}/${got(s.ids[2]).length}`);
    check('Test 4: Komutta imzaya giren donanım revizyonu var', got(s.ids[0])[0]?.hardwareRevision === s.hw, JSON.stringify(got(s.ids[0])[0]));

    const again = await start(s.artifactId);
    check('Test 5: Aynı donanıma süren dağıtım varken ikincisi başlatılamaz (409)',
      again.status === 409 && JSON.stringify(again.body).includes('ROLLOUT_IN_PROGRESS'), `${again.status}`);
    const foreignView = await call('GET', `/firmware-rollouts/${id1}`, { token: other });
    const foreignHalt = await call('POST', `/firmware-rollouts/${id1}/halt`, { token: other, body: { reason: 'başka firma' } });
    check('Test 6: Başka firma dağıtımı göremez, durduramaz', foreignView.status === 404 && foreignHalt.status === 404, `${foreignView.status}, ${foreignHalt.status}`);

    // Aynı sonuç eşzamanlı 5 kez (yanıt kaybı + çoklu backend): sonraki aşama TEK kez gider.
    const burst = await Promise.all(Array.from({ length: 5 }, () => result(s.ids[0], 'INSTALLED')));
    await until(() => got(s.ids[1]).length > 0, 5000);
    await sleep(1500);
    const rows1 = await rows(id1);
    check('Test 7 (ASIL): İlk cihaz "kuruldu" deyince ikinci aşama gider — eşzamanlı bildirimlerde bile tek komut',
      burst.every((b) => b.status === 200) && got(s.ids[1]).length === 1 && got(s.ids[2]).length === 0 &&
        rows1[s.ids[0]].status === 'BAŞARILI' && rows1[s.ids[1]].stage_pct === 50, `komut=${got(s.ids[1]).length}, ${JSON.stringify(rows1)}`);
    await result(s.ids[1], 'INSTALLED');
    await until(() => got(s.ids[2]).length > 0, 5000);
    const before = await state(id1);
    await result(s.ids[2], 'INSTALLED');
    const done = await state(id1);
    check('Test 8: Son cihaz da kurunca TAMAMLANDI (öncesinde değil)',
      before.status === 'DEVAM_EDIYOR' && done.status === 'TAMAMLANDI' && done.current_stage_pct === 100 && s.ids.every((d) => got(d).length === 1), JSON.stringify(done));
    const none = await start(s.artifactId);
    check('Test 9: Hepsi güncelse yeni dağıtım başlamaz', none.status === 400 && JSON.stringify(none.body).includes('NO_ELIGIBLE_DEVICES'), `${none.status}`);

    // === Geri alma → durma ===
    const h = await group('h', 3);
    const id2 = (await start(h.artifactId)).body?.data?.rollout?.id as string;
    await result(h.ids[0], 'ROLLED_BACK', { reason: 'SERVER_UNREACHABLE' });
    await sleep(1500);
    const halted = await state(id2);
    const alarm = (await q(`SELECT severity, category FROM alarms WHERE tenant_id = $1 AND alarm_key = $2`, [TENANT, `FIRMWARE_ROLLOUT_HALTED:${id2}`]))[0];
    check('Test 10 (ASIL AC — otomatik durdurma): ilk cihaz geri aldı → DURDURULDU, diğerlerine hiç gönderilmedi, CRITICAL alarm',
      halted.status === 'DURDURULDU' && !!halted.halted_reason && got(h.ids[1]).length === 0 && got(h.ids[2]).length === 0 &&
        alarm?.severity === 'CRITICAL' && (await rows(id2))[h.ids[0]].status === 'GERİ_ALINDI', `${JSON.stringify(halted)} ${JSON.stringify(alarm)}`);

    const n = await group('n', 3, { nack: [1] });
    const rn = await start(n.artifactId);
    check('Test 11: İlk cihaz NACK → yanıtta DURDURULDU, yalnızca 1 cihaza dokunuldu',
      rn.status === 201 && rn.body.data.rollout.status === 'DURDURULDU' && rn.body.data.stage.failed === 1 &&
        Object.keys(await rows(rn.body.data.rollout.id)).length === 1, JSON.stringify(rn.body?.data?.stage));

    // === Operatör durdurması ===
    const m = await group('m', 2);
    const id3 = (await start(m.artifactId)).body?.data?.rollout?.id as string;
    const bad = await call('POST', `/firmware-rollouts/${id3}/halt`, { token: owner, body: { reason: 'x' } });
    const pumpHalt = await call('POST', `/firmware-rollouts/${id3}/halt`, { token: pump, body: { reason: 'yetkisiz deneme' } });
    const stop = await call('POST', `/firmware-rollouts/${id3}/halt`, { token: owner, body: { reason: 'sahada sorun var' } });
    const stopAgain = await call('POST', `/firmware-rollouts/${id3}/halt`, { token: owner, body: { reason: 'ikinci kez' } });
    await result(m.ids[0], 'INSTALLED');
    await sleep(1500);
    check('Test 12: Operatör durdurunca yeni cihaza gitmez; gönderilmiş olanın sonucu yine kaydedilir',
      bad.status === 400 && pumpHalt.status === 403 && stop.status === 200 && stop.body.data.status === 'DURDURULDU' && stopAgain.status === 409 &&
        got(m.ids[1]).length === 0 && (await rows(id3))[m.ids[0]].status === 'BAŞARILI' && (await state(id3)).status === 'DURDURULDU',
      `${bad.status},${pumpHalt.status},${stop.status},${stopAgain.status}`);

    // === Elle geri alma kaydı süren dağıtımı durdurur ===
    const e = await group('e', 2);
    const id4 = (await start(e.artifactId)).body?.data?.rollout?.id as string;
    const man = await call('POST', `/firmware-rollouts/${id4}/devices/${e.ids[0]}/report-rollback`, { token: owner, body: { reason: 'Teknisyen sahada eski sürüme döndü.' } });
    const detail = await call('GET', `/firmware-rollouts/${id4}`, { token: owner });
    check('Test 13: Operatörün geri alma kaydı → GERİ_ALINDI ve dağıtım durur; detayda görünür',
      man.status === 200 && man.body.data.status === 'GERİ_ALINDI' && detail.body?.data?.rollout?.status === 'DURDURULDU' && detail.body.data.devices.length === 1,
      `${man.status} ${detail.body?.data?.rollout?.status}`);

    // === Süpürücü: ikmalde olan ertelenir, zaman aşımı, eski tip dağıtım ===
    const b = await group('b', 2);
    await redis.set(`dispense:session:${b.ids[0]}`, JSON.stringify({
      sessionId: `sess-${RUN}`, tenantId: TENANT, siteName: 'Gebze Ana Şantiye', deviceId: b.ids[0], vehiclePlate: '34 OTA 01', driverName: 'Test Şoför',
      tankName: 'Gebze Ana Tank (T-1)', state: 'PUMPING', maxAllowedLiters: 500, startTotalizerLiters: 0, currentTotalizerLiters: 50,
      currentFlowRateLpm: 20, createdAt: Date.now(), lastHeartbeatAt: Date.now() + 120000, crossSitePermissionId: null
    }), 'EX', 300);
    const rb = await start(b.artifactId);
    const id5 = rb.body?.data?.rollout?.id as string;
    await result(b.ids[1], 'INSTALLED');
    await sleep(1000);
    check('Test 14 (ASIL AC — ikmalde güncelleme başlatılmaz): meşgul cihaz atlandı; diğeri kurunca da sıra ona gelmedi, dağıtım bekliyor',
      rb.body?.data?.stage?.skippedBusyDeviceIds?.includes(b.ids[0]) && got(b.ids[1]).length === 1 && got(b.ids[0]).length === 0 &&
        (await state(id5)).status === 'DEVAM_EDIYOR', JSON.stringify(rb.body?.data?.stage));

    const t = await group('t', 3);
    const id6 = (await start(t.artifactId)).body?.data?.rollout?.id as string;
    await q(`UPDATE firmware_rollout_devices SET dispatched_at = CURRENT_TIMESTAMP - interval '25 hours' WHERE rollout_id = $1`, [id6]);
    const l = await group('l', 1);
    const legacyId = `fwroll-legacy-${RUN}`;
    await q(`INSERT INTO firmware_rollouts (id, tenant_id, firmware_artifact_id, target_device_count, started_by) VALUES ($1,$2,$3,1,'eski')`, [legacyId, TENANT, l.artifactId]);

    await redis.del(`dispense:session:${b.ids[0]}`); // ikmal bitti
    await until(async () => got(b.ids[0]).length > 0 && (await state(id6)).status === 'DURDURULDU', 45000);
    check('Test 15: İkmal bitince süpürücü ertelenen cihaza gönderir', got(b.ids[0]).length === 1, `komut=${got(b.ids[0]).length}`);
    await result(b.ids[0], 'INSTALLED');
    check('Test 16: O da kurunca TAMAMLANDI', (await state(id5)).status === 'TAMAMLANDI', JSON.stringify(await state(id5)));
    const timedOut = (await rows(id6))[t.ids[0]];
    check('Test 17: 24 saat sonuç bildirmeyen cihaz başarısız sayılır, dağıtım durur',
      timedOut.status === 'BAŞARISIZ' && /bildirmedi/.test(timedOut.failure_reason) && (await state(id6)).status === 'DURDURULDU' && got(t.ids[1]).length === 0, JSON.stringify(timedOut));
    await result(t.ids[0], 'INSTALLED');
    check('Test 18: Geç gelen "kuruldu" satırı düzeltir ama durmuş dağıtımı canlandırmaz',
      (await rows(id6))[t.ids[0]].status === 'BAŞARILI' && (await state(id6)).status === 'DURDURULDU' && got(t.ids[1]).length === 0, JSON.stringify((await rows(id6))[t.ids[0]]));
    check('Test 19: Bu sürümden önce yarım kalmış dağıtım kendiliğinden devam etmez',
      got(l.ids[0]).length === 0 && (await state(legacyId)).status === 'DEVAM_EDIYOR', `komut=${got(l.ids[0]).length}`);

    const audit = await q(`SELECT DISTINCT action FROM audit_logs WHERE tenant_id = $1 AND target_id = ANY($2)`, [TENANT, [id1, id2, id3]]);
    const actions = audit.map((r) => r.action);
    check('Test 20: Başlatma, ilerleme ve durma denetim izinde',
      ['FIRMWARE_ROLLOUT_STARTED', 'FIRMWARE_ROLLOUT_ADVANCED', 'FIRMWARE_ROLLOUT_HALTED'].every((a) => actions.includes(a)), actions.join(','));
  } finally {
    await broker.endAsync(true).catch(() => undefined);
    for (const d of devices) await redis.del(`dispense:session:${d}`);
    redis.disconnect();
    const ids = (await q('SELECT r.id FROM firmware_rollouts r JOIN firmware_artifacts a ON a.id = r.firmware_artifact_id WHERE a.hardware_revision = ANY($1)', [revisions])).map((r) => r.id);
    await q('DELETE FROM alarm_events WHERE alarm_id IN (SELECT id FROM alarms WHERE subject_id = ANY($1))', [ids]);
    await q('DELETE FROM alarms WHERE subject_id = ANY($1)', [ids]);
    await q('DELETE FROM firmware_rollouts WHERE id = ANY($1)', [ids]);
    await q('DELETE FROM firmware_artifacts WHERE hardware_revision = ANY($1)', [revisions]);
    await q('DELETE FROM hardware_devices WHERE device_id = ANY($1)', [devices]);
    await q('DELETE FROM users WHERE username = $1', [pumpUser]);
    await db.end();
    await resetLoginRateLimit();
  }

  console.log('===========================================================');
  console.log(`📊 TEST SONUÇLARI: ${passed} / ${total} TEST BAŞARILI`);
  console.log('===========================================================');
  if (passed !== total) process.exit(1);
}

run().catch((err) => {
  console.error('🔥 Test çalıştırılırken beklenmeyen hata:', err);
  process.exit(1);
});
