import crypto from 'crypto';
import Redis from 'ioredis';
import { Client } from 'pg';

/**
 * FW-1315 — POST /telemetry/device-fault: cihazın akışmetre arızası/müdahale bildirimi alarma dönüşür.
 * Gerçek HMAC istekleri, gerçek PostgreSQL/Redis.
 */
const API_URL = 'http://localhost:5000/api/v1';
const DEVICE_ID = 'ESP32-PUMP-01'; // comp-camsa, "Gebze Ana Şantiye"
const DEVICE_SECRET = process.env.HW_SECRET_ESP32_PUMP_01 || 'secret_gebze_pump_8849';
const RUN = crypto.randomBytes(4).toString('hex');

async function report(body: unknown, opts: { signed?: boolean; secret?: string } = {}): Promise<{ status: number; body: any }> {
  const raw = JSON.stringify(body);
  const timestamp = Date.now().toString();
  const nonce = crypto.randomBytes(16).toString('hex');
  const signature = crypto.createHmac('sha256', opts.secret ?? DEVICE_SECRET).update(`${timestamp}.${nonce}.${raw}`).digest('hex');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.signed !== false) {
    Object.assign(headers, {
      'X-Device-ID': DEVICE_ID,
      'X-Timestamp': timestamp,
      'X-Nonce': nonce,
      'X-Hardware-Signature': signature
    });
  }
  const res = await fetch(`${API_URL}/telemetry/device-fault`, { method: 'POST', headers, body: raw });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function run() {
  console.log('📋 [FW-1315] CİHAZ ARIZA BİLDİRİMİ TESTİ\n');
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
  const redis = new Redis({ host: process.env.REDIS_HOST || 'localhost', port: parseInt(process.env.REDIS_PORT || '6379', 10) });
  const KEYS = [`UNAUTHORIZED_FLOW:${DEVICE_ID}`, `FLOW_METER_FAULT:NO_FLOW:${DEVICE_ID}`, `FLOW_METER_FAULT:RATE:${DEVICE_ID}`,
    `DEVICE_CLOCK_FAULT:LOST_POWER:${DEVICE_ID}`, `DEVICE_CLOCK_FAULT:DRIFT:${DEVICE_ID}`,
    `DEVICE_RESET:CRASH:${DEVICE_ID}`, `DEVICE_RESET:BROWNOUT:${DEVICE_ID}`];
  const events = async (alarmId: string) =>
    (await db.query('SELECT detail FROM alarm_events WHERE alarm_id = $1 ORDER BY occurred_at', [alarmId])).rows.map((r) => r.detail);
  const alarm = async (key: string) =>
    (await db.query('SELECT * FROM alarms WHERE tenant_id = $1 AND alarm_key = $2', ['comp-camsa', key])).rows[0];
  const cleanup = async () => {
    await db.query('DELETE FROM alarm_events WHERE alarm_id IN (SELECT id FROM alarms WHERE alarm_key = ANY($1))', [KEYS]);
    await db.query('DELETE FROM alarms WHERE alarm_key = ANY($1)', [KEYS]);
    const k = await redis.keys(`device-fault:${DEVICE_ID}:*${RUN}*`);
    if (k.length) await redis.del(...k);
  };
  await cleanup();

  try {
    const leak = { faultId: `f1-${RUN}`, type: 'UNEXPECTED_FLOW', occurredAt: new Date().toISOString(), liters: 1.25, flowRateLpm: 20, count: 1 };
    const unsigned = await report(leak, { signed: false });
    const wrong = await report(leak, { secret: 'yanlis' });
    check('Test 1: İmzasız / yanlış imzalı bildirim reddedilir, alarm oluşmaz',
      unsigned.status === 401 && wrong.status === 401 && !(await alarm(KEYS[0])), `imzasız=${unsigned.status}, yanlış=${wrong.status}`);

    const r1 = await report(leak);
    const a1 = await alarm(KEYS[0]);
    check('Test 2 (AC): Röle kapalıyken akış → CRITICAL UNAUTHORIZED_FLOW alarmı, cihazın kayıtlı şantiyesiyle',
      r1.status === 200 && r1.body.data?.status === 'RECORDED' && a1?.severity === 'CRITICAL' && a1.category === 'UNAUTHORIZED_FLOW' &&
        a1.site_name === 'Gebze Ana Şantiye' && a1.subject_id === DEVICE_ID, JSON.stringify(r1.body));
    const ev = (await db.query('SELECT detail FROM alarm_events WHERE alarm_id = $1', [a1?.id])).rows;
    check('Test 3: Alarm ayrıntısında litre, debi, olay kimliği ve zamanı var',
      ev.length === 1 && ev[0].detail.liters === 1.25 && ev[0].detail.flowRateLpm === 20 && ev[0].detail.faultId === leak.faultId &&
        ev[0].detail.occurredAt === leak.occurredAt, JSON.stringify(ev[0]?.detail));

    const dup = await report(leak);
    const a1b = await alarm(KEYS[0]);
    check('Test 4: Aynı faultId ikinci kez gelirse DUPLICATE, alarm sayacı artmaz (yanıt yolda kaybolduysa)',
      dup.status === 200 && dup.body.data?.status === 'DUPLICATE' && a1b.event_count === a1.event_count, `event_count=${a1b.event_count}`);
    const r2 = await report({ ...leak, faultId: `f2-${RUN}` });
    const a1c = await alarm(KEYS[0]);
    check('Test 5: Yeni olay aynı alarmda toplanır (event_count artar)',
      r2.body.data?.status === 'RECORDED' && a1c.id === a1.id && a1c.event_count === a1.event_count + 1, `event_count=${a1c.event_count}`);

    const nf = await report({ faultId: `f3-${RUN}`, type: 'NO_FLOW', sessionId: 'S-1', liters: 0 });
    const or = await report({ faultId: `f4-${RUN}`, type: 'FLOW_RATE_IMPLAUSIBLE', flowRateLpm: 5000 });
    const a3 = await alarm(KEYS[1]);
    const a4 = await alarm(KEYS[2]);
    check('Test 6: Akış yok → WARNING, imkânsız debi → CRITICAL FLOW_METER_FAULT (ayrı alarmlar; saat bilgisi olmadan da)',
      nf.status === 200 && or.status === 200 && a3?.severity === 'WARNING' && a4?.severity === 'CRITICAL' &&
        a3.category === 'FLOW_METER_FAULT' && a4.category === 'FLOW_METER_FAULT' && a3.id !== a4.id, `${a3?.title} / ${a4?.title}`);

    const bads = [
      { type: 'NO_FLOW' }, { faultId: 'x', type: 'BASKA' }, { faultId: '', type: 'NO_FLOW' }, { faultId: 'x'.repeat(65), type: 'NO_FLOW' },
      { faultId: `f5-${RUN}`, type: 'NO_FLOW', liters: -1 }, { faultId: `f6-${RUN}`, type: 'NO_FLOW', occurredAt: 'dün' },
      { faultId: `f8-${RUN}`, type: 'RTC_DRIFT', clockDriftMs: 1.5 }, { faultId: `f9-${RUN}`, type: 'RTC_DRIFT', clockDriftMs: 4e11 },
      { faultId: `f10-${RUN}`, type: 'RTC_BATTERY' },
      { faultId: `f11-${RUN}`, type: 'UNEXPECTED_RESET' }, { faultId: `f12-${RUN}`, type: 'UNEXPECTED_RESET', resetReason: 'POWERON' }
    ];
    const codes = await Promise.all(bads.map((b) => report(b).then((r) => r.status)));
    check('Test 7: Geçersiz gövdeler 400 (cihaz bunları bırakır)', codes.every((c) => c === 400), codes.join(','));

    const spoof = await report({ faultId: `f7-${RUN}`, type: 'NO_FLOW', tenantId: 'comp-kusak', siteName: 'Başka', deviceId: 'ESP32-TANK-01' });
    const other = await db.query(`SELECT 1 FROM alarms WHERE tenant_id <> 'comp-camsa' AND alarm_key LIKE '%${DEVICE_ID}'`);
    const a3b = await alarm(KEYS[1]);
    check('Test 8: Gövdedeki kiracı/şantiye/cihaz iddiası yok sayılır (doğrulanmış kayıt esas)',
      spoof.status === 200 && other.rows.length === 0 && a3b.site_name === 'Gebze Ana Şantiye', `site=${a3b.site_name}`);

    // FW-1312: harici RTC arızaları aynı uçtan; pil bitince saat güvenilmez → occurredAt yok, alış zamanı esas.
    const lp = await report({ faultId: `r1-${RUN}`, type: 'RTC_LOST_POWER', liters: 0, flowRateLpm: 0, count: 1 });
    const dr = await report({ faultId: `r2-${RUN}`, type: 'RTC_DRIFT', occurredAt: new Date().toISOString(), count: 1, clockDriftMs: -42500 });
    const aLp = await alarm(KEYS[3]);
    const aDr = await alarm(KEYS[4]);
    const drEv = aDr ? await events(aDr.id) : [];
    check('Test 9 (FW-1312): RTC pili bitti / RTC kaydı → ayrı WARNING DEVICE_CLOCK_FAULT alarmları; kayma ms olarak ayrıntıda',
      lp.status === 200 && dr.status === 200 && aLp?.category === 'DEVICE_CLOCK_FAULT' && aLp.severity === 'WARNING' &&
        aDr?.category === 'DEVICE_CLOCK_FAULT' && aLp.id !== aDr.id && drEv.at(-1)?.clockDriftMs === -42500 &&
        drEv.at(-1)?.type === 'RTC_DRIFT' && /pil/.test(aLp.title),
      `${aLp?.title} / ${aDr?.title} / kayma=${drEv.at(-1)?.clockDriftMs}`);

    // FW-1313: anormal reset. Watchdog ve panik aynı "çökme" alarmında birikir; düşük gerilim ayrı alarm.
    const wd = await report({ faultId: `x1-${RUN}`, type: 'UNEXPECTED_RESET', resetReason: 'TASK_WATCHDOG', sessionId: 'dsess-e2e', count: 1 });
    const pn = await report({ faultId: `x2-${RUN}`, type: 'UNEXPECTED_RESET', resetReason: 'PANIC', count: 3 });
    const bo = await report({ faultId: `x3-${RUN}`, type: 'UNEXPECTED_RESET', resetReason: 'BROWNOUT', count: 1 });
    const aCr = await alarm(KEYS[5]);
    const aBo = await alarm(KEYS[6]);
    const crEv = aCr ? await events(aCr.id) : [];
    check('Test 10 (FW-1313): anormal reset → DEVICE_RESET; çökmeler tek alarmda (sebep, oturum, tekrar sayısı ayrıntıda), düşük gerilim ayrı',
      wd.status === 200 && pn.status === 200 && bo.status === 200 && aCr?.category === 'DEVICE_RESET' &&
        aBo?.category === 'DEVICE_RESET' && aCr.id !== aBo.id && crEv.length === 2 &&
        crEv[0]?.resetReason === 'TASK_WATCHDOG' && crEv[0]?.sessionId === 'dsess-e2e' && crEv[1]?.resetReason === 'PANIC' &&
        crEv[1]?.count === 3 && /besleme/.test(aBo.title),
      `${aCr?.title} (${crEv.map((e) => `${e.resetReason}×${e.count}`).join(', ')}) / ${aBo?.title}`);
  } finally {
    await cleanup();
    redis.disconnect();
    await db.end();
  }
  console.log(`📊 TEST SONUÇLARI: ${passed} / ${total} TEST BAŞARILI`);
  if (passed !== total) process.exit(1);
}

run().catch((err) => {
  console.error('🔥 Beklenmeyen hata:', err);
  process.exit(1);
});
