#!/usr/bin/env node
// ==============================================================================
// TEST_PLAN.md §6 — GitHub Actions workflow dosyalarının GEÇERLİ YAML olduğunu
// doğrular.
//
// NEDEN bu kontrol var (gerçek bir olaydan doğdu):
//   `151881b` (2026-09-04, OPS-1105) commit'iyle ci-cd.yml'e şu satır girdi:
//       name: 🔑 OPS-1105: Gitleaks Secret Taraması
//   Tırnaksız bir YAML skalarında " OPS-1105: " içindeki iki nokta üst üste
//   bir mapping ayırıcısı olarak yorumlanır → dosyanın TAMAMI geçersiz YAML
//   olur → GitHub Actions "Invalid workflow file" der ve HİÇBİR job çalışmaz.
//   Sonuç: RLS kapsama kontrolü, 51 entegrasyon testi, gitleaks taraması,
//   Trivy imaj taraması — hepsi SESSİZCE devre dışı kalır. Hiçbir uyarı,
//   hiçbir kırmızı X görünmez; CI "yok" olur.
//
//   Bu, bir güvenlik kontrolünün başarısız olmasından DAHA TEHLİKELİDİR:
//   başarısız kontrol görünür, çalışmayan kontrol görünmez.
//
// TASARIM NOTU: Bu script'in CI İÇİNDE çalışması tek başına yeterli değildir
// (workflow bozuksa CI zaten çalışmaz — tavuk/yumurta). Asıl değeri
// commit ÖNCESİ yerel çalıştırmadadır; CI'da olması ise `pull_request`
// event'lerinde base branch'in workflow'u kullanıldığı durumları yakalar.
//
// BAĞIMLILIK: Kasıtlı olarak SIFIR npm bağımlılığı. Sistemde python3+PyYAML
// varsa TAM parse yapılır; yoksa bilinen hata sınıflarını yakalayan yapısal
// kontrollere düşülür (ikisi de aynı hatayı yakalar).
//
// Kullanım: node scripts/checks/check-workflow-yaml.mjs
// ==============================================================================

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(__dirname, '..', '..');
const WORKFLOW_DIR = path.join(REPO_ROOT, '.github', 'workflows');
const COMPOSE_FILE = path.join(REPO_ROOT, 'docker-compose.yml');

if (!existsSync(WORKFLOW_DIR)) {
  console.log('[check-workflow-yaml] .github/workflows yok — atlanıyor.');
  process.exit(0);
}

const workflowFiles = readdirSync(WORKFLOW_DIR)
  .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
  .map((f) => path.join(WORKFLOW_DIR, f));

const violations = [];

/** python3 + PyYAML varsa tam bir YAML parse dener. Dönüş: 'ok' | 'fail' | 'unavailable' */
function tryPythonParse(file) {
  try {
    execFileSync(
      'python3',
      ['-c', 'import sys, yaml; yaml.safe_load(open(sys.argv[1], encoding="utf-8"))', file],
      { stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf-8' }
    );
    return { status: 'ok' };
  } catch (err) {
    const stderr = (err.stderr || '').toString();
    // PyYAML kurulu değilse / python3 yoksa: bu bir workflow hatası DEĞİL.
    if (/ModuleNotFoundError|No module named|ENOENT|not found/i.test(stderr) || err.code === 'ENOENT') {
      return { status: 'unavailable' };
    }
    return { status: 'fail', detail: stderr.trim().split('\n').slice(-3).join(' ') };
  }
}

/**
 * Bağımlılıksız yapısal kontroller — python3/PyYAML olmadığında da çalışır.
 * Amaç tam bir YAML parser yazmak DEĞİL; gerçekte karşılaşılan, sessiz
 * başarısızlığa yol açan hata sınıflarını yakalamaktır.
 */
function structuralChecks(file, content) {
  const found = [];
  const lines = content.split('\n');

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;

    // 1) Tırnaksız bir değer içinde ": " — YAML bunu mapping ayırıcısı sayar.
    //    `key: değer: başka` biçimi geçersizdir (yukarıdaki OPS-1105 olayı).
    const kv = /^(\s*)(-\s+)?([A-Za-z_][\w-]*):\s+(.+)$/.exec(line);
    if (kv) {
      const value = kv[4].trim();
      const isQuoted =
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"));
      const isBlockScalar = value === '|' || value === '>' || /^[|>][-+]?\d*$/.test(value);
      const isComment = value.startsWith('#');
      if (!isQuoted && !isBlockScalar && !isComment && /:\s/.test(value)) {
        found.push({
          line: lineNo,
          rule: 'unquoted-colon-in-value',
          text: line.trim(),
          hint: `Değeri tırnak içine alın:  ${kv[3]}: "${value}"`
        });
      }
    }

    // 1b) SQL dosyası uygulayan psql çağrısında ON_ERROR_STOP yoksa, bozuk bir
    //     ifadede bile exit 0 döner (canlı doğrulandı) → schema.sql'deki bir
    //     CREATE POLICY/REVOKE hatası CI'da SESSİZCE yutulur. Yorum satırları hariç.
    const trimmedLine = line.trim();
    if (
      !trimmedLine.startsWith('#') &&
      /\bpsql\b/.test(line) &&
      /(\s-f\s|\s<\s)/.test(line) &&
      !/ON_ERROR_STOP=1/.test(line)
    ) {
      found.push({
        line: lineNo,
        rule: 'psql-without-on-error-stop',
        text: trimmedLine,
        hint: "psql'e `-v ON_ERROR_STOP=1` ekleyin — aksi halde SQL hatası exit 0 ile sessizce geçer."
      });
    }

    // 1c) `if:` ifadesinde `secrets.` — YAML olarak GEÇERLİ ama GitHub
    //     açısından ANLAMSAL hata: secrets bağlamı if koşullarında
    //     kullanılamaz ve tüm workflow "Invalid workflow file" diye reddedilir.
    //     Gerçek olay: 2c0d539 (OPS-1102) deploy job'ında bunu yaptı; YAML
    //     düzeltmesinden sonra bile CI bu yüzden yüklenmiyordu. `if: >-` gibi
    //     çok satırlı ifadelerin devam satırları da taranır.
    if (/^\s*(-\s+)?if:/.test(line) && !trimmedLine.startsWith('#')) {
      const ifIndent = line.search(/\S/);
      const exprLines = [line];
      for (let j = idx + 1; j < lines.length; j++) {
        const next = lines[j];
        if (next.trim() === '') break;
        if (next.search(/\S/) <= ifIndent) break;
        exprLines.push(next);
      }
      if (exprLines.some((l) => /\bsecrets\./.test(l) && !l.trim().startsWith('#'))) {
        found.push({
          line: lineNo,
          rule: 'secrets-in-if-expression',
          text: exprLines.map((l) => l.trim()).join(' '),
          hint:
            "if: koşullarında `secrets` kullanılamaz. Secret'ı job/step `env:` altına alıp " +
            "`if: env.X != ''` ile kontrol edin."
        });
      }
    }

    // 1d) Üçüncü taraf action'lar değişmez commit SHA'sına pinlenmeli.
    //     Tag'ler (v1.0.3) ve branch'ler (@master) sonradan başka bir commit'e
    //     taşınabilir; o repoyu ele geçiren biri bizim CI'ımızda — ve
    //     appleboy/ssh-action örneğinde production SSH anahtarımızla — kod
    //     çalıştırır. Gerçek durum: trivy-action @master (kayan branch),
    //     ssh-action @v1.0.3 (prod SSH key alan, değiştirilebilir tag) idi.
    //     GitHub'ın kendi `actions/*` action'ları tag ile kabul ediliyor.
    const usesMatch = /^\s*(-\s+)?uses:\s*([^\s#]+)/.exec(line);
    if (usesMatch && !trimmedLine.startsWith('#')) {
      const ref = usesMatch[2];
      const isLocalOrDocker = ref.startsWith('./') || ref.startsWith('docker://');
      const isFirstParty = ref.startsWith('actions/');
      if (!isLocalOrDocker && !isFirstParty) {
        const at = ref.split('@')[1] ?? '';
        if (!/^[0-9a-f]{40}$/.test(at)) {
          found.push({
            line: lineNo,
            rule: 'third-party-action-not-sha-pinned',
            text: trimmedLine,
            hint:
              'Üçüncü taraf action\'ı commit SHA\'sına pinleyin: ' +
              '`git ls-remote https://github.com/<owner>/<repo> refs/tags/<tag>` ile çözüp ' +
              '`uses: owner/repo@<40-hex-sha> # <tag>` yazın.'
          });
        }
      }
    }

    // 2) Girinti için sekme karakteri — YAML spec'inde kesinlikle yasak.
    if (/^\t| \t/.test(line)) {
      found.push({
        line: lineNo,
        rule: 'tab-indentation',
        text: line.replace(/\t/g, '\\t').trim(),
        hint: 'YAML girintilerinde sekme kullanılamaz; boşluk kullanın.'
      });
    }
  });

  // 3) Temel iskelet: bir workflow'da `on:` ve `jobs:` olmak zorunda.
  if (!/^on:/m.test(content) && !/^"on":/m.test(content)) {
    found.push({ line: 1, rule: 'missing-on', text: '(dosya geneli)', hint: "Workflow'da `on:` tetikleyicisi yok." });
  }
  if (!/^jobs:/m.test(content)) {
    found.push({ line: 1, rule: 'missing-jobs', text: '(dosya geneli)', hint: "Workflow'da `jobs:` bloğu yok." });
  }

  // 4) Her job'da timeout-minutes. Varsayılan 360 dk: test_ai502 başarıyla
  //    bitip paylaşımlı DB/Redis havuzları açık kaldığı için süreç HİÇ
  //    kapanmıyordu — CI job'ı 6 saat asılı kalıp runner dakikası yakardı.
  const jobsIdx = lines.findIndex((l) => /^jobs:\s*$/.test(l));
  if (jobsIdx !== -1) {
    const jobStarts = [];
    for (let i = jobsIdx + 1; i < lines.length && !/^[^\s#]/.test(lines[i]); i++) {
      const m = /^  ([A-Za-z0-9_-]+):\s*$/.exec(lines[i]);
      if (m) jobStarts.push({ name: m[1], idx: i });
    }
    jobStarts.forEach((job, n) => {
      const end = n + 1 < jobStarts.length ? jobStarts[n + 1].idx : lines.length;
      if (!lines.slice(job.idx, end).some((l) => /^    timeout-minutes:\s*\d+/.test(l))) {
        found.push({
          line: job.idx + 1,
          rule: 'job-without-timeout',
          text: `${job.name}:`,
          hint: 'Job\'a `timeout-minutes:` ekleyin — asılı kalan bir adım aksi halde 360 dk çalışır.'
        });
      }
    });
  }

  // 5) Workflow içinde üretilen .env, docker-compose.yml'in `${VAR:?}` ile
  //    ZORUNLU tuttuğu her değişkeni içermeli. Gerçek olay: ARCH-108
  //    TENANT_EXPORT_ENCRYPTION_KEY'i compose'da zorunlu yaptı, load-test
  //    job'ının .env'ine eklenmedi → `docker compose up` daha başlamadan
  //    düşüyordu (job yalnızca manuel tetiklendiği için kimse görmedi).
  if (existsSync(COMPOSE_FILE)) {
    const required = [...new Set([...readFileSync(COMPOSE_FILE, 'utf8').matchAll(/\$\{([A-Z0-9_]+):\?/g)].map((m) => m[1]))];
    const heredoc = /cat > \.env << ?'?EOF'?\n([\s\S]*?)\n\s*EOF/g;
    for (const m of content.matchAll(heredoc)) {
      const defined = new Set([...m[1].matchAll(/^\s*([A-Z0-9_]+)=/gm)].map((d) => d[1]));
      const missing = required.filter((v) => !defined.has(v));
      if (missing.length) {
        found.push({
          line: content.slice(0, m.index).split('\n').length,
          rule: 'compose-required-env-missing',
          text: `.env heredoc: ${missing.join(', ')}`,
          hint: "docker-compose.yml bu değişkenleri `${VAR:?}` ile zorunlu tutuyor — .env'e ekleyin, yoksa `docker compose up` başlamadan düşer."
        });
      }
    }
  }

  return found;
}

let pythonAvailable = false;

for (const file of workflowFiles) {
  const relative = path.relative(REPO_ROOT, file);
  const content = readFileSync(file, 'utf-8');

  const py = tryPythonParse(file);
  if (py.status === 'ok') {
    pythonAvailable = true;
  } else if (py.status === 'fail') {
    pythonAvailable = true;
    violations.push({ file: relative, line: '?', rule: 'yaml-parse-error', text: py.detail, hint: 'Dosya geçerli YAML değil — GitHub Actions bu workflow\'u ÇALIŞTIRMAZ.' });
  }

  for (const v of structuralChecks(file, content)) {
    violations.push({ file: relative, ...v });
  }
}

if (violations.length > 0) {
  console.error('[check-workflow-yaml] HATA: workflow dosyasında sorun bulundu:\n');
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line}  [${v.rule}]`);
    console.error(`    ${v.text}`);
    console.error(`    → ${v.hint}\n`);
  }
  console.error(
    'UYARI: Geçersiz bir workflow dosyası "kırmızı CI" olarak DEĞİL, ' +
    'HİÇ ÇALIŞMAYAN CI olarak görünür — tüm test ve güvenlik kontrolleri ' +
    'sessizce devre dışı kalır.'
  );
  process.exit(1);
}

console.log(
  `[check-workflow-yaml] OK — ${workflowFiles.length} workflow dosyası geçerli ` +
  `(${pythonAvailable ? 'tam YAML parse + yapısal kontroller' : 'yapısal kontroller; python3/PyYAML bulunamadı'}).`
);
