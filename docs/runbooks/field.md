# Runbook — Saha uyarıları (cihaz, e-İrsaliye, bildirim, MQTT)

> Genel kurallar: [ALERTING.md](../ALERTING.md). Metrikler **platform toplamıdır** (tenant/şantiye etiketi yok — kardinalite politikası): kırılım için
> Grafana "Yakıt Takip — İş Özeti", cihaz raporu **rep-717** (`/reports/rep-717`, `rep-717-kesinti`), e-İrsaliye raporu **rep-721** (`/reports/rep-721?attention=TAKILI`) kullanılır.

## DevicesOfflineRatio

### Etki
Kayıtlı cihazların %30'undan (warning) / %50'sinden (critical) fazlası çevrimdışı. Tek tek cihaz arızasından çok **ortak neden** (broker, ağ, sahada elektrik/GSM, dağıtım) olasıdır; çevrimdışı cihazlar ikmali yerelde tamponlar (IOT-303) ama anlık kota/yetkilendirme çalışmaz.

> Yeni kurulan şantiyede sorun: önce [SAHA_KURULUM.md §6](../SAHA_KURULUM.md) (topraklama/gürültü, saat, claim, sinyal).

### Tanı
1. Grafana iş dashboard'u "Çevrimdışı" + teknik dashboard "MQTT mesaj hızı": mesaj hızı da sıfıra yakın mı? Öyleyse broker/backend sorunu.
2. `docker compose ps emqx` / `docker compose logs --tail 100 emqx`; backend log'unda MQTT bağlantı hataları (`{service="backend"} |~ "MQTT"`).
3. Şantiye kırılımı: **rep-717-kesinti** (`?ongoing=1`) — kesinti tek şantiyede mi yoğunlaşıyor? Tek şantiye = saha altyapısı (GSM/elektrik) → saha sorumlusu.
4. Yakın zamanda firmware rollout (IOT-306) veya dağıtım yapıldı mı?

### Müdahale
- Broker/backend kaynaklıysa: `docker compose restart emqx` (önce logdan nedeni anlayın), backend MQTT yeniden bağlanır.
- Saha kaynaklıysa ilgili şantiye yöneticisini arayın (SITE_MANAGER); ikmaller çevrimdışı senkronla sonradan gelir.
- Firmware rollout kaynaklıysa rollout'u durdurun: `POST /firmware-rollouts/:id/halt` `{ "reason": "…" }` (IOT-306). Çalışmayan imajı cihazlar kendileri geri alır; komutu almış cihazlar kurulumu tamamlar.

### Doğrulama
Çevrimdışı oranı < %10 (10 dk); rep-717-kesinti'de süren kesinti sayısı düştü.

### Eskalasyon
Critical (>%50): teknik sorumlu + operasyon yöneticisi anında; saha genelinde ikmal yetkilendirme kesintisidir.

## NoActiveDevices

### Etki
Kayıtlı cihaz var ama 30 dk'dır **hiçbiri** telemetri göndermedi (son 10 dk içinde görülen cihaz = 0): saha filosu veya MQTT hattı tamamen sessiz.

### Tanı
1. Gece/hafta sonu düşük aktivite olabilir mi (şantiye mesai dışı)? Mesai dışıysa cihazlar telemetri göndermeyebilir — `site_working_hours` (AI-504) kontrol edin; sürekli gürültü ise uyarı eşiği/`for` gözden geçirilmelidir.
2. [DevicesOfflineRatio](#devicesofflineratio) tanısı: MQTT hız paneli, EMQX durumu.
3. `yakit_business_metrics_last_refresh_timestamp_seconds` bayat mı ([BusinessMetricsStale](monitoring.md#businessmetricsstale))? Bayat veri yalancı sıfır gösterebilir.

### Müdahale
EMQX/backend MQTT bağlantısını doğrulayıp gerekirse yeniden başlatın; test için bir cihazı elle (ör. `backend/tools/mqtt-publish-test.mjs`) yayınlatın.

### Doğrulama
En az bir cihaz "aktif"; MQTT mesaj hızı > 0.

### Eskalasyon
Mesai saatlerinde 1 saati aşarsa teknik sorumlu + saha operasyon.

## DespatchQueueBacklog

### Etki
e-İrsaliye iletim kuyruğunda (QUEUED) birikme: yasal belgeler entegratöre gitmiyor; gecikme mevzuat/muhasebe riski (200+ = critical).

### Tanı
1. `GET /api/v1/despatch-advice-transmissions?status=QUEUED` (COMPANY_OWNER); rep-721 `attention=TAKILI`.
2. Süpürücü çalışıyor mu? Backend log'u: `{service="backend"} |~ "COMP-602"`; `yakit_despatch_oldest_queued_age_seconds` artıyor mu ([DespatchQueueStuck](#despatchqueuestuck)).
3. Entegratör tarafı: MockGibIntegrator yerine gerçek sağlayıcı bağlıysa sağlayıcı durum sayfası/erişilebilirlik.

### Müdahale
- Süpürmeyi elle tetikleyin: `POST /api/v1/despatch-advice-transmissions/sweep` (SUPER_ADMIN/COMPANY_OWNER); kuyruk erimiyorsa nedeni log'da arayın.
- Entegratör kesintisindeyse bekleyin (5 denemeye kadar otomatik yeniden dener) ve muhasebeyi bilgilendirin; kalıcı başarısızlar [DespatchDeadLetter](#despatchdeadletter).

### Doğrulama
QUEUED sayısı düşüyor; en eski yaş < 15 dk.

### Eskalasyon
Critical (>200): teknik sorumlu + muhasebe sorumlusu (yasal bildirim gecikmesi).

## DespatchQueueStuck

### Etki
Kuyruktaki **en eski** e-İrsaliye 30 dk (warning) / 60 dk (critical) dır gönderilemedi: iletim ilerlemiyor — entegratör erişilemez veya süpürücü durmuş.

### Tanı
1. Backend çalışıyor mu (BackendDown yoksa)? Süpürücü her ~1 dk çalışır (index.ts); log: `{service="backend"} |~ "despatch|COMP-602"`.
2. En eski kayıt: `SELECT id, document_number, status, attempt_count, last_error, queued_at FROM despatch_advice_transmissions WHERE status IN ('QUEUED','SENDING') ORDER BY queued_at LIMIT 10;` — `SENDING`'te takılı mı (süpürücü yarıda kalmış)? `last_error` ne diyor?
3. Entegratör adaptörü hatası mı (kimlik/ağ) yoksa belge içeriği (XSD) mi?

### Müdahale
- `POST /despatch-advice-transmissions/sweep` ile tetikleyin.
- `SENDING`'te uzun süre takılı kayıt: backend yeniden başlatıldıysa süpürücü sonraki turda toparlar; toparlamazsa geliştirici ekibe iş açın (durum makinesi).
- Entegratör kesintisi: sağlayıcıyla iletişime geçin; belgeler kaybolmaz (kuyrukta kalır).

### Doğrulama
`yakit_despatch_oldest_queued_age_seconds` düşer; rep-721'de TAKILI belge kalmaz.

### Eskalasyon
Critical: teknik sorumlu; > 4 saatte muhasebe bilgilendirilir (yasal süre).

## DespatchDeadLetter

### Etki
Kalıcı başarısız (5 deneme sonrası `FAILED`) e-İrsaliye var — bu bir **DLQ**'dur: otomatik yeniden denenmez, insan müdahalesi gerekir. >10 sistemik sorun demektir.

### Tanı
1. rep-721: `/reports/rep-721?attention=GONDERIM_HATASI` (belge no, alıcı, hata).
2. `SELECT document_number, last_error, attempt_count FROM despatch_advice_transmissions WHERE status='FAILED' ORDER BY updated_at DESC LIMIT 20;` — hata ortak mı (aynı entegratör mesajı → sistemik) yoksa belge bazlı mı (alıcı VKN/XSD)?
3. Alıcı e-İrsaliye mükellefi değilse KAĞIT süreç (COMP-605) — bu bir hata değil, akış.

### Müdahale
- Sistemik neden giderildikten sonra belgeleri yeniden gönderin: `POST /transactions/:id/e-irsaliye/resubmit` (COMP-603; YENİ belge no ile düzeltme belgesi).
- Belge bazlı hata: alıcı bilgisini düzeltin, muhasebeyle koordine edip resubmit/iptal edin (`/e-irsaliye/cancel`).

### Doğrulama
FAILED sayısı 0; rep-721'de "GÖNDERİM HATASI" kalmadı.

### Eskalasyon
Critical (>10): teknik sorumlu + muhasebe; yasal bildirim yükümlülüğü izlenir.

## NotificationRetryBacklog

### Etki
Yeniden deneme bekleyen (BAŞARISIZ) bildirim sayısı > 100: e-posta/SMS/Telegram/webhook sağlayıcısı sorunlu — kritik uyarıların müşteriye ulaşması gecikir.

### Tanı
1. `SELECT channel, count(*) FROM notifications WHERE status='BAŞARISIZ' GROUP BY 1;` — tek kanal mı (ör. yalnızca EMAIL)?
2. SMTP/SMS yapılandırması (`SMTP_*`, `SMS_PROVIDER_*`); sağlayıcı kesintisi; backend log'u `{service="backend"} |~ "NOTIF-160"`.
3. Süpürücü (NOTIF-1601, saatlik/dakikalık) çalışıyor mu?

### Müdahale
Sağlayıcı/yapılandırmayı düzeltin; kayıtlar otomatik yeniden denenir (üst sınıra kadar). Kalıcı düşenler için kullanıcıya alternatif kanalla (IN_APP) duyuru yapın.

### Doğrulama
Kuyruk azalıyor; yeni bildirimler `GÖNDERİLDİ`.

### Eskalasyon
Kritik alarm bildirimlerini etkiliyorsa (NOTIF-1606 eskalasyon) teknik sorumlu.

## NotificationWebhookCircuitOpen

### Etki
Bir veya daha fazla tenant'ın bildirim **webhook'u devre kesici nedeniyle otomatik devre dışı** (ardışık başarısızlık, NOTIF-1604): o müşteriye webhook bildirimleri gitmiyor. Genellikle **müşteri tarafındaki** uç nokta erişilemez/yanlış.

### Tanı
1. `SELECT tenant_id, webhook_url, webhook_consecutive_failures, webhook_disabled_at FROM tenant_notification_channels WHERE webhook_disabled_at IS NOT NULL;`
2. `GET /api/v1/notifications/channels` (tenant yöneticisi) devre kesici durumunu gösterir.
3. Müşterinin uç noktası cevap veriyor mu (`curl -sI <webhook_url>` — URL'yi loglara/sohbete yapıştırmayın, sır içerebilir).

### Müdahale
Müşteriyi bilgilendirin (webhook adresi/sırrı düzeltmesi); müşteri webhook'u yeniden kaydedince devre kesici sıfırlanır (`PUT /notifications/channels`). Bu uyarı **acil değildir** (warning, mesai içi).

### Doğrulama
`yakit_notification_circuit_open` = 0.

### Eskalasyon
Müşteri yanıt vermiyorsa hesap sorumlusu.

## DespatchIntegratorCircuitOpen

### Etki
e-İrsaliye entegratörüne (GİB özel entegratörü) 5 ardışık gönderim başarısız oldu; devre kesici (COMP-602.2) açıldı. **Belge üretimi/kuyruğa alma ETKİLENMEZ** — yalnızca gönderim ertelenir, belgeler `QUEUED` olarak birikir. Devre kendi kendine ~60 sn'de bir yarı-açık deneme yapar; kısa bir ağ sıçraması genelde 5 dakikalık uyarı penceresi içinde kendiliğinden kapanır (bu yüzden `for: 5m` — anlık sıçramalar sayfalamaz).

### Tanı
1. `GET /api/v1/despatch-advice-transmissions/circuit-status` (SUPER_ADMIN/COMPANY_OWNER) — `state`, `consecutiveFailures`, `nextRetryAt`.
2. Etkilenen tenant'ların panelinde `DESPATCH_INTEGRATOR_CIRCUIT_OPEN` alarmı görünür (hangi tenant'ların bekleyen belgesi olduğunu gösterir).
3. Gerçek entegratör ağ erişilebilirliğini kontrol edin (bu ortamda `MockGibIntegrator` — üretimde gerçek GİB özel entegratörünün durum sayfası/SLA panelini kontrol edin).

### Müdahale
Devre kendi kendine toparlanabilir (bekleyin — yarı-açık pencere ~60 sn). 5 dakikadan uzun sürüyorsa entegratörün gerçekten erişilemez olduğu anlamına gelir: entegratör sağlayıcısının durum sayfasını kontrol edin, gerekirse destek hattını arayın. Sistemi **yeniden başlatmak devreyi sıfırlamaz** (durum Redis'te, süreç dışı) — yalnızca gerçek bir başarılı deneme kapatır.

### Doğrulama
`yakit_despatch_integrator_circuit_open` = 0; bekleyen (`QUEUED`) belgeler bir sonraki süpürme turunda (≤60 sn) gönderilmeye başlar.

### Eskalasyon
15 dakikadan uzun sürüyorsa entegratör sağlayıcısıyla resmi destek talebi açın (yasal e-İrsaliye teslim süresi riske girer).

## MqttRejectSpike

### Etki
Uygulama seviyesinde reddedilen MQTT mesajı hızı yüksek (> 1/sn): kayıtsız/bloke cihaz veya **sahte cihaz/tenant sahtekarlığı denemesi** (IOT-304).

### Tanı
1. Grafana "Reddedilen / hata": neden dağılımı — `unregistered_device` (yanlış yapılandırılmış/çalıntı cihaz), `blocked_device` (bloke cihaz hâlâ yayın yapıyor), `tenant_mismatch` (**güvenlik**).
2. Loki: `{service="backend"} |~ "IOT-304"` — cihaz kimlikleri ve topic'ler.
3. `tenant_mismatch` görüyorsanız kimlik bilgilerinin sızıp sızmadığını değerlendirin.

### Müdahale
- Kayıtsız cihaz: envanteri kontrol edin (yeni cihaz claim edilmedi mi — IOT-304).
- Bloke cihaz: fiziksel olarak devre dışı bırakın; sürekli yayın yapıyorsa şantiyeyi arayın.
- `tenant_mismatch` veya kötü niyet şüphesi: cihazlar broker'da kendi konularına sınırlıdır, yani bu olay backend kimliğinin (`MQTT_PASSWORD`) sızdığını gösterebilir: döndürün ([SECRETS.md](../SECRETS.md)) ve güvenlik sorumlusunu bilgilendirin. Tek bir cihazdan şüpheleniyorsanız o cihazı bloke edin (`POST /hardware-devices/{deviceId}/block`) ve secret'ını döndürün.
- Cihazlar hiç bağlanamıyorsa: `yakit_mqtt_device_auth_total` sayacının `status` dağılımına bakın (`bad_password`, `unknown_device`…). Sayaç hiç artmıyorsa EMQX backend'e ulaşamıyordur: `docker compose logs emqx | grep AUTHN`.

### Doğrulama
Grafana "Reddedilen / hata" paneli 10 dk boyunca `sum(rate(yakit_mqtt_rejected_total[5m]))` < 0.1/sn; `MqttRejectSpike` resolved bildirimi gelir; `tenant_mismatch` hiç artmıyor.

### Eskalasyon
`tenant_mismatch` ise güvenlik sorumlusu **aynı gün**.

## BrokerTlsCertExpiring

### Etki
Cihazların bağlandığı MQTT broker'ının (EMQX, 8883) TLS sertifikası 30 (uyarı) / 7 (kritik) günden az sürede bitiyor. Bittiği anda **bütün cihazlar** MQTT'ye bağlanamaz: uzaktan kesme, kalibrasyon ve firmware komutları gitmez (ikmal HTTP ile sürer).

### Tanı
1. Grafana "Broker TLS sertifikası (gün)" paneli; `yakit_tls_cert_expiry_seconds{kind="mqtt"}`.
2. Sunucuda: `openssl s_client -connect <host>:8883 -servername <host> </dev/null 2>/dev/null | openssl x509 -noout -enddate`.
3. Otomatik yenileme çalışıyor mu: `certbot renew --dry-run` ve yenileme sonrası kanca (docs/ENVIRONMENTS.md "MQTT TLS").

### Müdahale
- Sertifikayı yenileyin, `MQTT_TLS_DIR`'e `cert.pem` (zincir) + `key.pem` olarak koyun ve dinleyiciyi yeniden başlatın: `docker compose exec emqx emqx ctl listeners restart ssl:default`. Bağlı cihazlar kısa süre kopup yeniden bağlanır.
- Ara sertifika (Let's Encrypt'te `fullchain.pem`) eksikse cihaz doğrulayamaz: `cert.pem` zincirin tamamı olmalı.

### Doğrulama
`yakit_tls_cert_expiry_seconds` saatlik denetimden sonra > 30 gün; `BrokerTlsCertExpiring` resolved. Hemen görmek için backend'i yeniden başlatın (açılıştan 30 sn sonra denetler).

### Eskalasyon
Kritik (< 7 gün): teknik sorumlu aynı gün.

## BrokerTlsCertInvalid

### Etki
Cihazların bağlandığı adreste TLS zinciri ya da ad doğrulanamıyor: süresi dolmuş, yanlış ada verilmiş, ara sertifikası eksik sertifika, ya da broker 8883'te erişilemiyor. Cihazlar sertifikayı **atlamaz**: bu durumda hiçbiri MQTT'ye bağlanamaz.

### Tanı
1. Backend günlüğü: `{service="backend"} |~ "FW-1307"` — hata metni (ör. `certificate has expired`, `Hostname/IP does not match`, `unable to verify the first certificate`, `ECONNREFUSED`).
2. `DEVICE_MQTT_URL` cihazların kullandığı adresle aynı mı (ad, port)?
3. `docker compose logs emqx | grep TLS` — "TLS: 8883 açık" görünmüyorsa sertifika dosyaları okunamıyor (emqx kullanıcısı, uid 1000).
4. Özel CA kullanılıyorsa backend'e `NODE_EXTRA_CA_CERTS` verilmiş mi (yoksa bu uyarı yanlış alarmdır).

### Müdahale
- Süresi dolmuş: BrokerTlsCertExpiring müdahalesi.
- Ad tutmuyor: sertifikayı `DEVICE_MQTT_URL`'deki adla yeniden alın.
- Erişilemiyor: güvenlik duvarı / port yönlendirme (8883), `docker compose ps emqx`.

### Doğrulama
`yakit_tls_cert_valid{kind="mqtt"}` = 1; Grafana "Cihaz bağlantı kararları"nda `allowed` artıyor.

### Eskalasyon
Teknik sorumlu **hemen** (saha toptan MQTT'siz).

## MqttProcessingErrors

### Etki
MQTT mesajları işlenirken hata alınıyor (> 0.1/sn): telemetri/durum verisi kaybolabilir (tank seviyesi, presence).

### Tanı
1. Loki: `{service="backend", level="error"} |~ "MQTT"` — hata mesajı ve payload.
2. Tek cihaz mı (bozuk firmware payload'ı, IOT-303.3 doğrulama) yoksa tümü mü (DB hatası: [DbPoolSaturated](database.md#dbpoolsaturated))?
3. Yakın zamanda firmware/şema değişikliği?

### Müdahale
Hatanın kaynağı bozuk cihazsa o cihazı inceleyin/bloke edin; DB kaynaklıysa ilgili runbook. Kod hatası ise geliştirici ekibe iş açın (payload örneğiyle).

### Doğrulama
`yakit_mqtt_processing_errors_total` artışı durur.

### Eskalasyon
Kalıcıysa geliştirici ekip.

## CriticalFieldAlarmsOpen

### Etki
Ürün içi (AI-507) **açık KRİTİK saha alarmı** sayısı > 20 ve düşmüyor: operasyon ekibi alarm kuyruğunu işlemiyor olabilir. Bu bir **altyapı** arızası değildir; bilgi (info) seviyesidir, sayfalama yapılmaz.

### Tanı
1. Grafana iş dashboard'u "Açık alarmlar"; rep-716 (`/reports/rep-716?status=OPEN,ACKNOWLEDGED,INVESTIGATING`) ile tipe göre kırılım.
2. Tek bir kök neden mi alarm yağmuru üretiyor (ör. bir şantiyenin tank seviyesi sensörü)? `rep-716-tip`.
3. Eskalasyon (NOTIF-1606) çalışıyor mu?

### Müdahale
İlgili şantiye yöneticilerine sahip oldukları alarmları hatırlatın; toplu yanlış-pozitifleri kapatın (`FALSE_POSITIVE`, AI-507 geri bildirimi).

### Doğrulama
Açık kritik alarm sayısı < 10.

### Eskalasyon
Operasyon yöneticisi (ürün içi süreç).
