# Hardware Integration Guide v1.0

**Hedef kitle:** pano/cihaz üreticileri ve saha firmware geliştiricileri (ESP32
pompa kontrolcüsü, ultrasonik tank probu, RFID terminali, LoRaWAN sensör).

Bu belge cihazın backend ile konuştuğu **iki kanalı** (HMAC korumalı HTTP ve
MQTT) ve her akışın tam sözleşmesini tanımlar. REST uçlarının etkileşimli
referansı ayrıca Swagger UI'da: **`/api-docs`** (dev) — bu belge o referansın
"donanım tarafı nasıl uygular" tamamlayıcısıdır (DOC-1201).

> **Sahaya kurulum / devreye alma:** adım adım prosedür, sayısal kabul kriterleri ve imzalı form için [SAHA_KURULUM.md](SAHA_KURULUM.md) (DOC-1206).
>
> **Sürüm politikası:** bu v1.0. Kırıcı bir protokol değişikliği yeni bir major
> sürüm (`telemetry/v2/...`, `Hardware Integration Guide v2.0`) ile gelir;
> v1 en az bir major sürüm daha desteklenir.

---

## 0. Hızlı başvuru

| Ne | Değer |
|---|---|
| REST taban yolu | `/api/v1` |
| MQTT broker | EMQX, MQTT **v5**, **`mqtts://<host>:8883`** (TLS, sertifika doğrulanır; §3.1) |
| MQTT kimlik | Kullanıcı = istemci = `deviceId`, parola secret'tan türetilir (§3.1) |
| Cihaz kimlik doğrulaması (HTTP) | HMAC-SHA256, 4 başlık (§2) |
| Cihaz secret'ı nereden | Tek seferlik **claim** akışı (§6) |
| Zaman damgası toleransı | ±30 saniye |
| Nonce ömrü | 120 saniye, cihaz başına tek kullanımlık |
| HTTP rate limit (cihaz) | `X-Device-ID` başına **300 istek / dakika** → `429` |
| Presence (ONLINE) TTL | 10 saniye — bkz. §3.4 |

---

## 1. Onboarding sırası (bir cihaz ilk kez sahaya çıktığında)

```
1. Portal (COMPANY_OWNER/SUPER_ADMIN)  ──►  POST /devices/claim-codes
   → tek kullanımlık, süreli "claim kodu" üretir (varsayılan 15 dk)

2. Saha teknisyeni / cihaz              ──►  POST /devices/claim
   { code, deviceId, serialNumber?, macAddress?, model?, hardwareRevision? }
   → yanıt: { deviceId, name, siteName, secret }   ← SECRET YALNIZCA BURADA
   Cihaz bu secret'ı güvenli (flash/secure element) saklar.

3. Cihaz artık HMAC üretebilir  ──►  §2'deki tüm HTTP uçları + §3'teki MQTT
```

Claim edilmemiş bir `deviceId`:
- HTTP'de `401 UNAUTHORIZED_DEVICE` alır (secret'ı olmadığı için geçerli HMAC
  zaten üretemez),
- MQTT'de yayınladığı paketler **sessizce düşürülür** (ne presence'a yansır ne
  telemetri olayı üretir).

---

## 2. HMAC-SHA256 HTTP Kimlik Doğrulaması (AUTH-202)

`security: []` etiketli tüm uçlar JWT değil, cihazın kendi HMAC imzasını
bekler. Her isteğe **dört başlık** eklenir:

| Başlık | İçerik |
|---|---|
| `X-Device-ID` | Cihazın claim'de aldığı kimlik (ör. `ESP32-PUMP-02`) |
| `X-Timestamp` | İsteğin oluşturulduğu an — **ms epoch** (`1788700000000`) **veya** ISO-8601 (`2026-09-06T10:00:00.000Z`) |
| `X-Nonce` | İstek başına benzersiz, rastgele değer — **16 bayt hex önerilir** |
| `X-Hardware-Signature` | Aşağıdaki imzanın **küçük harf hex** gösterimi |

### 2.1 İmzalanan dize

```
signString = <X-Timestamp> + "." + <X-Nonce> + "." + <rawBody>
signature  = HMAC_SHA256(signString, deviceSecret)   // hex, küçük harf
```

- `<rawBody>` = isteğin gövdesinin **birebir gönderilen bayt dizisi** (JSON'u
  imzaladıktan sonra tekrar serialize etme — aynı byte'ları gönder).
- **Gövdesiz istekler** (ör. `GET /telemetry/fail-open-policy`): `<rawBody>`
  yerine iki karakterlik `{}` dizesi imzalanır.
- Nonce imzaya **dahildir** — yakalanan geçerli bir paketin nonce'unu değiştirip
  tekrar göndermek imzayı bozar.

### 2.2 Referans üretim (Node.js — firmware'de eşdeğerini uygula)

```js
const crypto = require('crypto');

function signRequest(deviceSecret, bodyString /* '' veya JSON metni */) {
  const timestamp = Date.now().toString();
  const nonce = crypto.randomBytes(16).toString('hex');
  const rawBody = bodyString && bodyString.length > 0 ? bodyString : '{}';
  const signString = `${timestamp}.${nonce}.${rawBody}`;
  const signature = crypto.createHmac('sha256', deviceSecret)
    .update(signString).digest('hex');
  return {
    'X-Device-ID': 'ESP32-PUMP-02',
    'X-Timestamp': timestamp,
    'X-Nonce': nonce,
    'X-Hardware-Signature': signature,
  };
}
```

`curl` örneği (`/dispense/request-auth`):

```bash
BODY='{"rfidCardId":"CARD-881201","tankName":"Gebze Ana Tank (T-1)"}'
TS=$(node -e 'process.stdout.write(Date.now().toString())')
NONCE=$(node -e 'process.stdout.write(require("crypto").randomBytes(16).toString("hex"))')
SIG=$(node -e "process.stdout.write(require('crypto').createHmac('sha256',process.env.SECRET).update(process.argv[1]).digest('hex'))" "$TS.$NONCE.$BODY")

curl -sS -X POST http://<host>/api/v1/dispense/request-auth \
  -H "Content-Type: application/json" \
  -H "X-Device-ID: ESP32-PUMP-02" \
  -H "X-Timestamp: $TS" -H "X-Nonce: $NONCE" -H "X-Hardware-Signature: $SIG" \
  -d "$BODY"
```

### 2.3 Hata kodları

| HTTP | `error` | Anlamı / cihazın yapması gereken |
|---|---|---|
| 401 | `MISSING_HARDWARE_HEADERS` | Dört başlıktan biri eksik |
| 401 | `UNAUTHORIZED_DEVICE` | `deviceId` sistemde kayıtlı değil — claim akışını çalıştır |
| 403 | `DEVICE_BLOCKED` | Cihaz operatör tarafından bloke edilmiş — sahada müdahale gerekir |
| 400 | `INVALID_TIMESTAMP_FORMAT` | `X-Timestamp` ms sayısı ya da ISO tarih değil |
| 401 | `REPLAY_ATTACK_DETECTED` | Zaman damgası ±30 sn dışında (genelde **RTC kayması**). NTP/senkron gerekir; paketi güncel damgayla tekrar gönder |
| 401 | `INVALID_SIGNATURE_FORMAT` | `X-Hardware-Signature` geçerli hex değil |
| 401 | `INVALID_HARDWARE_SIGNATURE` | İmza tutmuyor — yanlış secret, yanlış imzalanan dize ya da body değiştirilmiş |
| 401 | `NONCE_REUSED` | Bu nonce bu cihazda 120 sn içinde zaten kullanıldı — her istekte yeni nonce üret |
| 429 | `TOO_MANY_REQUESTS` | Dakikada 300 isteği aştın — geri çekil (backoff) |

> **Ops görünürlüğü:** bir cihazdan 5 dakikada 5+ reddedilen paket gelirse
> sunucu alarm seviyesinde loglar (cihaz bloke edilmez, ama izlenir).

### 2.4 Secret rotasyonu (AUTH-202.3)

Operatör bir cihazın secret'ını uzaktan döndürebilir. Geçiş penceresi boyunca
**hem yeni hem eski** secret kabul edilir. Cihaz, MQTT komut kanalından
(`command/v1/{deviceId}`) yeni secret'ı alıp sakladıktan sonra yalnızca yeni
secret'la imzalamalıdır. Eski secret'la gelen istek kabul edilir ama sunucu
"hâlâ eski secret" uyarısı loglar.

### 2.5 HMAC imzalama test vektörleri (DOC-1202)

Aşağıdaki girdi/çıktı çiftleri backend'in **gerçek** doğrulama koduyla
(`hardwareAuthMiddleware.ts`: `HMAC_SHA256(timestamp + "." + nonce + "." + rawBody, deviceSecret)`)
üretilmiştir — firmware tarafı aynı girdilerle **birebir aynı** çıktıyı
üretmelidir. `deviceSecret` burada sahte/örnek bir değerdir — gerçek cihaz
secret'ınızı asla bir belgeye veya sürüm kontrolüne yazmayın.

**Vektör 1 — gövdesiz istek (ör. `GET /telemetry/fail-open-policy`):**

| Alan | Değer |
|---|---|
| `deviceSecret` | `ornek_test_gizli_anahtar_12345` |
| `X-Timestamp` | `1788700000000` |
| `X-Nonce` | `a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6` |
| `rawBody` | `{}` |
| imzalanan dize | `1788700000000.a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6.{}` |
| **beklenen `X-Hardware-Signature`** | `991aa39d17cc4e261a57861ef19a2fb1738b8e7a729d6b94f21749cf1e51dd86` |

**Vektör 2 — gövdeli istek (`POST /dispense/request-auth`):**

| Alan | Değer |
|---|---|
| `deviceSecret` | `ornek_test_gizli_anahtar_12345` |
| `X-Timestamp` | `1788700000000` |
| `X-Nonce` | `a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6` |
| `rawBody` | `{"rfidCardId":"CARD-881201","tankName":"Gebze Ana Tank (T-1)"}` |
| imzalanan dize | `1788700000000.a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6.{"rfidCardId":"CARD-881201","tankName":"Gebze Ana Tank (T-1)"}` |
| **beklenen `X-Hardware-Signature`** | `d621eddad2c20ba99ead9816370c8eeea773d2a90a4d120701f9222622c4911d` |

Doğrulama (Node.js, `crypto` çekirdek modülüyle — ek bağımlılık gerekmez):

```js
const crypto = require('crypto');
const sig = crypto.createHmac('sha256', 'ornek_test_gizli_anahtar_12345')
  .update('1788700000000.a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6.{}')
  .digest('hex');
console.assert(sig === '991aa39d17cc4e261a57861ef19a2fb1738b8e7a729d6b94f21749cf1e51dd86', 'Vektör 1 tutmuyor!');
```

Firmware tarafında (ör. mbedTLS `mbedtls_md_hmac`) aynı üç bileşeni
(`timestamp`, `nonce`, `rawBody`) noktayla birleştirip HMAC-SHA256 uygulayan
bir test fonksiyonu yazıp bu iki vektörle karşılaştırın — sonuç tutmuyorsa
sorun secret'ta değil, **birleştirme sırasında veya body serileştirmesindedir**
(ör. JSON alan sırası farklı, fazladan boşluk/satır sonu).

---

## 3. MQTT Telemetri Kanalı (IOT-301)

### 3.1 Bağlantı

- Broker: EMQX, **MQTT v5**, **`mqtts://<host>:8883`**. Sertifika zinciri ve ad (CN/SAN) **her zaman**
  doğrulanır; "sertifikayı atla" seçeneği yoktur. Kök: herkese açık CA'lar (ESP-IDF kök paketi) ya da
  derlemede gömülen kurum CA'sı. Doğrulanamayan broker'a bağlantı kurulmaz, kimlik bilgisi gönderilmez.
  Düz `1883` ve WebSocket `8083` yalnızca sunucunun kendi içindir (backend, araçlar).
- Kimlik **cihaz başınadır**; ayrıca dağıtılan bir MQTT parolası yoktur:

  ```
  kullanıcı adı = istemci kimliği (client id) = deviceId
  parola        = hex( HMAC_SHA256( "YT-MQTT-1:" + deviceId, deviceSecret ) )     küçük harf, 64 karakter
  ```

  Test vektörü: secret `ornek_test_gizli_anahtar_12345`, cihaz `ESP32-PUMP-01` →
  `8a82acb42dc1f14670b7319fafe5cecc394c793b610940b6894bfeb23be0de8d`.
  Secret'ın kendisi broker'a gitmez. Secret rotasyonunda (§2.4) geçiş penceresi boyunca iki secret'tan
  türeyen parola da geçerlidir.
- Broker her bağlantıda backend'e sorar ve cihazı **yalnızca** §3.2'deki kendi konularına sınırlar: başka
  cihazın/firmanın konusuna abone olamaz, yayın yapamaz, hiçbir cihaza komut gönderemez, `retain`
  kullanamaz. Kayıtsız ve bloke cihaz bağlanamaz. Reddedilen işlem MQTT v5'te `0x87 Not authorized`
  döner; v3.1.1'de yayın sessizce düşer, abonelik `0x80` alır.
- Backend yeniden başlarken yeni bağlantılar kısa süre (en çok ~15 sn) reddedilebilir; cihaz birkaç
  saniyede bir yeniden denemelidir. Açık bağlantılar etkilenmez.
- `MQTT_USERNAME` / `MQTT_PASSWORD` yalnızca backend'in kimliğidir ve bütün konulara yetkilidir:
  **cihaza ya da üçüncü tarafa verilmez.**
- `clean session = false`, QoS 1 önerilir (paket kaybını önlemek için).

### 3.2 Topic düzeni

```
telemetry/v1/{tenantId}/{siteId}/{deviceType}/{deviceId}/data     ← cihaz YAYINLAR (telemetri)
telemetry/v1/{tenantId}/{siteId}/{deviceType}/{deviceId}/status   ← cihaz YAYINLAR (ONLINE/OFFLINE, LWT)
command/v1/{deviceId}                                             ← cihaz ABONE OLUR (sunucu komutları)
```

- `{tenantId}` ve `{deviceId}`, cihazın claim kaydındaki değerlerle **birebir**
  eşleşmelidir. Topic'teki `tenantId`, cihazın kayıtlı olduğu tenant'tan
  farklıysa paket "tenant sahtekarlığı şüphesi" olarak loglanıp düşürülür.
- `{deviceType}`: `pump`, `tank`, `rfid`, `lorawan`, `gateway` … (serbest metin;
  yalnızca `lorawan` özel işlenir — bkz. §4).
- `{siteId}`: şantiye tanımlayıcısı (topic içinde tutarlı olması yeterli —
  korelasyon bu değere göre yapılır, ör. AI-501 debi↔tank analizi).

### 3.3 `/data` yükü

- **JSON** (varsayılan): serbest anahtar/değer, ör. pompa:
  `{"pumpId":"PUMP-01","litersDispensed":12.3,"flowRate":8.1}`.
- **Binary/hex** (`deviceType = lorawan`): bkz. §4.

### 3.4 `/status` ve presence (IOT-301.2)

- `/status` yüküne `ONLINE` veya `OFFLINE` (düz metin) yayınla.
- Sunucu `ONLINE` durumu **10 saniyelik TTL** ile tutar. Cihaz en az **her
  ~8-10 saniyede bir** `/data` veya `/status:ONLINE` yayınlamazsa durumu
  kendiliğinden `OFFLINE`'a düşer.
- **LWT (Last Will and Testament):** bağlanırken will mesajını
  `topic = telemetry/v1/{tenantId}/{siteId}/{deviceType}/{deviceId}/status`,
  `payload = OFFLINE`, `qos = 1`, `retain = false` olarak ayarla — ani kopmada
  broker bunu otomatik yayınlar, panel anında "OFFLINE" görür.

### 3.5 Çoklu backend replikası

Backend, telemetri topic'lerine **paylaşımlı abonelik** (`$share/...`) ile
abone olur: zero-downtime dağıtım sırasında birden fazla backend kopyası aynı
anda ayakta olsa bile her mesaj **yalnızca bir kez** işlenir. Cihaz tarafında
ek bir şey yapmana gerek yok.

### 3.6 Sunucu → cihaz komutları (`command/v1/{deviceId}`)

JSON: `{ "command": "<AD>", ...ek alanlar, "issuedAt": "<ISO>" }`. Bilinen komutlar:

| `command` | Ne zaman | Cihaz ne yapar |
|---|---|---|
| `FORCE_CUTOFF` | İkmal sırasında limit/süre aşımı ya da heartbeat zaman aşımı | Solenoidi/pompayı **derhal** kapat; `payload.reason`, `payload.sessionId` bilgi amaçlı |
| `SET_K_FACTOR` | Operatör K-faktör değişikliği talep etti (`commandId`, `newKFactor` sayı) | §5'teki ACK akışını çalıştır |
| `TIME_SYNC` | Cihazın imzaladığı `X-Timestamp`, sunucu saatinden **5 saniyeden fazla** sapıyor (IOT-307; henüz `AUTH-202.2`'nin 30 sn'lik sert reddine ulaşmadan, erkenden) | RTC'yi `payload.serverTime` (ISO 8601) ile eşitle; `payload.driftMs` bilgi amaçlı (+ = cihaz geride). Aynı cihaza 60 sn içinde tekrar basılmaz — kayıp mesaj varsa bir sonraki sapan istekte yeniden gelir |
| `OTA_UPDATE` | Firmware dağıtımı başlatıldı (IOT-306) | §9.5: imzayı doğrula, ACK/NACK yayınla, boşta kur, sonucu bildir |

**Komut protokolü — ack biçimi, zaman aşımı, idempotency (DOC-1202):** komutlar
İKİ ailededir. `FORCE_CUTOFF`/`TIME_SYNC` **"ateşle-ve-unut"**dur — MQTT QoS 1
teslimatına güvenilir, HTTP ACK **beklenmez**; idempotency, komutun kendisinin
**etkisiz-yineleme (idempotent)** olmasından gelir (`FORCE_CUTOFF` zaten kapalı
bir solenoidi tekrar kapatmak zararsızdır; `TIME_SYNC` 60 sn'lik soğuma
penceresiyle sınırlıdır — bkz. yukarıdaki tablo). Kalibrasyon komutu ise
**ACK/NACK beklenen** tek komut ailesidir ve kendi `commandId`'siyle (bkz. §5)
zaman aşımı + tekilliği yönetir:

```mermaid
sequenceDiagram
    participant Op as Operatör (portal)
    participant Sv as Sunucu
    participant Dv as Cihaz (firmware)

    Op->>Sv: POST /devices/{id}/calibration<br/>{newKFactor, reason}
    Sv->>Sv: calibration_commands satırı<br/>status=BEKLIYOR, sent_at=now()
    Sv-->>Dv: command/v1/{deviceId} (MQTT QoS 1)<br/>{command, commandId, newKFactor}
    Note over Sv,Dv: k_factor HENÜZ değişmedi

    alt Cihaz 5 dakika içinde yanıtlar
        Dv->>Dv: EEPROM/flash'a yaz
        Dv->>Sv: POST /telemetry/calibration-ack (HMAC)<br/>{commandId, status: ACK, appliedKFactor}
        Sv->>Sv: status=ONAYLANDI, k_factor=appliedKFactor
    else 5 dakika içinde yanıt yok
        Sv->>Sv: (30 sn'lik süpürücü) status=ZAMAN_ASIMI
        Sv-->>Op: WebSocket calibration:timeout
        Note over Op: Operatör tekrar dener veya soruşturur
    end
```

- **Ack formatı:** `{ commandId, status: 'ACK' | 'NACK', appliedKFactor? (ACK zorunlu), reason? (NACK) }`.
- **Referans firmware'in davranışı** (`firmware/`, FW-1307):
  - İkmal sürerken K **değiştirilmez**: `NACK` + `reason: "DISPENSE_IN_PROGRESS"` döner; o ikmalin
    litresi tutarsız olurdu. Operatör komutu ikmal bitince tekrar gönderir. Aralık dışı değerde
    `INVALID_K_FACTOR`, kalıcı bellek yazılamazsa `STORAGE_WRITE_FAILED` / `STORAGE_UNAVAILABLE`.
  - K önce uygulanıp kalıcı yazılır, sonra ACK gönderilir. ACK 5 dk içinde sunucuya hiç
    ulaştırılamazsa veya 404 alınırsa cihaz **eski K'ye döner** (sunucuda da değişmedi). Önceki bir
    deneme sunucuya ulaşıp yanıtı kaybolmuş olabilecekken gelen 404 ise "zaten işlendi" sayılır
    ve yeni K korunur.
  - **Bayat komut filtresi:** cihaz kalıcı MQTT oturumu kullandığı için broker, cihaz
    çevrimdışıyken gelen komutları saklayıp bağlanınca teslim eder. Bu yüzden `sessionId`
    taşıyan `FORCE_CUTOFF` yalnızca o oturum sürüyorsa uygulanır. `sessionId`'siz olan
    2 dk'dan, `TIME_SYNC` ve `OTA_UPDATE` 60 sn'den, `SET_K_FACTOR` 5 dk'dan eskiyse (`issuedAt`'e göre)
    yok sayılır. Bu yüzden sunucu her komuta `issuedAt` koymalıdır.
  - `commandId` taşıyan `FORCE_CUTOFF`/`TIME_SYNC` (IOT-305 kuyruğu) için cihaz
    `command/v1/{deviceId}/ack` topic'ine `{ "commandId", "status": "ACK" }` yayınlar; tanımadığı
    komuta `NACK`.
- **Zaman aşımı:** `BEKLIYOR` durumundaki bir komut `sent_at`'ten **5 dakika**
  sonra `ZAMAN_ASIMI`'na döner (30 sn'lik bir süpürücü kontrol eder). **Bu
  noktadan sonra gelen bir ACK/NACK artık kabul EDİLMEZ** — sunucu
  `CALIBRATION_COMMAND_NOT_FOUND` (404) ile reddeder, çünkü ACK sorgusu yalnızca
  hâlâ `BEKLIYOR` durumundaki komutları eşleştirir. Cihaz 5 dakikadan uzun süren
  bir gecikmeden sonra ACK göndermeye çalışırsa ve 404 alırsa, komutun zaten
  zaman aşımına uğradığını ve k-faktörün DEĞİŞMEDİĞİNİ bilmelidir — operatörün
  komutu yeniden göndermesi gerekir.
- **Idempotency:** ACK sorgusu yalnızca **hâlâ `BEKLIYOR`** durumundaki komutları
  eşleştirir (`WHERE id=commandId AND status='BEKLIYOR'`) — bu yüzden aynı
  `commandId` ile İKİNCİ bir ACK/NACK (ör. ağ tekrarı, kayıp yanıt sanılıp
  yeniden gönderme) **404 `CALIBRATION_COMMAND_NOT_FOUND` ile reddedilir**,
  sessizce yok sayılmaz. Cihaz firmware'i bu 404'ü **"muhtemelen zaten
  işlendi"** olarak yorumlamalı, hata saymamalıdır — yeniden denemeden önce
  önce gerçekten terminal bir durum mu (ONAYLANDI/REDDEDILDI/ZAMAN_ASIMI) diye
  komutun son durumunu (varsa) sorgulamalıdır.

---

## 4. LoRaWAN Binary Payload Formatı (IOT-302)

ChirpStack/TTN üzerinden gelen ultrasonik tank probu uplink'i. MQTT'de
`telemetry/v1/{tenantId}/{siteId}/lorawan/{deviceId}/data` topic'ine ya **düz
hex string** ya da ağ sunucusu zarfı yayınlanır:

```json
{ "data": "<hex>", "rxInfo": { "rssi": -95, "snr": 7.5 }, "devEUI": "AA11BB22CC33DD44", "fPort": 2 }
```

(`data` yerine `payloadHex` / `frmPayload` de kabul edilir; `rxInfo` yerine
düz `rssi`/`snr` alanları da okunur.)

### 4.1 Uplink düzeni — sürüm 1, `TANK_LEVEL` — **sabit 15 bayt**

| Ofset | Alan | Kodlama | Anlam |
|---:|---|---|---|
| 0 | `protocolVersion` | `uint8` | `0x01` |
| 1 | `messageType` | `uint8` | `0x01` = `TANK_LEVEL` |
| 2–3 | `distanceMm` | **`uint16` big-endian** | Probdan yakıt yüzeyine mesafe (mm), 0–65535 |
| 4–5 | `temperatureCentiC` | **`int16` big-endian (işaretli)** | Sıcaklık, 0.01 °C adımlı (`2350` = 23.50 °C; negatif olabilir) |
| 6–9 | `batteryVoltage` | **`float32` little-endian (IEEE-754)** | Batarya gerilimi, Volt |
| 10 | `statusFlags` | `uint8` bit alanı | `bit0` lowBattery, `bit1` sensorFault, `bit2` tiltAlarm |
| 11–14 | `uplinkCounter` | **`uint32` big-endian** | Cihaz frame sayacı (fCnt) — dedup / boşluk tespiti |

> Sensör alanları **big-endian** (`readInt16BE`/`readUInt16BE`), batarya
> gerilimi ise **little-endian float** (`readFloatLE`) — decoder ikisini de
> bu şekilde bekler. Karıştırma, ticket'ın belirttiği Buffer API'lerine göre
> bilinçlidir.

### 4.2 Çözülmüş çıktı

```json
{
  "protocolVersion": 1,
  "messageType": "TANK_LEVEL",
  "distanceMm": 1450,
  "temperatureC": 19.25,
  "batteryVoltage": 3.58,
  "lowBattery": false, "sensorFault": false, "tiltAlarm": false,
  "uplinkCounter": 11,
  "rssi": -95, "snr": 7.5,          // (zarftan geldiyse)
  "decodedAt": "2026-09-06T10:00:00.000Z"
}
```

### 4.3 Bozuk paket davranışı (`CorruptedPayloadException`)

Şu durumların hepsi paketi **bozuk** sayar ve sunucu o paketi tek başına
düşürür (aynı akıştaki diğer cihazların paketleri etkilenmez, presence/telemetri
olayı üretilmez, `warn` seviyesinde loglanır):

- Tek sayıda hex karakter / hex olmayan karakter / boş payload
- Uzunluk 15 bayt değil
- Bilinmeyen `protocolVersion` veya `messageType`
- Çözülen değer fiziksel olarak imkânsız: `batteryVoltage` NaN veya
  0–20 V dışında, `distanceMm` > 20000, sıcaklık −60…90 °C dışında

Cihaz tarafında yapılacak: CRC/uzunluk kontrolünü uygula, RTC ile damga tut,
frame sayacını monotonik artır.

---

## 5. Uzaktan Kalibrasyon — K-Faktör (FUEL-404.1)

> Uçtan uca sekans diyagramı (ACK/NACK, 5 dakikalık zaman aşımı, idempotency
> kuralları dahil) — bkz. **§3.6 "Komut protokolü"**, komut ailesi olarak
> kalibrasyonun tek ACK/NACK bekleyen komut türü olması nedeniyle orada
> tanımlanmıştır. Aşağıdaki metin aynı akışın kısa özetidir.

```
1. Operatör portal'dan  ──►  POST /devices/{deviceId}/calibration  { newKFactor, reason, referenceMeasurement? }
   → sunucu bir "kalibrasyon komutu" (commandId) oluşturur, k_factor HENÜZ değişmez.

2. Cihaz komutu alır (MQTT command kanalı veya bir sonraki telemetri yanıtı),
   yeni K-faktörü EEPROM/flash'a yazar, ve:

   POST /telemetry/calibration-ack        (HMAC)
   { "commandId": "...", "status": "ACK", "appliedKFactor": <cihazın FİİLEN uyguladığı değer> }
   veya reddediyorsa:
   { "commandId": "...", "status": "NACK", "reason": "..." }

3. Sunucu k_factor'ü YALNIZCA ACK üzerine günceller. ACK'te `appliedKFactor`
   ZORUNLUDUR — cihaz kendi ölçtüğünü bildirir (sunucunun gönderdiğiyle
   karşılaştırılır).
```

Geri alma: operatör `POST /devices/{deviceId}/calibration/rollback` ile bir
önceki K-faktöre döner (aynı ACK döngüsü tekrarlanır).

---

## 6. Cihaz Provisioning / Claim (IOT-304)

| Uç | Kimlik | Gövde | Yanıt |
|---|---|---|---|
| `POST /devices/claim-codes` | JWT (operatör) | `{ siteName, deviceName, tankName?, expiresInMinutes? }` | `{ code, expiresAt, ... }` |
| `POST /devices/claim` | **yok** (kod = kimlik) | `{ code, deviceId, serialNumber?, macAddress?, model?, hardwareRevision? }` | `{ deviceId, name, siteName, tenantId, tankName, mqttUrl, secret }` |

- `deviceId`: `^[A-Za-z0-9_-]{3,64}$`, global benzersiz, `X-Device-ID` ile birebir
  aynı olacak.
- `secret` **yalnızca claim yanıtında** döner, tekrar alınamaz. Kaybolursa
  operatör `POST /hardware-devices/{deviceId}/rotate-secret` ile yenisini üretir.
- Claim kodu: yüksek entropili, **tek kullanımlık**, süreli (varsayılan 15 dk).
  Geçersiz / süresi dolmuş kod `403` (`CLAIM_CODE_INVALID` / `CLAIM_CODE_EXPIRED`), kullanılmış kod
  `409` (`CLAIM_CODE_ALREADY_USED`), kayıtlı kimlik `409` (`DEVICE_ID_TAKEN`) döner.
- **Yanıt yolda kaybolursa** aynı cihaz (aynı `deviceId` **ve** aynı `macAddress`) kodun süresi içinde
  aynı isteği yineler; yeni secret alır, önceki geçersizdir. `macAddress` bu yüzden gönderilmelidir.
- `tankName`: kod üretilirken seçilen tank. Cihaz kaydına yazılır ve cihaza döner, sahada elle yazılmaz.
- `mqttUrl`: sunucuda `DEVICE_MQTT_URL` tanımlıysa broker adresi (gizli değildir). MQTT kimliği yanıtta
  yoktur: cihaz onu `secret`'tan türetir (§3.1).

### 6.1 Kurulum portalı (FW-1317)

Referans firmware'de servis düğmesine 5 sn basınca cihaz **kurulum kipiyle** yeniden başlar: kendi WPA2
ağını (`YAKIT-XXXXXX`) açar, parola her seferinde rastgeledir ve yalnızca cihaz ekranındadır. Teknisyen
telefonla bağlanır, açılan sayfaya WiFi, sunucu adresi ve eşleştirme kodunu yazar. Cihaz ağa katılır,
`POST /devices/claim` çağırır, ancak başarılıysa ayarları yazar ve yeniden başlar. Portal kurulum bitince
ya da 10 dk sonra kapanır; enerji kesilirse de kapanır. Bu kipte ikmal yapılmaz.

---

## 7. Çevrimdışı Toplu Senkronizasyon (IOT-303.1)

Bağlantısı kesilen bir cihaz ikmalleri yerelde biriktirir; bağlantı gelince:

```
POST /telemetry/sync-batch            (HMAC)
{
  "records": [
    {
      "localSequenceId": 1,                       // cihaz-yerel, monotonik artan, ZORUNLU
      "deviceTimestamp": "2026-09-06T09:12:00Z",  // ISO-8601, ZORUNLU
      "siteName": "Gebze Ana Şantiye",
      "vehiclePlate": "34 CTP 82",                // Türkiye plaka formatı
      "tankName": "Gebze Ana Tank (T-1)",
      "amountLiters": 320.5,
      "driverName": "...",        // opsiyonel
      "flowRateLpm": 48.2         // opsiyonel
    }
    // ... tek istekte en fazla 5000 kayıt
  ]
}
```

Yanıt **kayıt bazlıdır**:

```json
{
  "success": true,
  "summary": { "totalReceived": 3, "accepted": 2, "duplicateSkipped": 1, "failed": 0 },
  "results": [
    { "localSequenceId": 1, "status": "ACCEPTED", "transactionId": "tx-..." },
    { "localSequenceId": 2, "status": "DUPLICATE_SKIPPED", "transactionId": "tx-..." },
    { "localSequenceId": 3, "status": "ERROR", "error": "NEGATIVE_STOCK_DETECTED" }
  ]
}
```

- `(deviceId, localSequenceId)` ikilisi DB seviyesinde benzersiz — aynı batch'i
  tekrar göndermek ikinci bir mali kayıt **yaratmaz** (`DUPLICATE_SKIPPED`).
- Cihaz, kendi kuyruğundan **yalnızca `ACCEPTED` ve `DUPLICATE_SKIPPED`**
  kayıtları siler; `ERROR` olanları tutup mutabakata bırakır.
- Kısmi başarı da HTTP `200` döner — hatalar `results` içindedir.

---

## 8. Fail-Open Politikası (FUEL-410)

Cihaz, sunucuya erişemediği anlarda ikmale nasıl davranacağını bu politikadan
öğrenir. **Periyodik olarak çek ve yerelde önbelleğe al:**

```
GET /telemetry/fail-open-policy       (HMAC — gövdesiz, "{}" imzala)
→ {
    "success": true,
    "data": {
      "id": "failpolicy-…",                 // dağıtım takibi için (panelde "dağıtım bekliyor")
      "offlineDispenseAllowed": true,
      "failClose": false,                    // true ise offlineDispenseAllowed'ı EZER (tam fail-close)
      "maxLitersPerVehicle": 400,
      "maxDailyDispensesPerVehicle": 3,
      "whitelistFreshnessHours": 24
    }
  }
```

Çevrimdışı yetki için kart listeleri (ikisi de HMAC, gövdesiz):

```
GET /telemetry/rfid-whitelist?limit=40[&after=<son cardUid>]
→ { "success": true, "data": {
      "version": "800aacce8489dde7", "generatedAt": "<ISO>", "siteName": "Gebze Ana Şantiye",
      "totalCount": 312,
      "entries": [ { "cardUid": "04A1B2C3D4E5F6", "vehiclePlate": "34 CTP 82", "driverName": "Ahmet Yılmaz" } ],
      "nextCursor": "04A1B2C3D4E5F6"            // son sayfada null
} }

GET /telemetry/rfid-denylist
→ { "success": true, "data": { "version": "…", "deniedCardUids": [ "…" ] } }
```

- Whitelist, çevrimiçi yetkilendirmenin (§9.1) kurallarıyla **birebir** aynı süzülür:
  sürücü aktif, atanmış araç aktif, kart kara listede değil, araç bu şantiyenin ya da
  bu şantiyeye geçerli çapraz şantiye izni var (`crossSiteAuth` modülü açıksa). Kota,
  depo seviyesi gibi anlık kurallar listede yoktur. Çevrimdışıyken onların yerini
  politikanın araç başı litre ve günlük alım sınırları alır.
- `vehiclePlate` ve `siteName`, çevrimdışı ikmalin §7 `sync-batch` kaydı için gereklidir.
  Cihaz kart → plaka eşlemesini ve kendi şantiyesinin adını buradan öğrenir.
- Liste `cardUid`'e göre sıralıdır ve sayfalanır (cihazın yanıt tamponu birkaç KB):
  `nextCursor` null olana kadar `after` ile devam edilir. `version` TÜM listenin özetidir ve
  her sayfada aynıdır. Sayfalar arasında değişirse cihaz baştan başlar. Parametresiz istek
  tamamını döner.
- `version` yalnızca liste değişince değişir; cihaz aynı sürümü yeniden yazmaz.
- Denylist **whitelist'ten önce** uygulanır: kaybolan kart, cihaz çevrimdışıyken de çalışmaz.
- Çevrimdışı ikmaller `sync-batch` ile `type = 'Çevrimdışı Senkron'` ve
  `verification_status = DOĞRULAMA_BEKLIYOR` olarak kaydedilir. Raporlarda ayrı görünür
  ve operatör onayına düşer. Ayrı bir `offline_authorized` alanı **yoktur**: `sync-batch`
  yalnızca çevrimdışı yetkilendirilmiş ikmal taşır, işaret `type` alanıdır.

Uygulama kuralları (cihaz tarafında):
- `failClose = true` → sunucu yokken **hiç ikmal yok**.
- `offlineDispenseAllowed = true` ve whitelist önbelleği
  `whitelistFreshnessHours`'tan taze → araç başına `maxLitersPerVehicle` ve
  günde `maxDailyDispensesPerVehicle` sınırıyla ikmale izin ver.
- Bağlantı gelince biriken ikmalleri §7 (`sync-batch`) ile yükle.
- Politikayı `whitelistFreshnessHours`'tan **daha sık** çek ki eldeki kopya hep
  geçerli olsun.

---

## 9. RFID-Tetiklemeli Otomatik İkmal Oturumu (FUEL-401)

Üç uç da HMAC korumalı. Durum makinesi:
`AUTHORIZED → PUMPING → FINALIZING → COMPLETED` (+ `ABORTED`/`TIMED_OUT`).

**Cihaz (oturum) durum makinesi (DOC-1202):**

```mermaid
stateDiagram-v2
    [*] --> AUTHORIZED: POST /dispense/request-auth (kart okutuldu, yetki verildi)
    AUTHORIZED --> PUMPING: ilk POST /dispense/heartbeat
    AUTHORIZED --> ABORTED: cihaz/operatör iptal
    AUTHORIZED --> TIMED_OUT: heartbeat gelmedi (sunucu zaman aşımı)
    PUMPING --> PUMPING: sonraki heartbeat'ler (~5 sn)
    PUMPING --> FINALIZING: POST /dispense/finalize
    PUMPING --> ABORTED: cihaz/operatör iptal
    PUMPING --> TIMED_OUT: heartbeat gelmedi
    TIMED_OUT --> FINALIZING: kurtarma (bağlantı toparlanıp son totalizatör okumasıyla finalize edilir, zorla DOĞRULAMA_BEKLIYOR işaretlenir)
    FINALIZING --> COMPLETED: finalize başarılı, transactions'a yazıldı
    FINALIZING --> ABORTED: finalize sırasında geçersiz durum
    COMPLETED --> [*]
    ABORTED --> [*]
```

`TIMED_OUT`'tan `FINALIZING` DIŞINDA hiçbir geçiş yoktur — sunucu geçersiz bir
geçiş denemesini (`INVALID_STATE_TRANSITION`, §12) reddeder; cihaz durum
makinesini birebir bu diyagrama göre uygulamalıdır, aksi halde meşru bir
kurtarma denemesi bile reddedilir.

### 9.1 `POST /dispense/request-auth` — kart okutuldu

```
{ "rfidCardId": "CARD-881201", "tankName": "Gebze Ana Tank (T-1)" }
→ { "success": true, "data": {
      "sessionId": "dsess-...", "state": "AUTHORIZED",
      "vehiclePlate": "34 CTP 82", "driverName": "Ahmet Yılmaz",
      "maxAllowedLiters": 320
} }
```

`rfidCardId` = kartın UID'i, **büyük harf onaltılık, ayraçsız** (4 bayt `922E5832`,
7 bayt `04A1B2C3D4E5F6`). Örneklerdeki `CARD-881201` biçimi yalnızca seed/test verisidir.
Yeni bir kart sahada ilk okutulduğunda sunucu `CARD_UNKNOWN` döner ve panele
"Tanımsız RFID Kartı" uyarısını o UID ile düşürür; yönetici kartı oradan sürücüye
atayınca kayıt tamamlanır (ayrı bir kart okuyucuya gerek yok). Her okuma rastgele UID
üreten kartlar (telefon, banka kartı: 4 bayt, ilk bayt `08`) cihazda reddedilir.

Reddedilirse `details.error` makine-okunur: `CARD_UNKNOWN`, `DRIVER_INACTIVE`,
`NO_VEHICLE_ASSIGNED`, `VEHICLE_BLOCKED`, `NO_SITE_PERMISSION`,
`QUOTA_EXHAUSTED`, `TANK_NOT_FOUND`, `TANK_LOW`, `TANK_UNAVAILABLE` (IOT-501:
tank operatör tarafından **bakımda/devre dışı** işaretlenmiş — dolu olsa bile
ikmale kapalı) — cihaz her birine farklı bir LED/ekran mesajı gösterebilir.
`TANK_LOW`, tankın **ölü hacim düşüldükten sonraki** kullanılabilir stoğu
tükendiğinde de tetiklenir (INV-1501) — ham `current_level_liters` sıfırın
üstünde görünse bile.

### 9.2 `POST /dispense/heartbeat` — pompalama sırasında her ~5 sn

```
{ "sessionId": "...", "totalizerLiters": <KÜMÜLATİF totalizatör okuması>, "flowRateLpm": 48.2 }
→ { "success": true, "command": "CONTINUE", "state": "PUMPING", "serverTime": "<ISO 8601>" }
  veya
→ { "success": true, "command": "FORCE_CUTOFF", "reason": "MAX_LITERS_EXCEEDED", "serverTime": "<ISO 8601>" }
```

- `totalizerLiters` **sıfırlanmayan kümülatif** debimetre değeridir (bu
  heartbeat'te "akan miktar" değil).
- `serverTime` (IOT-307): sunucu saati, **HER** heartbeat yanıtında — komut
  beklemeden, cihazın RTC'sini pasif biçimde karşılaştırıp gerekirse kendi
  içinde düzeltmesi için. Sapma 5 sn'yi aşarsa AYRICA `TIME_SYNC` komutu da
  gelir (§3.6) — iki kanal birbirini tamamlar, biri kaybolursa diğeri kalır.
- İlk heartbeat oturumu `AUTHORIZED → PUMPING`'e geçirir ve o andaki okumayı
  başlangıç noktası olarak sabitler.
- **15 saniye** heartbeat gelmezse sunucu oturumu `TIMED_OUT` yapar ve
  `command/v1/{deviceId}` üzerinden `FORCE_CUTOFF` yayınlar — cihaz her iki
  kanaldan da (HTTP yanıtı + MQTT) kesme emri alabilmeli.

### 9.3 `POST /dispense/finalize` — ikmal bitti

```
{ "sessionId": "...", "endTotalizerLiters": <son okuma>, "reportedLiters": <cihazın kendi toplamı>, "idempotencyKey": "<cihaz üretir, sabit>",
  "recoveredAfterRestart": false, "meterFault": false }   // opsiyonel, bkz. aşağı (FW-1314, FW-1315)
→ { "success": true, "data": { ...transaction, "verification_status": "DOĞRULANDI" | "DOĞRULAMA_BEKLIYOR" } }
```

- **Asıl doğruluk kaynağı:** `endTotalizerLiters − startTotalizerLiters`.
  `reportedLiters` yalnızca **±%1** sapma kontrolü için kullanılır; sapma aşılırsa
  ya da oturum `TIMED_OUT`'tan kurtarıldıysa `verification_status =
  DOĞRULAMA_BEKLIYOR` (operatör onayına düşer).
- `idempotencyKey`: cihaz üretir ve ağ kesintisi sonrası **aynı** değerle tekrar
  gönderir — ikinci bir kayıt yaratılmaz, var olan idempotent olarak döner.
- `recoveredAfterRestart` (FW-1314): cihaz ikmal sürerken yeniden başladıysa
  (güç kesintisi, brown-out, panik) açılışta yarım oturumu NVS'ten kurtarır ve
  finalize'ı `true` ile gönderir. `endTotalizerLiters` o durumda son **NVS
  commit'idir**; arada akan en fazla bir commit aralığı (5 L) eksik olabilir.
  Sunucu böyle bir kaydı oturum zaman aşımına uğramamış olsa bile her zaman
  `DOĞRULAMA_BEKLIYOR` işaretler.
- `meterFault` (FW-1315): ikmal, akışmetre imkânsız debi gösterdiği için kesildiyse `true`.
  Ölçüm güvenilmez olduğundan kayıt her zaman `DOĞRULAMA_BEKLIYOR` işaretlenir.

---

## 9.4 Akışmetre, saat ve reset arızası / müdahale bildirimi (FW-1315, FW-1312, FW-1313)

`POST /telemetry/device-fault` (HMAC). Cihaz olayı **hemen** bildirir; bildiremezse kalıcı
bellekte saklayıp ağ gelince gönderir.

```json
{
  "faultId": "f-1a2b3c4d5e6f7081",
  "type": "UNEXPECTED_FLOW",
  "occurredAt": "2026-12-01T09:07:41.976Z",
  "sessionId": "dsess-…",
  "liters": 1.25, "flowRateLpm": 20.0, "count": 1
}
```

| `type` | Anlamı | Cihazın yaptığı | Alarm |
|---|---|---|---|
| `NO_FLOW` | Röle açık, süre doldu, sayaçtan hiç pals yok | Keser | `FLOW_METER_FAULT`, WARNING |
| `UNEXPECTED_FLOW` | Röle kapalıyken akış | Yerel sesli alarm | `UNAUTHORIZED_FLOW`, CRITICAL (§3'teki oturumsuz akışla aynı alarm) |
| `FLOW_RATE_IMPLAUSIBLE` | Fiziksel olarak imkânsız debi | Keser | `FLOW_METER_FAULT`, CRITICAL |
| `RTC_LOST_POWER` | Harici RTC'nin osilatörü durmuş (pil bitmiş/çıkarılmış) | Saat ağ gelene kadar güvenilmez; çevrimdışı yetki yok | `DEVICE_CLOCK_FAULT`, WARNING |
| `RTC_INVALID_TIME` | RTC bozuk ya da akla aykırı zaman gösterdi | Aynı | `DEVICE_CLOCK_FAULT`, WARNING |
| `RTC_NOT_RESPONDING` | RTC I2C'de yanıt vermiyor | Saat yalnızca ağdan | `DEVICE_CLOCK_FAULT`, WARNING |
| `RTC_DRIFT` | RTC ağ saatine göre kristal toleransından fazla kaymış (FW-1312) | Saati ve RTC'yi ağdan düzeltir | `DEVICE_CLOCK_FAULT`, WARNING; `clockDriftMs` (RTC − ağ, + = RTC ileride) olay ayrıntısında |
| `UNEXPECTED_RESET` | Cihaz anormal biçimde yeniden başladı (FW-1313). `resetReason` zorunlu: `PANIC`, `TASK_WATCHDOG`, `INTERRUPT_WATCHDOG`, `OTHER_WATCHDOG`, `BROWNOUT` | Röle kapalı açılır; yarım ikmal kurtarılıp onaya düşer, `sessionId` o oturumdur | `DEVICE_RESET`, WARNING. Çökme/watchdog bir alarmda, `BROWNOUT` (besleme) ayrı alarmda; `count` = bildirilemeden üst üste kaç reset (çökme döngüsü) |

- `faultId` tekrar gönderimde **aynı** kalır; ikinci gönderim `DUPLICATE` döner ve sayılmaz.
- Güç verme, harici reset ve yazılımla yeniden başlatma (OTA, kurulum) olağandır, bildirilmez; sebebi bilinmeyen açılış da bildirilmez.
- `occurredAt` yalnızca cihaz saati güvenilirse gönderilir. `count`: bildirilemeden biriken olay.
- Kiracı ve şantiye gövdeden değil, doğrulanmış cihaz kaydından alınır.
- `200` → bildirim silinir. `400` → gövde geçersiz, bırakılır. Diğer her yanıt → saklanır, yeniden denenir.

---

## 9.5 Firmware güncelleme — OTA (FW-1311 ↔ IOT-306)

Operatör dağıtımı başlatınca (`POST /firmware-rollouts`) ikmal yapmayan uygun cihazlara
`command/v1/{deviceId}` üzerinden gider:

```json
{
  "command": "OTA_UPDATE", "commandId": "8a7c…", "artifactId": "fwart-…",
  "version": "1.1.0", "hardwareRevision": "rev-1",
  "artifactUrl": "https://cdn.example.com/fw-1.1.0.bin",
  "sha256": "<64 hex>", "signature": "<base64>", "issuedAt": "2026-12-01T10:00:00.000Z"
}
```

**İmza.** ECDSA P-256 / SHA-256, DER, base64. İmzalanan metin (UTF-8, satır sonu `\n`, sonda satır sonu yok):

```
YAKITTAKIP-OTA-1
<version>
<hardwareRevision>
<sha256, küçük hex>
```

Sürüm, donanım ve özet birlikte imzalandığı için eski bir imaj yeni sürüm gibi ya da başka bir
donanıma sunulamaz. Adres imzaya girmez; içerik özetle zaten bağlıdır. İmza
`firmware/tools/ota-sign.mjs` ile çevrimdışı atılır, sunucu gizli anahtarı **bilmez**. Açık
anahtar cihaza üretimde yazılır; yazılmamışsa cihaz **her** güncellemeyi reddeder.

**Cihazın kuralları.**

- İmza indirmeden önce doğrulanır. Reddedilen komuta `NACK` yayınlanır ve sebep bildirilir.
- İkmal sürerken komut reddedilir (`DISPENSE_IN_PROGRESS`), indirme başlamaz. Süren indirme kart
  okununca bırakılır ve ikmalden sonra yeniden denenir. Yeniden başlatma yalnızca boşta yapılır.
- İndirilen baytların özeti ve imajın içindeki sürüm tutmadan yuva etkinleştirilmez; çalışan yuvaya
  hiç yazılmaz.
- Yeni imaj önce denetimdedir: 10 dk içinde sunucudan imzalı bir isteğe 2xx alamazsa ya da sensörleri
  çalışmazsa eski sürüme dönülür. İmaj çökerse bootloader kendisi döner.

**Sonuç: `POST /telemetry/firmware-status`** (HMAC)

```json
{
  "commandId": "8a7c…", "artifactId": "fwart-…", "version": "1.1.0",
  "status": "ROLLED_BACK", "reason": "SERVER_UNREACHABLE", "currentVersion": "1.0.0"
}
```

| `status` | Anlamı | Dağıtım satırı | `reason` |
|---|---|---|---|
| `INSTALLED` | Yeni imaj denetimi geçti, kalıcı | `BAŞARILI` | yok ya da `ALREADY_RUNNING` |
| `FAILED` | Kurulmadı, eski sürüm hiç bırakılmadı | `BAŞARISIZ` | `BAD_SIGNATURE`, `NO_PUBLIC_KEY`, `WRONG_HARDWARE`, `DOWNGRADE`, `INSECURE_URL`, `BAD_PAYLOAD`, `DISPENSE_IN_PROGRESS`, `OTA_IN_PROGRESS`, `SUPERSEDED`, `HASH_MISMATCH`, `BAD_IMAGE`, `DOWNLOAD_FAILED`, `FLASH_ERROR`, `ATTEMPTS_EXHAUSTED`, `ACTIVATE_FAILED`, `ROLLBACK_FAILED` (bu sonuncuda yeni imaj çalışmaya devam eder) |
| `ROLLED_BACK` | Kuruldu ama çalışmadı, eski sürüme dönüldü | `GERİ_ALINDI` | `BOOT_FAILED`, `SERVER_UNREACHABLE`, `READER_FAILED`, `SELF_TEST_FAILED` |

- Cihaz sonucu ulaştırana kadar saklar (güç kesilse de). `200` → silinir, `400` → bırakılır, diğer her
  yanıt → yeniden denenir.
- `currentVersion` her bildirimde cihaz kaydına yazılır.
- Komutun `ACK`'i yalnızca **kabul** demektir (satır `KURULUYOR`); kesin sonuç bu bildirimdir.
- **Aşamalar (%10 → %50 → %100) bu sonuca bağlıdır:** aşamadaki bütün cihazların sonucu belli olmadan
  sonrakine geçilmez. Başarısızlık ve geri alma oranı eşiği (%20) aşılır aşılmaz dağıtım `DURDURULDU`
  olur ve `FIRMWARE_ROLLOUT_HALTED` alarmı üretilir. Komutu kabul edip 24 saat sonuç bildirmeyen cihaz
  başarısız sayılır; geç gelen sonuç satırı düzeltir ama durmuş dağıtımı canlandırmaz.
- İkmal yapan cihaz ertelenir, aşama onun yüzünden atlanmaz. Operatör `POST /firmware-rollouts/{id}/halt`
  ile durdurabilir. Aynı donanım revizyonu için aynı anda tek dağıtım yürür (`409 ROLLOUT_IN_PROGRESS`).
- Alan sınırları (cihaz): `version` 31, `hardwareRevision` 64, `artifactUrl` 512 karakter; kimlik, sürüm
  ve revizyonda yalnızca harf, rakam ve `-_.+:/` (revizyonda boşluk da).

---

## 10. Operatör/portal uçları (bilgi — cihaz firmware'i çağırmaz)

JWT ile korunur, `HARDWARE_DEVICE_MANAGER_ROLES` (`SUPER_ADMIN`,
`COMPANY_OWNER`):

- `GET/POST /hardware-devices`, `POST /hardware-devices/{id}/{rotate-secret|block|unblock|relocate}`
- `POST/GET /devices/claim-codes`
- `POST /devices/{id}/calibration`, `.../calibration/{commandId}/approve`,
  `.../calibration/rollback`, `GET .../calibration-history`
- `POST /devices/{id}/test-intake`, `GET .../test-intakes` (FUEL-404.2 — referans kap ölçümü, teknisyen elle girer)
- `GET/POST /policies/fail-open`, `GET /policies/fail-open/{deployment-status|offline-ratio-alerts}`

---

## 10.1 Cihaz ekran ve buzzer mesajları (FW-1316 ↔ DOC-1207)

Pompa ekranı/buzzer mesajlarının **tek kaynağı** [operator/device-messages.json](operator/device-messages.json)'dır (16 harf × 4 satır, Türkçe karakter dahil; her mesajın ekran satırları, buzzer kalıbı, anlamı ve operatörün ne yapacağı).
Firmware bu dosyayı **derleme zamanında gömer**; [Operatör El Kitabı](OPERATOR_EL_KITABI.md) ve pompa özet kartı **bu dosyadan üretilir** — ekran metni yalnızca burada değiştirilir. Sunucunun cihaza döndürdüğü her hata kodu (`error`) bu katalogda bir mesaja karşılık gelir (CI'da doğrulanır).

---

## 11. Firmware kontrol listesi

- [ ] Claim akışı: kod al → `POST /devices/claim` (`macAddress` ile) → secret'ı güvenli sakla; kurulum portalı kalıcı açık kalmaz (§6.1)
- [ ] Her HTTP isteğinde 4 HMAC başlığı; her istekte **yeni nonce**
- [ ] RTC/NTP senkronu — zaman damgası ±30 sn içinde kalmalı
- [ ] Gövdesiz istekte `{}` imzala
- [ ] `429`/HMAC hatalarında exponential backoff
- [ ] MQTT: kimlik §3.1 (secret'tan türetilmiş parola), `clean=false`, QoS 1, LWT → `.../status` = `OFFLINE`
- [ ] Presence için ~8-10 sn'de bir `/data` veya `/status:ONLINE`
- [ ] `command/v1/{deviceId}`'a abone; `FORCE_CUTOFF` → solenoidi anında kes
- [ ] LoRaWAN: 15 baytlık düzen, big-endian sensör + LE float batarya, monotonik `uplinkCounter`
- [ ] Akışmetre arızası/müdahale: yerelde kes/alarm ver, `POST /telemetry/device-fault` ile bildir (§9.4)
- [ ] OTA: imzayı indirmeden önce doğrula, ikmale öncelik ver, denetimden geçmeyen imajı geri al, `POST /telemetry/firmware-status` ile bildir (§9.5)
- [ ] Çevrimdışı kuyruk: monotonik `localSequenceId`; yalnızca `ACCEPTED`/`DUPLICATE_SKIPPED` silinir
- [ ] `fail-open-policy`'yi `whitelistFreshnessHours`'tan sık çek ve önbelleğe al
- [ ] Kalibrasyon: yeni K-faktörü yaz → `calibration-ack` (`ACK` + `appliedKFactor`)
- [ ] Ekran/buzzer: `operator/device-messages.json` mesajlarını birebir göster (Türkçe karakterli özel font; 16×4)

---

## 12. Hata Kodları Sözlüğü (DOC-1202)

Bu belgedeki TÜM uçlarda karşılaşılabilecek makine-okunur `error` kodlarının
tek, konsolide referansı. Ekranda **ne gösterileceği** ayrı bir kaynaktan
gelir: [operator/device-messages.json](operator/device-messages.json) (§10.1)
her kodu bir ekran/buzzer mesajına eşler ve CI'da bu sözlükle tutarlılığı
doğrulanır — burada yalnızca **anlam ve nereden geldiği** var.

### 12.1 HMAC kimlik doğrulama (§2.3) — tüm HMAC korumalı uçlarda ortak

| HTTP | `error` | Anlamı |
|---|---|---|
| 401 | `MISSING_HARDWARE_HEADERS` | Dört HMAC başlığından biri eksik |
| 401 | `UNAUTHORIZED_DEVICE` | `deviceId` sistemde kayıtlı değil |
| 403 | `DEVICE_BLOCKED` | Cihaz operatör tarafından bloke edilmiş |
| 400 | `INVALID_TIMESTAMP_FORMAT` | `X-Timestamp` ms/ISO formatında değil |
| 401 | `REPLAY_ATTACK_DETECTED` | Zaman damgası ±30 sn dışında |
| 401 | `INVALID_SIGNATURE_FORMAT` | `X-Hardware-Signature` geçerli hex değil |
| 401 | `INVALID_HARDWARE_SIGNATURE` | İmza tutmuyor |
| 401 | `NONCE_REUSED` | Nonce 120 sn içinde tekrar kullanıldı |
| 429 | `TOO_MANY_REQUESTS` | Dakikalık istek limiti aşıldı |

### 12.2 Otomatik ikmal oturumu (§9) — `POST /dispense/*`

| HTTP | `error` | Anlamı |
|---|---|---|
| 403 | `CARD_UNKNOWN` | RFID kartı sisteme kayıtlı değil |
| 403 | `DRIVER_INACTIVE` | Kart sahibi sürücü aktif değil (İZİNLİ/PASİF) |
| 403 | `NO_VEHICLE_ASSIGNED` | Sürücüye atanmış araç yok |
| 403 | `VEHICLE_BLOCKED` | Araç bloke/bakımda |
| 403 | `NO_SITE_PERMISSION` | Araç bu şantiyede ikmal yapamaz (çapraz şantiye izni yok) |
| 403 | `QUOTA_EXHAUSTED` | Araç/dönem kotası tükendi |
| 404 | `TANK_NOT_FOUND` | Belirtilen ad+şantiye kombinasyonunda tank yok |
| 409 | `TANK_LOW` | Kullanılabilir stok (ölü hacim düşülmüş) sıfır/altında |
| 403 | `TANK_UNAVAILABLE` | Tank BAKIMDA/DEVRE_DIŞI — dolu olsa bile kapalı |
| 403 | `FUEL_TYPE_MISMATCH` | Araç yakıt tipi ile tank yakıt tipi uyuşmuyor |
| 409 | `SESSION_ALREADY_ACTIVE` | Bu pompada zaten devam eden bir oturum var |
| 404 | `SESSION_NOT_FOUND` | `sessionId` bilinmiyor veya süresi doldu |
| 409 | `INVALID_STATE_TRANSITION` | Durum makinesinde (§9 diyagramı) izin verilmeyen bir geçiş denendi |

### 12.3 Kalibrasyon (§5) — `POST /telemetry/calibration-ack`

| HTTP | `error` | Anlamı |
|---|---|---|
| 404 | `CALIBRATION_COMMAND_NOT_FOUND` | `commandId` bilinmiyor VEYA zaten terminal bir durumda (ONAYLANDI/REDDEDILDI/ZAMAN_ASIMI) — mükerrer ACK/geç ACK burada düşer |

### 12.4 LoRaWAN (§4.3) — telemetri decode

`CorruptedPayloadException` bir HTTP yanıtı DEĞİLDİR (MQTT tek yönlü) — paket
sessizce düşürülür ve sunucu tarafında `warn` loglanır; cihazın göreceği bir
`error` kodu yoktur. Firmware tarafında CRC/uzunluk kendi kendine doğrulanmalı.

---

*Bu belge kaynağı: `docs/HARDWARE_INTEGRATION_GUIDE.md`. Uçların birebir
şema/örnek referansı: `/api-docs` (Swagger UI). Sırların yönetimi:
`docs/SECRETS.md`.*
