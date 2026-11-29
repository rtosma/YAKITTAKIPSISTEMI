// Backend kaynağını METİN olarak denetleyen betiklerin ortak okuyucusu. Uçlar ve veri erişimi birçok
// dosyaya bölünmüştür; betikler tek tek dosya yolu bilmek yerine buradan birleşik metni okur.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'backend', 'src');

function tsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'))
    .flatMap((e) => (e.isDirectory() ? tsFiles(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []));
}

/** backend/src/routes altındaki tüm uç dosyaları (alan klasörleri dahil), birleşik metin. */
export function readRoutes() {
  return tsFiles(path.join(SRC, 'routes')).map((f) => readFileSync(f, 'utf8')).join('\n');
}

/** Tenant veri erişimi (db/tenant/**), birleşik metin. */
export function readTenantDb() {
  return tsFiles(path.join(SRC, 'db', 'tenant')).map((f) => readFileSync(f, 'utf8')).join('\n');
}
