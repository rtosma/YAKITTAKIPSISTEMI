# 🔧 Yakıt Takip Sistemi (YAKITTAKIPSISTEMI)

Akıllı şantiye yakıt yönetim ve izleme sistemi. ESP32 IoT donanımları ile entegre, multi-tenant SaaS mimarisi.

## 📁 Proje Yapısı

```
YAKITTAKIPSISTEMI/
├── backend/                 # Node.js / Express API
│   ├── src/
│   │   ├── bootstrap.ts     # Giriş noktası → index.ts (middleware, rotalar, sunucu)
│   │   ├── routes/          # Uç noktalar — alan klasörleri (auth, devices, fleet, fuel, despatch, …)
│   │   │   └── routes.ts    #   alan yönlendiricilerini sırayla bağlar; burada uç TANIMLANMAZ
│   │   ├── db/
│   │   │   ├── tenant/      # Kiracı verisi (RLS, withTenant) — alan modülleri; giriş: tenantDb.ts
│   │   │   ├── admin/       # Çapraz-kiracı (SUPER_ADMIN) sorgular; giriş: adminDb.ts
│   │   │   └── schema.sql   # Veritabanı şeması
│   │   ├── services/        # İş kuralları
│   │   ├── jobs/            # Zamanlanmış arka plan işleri
│   │   ├── iot/             # MQTT, olay yolu (iotEventBus), komut kuyruğu, LoRaWAN çözücüler
│   │   ├── reports/         # Rapor çatısı ve tanımları
│   │   ├── schemas/         # Zod istek doğrulama şemaları
│   │   └── middleware/ …    # Auth, tenant, HMAC, hata; events/, compliance/, notifications/, observability/, utils/ …
│   ├── test/                # Entegrasyon testleri (gerçek PostgreSQL/Redis/EMQX)
│   ├── unit/                # Birim testleri (vitest)
│   └── tools/               # Elle çalıştırılan yardımcılar
│
├── frontend/                # Vite + React SPA
│   ├── src/
│   │   ├── pages/           # Ekranlar (auth, customer, developer, santiye, system)
│   │   ├── components/      # Ortak bileşenler (ui, modals, widgets, auth, motion, reactbits)
│   │   ├── context/         # Ortak durum: AppContext + slices/ (alan başına bir dosya)
│   │   ├── hooks/           # Sunucu verisi ve yetki kancaları
│   │   ├── layouts/         # Sayfa düzenleri (Customer, Developer)
│   │   ├── types/           # Tipler (alan başına bir dosya)
│   │   └── utils/           # API istemcisi, biçimleme, yetki matrisi
│   └── e2e/                 # Playwright testleri
│
├── firmware/                # ESP32 pompa ünitesi (ESP-IDF) — bkz. firmware/README.md
├── hardware/                # Eski Arduino prototipi (tarihsel)
├── scripts/
│   ├── checks/              # CI güvenlik/tutarlılık denetimleri (check-*.mjs)
│   ├── tests/               # Belge↔kod sözleşme testleri (test-*.mjs)
│   ├── backup/ …            # monitoring/, load-test/, e2e/, lib/
│   └── *.sh, *.mjs          # Dağıtım, geri alma, belge üretimi
├── deploy/, docker/, nginx/ # Ortam ve sunucu yapılandırması
├── docs/                    # Belgeler (docs/arsiv = tarihsel)
├── docker-compose.yml       # Tüm servisleri orkestre eder
├── .env.example             # Ortam değişkenleri şablonu
└── README.md
```

## 🚀 Hızlı Başlangıç

### Docker Compose ile (Önerilen)

```bash
# 1. Ortam değişkenlerini konfigüre et: .env'i oluştur ve __CHANGE_ME__ yer tutucularını rastgele sırlarla doldur
#    (yer tutucular backend tarafından REDDEDİLİR; ayrıntı: docs/PROJE-REHBERI.md §7.1)
cp .env.example .env
while grep -qE '__CHANGE_ME_RUN_openssl_rand_-hex_[0-9]+__' .env; do
  n=$(grep -oE -m1 'hex_[0-9]+__' .env | head -1 | tr -dc 0-9)
  sed -i "0,/__CHANGE_ME_RUN_openssl_rand_-hex_${n}__/s//$(openssl rand -hex "$n")/" .env
done

# 2. Tüm servisleri başlat (PostgreSQL + Backend + Frontend)
docker compose up --build

# 3. Erişim
# Frontend:  http://localhost:3000
# Backend:   http://localhost:5000/api/v1/health
# PostgreSQL: localhost:5432
```

### Geliştirme (Manuel)

```bash
# Backend
cd backend
npm install
cp .env.example .env
npm run dev          # http://localhost:5000

# Frontend (ayrı terminalde)
cd frontend
npm install
cp .env.example .env
npm run dev          # http://localhost:3000
```

## 🏗️ Teknoloji Yığını

| Katman     | Teknoloji                                         |
| ---------- | ------------------------------------------------- |
| Frontend   | React 19, Vite, Tailwind CSS v4, Recharts, Motion |
| Backend    | Node.js 20, Express, TypeScript, Zod              |
| Veritabanı | PostgreSQL 16 (RLS + Multi-Tenant)                |
| Auth       | Argon2id + JWT (Access + Refresh Token Rotation)  |
| IoT        | ESP32, HMAC-SHA256 Hardware Auth, MQTT             |
| Deploy     | Docker, Docker Compose, Nginx                     |

## 📚 Belgeler

| Belge | Açıklama |
| ----- | -------- |
| [docs/PROJE-REHBERI.md](docs/PROJE-REHBERI.md) | **Buradan başlayın** — ekip çalışma rehberi: modül haritası, mimari ve kararların gerekçeleri, Mermaid diyagramları, ortam kurulumu (30 dk), rol matrisi, rapor kataloğu, şema, test stratejisi, riskler |
| [docs/DOSYALAMA-SISTEMI.md](docs/DOSYALAMA-SISTEMI.md) | Dosyalama ve klasör sistemi: tüm dizinlerin sorumlulukları, katman/bağımlılık kuralları, yeni dosya karar tablosu ve isimlendirme standartları |
| [docs/BIRIM_TEST.md](docs/BIRIM_TEST.md) | Birim test altyapısı: vitest, coverage eşikleri (hesap motorları %90), ortak test fabrikaları |
| [docs/E2E_TEST.md](docs/E2E_TEST.md) | Uçtan uca testler: izole Postgres+Redis+EMQX+backend (API zinciri) + Playwright ile 3 panelin kritik akışları (`--browser`), paralel/deterministik, CI + nightly |
| [docs/AYLIK_YONETIM_RAPORU.md](docs/AYLIK_YONETIM_RAPORU.md) | AI destekli aylık yönetim raporu: ölçülen veri / model yorumu ayrımı, çapraz doğrulama, otomatik e-posta |
| [docs/SUNUM-REHBERI.md](docs/SUNUM-REHBERI.md) | Sunum rehberi: 15 slayt + konuşma metni, asansör konuşması, SSS, canlı demo senaryosu (`node scripts/demo-provasi.mjs`) |
| [docs/SOZLUK.md](docs/SOZLUK.md) | Terim sözlüğü (~65 terim, Türkçe–İngilizce karşılıklar ve projede kullanıldığı yer) |
| [docs/HARDWARE_INTEGRATION_GUIDE.md](docs/HARDWARE_INTEGRATION_GUIDE.md) | Pano üreticileri için donanım entegrasyon rehberi (HMAC imza şeması, MQTT topic/LWT, LoRaWAN binary payload formatı, kalibrasyon/fail-open/offline-sync protokolleri) |
| [docs/SECRETS.md](docs/SECRETS.md) | Ortam değişkenleri ve sır yönetimi |
| `/api-docs` (backend ayaktayken) | Swagger UI — tüm REST endpoint'lerinin interaktif dokümantasyonu |
