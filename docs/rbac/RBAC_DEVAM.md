# İzin Tabanlı Yetki (RBAC) Geçişi — Devam Notları

> Bu dosya, işi başka bir bilgisayarda / yeni bir Claude Code oturumunda kaldığı yerden
> sürdürmek için yazıldı. Yeni oturumda ilk mesaj olarak şunu yazmak yeterli:
> **"docs/rbac/RBAC_DEVAM.md dosyasını oku, kaldığımız yerden devam edelim."**
>
> Son güncelleme: 2026-12-12 · Dal: `feat/permission-rbac` · Son commit: `749939e`

---

## 0. Yeni oturum için ÇALIŞMA KURALI (en önemli bölüm)

Kullanıcının açık talebi (aynen): *"sen herhangi bir kod değişikliği yapma bana ne yapmam
gerektiğini tek tek anlat. neyi neden yaptığımı vs detaylı anlat. hem bu sisteme geçelim hemde
daha detaylı öğreneyim"*

- **Kodu kullanıcı yazar.** Claude her adımı "ne + neden" ile anlatır, dosya/satır gösterir, kodu
  sohbette verir; kullanıcının dosyalarını **düzenlemez**.
- İstisnalar: kullanıcı "direkt ver" derse kod sohbette tam verilir; "sen değiştir" derse (ör. yalnızca
  yorum güncellemeleri) Claude değiştirebilir. Bu izin o işle sınırlıdır.
- Kullanıcı "bitti / commitledim" dediğinde Claude **kontrol eder**: `git show --stat HEAD`, diff
  incelemesi, lint, testler, `authz:check`. Sorun varsa söyler, sonra bir sonraki adımı anlatır.
- Her adımın sonunda **commit mesajı** önerilir (Türkçe, `refactor(auth): …` / `feat(auth): …` biçimi).
- Kullanıcı değişiklikleri **Postman** ile de görmek istiyor; uygun adımlarda Postman adımı ver.
- Commit'e **`docs/admin-panel/` klasörü girmemeli** (yol haritası PDF'i, ayrı tutuluyor). `git add -u`
  ya da dosya dosya `git add` önerilir. (Bu dosya — `docs/rbac/` — ise commit'lenebilir.)
- Davranış DEĞİŞTİREN işler (erişim genişler/daralır) ayrı commit'lerde yapılır ve kullanıcıya
  açıkça "bu davranış değişikliği" denir. Şimdiye kadarki tek bilinçli değişiklik: approve-site (bkz. §3).

---

## 1. Ortam kurulumu (yeni bilgisayarda)

```bash
# Node 24 (npm bulunamazsa sebebi budur)
nvm install 24 && nvm alias default 24

make up                    # docker: postgres, redis, backend (API: http://localhost:3000/api/v1)
make ps                    # durum
make rebuild-backend       # backend kodu değişince — AKSİ HALDE entegrasyon testleri ESKİ kodu sınar
make test                  # backend + frontend testleri

cd backend && npm ci && cd ../frontend && npm ci
```

Bilinen yerel tuzaklar:

- **Giriş limiti (429 "çok fazla başarısız giriş")** — Redis'teki sayacı sil:
  `docker exec yakittakip_redis sh -c "redis-cli --scan --pattern 'rl:auth-login:*' | xargs -r redis-cli DEL"`
- **Entegrasyon testleri ve port**: bazı testler `process.env.API_URL` okur
  (`API_URL=http://localhost:3000/api/v1 npx tsx test/test_x.ts`), ama **69 test dosyası
  `localhost:5000`'i sabit yazmış**. Dosyayı değiştirmeden çalıştırmak için:
  `npx tsx --eval "$(sed 's#localhost:5000#localhost:3000#' test/test_x.ts)"` (backend/ içinden).
- `make test`'te frontend `sentry.test.ts` yerelde düşer: `frontend/.env` içindeki
  `VITE_API_BASE_URL=http://localhost:5000/api/v1` yüzünden. Önceden var olan bir durum, kullanıcı
  dokunmamayı seçti.
- Rate limiter düzeltmesi (`skipSuccessfulRequests` / mesaj) kullanıcı tarafından **ertelendi**.

---

## 2. Mimari — şu an kodda ne var

| Dosya | Görev |
|---|---|
| `backend/src/auth/permissions.ts` | İzin kataloğu (`PERMISSIONS` dizisi, ~121 izin) + Türkçe `PERMISSION_LABELS`. Biçim `kaynak.eylem` (`.view`, `.manage`, `.scan`, `.compute`, `.approve` …). Okuma/yazma ayrı izin. |
| `backend/src/auth/roles.ts` | `ROLE_DEFINITIONS` (`satisfies Record<UserRole, AppRoleDef>`). Her rol: `label`, `scope: 'platform' \| 'tenant'`, `inherits`, `permissions`. |
| `backend/src/auth/resolvePermissions.ts` | `resolveRoles` (kalıtım çözümleyici, döngü kontrolü), `permissionsOf`, `hasPermission(role, perm)`, `isPlatformRole`, `permissionListOf` (sıralı dizi). Bilinmeyen rol → izin yok (fail-closed). |
| `backend/src/auth/requirePermission.ts` | Express middleware. 401 `UNAUTHORIZED` / 403 `FORBIDDEN` "(Gerekli izin: …)". `tagAuthz` ile etiketlenir. |
| `backend/src/auth/authzMeta.ts` | WeakMap etiket kaydı. Tip artık **yalnızca** `{ kind: 'permission'; permission }` — rol listesiyle korunan uç tip seviyesinde imkânsız. |
| `backend/src/middleware/authMiddleware.ts` | `authenticateJWT` (lisans/dondurma kapısı `!isPlatformRole(role)` ile). `authorizeRoles` **silindi**. |
| `backend/src/routes/auth/authRoutes.ts` | Login yanıtı ve `GET /auth/me` → `user.permissions: permissionListOf(role)`. |
| `backend/src/routes/shared/accessRules.ts` | Kalan: `siteScopeFor` (veri kapsamı) ve `REQUIRED_2FA_ROLES` (D5'te taşınacak). |
| `backend/scripts/authzSnapshot.ts` + `authz-snapshot.json` | 301 ucun **etkin** rol kümesi (kalıtım dahil, mekanizmadan bağımsız). `npm run authz:snapshot` yazar, `npm run authz:check` karşılaştırır (CI'da da çalışır). |
| `backend/scripts/authOnlyRoutes.ts` | JWT'li ama izin kontrolü olmayan 30 uç, gerekçesiyle (SELF, TENANT_INFO, REVIEW). Listede olmayan korumasız uç → `authz:check` kırmızı. |
| `frontend/src/utils/permissions.ts` | Hâlâ **rol tabanlı** `ROLE_GROUPS` / `ACTIONS` matrisi + `permissionGranted`. `Permission` tipi backend'den import ediliyor. |
| `frontend/src/utils/permissions.test.ts` | FE matrisini `authz-snapshot.json` ile karşılaştırır (16 test). |
| `frontend/src/hooks/usePermissions.ts`, `useSession.ts` | `CurrentUser.permissions` saklanıyor, `hasPermission` hazır. |
| `scripts/generate-project-guide.mjs` | `docs/PROJE-REHBERI.md` üretilen bölümleri. Rol matrisi artık snapshot'tan (`withSnapshotAccess`). **Rapor bölümü hâlâ `allowedRoles`'ü regex ile okuyor** (bkz. D4). |

### Rol merdiveni ve kurallar
- Müşteri rolleri: `DRIVER` · `PUMP_OPERATOR` → `SITE_MANAGER` → `COMPANY_OWNER` → `SUPER_ADMIN`
  (her rol bir öncekinden kalıtım alır). `SUPER_ADMIN` `scope: 'platform'`, yalnızca 10 platform
  iznini kendisi listeler (`companies.view/create/update`, `modules.manage`, `lifecycle.manage`,
  `devices.viewAll`, `system.view`, `jobs.run`, `firmware.artifacts`, `users.resetTwoFactor`) ve
  tüm müşteri izinlerini COMPANY_OWNER'dan devralır.
- **Kural:** her izin, onu kullanabilen **en alt** role verilir; her rol yalnızca ebeveyninin
  üstüne EKLEDİKLERİNİ listeler.
- Unit test değişmezi: hiçbir tenant rolü platform rolünden kalıtım alamaz.

### Gizli kontrol türleri (sınıflandırma)
- **A — platform kimliği** (lisans kapısı vb.): `isPlatformRole`'e taşındı ✅
- **B — veri kapsamı** (`siteScopeFor`, kendi şantiyesi): yetki değil, **olduğu gibi kalır**.
- **C — iş kuralı/iş akışı** (ör. `fireRecords.ts:203`, `manualDispense.ts:176` çift onayda
  "onaylardan biri CO/SA mı?", `alarms.ts` eskalasyon rolleri): **olduğu gibi kalır**.
- **D — gizli izin** (handler/serviste rol listesiyle yetki): **taşınıyor** — kalan iş §4.

---

## 3. Yapılanlar (commit geçmişi, eskiden yeniye)

`main..feat/permission-rbac` = 21 commit. Özet:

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
| 9a0929f | **Davranış değişikliği (bilinçli):** saha onayı `leave.approveSite` iznine bağlandı, COMPANY_OWNER da saha onayı verebilir |
| d4811a7 | Proje rehberi rol matrisi snapshot'tan; HR-1801 testi bu karara uyarlandı |
| 64fb2ce | `authorizeRoles` tamamen silindi; `AuthzMeta` yalnızca izin türü |
| 749939e | D1 — oturum yönetimi `users.manageSessions` (handler içinde `hasPermission`) |

Son doğrulama (749939e): backend lint temiz, vitest 233/233, `authz:check` ✅ (301 uç, 30 istisna),
FE permissions.test 16/16, generate-project-guide `--check` OK, test-doc1203 17/17,
test_auth208_sessions 11/11.

### Dal durumu — DİKKAT
- `feat/permission-rbac` **henüz push edilmedi** (uzakta yok). Diğer bilgisayara taşımak için push gerekir.
- `feat/admin-panel` (`874b98a`, geliştirici paneli kaldırma) da **push edilmedi** ve
  `feat/permission-rbac`'in atası DEĞİL (ikisi de main'den ayrı dallandı). FE adımında çakışma beklenir:
  `appContextTypes.ts`, `useSession.ts`.
- `docs/admin-panel/ADMIN_PANEL_YOL_HARITASI.pdf` git'te **yok** (untracked). Yol haritası (Bölüm 4:
  yetki sistemi, 9 adımlı plan) bu PDF'te; diğer bilgisayara elle kopyalanmalı ya da ayrı commit'lenmeli.

---

## 4. KALAN İŞLER (sırayla)

Genel kural: D adımları **davranış değiştirmez**. `authz:check` bunlarda "değişmedi" der ama bu bir
kanıt değildir — snapshot handler/servis içini göremez. Asıl kanıt ilgili unit/entegrasyon testleridir.

**Her değişiklikten önce o mekanizmanın "okuyucularını" grep'le** (ders: kaynak kodu regex ile okuyan
araçlar — FE sözleşme testi, generate-project-guide, test-comp606.mjs — mekanizma değişince sessizce
kırılıyor; bu iki kez başımıza geldi).

### D2 + D3 — Kişisel veri (PII) görme izinleri (tek commit)

Bugün:
- `backend/src/privacy/piiPolicy.ts:14` — `FULL_PII_ROLES = ['SUPER_ADMIN','COMPANY_OWNER','SITE_MANAGER']`;
  `canViewFullPii(role)` bu listeye bakıyor. Kullananlar: `maskDriverForRole` (driverRoutes.ts:30),
  `maskPersonnelForRole` (personnelRoutes.ts:50,53).
- `backend/src/reports/definitions/rep720DriverReport.ts:63` — `PII_ROLES = ['SUPER_ADMIN','COMPANY_OWNER']`,
  `piiViewerRoles: PII_ROLES` (satır 122, 178). Okuyucu: `reports/piiMask.ts:36` `isPiiVisible`.
  Tip: `reports/reportTypes.ts:147` `piiViewerRoles?: UserRole[]` (yorum satır 79).

Önerilen tasarım:
1. `permissions.ts`: yeni izinler `pii.viewFull` ("Şoför/personel TC ve telefonunu maskesiz görüntüle")
   ve `reports.viewPii` ("Raporlardaki kişisel verileri maskesiz görüntüle") + etiketler.
2. `roles.ts`: `pii.viewFull` → **SITE_MANAGER**; `reports.viewPii` → **COMPANY_OWNER**
   (SA kalıtımla alır; etkin küme bugünküyle birebir aynı).
3. `piiPolicy.ts`: `canViewFullPii(role)` → `!!role && hasPermission(role, 'pii.viewFull')`.
   `FULL_PII_ROLES` sabiti silinir; politika yorumu "kayıt oluşturan/düzenleyen roller" yerine izne göre
   güncellenir. Fail-closed korunur (bilinmeyen rol → `permissionsOf` boş set döner).
4. `reportTypes.ts`: `piiViewerRoles?: UserRole[]` → `piiViewPermission?: Permission`;
   `piiMask.ts` `isPiiVisible`: `!!def.piiViewPermission && hasPermission(viewer.role, def.piiViewPermission)`
   (görüntüleyici yoksa yine `false`).
5. `rep720DriverReport.ts`: `PII_ROLES` silinir, iki tanımda `piiViewPermission: 'reports.viewPii'`.
6. **Testler:** `backend/unit/privacy/piiPolicy.test.ts:2,7-8` `FULL_PII_ROLES`'ü import ediyor →
   rol bazlı beklentiye çevir (her rol için `canViewFullPii` sonucu: SA/CO/SM true, PO/DRIVER/bilinmeyen/
   ''/undefined false). `test/test_comp606_kvkk.ts:157-159` yalnızca `canViewFullPii` kullanıyor, kırılmaz.
7. **TUZAK:** `scripts/tests/test-comp606.mjs:60-61` route kaynağında
   `maskDriverForRole(d, req.user!.role)` metnini ve ≥2 `maskPersonnelForRole(` çağrısını regex ile arıyor.
   Bu yüzden **fonksiyon adları ve imzaları DEĞİŞMEZ**; yalnızca içleri izne bağlanır.
8. Doğrulama: lint, vitest, `authz:check`, `node scripts/tests/test-comp606.mjs`,
   `make rebuild-backend` + `test_comp606_kvkk.ts`, REP-720 testi (`grep -l rep-720 backend/test/*`).
   Postman: SITE_MANAGER ile `GET /drivers` → TC tam; PUMP_OPERATOR → maskeli.

### D4 — Rapor tanımlarında `allowedRoles` → izin (tek commit, D'lerin en büyüğü)

Bugün `reports/reportTypes.ts:130` `allowedRoles: UserRole[]`. 14 tanım dosyası, 28 tanım:

| Rol kümesi | Raporlar |
|---|---|
| SA, CO, SM, PO | rep-711 |
| SA, CO, SM | rep-712, 713, 713-tank, 714, 714-fire-sinifi, 715, 715-mahsup, 715-red, 716, 716-tip, 717, 717-kesinti, 717-firmware, 718, 719, 719-yakit-tipi, 719-arac, 720, 720-skor, 721, 721-durum, 723, 723-tank, 724 |
| SA, CO | rep-721-bosluk, rep-722 |

Okuyucular (hepsi değişecek):
- `routes/reports/reportRoutes.ts:87` ve `:147` (GET `/reports/:id` ve `/export`, `REPORT_FORBIDDEN`)
- `reports/reportRegistry.ts:26` `listReportsForRole`
- `services/reportScheduleService.ts:127` (zamanlanmış rapor oluştururken `createdByRole`)
- **TUZAK:** `scripts/generate-project-guide.mjs` `renderReports` (~satır 120-137) `allowedRoles`'ü
  regex ile okuyup rehberdeki "Roller" sütununu üretiyor. Alan adı değişince bu bölüm boş/yanlış olur;
  `--check` kırılır. Çözüm: `withSnapshotAccess` gibi, tanımdaki izinden etkin rol kümesini hesapla
  (ör. roles.ts'i okuyamıyorsa izin adını göster) — tasarımı bu adımda kullanıcıyla netleştir.

Tasarım kararı (kullanıcıya sorulacak): her tanıma `permission: Permission` alanı.
Seçenek A (önerilen — ileride muhasebe gibi roller tek tek raporlara erişebilsin):
alan bazlı izinler, ör. `reports.dispense.view` (PO; rep-711), `reports.operations.view` (SM; stok,
mutabakat, çapraz şantiye, alarm, cihaz sağlığı, kalibrasyon, şoför, e-irsaliye, özet),
`reports.finance.view` (SM; rep-719 maliyet/bütçe, rep-724?), `reports.audit.view` (CO; 721-bosluk, 722).
Seçenek B: kademe bazlı üç izin (`reports.basic/standard/admin`) — basit ama yeni roller için kaba.
Etkin erişim bugünküyle aynı kalmalı; bunu kanıtlamak için geçici bir unit test yaz: her tanım × her
rol için eski `allowedRoles` sonucu == yeni `hasPermission` sonucu (taşıma bitince test kalıcı
"her tanımın izni katalogda var" testine dönüşebilir).
Ayrıca rapor testlerinde `REPORT_FORBIDDEN` beklentilerini grep'le (`grep -rln REPORT_FORBIDDEN backend/test`).

### D5 — Zorunlu 2FA: izin değil, rol özelliği (küçük commit)

Bugün `routes/shared/accessRules.ts:15` `REQUIRED_2FA_ROLES = new Set(['SUPER_ADMIN','COMPANY_OWNER'])`;
okuyucular `authRoutes.ts:170, 246`, `twoFactorRoutes.ts:272`.
Neden izin değil: izin "ne yapabilirsin" sorusunun cevabıdır; "girişte 2FA zorunlu mu" bir güvenlik
politikasıdır, bir yetenek değildir. İzin yapılırsa `permissionListOf` çıktısında FE'ye anlamsız bir
"izin" gider.
Tasarım: `AppRoleDef`'e `requires2fa?: boolean`; SA ve CO'da `true`. `resolvePermissions.ts`'e
`requiresTwoFactor(role)` (bilinmeyen rol → false? ya da güvenli taraf true? — kullanıcıyla karar ver;
bugünkü davranış: listede yoksa false). `REQUIRED_2FA_ROLES` silinir; `accessRules.ts`'te yalnızca
`siteScopeFor` kalır. Kalıtım YOK (2FA rol özelliği, devralınmaz — açıkça yaz).
Testler: `grep -rln "2fa\|TOTP" backend/test backend/unit`.

### FE — Frontend rol matrisi → izin tabanlı `can()` (1–2 commit)

Önce `feat/admin-panel` ile birleşmeyi düşün (çakışan dosyalar: `appContextTypes.ts`, `useSession.ts`).
- `frontend/src/utils/permissions.ts`: `ACTIONS` değerleri rol dizisi yerine `Permission`
  (ör. `MANAGE_FLEET: 'vehicles.manage'`), `ROLE_GROUPS` (PANEL / SITE_PANEL / ADMIN) panel erişimi için
  izin karşılığı belirlenmeli. `can(action)` → `permissionGranted(user.permissions, ACTIONS[action])`.
- `RoleRoute` → `PermissionRoute need="…"`; `roleAllowed` kullanımları kaldırılır.
- FE'de `'SUPER_ADMIN'` gibi sabit rol karşılaştırmaları: ~25 yer (`grep -rn "'SUPER_ADMIN'" frontend/src`),
  her biri A/B/C/D sınıflandırmasıyla değerlendirilir.
- `permissions.test.ts` snapshot'tan rol okuyor; ACTIONS izin olunca test "her ACTION'ın izni,
  karşılık gelen uçta snapshot'taki rollerle aynı sonucu veriyor" biçimine dönüşmeli.
- Eski oturum (permissions alanı olmayan localStorage) → boş liste → her şey gizli; kullanıcıyı yeniden
  girişe yönlendirme kararını ver.
- Yol haritası Adım 7'nin hedefi: "FE'deki permissions.ts kopyası silinir" — izin listesi tek kaynak backend.

### Adım 9 — İlk yeni rol: PLATFORM_ACCOUNTANT (bütün geçişin hedefi; DAVRANIŞ DEĞİŞİR)

Yol haritası (PDF Bölüm 4): `PLATFORM_ACCOUNTANT: { scope: 'platform', permissions: ['companies.view', <faturalama görüntüleme>, <faturalama dışa aktarma>] }`,
`SUPER_ADMIN: { inherits: ['COMPANY_OWNER', 'PLATFORM_ACCOUNTANT'], … }` — SA'nın kendi listesinden
devraldıkları çıkarılır. Muhasebeci modül değiştiremez, cihaz göremez; faturalama verisini görür.
Kodda bugün faturalama: `usage.view` / `usage.compute` (`/usage-metering`, companyRoutes.ts:70,90);
`billing.export` henüz yok (yol haritası 4.3, ileride).
Yapılacaklar / açık sorular:
- `UserRole` tipini `ROLE_DEFINITIONS` anahtarlarından türet (bugün elle yazılı:
  `backend/src/services/tokenService.ts:18`, `frontend/src/context/appContextTypes.ts:32`).
- DB: `users.role VARCHAR(32)` (CHECK kısıtı yok gibi — schema.sql:1043 civarı doğrula);
  `users.tenant_id NOT NULL REFERENCES companies` → platform kullanıcısı hangi tenant'ta? SUPER_ADMIN
  kullanıcılarının nasıl tutulduğuna bak, aynı yolu izle.
- `isPlatformRole` lisans kapısında zaten çalışıyor; muhasebeci firmaların lisans durumundan etkilenmemeli.
- RLS / çapraz tenant okuma (`db/admin/*`, `withTenant.ts`) muhasebecinin ihtiyaç duyduğu uçlarda çalışıyor mu?
- 2FA (D5 sonrası): platform rolü → `requires2fa: true` (yol haritası: "platform kullanıcıları için zorunlu").
- Snapshot ve testler yeni rol sütunuyla güncellenir (`authz:snapshot` — beklenen diff yalnızca muhasebecinin eklendiği uçlar).
- Kullanıcı oluşturma akışı (kim muhasebeci oluşturabilir?) — admin panelindeki "platform kullanıcıları" ekranı işi.

### Diğer bekleyenler (bu dalı bloklamaz)
- **Postman Yetki Matrisi** isteğini rebuild sonrası tekrar koş (approve-site izin listesine
  COMPANY_OWNER eklendi; beklenen 20/20). Sonucu kullanıcı henüz bildirmedi.
  Postman yapısı: klasörler Giris, Kimlik, Yetki Matrisi (`matris` — `pm.sendRequest` ile 20 kontrol),
  Platform Kapısı (6 istek). Login gövdesi için "Giris" klasöründeki çalışan isteği kopyala.
- **13 REVIEW ucu + DRIVER erişimi** (`authOnlyRoutes.ts`'te REVIEW kategorisi): DRIVER dahil herkese
  açık. İzin bağlamak = davranış değişikliği → her biri ayrı commit, snapshot güncelleme, authOnlyRoutes'tan çıkarma.
- 69 test dosyasındaki sabit `localhost:5000` → `process.env.API_URL || …` (toplu, ayrı commit).
- `docs/TEST_PLAN.md` 420 ve 716. satırlar `authorizeRoles`'ten bahsediyor — **bilerek** bırakıldı
  (geçmiş denetim kaydı).
- Rate limiter düzeltmesi, Newman ile Postman koleksiyonunu CI'da koşma.
- Dal push → PR (main'e). PR açıklaması sonunda: `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

---

## 5. Standart doğrulama listesi (her commit öncesi)

```bash
cd backend
npm run lint                     # tsc --noEmit
npx vitest run                   # 233+ test
npm run authz:check              # snapshot + korumasız uç denetimi
cd ..
node scripts/generate-project-guide.mjs --check
node scripts/tests/test-doc1203.mjs
node scripts/checks/check-no-raw-pool-query.mjs
cd frontend && npx vitest run src/utils/permissions.test.ts && npx tsc --noEmit -p .
cd .. && make rebuild-backend    # sonra ilgili entegrasyon testi (bkz. §1 port notu)
```

Commit mesajı sonu:
```
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
