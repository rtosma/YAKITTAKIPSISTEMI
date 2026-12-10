/**
 * Yetki matrisi snapshot'ı: her uç için "hangi roller çağırabilir?"
 *
 * Mekanizmadan bağımsızdır: authorizeRoles da requirePermission da aynı
 * çıktıyı üretir. Geçiş doğruysa authz-snapshot.json byte byte aynı kalır.
 *
 *   npm run authz:snapshot   → dosyayı (yeniden) yazar
 *   npm run authz:check      → farkı gösterir, fark varsa exit 1
 */
import { readFileSync, writeFileSync } from 'node:fs';
import router from '../src/routes/routes';
import { authzMetaOf } from '../src/auth/authzMeta';
import { ROLE_DEFINITIONS } from '../src/auth/roles';
import { hasPermission } from '../src/auth/resolvePermissions';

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

const snapshot = buildSnapshot();

if (process.argv.includes('--check')) {
  process.exit(check(snapshot));
}

writeFileSync(SNAPSHOT_PATH, JSON.stringify(snapshot, null, 2) + '\n');
console.log(`📸 ${Object.keys(snapshot).length} uç yazıldı → ${SNAPSHOT_PATH.pathname}`);
process.exit(0);