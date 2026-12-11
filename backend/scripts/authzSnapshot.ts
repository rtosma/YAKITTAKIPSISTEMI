/**
 * Yetki matrisi snapshot'ı: her uç için "hangi roller çağırabilir?"
 *
 * Mekanizmadan bağımsızdır: authorizeRoles da requirePermission da aynı
 * çıktıyı üretir. Geçiş doğruysa authz-snapshot.json byte byte aynı kalır.
 *
 *   npm run authz:snapshot   → dosyayı (yeniden) yazar
 *   npm run authz:check      → farkı gösterir, fark varsa exit 1
 *
 * Her iki modda da önce KORUMA kontrolü çalışır: authenticateJWT olup rol/izin
 * kontrolü olmayan her uç authOnlyRoutes.ts'te gerekçesiyle listelenmiş olmalı.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import router from '../src/routes/routes';
import { authzMetaOf } from '../src/auth/authzMeta';
import { ROLE_DEFINITIONS } from '../src/auth/roles';
import { hasPermission } from '../src/auth/resolvePermissions';
import { AUTH_ONLY_ROUTES } from './authOnlyRoutes';

type Access = string[] | string;

const SNAPSHOT_PATH = new URL('./authz-snapshot.json', import.meta.url);

// Express 4 iç yapısı:
// router.stack[i]                → her router.use(altRouter) bir "layer"
// layer.handle.stack[j]          → alt router'ın layer'ları
// sub.route                      → route tanımlıysa dolu (path, methods, stack)
// sub.route.stack[k].handle      → o route'taki middleware/handler fonksiyonları
function collectRoutes(): Array<{ key: string; handlers: Function[] }> {
  const out: Array<{ key: string; handlers: Function[] }> = [];
  for (const layer of (router as any).stack) {
    for (const sub of layer.handle?.stack ?? []) {
      if (!sub.route) continue;
      for (const method of Object.keys(sub.route.methods)) {
        out.push({
          key: `${method.toUpperCase()} ${sub.route.path}`,
          handlers: sub.route.stack.map((s: any) => s.handle),
        });
      }
    }
  }
  return out;
}

function effectiveAccess(handlers: Function[]): Access {
  if (!handlers.some((h) => h.name === 'authenticateJWT')) {
    // Kullanıcı JWT'si yok: cihaz/webhook kimliği (adı olan ilk middleware) ya da herkese açık
    return handlers.find((h) => h.name)?.name ?? 'PUBLIC';
  }

  let allowed = Object.keys(ROLE_DEFINITIONS);
  for (const h of handlers) {
    const meta = authzMetaOf(h);
    if (!meta) continue;
    if (meta.kind === 'roles') {
      allowed = allowed.filter((r) => meta.roles.includes(r));
    } else {
      allowed = allowed.filter((r) => hasPermission(r, meta.permission));
    }
  }
  return allowed.sort();
}

/** authenticateJWT var ama hiçbir rol/izin kontrolü yok mu? */
function isUnguarded(handlers: Function[]): boolean {
  return handlers.some((h) => h.name === 'authenticateJWT') && !handlers.some((h) => authzMetaOf(h));
}

/** Korumasız uçlar ile istisna listesini iki yönlü karşılaştırır. */
function checkGuards(): number {
  const unguarded = new Set<string>();
  const seen = new Set<string>();
  for (const { key, handlers } of collectRoutes()) {
    if (seen.has(key)) continue;
    seen.add(key);
    if (isUnguarded(handlers)) unguarded.add(key);
  }

  const missing = [...unguarded].filter((k) => !Object.hasOwn(AUTH_ONLY_ROUTES, k)).sort();
  const stale = Object.keys(AUTH_ONLY_ROUTES).filter((k) => !unguarded.has(k)).sort();

  for (const k of missing) {
    console.error(`❌ Yetki kontrolü yok: ${k}\n   → requirePermission(...) ekleyin ya da authOnlyRoutes.ts'e gerekçesiyle yazın.`);
  }
  for (const k of stale) {
    console.error(`❌ Gereksiz istisna: ${k}\n   → artık korumalı ya da silinmiş; authOnlyRoutes.ts'ten çıkarın.`);
  }
  if (missing.length + stale.length > 0) return 1;

  console.log(`🛡️  ${unguarded.size} istisna dışında tüm JWT uçları rol/izin kontrollü.`);
  return 0;
}

function buildSnapshot(): Record<string, Access> {
  const result: Record<string, Access> = {};
  for (const { key, handlers } of collectRoutes()) {
    if (key in result) continue; // Express ilk eşleşeni çalıştırır
    result[key] = effectiveAccess(handlers);
  }
  return Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)));
}

function check(current: Record<string, Access>): number {
  const previous: Record<string, Access> = JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8'));
  const keys = [...new Set([...Object.keys(previous), ...Object.keys(current)])].sort();
  const diffs = keys.filter((k) => JSON.stringify(previous[k]) !== JSON.stringify(current[k]));

  if (diffs.length === 0) {
    console.log(`✅ ${keys.length} uç, yetki matrisi değişmedi.`);
    return 0;
  }
  console.error(`❌ ${diffs.length} uçta yetki değişti:`);
  for (const k of diffs) {
    console.error(`  ${k}\n    önce:  ${JSON.stringify(previous[k] ?? '(yok)')}\n    şimdi: ${JSON.stringify(current[k] ?? '(yok)')}`);
  }
  return 1;
}

if (checkGuards() !== 0) process.exit(1);

const snapshot = buildSnapshot();

if (process.argv.includes('--check')) {
  process.exit(check(snapshot));
}

writeFileSync(SNAPSHOT_PATH, JSON.stringify(snapshot, null, 2) + '\n');
console.log(`📸 ${Object.keys(snapshot).length} uç yazıldı → ${SNAPSHOT_PATH.pathname}`);
process.exit(0);