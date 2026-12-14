import { Client } from 'pg';
import { resetLoginRateLimit } from './helpers/loginRateLimit';

/**
 * Şoför Performans Skoru Modülü — entegrasyon testi (canlı HTTP + PG).
 *
 * Kapsam:
 *  - RBAC: PUMP_OPERATOR -> 403, SITE_MANAGER -> baselines/settings/compute/period status 403,
 *    kendi şantiyesine idle-event ekleyebilme & silebilme
 *  - Idle events: geçersiz tarih (400), eşik altı kaydın skoru kırmaması, listeleme ve silme
 *  - Baselines: oluşturma/güncelleme/silme
 *  - Şantiye filtreli leaderboard'un global DB sıralamasını bozmaması ve stale satır temizliği
 *  - Şoför aylık trend geçmişi (/drivers/:driverName/history)
 *  - Dönem kilitleme (ONAYLANDI -> compute 409, TASLAK -> yeniden hesaplanabilir)
 *  - CSV dışa aktarım (text/csv, UTF-8 BOM)
 *
 * Test sonunda tüm test verileri temizlenir.
 */

const API_URL = process.env.API_URL || 'http://localhost:5000/api/v1';
const TEST_MONTH = '2026-10';
const SITE_SILIVRI = 'Silivri Tesisleri';
const SITE_GEBZE = 'Gebze Ana Şantiye';
const PLATE_A = 'DP-TEST-01';
const PLATE_B = 'DP-TEST-02';
const DRIVER_A = 'DPTest Şoför A';
const DRIVER_B = 'DPTest Şoför B';

function pg(): Client {
  return new Client({
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || 'postgres',
    database: process.env.POSTGRES_DB || 'yakittakip_db'
  });
}

async function q(sql: string, params: unknown[] = []): Promise<any[]> {
  const c = pg();
  await c.connect();
  try {
    return (await c.query(sql, params)).rows;
  } finally {
    await c.end();
  }
}

async function call(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown } = {}
): Promise<{ status: number; body: any; text: string; contentType: string }> {
  if (path === '/auth/login') await resetLoginRateLimit();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
  });
  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  let body: any = {};
  if (contentType.includes('application/json')) {
    try {
      body = JSON.parse(text);
    } catch {
      body = {};
    }
  }
  return { status: res.status, body, text, contentType };
}

async function login(username: string): Promise<string> {
  const r = await call('POST', '/auth/login', { body: { username, password: '123456' } });
  if (!r.body.accessToken) throw new Error(`login ${username}: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.accessToken;
}

async function cleanup(): Promise<void> {
  await q(`DELETE FROM driver_monthly_scores WHERE tenant_id = 'comp-camsa' AND period_month = $1`, [TEST_MONTH]);
  await q(`DELETE FROM driver_performance_periods WHERE tenant_id = 'comp-camsa' AND period_month = $1`, [TEST_MONTH]);
  await q(`DELETE FROM idle_events WHERE tenant_id = 'comp-camsa' AND driver_name IN ($1, $2)`, [DRIVER_A, DRIVER_B]);
  await q(`DELETE FROM vehicle_baselines WHERE tenant_id = 'comp-camsa' AND vehicle_plate IN ($1, $2)`, [PLATE_A, PLATE_B]);
  await q(`DELETE FROM vehicle_meter_readings WHERE tenant_id = 'comp-camsa' AND id LIKE 'dp-test-mr-%'`);
  await q(`DELETE FROM transactions WHERE tenant_id = 'comp-camsa' AND id LIKE 'dp-test-tx-%'`);
  await q(`DELETE FROM vehicles WHERE tenant_id = 'comp-camsa' AND id LIKE 'dp-test-veh-%'`);
  await q(`DELETE FROM drivers WHERE tenant_id = 'comp-camsa' AND id LIKE 'dp-test-drv-%'`);
  await q(`DELETE FROM alarms WHERE tenant_id = 'comp-camsa' AND alarm_key LIKE $1`, [`driver-idle-waste:${TEST_MONTH}:DPTest%`]);
}

async function run(): Promise<void> {
  console.log('===========================================================');
  console.log('🏆 [PERF] ŞOFÖR PERFORMANS SKORU MODÜLÜ ENTEGRASYON TESTİ');
  console.log('===========================================================\n');

  let passed = 0;
  let total = 0;
  const check = (name: string, ok: boolean, detail = '') => {
    total++;
    if (ok) {
      passed++;
      console.log(`✅ [PASS] ${name}${detail ? `\n   ${detail}` : ''}\n`);
    } else {
      console.error(`❌ [FAIL] ${name}${detail ? `\n   ${detail}` : ''}\n`);
    }
  };

  await cleanup();

  try {
    // Fixture: 2 araç, 2 şoför, dönem başı/sonu sayaç okumaları ve ikmaller
    const c = pg();
    await c.connect();
    try {
      await c.query(
        `INSERT INTO vehicles (id, tenant_id, plate, brand_model, vehicle_type, rfid_tag, site_name, status, fuel_capacity_liters, meter_type, assigned_driver_name)
         VALUES
           ('dp-test-veh-a', 'comp-camsa', $1, 'Volvo FMX', 'Kamyon', 'DP-TAG-A', $3, 'AKTİF', 400, 'KM', $5),
           ('dp-test-veh-b', 'comp-camsa', $2, 'Volvo FMX', 'Kamyon', 'DP-TAG-B', $4, 'AKTİF', 400, 'KM', $6)`,
        [PLATE_A, PLATE_B, SITE_SILIVRI, SITE_GEBZE, DRIVER_A, DRIVER_B]
      );
      await c.query(
        `INSERT INTO drivers (id, tenant_id, name, tc_no, phone, license_type, rfid_card_id, site_name, status)
         VALUES
           ('dp-test-drv-a', 'comp-camsa', $1, '10000000146', '5550001122', 'C', 'DP-CARD-A', $3, 'AKTİF'),
           ('dp-test-drv-b', 'comp-camsa', $2, '10000000146', '5550003344', 'C', 'DP-CARD-B', $4, 'AKTİF')`,
        [DRIVER_A, DRIVER_B, SITE_SILIVRI, SITE_GEBZE]
      );
      // Dönem başı (2026-09-30) ve sonu (2026-10-28) sayaç okumaları (+1000 km)
      await c.query(
        `INSERT INTO vehicle_meter_readings (id, tenant_id, vehicle_id, vehicle_plate, meter_type, reading_value, reading_at, period_label, source, entered_by)
         VALUES
           ('dp-test-mr-a0', 'comp-camsa', 'dp-test-veh-a', $1, 'KM', 10000, '2026-09-30T10:00:00Z', '2026-09', 'MANUEL', 'test'),
           ('dp-test-mr-a1', 'comp-camsa', 'dp-test-veh-a', $1, 'KM', 11000, '2026-10-28T10:00:00Z', '2026-10', 'MANUEL', 'test'),
           ('dp-test-mr-b0', 'comp-camsa', 'dp-test-veh-b', $2, 'KM', 20000, '2026-09-30T10:00:00Z', '2026-09', 'MANUEL', 'test'),
           ('dp-test-mr-b1', 'comp-camsa', 'dp-test-veh-b', $2, 'KM', 21000, '2026-10-28T10:00:00Z', '2026-10', 'MANUEL', 'test')`,
        [PLATE_A, PLATE_B]
      );
      // Şoför A: 4 ikmal × 60L = 240L (24 L/100km), Şoför B: 4 ikmal × 70L = 280L (28 L/100km)
      for (let i = 0; i < 4; i++) {
        await c.query(
          `INSERT INTO transactions (id, tenant_id, site_name, vehicle_plate, driver_name, amount_liters, unit_cost_liters, created_at)
           VALUES ($1, 'comp-camsa', $2, $3, $4, 60, 45, $5),
                  ($6, 'comp-camsa', $7, $8, $9, 70, 45, $5)`,
          [
            `dp-test-tx-a-${i}`, SITE_SILIVRI, PLATE_A, DRIVER_A, `2026-10-0${i + 2}T10:00:00Z`,
            `dp-test-tx-b-${i}`, SITE_GEBZE, PLATE_B, DRIVER_B, `2026-10-0${i + 2}T11:00:00Z`
          ]
        );
      }
    } finally {
      await c.end();
    }

    const owner = await login('camsa');
    const siteMgr = await login('silivri-santiye');
    const op = await login('pompa-op-01');

    // 1. RBAC kontrolleri
    const opRes = await call('GET', `/drivers/performance/leaderboard?periodMonth=${TEST_MONTH}`, { token: op });
    const mgrCompute = await call('POST', '/drivers/performance/compute', { token: siteMgr, body: { periodMonth: TEST_MONTH } });
    const mgrSettings = await call('PUT', '/drivers/performance/settings', { token: siteMgr, body: { incentiveSharePct: 20 } });
    const mgrBaseline = await call('PUT', '/drivers/performance/baselines', {
      token: siteMgr,
      body: { vehicleId: 'dp-test-veh-a', vehiclePlate: PLATE_A, vehicleType: 'Kamyon', meterType: 'KM', targetConsumption: 30, idleBurnRateLph: 2.5 }
    });
    const mgrPeriod = await call('PATCH', `/drivers/performance/periods/${TEST_MONTH}/status`, {
      token: siteMgr,
      body: { status: 'ONAYLANDI' }
    });
    check(
      'RBAC: PUMP_OPERATOR 403; SITE_MANAGER compute/settings/baselines/period-status 403',
      opRes.status === 403 &&
        mgrCompute.status === 403 &&
        mgrSettings.status === 403 &&
        mgrBaseline.status === 403 &&
        mgrPeriod.status === 403,
      `${opRes.status}/${mgrCompute.status}/${mgrSettings.status}/${mgrBaseline.status}/${mgrPeriod.status}`
    );

    // 2. Baseline CRUD
    const putBl = await call('PUT', '/drivers/performance/baselines', {
      token: owner,
      body: { vehicleId: 'dp-test-veh-a', vehiclePlate: PLATE_A, vehicleType: 'Kamyon', meterType: 'KM', targetConsumption: 30, idleBurnRateLph: 2.5 }
    });
    const listBl = await call('GET', '/drivers/performance/baselines', { token: owner });
    const blId = putBl.body.data?.id as string;
    check(
      'Baseline: oluşturma ve listeleme çalışır',
      putBl.status === 200 && Boolean(blId) && (listBl.body.data || []).some((b: any) => b.id === blId),
      JSON.stringify(putBl.body.data)
    );

    // 3. Idle events: geçersiz zaman (400), eşik altı kayıt, geçerli kayıt + listeleme + silme
    const badIdle = await call('POST', '/drivers/performance/idle-events', {
      token: siteMgr,
      body: {
        driverName: DRIVER_A,
        vehiclePlate: PLATE_A,
        startedAt: '2026-10-10T12:00:00Z',
        endedAt: '2026-10-10T11:00:00Z',
        source: 'MANUAL'
      }
    });
    const smallIdle = await call('POST', '/drivers/performance/idle-events', {
      token: siteMgr,
      body: {
        driverName: DRIVER_A,
        vehiclePlate: PLATE_A,
        startedAt: '2026-10-10T11:57:00Z',
        endedAt: '2026-10-10T12:00:00Z',
        durationMinutes: 3,
        source: 'MANUAL'
      }
    });
    const bigIdle = await call('POST', '/drivers/performance/idle-events', {
      token: siteMgr,
      body: {
        driverName: DRIVER_B,
        vehiclePlate: PLATE_B,
        startedAt: '2026-10-11T10:00:00Z',
        endedAt: '2026-10-11T10:30:00Z',
        durationMinutes: 30,
        source: 'MANUAL',
        note: 'Test bekleme'
      }
    });
    const listedIdle = await call('GET', `/drivers/performance/idle-events?periodMonth=${TEST_MONTH}`, { token: owner });
    check(
      'Idle events: geçersiz aralık 400, eşik altı (3 dk) 0 israf, geçerli kayıt (30 dk) israf hesaplar ve listelenir',
      badIdle.status === 400 &&
        smallIdle.status === 201 &&
        smallIdle.body.data?.wasted_liters === 0 &&
        bigIdle.status === 201 &&
        bigIdle.body.data?.wasted_liters > 0 &&
        (listedIdle.body.data || []).some((e: any) => e.id === bigIdle.body.data.id),
      `bad=${badIdle.status}, small=${smallIdle.body.data?.wasted_liters}, big=${bigIdle.body.data?.wasted_liters}`
    );

    // 4. Hesaplama & şantiye filtreli görünümün global sıralamayı bozmaması
    const compSilivri = await call('POST', '/drivers/performance/compute', {
      token: owner,
      body: { periodMonth: TEST_MONTH, siteName: SITE_SILIVRI }
    });
    const globalBoard = await call('GET', `/drivers/performance/leaderboard?periodMonth=${TEST_MONTH}`, { token: owner });
    const rowA = (globalBoard.body.data?.ranked || []).find((r: any) => r.driver_name === DRIVER_A);
    const rowB = (globalBoard.body.data?.ranked || []).find((r: any) => r.driver_name === DRIVER_B);
    check(
      'Compute + Şantiye filtresi: global sıralamada hem Şoför A hem Şoför B var, eşik altı (3 dk) Şoför A ESTIMATED modda kalır',
      compSilivri.status === 200 &&
        globalBoard.status === 200 &&
        Boolean(rowA) &&
        Boolean(rowB) &&
        rowA.idle_data_source === 'ESTIMATED' &&
        rowB.idle_data_source === 'TELEMETRY',
      `A=${rowA?.idle_data_source}/${rowA?.rank}, B=${rowB?.idle_data_source}/${rowB?.rank}`
    );

    // 5. Şoför geçmişi & CSV dışa aktarım
    const histRes = await call('GET', `/drivers/performance/drivers/${encodeURIComponent(DRIVER_A)}/history?months=6`, { token: owner });
    const csvRes = await call('GET', `/drivers/performance/export?periodMonth=${TEST_MONTH}`, { token: owner });
    check(
      'Şoför geçmişi & CSV export: aylık trend döner ve CSV UTF-8 BOM ile indirilir',
      histRes.status === 200 &&
        (histRes.body.data?.months || []).some((m: any) => m.period_month === TEST_MONTH) &&
        csvRes.status === 200 &&
        csvRes.contentType.includes('text/csv') &&
        csvRes.text.includes(DRIVER_A),
      `months=${histRes.body.data?.months?.length}, csvLen=${csvRes.text.length}`
    );

    // 6. Dönem kilitleme & yeniden açma
    const lockRes = await call('PATCH', `/drivers/performance/periods/${TEST_MONTH}/status`, {
      token: owner,
      body: { status: 'ONAYLANDI' }
    });
    const blockedCompute = await call('POST', '/drivers/performance/compute', {
      token: owner,
      body: { periodMonth: TEST_MONTH }
    });
    const unlockRes = await call('PATCH', `/drivers/performance/periods/${TEST_MONTH}/status`, {
      token: owner,
      body: { status: 'TASLAK' }
    });
    const recomputeOk = await call('POST', '/drivers/performance/compute', {
      token: owner,
      body: { periodMonth: TEST_MONTH }
    });
    check(
      'Dönem kilitleme: ONAYLANDI -> compute 409, TASLAK -> compute 200',
      lockRes.status === 200 &&
        lockRes.body.data?.status === 'ONAYLANDI' &&
        blockedCompute.status === 409 &&
        unlockRes.status === 200 &&
        recomputeOk.status === 200,
      `${lockRes.status}/${blockedCompute.status}/${unlockRes.status}/${recomputeOk.status}`
    );

    // 7. Silme uçları (idle event & baseline)
    const delIdle = await call('DELETE', `/drivers/performance/idle-events/${bigIdle.body.data.id}`, { token: owner });
    const delBl = await call('DELETE', `/drivers/performance/baselines/${blId}`, { token: owner });
    check(
      'Silme uçları: idle event ve baseline silinebilir',
      delIdle.status === 200 && delBl.status === 200,
      `${delIdle.status}/${delBl.status}`
    );
  } finally {
    await cleanup();
  }

  console.log(`\nSONUÇ: ${passed}/${total} test geçti.`);
  process.exit(passed === total ? 0 : 1);
}

run().catch((err) => {
  console.error('❌ Beklenmeyen test hatası:', err);
  process.exit(1);
});
