// Arayüz kaynağını METİN olarak denetleyen betiklerin ortak okuyucusu. Büyük ekranlar parçalara
// bölünmüştür (sayfa dosyası + kendi klasörü); betikler tek dosya yolu yerine ekranı bütün okur.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'frontend', 'src');

function sources(p) {
  if (!existsSync(p)) throw new Error(`kaynak yok: ${p}`);
  if (statSync(p).isFile()) return [p];
  return readdirSync(p)
    .sort()
    .flatMap((n) => sources(path.join(p, n)))
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
}

/** frontend/src altındaki dosya ve klasörlerin birleşik metni. */
export function readFrontend(...paths) {
  return paths.flatMap((p) => sources(path.join(SRC, p))).map((f) => readFileSync(f, 'utf8')).join('\n');
}
