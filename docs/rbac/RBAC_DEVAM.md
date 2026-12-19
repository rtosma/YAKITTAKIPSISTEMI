# İzin Tabanlı Yetki (RBAC) Geçişi — Devam Notları

> Bu dosya, işi başka bir bilgisayarda / yeni bir Claude Code oturumunda kaldığı yerden
> sürdürmek için yazıldı. Yeni oturumda ilk mesaj olarak şunu yazmak yeterli:
> **"docs/rbac/RBAC_DEVAM.md dosyasını oku, kaldığımız yerden devam edelim."**
> Repo kökündeki `CLAUDE.md` her oturuma otomatik yüklenir; proje kuralları, ortam tuzakları ve
> entegrasyon testi tarifi oradadır. Bu dosya yalnızca bu geçişe özgü durumu tutar.
>
> Son güncelleme: 2026-12-18 · Dal: `feat/permission-rbac` · Son kod commit'i: `8873fe8`

---

## 0. Yeni oturum: İLK YAPILACAKLAR

1. Bu dosyayı oku. §1 (çalışma kuralı) ve §5 (kalan işler) en önemli bölümler.
2. `git checkout feat/permission-rbac && git pull --ff-only`, sonra PR'ın durumuna bak:
   `gh pr list --head feat/permission-rbac --state all`.
3. PR açılmadıysa §5.1'den devam et. Birleştiyse §5.2 (graphify kaldırma) ve §5.3 (Adım 9) sırada.

---

## 1. ÇALIŞMA KURALI

Kullanıcının açık talebi (aynen): *"sen herhangi bir kod değişikliği yapma bana ne yapmam
gerektiğini tek tek anlat. neyi neden yaptığımı vs detaylı anlat. hem bu sisteme geçelim hemde
daha detaylı öğreneyim"*

- **Kodu kullanıcı yazar.** Claude her adımı "ne + neden" ile anlatır, dosya/satır gösterir, kodu
  sohbette verir; kullanıcının dosyalarını **düzenlemez**.
- İstisnalar: "direkt ver" → kod sohbette tam verilir; "sen hallet / sen değiştir" → Claude o işi yapar.
  **Bu izin o işle sınırlıdır.**
- Önerilen kodu önce kendi geçici kopyanda dene (`git archive HEAD ... | tar x -C <scratchpad>`,
  `node_modules`'u sembolik bağla): `tsc` + testler geçmeden kullanıcıya verme. Bu oturumda verilen
  her FE adımı böyle doğrulandı ve kullanıcının hatalarını bulmayı kolaylaştırdı.
- Kullanıcı "bitti / commitledim" dediğinde Claude **kontrol eder**: `git show --stat HEAD`, diff
  incelemesi, `git status` (untracked yeni dosya kaldı mı? `git add -u` yeni dosyaları ALMAZ), lint,
  testler, `authz:check`. Sorun varsa söyler, sonra bir sonraki adımı anlatır.
- Kullanıcının sık yaptığı hata: yeni kodu mevcut kodun **yanına** değil **yerine** yazmak (FE-4'te
  401 dinleyicisini ve AUTH-204 yorumunu sildi). Diff'te silinen satırlara özellikle bak.
- Editörün otomatik import'u `from 'src/...'` üretebiliyor: `tsc` geçer, Vite/Vitest çözemez. Göreli yol olmalı.
- Her adımın sonunda **commit mesajı** önerilir: Türkçe, `tip(kapsam): açıklama`.
  **Commit ve PR metinlerinde Claude/AI atıf satırı YOK** (kullanıcı kararı, 2026-12-15; CLAUDE.md'de de yazılı).
- Kullanıcı değişiklikleri **Postman / tarayıcıda** da görmek istiyor; uygun adımlarda elle kontrol adımı ver.
- Commit'e **`docs/admin-panel/`** ve **`.vscode/`** girmemeli. `git add -u` ya da dosya dosya `git add`.
- Davranış DEĞİŞTİREN işler ayrı commit'lerde yapılır ve mesajda "DAVRANIŞ DEĞİŞİKLİĞİ" yazar.
- Kullanıcı iki bilgisayarda çalışıyor: her commit'ten sonra `git push`, işe başlamadan `git pull --ff-only`.
- Kaynak kodu regex ile okuyan araçlar var (`generate-project-guide.mjs`, `scripts/tests/test-*.mjs`).
  **Bir mekanizmayı değiştirmeden önce okuyucularını grep'le.**

---

## 2. Bu geçişe özgü ortam notları

Genel tarif (Docker, entegrasyon testi, Redis portu, 429 sıfırlama) `CLAUDE.md`'de. Ek olarak:

- **Seed kullanıcıları** (parola `123456`): `admin` (SA), `camsa` (CO), `gebze-santiye` / `silivri-santiye` (SM), `pompa-op-01` (PO).
- **Redis portu bilgisayara göre değişir.** Kullanıcı farklı okul bilgisayarlarında çalışıyor (k2m05s02, k2m07s01,
  k2m09s01 …). Bazılarında sistemde ayrı bir `redis-server` servisi 6379'u tutuyor (2026-12-18, k2m07s01) →
  `docker-compose.override.yml` `127.0.0.1:6380:6379`, testlere `REDIS_PORT=6380`. Kontrol: `ss -ltnp | grep 6379`.
  Override dosyası yalnız yerel; her bilgisayarda yeniden oluşturulur.
- `node_modules` bilgisayara göre eski kalabilir (main yeni paket getirince `tsc` "Cannot find module 'gsap'" der):
  `npm ci` hem `backend/` hem `frontend/` içinde.
- `make up` hata verip yarıda kalırsa (`make ps`'te `Created`/`Restarting` konteynerler) backend açılışta
  `getaddrinfo EAI_AGAIN postgres` ile döner; nedeni genelde postgres'in kapalı olması ya da port çakışması.
- **TOTP zorunluluğunu denemek:** `TOTP_ENFORCED=true docker compose up -d backend`; bitince mutlaka
  `docker compose up -d backend`.
- **Yol haritası PDF'i** (Adım 9 için): repo DIŞINA çıkar —
  `git show origin/feat/admin-panel:docs/admin-panel/ADMIN_PANEL_YOL_HARITASI.pdf > ~/Desktop/ADMIN_PANEL_YOL_HARITASI.pdf`
- `gh` CLI ikinci bilgisayarda giriş yapmış durumda; ilk bilgisayarda değildi (`gh auth login`).
- Rate limiter düzeltmesi (`skipSuccessfulRequests` / mesaj) kullanıcı tarafından **ertelendi**.

---

## 3. Mimari — şu an kodda ne var

| Dosya | Görev |
|---|---|
| `backend/src/auth/permissions.ts` | İzin kataloğu (**132 izin**) + Türkçe `PERMISSION_LABELS`. Son bölüm "Arayüz panelleri": `companyPanel.access` (hiçbir uç istemez, yalnızca `/panel` kapısı). |
| `backend/src/auth/roles.ts` | `ROLE_DEFINITIONS`: `label`, `scope`, `requires2fa` (kalıtımsız), `inherits`, `permissions`. |
| `backend/src/auth/resolvePermissions.ts` | `permissionsOf`, `hasPermission`, `isPlatformRole`, `requiresTwoFactor`, `permissionListOf`. Bilinmeyen rol → izin yok. |
| `backend/src/auth/requirePermission.ts`, `authzMeta.ts` | Middleware (401/403) ve WeakMap etiketi (yalnızca izin türü). |
| `backend/src/middleware/authMiddleware.ts` | `authenticateJWT`. `/auth/me` hem parola-değiştirme hem lisans kapısından muaf (FE-4). |
| `backend/src/routes/auth/authRoutes.ts` | Login yanıtında `user.permissions`; `GET /auth/me` → `{ user, permissions }`. |
| `backend/src/privacy/piiPolicy.ts`, `backend/src/reports/*` | `pii.viewFull`, `reports.viewPii`; `ReportDefinition.permission` + `canAccessReport`. |
| `backend/scripts/authzSnapshot.ts` + `authz-snapshot.json` | **336 kayıt = 309 uç + 27 `"REPORT <id>"`**. `npm run authz:check` (CI'da). |
| `backend/scripts/authOnlyRoutes.ts` | JWT'li ama izinsiz 30 uç (SELF, TENANT_INFO, REVIEW). |
| `frontend/src/utils/permissions.ts` | **Rol listesi yok.** `permissionGranted`, `PANELS` (ADMIN=`companies.view`, COMPANY=`companyPanel.access`, SITE=`fuel.dispense`), `homePathFor(izinler)`. |
| `frontend/src/hooks/usePermissions.ts` | `{ can(izin), canEnter(panel) }`. |
| `frontend/src/components/auth/PermissionRoute.tsx` | Rota koruması: oturum → doğrulama bekleniyor mu (`isSessionVerified`) → zorunlu parola → izin. |
| `frontend/src/context/slices/useSession.ts` | Login panel iznini login yanıtından kontrol eder. Açılışta kayıtlı oturum `GET /auth/me` ile tazelenir; **herhangi bir hata → çıkış** (FE-4). `UNAUTHORIZED_EVENT` dinleyicisi ayrı effect. |
| `frontend/src/context/slices/useInitialLoad.ts` | Her veri çağrısı kendi ucunun izniyle; `isSessionVerified` olmadan başlamaz. |
| `frontend/src/utils/permissions.test.ts` | `FE_PERMISSION_ENDPOINTS`: FE'nin sorduğu her izin ↔ ucun snapshot rol kümesi. Yeni `can()` → buraya satır. |

FE kaynağında rol adıyla verilen yetki kararı **yok** (denetim:
`grep -rnE "role ?(===|!==)|\.includes\((currentUser\.)?role" frontend/src --include='*.ts' --include='*.tsx' | grep -v "\.test\."` → boş).
Kalan rol kullanımları yalnız gösterim: `useSession.ts`'teki `|| 'COMPANY_OWNER'` / `|| 'SITE_MANAGER'` varsayılanları.

### Gizli kontrol türleri
- **A — platform kimliği:** `isPlatformRole` ✅
- **B — veri kapsamı** (`siteScopeFor`): yetki değil, olduğu gibi kalır.
- **C — iş kuralı/iş akışı** (çift onay, alarm eskalasyonu): olduğu gibi kalır.
- **D — gizli izin:** backend'de ve frontend'de **kalmadı**.

---

## 4. Yapılanlar

`main..feat/permission-rbac` (ilk-ebeveyn zinciri, eskiden yeniye):

| Commit | İçerik |
|---|---|
| 34e64a6, 75990fd | Adım 1 — izin kataloğu, roller, kalıtım çözümleyici + birim testleri |
| 56f4032 | Adım 2 — yetki matrisi snapshot'ı |
| a057328 | Adım 3 — `requirePermission` |
| 91f3ad5, d044b0b | Adım 4 — admin uçları |
| 7fc16ae | Adım 5 — korumasız uç denetimi + CI |
| 8321333 | `scope` / `isPlatformRole` |
| 70549f9, 1d722e6 | FE sözleşme testi snapshot'tan; login ve `/auth/me` izin listesi döner |
| fa7ff31 … dd4e5c1 | Adım 8 — tüm müşteri uçları |
| 9a0929f | **Davranış:** saha onayı `leave.approveSite`; CO da verebilir |
| d4811a7, 64fb2ce | Rehber snapshot'tan; `authorizeRoles` silindi |
| 749939e | D1 — `users.manageSessions` |
| ce51a58, 5b7f81b, b562b5b, ed6d254 | D2–D5 — PII izinleri, rapor izinleri, `requires2fa` |
| 2719e3f, 085bdfe | `origin/main` birleştirmesi + şoför performans uçları izne |
| 6cae106, 1ca44b7 | FE-1 — `companyPanel.access`, `PANELS`, `homePathFor`, `can`, `PermissionRoute` |
| 6f4c098 | FE-2 — tüm rol karşılaştırmaları izne (davranış aynı) |
| d9bf520 | FE-3 — `ROLE_GROUPS`, `ACTIONS`, `roleAllowed`, `homePathForRole`, `RoleRoute` silindi |
| 552b7c7 | **FE-4 (davranış):** açılışta `/auth/me`, hata → yeniden giriş; `/auth/me` parola kapısından muaf |
| 8873fe8 | **FE-5 (hata düzeltmesi):** zorunlu parola sonrası `homePathFor` (PO artık /403 almıyor) |
| 62d44ea | `CLAUDE.md` (taslak `docs/rbac/CLAUDE_TASLAK.md` güncellenip köke alındı) |

**Son doğrulama (8873fe8 / 62d44ea):** backend lint temiz, vitest 268/268, `authz:check` ✅ 336 kayıt;
FE `tsc` temiz, FE vitest 167/167. Entegrasyon (Docker yığınına karşı): auth204 12/12 (yeni 3b: geçici
parolayla `/auth/me`), auth207 15/15, auth208 11/11, bill1701 15/15.
**Tarayıcıda elle kontrol** (FE-4: izni silinmiş oturum F5'te düzelir / offline F5 → çıkış / geçici
parolada F5 çıkışa düşürmez; FE-5: PO parola değiştirince `/santiye-panel`) — kullanıcı sonucu henüz bildirmedi.

### Dal durumu
- Her şey push edildi. `origin/main`'de bu dalda olmayan 1 commit var: `cd81db1` (yeni logo; 13 FE dosyası,
  `DeveloperLayout.tsx` iki tarafta da değişti ama çakışmasız birleşiyor; `authorizeRoles` kullanan yeni kod yok).
- `feat/admin-panel` (`874b98a` geliştirici panelini kaldırır, `5124ecd` PDF): origin'de, main'e birleşmemiş,
  **bu dala birleştirilmeyecek** — kendi PR'ıyla main'e gitmeli (11 çakışma beklenir, çoğu main'in arayüz yenilemesiyle).

### Alınmış kararlar (tekrar sorma)
- D4: alan bazlı rapor izinleri `<alan>Reports.view`; snapshot rapor erişimini de tutar.
- D5: bilinmeyen rol için 2FA zorunlu değil; `requires2fa` zorunlu alan, kalıtım yok.
- K1: `companyPanel.access` (CO) eklendi. K2: `ACTIONS` kalktı, `can('izin.adı')`.
- K3: açılışta `/auth/me`; **hangi sebeple olursa olsun** hata → çıkış ve yeniden giriş (ağ hatası ve 5xx dahil).
- K4: `ForcedPasswordChangePage` → `homePathFor`. K5: CLAUDE.md düzeltilip köke alındı, bu dalda.
- Commit/PR metinlerinde atıf satırı yok.

---

## 5. KALAN İŞLER (sırayla)

### 5.1 PR → main
1. Kullanıcıdan tarayıcı kontrolünün sonucunu al (§4).
2. `git fetch && git merge origin/main` (bugün yalnız `cd81db1`); `git grep -n authorizeRoles -- backend/src`
   boş olmalı; yeni uç varsa izne taşı ve `authz:snapshot`. Standart doğrulama listesi (§6) + push.
3. PR: `gh pr create --base main --head feat/permission-rbac`. Açıklama: ne değişti (mekanizma: rol listesi → izin +
   kalıtım), **davranış değişiklikleri listesi** (9a0929f saha onayı, 552b7c7 `/auth/me` + yeniden giriş, 8873fe8 PO
   yönlendirmesi), nasıl doğrulandı (snapshot byte byte aynı kaldı; testler), gözden geçirenin bakacağı yerler
   (`roles.ts`, `authz-snapshot.json` diff'i). Atıf satırı YOK. CI'ın (`authz:check` adımı dahil) yeşil olmasını bekle.
4. PR açıldığında CLAUDE.md'deki "Süren işler" maddesini güncelle (birleşince kaldır).

### 5.2 PR birleşince: graphify'ı main'den kaldır
Kullanıcı kararı: RBAC main'e girince `graphify-out/` ve graphify ile ilgili her şey main'den tamamen kaldırılır
(`.gitignore` 57–59, CLAUDE.md'deki `graphify-out/` satırı; önce `git grep -n graphify` ile okuyucuları bul). Ayrı dal/PR.

### 5.3 Adım 9 — `PLATFORM_ACCOUNTANT` (DAVRANIŞ DEĞİŞİR) — önce kullanıcıya sor (K6)
Öneri: bu PR main'e girdikten sonra **ayrı dalda**. Yol haritası (PDF Bölüm 4):
`PLATFORM_ACCOUNTANT: { scope: 'platform', requires2fa: true, permissions: ['companies.view', <faturalama görüntüleme>, <faturalama dışa aktarma>] }`,
`SUPER_ADMIN: { inherits: ['COMPANY_OWNER', 'PLATFORM_ACCOUNTANT'], … }` — SA'nın kendi listesinden devraldıkları çıkarılır.
Faturalama bugün `usage.view` / `usage.compute` (`/usage-metering`); `billing.export` henüz yok. Dokunacakları:
- `UserRole` tipini `ROLE_DEFINITIONS` anahtarlarından türet (bugün elle: `backend/src/services/tokenService.ts:18`,
  `frontend/src/context/appContextTypes.ts`).
- `scripts/generate-project-guide.mjs`'teki sabit `ROLES` (5 rol) ve `withSnapshotAccess`'in
  `access.length === ROLES.length ? 'any'` mantığı yeni rolle bozulur.
- FE: `PermissionRoute.test.tsx`'teki `EXPECTED` / `ALL_ROLES` ve `permissions.test.ts`'teki `homePathFor` tablosu
  yeni rolü içermeli. Muhasebeci `companies.view` alırsa `homePathFor` onu `/admin`'e gönderir — istenen bu mu?
- DB: `users.role VARCHAR(32)` CHECK yok; `users.tenant_id NOT NULL` → platform kullanıcısının tenant'ı? SA nasıl tutuluyor, aynı yol.
- `isPlatformRole` lisans kapısı; RLS / çapraz tenant okuma (`db/admin/*`, `withTenant.ts`).
- Kullanıcı oluşturma akışı (kim muhasebeci oluşturabilir?) — admin panelindeki "platform kullanıcıları" ekranı işi.

### 5.4 Sırası gelince kullanıcıya hatırlat
- SM, rep-718 (kalibrasyon) ve rep-719 (maliyet/bütçe) raporlarıyla veriyi görüyor; aynı verinin uçları
  `calibration.view` / `budgets.view` / `fuelCosts.view` istiyor ve bunlar CO'da. Bilinçli mi, sızıntı mı?
- `users.role` için DB `CHECK` kısıtı (`schema.sql:1043`, bugün yok).

### 5.5 Bloklamayan işler (çoğu davranış değişikliği → her biri ayrı commit)
- 13 REVIEW ucu + DRIVER erişimi (`authOnlyRoutes.ts` REVIEW kategorisi).
- 69 test dosyasındaki sabit `localhost:5000` → `process.env.API_URL || …` (toplu).
- `docs/TEST_PLAN.md`'deki `authorizeRoles` / `RoleRoute` geçişleri **bilerek** bırakıldı (geçmiş denetim kaydı).
- Rate limiter düzeltmesi; Newman ile Postman koleksiyonunu CI'da koşma; Postman "Yetki Matrisi" sonucu hiç bildirilmedi.
- `feat/admin-panel`'in kendi PR'ı.
- `FleetComplianceWidget` duman testinde `act(...)` uyarısı veriyor (zararsız; FE-2'den beri widget testte görünür).

---

## 6. Standart doğrulama listesi (her commit öncesi)

```bash
cd backend
npm run lint && npm run typecheck:unit && npx vitest run    # 268+
npm run authz:check                                         # 336 kayıt + korumasız uç denetimi
cd ..
node scripts/generate-project-guide.mjs --check
node scripts/tests/test-doc1203.mjs
node scripts/tests/test-comp606.mjs                         # piiPolicy fonksiyon adları regex'i
node scripts/checks/check-no-raw-pool-query.mjs
cd frontend && npx tsc --noEmit -p . && VITE_API_BASE_URL=/api/v1 npx vitest run   # 167+
cd .. && make rebuild-backend && make rebuild-frontend      # sonra ilgili entegrasyon testi (CLAUDE.md tarifi)
```
