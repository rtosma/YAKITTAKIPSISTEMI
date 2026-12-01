#include "app_setup.h"

#include <stdlib.h>
#include <string.h>

#include "cJSON.h"
#include "esp_app_desc.h"
#include "esp_attr.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "esp_random.h"
#include "esp_system.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "sdkconfig.h"
#include "yt_net.h"
#include "yt_portal.h"
#include "yt_setup.h"
#include "yt_store.h"

static const char *TAG = "kurulum";

#define MAGIC 0x59544B55U
#define JOIN_TIMEOUT_MS 25000
#define DONE_SHOW_MS 5000       /* telefon sonucu görsün */

/* Yazılım resetinde korunur, enerji kesilince kaybolur: kurulum kipi kalıcı olamaz. */
static RTC_NOINIT_ATTR uint32_t s_flag;

typedef enum { P_OPEN = 0, P_BUSY, P_FAILED, P_DONE } phase_t;

static volatile phase_t s_phase;
static const char *volatile s_error = "";   /* sabit metinler: kopyalanmadan okunur */
static const char *volatile s_field = "";
static char s_ap_ssid[16];
static char s_ap_pass[YT_SETUP_AP_PASS_LEN + 1];
static char s_device_id[64];
static bool s_claimed;
static bool s_unsent;
static int64_t s_opened_ms;
static volatile int64_t s_done_ms;
static yt_setup_form_t s_form;              /* yalnız iş görevi çalışırken dolu */

bool app_setup_requested(void)
{
    bool yes = s_flag == MAGIC && esp_reset_reason() == ESP_RST_SW;
    s_flag = 0;
    return yes;
}

void app_setup_reboot(void)
{
    s_flag = MAGIC;
    esp_restart();
}

static int64_t now_ms(void)
{
    return esp_timer_get_time() / 1000;
}

static void mac_text(char out[18])
{
    uint8_t m[6];
    esp_read_mac(m, ESP_MAC_WIFI_STA);
    snprintf(out, 18, "%02X:%02X:%02X:%02X:%02X:%02X", m[0], m[1], m[2], m[3], m[4], m[5]);
}

/* ---------- iş: ağ → sunucu → kayıt ---------- */

static phase_t fail(const char *text, const char *field)
{
    ESP_LOGW(TAG, "olmadı: %s", text);
    s_error = text;
    s_field = field;
    return P_FAILED;
}

static bool save_network(void)
{
    esp_err_t e = yt_store_set_config("wifi_ssid", s_form.ssid);
    if (e == ESP_OK) e = yt_store_set_config("wifi_pass", s_form.pass);
    if (e == ESP_OK) e = yt_store_set_config("srv_url", s_form.srv_url);
    if (e == ESP_OK && s_form.tank[0]) e = yt_store_set_config("tank_name", s_form.tank);
    if (e == ESP_OK && s_form.mqtt_url[0]) {
        e = yt_store_set_config("mqtt_url", s_form.mqtt_url);
        if (e == ESP_OK) e = yt_store_set_config("mqtt_user", s_form.mqtt_user);
        if (e == ESP_OK) e = yt_store_set_secret("mqtt_pass", s_form.mqtt_pass);
    }
    if (e != ESP_OK) ESP_LOGE(TAG, "ayar yazılamadı: %s", esp_err_to_name(e));
    return e == ESP_OK;
}

static bool claim(yt_http_resp_t *resp)
{
    char body[384], mac[18], code[40];
    static yt_setup_claim_t c;
    mac_text(mac);
    if (!yt_setup_claim_body(body, sizeof body, &s_form, mac, CONFIG_IDF_TARGET, CONFIG_YT_HW_REVISION)) {
        fail("Form okunamadı.", "");
        return false;
    }
    ESP_LOGI(TAG, "eşleştiriliyor: %s (%s)", s_form.device_id, s_form.srv_url);
    yt_http_unsigned(s_form.srv_url, "/devices/claim", body, resp);
    yt_claim_outcome_t o = yt_setup_parse_claim(resp->status, resp->body, &c, code, sizeof code);
    memset(resp->body, 0, sizeof resp->body); /* secret yalnızca NVS'te kalsın */
    if (o != YT_CLAIM_OK) {
        ESP_LOGW(TAG, "eşleştirme: %s (HTTP %d)", code, resp->status);
        fail(yt_setup_claim_text(code), strcmp(code, "DEVICE_ID_TAKEN") == 0 ? "device"
                                        : strncmp(code, "CLAIM_", 6) == 0   ? "claim"
                                                                            : "server");
        return false;
    }
    /* Önceki kimliğin çevrimdışı yetkisi (başka firma olabilir) yeni kimliğe kalmasın: politika
     * yeniden alınana dek çevrimdışı ikmal kapalı. */
    if (s_claimed) {
        const yt_failopen_policy_t none = { 0 };
        yt_store_save_policy(&none);
    }
    /* Secret bir daha alınamayabilir: her şeyden önce o yazılır. */
    esp_err_t e = yt_store_save_credentials(c.device_id, c.secret);
    memset(c.secret, 0, sizeof c.secret);
    if (e == ESP_OK) e = yt_store_set_config("tenant_id", c.tenant_id);
    if (e == ESP_OK) e = yt_store_set_config("site_id", c.site_id);
    if (e != ESP_OK) {
        ESP_LOGE(TAG, "kimlik yazılamadı: %s", esp_err_to_name(e));
        fail("Cihazın belleğine yazılamadı. Teknik servise bildirin.", "");
        return false;
    }
    s_claimed = true;
    strlcpy(s_device_id, c.device_id, sizeof s_device_id);
    if (c.tank[0]) strlcpy(s_form.tank, c.tank, sizeof s_form.tank);
    ESP_LOGI(TAG, "eşleştirildi: %s", c.device_id);
    return true;
}

static phase_t run_job(void)
{
    switch (yt_net_setup_join(s_form.ssid, s_form.pass, JOIN_TIMEOUT_MS)) {
    case YT_JOIN_OK: break;
    case YT_JOIN_NO_AP: return fail("Bu adda bir WiFi ağı bulunamadı (cihaz yalnızca 2,4 GHz görür).", "ssid");
    case YT_JOIN_AUTH: return fail("WiFi ağına bağlanılamadı. Parolayı kontrol edin.", "pass");
    default: return fail("WiFi ağı adres vermedi. Sinyali ve modemi kontrol edin.", "ssid");
    }
    yt_http_resp_t *resp = calloc(1, sizeof *resp);
    if (!resp) return fail("Cihazın belleği yetmedi. Yeniden deneyin.", "");
    bool ok;
    if (s_form.claim[0]) {
        ok = claim(resp);
    } else {
        yt_http_unsigned(s_form.srv_url, "/health", NULL, resp);
        ok = resp->status == 200;
        if (!ok) fail("Sunucuya ulaşılamadı. Adresi ve internet bağlantısını kontrol edin.", "server");
    }
    free(resp);
    if (!ok) return P_FAILED;
    if (!save_network()) return fail("Cihazın belleğine yazılamadı. Teknik servise bildirin.", "");
    char tank[64] = "";
    yt_store_get_config("tank_name", tank, sizeof tank);
    if (!tank[0]) {
        return fail("Cihaz eşleştirildi ama tank adı yok. Paneldeki tank adını yazıp yeniden Kur'a basın (kod gerekmez).", "tank");
    }
    ESP_LOGI(TAG, "kurulum tamam — yeniden başlatılacak");
    s_done_ms = now_ms();
    return P_DONE;
}

static void job_task(void *arg)
{
    phase_t p = run_job();
    memset(&s_form, 0, sizeof s_form); /* faz değişmeden: yeni form gelip üzerine yazılmasın */
    s_phase = p;
    vTaskDelete(NULL);
}

/* ---------- portal (HTTP görevi) ---------- */

static size_t print(cJSON *j, char *buf, size_t cap)
{
    bool ok = j && cJSON_PrintPreallocated(j, buf, (int)cap, false);
    cJSON_Delete(j);
    return ok ? strlen(buf) : 0;
}

static void add_config(cJSON *j, const char *name, const char *key)
{
    char v[128] = "";
    yt_store_get_config(key, v, sizeof v);
    cJSON_AddStringToObject(j, name, v);
}

static size_t state_json(char *buf, size_t cap)
{
    static const char *names[] = { "open", "busy", "failed", "done" };
    phase_t p = s_phase;
    int64_t left = CONFIG_YT_SETUP_TIMEOUT_S - (now_ms() - s_opened_ms) / 1000;
    cJSON *j = cJSON_CreateObject();
    cJSON_AddStringToObject(j, "phase", names[p]);
    cJSON_AddStringToObject(j, "error", p == P_FAILED ? s_error : "");
    cJSON_AddStringToObject(j, "field", p == P_FAILED ? s_field : "");
    cJSON_AddStringToObject(j, "deviceId", s_device_id);
    cJSON_AddBoolToObject(j, "claimed", s_claimed);
    cJSON_AddStringToObject(j, "version", esp_app_get_description()->version);
    cJSON_AddNumberToObject(j, "left", (double)(left > 0 ? left : 0));
    add_config(j, "ssid", "wifi_ssid");
    char url[128] = "";
    yt_store_get_config("srv_url", url, sizeof url);
    cJSON_AddStringToObject(j, "server", url[0] ? url : CONFIG_YT_DEFAULT_SERVER);
    add_config(j, "tank", "tank_name");
    add_config(j, "mqtt", "mqtt_url");
    return print(j, buf, cap);
}

static size_t scan_json(char *buf, size_t cap)
{
    yt_net_ap_t *ap = calloc(12, sizeof *ap);
    int n = ap && s_phase != P_BUSY ? yt_net_setup_scan(ap, 12) : 0;
    cJSON *j = cJSON_CreateArray();
    for (int i = 0; i < n; i++) {
        cJSON *o = cJSON_CreateObject();
        cJSON_AddStringToObject(o, "ssid", ap[i].ssid);
        cJSON_AddNumberToObject(o, "rssi", ap[i].rssi);
        cJSON_AddBoolToObject(o, "open", ap[i].open);
        cJSON_AddItemToArray(j, o);
    }
    free(ap);
    return print(j, buf, cap);
}

static int reply(char *resp, size_t cap, int status, const char *error, const char *field)
{
    cJSON *j = cJSON_CreateObject();
    cJSON_AddStringToObject(j, "error", error);
    cJSON_AddStringToObject(j, "field", field);
    print(j, resp, cap);
    return status;
}

static int submit(const char *body, size_t len, char *resp, size_t cap)
{
    if (s_phase == P_BUSY || s_phase == P_DONE) return reply(resp, cap, 409, "Kurulum sürüyor, bekleyin.", "");
    yt_setup_ctx_t ctx = { .claimed = s_claimed, .default_device_id = s_device_id };
#if CONFIG_YT_DEV_ALLOW_PLAINTEXT
    ctx.allow_http = true;
#endif
    yt_setup_err_t e = yt_setup_parse(body, len, &ctx, &s_form);
    if (e == YT_SETUP_OK && s_form.claim[0] && s_claimed && s_unsent) {
        memset(&s_form, 0, sizeof s_form);
        return reply(resp, cap, 400,
                     "Cihazda sunucuya gönderilmemiş ikmal var; kimlik değiştirilemez. Önce yalnızca ağ ayarını yapın (kodu boş bırakın).", "claim");
    }
    if (e != YT_SETUP_OK) {
        memset(&s_form, 0, sizeof s_form);
        return reply(resp, cap, 400, yt_setup_err_text(e), yt_setup_err_field(e));
    }
    s_error = s_field = "";
    s_phase = P_BUSY;
    if (xTaskCreate(job_task, "yt_kurulum", 10240, NULL, tskIDLE_PRIORITY + 3, NULL) != pdPASS) {
        s_phase = P_OPEN;
        return reply(resp, cap, 409, "Cihazın belleği yetmedi. Yeniden deneyin.", "");
    }
    return reply(resp, cap, 202, "", "");
}

/* ---------- yaşam döngüsü ---------- */

void app_setup_start(bool unsent)
{
    uint8_t mac[6];
    esp_read_mac(mac, ESP_MAC_WIFI_STA);
    char secret[YT_SECRET_MAX];
    s_claimed = yt_store_load_credentials(s_device_id, sizeof s_device_id, secret, sizeof secret) == ESP_OK;
    memset(secret, 0, sizeof secret);
    if (!s_claimed) yt_setup_default_device_id(mac, s_device_id, sizeof s_device_id);
    s_unsent = unsent;
    yt_setup_ap_ssid(mac, s_ap_ssid, sizeof s_ap_ssid);
    yt_setup_ap_password(esp_fill_random, s_ap_pass);
    s_opened_ms = now_ms();

    static const yt_portal_cb_t cb = { .state = state_json, .scan = scan_json, .submit = submit };
    if (yt_net_setup_start(s_ap_ssid, s_ap_pass) != ESP_OK || yt_portal_start(&cb) != ESP_OK) {
        ESP_LOGE(TAG, "portal açılamadı");
        return;
    }
    ESP_LOGW(TAG, "KURULUM KİPİ: ağ \"%s\", %d sn sonra kapanır (%s)", s_ap_ssid, CONFIG_YT_SETUP_TIMEOUT_S,
             s_claimed ? "cihaz eşleştirilmiş" : "ilk kurulum");
}

void app_setup_update(int64_t t, void (*before_restart)(void))
{
    bool done = s_phase == P_DONE && t - s_done_ms >= DONE_SHOW_MS;
    bool expired = s_phase != P_BUSY && s_phase != P_DONE && t - s_opened_ms >= (int64_t)CONFIG_YT_SETUP_TIMEOUT_S * 1000;
    if (!done && !expired) return;
    ESP_LOGW(TAG, "%s — olağan kipe dönülüyor", done ? "kurulum bitti" : "süre doldu");
    yt_portal_stop();
    if (before_restart) before_restart();
    esp_restart();
}

yt_ui_setup_t app_setup_ui(const char **ssid, const char **pass)
{
    static const yt_ui_setup_t map[] = { YT_UI_SETUP_OPEN, YT_UI_SETUP_BUSY, YT_UI_SETUP_FAILED, YT_UI_SETUP_DONE };
    *ssid = s_ap_ssid;
    *pass = s_ap_pass;
    phase_t p = s_phase;
    /* Başarısızlık ekranı 8 sn; sonra ağ bilgisi yeniden görünsün. */
    static phase_t last;
    static int64_t since;
    if (p != last) last = p, since = now_ms();
    if (p == P_FAILED && now_ms() - since > 8000) return YT_UI_SETUP_OPEN;
    return map[p];
}
