# Dosyalama ve Klasör Sistemi (YAKITTAKIPSISTEMI)

Bu belge, projedeki tüm klasörlerin sorumluluklarını, katmanlar arası bağımlılık kurallarını, isimlendirme standartlarını ve **yeni bir dosya eklerken nereye konulacağını** tek merkezde tanımlar.

---

## 1. Kök Dizin Haritası

| Dizin / Dosya | Sorumluluk |
| ------------- | ---------- |
| `backend/` | Express + TypeScript API, veritabanı katmanı, MQTT/IoT dinleyici, zamanlanmış işler ve testler |
| `frontend/` | React 19 + Vite SPA (Yönetici, Şantiye ve Geliştirici panelleri) ve Playwright E2E testleri |
| `firmware/` | ESP32-S3 pompa kontrol ünitesi yazılımı (ESP-IDF bileşenleri ve host/QEMU testleri) |
| `test-support/` | Backend ve frontend birim testlerinin ortak kullandığı sıfır-bağımlılıklı veri fabrikaları (`@test-support`) |
| `scripts/` | CI güvenlik/kalite guard'ları (`checks/`), belge↔kod sözleşme testleri (`tests/`), yedek/dağıtım/izleme/yük testi araçları |
| `docs/` | Mimari rehberler, runbook'lar, operatör ve saha kurulum belgeleri, tatbikat raporları |
| `deploy/` | Ortam `.env.example` şablonları, Prometheus/Grafana/Loki/Alertmanager konfigürasyonları, cron dosyaları |
| `docker/` | EMQX MQTT broker `Dockerfile`, başlangıç betiği ve TLS rehberi |
| `nginx/` | Reverse proxy / blue-green upstream yapılandırması |
| `hardware/` | Tarihsel ilk Arduino prototipi (üretimde kullanılmaz; üretim kodu `firmware/` altındadır) |

---

## 2. Backend Dosyalama Düzeni (`backend/`)

### 2.1 Kaynak Klasörleri (`backend/src/`)

| Klasör | Sorumluluk | İç Yapı |
| ------ | ---------- | ------- |
| `bootstrap.ts`, `index.ts` | Süreç girişi (`.env` yükleme, Express/Socket.io/MQTT ve olay motorlarının başlatılması, graceful shutdown) | Tekil giriş dosyaları |
| `config/` | Zod ile doğrulanan ortam değişkenleri (`env.ts`) — başka dosyada `process.env` okunmaz | Tek dosya |
| `context/` | İstek yaşam döngüsü tenant bağlamı (`AsyncLocalStorage`) | `tenantContext.ts` |
| `routes/` | HTTP uç noktaları (doğrulama, yetki kontrolü, yanıt) — `routes.ts` yalnızca yönlendiricileri bağlar | 10 alan klasörü: `auth/`, `despatch/`, `devices/`, `fleet/`, `fuel/`, `monitoring/`, `operations/`, `platform/`, `reports/`, `shared/` |
| `schemas/` | Zod istek/gövde/parametre şemaları (`<varlık>Schema.ts`) | `common/` + şema dosyaları |
| `middleware/` | Kimlik doğrulama (JWT, cihaz HMAC, LoRaWAN webhook), rate limit, hata yakalama, log/trace | Düz liste |
| `db/` | PostgreSQL ve Redis erişimi; `schema.sql`, `seed_mock_data.sql`, `withTenant.ts`, `postgresPool.ts`, `redisPool.ts` | `tenant/` (8 alan klasörü, barrel: `tenantDb.ts`) · `admin/` (çapraz-kiracı, barrel: `adminDb.ts`) |
| `services/` | Çoklu adım iş kuralları, harici entegrasyonlar, Redis durum yönetimi (`*Service.ts`) | Düz liste |
| `events/` | Katmanlar arası sıfır-bağımlılıklı olay/yayın köprüleri | `tenantBroadcastBus.ts` |
| `iot/` | MQTT istemcisi, bağımsız olay yolu (`iotEventBus.ts`), komut kuyruğu, LoRaWAN çözücüler, cihaz kimliği/TLS | Düz liste |
| `socket/` | Socket.io sunucusu (`tenant:{id}` odaları, `broadcastToTenant`, `drainSocketClients`) | `socketServer.ts` |
| `compliance/` | e-İrsaliye UBL-TR XML üretimi, XSD şemaları, entegratör adaptörü, global devre kesici (`integratorCircuitBreaker.ts`), VKN/TCKN/GTİP | Düz liste + `ubl-xsd/` |
| `fuel/`, `fleet/` | Saf (DB/ağ bağımlılığı olmayan) hesap motorları — her dosya %90 birim test coverage eşiğine tabidir | Düz liste |
| `reports/` | Rapor motoru, CSV/XLSX/PDF dışa aktarıcılar ve rapor tanımları | `definitions/`, `assets/` |
| `notifications/` | Kanal adaptörleri (e-posta, SMS, Telegram, webhook) ve şablon kaydı | Düz liste |
| `jobs/` | Periyodik `setInterval` arka plan süpürücüleri (`index.ts` + alan başına bir dosya) | Düz liste |
| `modules/` | Modül kapısı kuralları (`moduleGate.ts`) | Tek dosya |
| `privacy/`, `retention/` | KVKK envanteri, PII maskeleme/temizleme ve veri saklama kataloğu | Düz liste |
| `observability/` | Prometheus metrikleri, Sentry başlatma/tünel/maskeleme | Düz liste |
| `docs/`, `types/`, `utils/` | OpenAPI/Swagger kurulumu, harici paket `.d.ts` bildirimleri ve ortak yardımcılar (şifreleme, id, log, hata sınıfları) | Düz liste |

### 2.2 Backend Katman ve Bağımlılık Kuralları (Döngüsüz Mimari)

Aşağıdaki sınırlar zorunludur (Graphify / statik analizle sıfır döngü doğrulanır):

1. **Sıfır döngüsel bağımlılık:** `backend/src/` altında hiçbir dosya grubu birbirini döngüsel (`A → B → A`) import edemez.
2. **Bağımsız olay yolu (`iot/iotEventBus.ts`):** `ioTEventBus` sıfır iç bağımlılıklı modüldedir. Olay dinleyici motorlar (`theftDetectionService`, `unauthorizedFlowDetector`, `commandQueueService`) `mqttClient.ts` içinden değil, uygulama açılışında `index.ts` üzerinden başlatılır.
3. **Veritabanı katmanı sunum/Socket.io katmanını bilemez:** `db/` altındaki dosyalar `socket/socketServer.ts` import etmez. Canlı yayın gerekiyorsa sıfır-bağımlılıklı `events/tenantBroadcastBus.ts` (`emitTenantBroadcast`) kullanılır; `socketServer.ts` yüklendiğinde yayıncıyı kaydeder.
4. **Admin ↔ Tenant DB sınırı:** `db/admin/` dosyaları `db/tenant/` veya `tenantDb.ts` import etmez. Tüm kiracılar arasında paylaşılan global durumlar (örn. e-İrsaliye entegratör devre kesicisi) `compliance/` veya ilgili paylaşımlı katmanda tutulur (`compliance/integratorCircuitBreaker.ts`).
5. **Ham `pool.query` yasağı:** Kiracı tablolarında yalnızca `withTenant()` kullanılır; pre-auth istisnaları `scripts/checks/check-no-raw-pool-query.mjs` allowlist'ine gerekçesiyle kaydedilir.

### 2.3 Backend Test ve Yardımcı Klasörleri

| Klasör | Amaç | Çalıştırma |
| ------ | ---- | ---------- |
| `backend/unit/` | DB/Redis/ağ gerektirmeyen saf birim testler (`src/` alt yapısını aynalar, `*.test.ts`) | `npm --prefix backend test` |
| `backend/test/` | Gerçek Postgres/Redis/EMQX ile çalışan entegrasyon testleri (`test_<kod>_*.ts`, `e2e/`, `helpers/`) | `npx tsx test/<dosya>.ts` |
| `backend/tools/` | Geliştiricinin elle çalıştırdığı tek seferlik test/yayın araçları (`mqtt-publish-test.mjs`) | `node backend/tools/...` |

---

## 3. Frontend Dosyalama Düzeni (`frontend/`)

### 3.1 Kaynak Klasörleri (`frontend/src/`)

| Klasör | Sorumluluk | Alt Klasörler |
| ------ | ---------- | ------------- |
| `App.tsx`, `main.tsx`, `index.css` | Uygulama girişi, rota ağacı, global stil ve ErrorBoundary | Kök dosyaları |
| `pages/` | Rota bazlı ekranlar — kökte dağınık sayfa dosyası bırakılmaz | `auth/` (giriş & parola akışları + testleri) · `customer/` (yönetici paneli) · `developer/` (süper admin paneli) · `santiye/` (saha operatör paneli) · `system/` (`WelcomeScreen`, `ForbiddenPage`, `NotFoundPage`) |
| `components/` | Birden çok sayfada paylaşılan bileşenler — kökte dağınık bileşen bırakılmaz | `ui/` (ortak primitifler: `Modal`, `ConfirmDialog`, `form`, `EmptyState`, `ErrorState`, `ListSkeleton`, `ModuleDisabledNotice`, `Toast`) · `modals/` (iş akışı modalları ve `CalibrationWizard`) · `widgets/` (canlı göstergeler ve uyarı banner'ları) · `auth/` (`PermissionRoute` + testi) · `motion/` (`SmoothScrollProvider`) · `reactbits/` (hareket efekt bileşenleri) |
| `layouts/` | Panel çerçeveleri (`CustomerLayout`, `DeveloperLayout`) | Düz liste |
| `context/` | Ortak uygulama durumu (`AppContext.tsx`, `appContextTypes.ts`, `apiMappers.ts`) | `slices/` (alan başına bir durum/aksiyon dosyası, `slices/fleet/`) |
| `hooks/` | React Query sunucu durumu ve yetki kancaları (`use*.ts`) | Düz liste |
| `types/` | Alan bazlı TypeScript arayüzleri (`company`, `devices`, `fleet`, `fuel`, `monitoring`, `reports`, `index`) | Düz liste |
| `utils/` | Saf yardımcılar (`api`, `permissions`, `validation`, `format`, `sentry`, `socket`, `gsap`, `excelExporter`, `errorMessages`, `alertSound`) ve birim testleri (`*.test.ts`) | Düz liste |
| `i18n/` | `react-i18next` kurulumu ve Türkçe sözlük (`locales/tr.json`) | `locales/` |
| `mock/` | Başlangıç/duman testi örnek firma verisi (`index.ts`) | Tek dosya |
| `test/` | Vitest + RTL kurulum dosyası (`setup.ts`) | Tek dosya |

### 3.2 Frontend Bağımlılık ve Yapı Kuralları

1. **Döngüsüz tip importları:** `utils/` ve `components/` altındaki dosyalar `context/AppContext.tsx`'i değil, yalnızca tip gerekiyorsa `context/appContextTypes.ts` veya `types/` altındaki dosyaları import eder.
2. **Büyük ekranları bölme:** Bir ekran ~400+ satıra ulaştığında kendi alt klasörüne ayrılır (`pages/customer/transactions/`, `pages/customer/reports/`, `pages/customer/crossSite/`, `pages/customer/meterReadings/`, `pages/customer/notifications/`).
3. **E2E testleri:** Playwright testleri `frontend/e2e/` altında `*.spec.ts` olarak tutulur; birim/bileşen testleri ise ilgili kaynak dosyanın yanında `*.test.ts(x)` olarak yaşar.

---

## 4. Dokümanlar (`docs/`), Betikler (`scripts/`) ve Firmware (`firmware/`)

- **`docs/`:**
  - Kök `docs/*.md`: Ana rehberler (`PROJE-REHBERI.md`, `DOSYALAMA-SISTEMI.md`, `SOZLUK.md`, `HARDWARE_INTEGRATION_GUIDE.md`, `OPERATOR_EL_KITABI.md`, `SAHA_KURULUM.md`, `TEST_PLAN.md`, `OBSERVABILITY.md`, `ALERTING.md`, `SECRETS.md`, vb.).
  - `docs/runbooks/`: Olay müdahale kılavuzları (kategori başına bir dosya: `api`, `backup`, `database`, `field`, `infrastructure`, `monitoring`).
  - `docs/operator/` ve `docs/saha-kurulum/`: İlgili rehberlerin mesaj kataloğu, HTML formları, SVG şemaları ve üretilen PDF çıktıları.
  - `docs/chaos-reports/`, `docs/deploy-drills/`, `docs/restore-drills/`: Tarihli (`YYYY-MM-DD.md`) tatbikat kayıtları.
  - `docs/arsiv/`: Tarihsel analiz ve eski taslaklar (güncel kaynak değildir).
- **`scripts/`:**
  - `checks/`: CI statik güvenlik/hijyen denetimleri (`check-*.mjs`).
  - `tests/`: Belge↔kod ve altyapı sözleşme testleri (`test-<kod>.mjs`).
  - `backup/`, `monitoring/`, `load-test/`, `e2e/`, `lib/`: İlgili otomasyon ve ortak betik yardımcıları.
  - Kök `scripts/*.mjs` / `*.sh`: Dağıtım, geri alma, duman testi ve belge üreticileri (`generate-*.mjs`).
- **`firmware/`:** ESP-IDF standardı — `main/` (uygulama döngüsü, UI, OTA, offline, saat), `components/yt_*` (donanım/çekirdek bileşenleri), `test/{host,qemu}` (host birim + QEMU entegrasyon testleri).

---

## 5. Yeni Dosya Nereye Açılır? (Hızlı Karar Tablosu)

| Ne ekliyorsun? | Nereye koymalısın? | Ek kontrol |
| -------------- | ------------------ | ---------- |
| Yeni REST API ucu | `backend/src/routes/<alan>/<ad>Routes.ts` + `schemas/<ad>Schema.ts` | `routes.ts`'e bağla, `moduleGate.ts` ve `moduleGate.test.ts` güncelle |
| Yeni tenant DB sorgusu | `backend/src/db/tenant/<alan>/<ad>.ts` | `tenantDb.ts`'ten re-export et; yeni tablo varsa `schema.sql` RLS + `retentionCatalog.ts` |
| Yeni admin/çapraz-kiracı DB sorgusu | `backend/src/db/admin/<ad>.ts` | `adminDb.ts`'ten re-export et (`tenantDb` import etme) |
| Yeni saf hesap motoru | `backend/src/fuel/` veya `backend/src/fleet/` + `backend/unit/<alan>/<ad>.test.ts` | `backend/vitest.config.ts` → `ENGINE_FILES` (%90 eşik) |
| Yeni saf yardımcı / olay köprüsü | `backend/src/utils/` veya `backend/src/events/` + `backend/unit/...` | `backend/vitest.config.ts` → `OTHER_UNIT_FILES` |
| Yeni iş servisi | `backend/src/services/<ad>Service.ts` | Döngü oluşturmamasına dikkat et |
| Yeni zamanlanmış iş | `backend/src/jobs/<alan>Jobs.ts` | `backend/src/jobs/index.ts`'e kaydet |
| Yeni panel sayfası | `frontend/src/pages/{auth,customer,developer,santiye,system}/<Ad>Page.tsx` | `App.tsx` rotasına bağla |
| Yeni paylaşımlı React bileşeni | `frontend/src/components/{ui,modals,widgets,auth}/<Ad>.tsx` | Sabit Türkçe metin koyma (`i18n/locales/tr.json`) |
| Yeni React kancası | `frontend/src/hooks/use<Ad>.ts` | — |
| Yeni olay müdahale rehberi | `docs/runbooks/<kategori>.md` | `docs/ALERTING.md` tablosuna bağla |

---

## 6. İsimlendirme ve Repo Hijyen Kuralları

- **Dosya adları:**
  - Backend TypeScript modülleri: `camelCase.ts` (`dispenseSessions.ts`, `integratorCircuitBreaker.ts`).
  - React bileşen/sayfa/layout dosyaları: `PascalCase.tsx` (`LoginPage.tsx`, `TankGauge.tsx`); kanca ve yardımcılar `camelCase.ts` (`useAlarms.ts`, `permissions.ts`).
  - Betikler: `kebab-case.mjs` / `.sh` (`check-rls-coverage.mjs`, `zero-downtime-deploy.sh`).
  - Ana dokümanlar: `UPPER_SNAKE_CASE.md` veya `UPPER-KEBAB.md`; runbook'lar `kebab-case.md`; tatbikat raporları `YYYY-MM-DD.md`.
  - Test dosyaları: birim testler `*.test.ts(x)`, Playwright E2E `*.spec.ts`, backend entegrasyon `test_<kod>_<kısa_ad>.ts`.
- **Repoya ASLA commit edilmeyen dosyalar (`.gitignore`):**
  - Gerçek ortam/sır dosyaları (`.env`, `backend/.env`, `frontend/.env`, `*ota*.pem`)
  - Derleme/bağımlılık/test çıktıları (`node_modules/`, `dist/`, `coverage/`, `playwright-report/`, `test-results/`)
  - Yerel dışa aktarmalar ve araç önbellekleri (`frontend/*.xlsx`, `graphify-out/*` önbellek/yedek/yerel durum dosyaları, `.agents/`) — `graphify-out/` altında yalnızca paylaşılabilir `graph.html`, `GRAPH_REPORT.md`, `graph.json` ve `manifest.json` takip edilir (`.gitattributes` ile PR diff'inde katlanır)
