/*
 * FW-1312 — Harici DS3231 RTC: kayıt çözümü (BCD ↔ UTC epoch), geçerlilik kararı ve ağ saatiyle
 * karşılaştırma. Donanımdan bağımsız (host testli); I2C erişimi main/app_clock.c'de.
 *
 * Tüm zamanlar UTC. DS3231 1 sn çözünürlüklüdür; okunan saniye [S, S+1) aralığını temsil eder.
 */
#pragma once

#include <stdbool.h>
#include <stdint.h>

#define YT_DS3231_ADDR 0x68
#define YT_DS3231_REG_TIME 0x00      /* 7 bayt: sn dk sa haftagünü gün ay(+yüzyıl) yıl */
#define YT_DS3231_REG_CONTROL 0x0E
#define YT_DS3231_REG_STATUS 0x0F
#define YT_DS3231_CONTROL_EOSC 0x80  /* 1 ise osilatör PİLDE DURUR — her zaman 0 tutulur */
#define YT_DS3231_STATUS_OSF 0x80    /* osilatör bir ara durdu (pil bitti/çıkarıldı, hiç ayarlanmadı) */

typedef enum {
    YT_RTC_OK = 0,
    YT_RTC_NO_DEVICE,   /* I2C yanıt vermedi */
    YT_RTC_LOST_POWER,  /* OSF: zaman sürekliliği kopmuş */
    YT_RTC_BAD_VALUE,   /* BCD ya da alan aralığı bozuk */
    YT_RTC_IMPLAUSIBLE, /* bilinen son doğru zamandan geride ya da akla aykırı ileride */
} yt_rtc_status_t;

/** Proleptik Gregoryen takvimde 1970-01-01'den gün sayısı. */
int64_t yt_rtc_days_from_civil(int y, unsigned m, unsigned d);

/** 7 zaman kaydı → epoch sn. 12 saat kipi desteklenir. Bozuk BCD / aralık dışı: false. */
bool yt_ds3231_decode(const uint8_t r[7], int64_t *epoch_s);

/** epoch sn → 7 zaman kaydı (24 saat kipi). 2000–2199 dışı: false. */
bool yt_ds3231_encode(int64_t epoch_s, uint8_t r[7]);

/**
 * Okunan değer güvenilir mi. floor_s: bundan önceki bir zaman olamaz (derleme zamanı ve ağın son
 * doğruladığı zamanın büyüğü). Üst sınır floor_s + 30 yıl. OK ise *epoch_s = okunan saniye.
 */
yt_rtc_status_t yt_rtc_assess(const uint8_t r[7], uint8_t status_reg, int64_t floor_s, int64_t *epoch_s);

/**
 * İzin verilen kayma: DS3231 0–40 °C'de ±2 ppm, −40–85 °C'de ±3.5 ppm. Saha payıyla 5 ppm ×
 * RTC'nin son ayarlanmasından geçen süre + 2 sn (okuma çözünürlüğü ve ağ saati belirsizliği).
 */
int64_t yt_rtc_drift_allowance_ms(int64_t since_set_s);

typedef struct {
    bool write;        /* ağ saati RTC'ye yazılmalı */
    bool drift_fault;  /* kayma kristal toleransını aştı: RTC arızalı/yanlış */
    int64_t drift_ms;  /* RTC − ağ (pozitif: RTC ileride); yalnız status OK iken anlamlı */
} yt_rtc_sync_t;

/**
 * Ağ (SNTP / sunucu) saati elde varken RTC'nin durumu. rtc_ms okunan saniyenin ortası
 * (S*1000+500). set_s: RTC'nin son yazıldığı an (0 = bilinmiyor → kayma yargılanmaz, yazılır).
 */
yt_rtc_sync_t yt_rtc_on_network_time(yt_rtc_status_t st, int64_t rtc_ms, int64_t net_ms, int64_t set_s);

/** "Dec  2 2026" + "09:58:28" (esp_app_desc_t) → epoch sn; derleyen makinenin saat dilimi bilinmediği
 *  için 1 gün geri çekilir (alt sınır olarak kullanılır). Çözülemezse 0. */
int64_t yt_rtc_build_floor_s(const char *date, const char *time);

const char *yt_rtc_status_text(yt_rtc_status_t s);
