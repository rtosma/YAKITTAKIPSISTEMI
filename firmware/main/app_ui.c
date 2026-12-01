#include "app_ui.h"

#include <string.h>

#include "app_offline.h"
#include "esp_log.h"
#include "sdkconfig.h"
#include "yt_display.h"
#include "yt_ui.h"

static const char *TAG = "ekran";

/* Kısa kopmalar ve açılıştaki bağlantı süresi "çevrimdışı" sayılmaz (ekran yanıp sönmesin). */
#define NET_DOWN_SHOW_MS 15000

static yt_ui_t s_ui;
static char s_plate[24];
static char s_cutoff[40];
static double s_final_liters;
static int64_t s_net_seen_ms;
static char s_shown[YT_TEXT_ROWS][YT_TEXT_LINE_MAX];

void app_ui_start(i2c_master_bus_handle_t bus)
{
    yt_ui_init(&s_ui);
#if CONFIG_YT_DISPLAY_ENABLE
    yt_display_cfg_t cfg = {
        .i2c_addr = CONFIG_YT_DISPLAY_I2C_ADDR,
        .contrast = CONFIG_YT_DISPLAY_CONTRAST,
#if CONFIG_YT_DISPLAY_SH1106
        .sh1106 = true,
#endif
#if CONFIG_YT_DISPLAY_FLIP
        .flip = true,
#endif
    };
    if (bus && yt_display_start(bus, &cfg) != ESP_OK) ESP_LOGW(TAG, "ekran başlatılamadı");
#endif
#if CONFIG_YT_PIN_BUZZER >= 0
    if (yt_buzzer_start(CONFIG_YT_PIN_BUZZER) != ESP_OK) ESP_LOGW(TAG, "buzzer başlatılamadı");
#endif
}

void app_ui_set_plate(const char *plate)
{
    strlcpy(s_plate, plate ? plate : "", sizeof s_plate);
}

void app_ui_set_cutoff(const char *code)
{
    strlcpy(s_cutoff, code ? code : "", sizeof s_cutoff);
}

void app_ui_set_final_liters(double liters)
{
    s_final_liters = liters;
}

void app_ui_update(const app_ui_state_t *st, int64_t t)
{
    if (st->net_up) s_net_seen_ms = t;
    if (st->session->state == YT_S_REQUESTING) {
        s_plate[0] = '\0';
        s_cutoff[0] = '\0';
        s_final_liters = 0;
    }
    bool ended = st->session->state == YT_S_FINALIZING || st->session->state == YT_S_COMPLETED;
    yt_ui_in_t in = {
        .session = st->session,
        .liters = ended ? s_final_liters : st->liters,
        .lpm = st->lpm,
        .plate = s_plate,
        .cutoff_code = s_cutoff,
        .fault = st->fault,
        .estop = st->estop,
        .leak = st->leak,
        .no_flow_warning = st->no_flow_warning,
        .net_up = t - s_net_seen_ms < NET_DOWN_SHOW_MS,
        .setup_required = st->setup_required,
        .setup = st->setup,
        .setup_ssid = st->setup_ssid,
        .setup_pass = st->setup_pass,
        .pending = app_offline_pending(),
        .queue_fill = app_offline_fill_percent(),
    };
    in.offline_allowed = app_offline_available(&in.offline_limit);

    yt_msg_id_t id = yt_ui_select(&in, t);
    bool changed;
    bool idle = st->session->state == YT_S_IDLE && !st->estop && !st->fault && !st->leak && !st->setup_required &&
                st->setup == YT_UI_SETUP_OFF;
    yt_buzz_t b = yt_ui_update(&s_ui, id, idle, t, &changed);
    yt_buzzer_play(b);

    char lines[YT_TEXT_ROWS][YT_TEXT_LINE_MAX];
    memset(lines, 0, sizeof lines);
    yt_ui_lines(id, &in, lines);
    if (memcmp(lines, s_shown, sizeof lines) != 0) { /* akış sırasında litre/debi canlı */
        memcpy(s_shown, lines, sizeof lines);
        yt_display_show(lines);
    }
    /* Boştaki dönüşümlü mesajlar log'u doldurmasın: yalnız sesli ya da oturuma ait olanlar. */
    if (changed && (!idle || b != YT_BUZZ_YOK)) {
        /* Kurulum ağının parolası yalnızca ekranda: log'a satırların kendisi değil, kalıbı. */
        if (id == YT_MSG_SETUP_MODE) ESP_LOGI(TAG, "%s: %s | %s", yt_msg_get(id)->id, lines[0], lines[1]);
        else ESP_LOGI(TAG, "%s: %s | %s | %s | %s", yt_msg_get(id)->id, lines[0], lines[1], lines[2], lines[3]);
    }
}
