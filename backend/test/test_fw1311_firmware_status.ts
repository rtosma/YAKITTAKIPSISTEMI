import crypto from 'crypto';
import { Client } from 'pg';

/**
 * FW-1311 — POST /telemetry/firmware-status: cihazın güncelleme sonucunu kendisi bildirmesi.
 * Gerçek HMAC istekleri, gerçek PostgreSQL. Komutun cihaza gidişi (MQTT) ve cihazın imza/indirme/
 * geri alma davranışı test_fw_qemu_e2e.ts'te gerçek firmware ile sınanır.
 */
const API_URL = 'http://localhost:5000/api/v1';
const DEVICE_ID = 'ESP32-PUMP-01'; // comp-camsa
const DEVICE_SECRET = process.env.HW_SECRET_ESP32_PUMP_01 || 'secret_gebze_pump_8849';
const RUN = crypto.randomBytes(4).toString('hex');

async function report(body: unknown, opts: { signed?: boolean; secret?: string } = {}): Promise<{ status: number; body: any }> {
  const raw = JSON.stringify(body);
  const timestamp = Date.now().toString();
  const nonce = crypto.randomBytes(16).toString('hex');
  const signature = crypto.createHmac('sha256', opts.secret ?? DEVICE_SECRET).update(`${timestamp}.${nonce}.${raw}`).digest('hex');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.signed !== false) {
    Object.assign(headers, { 'X-Device-ID': DEVICE_ID, 'X-Timestamp': timestamp, 'X-Nonce': nonce, 'X-Hardware-Signature': signature });
  }
  const res = await fetch(`${API_URL}/telemetry/firmware-status`, { method: 'POST', headers, body: raw });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function run() {
  console.log('📋 [FW-1311] CİHAZ GÜNCELLEME SONUCU BİLDİRİMİ TESTİ\n');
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

  const artifactId = `fwart-${RUN}`;
  const rolloutIds: string[] = [];
  const cmd = (n: string) => `cmd-${n}-${RUN}`;
  const before = (await db.query('SELECT firmware_version FROM hardware_devices WHERE device_id = $1', [DEVICE_ID])).rows[0];
  const row = async (commandId: string) =>
    (await db.query('SELECT status, failure_reason, resolved_at FROM firmware_rollout_devices WHERE command_id = $1', [commandId])).rows[0];
  const version = async () =>
    (await db.query('SELECT firmware_version FROM hardware_devices WHERE device_id = $1', [DEVICE_ID])).rows[0].firmware_version;
  const dispatched = async (commandId: string, opts: { tenant?: string; device?: string; status?: string } = {}) => {
    const rolloutId = `fwroll-${commandId}`;
    rolloutIds.push(rolloutId);
    const tenant = opts.tenant ?? 'comp-camsa';
    await db.query(
      `INSERT INTO firmware_rollouts (id, tenant_id, firmware_artifact_id, target_device_count, started_by) VALUES ($1,$2,$3,1,'test')`,
      [rolloutId, tenant, artifactId]);
    await db.query(
      `INSERT INTO firmware_rollout_devices (id, tenant_id, rollout_id, device_id, stage_pct, command_id, status) VALUES ($1,$2,$3,$4,10,$5,$6)`,
      [`fwrd-${commandId}`, tenant, rolloutId, opts.device ?? DEVICE_ID, commandId, opts.status ?? 'GÖNDERILDI']);
  };

  try {
    await db.query(
      `INSERT INTO firmware_artifacts (id, version, hardware_revision, artifact_url, sha256, signature, created_by)
       VALUES ($1,'9.9.9',$2,'https://cdn.example.com/fw.bin',$3,'c2ln','test')`, [artifactId, `rev-${RUN}`, 'a'.repeat(64)]);

    const ok = { commandId: cmd('ok'), artifactId, version: '9.9.9', status: 'INSTALLED', currentVersion: '9.9.9' };
    await dispatched(ok.commandId);
    const unsigned = await report(ok, { signed: false });
    const wrong = await report(ok, { secret: 'yanlis' });
    check('Test 1: İmzasız / yanlış imzalı bildirim reddedilir, satır değişmez',
      unsigned.status === 401 && wrong.status === 401 && (await row(ok.commandId)).status === 'GÖNDERILDI', `imzasız=${unsigned.status}, yanlış=${wrong.status}`);

    const r1 = await report(ok);
    const a1 = await row(ok.commandId);
    check('Test 2 (AC): INSTALLED → dağıtım satırı BAŞARILI, cihazın sürümü güncellendi',
      r1.status === 200 && r1.body.data?.rolloutUpdated === true && a1.status === 'BAŞARILI' && a1.failure_reason === null && !!a1.resolved_at &&
        (await version()) === '9.9.9', JSON.stringify(a1));

    const rb = { commandId: cmd('rb'), version: '9.9.9', status: 'ROLLED_BACK', reason: 'SERVER_UNREACHABLE', currentVersion: '9.8.0' };
    await dispatched(rb.commandId, { status: 'BAŞARILI' }); // ACK'le başarılı sayılmıştı
    const r2 = await report(rb);
    const a2 = await row(rb.commandId);
    check('Test 3 (AC): ROLLED_BACK → GERİ_ALINDI (ACK\'in "BAŞARILI"sını ezer), sebep ve gerçek sürüm kayıtlı',
      r2.status === 200 && a2.status === 'GERİ_ALINDI' && a2.failure_reason === 'SERVER_UNREACHABLE' && (await version()) === '9.8.0', JSON.stringify(a2));

    const bad = { commandId: cmd('bad'), status: 'FAILED', reason: 'BAD_SIGNATURE', currentVersion: '9.8.0' };
    await dispatched(bad.commandId);
    const r3 = await report(bad);
    const a3 = await row(bad.commandId);
    check('Test 4 (AC): FAILED → BAŞARISIZ, cihazın bildirdiği sebep',
      r3.status === 200 && a3.status === 'BAŞARISIZ' && a3.failure_reason === 'BAD_SIGNATURE', JSON.stringify(a3));
    const again = await report(bad);
    check('Test 5: Yineleme (yanıt yolda kaybolduysa) aynı sonucu verir', again.status === 200 && (await row(bad.commandId)).status === 'BAŞARISIZ',
      `status=${again.status}`);

    const free = await report({ ...ok, commandId: cmd('yok') });
    check('Test 6: Dağıtıma ait olmayan komut kabul edilir (cihaz sonsuza dek denemez), yalnızca sürüm güncellenir',
      free.status === 200 && free.body.data?.rolloutUpdated === false && (await version()) === '9.9.9', JSON.stringify(free.body));

    await dispatched(cmd('baska-cihaz'), { device: 'ESP32-TANK-01' });
    await dispatched(cmd('baska-kiraci'), { tenant: 'comp-kusak' });
    const o1 = await report({ ...ok, commandId: cmd('baska-cihaz') });
    const o2 = await report({ ...ok, commandId: cmd('baska-kiraci'), tenantId: 'comp-kusak' });
    check('Test 7: Cihaz başka cihazın / başka kiracının dağıtım satırını değiştiremez',
      o1.body.data?.rolloutUpdated === false && o2.body.data?.rolloutUpdated === false &&
        (await row(cmd('baska-cihaz'))).status === 'GÖNDERILDI' && (await row(cmd('baska-kiraci'))).status === 'GÖNDERILDI',
      `${JSON.stringify(o1.body)} ${JSON.stringify(o2.body)}`);

    const bads = [
      { status: 'INSTALLED', currentVersion: '1.0.0' }, { ...ok, commandId: '' }, { ...ok, status: 'BASKA' }, { ...ok, currentVersion: '' },
      { ...ok, currentVersion: 'x'.repeat(33) }, { ...ok, reason: 'x'.repeat(65) }, { ...ok, commandId: 'x'.repeat(65) }
    ];
    const codes = await Promise.all(bads.map((b) => report(b).then((r) => r.status)));
    check('Test 8: Geçersiz gövdeler 400 (cihaz bunları bırakır)', codes.every((c) => c === 400), codes.join(','));

    const audit = await db.query(
      `SELECT action FROM audit_logs WHERE tenant_id = 'comp-camsa' AND target_id = $1 AND after_value->>'commandId' LIKE $2 ORDER BY action`,
      [DEVICE_ID, `%${RUN}`]);
    const actions = audit.rows.map((r) => r.action);
    check('Test 9: Her sonuç denetim izine yazıldı',
      ['FIRMWARE_FAILED', 'FIRMWARE_INSTALLED', 'FIRMWARE_ROLLED_BACK'].every((a) => actions.includes(a)), actions.join(','));
  } finally {
    await db.query('DELETE FROM firmware_rollouts WHERE id = ANY($1)', [rolloutIds]);
    await db.query('DELETE FROM firmware_artifacts WHERE id = $1', [artifactId]);
    await db.query('UPDATE hardware_devices SET firmware_version = $2 WHERE device_id = $1', [DEVICE_ID, before?.firmware_version ?? null]);
    await db.end();
  }
  console.log(`📊 TEST SONUÇLARI: ${passed} / ${total} TEST BAŞARILI`);
  if (passed !== total) process.exit(1);
}

run().catch((err) => {
  console.error('🔥 Beklenmeyen hata:', err);
  process.exit(1);
});
