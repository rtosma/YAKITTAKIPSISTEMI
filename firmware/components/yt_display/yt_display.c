#include "yt_display.h"

#include <string.h>

#include "esp_check.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

static const char *TAG = "ekran_hw";

#define I2C_TIMEOUT_MS 100
#define I2C_HZ 400000
#define RETRY_MS 5000

static yt_display_cfg_t s_cfg;
static i2c_master_dev_handle_t s_dev;
static TaskHandle_t s_task;
static portMUX_TYPE s_lock = portMUX_INITIALIZER_UNLOCKED; /* yalnız kısa kopya (196 bayt) */
static char s_lines[YT_TEXT_ROWS][YT_TEXT_LINE_MAX];

static esp_err_t send_cmds(const uint8_t *cmds, size_t n)
{
    uint8_t buf[32];
    if (n + 1 > sizeof buf) return ESP_ERR_INVALID_SIZE;
    buf[0] = 0x00; /* Co=0, D/C=0: komut dizisi */
    memcpy(buf + 1, cmds, n);
    return i2c_master_transmit(s_dev, buf, n + 1, I2C_TIMEOUT_MS);
}

static esp_err_t panel_init(void)
{
    const uint8_t init[] = {
        0xAE,                               /* kapalı */
        0xD5, 0x80,                         /* saat */
        0xA8, 0x3F,                         /* 64 satır */
        0xD3, 0x00, 0x40,                   /* kaydırma yok */
        0x8D, 0x14,                         /* SSD1306 yük pompası (SH1106 yok sayar) */
        0x20, 0x02,                         /* sayfa adresleme: iki denetleyicide de aynı */
        (uint8_t)(s_cfg.flip ? 0xA0 : 0xA1), (uint8_t)(s_cfg.flip ? 0xC0 : 0xC8),
        0xDA, 0x12,                         /* COM pinleri */
        0x81, s_cfg.contrast,
        0xD9, 0xF1, 0xDB, 0x40,             /* ön yük, VCOMH */
        0xA4, 0xA6,                         /* RAM'den göster, normal */
    };
    return send_cmds(init, sizeof init);
}

static esp_err_t panel_on(void)
{
    const uint8_t on[] = { 0xAF };
    return send_cmds(on, sizeof on);
}

static esp_err_t send_page(int page, const uint8_t *data)
{
    uint8_t col = s_cfg.sh1106 ? 2 : 0;
    const uint8_t addr[] = { (uint8_t)(0xB0 | page), (uint8_t)(col & 0x0F), (uint8_t)(0x10 | (col >> 4)) };
    ESP_RETURN_ON_ERROR(send_cmds(addr, sizeof addr), TAG, "sayfa adresi");
    static uint8_t buf[1 + YT_FB_W];
    buf[0] = 0x40; /* veri */
    memcpy(buf + 1, data, YT_FB_W);
    return i2c_master_transmit(s_dev, buf, sizeof buf, I2C_TIMEOUT_MS);
}

static void display_task(void *arg)
{
    static uint8_t fb[YT_FB_SIZE], shown[YT_FB_SIZE];
    static char lines[YT_TEXT_ROWS][YT_TEXT_LINE_MAX];
    bool ready = false, warned = false;
    esp_log_level_set("i2c.master", ESP_LOG_NONE); /* takılı olmayan ekran log'u doldurmasın */
    for (;;) {
        if (!ready) {
            bool ok = panel_init() == ESP_OK;
            if (ok) {
                memset(shown, 0, sizeof shown);
                for (int p = 0; ok && p < YT_FB_PAGES; p++) ok = send_page(p, shown + p * YT_FB_W) == ESP_OK;
                ok = ok && panel_on() == ESP_OK; /* RAM temizlendikten SONRA aç: açılışta çöp görünmesin */
            }
            if (!ok) {
                if (!warned) ESP_LOGW(TAG, "ekran yanıt vermiyor (0x%02X) — arka planda yeniden denenecek", s_cfg.i2c_addr);
                warned = true;
                vTaskDelay(pdMS_TO_TICKS(RETRY_MS));
                continue;
            }
            ESP_LOGI(TAG, "ekran hazır (%s, 0x%02X)", s_cfg.sh1106 ? "SH1106" : "SSD1306", s_cfg.i2c_addr);
            ready = true;
            warned = false;
        }
        taskENTER_CRITICAL(&s_lock);
        memcpy(lines, s_lines, sizeof lines);
        taskEXIT_CRITICAL(&s_lock);
        const char *p[YT_TEXT_ROWS];
        for (int i = 0; i < YT_TEXT_ROWS; i++) p[i] = lines[i];
        yt_fb_draw_text(fb, p);
        for (int pg = 0; pg < YT_FB_PAGES; pg++) {
            uint8_t *now = fb + pg * YT_FB_W, *was = shown + pg * YT_FB_W;
            if (memcmp(now, was, YT_FB_W) == 0) continue; /* yalnız değişen sayfalar (okuyucuya yer kalsın) */
            if (send_page(pg, now) != ESP_OK) {
                ESP_LOGW(TAG, "ekran bağlantısı koptu");
                ready = false;
                break;
            }
            memcpy(was, now, YT_FB_W);
        }
        if (ready) ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
    }
}

esp_err_t yt_display_start(i2c_master_bus_handle_t bus, const yt_display_cfg_t *cfg)
{
    s_cfg = *cfg;
    i2c_device_config_t dc = {
        .dev_addr_length = I2C_ADDR_BIT_LEN_7,
        .device_address = cfg->i2c_addr,
        .scl_speed_hz = I2C_HZ,
    };
    esp_err_t err = i2c_master_bus_add_device(bus, &dc, &s_dev);
    if (err != ESP_OK) return err;
    return xTaskCreate(display_task, "yt_display", 3072, NULL, tskIDLE_PRIORITY + 1, &s_task) == pdPASS ? ESP_OK
                                                                                                       : ESP_ERR_NO_MEM;
}

void yt_display_show(const char lines[YT_TEXT_ROWS][YT_TEXT_LINE_MAX])
{
    if (!s_task) return;
    taskENTER_CRITICAL(&s_lock);
    memcpy(s_lines, lines, sizeof s_lines);
    taskEXIT_CRITICAL(&s_lock);
    xTaskNotifyGive(s_task);
}
