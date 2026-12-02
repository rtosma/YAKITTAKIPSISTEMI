#include "app_ota.h"

#include <stdlib.h>
#include <string.h>

#include "esp_app_desc.h"
#include "esp_app_format.h"
#include "esp_crt_bundle.h"
#include "esp_http_client.h"
#include "esp_log.h"
#include "esp_ota_ops.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "mbedtls/sha256.h"
#include "sdkconfig.h"
#include "yt_api.h"
#include "yt_mqtt.h"
#include "yt_net.h"
#include "yt_ota.h"
#include "yt_reader.h"
#include "yt_store.h"

static const char *TAG = "ota";

#define CHUNK 4096
#define CONNECT_TIMEOUT_MS 8000
#define READ_TIMEOUT_MS 1000      /* iptal bu aralıkla görülür */
#define STALL_MS 20000
#define CANCEL_WAIT_MS 3000
#define RETRY_MIN_MS 5000
#define RETRY_MAX_MS 60000

/* yt_ota_image_ok sabit konumlarla okur (çekirdek IDF'ye bağımlı değil). */
_Static_assert(sizeof(esp_image_header_t) + sizeof(esp_image_segment_header_t) == 32 &&
               offsetof(esp_image_header_t, chip_id) == 12 && offsetof(esp_app_desc_t, version) == 16 &&
               offsetof(esp_app_desc_t, project_name) == 48 && sizeof(esp_app_desc_t) + 32 == YT_OTA_HEADER_BYTES &&
               sizeof(((esp_app_desc_t *)0)->version) == YT_OTA_VERSION_MAX &&
               ESP_IMAGE_HEADER_MAGIC == 0xE9 && ESP_APP_DESC_MAGIC_WORD == 0xABCD5432 && ESP_CHIP_ID_ESP32 == 0,
               "ESP-IDF imaj düzeni değişti");

static yt_ota_t s_ota;
static yt_ota_state_t s_saved;
static bool s_save_failed;
static char s_pub[YT_OTA_PUB_HEX_LEN + 1];
static bool s_server_ok;
static void (*s_before_restart)(void);

static yt_ota_cmd_t s_job;              /* indirme görevinin kopyası */
static const esp_partition_t *s_slot;   /* yazılan pasif yuva */
static volatile bool s_cancel;
static int64_t s_cancel_ms;
static bool s_running;
static QueueHandle_t s_done_q;

static int64_t s_report_next_ms;
static int s_report_fails;
static char s_inflight_id[YT_OTA_ID_MAX];   /* uçuştayken sonuç değişirse yenisi ayrıca gider */
static uint8_t s_inflight;

static const char *running_version(void)
{
    return esp_app_get_description()->version;
}

static bool pending_verify(void)
{
    esp_ota_img_states_t st;
    return esp_ota_get_state_partition(esp_ota_get_running_partition(), &st) == ESP_OK && st == ESP_OTA_IMG_PENDING_VERIFY;
}

static void persist(void)
{
    if (!s_save_failed && memcmp(&s_saved, &s_ota.st, sizeof s_saved) == 0) return;
    esp_err_t err = yt_store_save_ota(&s_ota.st, sizeof s_ota.st);
    s_save_failed = err != ESP_OK;
    if (s_save_failed) ESP_LOGE(TAG, "güncelleme durumu yazılamadı: %s", esp_err_to_name(err));
    memcpy(&s_saved, &s_ota.st, sizeof s_saved);
}

void app_ota_init(void (*before_restart)(void))
{
    s_before_restart = before_restart;
    s_done_q = xQueueCreate(1, sizeof(yt_ota_dl_t));
    bool have = yt_store_load_ota(&s_saved, sizeof s_saved) == ESP_OK;
    yt_ota_init(&s_ota, have ? &s_saved : NULL);
    s_ota.health_timeout_ms = CONFIG_YT_OTA_HEALTH_TIMEOUT_S * 1000;
    /* İmajdaki anahtar öncelikli: NVS'e yazabilen biri güncelleme anahtarını değiştiremesin. */
    if (CONFIG_YT_OTA_PUBLIC_KEY[0]) strlcpy(s_pub, CONFIG_YT_OTA_PUBLIC_KEY, sizeof s_pub);
    else if (yt_store_get_secret("ota_pub", s_pub, sizeof s_pub) != ESP_OK) s_pub[0] = '\0';

    bool pending = pending_verify();
    yt_ota_on_boot(&s_ota, running_version(), pending);
    const esp_partition_t *run = esp_ota_get_running_partition();
    ESP_LOGI(TAG, "yuva %s, sürüm %s, donanım %s, güncelleme %s", run ? run->label : "?", running_version(),
             CONFIG_YT_HW_REVISION, s_pub[0] ? "açık" : "KAPALI (açık anahtar yok)");
    if (pending) {
        ESP_LOGW(TAG, "yeni imaj DENETİMDE: %d sn içinde sunucu ve sensörler doğrulanmazsa geri alınacak",
                 CONFIG_YT_OTA_HEALTH_TIMEOUT_S);
    } else if (s_ota.st.report == YT_OTA_REPORT_ROLLED_BACK) {
        ESP_LOGE(TAG, "GERİ ALINDI: %s çalışmadı (%s), eski sürümle devam", s_ota.st.report_version,
                 s_ota.st.report_reason);
    } else if (s_ota.st.phase == YT_OTA_WAITING) {
        ESP_LOGW(TAG, "bekleyen güncelleme: %s (deneme %u)", s_ota.st.cmd.version, s_ota.st.attempts);
    }
    if (have || pending) persist();
    else memcpy(&s_saved, &s_ota.st, sizeof s_saved);
}

void app_ota_boot_failed(void)
{
    if (!pending_verify()) return;
    ESP_LOGE(TAG, "yeni imaj öz-testi geçemedi — eski sürüme dönülüyor");
    esp_ota_mark_app_invalid_rollback_and_reboot();
}

void app_ota_command(const char *json, size_t len, bool busy, int64_t t)
{
    static yt_ota_cmd_t c;
    yt_ota_verdict_t v = YT_OTA_BAD_PAYLOAD;
    if (yt_ota_parse(json, len, &c)) {
        yt_ota_policy_t p = { .pub_hex = s_pub, .running_version = running_version(), .hw_rev = CONFIG_YT_HW_REVISION };
#if CONFIG_YT_DEV_ALLOW_PLAINTEXT
        p.allow_http = true;
#endif
        v = busy ? YT_OTA_BUSY : yt_ota_check(&c, &p);
    }
    yt_ota_accept_t a = yt_ota_accept(&s_ota, &c, v, t);
    if (a == YT_OTA_ACCEPTED) ESP_LOGW(TAG, "güncelleme kabul edildi: %s → %s", running_version(), c.version);
    else if (a == YT_OTA_DUPLICATE) ESP_LOGI(TAG, "güncelleme zaten işlendi: %s", c.version);
    else ESP_LOGE(TAG, "güncelleme REDDEDİLDİ (%s): %s", v == YT_OTA_OK ? "OTA_IN_PROGRESS" : yt_ota_verdict_name(v), c.version);
    s_report_next_ms = t;
    s_report_fails = 0;
    persist();
    if (c.command_id[0]) yt_mqtt_publish_ack(c.command_id, a != YT_OTA_REFUSED);
}

/* ---------- indirme ---------- */

/* Tamponu doldurana, bitene, iptal edilene ya da hatta takılana kadar. <0: iptal/ağ. */
static int read_full(esp_http_client_handle_t h, uint8_t *buf, int cap)
{
    int n = 0;
    TickType_t last = xTaskGetTickCount();
    while (n < cap) {
        if (s_cancel) return -1;
        int r = esp_http_client_read(h, (char *)buf + n, cap - n);
        if (r > 0) {
            n += r;
            last = xTaskGetTickCount();
        } else if (r == -ESP_ERR_HTTP_EAGAIN) {
            if (xTaskGetTickCount() - last >= pdMS_TO_TICKS(STALL_MS)) return -1;
        } else {
            return r == 0 && esp_http_client_is_complete_data_received(h) ? n : -1;
        }
    }
    return n;
}

static yt_ota_dl_t stream(esp_http_client_handle_t h, uint8_t *buf, esp_ota_handle_t *out)
{
    esp_err_t err = esp_http_client_open(h, 0);
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "bağlanılamadı: %s", esp_err_to_name(err));
        return YT_OTA_DL_NETWORK;
    }
    int64_t len = esp_http_client_fetch_headers(h);
    int status = esp_http_client_get_status_code(h);
    if (status != 200) { /* yönlendirme de izlenmez */
        ESP_LOGW(TAG, "HTTP %d", status);
        return YT_OTA_DL_NETWORK;
    }
    if (len > (int64_t)s_slot->size) return YT_OTA_DL_IMAGE;
    esp_http_client_set_timeout_ms(h, READ_TIMEOUT_MS);

    mbedtls_sha256_context sha;
    mbedtls_sha256_init(&sha);
    mbedtls_sha256_starts(&sha, 0);
    size_t total = 0;
    yt_ota_dl_t res = YT_OTA_DL_OK;
    for (;;) {
        int n = read_full(h, buf, CHUNK);
        if (n < 0) {
            res = YT_OTA_DL_NETWORK;
            break;
        }
        if (n == 0) break;
        if (total == 0) {
            /* Yanlış imaj (başka proje/sürüm/çip, hata sayfası) flash'a dokunmadan elenir. */
            if (!yt_ota_image_ok(buf, (size_t)n, esp_app_get_description()->project_name, s_job.version)) {
                res = YT_OTA_DL_IMAGE;
                break;
            }
            /* Sıralı yazım: sektörler yazıldıkça silinir, tüm yuvayı silmek döngüyü saniyelerce durdurmasın. */
            if (esp_ota_begin(s_slot, OTA_WITH_SEQUENTIAL_WRITES, out) != ESP_OK) {
                res = YT_OTA_DL_FLASH;
                break;
            }
        }
        total += (size_t)n;
        if (total > s_slot->size) {
            res = YT_OTA_DL_IMAGE;
            break;
        }
        mbedtls_sha256_update(&sha, buf, (size_t)n);
        if (esp_ota_write(*out, buf, (size_t)n) != ESP_OK) {
            res = YT_OTA_DL_FLASH;
            break;
        }
    }
    uint8_t hash[32];
    mbedtls_sha256_finish(&sha, hash);
    mbedtls_sha256_free(&sha);
    if (res != YT_OTA_DL_OK) return res;
    if (total == 0) return YT_OTA_DL_NETWORK;
    if (memcmp(hash, s_job.sha256, sizeof hash) != 0) {
        ESP_LOGE(TAG, "SHA-256 imzalı özetle tutmuyor (%u bayt) — kurulmadı", (unsigned)total);
        return YT_OTA_DL_HASH;
    }
    ESP_LOGI(TAG, "%u bayt indirildi, özet doğrulandı", (unsigned)total);
    return YT_OTA_DL_OK;
}

static yt_ota_dl_t download(void)
{
    s_slot = esp_ota_get_next_update_partition(NULL);
    if (!s_slot) return YT_OTA_DL_FLASH;
    esp_http_client_config_t hc = {
        .url = s_job.url,
        .timeout_ms = CONNECT_TIMEOUT_MS,
        .buffer_size = 2048,
        .disable_auto_redirect = true,
        .cert_pem = strncmp(s_job.url, "https://", 8) == 0 ? yt_net_tls_ca() : NULL,
        .crt_bundle_attach = strncmp(s_job.url, "https://", 8) == 0 && !yt_net_tls_ca() ? esp_crt_bundle_attach : NULL,
    };
    esp_http_client_handle_t h = esp_http_client_init(&hc);
    uint8_t *buf = malloc(CHUNK);
    esp_ota_handle_t ota = 0;
    yt_ota_dl_t res = h && buf ? stream(h, buf, &ota) : YT_OTA_DL_NETWORK;
    free(buf);
    if (h) esp_http_client_cleanup(h);
    if (res == YT_OTA_DL_OK) {
        esp_err_t err = esp_ota_end(ota); /* imajın kendi sağlama toplamı ve bölüt yapısı */
        if (err != ESP_OK) {
            ESP_LOGE(TAG, "imaj geçersiz: %s", esp_err_to_name(err));
            res = YT_OTA_DL_IMAGE;
        }
    } else if (ota) {
        esp_ota_abort(ota);
    }
    return res != YT_OTA_DL_OK && s_cancel ? YT_OTA_DL_CANCELLED : res;
}

static void download_task(void *arg)
{
    yt_ota_dl_t res = download();
    xQueueSend(s_done_q, &res, portMAX_DELAY);
    vTaskDelete(NULL);
}

static void start_download(int64_t t)
{
    s_job = s_ota.st.cmd;
    s_cancel = false;
    ESP_LOGI(TAG, "indiriliyor: %s (deneme %u)", s_job.version, s_ota.st.attempts);
    /* TLS el sıkışması için geniş yığın (app_link ile aynı). */
    if (xTaskCreate(download_task, "yt_ota", 10240, NULL, tskIDLE_PRIORITY + 2, NULL) == pdPASS) {
        s_running = true;
    } else {
        ESP_LOGE(TAG, "indirme görevi açılamadı (bellek)");
        yt_ota_on_download(&s_ota, YT_OTA_DL_NETWORK, t);
    }
}

static void finish_download(yt_ota_dl_t r, int64_t t)
{
    static const char *names[] = { "doğrulandı, boşta yeniden başlatılacak", "bırakıldı (ikmal önceliği)", "ağ hatası",
                                   "flash hatası", "özet tutmadı", "imaj uygun değil" };
    s_running = false;
    yt_ota_on_download(&s_ota, r, t);
    if (r == YT_OTA_DL_OK) ESP_LOGI(TAG, "indirme: %s", names[r]);
    else ESP_LOGW(TAG, "indirme: %s%s", names[r], s_ota.st.phase == YT_OTA_WAITING ? " — yeniden denenecek" : "");
    s_report_next_ms = t;
}

static void reboot_into_new(void)
{
    persist(); /* BOOTING önce yazılır: yeni imaj çökerse eski imaj geri alındığını buradan bilir */
    esp_err_t err = s_slot ? esp_ota_set_boot_partition(s_slot) : ESP_ERR_INVALID_STATE;
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "yeni yuva etkinleştirilemedi: %s", esp_err_to_name(err));
        yt_ota_on_activate_failed(&s_ota);
        return;
    }
    ESP_LOGW(TAG, "yeni sürümle yeniden başlatılıyor: %s (%s)", s_ota.st.cmd.version, s_slot->label);
    if (s_before_restart) s_before_restart();
    esp_restart();
}

static void roll_back(void)
{
    ESP_LOGE(TAG, "sağlık denetimi geçilemedi (%s) — GERİ ALINIYOR", s_ota.st.reason);
    persist();
    if (s_before_restart) s_before_restart();
    esp_err_t err = esp_ota_mark_app_invalid_rollback_and_reboot(); /* başarılıysa dönmez */
    ESP_LOGE(TAG, "geri alınamadı: %s — bu imajla devam", esp_err_to_name(err));
    esp_ota_mark_app_valid_cancel_rollback();
    yt_ota_on_rollback_failed(&s_ota);
}

void app_ota_update(bool busy, bool self_test_ok, int64_t t)
{
    yt_ota_dl_t r;
    if (s_running && xQueueReceive(s_done_q, &r, 0) == pdTRUE) finish_download(r, t);

    yt_ota_tick(&s_ota, busy, t);
    if (s_running && !s_cancel && yt_ota_must_cancel(&s_ota)) {
        ESP_LOGW(TAG, "indirme bırakılıyor: ikmal önceliği");
        s_cancel = true;
        s_cancel_ms = t;
    }
    if (!s_running && yt_ota_take_start(&s_ota, yt_net_is_up(), yt_reader_ok(), t)) {
        persist();
        start_download(t);
    }
    if (yt_ota_take_reboot(&s_ota, t)) reboot_into_new();

    yt_ota_health_t h = { .self_test_ok = self_test_ok, .server_ok = s_server_ok, .reader_ok = yt_reader_ok() };
    switch (yt_ota_health(&s_ota, &h, t)) {
    case YT_OTA_HEALTH_PASS:
        esp_ota_mark_app_valid_cancel_rollback();
        ESP_LOGI(TAG, "yeni sürüm doğrulandı ve KALICI: %s", running_version());
        s_report_next_ms = t;
        break;
    case YT_OTA_HEALTH_FAIL:
        roll_back();
        break;
    default:
        break;
    }
    persist();
}

void app_ota_on_server_ok(void)
{
    s_server_ok = true;
}

bool app_ota_blocks_link(int64_t t)
{
    return s_running && !(s_cancel && t - s_cancel_ms >= CANCEL_WAIT_MS);
}

/* ---------- bildirim ---------- */

bool app_ota_next_request(int64_t t)
{
    if (s_ota.st.report == YT_OTA_REPORT_NONE || t < s_report_next_ms) return false;
    char body[YT_API_BODY_MAX];
    if (!yt_ota_status_body(body, sizeof body, &s_ota, running_version())) {
        yt_ota_report_done(&s_ota);
        return false;
    }
    if (!app_link_submit(LINK_OTA, "/telemetry/firmware-status", body)) return false;
    strlcpy(s_inflight_id, s_ota.st.report_command_id, sizeof s_inflight_id);
    s_inflight = s_ota.st.report;
    return true;
}

void app_ota_on_response(const yt_http_resp_t *r, int64_t t)
{
    yt_api_outcome_t o = yt_api_parse_report(r->status);
    if (o == YT_API_RETRY) {
        int64_t wait = (int64_t)RETRY_MIN_MS << (s_report_fails < 4 ? s_report_fails : 4);
        s_report_fails++;
        s_report_next_ms = t + (wait > RETRY_MAX_MS ? RETRY_MAX_MS : wait);
        return;
    }
    const char *name = yt_ota_report_name((yt_ota_report_t)s_inflight);
    if (o == YT_API_OK) ESP_LOGI(TAG, "sonuç sunucuya bildirildi: %s", name);
    else ESP_LOGE(TAG, "sonuç bildirimi reddedildi (HTTP %d): %s", r->status, name);
    if (s_ota.st.report == s_inflight && strcmp(s_ota.st.report_command_id, s_inflight_id) == 0) {
        yt_ota_report_done(&s_ota);
        persist();
    }
    s_report_fails = 0;
}

void app_ota_on_network_up(int64_t t)
{
    s_report_fails = 0;
    s_report_next_ms = t;
}
