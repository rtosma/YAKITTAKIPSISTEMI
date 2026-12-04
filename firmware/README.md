# ESP32 pompa kontrol ünitesi firmware'i (FW-1300)

ESP-IDF v5.3, hedef **ESP32** (4 MB flash, ör. ESP32-WROOM-32). Sunucuyla sözleşme: [`docs/HARDWARE_INTEGRATION_GUIDE.md`](../docs/HARDWARE_INTEGRATION_GUIDE.md). Ekran mesajları: [`docs/operator/device-messages.json`](../docs/operator/device-messages.json).

## Durum

| İş | Durum |
|---|---|
| FW-1301 iskelet, bölüm tablosu, CI derlemesi | ✅ bu dizin |
| FW-1308 HMAC imzalama çekirdeği | ✅ şartname vektörleriyle test edildi. NVS'te şifreli secret saklama bekliyor |
| FW-1304 akışmetre (K-faktörü, 64-bit totalizatör, debi) | ✅ çekirdek + PCNT sürücüsü (`yt_pcnt`), K-faktörü NVS'te |
| FW-1314 güç kesintisinde totalizatör ve yarım ikmal | ✅ NVS commit politikası, oturum kaydı, açılışta kurtarma, opsiyonel güç kesintisi girişi |
| İkmal oturumu durum makinesi (rehber §9) + FW-1303 yazılım kilidi | ✅ çekirdek + röle sürücüsü + acil durdurma girişi |
| FW-1313 watchdog + anormal reset bildirimi | ✅ ana döngü TWDT'ye bağlı (5 sn → panik → reset); çökme, watchdog ve düşük gerilim resetleri sunucuya alarm olarak gider. QEMU'da uçtan uca (ikmal sırasında çökme, kilitlenen döngü, olağan güç kesintisi) |
| FUEL-401 cihaz akışı (kart → yetki → heartbeat → finalize) | ✅ QEMU'da gerçek backend'e karşı uçtan uca test ediliyor |
| FW-1307 HMAC imzalı HTTPS istemcisi (CA paketiyle sertifika doğrulama) | ✅ |
| FW-1307 MQTT: komut kanalı (`FORCE_CUTOFF`, `SET_K_FACTOR`, `TIME_SYNC`), presence + LWT, IOT-305 ack, TLS | ✅ QEMU'da gerçek backend + EMQX ile uçtan uca, `mqtts://` (gömülü test CA'sı) ve sahte broker reddi; sertifika süre uyarısı sunucuda. Gerçek kartta ve herkese açık CA'lı sunucuda denenecek |
| FW-1306 WiFi istasyon + yeniden bağlanma (≤ 30 sn) | ✅ — GSM/PPPoS sonraki adım |
| FW-1312 saat: SNTP + sunucu `Date`/`serverTime` + pilli DS3231 RTC | ✅ çekirdek ve sürücü; QEMU'da taklit RTC'yle uçtan uca (ağsız doğru açılış, pil bitmiş, kayma, yanıtsız modül). Gerçek modülde ve 1 saat güç kesip denenecek |
| FW-1309 çevrimdışı kuyruk + sync-batch | ✅ QEMU'da gerçek backend ile uçtan uca (güç kesintisi dahil); %90 dolulukta ekran + buzzer uyarısı |
| FW-1310 sınırlı çevrimdışı ikmal (politika, whitelist, denylist) | ✅ QEMU'da uçtan uca; ret sebepleri Türkçe ekranda |
| FW-1316 ekran + buzzer | ✅ çekirdek, SSD1306/SH1106 ve buzzer sürücüsü. Gerçek ekranda görüntü ve güneş altında okunabilirlik testi bekliyor |
| FW-1302 RFID (PN532, I2C) | ✅ sürücü + çerçeve/UID/izleyici çekirdeği (kılavuz örnek çerçeveleriyle test). Okuyucuyla saha testi bekliyor |
| FW-1315 akışmetre arızası / müdahale | ✅ QEMU'da uçtan uca (kesme, yerel alarm, sunucuya bildirim). Kablo sökme ve pals enjeksiyonu sahada denenecek |
| FW-1311 güvenli OTA | ✅ QEMU'da gerçek dağıtımla uçtan uca (sahte imza, bozuk bayt, indirme sırasında kart, çöken ve sunucuya ulaşamayan imajın geri alınması). Sahada WiFi/GSM üzerinden ve güç keserek denenecek |
| FW-1317 kurulum portalı + claim | ✅ çekirdek, portal, claim; QEMU'da gerçek backend ile uçtan uca, sayfa tarayıcıda. WiFi erişim noktası ve gerçek telefonla deneme bekliyor; APN alanı GSM ile gelecek |
| NVS'te şifreli saklama (FW-1308, FW-1317) | ✅ `sdkconfig.prod` derleniyor. eFuse yakan ilk açılış gerçek kartta denenecek |

Donanım henüz yok. Donanımdan bağımsız her şey `components/yt_core` altında saf C olarak yazıldı ve bilgisayarda test ediliyor. İmajın kendisi ESP32 QEMU'sunda açılış testinden geçiyor (aşağıda). Sürücüler (PCNT, röle, girişler) şartnameye göre yazıldı; sinyal jeneratörü, referans kap ve güç kesme testleri donanım gelince yapılacak (TEST-1005).

## Derleme

Yerel kurulum gerekmez; Espressif'in resmi imajı yeterli:

```bash
# depo kökünden
docker run --rm -v "$PWD:/repo" -w /repo/firmware espressif/idf:v5.3.2 \
  bash -c 'git config --global --add safe.directory "*"; idf.py set-target esp32 && idf.py build'
```

Kendi ESP-IDF kurulumunuzla: `cd firmware && idf.py set-target esp32 && idf.py build flash monitor`.

- Sürüm, `git describe` ile otomatik gömülür ve açılış log'unda basılır. CI bunu `YT_FW_VERSION` ortam değişkeniyle açıkça verir.
- `sdkconfig` repoda tutulmaz; varsayılanlar `sdkconfig.defaults`'tadır. Pinler `idf.py menuconfig` içinde **Yakıt Takip pompa ünitesi** menüsündedir.
- CI (`firmware` işi) her PR'da birim testlerini koşturur, imajı derler ve `.bin` dosyalarını SHA-256 ile artefakt olarak saklar.

## Bilgisayarda birim testleri

```bash
docker run --rm -v "$PWD:/repo" espressif/idf:v5.3.2 bash -c \
  'cmake -S /repo/firmware/test/host -B /tmp/b && cmake --build /tmp/b && /tmp/b/yt_core_tests'
```

Testler cihazdaki **aynı** mbedTLS kaynağıyla derlenir. Kapsam:
- HMAC imzası: şartname §2.5'teki iki resmi vektör birebir.
- Akışmetre: K değişikliğinin ikmal bitene kadar ertelenmesi, 64-bit totalizatör, 60 L/dk debi.
- İkmal durum makinesi: röle kapısı, FORCE_CUTOFF mandalı, yerel limit, acil durdurma, anormal yeniden başlatma, idempotency.
- Fail-open kuralları.
- Güç kesintisi: commit politikası (60 L/dk'da en fazla 5 L kayıp), oturum kaydının biçimi/CRC'si, kurtarma.

## QEMU açılış testi (donanımsız)

```bash
docker run --rm -v "$PWD:/repo" -w /repo/firmware espressif/idf:v5.3.2 bash -c \
  'git config --global --add safe.directory "*"; idf.py -B /tmp/b build && bash test/qemu/run.sh /tmp/b'
```

Derlenen imaj, hazırlanmış NVS içerikleriyle ESP32 QEMU'sunda başlatılır: ilk kurulum, ikmal sürerken güç kesilmesi, finalize gitmeden yeniden başlama ve bozuk kayıt senaryoları. Her biri iki kez açılır, böylece NVS'e yazılanların kalıcı olduğu da doğrulanır. CI her PR'da koşturur.

## Uçtan uca test: firmware ↔ backend (QEMU)

Firmware, `sdkconfig.qemu` ile (emüle Ethernet, geliştirme konsolu, yerel düz HTTP) derlenip QEMU'da çalışır ve **gerçek backend'e** gerçek HMAC imzalı isteklerle bağlanır. Kart okutma ve akışmetre palsleri seri konsoldan verilir. Gerisi cihaz kodudur: imza, saat eşitleme, oturum durum makinesi, heartbeat, finalize ve NVS. [`backend/test/test_fw_qemu_e2e.ts`](../backend/test/test_fw_qemu_e2e.ts) şunları doğrular:

- **Normal ikmal:** 30 L → `FLOW_STOPPED` → veritabanında tek kayıt, `DOĞRULANDI`.
- **İkmal ortasında güç kesintisi:** QEMU anında kapatılır. Açılışta oturum kurtarılır ve `DOĞRULAMA_BEKLIYOR` olarak kaydedilir; kayıp ≤ 5 L.
- **MQTT** (`FW_E2E_MQTT_URL` verilince, backend aynı broker'a bağlı):
  - Presence `ONLINE` olur.
  - Portaldan kalibrasyon → cihaz uygular → HTTP ACK → sunucuda `ONAYLANDI`; yeni K yeniden başlatmada korunur.
  - İkmal sürerken gelen kalibrasyon `NACK` (`DISPENSE_IN_PROGRESS`) ile reddedilir.
  - Broker'dan gelen `FORCE_CUTOFF` röleyi keser, IOT-305 ack'i yayınlanır ve ikmal kaydedilir.
- **Çevrimdışı ikmal**, **akışmetre arızası** ve **pilli RTC:** ağ ve güç kesintileriyle (aşağıdaki bölümler). QEMU'da DS3231 olmadığından test düzeneği RTC'nin değerini her açılıştan önce imaja yazar (`CONFIG_YT_RTC_SIM`; imaj `/fw/…` ise `FW_E2E_FW_DIR`).
- **OTA** (`FW_E2E_OTA_DIR` de verilince): gerçek dağıtım başlatılır; imajlar `test/qemu/make_ota_images.sh` ile üretilir.

CI'da `auth-integration-test` işinin son adımında koşar; o adım EMQX 5.8.0'ı başlatıp backend'i MQTT ile yeniden başlatır. Yerelde backend 5000 portunda ayaktayken:

```bash
# 1) imaj (sunucu, QEMU içinden ana makineye 10.0.2.2 ile ulaşır)
docker run --rm -v "$PWD:/repo" -v /tmp/fw:/fw -w /repo/firmware \
  -e E2E_DEVICE_ID=ESP32-PUMP-01 -e E2E_DEVICE_SECRET="$HW_SECRET_ESP32_PUMP_01" \
  -e E2E_SERVER_URL=http://10.0.2.2:5000/api/v1 -e E2E_TANK_NAME="Gebze Ana Tank (T-1)" \
  espressif/idf:v5.3.2 bash -c 'Q="-B /tmp/bq -D SDKCONFIG=/tmp/bq/sdkconfig -D SDKCONFIG_DEFAULTS=sdkconfig.defaults;sdkconfig.qemu"
    idf.py $Q build && bash test/qemu/make_e2e_image.sh /tmp/bq /fw/fw-e2e.bin'
# 2) test (QEMU, backend'e ulaşabilen bir ağda: Linux'ta --network host)
cd backend && FW_E2E_FLASH=/fw/fw-e2e.bin \
  FW_QEMU_CMD="docker run -i --rm --network host -v /tmp/fw:/fw espressif/idf:v5.3.2 qemu-system-xtensa" \
  npx tsx test/test_fw_qemu_e2e.ts
```

Konsol komutları (`CONFIG_YT_DEV_CONSOLE`, yalnızca geliştirme): `kart <uid>`, `akis <litre> <L/dk>` (yalnızca röle açıkken akar), `kacak <litre> <L/dk>` (röleden bağımsız), `kurulum` (servis düğmesi), `durum` (saat kaynağı ve değeri dahil).

## Saha yapılandırması (NVS)

| Ad alanı / anahtar | İçerik |
|---|---|
| `yt_sec` / `dev_id`, `secret` | Claim (rehber §6) ile alınan cihaz kimliği ve HMAC secret'ı |
| `yt_sec` / `ota_pub` | Güncelleme imzasının açık anahtarı (130 hex); imajda `YT_OTA_PUBLIC_KEY` verilmişse kullanılmaz. **İkisi de yoksa cihaz uzaktan güncellenemez** (aşağıda *Güvenli OTA*) |
| `yt_cfg` / `srv_url` | Sunucu, ör. `https://yakit.example.com/api/v1`. **`https://` zorunlu**: düz `http://` yalnızca geliştirme yapılandırmasında kabul edilir |
| `yt_cfg` / `tank_name` | Bu pompanın bağlı olduğu tank (sunucudaki adıyla) |
| `yt_cfg` / `wifi_ssid`, `wifi_pass` | WiFi |
| `yt_cfg` / `mqtt_url` | Broker, ör. `mqtts://yakit.example.com:8883`; claim yanıtından gelir. **`mqtts://` zorunlu**: `mqtt://` yalnızca geliştirmede. Yoksa cihaz MQTT'siz çalışır; komutlar yalnızca heartbeat yanıtıyla gelir. Kimlik ayrıca saklanmaz: secret'tan türetilir (rehber §3.1) |
| `yt_cfg` / `tenant_id`, `site_id` | Topic'teki kiracı ve şantiye (`telemetry/v1/{tenant}/{site}/pump/{cihaz}/status`). Kiracı, cihazın sunucudaki kaydıyla **aynı** olmalı, yoksa sunucu paketleri düşürür |

Bu değerleri sahada **kurulum portalı** yazar (aşağıda). Test için hazır NVS imajı: `test/qemu/make_e2e_image.sh` (0xE000). Yapılandırma eksikse cihaz sunucuya bağlanmaz, kart kabul etmez ve ekranda "Kurulum gerekli" yazar.

## TLS (FW-1307)

- Sunucu (`https://`), broker (`mqtts://`) ve OTA indirmesi sertifika zinciri **ve adı** doğrulanarak yapılır; kapatma seçeneği yoktur. Düz adresler yalnızca `CONFIG_YT_DEV_ALLOW_PLAINTEXT` ile (QEMU/geliştirme).
- **Kök:** varsayılan ESP-IDF kök paketi (herkese açık CA'lar, ör. Let's Encrypt). Kurum içi CA kullanılacaksa derlemede gömülür: `idf.py -D YT_TLS_CA_FILE=/yol/ca.pem build`. O zaman **yalnızca** bu CA'ya güvenilir (OTA imajları da bu CA'lı sunucudan indirilmeli). Değer CMake önbelleğinde kalır: kaldırmak için `-D YT_TLS_CA_FILE=`. Açılış log'u hangisinin kullanıldığını yazar (`TLS kökü: …`).
- Doğrulanamayan broker: `broker sertifikası DOĞRULANAMADI (bayraklar 0x…) — bağlanılmadı`; MQTT kimliği gönderilmez. Cihaz 5 sn'de bir yeniden dener.
- **Süre:** sunucu tarafı broker sertifikasını saatlik denetler ve 30/7 gün kala uyarır (docs/ENVIRONMENTS.md §10). Gömülü kurum CA'sının süresi dolarsa cihazlar yalnızca USB ile kurtarılır: CA'yı uzun ömürlü seçin.
- TLS el sıkışması belleği nedeniyle HTTPS istekleri sıralıdır; MQTT bağlantısı sürekli açıktır, OTA indirmesi sırasında başka HTTPS isteği açılmaz.

## Kurulum portalı (FW-1317)

Adım adım saha kullanımı: [SAHA_KURULUM §4.4](../docs/SAHA_KURULUM.md). Sözleşme: rehber §6.

- **Kip:** servis düğmesine (`YT_PIN_SETUP_BUTTON`, varsayılan GPIO 0 = BOOT) 5 sn basınca cihaz yeniden başlar; o açılışta yalnızca portal çalışır, ikmal yoktur. İkmal sürerken düğme yok sayılır. Açılışta takılı kalmış düğme kurulum açmaz. Bayrak RTC belleğindedir: enerji kesilirse cihaz olağan kiple açılır.
- **Kapanma:** kurulum bitince ya da 10 dk sonra (`YT_SETUP_TIMEOUT_S`).
- **Ağ:** WPA2, parola her açılışta rastgele 10 karakter (~50 bit: bağlanma anı yakalansa da çevrimdışı kırılamaz) ve **yalnızca ekranda**; log'a yazılmaz. En çok 2 telefon. Portal yalnızca bu ağdan gelen bağlantıya yanıt verir; kurulum sırasında katılınan saha ağından görünmez. Form özel başlık ister: telefonda açık başka bir sayfa cihazı yapılandıramaz. Sayfa cihazda gömülüdür (6 KB), internet gerekmez.
- **Önce doğrula, sonra yaz:** cihaz girilen ağa katılır, sunucuya ulaşır, claim eder; ancak o zaman NVS'e yazar. Yanlış parola çalışan cihazı bozmaz. Claim yanıtı kaybolursa aynı kodla yeniden denenir.
- **Eşleştirilmiş cihaz:** kod boş bırakılırsa yalnızca ağ ve sunucu ayarı değişir. Kod girilirse cihaz yeni kimlik alır; gönderilmemiş ikmal varken buna izin verilmez, eski kimliğin çevrimdışı yetkisi silinir.
- WiFi sürücüsü parolayı ayrıca saklamaz (`WIFI_STORAGE_RAM`); tek kopya bizim NVS kaydımızdır.
- **Ekransız cihaz** kurulamaz (parola görünmez).

## Üretim yapılandırması

`sdkconfig.prod` flash ve NVS şifrelemesini açar; CI her PR'da derler. **Geri alınamaz:** ilk açılışta eFuse yakılır, o karta bir daha seri porttan düz imaj yazılamaz. İlk denemeyi tek bir kartta yapın. Derlerken ayrıca `YT_OTA_PUBLIC_KEY` ve `YT_DEFAULT_SERVER` verin. Secure boot imza anahtarı gerektirir, bu dosyada açık değildir.

Bölüm tablosu bu yüzden 0xD000'dedir: şifrelemeli önyükleyici (~34 KB) standart 28 KB'a sığmaz.

## Sunucuyla akış ve bağlantı kesintileri

- Ağ istekleri ayrı bir görevde yürür, aynı anda tek istek gider (TLS belleği). Röleyi süren 100 ms'lik döngü ağı **hiç beklemez**.
- Heartbeat 5 sn'de bir gider. Sunucudan 15 sn yanıt alınamazsa cihaz röleyi keser (`LINK_LOST`); sunucu da o oturumu `TIMED_OUT` yapmıştır. Finalize, ağ gelince aynı idempotency anahtarıyla gider. Geri çekilme 2 sn'den başlar, en fazla 60 sn'dir.
- Sunucu oturumu tanımıyorsa (heartbeat'e 404/409) röle hemen kesilir. `FORCE_CUTOFF` ve tanınmayan komut da kesme demektir.
- Sunucuya ulaşılamazken okutulan kart için cihaz kendisi karar verir; ayrıntı aşağıda (*Çevrimdışı ikmal*).
- **MQTT:** kalıcı oturum (clean session kapalı) ve QoS 1 kullanılır; kısa kopmalarda kaçırılan komutlar yeniden bağlanınca gelir. LWT `OFFLINE`'dır; bağlıyken 8 sn'de bir `ONLINE` yayınlanır (sunucu TTL'i 10 sn). Komutlar denetim döngüsüne kuyrukla iletilir ve döngü hemen uyandırılır, böylece `FORCE_CUTOFF` 100 ms'lik turu beklemez.
- **Kalibrasyon (`SET_K_FACTOR`):** ikmal sürerken reddedilir (`NACK`). Kabul edilirse K uygulanıp kalıcı yazılır, sonra HTTP ACK gönderilir. Sunucu ACK'i 5 dk içinde kayda geçiremezse cihaz eski K'ye döner (ayrıntı: rehber §3.6).
- Saat: sunucu ±30 sn dışındaki imzayı reddeder. Cihaz SNTP'nin yanında her sunucu yanıtındaki `Date` başlığından ve heartbeat'teki `serverTime`'dan da eşitlenir. Saat güvenilir olmadan imzalı istek gönderilmez.

## Çevrimdışı ikmal (FW-1309, FW-1310)

Ağ yoksa ya da yetki isteği ağ hatası, 5xx veya 429 alırsa karar sırası (`components/yt_core/yt_failopen.c`, `main/app_offline.c`):

1. **Kara liste.** Kayıp veya bloke kart reddedilir (`RFID_CARD_BLOCKED`). Whitelist'ten önce bakılır.
2. **Politika.** `failClose`, `offlineDispenseAllowed`, güvenilir saat.
3. **Whitelist ve tazelik.** Kart listede mi, liste `whitelistFreshnessHours`'tan (varsayılan 24 sa) yeni mi.
4. **Günlük sınır.** Araç başına günde bir alım; oturum araç başı litre sınırıyla açılır (varsayılan 200 L).
5. **Kuyrukta yer.** Doluysa yeni ikmal reddedilir; en eski kayıt **silinmez** (mali kayıt).

**Kuyruk (`yt_queue`).** 1.008 kayıt, kayıt başına 256 bayt, CRC'li. LittleFS yerine ham flash üzerinde log yapılı halka: yazım sırasında güç kesilirse yalnız o kayıt yırtık sayılır. Flash'a ikmal sonunda bir kez yazılır; sektörler sırayla kullanıldığından yıpranma eşit dağılır. Kayıt yalnızca sunucu onayından sonra "gönderildi" olur. Sunucunun reddettiği kayıt silinmez, mutabakat için park edilir. `local_sequence_id` NVS tabanı ve flash'taki en büyük sıra ile birlikte korunur, geri gitmez. %90 dolulukta ekran ve buzzer uyarır.

**Senkron.** Ağ gelince `sync-batch` ile, RAM sınırı nedeniyle istek başına en çok 8 kayıt olarak gönderilir; kuyruk, liste yenilemesinden önce gelir. Yanıt yolda kaybolursa aynı kayıtlar yeniden gider, sunucu `(cihaz, local_sequence_id)` ile mükerrer saymaz. Geri çekilme 10 sn'den 5 dk'ya kadardır ve ağ geri gelince sıfırlanır.

**Listeler (`yt_lists`).** 30 dakikada bir (başarısızsa 2 dakika sonra) politika → kara liste → whitelist sayfaları çekilir, boştaki A/B yuvasına yazılır ve tamamlanınca etkinleşir; yarıda kalan yenileme eski listeyi bozmaz. Liste değişmediyse flash'a yazılmaz.

## Akışmetre arızası ve müdahale (FW-1315)

| Durum | Ne olur | Sunucuda |
|---|---|---|
| Röle açık, hiç pals yok (kopuk kablo, sıkışmış/mıknatıslı sayaç) | 10 sn'de ekran uyarısı, 30 sn'de kesme | `FLOW_METER_FAULT`, WARNING |
| Röle kapalı, pals var (kaçak, baypas, kaynamış röle, müdahale) | Anında buzzer + ekran. Röle kapandıktan sonraki 3 sn (artık akış) sayılmaz | `UNAUTHORIZED_FLOW`, CRITICAL |
| İmkânsız debi (1 sn boyunca sınırın üstünde) | Kesme; ikmal kaydı operatör onayına düşer | `FLOW_METER_FAULT`, CRITICAL |

- Süreler, debi sınırı ve alarm için en az pals `menuconfig`'dedir (`YT_NO_FLOW_*`, `YT_MAX_FLOW_LPM`, `YT_LEAK_PULSES`). Debi sınırını pompanın anma debisinin belirgin üstünde seçin.
- Akış bir kez başladıktan sonra durursa bu olağan bitiştir (20 sn). Yani ikmal ortasında kopan kabloda en fazla 20 sn ölçülmeyen akış olabilir; bunu sunucudaki tank seviyesi karşılaştırması (AI-501) yakalar.
- Olaylar `POST /telemetry/device-fault` ile hemen bildirilir. Bildirilemeyenler NVS'te bekler: ağı ya da gücü kesmek izi silmez. Tekrar gönderimde kimlik aynıdır, sunucu iki kez saymaz.

## Saat ve pilli RTC (FW-1312)

İmzalı istekler (±30 sn), çevrimdışı yetki ve kuyruk kayıtlarının zaman damgası güvenilir saat ister. ESP32'nin kendi saati güç kesilince sıfırlanır; bu yüzden I2C hattına pilli bir **DS3231** (adres 0x68, CR2032) bağlanır. Kararlar `components/yt_core/yt_rtc.c`'de (saf mantık, host testli), I2C ve zamanlama `main/app_clock.c`'dedir. Tüm zamanlar UTC'dir.

| Durum | Ne olur | Sunucuda |
|---|---|---|
| RTC sağlam | Saat açılışta RTC'den kurulur: ağ yokken de imza, çevrimdışı yetki ve zaman damgası çalışır. Ağ gelince doğrulanır | — |
| Pil bitmiş/çıkarılmış (OSF), değer bozuk ya da akla aykırı (derleme zamanının veya ağın son doğruladığı zamanın gerisinde) | Saat ağ gelene kadar **güvenilmez**: sahte zaman yazılmaz, çevrimdışı yetki verilmez (`CLOCK_UNTRUSTED`). Ağ gelince RTC onarılır | `DEVICE_CLOCK_FAULT`, WARNING |
| Ağ saatine göre kristal toleransından (5 ppm × son ayardan geçen süre + 2 sn) fazla kaymış | Saat ağdan düzeltilir, RTC yeniden yazılır. O arada tutulan çevrimdışı kayıtların saati şüphelidir | `DEVICE_CLOCK_FAULT`, WARNING, kayma ms olarak |
| Modül yanıt vermiyor | Saat yalnızca ağdan | `DEVICE_CLOCK_FAULT`, WARNING |

- Ağ saati SNTP'den (`YT_NTP_SERVER`) ya da sunucu yanıtlarının `Date` başlığından gelir; sapma 2 sn'yi aşarsa sistem saati düzeltilir. RTC ağ saatiyle 10 dakikada bir karşılaştırılır ve fark ≥ 1 sn ise **saniye sınırında** yeniden yazılır (DS3231'de saniye yazılınca alt sayaç sıfırlanır).
- Yazarken osilatörün pilde de çalışması (`EOSC = 0`) sağlanır ve `OSF` temizlenir. Ağın son doğruladığı zaman NVS'te tutulur (en çok saatte bir yazılır); RTC bunun gerisinde bir zaman gösterirse kabul edilmez.
- Aynı arıza bir açılışta bir kez bildirilir; bildirilemeyen NVS'te bekler (FW-1315 ile aynı yol).
- `YT_RTC_ENABLE` kapatılırsa cihaz güç kesintisinden sonra ağ gelene kadar saatsiz açılır (eski davranış).

## Watchdog ve anormal reset (FW-1313)

Denetim döngüsü görev watchdog'una (TWDT) bağlıdır: 5 sn beslenmezse panik → reset. Kesme watchdog'u ve düşük gerilim dedektörü (brownout) ESP-IDF'te açıktır. Açılışta `esp_reset_reason()` okunur (`main/app_main.c`), sınıflandırma `components/yt_core/yt_fault.c`'dedir (host testli).

| Reset | Sunucuda |
|---|---|
| Panik (istisna, abort), görev / kesme / donanım watchdog'u | `DEVICE_RESET`, WARNING — "yazılım çökmesi" alarmı |
| Düşük gerilim (brownout) | `DEVICE_RESET`, WARNING — ayrı alarm: güç kaynağı ve kablolar kontrol edilmeli |
| Güç verme, harici reset, yazılımla yeniden başlatma (OTA, kurulum), sebebi bilinmeyen | Bildirilmez |

- Röle açılışta her zaman kapalıdır. Reset ikmal sırasında olduysa yarım oturum NVS'ten kurtarılır, operatör onayına düşer ve bildirim o oturumu taşır.
- Bildirilemeyen reset NVS'te bekler (FW-1315 ile aynı yol); bildirilemeden üst üste gelen resetler `count` ile sayılır, böylece çökme döngüsü görünür.
- Geliştirme konsolunda `cokert` (abort) ve `kilitle` (denetim döngüsünü dondurur) komutları QEMU testinde kullanılır.

## Güvenli OTA (FW-1311)

Sözleşme ve sebep kodları: rehber §9.5. Kararlar `components/yt_core/yt_ota.c`'de (saf mantık), indirme ve yuva işlemleri `main/app_ota.c`'dedir.

**İmza.** ECDSA P-256; imzalanan metin sürümü, donanım revizyonunu ve imajın özetini bağlar. Cihaz imzayı **indirmeden önce** doğrular, sonra inen baytların özetini ve imajın içindeki proje adı, çip ve sürümü karşılaştırır. Yalnızca daha yeni sürüm kurulur; geri dönmek için eski kod yeni bir sürüm numarasıyla yayınlanır. Adres `https://` olmalıdır, yönlendirme izlenmez.

```bash
node firmware/tools/ota-sign.mjs keygen ota.pem      # bir kez; açık anahtarı yazdırır → CONFIG_YT_OTA_PUBLIC_KEY
node firmware/tools/ota-sign.mjs sign ota.pem build/yakittakip_pump.bin rev-1 https://cdn.example.com/fw.bin
# çıktı: POST /firmware-artifacts gövdesi (SUPER_ADMIN)
```

Gizli anahtar depoda, sunucuda ve CI'da **tutulmaz**; çevrimdışı saklanır ve yedeklenir. Ele geçiren bütün sahaya imaj kurabilir. Kaybedilirse cihazlar bir daha uzaktan güncellenemez (USB ile yeni anahtar gerekir).

**Donanım revizyonu.** `YT_HW_REVISION` (varsayılan `rev-1`) sunucudaki `hardware_devices.hardware_revision` ile aynı olmalıdır.

**Sürüm.** `PROJECT_VER` (`YT_FW_VERSION` ya da `git describe`) en çok 31 karakterdir; kıyaslama semver'dir. Yayın imajlarını `1.2.3` biçiminde etiketleyin: etiketsiz derleme (commit özeti) sürüm sayılmaz, ondan her sürüme geçilebilir.

**İkmal önceliği.** Son ikmalden 15 sn sonra, ağ varken indirilir. Kart okununca indirme bırakılır ve 30 sn sonra baştan denenir; bu deneme hakkından düşmez. Ağ hatasında en çok 5 deneme (30 sn → 4 dk arayla). İndirme sürerken ikinci bir TLS oturumu açılmaz (bellek). Yeniden başlatma ve geri alma yalnızca boşta yapılır.

**Sağlık denetimi.** Yeni imaj `PENDING_VERIFY` ile açılır. En az 20 sn çalışıp kalıcı belleği ve akışmetreyi açar, sunucudan imzalı bir isteğe 2xx alır ve (önceden çalışıyorsa) RFID okuyucuyu görürse kalıcı olur. 10 dk içinde (`YT_OTA_HEALTH_TIMEOUT_S`) olmazsa eski yuvaya dönülür. Çökerse, takılırsa ya da bu sırada güç kesilirse bootloader aynı şeyi yapar. Yani güncelleme anında internet kesikse imaj sağlam da olsa geri alınır; operatör yeniden gönderir.

**Sonuç** NVS'te bekler ve `POST /telemetry/firmware-status` ile bildirilir.

**Kademeli dağıtım.** Sunucu bir sonraki gruba, bu gruptaki cihazlar kurulum sonucunu bildirmeden geçmez; geri alma oranı eşiği aşınca dağıtım durur (rehber §9.5).

**Sınırlar.** NVS'te saklanan veri biçimi değişirse eski imaj o kaydı yok sayar (boyut denetimi); ikmal kaydı ve totalizatör biçimi geriye uyumlu tutulmalıdır. Secure boot ve flash şifreleme ayrıca üretim yapılandırmasında açılır.

## Ekran ve buzzer (FW-1316)

- **Metinler tek kaynaktan:** `docs/operator/device-messages.json` derlemede gömülür (`components/yt_core/gen_messages.py`). Ekrana sığmayan satır ya da iki mesajda geçen kod derlemeyi durdurur. El kitabı da aynı dosyadan üretilir.
- **Yazı tipi:** 8×16 `unscii-16` alt kümesi (kamu malı, kalın çizgi), Türkçe harfler dahil. 16 karakter × 4 satır. Katalogdaki her karakterin yazı tipinde olduğu birim testle doğrulanır.
- **Öncelik:** acil durdurma → cihaz arızası → ikmal oturumu → boşta. Boştayken birden çok bilgi varsa (çevrimdışı, kuyruk doluyor, gönderiliyor) "HAZIR" ile dönüşümlü gösterilir; sesli uyarı 10 dakikada bir yinelenir. 15 saniyeden kısa ağ kopmaları ekrana yansımaz.
- **Ret sebebi her zaman ekrandadır.** Katalogda olmayan bir kod gelirse "Yetki verilmedi" ile kodun kendisi gösterilir.
- Ekran ve ses kendi görevlerindedir; röleyi süren döngü onları beklemez. Ekran takılı değilse ya da koparsa ikmal etkilenmez, 5 saniyede bir yeniden denenir.
- Her mesaj değişimi log'a yazılır (`ekran: KİMLİK: satır | satır …`). Tüm ekranların görüntüsü: `yt_ui_preview > ekranlar.pbm` (host testleriyle derlenir).
- 1,3 inç modüllerin çoğu SH1106'dır: `YT_DISPLAY_SH1106`. Ekran, RFID okuyucuyla aynı I2C hattındadır.

## Varsayılan pinler

| İşlev | GPIO | Not |
|---|---|---|
| Röle (pompa/solenoid) | 13 | **Fiziksel pull-down zorunlu**, aşağıya bakın |
| Akışmetre pals girişi | 14 | PCNT çevre birimi (FW-1304) |
| Acil durdurma girişi | 27 | Normalde kapalı kontak GPIO–GND: basılınca veya tel koparsa durur. **Geliştirme kartında pini GND'ye köprüleyin**, yoksa röle hiç açılmaz |
| Servis (kurulum) düğmesi | 0 | GND'ye basılır. Varsayılan geliştirme kartının BOOT düğmesidir; kabinde erişimi kısıtlı bir düğme bağlayın (`YT_PIN_SETUP_BUTTON`) |
| Buzzer (pasif, PWM) | 25 | `YT_PIN_BUZZER`, −1 = yok |
| Güç kesintisi erken uyarısı | — | Opsiyonel (`menuconfig`). LOW = besleme düşüyor, aşağıya bakın |
| PN532 RFID, ekran ve DS3231 RTC — I2C SDA / SCL | 21 / 22 | Modül I2C moduna alınmalı (SEL0=1, SEL1=0); 4,7 kΩ harici pull-up önerilir |

Varsayılan K-faktörü 450 pals/L'dir (eski saha prototipindeki değer). Gerçek değer uzaktan kalibrasyonla (rehber §5) gelir.

## RFID okuyucu (FW-1302)

- PN532, I2C üzerinden (adres 0x24) kendi görevinde ~100 ms'de bir taranır. Yeni kart, ardından hemen yapılan **ikinci okumada da aynı** UID gelirse kabul edilir. Bu gürültü korumasıdır: tek seferlik bozuk okuma kart üretmez, sağlaması tutmayan çerçeve zaten reddedilir. Böylece kart ~100-200 ms'de bildirilir.
- Kart sunucuya UID'nin büyük harf onaltılık yazımıyla gider (`04A1B2C3D4E5F6`). Yeni kart ilk okutulduğunda panelde "Tanımsız RFID Kartı" olarak çıkar, yönetici oradan sürücüye atar (rehber §9.1).
- Okuyucuda duran kart tekrar tekrar okunmaz. Art arda 3 boş okumada "kart çekildi" olayı üretilir.
- `menuconfig` → **Kart okuyucudan çekilince ikmali bitir** (`YT_RFID_REMOVAL_ENDS_DISPENSE`, varsayılan kapalı). Açıkken sürücü kartı ikmal boyunca okuyucuda tutar, çekince röle kesilir (`CARD_REMOVED`). **Proje kararı (27.11.2026): kapalı.** Kart bir kez okutulur, ikmal tabanca kapanıp akış durunca biter.
- Telefon/banka kartı gibi her okumada rastgele UID üreten kartlar yok sayılır.
- Okuyucu yoksa veya yanıt vermiyorsa artan aralıklarla (1 → 30 sn) yeniden denenir; pompa kilitlenmez.

## Röle güvenliği (FW-1303 — en kritik donanım kararı)

- Röle sürücü girişinde **fiziksel pull-down direnci** olmalıdır (aktif-yüksek modül, ör. 10 kΩ GPIO→GND). MCU reset, brown-out ya da kilitlenmede GPIO yüksek empedansa düşer; direnç röleyi kapatır. Yazılım bunu tek başına garanti **edemez**.
- Aktif-düşük bir röle modülü kullanılırsa (`menuconfig` → "HIGH ile çeker" kapalı) direnç **pull-up** olmalıdır.
- Açılışta röle her şeyden önce kapalı seviyeye çekilir. Açabilmenin tek yolu `yt_relay_apply()`'dır; o da yalnızca `yt_session_relay_allowed()` izin verdiğinde (sunucu yetkisi + limit + kesme mandalı) ve acil durdurma aktif değilken açar.
- Acil durdurma kontağı röle besleme hattını **donanımsal olarak da** kesmelidir. Yazılımın bunu görmesi kayıt içindir, güvenliğin kendisi değildir.

## Güç kesintisi ve NVS (FW-1314)

**Totalizatör.** NVS'e her palste değil, akış varken son yazmadan bu yana **5 L** birikince veya **10 sn** geçince yazılır. Rölantide hiç yazılmaz. İkmal başında ve sonunda ayrıca zorla yazılır. Güç bir anda kesilirse kayıp en fazla 5 L'dir; düşük debide 10 sn'lik akış kadardır. Değer tamsayı mL olarak (`u64`) tutulur.

**Yarım ikmal.** Sunucu yetki verdiği anda oturum kaydı (oturum kimliği, idempotency anahtarı, başlangıç totalizatörü; sürümlü, CRC'li) NVS'e yazılır. İkmal bitince güncellenir, sunucu kabul edince silinir. Açılışta kayıt varsa:
- İkmal sürerken kesilmişse oturum `ABNORMAL_RESTART` ile kesinleştirilir. Finalize `"recoveredAfterRestart": true` ile gider ve sunucu kaydı **operatör onayına** düşürür (rehber §9.3).
- İkmal bitmiş ama finalize ulaşmamışsa aynı idempotency anahtarıyla yeniden gönderilir. Çift kayıt oluşmaz.
- Her iki durumda röle kapalı başlar ve o oturumda bir daha açılmaz.

**Flash ömrü.** NVS bölümü 6 × 4 KB sektördür ve yazmaları sektörler arasında döndürür. Bir sektör 126 kayıt alır, SPI flash sektör başına ≥ 100.000 silme döngüsü dayanır: ömür boyu ≈ 6 × 126 × 100.000 ≈ **75 milyon kayıt**. Bir ikmal 5 L başına 1 kayıt, artı oturum kaydı için ~15 kayıt yazar.

| Senaryo | Kayıt/gün | Ömür |
|---|---|---|
| Yoğun saha: 20.000 L/gün, 100 ikmal | ≈ 4.000 + 1.500 = 5.500 | ≈ 37 yıl |
| En kötü durum: 24 saat kesintisiz 60 L/dk (86.400 L/gün) | ≈ 17.300 + 4.300 = 21.600 | ≈ 9,5 yıl |

**NVS açılamazsa otomatik silinmez.** ESP-IDF örneklerindeki "hata → `nvs_flash_erase()`" kalıbı totalizatörü, K-faktörünü ve secret'ı sessizce sıfırlar. Bunun yerine cihaz ikmal kabul etmez, röle kapalı kalır ve servis gerekir.

**Brown-out.** ESP32'nin dahili brown-out dedektörü çipi doğrudan resetler; flash'a yazma fırsatı vermez. Son litreleri de kurtarmak isteyen kurulum, regülatör öncesindeki besleme hattını bir karşılaştırıcıyla izleyip `YT_PIN_POWER_FAIL` girişine bağlar ve en az 50 ms tutma kondansatörü ekler. Sinyal gelince röle kapanır ve totalizatör hemen yazılır. Bu giriş olmadan da 5 L sınırı geçerlidir.

## Bölüm tablosu (`partitions.csv`)

| Bölüm | Boyut | Amaç |
|---|---|---|
| `nvs` | 24 KB | K-faktörü, totalizatör, cihaz secret'ı (şifreli) |
| `nvs_keys` | 4 KB | NVS şifreleme anahtarları (üretim) |
| `otadata` + `ota_0` / `ota_1` | 2 × 1,75 MB | A/B OTA + bootloader rollback (FW-1311) |
| `yt_queue` | 256 KB | Çevrimdışı ikmal kuyruğu, ham (FW-1309) |
| `yt_lists` | 128 KB | Çevrimdışı yetki listeleri, iki yuva (FW-1310) |

"factory" bölümü 4 MB'a sığmadığı için yoktur; geri dönüş A/B yuvalarıyla yapılır. Bölüm tablosu OTA ile değiştirilemez, bu yüzden yuva boyutları baştan geniş seçildi (bugünkü imaj ~1,2 MB: WiFi, TLS, MQTT, OTA, portal dahil). Flash şifreleme ve secure boot **üretim** yapılandırmasında açılmalı, geliştirmede kapalı kalır.
