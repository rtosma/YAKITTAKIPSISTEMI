#include "driver/ledc.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "yt_display.h"

#define TONE_HZ 2700       /* pasif piezo rezonansı civarı */
#define TONE_LOW_HZ 900    /* HATA'nın ilk sesi */
#define DUTY_ON 512        /* 10 bit, %50 */

static QueueHandle_t s_q;

static void tone(uint32_t hz)
{
    if (hz) ledc_set_freq(LEDC_LOW_SPEED_MODE, LEDC_TIMER_0, hz);
    ledc_set_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_0, hz ? DUTY_ON : 0);
    ledc_update_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_0);
}

static void buzzer_task(void *arg)
{
    yt_buzz_t b, next;
    bool have = false;
    for (;;) {
        if (!have) xQueueReceive(s_q, &b, portMAX_DELAY);
        have = false;
        const yt_buzz_pattern_t *p = yt_buzz_pattern(b);
        for (int i = 0; i < p->n; i++) {
            tone(i % 2 == 0 ? (b == YT_BUZZ_HATA && i == 0 ? TONE_LOW_HZ : TONE_HZ) : 0);
            if (xQueueReceive(s_q, &next, pdMS_TO_TICKS(p->ms[i])) == pdTRUE) {
                b = next; /* yeni olay: kalanı bırak */
                have = true;
                break;
            }
        }
        tone(0);
    }
}

esp_err_t yt_buzzer_start(int gpio)
{
    ledc_timer_config_t tc = {
        .speed_mode = LEDC_LOW_SPEED_MODE,
        .duty_resolution = LEDC_TIMER_10_BIT,
        .timer_num = LEDC_TIMER_0,
        .freq_hz = TONE_HZ,
        .clk_cfg = LEDC_AUTO_CLK,
    };
    esp_err_t err = ledc_timer_config(&tc);
    if (err != ESP_OK) return err;
    ledc_channel_config_t cc = {
        .gpio_num = gpio,
        .speed_mode = LEDC_LOW_SPEED_MODE,
        .channel = LEDC_CHANNEL_0,
        .timer_sel = LEDC_TIMER_0,
        .duty = 0,
    };
    err = ledc_channel_config(&cc);
    if (err != ESP_OK) return err;
    s_q = xQueueCreate(1, sizeof(yt_buzz_t));
    if (!s_q) return ESP_ERR_NO_MEM;
    return xTaskCreate(buzzer_task, "yt_buzzer", 2048, NULL, tskIDLE_PRIORITY + 1, NULL) == pdPASS ? ESP_OK : ESP_ERR_NO_MEM;
}

void yt_buzzer_play(yt_buzz_t b)
{
    if (s_q && b != YT_BUZZ_YOK) xQueueOverwrite(s_q, &b);
}
