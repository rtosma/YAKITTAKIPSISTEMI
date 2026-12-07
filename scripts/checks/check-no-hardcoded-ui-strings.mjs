#!/usr/bin/env node
// ==============================================================================
// FE-820 — Arayüzde sabit kodlanmış metin (hardcoded UI string) ve i18n sözlük
// bütünlüğü denetimi (CI guard).
//
// Bu projede ESLint kurulu olmadığı için (bkz. check-frontend-security.mjs),
// TypeScript'in kendi TSX AST ayrıştırıcısıyla (frontend/node_modules/typescript)
// tüm frontend/src bileşen ve sayfalarını tarar:
//
//  1) JSX metin düğümleri (JsxText): <h1>Araç Yönetimi</h1> gibi sabit metinler
//  2) Kullanıcıya görünen JSX öznitelikleri: placeholder, title, aria-label, alt,
//     label, actionLabel, confirmLabel, submitLabel, description, moduleLabel
//  3) JSX içine doğrudan gömülmüş metin ifadeleri: {cond ? 'Aktif' : 'Pasif'}
//  4) UI bildirim/hata çağrıları: showToast('...'), setErrorMessage('...'),
//     setError('...'), utils/errorMessages.ts sabit metinleri
//  5) Sözlük bütünlüğü: t('anahtar') çağrılarının hepsi locales/tr.json'da
//     tanımlı olmalıdır; eklenen her ikinci dil dosyası (locales/*.json)
//     geçerli JSON olmalıdır.
//
// Kullanım: node scripts/checks/check-no-hardcoded-ui-strings.mjs
// ==============================================================================

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(__dirname, '..', '..');
const FRONTEND_DIR = path.join(REPO_ROOT, 'frontend');
const FRONTEND_SRC = path.join(FRONTEND_DIR, 'src');
const LOCALES_DIR = path.join(FRONTEND_SRC, 'i18n', 'locales');
const TR_LOCALE_PATH = path.join(LOCALES_DIR, 'tr.json');

const requireFromFrontend = createRequire(path.join(FRONTEND_DIR, 'package.json'));
const ts = requireFromFrontend('typescript');

const UI_ATTRS = new Set([
  'placeholder',
  'title',
  'aria-label',
  'alt',
  'label',
  'actionLabel',
  'confirmLabel',
  'submitLabel',
  'description',
  'moduleLabel'
]);

const UI_MESSAGE_CALLS = new Set([
  'showToast',
  'setErrorMessage',
  'setError',
  'setPlateError',
  'setReportError',
  'setFormError'
]);

// Dile bağımlı olmayan saf teknik simge / birim / kısaltmalar
const TECHNICAL_TOKENS = new Set([
  'L', 'l', 'km', 'ms', 'sn', 'dk', 'sa', '°C', 'L/dk', 'L/sa', 'km/s', 'lt', 'dBm', 'v',
  'CSV', 'PDF', 'Excel', 'XLSX', 'JSON', 'XML', 'LOG', 'ZIP', 'RAW',
  'RFID', 'MQTT', 'IoT', 'API', 'URL', 'GPS', 'QR', 'SIM', 'GSM', 'SMS',
  'WiFi', 'ESP32', 'EEPROM', 'GPIO', 'LoRa', 'LoRaWAN', 'UBL-TR', 'GİB',
  '2FA', 'TOTP', 'OTP', 'HMAC', 'JWT', 'RLS', 'UUID', 'ID', 'UID', 'PIN',
  'IP', 'MAC', 'DB', 'AI', 'SaaS', 'B2B', 'SLA', 'KPI', 'TC', 'IBAN', 'TLS',
  'SSL', 'HTTP', 'HTTPS', 'UTC', 'MB', 'KB', 'GB', 'Hz', 'kW', 'V', 'A',
  'ONLINE', 'OFFLINE', 'OK', 'N/A', 'x', 'vs', '403 FORBIDDEN', '404 NOT FOUND',
  'CRITICAL', 'WARNING', 'INFO', 'OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'FALSE_POSITIVE',
  'SAHA YAKIT', 'TEKTONİK KOMUTA', 'FY', 'ŞP', 'K', 'T', 'S', 'D', 'M', 'A'
]);

function isTechnicalOnly(raw) {
  const s = raw.trim();
  if (!s) return true;
  // Harf içermeyen saf noktalama / sayı / ok / emoji
  if (!/\p{L}/u.test(s)) return true;
  if (TECHNICAL_TOKENS.has(s)) return true;
  // Tek tek teknik belirteçlerden oluşan ifadeler (ör. "GPIO 18", "Port: 1883", "ESP32-PUMP-01", "v1.0", "50 ms", "0.5 L/dk")
  if (/^[0-9.,:%+\-–—→←/|()[\]{}\s]*$/.test(s)) return true;
  if (/^(?:[A-Z0-9_.\-/:]+|\d+(?:\.\d+)?\s*(?:ms|km|L|L\/dk|MB|KB|GB|°C|Hz|V|A))$/.test(s)) {
    // Tek kelimelik BÜYÜK HARF Türkçe kelimeleri kaçırmamak için yalnızca rakam/tire/nokta/altçizgi içeren kodları muaf tut
    if (/[\d_\-./:]/.test(s) || TECHNICAL_TOKENS.has(s)) return true;
  }
  // Örnek plaka, saat, e-posta, URL, terminal prompt (ROOT@...)
  if (/^https?:\/\/|^mailto:|@|^ROOT@/i.test(s)) return true;
  if (/^•+$/.test(s)) return true;
  return false;
}

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist') continue;
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry) && !entry.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

function flattenKeys(obj, prefix = '', out = new Set()) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      flattenKeys(v, key, out);
    } else {
      out.add(key);
      // i18next çoğul sonekleri (_zero, _one, _other) için temel anahtarı da geçerli say
      const base = key.replace(/_(zero|one|two|few|many|other)$/, '');
      if (base !== key) out.add(base);
    }
  }
  return out;
}

function isCallToT(node) {
  if (!ts.isCallExpression(node)) return false;
  const expr = node.expression;
  if (ts.isIdentifier(expr) && expr.text === 't') return true;
  if (ts.isPropertyAccessExpression(expr) && expr.name.text === 't') return true;
  return false;
}

function isMaterialIconElement(jsxElem, sf) {
  if (!jsxElem || !ts.isJsxElement(jsxElem)) return false;
  for (const attr of jsxElem.openingElement.attributes.properties) {
    if (!ts.isJsxAttribute(attr)) continue;
    if (attr.name.getText(sf) !== 'className' || !attr.initializer) continue;
    if (attr.initializer.getText(sf).includes('material-symbols-outlined')) return true;
  }
  return false;
}

function hasIgnoreComment(lines, lineIdxZeroBased) {
  const cur = lines[lineIdxZeroBased] ?? '';
  const prev = lines[lineIdxZeroBased - 1] ?? '';
  return cur.includes('i18n-ignore') || prev.includes('i18n-ignore-next-line');
}

function extractRenderedStrings(expr, out = []) {
  if (!expr) return out;
  if (ts.isParenthesizedExpression(expr)) return extractRenderedStrings(expr.expression, out);
  if (ts.isAsExpression(expr) || ts.isSatisfiesExpression(expr)) return extractRenderedStrings(expr.expression, out);
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    out.push({ node: expr, text: expr.text });
    return out;
  }
  if (ts.isTemplateExpression(expr)) {
    if (expr.head.text.trim()) out.push({ node: expr.head, text: expr.head.text });
    for (const span of expr.templateSpans) {
      if (span.literal.text.trim()) out.push({ node: span.literal, text: span.literal.text });
    }
    return out;
  }
  if (ts.isConditionalExpression(expr)) {
    extractRenderedStrings(expr.whenTrue, out);
    extractRenderedStrings(expr.whenFalse, out);
    return out;
  }
  if (ts.isBinaryExpression(expr)) {
    const op = expr.operatorToken.kind;
    if (
      op === ts.SyntaxKind.BarBarToken ||
      op === ts.SyntaxKind.QuestionQuestionToken ||
      op === ts.SyntaxKind.AmpersandAmpersandToken
    ) {
      // Yalnızca sağ dal (ve || / ?? için sol dal da render edilebilir)
      if (op !== ts.SyntaxKind.AmpersandAmpersandToken) {
        extractRenderedStrings(expr.left, out);
      }
      extractRenderedStrings(expr.right, out);
    }
    return out;
  }
  return out;
}

// ── 1) Sözlük dosyalarını yükle ve doğrula ────────────────────────────────────
if (!existsSync(TR_LOCALE_PATH)) {
  console.error(`❌ Türkçe sözlük dosyası bulunamadı: ${path.relative(REPO_ROOT, TR_LOCALE_PATH)}`);
  process.exit(1);
}

let trDict;
try {
  trDict = JSON.parse(readFileSync(TR_LOCALE_PATH, 'utf8'));
} catch (err) {
  console.error(`❌ tr.json geçerli JSON değil: ${err.message}`);
  process.exit(1);
}
const trKeys = flattenKeys(trDict);

const localeErrors = [];
for (const file of readdirSync(LOCALES_DIR)) {
  if (!file.endsWith('.json') || file === 'tr.json') continue;
  const full = path.join(LOCALES_DIR, file);
  try {
    const dict = JSON.parse(readFileSync(full, 'utf8'));
    const keys = flattenKeys(dict);
    const missing = [...trKeys].filter((k) => !keys.has(k));
    if (missing.length > 0) {
      localeErrors.push(`${file}: tr.json'da olup eksik olan ${missing.length} anahtar (ilk 5: ${missing.slice(0, 5).join(', ')})`);
    }
  } catch (err) {
    localeErrors.push(`${file}: geçersiz JSON (${err.message})`);
  }
}

// ── 2) Kaynak dosyaları tara ──────────────────────────────────────────────────
const UI_SCAN_DIRS = ['components', 'layouts', 'pages'];
const EXTRA_UI_FILES = new Set([
  'frontend/src/main.tsx',
  'frontend/src/App.tsx',
  'frontend/src/utils/errorMessages.ts'
]);

const allFiles = walk(FRONTEND_SRC);
const violations = [];
const missingKeyViolations = [];
const usedKeys = new Set();

for (const file of allFiles) {
  const rel = path.relative(REPO_ROOT, file);
  const src = readFileSync(file, 'utf8');
  const lines = src.split('\n');
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, kind);

  const isUiFile =
    EXTRA_UI_FILES.has(rel) ||
    UI_SCAN_DIRS.some((d) => rel.startsWith(`frontend/src/${d}/`));

  const addViolation = (node, rule, text) => {
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    if (hasIgnoreComment(lines, line)) return;
    violations.push({ file: rel, line: line + 1, rule, text: text.trim().replace(/\s+/g, ' ').slice(0, 80) });
  };

  function visit(node) {
    // t('key') anahtar doğrulaması (TÜM frontend/src dosyalarında)
    if (isCallToT(node) && node.arguments.length >= 1) {
      const firstArg = node.arguments[0];
      if (ts.isStringLiteral(firstArg) || ts.isNoSubstitutionTemplateLiteral(firstArg)) {
        const key = firstArg.text;
        usedKeys.add(key);
        if (!trKeys.has(key)) {
          const { line } = sf.getLineAndCharacterOfPosition(firstArg.getStart(sf));
          missingKeyViolations.push({ file: rel, line: line + 1, key });
        }
      }
    }

    if (isUiFile) {
      // Kural 1: JSX metin düğümü (material-symbols-outlined ikon adları hariç)
      if (ts.isJsxText(node) && !isMaterialIconElement(node.parent, sf)) {
        const txt = node.getText(sf);
        if (!isTechnicalOnly(txt)) {
          addViolation(node, 'jsx-text', txt);
        }
      }

      // Kural 2: Kullanıcıya görünen JSX öznitelikleri
      if (ts.isJsxAttribute(node) && node.initializer) {
        const attrName = node.name.getText(sf);
        if (UI_ATTRS.has(attrName)) {
          if (ts.isStringLiteral(node.initializer)) {
            if (!isTechnicalOnly(node.initializer.text)) {
              addViolation(node.initializer, `jsx-attr:${attrName}`, node.initializer.text);
            }
          } else if (ts.isJsxExpression(node.initializer) && node.initializer.expression) {
            for (const item of extractRenderedStrings(node.initializer.expression)) {
              if (!isTechnicalOnly(item.text)) {
                addViolation(item.node, `jsx-attr:${attrName}`, item.text);
              }
            }
          }
        }
      }

      // Kural 3: JSX çocuğu olan ifade içindeki sabit metinler ({cond ? 'Evet' : 'Hayır'})
      if (
        ts.isJsxExpression(node) &&
        node.expression &&
        node.parent &&
        (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent)) &&
        !isMaterialIconElement(node.parent, sf)
      ) {
        for (const item of extractRenderedStrings(node.expression)) {
          if (!isTechnicalOnly(item.text)) {
            addViolation(item.node, 'jsx-expr-text', item.text);
          }
        }
      }

      // Kural 4: UI hata/toast çağrıları + errorMessages.ts
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && UI_MESSAGE_CALLS.has(node.expression.text)) {
        const arg0 = node.arguments[0];
        if (arg0) {
          for (const item of extractRenderedStrings(arg0)) {
            if (!isTechnicalOnly(item.text)) {
              addViolation(item.node, `ui-message:${node.expression.text}`, item.text);
            }
          }
        }
      }

      if (rel === 'frontend/src/utils/errorMessages.ts' && ts.isPropertyAssignment(node)) {
        const propName = node.name.getText(sf);
        if (propName === 'title' || propName === 'message') {
          for (const item of extractRenderedStrings(node.initializer)) {
            if (!isTechnicalOnly(item.text)) {
              addViolation(item.node, `error-message:${propName}`, item.text);
            }
          }
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sf);
}

// ── 3) Raporlama ──────────────────────────────────────────────────────────────
if (localeErrors.length > 0 || missingKeyViolations.length > 0 || violations.length > 0) {
  if (localeErrors.length > 0) {
    console.error('\n❌ Sözlük dosyası hataları:');
    for (const e of localeErrors) console.error(`  - ${e}`);
  }
  if (missingKeyViolations.length > 0) {
    console.error(`\n❌ Sözlükte (tr.json) bulunmayan ${missingKeyViolations.length} i18n anahtarı:`);
    for (const m of missingKeyViolations.slice(0, 50)) {
      console.error(`  - ${m.file}:${m.line}  t('${m.key}')`);
    }
  }
  if (violations.length > 0) {
    console.error(`\n❌ Sabit kodlanmış ${violations.length} arayüz metni bulundu (t('...') ile sözlüğe taşıyın):`);
    for (const v of violations.slice(0, 80)) {
      console.error(`  - ${v.file}:${v.line} [${v.rule}] "${v.text}"`);
    }
    if (violations.length > 80) {
      console.error(`  ... ve ${violations.length - 80} ihlal daha.`);
    }
  }
  console.error('\n💡 Çözüm: Metni frontend/src/i18n/locales/tr.json dosyasına ekleyin ve useTranslation() / t(...) ile okuyun.\n');
  process.exit(1);
}

console.log(
  `✅ [FE-820] i18n denetimi geçti: ${allFiles.length} dosya tarandı, 0 sabit arayüz metni, ${usedKeys.size} anahtar tr.json ile doğrulandı.`
);
