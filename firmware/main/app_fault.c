#include "app_fault.h"

#include <stdio.h>
#include <string.h>

#include "esp_log.h"
#include "esp_random.h"
#include "sdkconfig.h"
#include "yt_api.h"
#include "yt_fault.h"
#include "yt_net.h"
#include "yt_store.h"

static const char *TAG = "ariza";

#define RETRY_MIN_MS 5000
#define RETRY_MAX_MS 60000

typedef struct {
    uint32_t count;             /* 0 = bekleyen yok */
    char id[24];
    int64_t occurred_ms;        /* epoch; 0 = saat güvenilmezdi */
    double liters;
    double lpm;
    char session_id[YT_SESSION_ID_MAX];
    bool has_drift;             /* FW-1312: RTC_DRIFT */
    int64_t drift_ms;
    char reset_reason[24];      /* FW-1313: UNEXPECTED_RESET, en son görülen sebep */
} pending_t;

static yt_fault_t s_fault;
static pending_t s_pending[YT_FAULT__COUNT];
static yt_fault_type_t s_inflight;
static uint32_t s_inflight_count;
static int64_t s_next_ms;
static int s_fails;

void app_fault_init(void)
{
    const yt_fault_cfg_t cfg = {
        .no_flow_warn_ms = CONFIG_YT_NO_FLOW_WARN_S * 1000,
        .no_flow_cut_ms = CONFIG_YT_NO_FLOW_CUT_S * 1000,
        .max_lpm = CONFIG_YT_MAX_FLOW_LPM,
        .over_rate_ms = 1000,
        .settle_ms = 3000,
        .unexpected_pulses = CONFIG_YT_LEAK_PULSES,
        .unexpected_window_ms = 10000,
    };
    yt_fault_init(&s_fault, &cfg);
    if (yt_store_load_faults(s_pending, sizeof s_pending) != ESP_OK) {
        memset(s_pending, 0, sizeof s_pending);
        return;
    }
    for (int i = 1; i < YT_FAULT__COUNT; i++) {
        s_pending[i].id[sizeof s_pending[i].id - 1] = '\0';
        s_pending[i].session_id[sizeof s_pending[i].session_id - 1] = '\0';
        s_pending[i].reset_reason[sizeof s_pending[i].reset_reason - 1] = '\0';
        if (s_pending[i].count) ESP_LOGW(TAG, "bildirilmemiş arıza: %s (%u)", yt_fault_name(i), (unsigned)s_pending[i].count);
    }
}

static void new_id(char out[24])
{
    snprintf(out, 24, "f-%08x%08x", (unsigned)esp_random(), (unsigned)esp_random());
}

static void record(yt_fault_type_t type, const yt_session_t *s, double liters, double lpm, int64_t t)
{
    pending_t *p = &s_pending[type];
    if (p->count == 0) {
        memset(p, 0, sizeof *p);
        new_id(p->id);
        p->occurred_ms = yt_time_trusted() ? yt_time_now_ms() : 0;
        strlcpy(p->session_id, s->offline ? "" : s->session_id, sizeof p->session_id);
    }
    p->count++;
    p->liters = liters;
    p->lpm = lpm;
    if (yt_store_save_faults(s_pending, sizeof s_pending) != ESP_OK) ESP_LOGE(TAG, "bekleyen arıza kaydedilemedi");
    s_next_ms = t; /* anında bildir */
    s_fails = 0;
}

void app_fault_report_clock(yt_fault_type_t type, bool has_drift, int64_t drift_ms, int64_t t)
{
    if (type < YT_FAULT_RTC_NO_DEVICE || type >= YT_FAULT__COUNT) return;
    static const yt_session_t none; /* saat arızası bir ikmale bağlı değil */
    record(type, &none, 0, 0, t);
    s_pending[type].has_drift = has_drift;
    s_pending[type].drift_ms = drift_ms;
    if (yt_store_save_faults(s_pending, sizeof s_pending) != ESP_OK) ESP_LOGE(TAG, "bekleyen arıza kaydedilemedi");
}

void app_fault_report_reset(yt_reset_cause_t cause, const yt_session_t *s, int64_t t)
{
    if (!yt_reset_is_abnormal(cause)) return;
    /* Bildirilmeden üst üste gelen resetler aynı bildirimde sayılır (count): çökme döngüsü görünür kalır. */
    record(YT_FAULT_UNEXPECTED_RESET, s, 0, 0, t);
    strlcpy(s_pending[YT_FAULT_UNEXPECTED_RESET].reset_reason, yt_reset_name(cause), sizeof s_pending[0].reset_reason);
    if (yt_store_save_faults(s_pending, sizeof s_pending) != ESP_OK) ESP_LOGE(TAG, "bekleyen arıza kaydedilemedi");
}

void app_fault_update(yt_session_t *s, bool relay_on, uint32_t pulses, double lpm, double k_factor, int64_t t)
{
    yt_fault_type_t e = yt_fault_update(&s_fault, relay_on, pulses, lpm, t);
    switch (e) {
    case YT_FAULT_NO_FLOW:
        ESP_LOGE(TAG, "AKIŞ YOK: röle %d sn'dir açık, sayaçtan pals gelmedi — kesiliyor", CONFIG_YT_NO_FLOW_CUT_S);
        yt_session_on_meter_fault(s, true, t);
        record(e, s, 0, 0, t);
        break;
    case YT_FAULT_OVER_RATE:
        ESP_LOGE(TAG, "İMKÂNSIZ DEBİ: %.0f L/dk (sınır %d) — kesiliyor", lpm, CONFIG_YT_MAX_FLOW_LPM);
        yt_session_on_meter_fault(s, false, t);
        record(e, s, 0, lpm, t);
        break;
    case YT_FAULT_UNEXPECTED_FLOW: {
        double liters = k_factor > 0 ? yt_fault_leak_pulses(&s_fault) / k_factor : 0;
        ESP_LOGE(TAG, "İZİNSİZ AKIŞ: röle kapalıyken %.3f L, %.1f L/dk", liters, lpm);
        record(e, s, liters, lpm, t);
        break;
    }
    default:
        break;
    }
}

bool app_fault_leak(int64_t t)
{
    return yt_fault_leak_visible(&s_fault, t);
}

bool app_fault_no_flow_warning(int64_t t)
{
    return yt_fault_no_flow_warning(&s_fault, t);
}

bool app_fault_next_request(int64_t t)
{
    if (t < s_next_ms) return false;
    /* Önce kaçak/müdahale: en acil olan. */
    static const yt_fault_type_t order[] = { YT_FAULT_UNEXPECTED_FLOW, YT_FAULT_OVER_RATE, YT_FAULT_NO_FLOW,
                                             YT_FAULT_UNEXPECTED_RESET, YT_FAULT_RTC_LOST_POWER, YT_FAULT_RTC_DRIFT, YT_FAULT_RTC_INVALID,
                                             YT_FAULT_RTC_NO_DEVICE };
    _Static_assert(sizeof order / sizeof order[0] == YT_FAULT__COUNT - 1, "her arıza türü bildirim sırasında olmalı");
    for (size_t i = 0; i < sizeof order / sizeof order[0]; i++) {
        const pending_t *p = &s_pending[order[i]];
        if (!p->count) continue;
        yt_api_fault_t f = { .type = yt_fault_name(order[i]), .occurred_ms = p->occurred_ms, .session_id = p->session_id,
                             .liters = p->liters, .lpm = p->lpm, .count = p->count, .has_drift = p->has_drift,
                             .drift_ms = p->drift_ms, .reset_reason = p->reset_reason };
        strlcpy(f.id, p->id, sizeof f.id);
        char body[YT_API_BODY_MAX];
        if (!yt_api_body_device_fault(body, sizeof body, &f)) {
            s_pending[order[i]].count = 0; /* bozuk kayıt kuyruğu tıkamasın */
            continue;
        }
        if (!app_link_submit(LINK_FAULT, "/telemetry/device-fault", body)) return false;
        s_inflight = order[i];
        s_inflight_count = p->count;
        return true;
    }
    return false;
}

void app_fault_on_response(const yt_http_resp_t *r, int64_t t)
{
    pending_t *p = &s_pending[s_inflight];
    yt_api_outcome_t o = yt_api_parse_report(r->status);
    if (o == YT_API_RETRY) {
        int64_t wait = (int64_t)RETRY_MIN_MS << (s_fails < 4 ? s_fails : 4);
        s_fails++;
        s_next_ms = t + (wait > RETRY_MAX_MS ? RETRY_MAX_MS : wait);
        return;
    }
    /* Uçuştayken yenisi olduysa o ayrı bildirimdir (yeni kimlik). Önce kalıcı yazılır, sonra loglanır: log satırı
     * görüldüğünde kayıt NVS'tedir. (Arada güç kesilirse aynı faultId yeniden gider, sunucu DUPLICATE sayar.) */
    p->count = p->count > s_inflight_count ? p->count - s_inflight_count : 0;
    if (p->count) new_id(p->id);
    if (yt_store_save_faults(s_pending, sizeof s_pending) != ESP_OK) ESP_LOGE(TAG, "bekleyen arıza kaydedilemedi");
    if (o == YT_API_OK) ESP_LOGI(TAG, "arıza sunucuya bildirildi: %s (%u)", yt_fault_name(s_inflight), (unsigned)s_inflight_count);
    else ESP_LOGE(TAG, "arıza bildirimi reddedildi (HTTP %d): %s", r->status, yt_fault_name(s_inflight));
    s_fails = 0;
    s_next_ms = t;
}

void app_fault_on_network_up(int64_t t)
{
    s_fails = 0;
    s_next_ms = t;
}
