#include "yt_net.h"

#include <stdlib.h>
#include <string.h>
#include <sys/time.h>

#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_netif_sntp.h"
#include "esp_timer.h"
#include "sdkconfig.h"
#include "yt_net_priv.h"

#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"
#if CONFIG_YT_NET_OPENETH
#include "esp_eth.h"
#include "esp_eth_mac_openeth.h"
#include "esp_system.h"
#include "soc/timer_group_reg.h"
#else
#include "esp_mac.h"
#include "esp_wifi.h"
#include "lwip/sockets.h"
#endif

static const char *TAG = "yt_net";

#define BACKOFF_MIN_MS 1000
#define BACKOFF_MAX_MS 30000 /* FW-1306 AC: ağ geri gelince 30 sn içinde bağlan */

static yt_net_config_t s_cfg;
static volatile bool s_up;
static volatile bool s_time_trusted;
static volatile yt_time_source_t s_time_source;
static volatile uint32_t s_time_net_seq; /* ağ saati her doğruladığında artar (FW-1312) */

#if YT_TLS_CUSTOM_CA
extern const char yt_tls_ca_pem_start[] asm("_binary_yt_tls_ca_pem_start");
const char *yt_net_tls_ca(void)
{
    return yt_tls_ca_pem_start;
}
#else
const char *yt_net_tls_ca(void)
{
    return NULL;
}
#endif

const yt_net_config_t *yt_net_cfg(void)
{
    return &s_cfg;
}

bool yt_net_is_up(void)
{
    return s_up;
}

/* ---------- saat ---------- */

static int64_t raw_now_ms(void)
{
    struct timeval tv;
    gettimeofday(&tv, NULL);
    return (int64_t)tv.tv_sec * 1000 + tv.tv_usec / 1000;
}

bool yt_time_trusted(void)
{
    return s_time_trusted;
}

yt_time_source_t yt_time_source(void)
{
    return s_time_source;
}

uint32_t yt_time_network_seq(void)
{
    return s_time_net_seq;
}

int64_t yt_time_now_ms(void)
{
    return s_time_trusted ? raw_now_ms() : 0;
}

static void network_confirmed(void)
{
    s_time_source = YT_TIME_NETWORK;
    s_time_trusted = true;
    s_time_net_seq++;
}

void yt_time_set_from_rtc(int64_t epoch_ms)
{
    if (epoch_ms <= 0 || s_time_source == YT_TIME_NETWORK) return; /* ağ saati her zaman üstündür */
    struct timeval tv = { .tv_sec = epoch_ms / 1000, .tv_usec = (epoch_ms % 1000) * 1000 };
    settimeofday(&tv, NULL);
    s_time_source = YT_TIME_RTC;
    s_time_trusted = true;
}

void yt_time_observe_server(int64_t server_ms)
{
    if (server_ms <= 0) return;
    int64_t drift = raw_now_ms() - server_ms;
    if (s_time_trusted && llabs(drift) <= 2000) {
        network_confirmed(); /* RTC'den gelen saat de böylece ağca doğrulanmış olur */
        return;
    }
    struct timeval tv = { .tv_sec = server_ms / 1000, .tv_usec = (server_ms % 1000) * 1000 };
    settimeofday(&tv, NULL);
    if (s_time_trusted) {
        ESP_LOGW(TAG, "saat sunucuya göre %lld ms kaymıştı, düzeltildi (kaynak: %s)", (long long)drift,
                 s_time_source == YT_TIME_RTC ? "RTC" : "ağ");
    } else {
        ESP_LOGI(TAG, "saat sunucuyla eşitlendi");
    }
    network_confirmed();
}

static void on_sntp(struct timeval *tv)
{
    if (!s_time_trusted) ESP_LOGI(TAG, "saat SNTP ile eşitlendi");
    else if (s_time_source == YT_TIME_RTC) ESP_LOGI(TAG, "saat SNTP ile doğrulandı (RTC'den açılmıştı)");
    network_confirmed();
}

/* ---------- bağlantı ---------- */

static void on_ip(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    if (id == IP_EVENT_STA_GOT_IP || id == IP_EVENT_ETH_GOT_IP) {
        const ip_event_got_ip_t *e = data;
        ESP_LOGI(TAG, "ağ hazır, IP " IPSTR, IP2STR(&e->ip_info.ip));
        s_up = true;
    } else if (id == IP_EVENT_STA_LOST_IP) {
        ESP_LOGW(TAG, "IP kaybedildi — çevrimdışı");
        s_up = false;
    }
}

#if CONFIG_YT_NET_OPENETH

int yt_net_rssi(void)
{
    return 0;
}

/* QEMU yazılım resetinde (esp_restart, panik, watchdog) zamanlayıcı grubunu sıfırlamaz; gerçek ESP32'de bu
 * sorun yok. Kurulu bir esp_timer alarmı yeni açılışta esp_timer_init kesmeyi bağladığı anda işleyiciden ÖNCE
 * gelip NULL çağırıyordu (InstrFetchProhibited → açılış döngüsü). Kesme yeni açılışta artık bekler durumda
 * olduğundan temizlik resetten ÖNCE yapılmalı: bütün reset yolları (esp_restart, panik, watchdog) son adımda
 * esp_restart_noos'u çağırır, bu yüzden ona bağlanılır (CMakeLists: -Wl,--wrap=esp_restart_noos). Shutdown
 * işleyicisi yetmez: panikte çalışmaz. */
extern void __real_esp_restart_noos(void) __attribute__((noreturn));

void IRAM_ATTR __attribute__((noreturn)) __wrap_esp_restart_noos(void)
{
    REG_CLR_BIT(TIMG_INT_ENA_TIMERS_REG(0), TIMG_LACT_INT_ENA);
    REG_WRITE(TIMG_INT_CLR_TIMERS_REG(0), TIMG_LACT_INT_CLR);
    __real_esp_restart_noos();
}

static esp_err_t link_start(void)
{
    esp_netif_config_t ncfg = ESP_NETIF_DEFAULT_ETH();
    esp_netif_t *netif = esp_netif_new(&ncfg);
    eth_mac_config_t mac_config = ETH_MAC_DEFAULT_CONFIG();
    eth_phy_config_t phy_config = ETH_PHY_DEFAULT_CONFIG();
    phy_config.autonego_timeout_ms = 100;
    esp_eth_mac_t *mac = esp_eth_mac_new_openeth(&mac_config);
    esp_eth_phy_t *phy = esp_eth_phy_new_dp83848(&phy_config);
    esp_eth_config_t config = ETH_DEFAULT_CONFIG(mac, phy);
    esp_eth_handle_t eth = NULL;
    esp_err_t err = esp_eth_driver_install(&config, &eth);
    if (err != ESP_OK) return err;
    esp_netif_attach(netif, esp_eth_new_netif_glue(eth));
    ESP_ERROR_CHECK(esp_event_handler_register(IP_EVENT, IP_EVENT_ETH_GOT_IP, on_ip, NULL));
    ESP_LOGI(TAG, "QEMU Ethernet (openeth) başlatılıyor");
    return esp_eth_start(eth);
}

/* ---------- kurulum kipi: QEMU'da WiFi yok, portal emüle Ethernet'ten açılır ---------- */

esp_err_t yt_net_setup_start(const char *ap_ssid, const char *ap_pass)
{
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    return link_start();
}

bool yt_net_setup_has_ap(void)
{
    return false;
}

const char *yt_net_setup_portal_url(void)
{
    return "/";
}

bool yt_net_setup_is_own_client(int sock)
{
    return true;
}

int yt_net_setup_scan(yt_net_ap_t *out, int max)
{
    if (max < 1) return 0;
    out[0] = (yt_net_ap_t){ .ssid = "QEMU \"ağ\"", .rssi = -50 };
    return 1;
}

yt_net_join_t yt_net_setup_join(const char *ssid, const char *pass, uint32_t timeout_ms)
{
    if (strcmp(pass, "yanlis-parola") == 0) return YT_JOIN_AUTH; /* uçtan uca test */
    for (uint32_t w = 0; w < timeout_ms && !s_up; w += 100) vTaskDelay(pdMS_TO_TICKS(100));
    return s_up ? YT_JOIN_OK : YT_JOIN_TIMEOUT;
}

#else

static int s_backoff_ms = BACKOFF_MIN_MS;
static esp_timer_handle_t s_reconnect;

int yt_net_rssi(void)
{
    wifi_ap_record_t ap;
    return (s_up && esp_wifi_sta_get_ap_info(&ap) == ESP_OK) ? ap.rssi : 0;
}

static void reconnect(void *arg)
{
    esp_wifi_connect();
}

static void on_wifi(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    if (id == WIFI_EVENT_STA_START) {
        esp_wifi_connect();
    } else if (id == WIFI_EVENT_STA_CONNECTED) {
        s_backoff_ms = BACKOFF_MIN_MS;
    } else if (id == WIFI_EVENT_STA_DISCONNECTED) {
        /* Bağlantı yokluğu beklenen durum: çevrimdışı moda geç, sessizce yeniden dene. */
        s_up = false;
        ESP_LOGW(TAG, "WiFi yok — %d sn sonra yeniden denenecek", s_backoff_ms / 1000);
        esp_timer_stop(s_reconnect);
        esp_timer_start_once(s_reconnect, (uint64_t)s_backoff_ms * 1000);
        s_backoff_ms = s_backoff_ms * 2 > BACKOFF_MAX_MS ? BACKOFF_MAX_MS : s_backoff_ms * 2;
    }
}

static esp_err_t link_start(void)
{
    if (!s_cfg.wifi_ssid[0]) {
        ESP_LOGE(TAG, "WiFi adı (wifi_ssid) yapılandırılmamış — ağ kapalı");
        return ESP_ERR_INVALID_STATE;
    }
    esp_netif_create_default_wifi_sta();
    wifi_init_config_t init = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&init));
    /* Parola yalnızca bizim NVS kaydımızda dursun: sürücü ikinci bir kopya yazmasın. */
    ESP_ERROR_CHECK(esp_wifi_set_storage(WIFI_STORAGE_RAM));
    const esp_timer_create_args_t t = { .callback = reconnect, .name = "wifi_retry" };
    ESP_ERROR_CHECK(esp_timer_create(&t, &s_reconnect));
    ESP_ERROR_CHECK(esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, on_wifi, NULL));
    ESP_ERROR_CHECK(esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, on_ip, NULL));
    ESP_ERROR_CHECK(esp_event_handler_register(IP_EVENT, IP_EVENT_STA_LOST_IP, on_ip, NULL));

    wifi_config_t wc = { 0 };
    strlcpy((char *)wc.sta.ssid, s_cfg.wifi_ssid, sizeof wc.sta.ssid);
    /* 64 haneli ham PSK alanı tam doldurur, sonlandırılmaz. */
    size_t pl = strlen(s_cfg.wifi_pass);
    memcpy(wc.sta.password, s_cfg.wifi_pass, pl < sizeof wc.sta.password ? pl : sizeof wc.sta.password);
    wc.sta.threshold.authmode = s_cfg.wifi_pass[0] ? WIFI_AUTH_WPA2_PSK : WIFI_AUTH_OPEN;
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &wc));
    ESP_LOGI(TAG, "WiFi \"%s\" ağına bağlanılıyor", s_cfg.wifi_ssid);
    return esp_wifi_start();
}

/* ---------- kurulum kipi (FW-1317) ---------- */

#define JOIN_OK_BIT BIT0
#define JOIN_FAIL_BIT BIT1

static esp_netif_t *s_ap;
static EventGroupHandle_t s_join;
static volatile bool s_joining;
static volatile uint8_t s_join_reason;

static void on_setup_event(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP) {
        s_up = true;
        xEventGroupSetBits(s_join, JOIN_OK_BIT);
    } else if (base == WIFI_EVENT && id == WIFI_EVENT_STA_DISCONNECTED) {
        s_up = false;
        s_join_reason = ((wifi_event_sta_disconnected_t *)data)->reason;
        if (s_joining) xEventGroupSetBits(s_join, JOIN_FAIL_BIT);
    } else if (base == WIFI_EVENT && id == WIFI_EVENT_AP_STACONNECTED) {
        ESP_LOGI(TAG, "kurulum ağına bir telefon bağlandı");
    }
}

esp_err_t yt_net_setup_start(const char *ap_ssid, const char *ap_pass)
{
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    s_join = xEventGroupCreate();
    s_ap = esp_netif_create_default_wifi_ap();
    esp_netif_create_default_wifi_sta();
    wifi_init_config_t init = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&init));
    ESP_ERROR_CHECK(esp_wifi_set_storage(WIFI_STORAGE_RAM));
    ESP_ERROR_CHECK(esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, on_setup_event, NULL));
    ESP_ERROR_CHECK(esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, on_setup_event, NULL));

    wifi_config_t ap = { 0 };
    strlcpy((char *)ap.ap.ssid, ap_ssid, sizeof ap.ap.ssid);
    strlcpy((char *)ap.ap.password, ap_pass, sizeof ap.ap.password);
    ap.ap.ssid_len = (uint8_t)strlen(ap_ssid);
    ap.ap.authmode = WIFI_AUTH_WPA2_PSK;
    ap.ap.max_connection = 2;
    ap.ap.channel = 1;
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_APSTA));
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_AP, &ap));
    ESP_LOGI(TAG, "kurulum ağı \"%s\" açılıyor (WPA2, parola ekranda)", ap_ssid);
    return esp_wifi_start();
}

bool yt_net_setup_has_ap(void)
{
    return true;
}

const char *yt_net_setup_portal_url(void)
{
    return "http://192.168.4.1/";
}

bool yt_net_setup_is_own_client(int sock)
{
    struct sockaddr_storage ss;
    socklen_t len = sizeof ss;
    esp_netif_ip_info_t ip;
    if (getsockname(sock, (struct sockaddr *)&ss, &len) != 0 || esp_netif_get_ip_info(s_ap, &ip) != ESP_OK) return false;
    uint32_t local;
    if (ss.ss_family == AF_INET) {
        local = ((struct sockaddr_in *)&ss)->sin_addr.s_addr;
    } else {
        /* Çift yığın dinleyici: IPv4 istemci ::ffff:a.b.c.d olarak görünür. */
        memcpy(&local, (uint8_t *)&((struct sockaddr_in6 *)&ss)->sin6_addr + 12, sizeof local);
    }
    return local == ip.ip.addr;
}

int yt_net_setup_scan(yt_net_ap_t *out, int max)
{
    if (s_joining || esp_wifi_scan_start(NULL, true) != ESP_OK) return 0;
    uint16_t n = 20;
    wifi_ap_record_t *rec = calloc(n, sizeof *rec);
    if (!rec || esp_wifi_scan_get_ap_records(&n, rec) != ESP_OK) n = 0; /* güçlüden zayıfa sıralı gelir */
    int count = 0;
    for (int i = 0; i < n && count < max; i++) {
        bool seen = rec[i].ssid[0] == '\0';
        for (int k = 0; k < count && !seen; k++) seen = strcmp(out[k].ssid, (char *)rec[i].ssid) == 0;
        if (seen) continue;
        strlcpy(out[count].ssid, (char *)rec[i].ssid, sizeof out[count].ssid);
        out[count].rssi = rec[i].rssi;
        out[count].open = rec[i].authmode == WIFI_AUTH_OPEN;
        count++;
    }
    free(rec);
    return count;
}

yt_net_join_t yt_net_setup_join(const char *ssid, const char *pass, uint32_t timeout_ms)
{
    wifi_config_t wc = { 0 };
    strlcpy((char *)wc.sta.ssid, ssid, sizeof wc.sta.ssid);
    size_t pl = strlen(pass); /* 64 haneli ham PSK sonlandırılmaz */
    memcpy(wc.sta.password, pass, pl < sizeof wc.sta.password ? pl : sizeof wc.sta.password);
    wc.sta.threshold.authmode = pl ? WIFI_AUTH_WPA2_PSK : WIFI_AUTH_OPEN;

    s_joining = false;
    esp_wifi_disconnect();
    vTaskDelay(pdMS_TO_TICKS(200));
    s_up = false;
    esp_err_t err = esp_wifi_set_config(WIFI_IF_STA, &wc);
    memset(&wc, 0, sizeof wc);
    if (err != ESP_OK) return YT_JOIN_AUTH;

    yt_net_join_t res = YT_JOIN_TIMEOUT;
    TickType_t end = xTaskGetTickCount() + pdMS_TO_TICKS(timeout_ms);
    s_joining = true;
    for (int tries = 0; tries < 3;) {
        xEventGroupClearBits(s_join, JOIN_OK_BIT | JOIN_FAIL_BIT);
        esp_wifi_connect();
        TickType_t now = xTaskGetTickCount();
        if ((int32_t)(end - now) <= 0) break;
        EventBits_t b = xEventGroupWaitBits(s_join, JOIN_OK_BIT | JOIN_FAIL_BIT, pdTRUE, pdFALSE, end - now);
        if (b & JOIN_OK_BIT) {
            res = YT_JOIN_OK;
            break;
        }
        if (!(b & JOIN_FAIL_BIT)) break;
        res = s_join_reason == WIFI_REASON_NO_AP_FOUND ? YT_JOIN_NO_AP : YT_JOIN_AUTH;
        tries++;
    }
    s_joining = false;
    ESP_LOGI(TAG, "kurulum: \"%s\" ağı %s (sebep %d)", ssid, res == YT_JOIN_OK ? "tamam" : "olmadı", res == YT_JOIN_OK ? 0 : s_join_reason);
    return res;
}

#endif

esp_err_t yt_net_start(const yt_net_config_t *cfg)
{
    s_cfg = *cfg;
    ESP_LOGI(TAG, "TLS kökü: %s", yt_net_tls_ca() ? "gömülü kurum CA'sı" : "ESP-IDF kök paketi");
    ESP_ERROR_CHECK(esp_netif_init());
    esp_err_t err = esp_event_loop_create_default();
    if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) return err;

    esp_sntp_config_t sntp = ESP_NETIF_SNTP_DEFAULT_CONFIG(CONFIG_YT_NTP_SERVER);
    sntp.sync_cb = on_sntp;
    esp_netif_sntp_init(&sntp);

    return link_start();
}
