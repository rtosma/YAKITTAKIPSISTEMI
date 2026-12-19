#!/usr/bin/env node
// ==============================================================================
// ARCH-101.2 AC — "Sarmalayıcı dışında ham pool.query kullanımını yasaklayan
// bir kontrol." Repoda proje genelinde bir ESLint kurulumu yok (backend'in
// `lint` script'i kasıtlı olarak yalnızca `tsc --noEmit`) — bir tek kural
// için tüm bir ESLint zincirini projeye eklemek yerine aynı denetimi burada,
// mevcut araç setiyle tutarlı şekilde uyguluyoruz.
//
// `pool.query(...)` (withTenant.ts'in DIŞINDA) her zaman backend'in bağlandığı
// POSTGRES_USER (varsayılan: superuser `postgres`) ile çalışır ve RLS'i
// tamamen bypass eder — bkz. withTenant.ts. Bu yüzden `backend/src` içinde
// `pool.query(` kullanımı yalnızca bilinçli, dokümante edilmiş, denetimli
// istisnalarda serbesttir:
//   - db/withTenant.ts   : sarmalayıcının kendisi (pool.connect kullanır, ama
//                          burada yine de allowlist'te tutuyoruz)
//   - db/admin/           : SUPER_ADMIN'e özel, kasıtlı çapraz-tenant sorgular
//                          (uçlarda SUPER_ADMIN'e özel platform izinleriyle kilitli)
//   - services/readinessService.ts : RES-906 readiness — `SELECT 1` bir sağlık
//                          kontrolüdür (tenant verisi değil, tenant context'i
//                          de yok); withTenant üzerinden geçemez.
//   - routes/auth/{auth,twoFactor,session}Routes.ts : oturum öncesi/oturum
//                          doğrulama sorguları — henüz tenant context'i yok
//   - routes/{platform/archive,fleet/vehicleDocument,reports/reportSchedule}Routes.ts :
//                          imzalı indirme bağlantısı — kaydın tenant'ını bulan
//                          TEK sorgu; asıl veri yine runWithTenant içinde okunur
//
// Kullanım: node scripts/checks/check-no-raw-pool-query.mjs
// ==============================================================================

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.join(__dirname, '..', '..', 'backend', 'src');

// Her dosyası bilinçli olarak RLS'siz (SUPER_ADMIN / tenant bağlamı öncesi) çalışan dizinler.
const ALLOWED_DIRS = [path.join(SRC_ROOT, 'db', 'admin') + path.sep];

const ALLOWLIST = new Set([
  path.join(SRC_ROOT, 'db', 'withTenant.ts'),
  path.join(SRC_ROOT, 'routes', 'auth', 'authRoutes.ts'),
  path.join(SRC_ROOT, 'routes', 'auth', 'twoFactorRoutes.ts'),
  path.join(SRC_ROOT, 'routes', 'auth', 'sessionRoutes.ts'),
  path.join(SRC_ROOT, 'routes', 'platform', 'archiveRoutes.ts'),
  path.join(SRC_ROOT, 'routes', 'fleet', 'vehicleDocumentRoutes.ts'),
  path.join(SRC_ROOT, 'routes', 'reports', 'reportScheduleRoutes.ts'),
  path.join(SRC_ROOT, 'services', 'readinessService.ts'),
  // ARCH-107: tüm tenant'lara bakan retention turu; audit_logs DELETE'i yalnızca yönetim bağlantısıyla mümkün (AUTH-203).
  path.join(SRC_ROOT, 'services', 'retentionService.ts'),
  // COMP-606: veri sahibi başvuruları + toplu anonimleştirme (birçok tablo, tüm tenant'lar; sabit sütun listeleri).
  path.join(SRC_ROOT, 'services', 'privacyService.ts')
]);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (entry.endsWith('.ts')) out.push(full);
  }
  return out;
}

const violations = [];
for (const file of walk(SRC_ROOT)) {
  if (ALLOWLIST.has(file) || ALLOWED_DIRS.some((d) => file.startsWith(d))) continue;
  const content = readFileSync(file, 'utf-8');
  const lines = content.split('\n');
  lines.forEach((line, idx) => {
    if (/\bpool\.query\s*\(/.test(line)) {
      violations.push({ file: path.relative(path.join(__dirname, '..', '..'), file), line: idx + 1, text: line.trim() });
    }
  });
}

if (violations.length > 0) {
  console.error('[check-no-raw-pool-query] HATA: allowlist dışında ham pool.query() kullanımı bulundu (RLS bypass edilir):\n');
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line}  ${v.text}`);
  }
  console.error(
    '\nTenant\'a özel bir sorguysa backend/src/db/withTenant.ts üzerinden geçirin ' +
    "(bkz. tenantDb.ts örnekleri). Kasıtlı bir SUPER_ADMIN/pre-auth istisnasıysa " +
    'scripts/checks/check-no-raw-pool-query.mjs içindeki ALLOWLIST\'e ekleyip nedenini yorum satırında açıklayın.'
  );
  process.exit(1);
}

console.log('[check-no-raw-pool-query] OK — allowlist dışında ham pool.query() kullanımı yok.');
