# YAKITTAKIPSISTEMI

Şantiyeler için çok kiracılı (multi-tenant) yakıt takip SaaS'ı. Sahadaki ESP32 pompa üniteleri sunucuya
HMAC imzalı HTTPS ve MQTT ile bağlanır. Monorepo: `backend/`, `frontend/`, `firmware/`. Belgeler, commit
mesajları ve arayüz Türkçedir.

## Teknoloji

- **Backend:** Node 20, TypeScript 5.8, Express 4 (ESM; `esbuild` ile tek CJS paketi), Zod 4, `pg`, `ioredis`, `mqtt`, Socket.IO, Pino
- **Frontend:** React 19, Vite 6, Tailwind v4, React Router 7, TanStack Query 5, i18next (yalnız `tr`)
- **Veri:** PostgreSQL 16 (kiracı izolasyonu RLS ile; ORM ve migration aracı yok, tek `backend/src/db/schema.sql`), Redis 7, EMQX 5.8 (MQTT)
- **Firmware:** ESP32, ESP-IDF v5.3, C. Ayrıntı: `firmware/README.md`
- **Lint yok:** `lint` = `tsc --noEmit`. ESLint'in yerini `scripts/checks/check-*.mjs` denetimleri tutar.

## Komutlar

```bash
make up                  # Docker yığını (postgres, redis, emqx, backend, frontend)
make rebuild-backend     # backend kodu değişince; yoksa yığın ESKİ kodu çalıştırır
make logs-backend | make db-psql | make db-reset | make ps
npm run dev              # Docker'sız: backend :5000, Vite :3000

npm run lint             # backend + frontend tip kontrolü
npm test                 # backend + frontend birim testleri (vitest)
cd backend && npm run authz:check            # yetki matrisi snapshot'ı + korumasız uç denetimi
# tek entegrasyon testi: aşağıdaki "Entegrasyon testini Docker yığınına karşı koşturmak"
node scripts/e2e/run-e2e.mjs [--files e2e_fuel_cycle.ts] [--keep] [--browser]  # izole Docker'da uçtan uca
```

Firmware derleme ve testi Docker'da `espressif/idf:v5.3.2` imajıyla yapılır; komutlar `firmware/README.md`'de.

## Ortam tuzakları

- Docker'da backend portu dışarı açık değil. API: `http://localhost:3000/api/v1` (frontend nginx'i üzerinden). README'deki "Backend: localhost:5000" yalnız `npm run dev` için geçerli.
- Redis host'a kapalıdır. Redis'e bağlanan entegrasyon testleri için repo köküne yalnız yerel bir
  `docker-compose.override.yml` koy (commit edilmez; `.git/info/exclude`'a ekle):
  ```yaml
  services:
    redis:
      ports:
        - "127.0.0.1:6380:6379"   # 6379'u makinedeki başka bir Redis tutuyor olabilir
  ```
  Testlere `REDIS_PORT=6380` ver. Port açılmazsa ioredis kullanan test sonsuza dek bekler.
- Login 429 (deneme limiti) yerelde takılırsa:
  `docker exec yakittakip_redis sh -c "redis-cli --scan --pattern 'rl:auth-login:*' | xargs -r redis-cli DEL"`
- `.env` içindeki `__CHANGE_ME__` yer tutucuları backend tarafından reddedilir; `make env` doldurur.
- **Entegrasyon testini Docker yığınına karşı koşturmak** (`backend/` içinden). DB parolası `make env` ile
  rastgele üretildiği için `--env-file=.env` şart; çöken test `SONUÇ` yazmaz, `timeout` ve `beklenmeyen hata`
  filtresi bu yüzden. Testlerin çoğu `localhost:5000`'i sabit yazıyor; geçici kopyayla 3000'e çevrilir:
  ```bash
  sed 's#localhost:5000#localhost:3000#' test/test_x.ts > test/_tmp_x.ts && REDIS_PORT=6380 API_URL=http://localhost:3000/api/v1 \
    timeout 300 node --env-file=.env --import tsx test/_tmp_x.ts 2>&1 | grep -E "SONUÇ|FAIL|beklenmeyen hata"; rm -f test/_tmp_x.ts
  ```
  Rapor teslim testleri (`test_rep705_*`, `test_rep724_*`) ayrıca `SMTP_HOST=localhost SMTP_PORT=2525 SMTP_FROM=ci-test@yakittakip.local` ister.
- CI ve Docker Node 20 kullanır. Yerelde daha yeni Node olabilir; Node 20'de olmayan API kullanma.

## Mimari kurallar

Kuralların çoğunu CI denetler; ihlal kırmızı yanar. Ayrıntı ve "yeni dosya nereye" tablosu: `docs/DOSYALAMA-SISTEMI.md`.

### Backend

- **Kiracı verisi:** kiracı tablolarına yalnızca `withTenant()` (`db/withTenant.ts`) ile erişilir. Ham `pool.query` yasak. Kimlik doğrulama öncesi istisnalar gerekçesiyle `scripts/checks/check-no-raw-pool-query.mjs` allowlist'ine yazılır.
- **RLS:** `tenant_id` sütunu olan her tabloda `ENABLE` ve `FORCE ROW LEVEL SECURITY` zorunlu (`check-rls-coverage.mjs`). Yeni tablo `retention/retentionCatalog.ts`'e de eklenir.
- **Şema değişikliği:** `schema.sql` her dağıtımda idempotent uygulanır; eski ve yeni sürüm bir süre aynı şemayla çalışır. Bu yüzden değişiklik yalnızca eklemeli olur (expand). Yıkıcı adım ayrı dağıtımda, ifadenin üstüne `-- MIGRATION-CONTRACT: <gerekçe>` yazılarak yapılır (`check-migration-safety.mjs`).
- **Katman sınırları:**
  - Döngüsel import yok.
  - `db/admin/` → `db/tenant/` veya `tenantDb.ts` import etmez.
  - `db/` → `socket/` import etmez; canlı yayın `events/tenantBroadcastBus.ts` ile yapılır.
- **Config:** `process.env` doğrudan kullanılmaz; `config/env.ts`'teki tipli `config` kullanılır. Yeni değişken Zod şemasına ve `backend/.env.example`'a eklenir (`check-env-example-sync.mjs`).
- **Loglar:** loglara kişisel veri yazılmaz (TCKN, telefon, e-posta, parola; `check-no-pii-logging.mjs`). Bilinçli istisna: aynı satıra `// pii-log:allow <gerekçe>`.
- **Yeni uç:** `routes/<alan>/<ad>Routes.ts` + `schemas/<ad>Schema.ts`. `routes/routes.ts` yalnızca alan yönlendiricilerini bağlar, uç tanımlamaz. Modül kapısı `modules/moduleGate.ts`'te güncellenir.

### Yetki (RBAC)

- **İzinler:** uçlar `requirePermission('kaynak.eylem')` ile korunur. İzin kataloğu `auth/permissions.ts`'te.
- **Roller:** `auth/roles.ts`'te tanımlı ve kalıtımlı: `DRIVER`/`PUMP_OPERATOR` → `SITE_MANAGER` → `COMPANY_OWNER` → `SUPER_ADMIN`. Her izin, onu kullanabilen en alt role verilir.
- **Snapshot:** `backend/scripts/authz-snapshot.json` her ucun ve raporun etkin rol kümesini tutar. Handler içindeki kontrolleri göremez; onları entegrasyon testleri kanıtlar.
  - Erişimi değiştirmeyen refactor'da dosya byte byte aynı kalmalı.
  - Erişim bilerek değişiyorsa `npm run authz:snapshot` çalıştırılır ve diff commit'e girer.
- **İzinsiz uçlar:** JWT'li ama izin kontrolü olmayan uç `backend/scripts/authOnlyRoutes.ts`'te gerekçesiyle listelenir.
- **Koşullu yetki:** yetki isteğin içeriğine bağlıysa (ör. `?userId=` başka bir kullanıcıyı gösteriyorsa) kontrol
  handler'da `hasPermission(role, 'izin')` ile yapılır. Rol adıyla karşılaştırma (`role === '…'`, rol listesi) yapılmaz;
  kural tek kaynaktan, `roles.ts`'ten gelmeli. İstisna: yetki olmayan veri kapsamı (`siteScopeFor`) ve iş akışı kuralları.
- **Raporlar:** her `ReportDefinition` bir `permission` taşır; erişimin tek kapısı `reportRegistry.canAccessReport`.
  Snapshot rapor erişimini de `"REPORT <id>"` satırlarıyla tutar.
- **2FA:** zorunlu 2FA izin değil, rol özelliğidir (`roles.ts`'te `requires2fa`, kalıtımla geçmez; `requiresTwoFactor`).

### Frontend

- **Metinler:** arayüz metni sabit yazılmaz; `i18n/locales/tr.json` + `t()` kullanılır (`check-no-hardcoded-ui-strings.mjs`).
- **Güvenlik:** `dangerouslySetInnerHTML`, `eval`, `innerHTML` yasak (`check-frontend-security.mjs`).
- **Yetki:** "göster mi / girebilir mi" kararı `currentUser.permissions`'tan verilir (backend login'de ve `/auth/me`'de
  döndürür). Bileşende `usePermissions().can('izin')`, rotada `<PermissionRoute need={PANELS.X}>`, context dilimlerinde
  `permissionGranted(...)`. Rol adıyla karşılaştırma yapılmaz; ana sayfa `homePathFor(izinler)`. Yeni bir `can('…')`
  eklenince `utils/permissions.test.ts`'teki `FE_PERMISSION_ENDPOINTS` tablosuna izin → uç satırı eklenir.
- **Import kuralı:** `utils/` ve `components/` `context/AppContext.tsx`'i import etmez. Tip gerekiyorsa `context/appContextTypes.ts` veya `types/` kullanılır.
- **Büyük ekranlar:** yaklaşık 400 satırı geçen ekran kendi alt klasörüne bölünür (`pages/customer/<ekran>/`).

## Testler

- **Backend birim testleri** (`backend/unit/**/*.test.ts`, vitest): saf mantık; DB, Redis ve ağ yok. Yeni saf modül `backend/vitest.config.ts`'te bir listeye eklenir:
  - `ENGINE_FILES`: %90 eşik; hesap motorları (`fuel/`, `fleet/`) buraya.
  - `OTHER_UNIT_FILES`: %70 eşik.
- **Backend entegrasyon testleri** (`backend/test/test_*.ts`): vitest değil, `tsx` betikleri; gerçek PG, Redis ve EMQX ister. Testlerin `make rebuild-backend` sonrası koşturulması gerekir.
- **Frontend:** birim testleri kaynağın yanında `*.test.ts(x)`, Playwright testleri `frontend/e2e/*.spec.ts`. Sahte
  kullanıcının izinleri elle yazılmaz, backend çözümleyicisinden alınır (`permissionListOf(rol)`); `sentry.test.ts` yerelde
  `VITE_API_BASE_URL=/api/v1` ile koşturulur.
- **Commit öncesi** (dokunduğun alana göre):
  ```bash
  npm run lint && npm test
  (cd backend && npm run authz:check)
  node scripts/checks/check-no-raw-pool-query.mjs   # + değişen alana göre diğer scripts/checks/*
  node scripts/generate-project-guide.mjs --check
  ```

## Üretilen dosyalar: elle düzenleme

| Dosya | Kaynağı | Yeniden üretmek için |
|---|---|---|
| `docs/PROJE-REHBERI.md` (üretilen bölümler) | `schema.sql`, `authz-snapshot.json`, `routes/`, `reports/definitions/` | `node scripts/generate-project-guide.mjs` |
| `docs/OPERATOR_EL_KITABI.md` ve firmware ekran mesajları | `docs/operator/device-messages.json` | `node scripts/generate-operator-manual.mjs`; firmware tarafı derlemede üretilir |
| `backend/scripts/authz-snapshot.json` | uçlar ve roller | `cd backend && npm run authz:snapshot` |
| `graphify-out/` | Graphify aracı | Eski olabilir; üretildiği commit `GRAPH_REPORT.md`'de yazar. Bilgiyi kodla doğrula. |

## Git

- **Commit mesajı:** Türkçe, `tip(kapsam): açıklama`. Örnek: `refactor(auth): …`, `feat(fleet): …`, `fix(ci): …`, `docs(ARCH): …`.
- **Davranış değişikliği:** erişimi genişleten veya daraltan değişiklik ayrı commit'te yapılır ve mesajda belirtilir.
- **Atıf yok:** commit mesajlarına ve PR açıklamalarına Claude/AI atıf satırı (`Co-Authored-By: Claude …`, "Generated with …") eklenmez.
- **Dallar:** `feat/…`, `fix/…`, `refactor/…`, `chore/…`; PR'lar `main`'e açılır.
- **Commit edilmez:** `.env` dosyaları (`*.example` hariç), `frontend/*.xlsx`, `*ota*.pem`.

## Belgeler

| Ne lazım? | Belge |
|---|---|
| Genel mimari, kurulum, rol matrisi, rapor kataloğu | `docs/PROJE-REHBERI.md` |
| Yeni dosya nereye, katman kuralları, isimlendirme | `docs/DOSYALAMA-SISTEMI.md` |
| Cihaz ↔ sunucu sözleşmesi (HMAC, MQTT topic, LoRaWAN) | `docs/HARDWARE_INTEGRATION_GUIDE.md` |
| Test stratejisi | `docs/TEST_PLAN.md`, `docs/BIRIM_TEST.md`, `docs/E2E_TEST.md` |
| Ortam değişkenleri ve sırlar | `docs/SECRETS.md` |
| Olay müdahale | `docs/runbooks/` |
| Terimler | `docs/SOZLUK.md` |

`docs/arsiv/` ve `hardware/` tarihseldir, güncel kaynak değildir.

## Süren işler

- **`feat/permission-rbac`:** rol tabanlı yetkiden izin tabanlı yetkiye geçiş. Bu daldaysan önce `docs/rbac/RBAC_DEVAM.md`'yi oku; çalışma kuralları ve kalan işler orada.
