# İzin Tabanlı Yetki (RBAC) Geçişi — Devam Notları

> Bu dosya, işi başka bir bilgisayarda / yeni bir Claude Code oturumunda kaldığı yerden
> sürdürmek için yazıldı. Yeni oturumda ilk mesaj olarak şunu yazmak yeterli:
> **"docs/rbac/RBAC_DEVAM.md dosyasını oku, kaldığımız yerden devam edelim."**
>
> Son güncelleme: 2026-12-13 · Dal: `feat/permission-rbac` · Son kod commit'i: `085bdfe`

---

## 0. Yeni oturum: İLK YAPILACAKLAR (sırayla)

1. Bu dosyayı baştan sona oku. §1 (çalışma kuralı) ve §5 (bekleyen kararlar) en önemli bölümler.
2. Ortamı hazırla ve doğrula (§2). Kullanıcı yeni bilgisayarda; dal orada eski olabilir.
3. **Kullanıcıya §5'teki bekleyen kararları sor (K1–K5).** Kendi başına karar verme: her biri için
   önerini ve gerekçesini kısaca sun, kullanıcı seçsin. K5, CLAUDE.md taslağının incelenmesidir.
4. Kararlara göre §6'daki **FE-1**'i adım adım anlat (kodu kullanıcı yazar).

---

## 1. ÇALIŞMA KURALI (en önemli bölüm)

Kullanıcının açık talebi (aynen): *"sen herhangi bir kod değişikliği yapma bana ne yapmam
gerektiğini tek tek anlat. neyi neden yaptığımı vs detaylı anlat. hem bu sisteme geçelim hemde
daha detaylı öğreneyim"*

- **Kodu kullanıcı yazar.** Claude her adımı "ne + neden" ile anlatır, dosya/satır gösterir, kodu
  sohbette verir; kullanıcının dosyalarını **düzenlemez**.
- İstisnalar: kullanıcı "direkt ver" derse kod sohbette tam verilir; "sen hallet / sen değiştir" derse
  Claude o işi yapar. **Bu izin o işle sınırlıdır.** (Örnek: `main` birleştirmesi `2719e3f` + `085bdfe`
  kullanıcının "merge işini sen hallet" demesiyle Claude tarafından yapıldı; sonraki FE işi yine kullanıcıda.)
- Kullanıcı "bitti / commitledim" dediğinde Claude **kontrol eder**: `git show --stat HEAD`, diff
  incelemesi, lint, testler, `authz:check`. Sorun varsa söyler, sonra bir sonraki adımı anlatır.
- Her adımın sonunda **commit mesajı** önerilir: Türkçe, `refactor(auth): …` / `feat(auth): …` biçimi,
  sonunda `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` satırı (kullanıcı bazen unutuyor;
  hatırlat ama push edilmiş commit'i bunun için yeniden yazdırma).
- Kullanıcı değişiklikleri **Postman** ile de görmek istiyor; uygun adımlarda Postman adımı ver
  (mümkünse "önce" ve "sonra" ölçümü).
- Commit'e **`docs/admin-panel/` klasörü girmemeli**. `git add -u` ya da dosya dosya `git add` önerilir.
  (`docs/rbac/` ise commit'lenebilir.)
- Davranış DEĞİŞTİREN işler (erişim genişler/daralır, yönlendirme değişir) ayrı commit'lerde yapılır ve
  kullanıcıya açıkça "bu davranış değişikliği" denir. Şimdiye kadarki tek bilinçli değişiklik: `9a0929f`
  (saha onayı).
- Kullanıcı iki bilgisayarda çalışıyor: her commit'ten sonra `git push`, işe başlamadan `git pull --ff-only`.
- Kaynak kodu regex ile okuyan araçlar var (FE sözleşme testi, `generate-project-guide.mjs`,
  `scripts/tests/test-*.mjs`). **Bir mekanizmayı değiştirmeden önce okuyucularını grep'le.**
- Bir test "sonuç vermiyorsa" çökmüştür; çıktıyı filtresiz incele (bkz. §2).

---

## 2. Ortam kurulumu ve yerel tuzaklar

```bash
git checkout feat/permission-rbac && git pull --ff-only
cd backend && npm ci && cd ../frontend && npm ci && cd ..   # main yeni paketler getirdi (gsap, lenis, unzipper override)
make up        # .env'leri oluşturur (make env), imajları derler, db-init şemayı uygular, servisleri başlatır
make ps        # hepsi healthy mi?
```

- **Node:** CI ve `backend/Dockerfile` Node 20 kullanır. Node 20 de 24 de çalışır; `npm` bulunamazsa nvm ile kur.
- **db-init:** `schema.sql`'i her seferinde uygular (yalnız eklemeli, idempotent); seed'i yalnızca boş
  veritabanında çalıştırır. `make up` mevcut veriyi silmez. `main`'in şoför performans tabloları
  (`driver_monthly_scores`, `idle_events`, `driver_vehicle_assignments`) böyle oluşur.
- **API adresi:** `http://localhost:3000/api/v1` (frontend nginx üzerinden). Backend'in 5000 portu dışarı açık değil.
- **Redis host'a kapalı** → `ioredis` kullanan entegrasyon testleri ya `MaxRetriesPerRequestError` ile düşer ya da
  **sonsuza dek bekler (terminal donar)**. Çözüm (yalnızca yerel, commit'lenmez) — repo köküne
  `docker-compose.override.yml`:
  ```yaml
  # Yalnızca bu bilgisayar için: entegrasyon testleri host'tan Redis'e bağlanabilsin.
  # Redis'te parola yok → yalnızca 127.0.0.1'e açılır.
  services:
    redis:
      ports:
        - "127.0.0.1:6379:6379"
  ```
  ```bash
  echo "docker-compose.override.yml" >> .git/info/exclude
  docker compose up -d redis
  ```
- **Entegrasyon testi komutu** (backend/ içinden):
  ```bash
  API_URL=http://localhost:3000/api/v1 timeout 300 node --env-file=.env --import tsx test/test_x.ts 2>&1 | grep -E "SONUÇ|FAIL|beklenmeyen hata"
  ```
  - `--env-file=.env` şart: DB parolası `make env` ile rastgele üretildi (testlerin varsayılanı `postgres/postgres`).
  - `timeout 300` koy (Redis/servis erişilemezse test bitmez). `grep`'e `beklenmeyen hata` ekle (çöken test `SONUÇ` yazmaz).
  - **69 test dosyası `localhost:5000`'i sabit yazmış.** Geçici kopya ile koştur:
    ```bash
    sed 's#localhost:5000#localhost:3000#' test/test_x.ts > test/_tmp_x.ts && timeout 300 node --env-file=.env --import tsx test/_tmp_x.ts 2>&1 | grep -E "SONUÇ|FAIL|beklenmeyen hata"; rm -f test/_tmp_x.ts
    ```
    (Eski notlardaki `npx tsx --eval "$(sed …)"` yöntemi `../src` import'ları ve `process.cwd()` okuması olan
    dosyalarda ÇALIŞMAZ.)
  - **Giriş limiti (429):** 15 dk'da IP başına 10 deneme, başarılı girişler de sayılır. Redis açıksa testler
    sayacı kendileri temizler; değilse her testten önce:
    `docker exec yakittakip_redis sh -c "redis-cli --scan --pattern 'rl:auth-login:*' | xargs -r redis-cli DEL"`
  - **SMTP:** `test_rep705_*` ve `test_rep724_*` için `SMTP_HOST=localhost SMTP_PORT=2525 SMTP_FROM=ci-test@yakittakip.local`
    ver (testler 2525'te sahte SMTP açar; yerel `.env`'de `SMTP_HOST` boş).
  - Rapor testleri döngüsü:
    ```bash
    for t in test/test_rep703_report_framework.ts test/test_rep7{11..23}_*.ts; do
      echo "== $t"; API_URL=http://localhost:3000/api/v1 timeout 300 node --env-file=.env --import tsx "$t" 2>&1 | grep -E "SONUÇ|FAIL|beklenmeyen hata"
    done
    ```
- **`frontend/src/utils/sentry.test.ts` yerelde düşer** (`frontend/.env`: `VITE_API_BASE_URL=http://localhost:5000/api/v1`).
  `VITE_API_BASE_URL=/api/v1 npx vitest run src/utils/sentry.test.ts` ile geçer. Önceden var, dokunulmadı.
- **TOTP zorunluluğunu denemek:** `TOTP_ENFORCED=true docker compose up -d backend`; bitince mutlaka
  `docker compose up -d backend` (yoksa CO girişleri 2FA kurulumu ister).
- **Seed kullanıcıları** (parola `123456`): `admin` (SA), `camsa` (CO), `gebze-santiye` / `silivri-santiye` (SM), `pompa-op-01` (PO).
- **Yol haritası PDF'i** (Adım 9 için): repo DIŞINA çıkar —
  `git show origin/feat/admin-panel:docs/admin-panel/ADMIN_PANEL_YOL_HARITASI.pdf > ~/Desktop/ADMIN_PANEL_YOL_HARITASI.pdf`
- **`gh` CLI** ilk bilgisayarda giriş yapılmamıştı (HTTP 401). PR için `gh auth login`.
- Rate limiter düzeltmesi (`skipSuccessfulRequests` / mesaj) kullanıcı tarafından **ertelendi**.

---

## 3. Mimari — şu an kodda ne var

| Dosya | Görev |
|---|---|
| `backend/src/auth/permissions.ts` | İzin kataloğu (`PERMISSIONS`, **131 izin**) + Türkçe `PERMISSION_LABELS`. Biçim `kaynak.eylem`. Okuma/yazma ayrı izin. Diziye eklenen izin etiketsizse derleme hatası. |
| `backend/src/auth/roles.ts` | `ROLE_DEFINITIONS` (`satisfies Record<UserRole, AppRoleDef>`). Her rol: `label`, `scope: 'platform' \| 'tenant'`, **`requires2fa: boolean` (zorunlu alan, kalıtımla GEÇMEZ)**, `inherits`, `permissions`. |
| `backend/src/auth/resolvePermissions.ts` | `resolveRoles`, `permissionsOf`, `hasPermission(role, perm)`, `isPlatformRole`, **`requiresTwoFactor(role)`** (bilinmeyen rol → false), `permissionListOf`. Bilinmeyen rol → izin yok (fail-closed). |
| `backend/src/auth/requirePermission.ts`, `authzMeta.ts` | Express middleware (401/403) ve WeakMap etiketi (yalnızca izin türü). |
| `backend/src/middleware/authMiddleware.ts` | `authenticateJWT`. `authorizeRoles` **yok** (silindi). |
| `backend/src/routes/auth/authRoutes.ts` | Login yanıtında `user.permissions`; `GET /auth/me` → `{ user, permissions }`. 2FA zorunluluğu `requiresTwoFactor(role) && config.TOTP_ENFORCED`. |
| `backend/src/routes/shared/accessRules.ts` | Yalnızca `siteScopeFor` (B türü veri kapsamı). |
| `backend/src/privacy/piiPolicy.ts` | `canViewFullPii(role)` → `pii.viewFull` (SM). Fonksiyon adları/imzaları regex testine bağlı, DEĞİŞTİRME. |
| `backend/src/reports/*` | `ReportDefinition.permission` (her rapor bir izin), `piiViewPermission` (`reports.viewPii`, CO). **`reportRegistry.canAccessReport(def, role)`** tek kapı: `GET /reports/:id`, `/export`, katalog, zamanlama (`reportScheduleService`). `listAllReports()`. |
| `backend/scripts/authzSnapshot.ts` + `authz-snapshot.json` | **336 kayıt = 309 uç + 27 `"REPORT <id>"` satırı** (etkin rol kümeleri). `npm run authz:snapshot` yazar, `npm run authz:check` karşılaştırır (CI). |
| `backend/scripts/authOnlyRoutes.ts` | JWT'li ama izinsiz 30 uç, gerekçesiyle (SELF, TENANT_INFO, REVIEW). |
| `scripts/generate-project-guide.mjs` | Rol matrisi VE rapor rolleri snapshot'tan (regex yok). Rapor rolleri `ROLES` sırasıyla gösterilir. |
| `frontend/src/utils/permissions.ts` | **Hâlâ rol tabanlı:** `ROLE_GROUPS`, `ACTIONS`, `roleAllowed`, `homePathForRole` + `permissionGranted` + `Permission` tipi (backend'den `import type`). FE adımı bunu değiştirecek. |
| `frontend/src/hooks/usePermissions.ts` | `{ role, can(action), canAccess(group), hasPermission(p) }`. |
| `frontend/src/components/auth/RoleRoute.tsx` | Rota koruması (`main` bu dosyayı `components/` → `components/auth/` taşıdı). |
| `frontend/src/context/slices/useSession.ts` | `CurrentUser.permissions` login yanıtından saklanıyor; `main`'in eklediği panel giriş kontrolü `ROLE_GROUPS` + `roleAllowed` kullanıyor. |

### Rol merdiveni ve kurallar
- `DRIVER` · `PUMP_OPERATOR` → `SITE_MANAGER` → `COMPANY_OWNER` → `SUPER_ADMIN` (kalıtım). `SUPER_ADMIN`
  `scope: 'platform'`, 10 platform iznini kendisi listeler, gerisini CO'dan devralır.
- **Kural:** her izin, onu kullanabilen **en alt** role verilir; her rol yalnızca ebeveyninin üstüne EKLEDİKLERİNİ listeler.
- 2FA zorunlu: SA ve CO (`requires2fa: true`, ikisi de kendisi yazar). Birim testi: her `platform` rolü `requires2fa: true` olmalı.
- Unit test değişmezi: hiçbir tenant rolü platform rolünden kalıtım alamaz.

### Gizli kontrol türleri (sınıflandırma)
- **A — platform kimliği** (lisans kapısı): `isPlatformRole` ✅
- **B — veri kapsamı** (`siteScopeFor`, `req.user.role === 'SITE_MANAGER' ? siteName : …`): yetki değil, **olduğu gibi kalır**.
- **C — iş kuralı/iş akışı** (çift onayda "onaylardan biri CO/SA mı?", alarm eskalasyon rolleri): **olduğu gibi kalır**.
- **D — gizli izin** (handler/serviste/FE'de rol listesiyle yetki): **izne taşınır.** Backend'de kalmadı; FE'de 12 yer var (§6).

---

## 4. Yapılanlar

`main..feat/permission-rbac` (ilk-ebeveyn zinciri, eskiden yeniye):

| Commit | İçerik |
|---|---|
| 34e64a6, 75990fd | Adım 1a/1b — izin kataloğu, roller, kalıtım çözümleyici + birim testleri |
| 56f4032 | Adım 2 — yetki matrisi snapshot'ı |
| a057328 | Adım 3 — `requirePermission` + testler |
| 91f3ad5, d044b0b | Adım 4/4c — admin uçları izin tabanlı |
| 7fc16ae | Adım 5 — korumasız uç denetimi + CI adımı |
| 8321333 | `scope` / `isPlatformRole` |
| 70549f9 | FE sözleşme testi snapshot'tan okur |
| 1d722e6 | Adım 7 — login ve `/auth/me` izin listesi döner, FE saklar |
| fa7ff31 … dd4e5c1 | Adım 8 — filo, yakıt, cihaz, e-irsaliye, operasyon, izleme, raporlar + platform uçları |
| 9a0929f | **Davranış değişikliği (bilinçli):** saha onayı `leave.approveSite`; COMPANY_OWNER da saha onayı verebilir |
| d4811a7 | Proje rehberi rol matrisi snapshot'tan; HR-1801 testi bu karara uyarlandı |
| 64fb2ce | `authorizeRoles` tamamen silindi; `AuthzMeta` yalnızca izin türü |
| 749939e | D1 — oturum yönetimi `users.manageSessions` |
| b9e9926 | Devam notları (bu dosyanın ilk hâli) |
| 4bc90ea | `vitest.config.ts`'teki tekrar eden satır → `src/auth/roles.ts` |
| ce51a58 | D2+D3 — `pii.viewFull` (SM), `reports.viewPii` (CO); `FULL_PII_ROLES`, `PII_ROLES` kaldırıldı |
| 5b7f81b | D4a — rapor erişimi tek kapıda (`canAccessReport`); snapshot'a 27 `REPORT` satırı ("önce" fotoğrafı) |
| b562b5b | D4b — `allowedRoles` → `permission`: `dispenseReports.view` (PO), `operationsReports.view` + `financeReports.view` (SM), `auditReports.view` (CO), rep-724 → mevcut `managementReports.view`. `authz:check` değişmedi. |
| ed6d254 | D5 — zorunlu 2FA rol özelliği (`requires2fa`, `requiresTwoFactor`); `REQUIRED_2FA_ROLES` kaldırıldı |
| 2719e3f | **`origin/main` (`5e0fb9a`) bu dala birleştirildi.** Sayfalar/arayüz main'den, yetki yapısı bu daldan. Tek başına derlenmez. |
| 085bdfe | Birleştirme uyarlaması — `/drivers/performance/*` 8 uç: `driverPerformance.view` + `.manage` (SM), `.compute` + `.configure` (CO). Snapshot'a yalnızca 8 uç eklendi, eski 328 kayıt aynı. |

**Son doğrulama (085bdfe):** backend lint + `typecheck:unit` temiz, vitest 268/268, `authz:check` ✅ 336 kayıt,
generate-project-guide `--check` OK, test-doc1203 17/17, test-doc1205 10/10, test-comp606 11/11, test-test1006 13/13,
10 `scripts/checks/*` OK, FE `tsc` temiz, FE vitest 134/135 (yalnızca bilinen `sentry.test.ts`), FE permissions.test 16/16.
Entegrasyon: rep703 + rep711…723 hepsi yeşil, rep705 10/10 ve rep724 21/21 (SMTP ile), fleet1403 9/9,
auth207 15/15, comp606_kvkk 39/39; şoför performans HTTP duman testi 12/12.

### Dal durumu
- Her şey **push edildi** (`origin/feat/permission-rbac` = `085bdfe` + bu not commit'i).
- `main` → bu dal: **birleşik** (main'in tamamı dalda). Bu dal → `main`: **HENÜZ DEĞİL** (PR açılmadı).
  PR, FE adımı ve not/CLAUDE.md işlerinden sonra açılacak.
- `feat/admin-panel` (`874b98a` geliştirici panelini kaldırır, `5124ecd` yol haritası PDF'ini ekler): origin'de,
  main'e birleşmemiş. **Bu dala birleştirilmeyecek** — kendi PR'ıyla main'e gitmeli (PDF commit'i yüzünden de).
  Birleştirme simülasyonu: 11 çakışma, neredeyse hepsi main'in arayüz yenilemesiyle (geliştirici paneli sayfaları
  modify/delete, `WelcomeScreen.tsx`, `tr.json`); bizimle yalnızca `useSession.ts`'te küçük bir bölüm.
- **Dal temizliği (2026-12-14, kullanıcı onayıyla):** main'e tamamen birleşmiş 38 uzak dal silindi (hiçbir commit
  kaybolmadı; hepsi main geçmişinde, birleşmiş PR sayfalarından "Restore branch" ile geri alınabilir). Uzakta kalanlar:
  `main`, `feat/permission-rbac`, `feat/admin-panel`, `claude/markdown-dosyasi-ilerleme-1do1h2` (main'e birleşmemiş,
  18 Ağustos tarihli tek commit: DOC-1203 roadmap v2.2 + `scripts/roadmap/` betikleri — kullanıcı "bırak" dedi).
  Diğer bilgisayarda bayat uzak dal referanslarını temizlemek için: `git fetch --prune`.

### Alınmış kararlar (tekrar sorma)
- D4: alan bazlı rapor izinleri (Seçenek A), adlar `<alan>Reports.view` (katalogdaki `managementReports`/`anomalyReports` gibi iki parçalı).
- D4: snapshot rapor erişimini de tutar; iki commit ("önce ölç, sonra değiştir").
- D5: bilinmeyen rol için 2FA zorunlu DEĞİL (bugünkü davranış); `requires2fa` zorunlu alan; kalıtım yok.
- Birleştirme: önce plan bitsin dendi, sonra FE'den önce main birleştirildi (kullanıcı kararı).
- `docker-compose.override.yml` yalnız yerel (Redis 127.0.0.1:6379), `.git/info/exclude` ile hariç.

---

## 5. BEKLEYEN KARARLAR — yeni oturum kullanıcıya SORSUN

Her birini önerin ve gerekçesiyle sun; kullanıcı "önerilerine göre" diyebilir.

**K1 — Firma paneli (`/panel`) için yeni izin `companyPanel.access` (COMPANY_OWNER) eklensin mi?**
Öneri: **evet.** `/panel`'e bugün yalnızca SA ve CO giriyor (SM şantiye panelini kullanıyor; bu bir ürün kararı).
Mevcut izinlerin hiçbiri bu anlamı taşımıyor (`sites.manage` gibi bir uç iznine bağlamak yanlış bağ kurar).
Ayrı izinle ileride SM'ye firma panelini açmak `roles.ts`'te tek satır olur. Hiçbir uç bu izni istemez → `authz:check` değişmez.

**K2 — Frontend'deki `ACTIONS` katmanı kalksın, bileşenler doğrudan `can('fuel.dispense')` gibi izin adıyla mı sorsun?**
Öneri: **evet.** İzin adları anlamlı ve backend'deki `requirePermission` ile aynı; `Permission` tipi yazım hatasını
derlemede yakalar. `ACTIONS`'ın 9 anahtarından yalnızca 3'ü kullanılıyor. "FE ile backend aynı erişimi veriyor mu?"
kontrolü testte kalır: testte bir tablo (izin → gate ettiği uçlar) tutulur, her iznin rol kümesi snapshot'la karşılaştırılır.

**K3 — Eski oturumlar (localStorage'daki `YAKIT_CURRENT_USER`'da `permissions` yok) ne olsun?**
FE izin tabanlı olunca bu kullanıcılar her şeyi gizli görür ve /403 alır.
- **a) Öneri:** uygulama açılırken (oturum varsa) `GET /auth/me` çağrılır, `permissions` (ve rol/şantiye) tazelenir.
  Kazanç: `roles.ts`'te izin değişince açık oturumlar da F5'te güncellenir. 401 → mevcut `UNAUTHORIZED_EVENT` akışı çıkış yapar.
- b) `permissions` alanı olmayan oturum doğrudan kapatılır, kullanıcı tekrar giriş yapar.
Bu bir davranış değişikliği → ayrı commit (FE-4).

**K4 — Bulunan hata: `ForcedPasswordChangePage.tsx:25` ve `:56` kendi yönlendirme mantığına sahip; PUMP_OPERATOR zorunlu
parola değişikliğinden sonra `/panel`'e gidiyor ve 403 alıyor (`homePathForRole` onu `/santiye-panel`'e gönderir).
Ayrı bir commit'te (FE-5) `homePathFor(permissions)` ile düzeltilsin mi?**
Öneri: **evet** (davranış değişikliği/hata düzeltmesi, ayrı commit).

**K5 — CLAUDE.md taslağı.** Başka bir oturum repo kökünde bir `CLAUDE.md` hazırladı (ilk bilgisayarda untracked).
Kullanıcı incelemeden yeni oturumlara otomatik yüklenmesin diye **`docs/rbac/CLAUDE_TASLAK.md`** olarak taşındı
(bu adla Claude Code otomatik yüklemez; içerik birebir aynı). Kullanıcıyla birlikte incele. Claude'un ilk bakışta gördükleri:
- "Snapshot" maddesi yalnızca uçlardan bahsediyor; artık 27 `"REPORT <id>"` satırı da var.
- Entegrasyon testi komutu (`cd backend && npx tsx test/...`) Docker yığınına karşı eksik: `--env-file=.env`, `API_URL`,
  sabit 5000 için geçici kopya, `timeout` gerekir (bkz. §2). "Ortam tuzakları"na Redis'in host'a kapalı olması eklenmeli.
- "Yetki" bölümüne: 2FA bir rol özelliği (`requires2fa`, izin değil, kalıtımsız); rapor erişimi `ReportDefinition.permission` + `canAccessReport`.
- FE adımı bitince "Frontend" bölümüne: yetki kararları `currentUser.permissions`'tan verilir, rol karşılaştırması yapılmaz.
- "Süren işler" maddesi bu dosyaya işaret ediyor (iyi); PR birleşince kaldırılmalı.
Karar seçenekleri: (a) düzelterek repo köküne `CLAUDE.md` olarak taşı ve bu dalda ayrı commit'le (PR ile main'e gider),
(b) main'e ayrı küçük bir PR ile gönder, (c) şimdilik bekle. Öneri: (a) ya da (b) — kullanıcı seçsin.

**K6 (sırası gelince sor) — Adım 9 (`PLATFORM_ACCOUNTANT`) ayrı dalda mı yapılsın?**
Öneri: bu PR main'e girdikten sonra ayrı dalda. Bu PR "mekanizma değişti, davranış aynı" diye incelenebilsin;
Adım 9 ise davranış değiştiriyor ve ürün kararları istiyor.

Daha sonra karar verilecekler (şimdi sorma, sırası gelince hatırlat):
- SM, rep-718 (kalibrasyon geçmişi) ve rep-719 (maliyet/bütçe) raporlarıyla veriyi görüyor; aynı verinin uçları
  `calibration.view` / `budgets.view` / `fuelCosts.view` istiyor ve bunlar CO'da. Bilinçli mi, sızıntı mı?
- Bilinmeyen rolü baştan imkânsız kılmak: `UserRole` tipini `ROLE_DEFINITIONS`'tan türetmek (Adım 9) ve/veya
  `users.role` için DB `CHECK` kısıtı (`schema.sql:1043`, bugün yok).

---

## 6. KALAN İŞLER (sırayla)

### FE — Frontend rol matrisi → izin tabanlı (K1–K4 onaylanırsa bu tasarım)

**İlke:** FE "göster mi / girebilir mi" kararını `currentUser.permissions`'tan verir. Rol yalnızca gösterim için kalır.
Uygulama kodu backend'den yalnızca `import type` yapar; backend çalışma zamanı kodunu yalnızca testler import eder.

**Panel → izin:**

| Panel | Bugün (ROLE_GROUPS) | İzin | Not |
|---|---|---|---|
| `/admin` | ADMIN = SA | `companies.view` | panel `GET /companies` ile açılıyor; mevcut test de bu uca bağlıyor |
| `/panel` | PANEL = SA, CO | `companyPanel.access` (YENİ, CO) | K1 |
| `/santiye-panel` | SITE_PANEL = SA, CO, SM, PO | `fuel.dispense` | mevcut test `POST /dispense`'e bağlıyor |

`homePathFor(permissions)`: `companies.view` → `/admin`; değilse `companyPanel.access` → `/panel`; değilse
`fuel.dispense` → `/santiye-panel`; değilse `/`. (SA→/admin, CO→/panel, SM ve PO→/santiye-panel, DRIVER→/ — bugünkü
`homePathForRole` ile aynı.)

**Yeni API (öneri):** `utils/permissions.ts` → `PANELS` (`as const satisfies Record<string, Permission>`),
`permissionGranted`, `homePathFor`; `usePermissions()` → `{ can(p: Permission), canEnter(panel) }`;
`components/auth/PermissionRoute.tsx` (`need: Permission`; `isAuthenticated` ve `mustChangePassword` kontrolleri RoleRoute'taki gibi).

**Taşınacak yerler** (hepsinin rol kümesi, karşılık gelen iznin rol kümesiyle snapshot'a göre birebir aynı — doğrulandı):

| Yer | Bugün | İzin |
|---|---|---|
| `App.tsx:114, 129, 172` | `<RoleRoute allow={ROLE_GROUPS.X}>` | `PermissionRoute` + panel izni |
| `layouts/DeveloperLayout.tsx:57` | `roleAllowed(role, ROLE_GROUPS.ADMIN)` | `companies.view` |
| `context/slices/useSession.ts:4, 113, 140, 175` | login `allowedRoles` + `roleAllowed` | `requiredPermission` + `data.user.permissions` (login yanıtında var); `PANELS.COMPANY` / `PANELS.SITE` |
| `pages/system/ForbiddenPage.tsx:13` | `homePathForRole(role)` | `homePathFor(permissions)` |
| `pages/santiye/SiteOperatorPanel.tsx:58-59` | `can('DISPENSE_FUEL')` | `can('fuel.dispense')` |
| `components/modals/TenantDetailModal.tsx:37-39` | `can('TOGGLE_COMPANY_MODULE')`, `can('SET_COMPANY_LICENSE')` | `can('companies.update')` (ikisi de `PATCH /companies/:id`) |
| `context/slices/useInitialLoad.ts:70` | SA → `fetchCompanies` + `fetchHardwareDevices` | ayrı ayrı: `companies.view` (`GET /companies`), `devices.viewAll` (`GET /devices`) |
| `context/slices/useInitialLoad.ts:78` | SA,CO,SM → `fetchRfidDenylist` | `rfidCards.view` |
| `context/slices/useInitialLoad.ts:84` | SA,CO → `fetchTenantHardwareDevices` + `fetchDeviceClaimCodes` | `hardwareDevices.view`, `hardwareDevices.claim` |
| `context/slices/useInitialLoad.ts:90` | SA,CO,SM → `fetchFuelQuotas` + `fetchCrossSiteSettlementSummary` | `quotas.view`, `operationsReports.view` (rep-715-mahsup) |
| `components/widgets/QuotaExhaustedAlerts.tsx:24` | SA,CO,SM | `quotas.view` |
| `components/widgets/FleetComplianceWidget.tsx:12` | SA,CO,SM (`GET /fleet/compliance/dashboard`) | `compliance.view` |
| `components/widgets/RfidUnmatchedAlerts.tsx:29` | SA,CO,SM (araç/şoföre RFID atar) | `rfidCards.manage` |
| `pages/customer/MeterReadingsPage.tsx:119` | `canRemind` SA,CO | `meters.remind` (`POST /meter-readings/missing/remind`) |
| `pages/customer/transactions/useDespatchRowDetail.ts:5, 31` | `DESPATCH_STATUS_VIEW_ROLES` | `despatch.view` |
| Yorumlar: `pages/santiye/useSiteMeterEntry.ts:9`, `pages/customer/ReportsPage.tsx:36` | `ROLE_GROUPS.PANEL`'den bahsediyor | yeni ada göre güncelle |

Dokunulmayacaklar: `useSession.ts:159, 195`'teki `|| 'COMPANY_OWNER'` / `|| 'SITE_MANAGER'` rol varsayılanları
(yalnız gösterim; izinler sunucudan geliyor), `appContextTypes.ts`'teki `UserRole` tipi (Adım 9'da türetilecek).
`ForcedPasswordChangePage.tsx:25, 56` FE-5'te (K4).

**Testler:**
- `utils/permissions.test.ts` yeniden yazılır: backend'den `ROLE_DEFINITIONS` ve `hasPermission` import edilir
  (`'../../../backend/src/auth/roles'`, `'../../../backend/src/auth/resolvePermissions'`) →
  `rolesWith(p) = Object.keys(ROLE_DEFINITIONS).filter(r => hasPermission(r, p)).sort()`.
  - FE'nin kullandığı her izin için tablo (izin → gate ettiği uçlar) → `rolesWith(p)` = snapshot'taki rol kümesi.
  - Paneller: ADMIN ↔ `GET /companies`, SITE ↔ `POST /dispense`, COMPANY → `['COMPANY_OWNER', 'SUPER_ADMIN']` (davranış kilidi).
  - `homePathFor`: her rol için ana sayfanın panel izni o rolde var (403 döngüsü yok); `permissionListOf` kullanılabilir.
  - `permissionGranted` testleri kalır.
  - Ayrı kopyada doğrulandı: FE vitest backend çözümleyicisini çalışma anında import edebiliyor; FE `tsc` 0 hata.
- `components/auth/RoleRoute.test.tsx` → `PermissionRoute.test.tsx` (ROLE_GROUPS yerine izinler).
- `context/AppContext.test.tsx` (main'den): sahte login yanıtlarında `permissions` yok (satır 82, 121, 155) →
  login izinle kontrol edilince bu sahte yanıtlara `permissions` eklenmeli (CO: `companyPanel.access` içermeli;
  SM yanıtı içermemeli — "SM yönetici paneline giremez" testi korunur).

**Commit planı** (backend'deki sıra: yeniyi ekle → kullananları taşı → eskiyi sil):
1. **FE-1 Altyapı** — backend: `companyPanel.access` (katalog + etiket + CO). FE: `PANELS`, `homePathFor`, `can`/`canEnter`,
   `PermissionRoute` + testleri. Eski yapı yerinde; davranış değişmez.
2. **FE-2 Geçiş** — yukarıdaki tablo + `AppContext.test` sahte yanıtları. Davranış değişmez.
3. **FE-3 Temizlik** — `ROLE_GROUPS`, `ACTIONS`, `roleAllowed`, `homePathForRole`, `RoleRoute` (+ testi) silinir; yorumlar güncellenir.
   İsteğe bağlı: FE kaynağında rol karşılaştırması kalmadığını denetleyen küçük bir test.
4. **FE-4 (davranış)** — eski oturum (K3).
5. **FE-5 (davranış / hata düzeltmesi)** — `ForcedPasswordChangePage` → `homePathFor` (K4).

Her FE commit'inden sonra: FE `tsc`, FE vitest (sentry hariç), backend `authz:check`, `make rebuild-frontend`
(+ backend değiştiyse `make rebuild-backend`), Postman/tarayıcıda: CO `/panel`'e girer, SM `/panel` → 403 ve şantiye
girişi çalışır, PO şantiye paneli + pompa butonu, SA `/admin`.

### Sonra
- Bu dosyanın son güncellemesi + CLAUDE.md (K5).
- **PR → main** (`gh auth login` gerekir). PR açıklaması sonu: `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
  PR'dan önce `main` yeniden ilerlemişse tekrar birleştir; yeni uçlar `authorizeRoles` kullanıyorsa izne taşı
  (`git grep authorizeRoles origin/main -- backend/src` ile kontrol et).
- **Adım 9 — `PLATFORM_ACCOUNTANT`** (DAVRANIŞ DEĞİŞİR, K6). Yol haritası (PDF Bölüm 4):
  `PLATFORM_ACCOUNTANT: { scope: 'platform', requires2fa: true, permissions: ['companies.view', <faturalama görüntüleme>, <faturalama dışa aktarma>] }`,
  `SUPER_ADMIN: { inherits: ['COMPANY_OWNER', 'PLATFORM_ACCOUNTANT'], … }` — SA'nın kendi listesinden devraldıkları çıkarılır.
  Faturalama bugün `usage.view` / `usage.compute` (`/usage-metering`); `billing.export` henüz yok. Dokunacakları:
  - `UserRole` tipini `ROLE_DEFINITIONS` anahtarlarından türet (bugün elle: `backend/src/services/tokenService.ts:18`,
    `frontend/src/context/appContextTypes.ts`).
  - `scripts/generate-project-guide.mjs`'teki sabit `ROLES` listesi (5 rol) ve `withSnapshotAccess`'in
    `access.length === ROLES.length ? 'any'` mantığı yeni rolle bozulur.
  - DB: `users.role VARCHAR(32)` CHECK yok; `users.tenant_id NOT NULL` → platform kullanıcısının tenant'ı? SUPER_ADMIN nasıl tutuluyor, aynı yol.
  - `isPlatformRole` lisans kapısı: muhasebeci firmaların lisans durumundan etkilenmemeli.
  - RLS / çapraz tenant okuma (`db/admin/*`, `withTenant.ts`) muhasebecinin uçlarında çalışıyor mu?
  - Snapshot ve FE testleri yeni rol sütunuyla güncellenir (beklenen diff yalnızca muhasebecinin eklendiği satırlar).
  - FE: `companies.view` alacağı için `/admin`'e girebilir — istenen bu mu? (geliştirici paneli `feat/admin-panel`'de kaldırılıyor.)
  - Kullanıcı oluşturma akışı (kim muhasebeci oluşturabilir?) — admin panelindeki "platform kullanıcıları" ekranı işi.

### Bloklamayan diğer işler (çoğu davranış değişikliği → her biri ayrı commit)
- **Postman Yetki Matrisi** (`matris`, 20 kontrol) sonucu hâlâ bildirilmedi; beklenen 20/20.
  Postman yapısı: Giris, Kimlik, Yetki Matrisi (`pm.sendRequest` ile 20 kontrol), Platform Kapısı (6 istek).
- **13 REVIEW ucu + DRIVER erişimi** (`authOnlyRoutes.ts` REVIEW kategorisi): izne bağlamak davranış değişikliği.
- 69 test dosyasındaki sabit `localhost:5000` → `process.env.API_URL || …` (toplu, ayrı commit).
- `docs/TEST_PLAN.md` 421 ve 724. satırlar `authorizeRoles`'ten bahsediyor — **bilerek** bırakıldı (geçmiş denetim kaydı).
- Rate limiter düzeltmesi; Newman ile Postman koleksiyonunu CI'da koşma.
- `feat/admin-panel`'in kendi PR'ı (main ile güncellenmesi gerekiyor; 11 çakışma, bkz. §4).

---

## 7. Standart doğrulama listesi (her commit öncesi)

```bash
cd backend
npm run lint                     # tsc --noEmit (yalnız src/**; scripts/ tip kontrolü YOK)
npm run typecheck:unit
npx vitest run                   # 268+
npm run authz:check              # 336 kayıt + korumasız uç denetimi
cd ..
node scripts/generate-project-guide.mjs --check
node scripts/tests/test-doc1203.mjs
node scripts/tests/test-comp606.mjs           # piiPolicy fonksiyon adları regex'i
node scripts/checks/check-no-raw-pool-query.mjs
cd frontend && npx tsc --noEmit -p . && npx vitest run   # sentry.test.ts yerelde bilinen sebeple düşer (§2)
cd .. && make rebuild-backend    # sonra ilgili entegrasyon testi (bkz. §2)
```

Commit mesajı sonu:
```
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
