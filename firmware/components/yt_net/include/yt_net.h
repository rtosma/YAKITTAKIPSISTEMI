/*
 * FW-1306 / FW-1307 / FW-1312 — Ağ bağlantısı, saat ve imzalı HTTP istemcisi.
 *
 * Bağlantı: WiFi istasyon (kimlik NVS'te), koparsa üstel geri çekilmeyle yeniden bağlanır
 * (1 sn → 5 dk). Bağlantı yokluğu HATA DEĞİL beklenen durumdur. QEMU testinde
 * (CONFIG_YT_NET_OPENETH) emüle Ethernet kullanılır. GSM/PPPoS sonraki adım.
 *
 * Saat: SNTP + sunucu yanıtlarındaki HTTP `Date` başlığı (ve heartbeat'teki serverTime).
 * Cihazda henüz RTC yok (FW-1312 DS3231 sonraki adım); sunucu ±30 sn dışındaki imzayı
 * reddettiği için saat güvenilir olmadan imzalı istek gönderilmez — önce imzasız
 * GET /health ile Date alınır.
 *
 * HTTP: her istek HMAC başlıklarıyla (rehber §2). HTTPS sertifikası ESP-IDF'in gömülü CA
 * paketiyle DOĞRULANIR; doğrulama kapatılamaz. Düz http:// yalnızca
 * CONFIG_YT_DEV_ALLOW_PLAINTEXT ile (QEMU/geliştirme) kabul edilir.
 * TLS belleği nedeniyle istekler sıralıdır (tek görev, tek bağlantı).
 */
#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

#define YT_NET_URL_MAX 128
#define YT_HTTP_RESP_MAX 4096

#define YT_HTTP_NO_RESPONSE (-1)
#define YT_HTTP_INSECURE (-2)
#define YT_HTTP_NOT_SENT (-3)

typedef struct {
    char base_url[YT_NET_URL_MAX];     /* ör. https://yakit.example.com/api/v1 */
    char device_id[64];
    char secret[129];
    char wifi_ssid[33];
    char wifi_pass[65];
} yt_net_config_t;

/** Ağ arayüzünü ve SNTP'yi başlatır. Bağlantı arka planda kurulur. */
esp_err_t yt_net_start(const yt_net_config_t *cfg);

/**
 * Sertifika doğrulamasının kökü (FW-1307): derlemede gömülen kurum içi CA (PEM, NUL sonlu) ya da NULL —
 * NULL ise ESP-IDF kök paketi kullanılır. Doğrulama hiçbir koşulda kapatılmaz.
 */
const char *yt_net_tls_ca(void);

/** IP alındı mı. */
bool yt_net_is_up(void);

/** WiFi sinyal gücü (dBm). Bilinmiyorsa / Ethernet'te 0. */
int yt_net_rssi(void);

/* ---------- kurulum kipi (FW-1317) ---------- */

/**
 * Cihazın kendi ağını (WPA2) açar; istenince bir saha ağına da katılır (AP + istasyon). Olağan
 * kiple (yt_net_start) aynı açılışta kullanılmaz. QEMU'da emüle Ethernet'tir (ağ açılmaz).
 */
esp_err_t yt_net_setup_start(const char *ap_ssid, const char *ap_pass);

/** Kendi ağı var mı (QEMU'da yok). */
bool yt_net_setup_has_ap(void);

/** Portalın adresi (yönlendirme için). */
const char *yt_net_setup_portal_url(void);

/** Bağlantı cihazın kendi ağından mı (katılınan saha ağından gelenler reddedilir). */
bool yt_net_setup_is_own_client(int sock);

typedef struct {
    char ssid[33];
    int8_t rssi;
    bool open;
} yt_net_ap_t;

/** Çevredeki ağlar (yinelenenler tek, güçlüden zayıfa). Birkaç saniye bekletir. */
int yt_net_setup_scan(yt_net_ap_t *out, int max);

typedef enum { YT_JOIN_OK = 0, YT_JOIN_NO_AP, YT_JOIN_AUTH, YT_JOIN_TIMEOUT } yt_net_join_t;

/** Ağa katılıp IP bekler (en çok timeout_ms). */
yt_net_join_t yt_net_setup_join(const char *ssid, const char *pass, uint32_t timeout_ms);

/* ---------- saat ---------- */

typedef enum {
    YT_TIME_NONE = 0,  /* bilinmiyor: imzalı istek ve çevrimdışı ikmal için saat yok */
    YT_TIME_RTC,       /* açılışta pilli harici RTC'den (FW-1312); ağ gelince doğrulanır */
    YT_TIME_NETWORK,   /* SNTP ya da imzalı sunucu yanıtı */
} yt_time_source_t;

/** Saat güvenilir mi: ağ (SNTP / sunucu) ya da geçerliliği denetlenmiş RTC. */
bool yt_time_trusted(void);

yt_time_source_t yt_time_source(void);

/** Ağ saati (SNTP ya da sunucu) sistem saatini her doğruladığında/düzelttiğinde artar. */
uint32_t yt_time_network_seq(void);

/** Açılışta RTC'den okunan saat (geçerliliği çağıranca denetlenmiş). Ağ saati varsa yok sayılır. */
void yt_time_set_from_rtc(int64_t epoch_ms);

/** Epoch ms (saat güvenilir değilse 0). */
int64_t yt_time_now_ms(void);

/** Sunucunun bildirdiği zaman (heartbeat serverTime, ms). Fark > 2 sn ise saat düzeltilir. */
void yt_time_observe_server(int64_t server_ms);

/* ---------- HTTP ---------- */

typedef struct {
    int status;                        /* HTTP durum kodu; <= 0: yanıt yok:
                                        *   YT_HTTP_NO_RESPONSE — gönderildi ama yanıt alınamadı (sunucu
                                        *     işlemiş OLABİLİR), YT_HTTP_NOT_SENT — hiç gönderilmedi
                                        *     (ağ yok, saat yok), YT_HTTP_INSECURE — şifresiz adres */
    char body[YT_HTTP_RESP_MAX];       /* NUL sonlu, gerekirse kesilir */
} yt_http_resp_t;

/**
 * İmzalı istek. path base_url'e eklenir ("/dispense/heartbeat"). body NULL → GET.
 * Saat güvenilir değilse önce eşitlemeyi dener; olmazsa status = -1.
 */
void yt_http_signed(const char *path, const char *body, yt_http_resp_t *resp);

/** FW-1317: imzasız istek (claim ve ulaşılabilirlik denetimi). base_url yt_net_start'tan bağımsızdır. */
void yt_http_unsigned(const char *base_url, const char *path, const char *body, yt_http_resp_t *resp);

#ifdef __cplusplus
}
#endif
