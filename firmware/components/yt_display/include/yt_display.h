/*
 * FW-1316 — 128×64 OLED (SSD1306 / SH1106, I2C) ve buzzer sürücüleri.
 *
 * İkisi de kendi düşük öncelikli görevinde çalışır: röleyi süren denetim döngüsü ekranı ya da
 * sesi HİÇ beklemez. Ekran takılı değilse ya da koparsa ikmal etkilenmez; sürücü arka planda
 * yeniden dener ve bağlanınca son mesajı çizer.
 */
#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "driver/i2c_master.h"
#include "esp_err.h"
#include "yt_ui.h"

typedef struct {
    uint8_t i2c_addr;   /* 0x3C (yaygın) veya 0x3D */
    bool sh1106;        /* 1,3" modüllerin çoğu SH1106'dır (sütun kayması 2) */
    bool flip;          /* 180° çevir */
    uint8_t contrast;   /* 0–255; açık havada en yüksek */
} yt_display_cfg_t;

/** Ekran görevini başlatır (RFID okuyucuyla aynı I2C hattı). Ekranın takılı olması şart değil. */
esp_err_t yt_display_start(i2c_master_bus_handle_t bus, const yt_display_cfg_t *cfg);

/** Gösterilecek satırlar (kopyalanır, beklemez). */
void yt_display_show(const char lines[YT_TEXT_ROWS][YT_TEXT_LINE_MAX]);

/** Pasif buzzer (LEDC/PWM). */
esp_err_t yt_buzzer_start(int gpio);

/** Kalıbı çal (beklemez). Çalan varsa yarıda kesilir: son olay önemlidir. */
void yt_buzzer_play(yt_buzz_t b);
