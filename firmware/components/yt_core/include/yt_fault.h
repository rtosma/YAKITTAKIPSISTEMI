/*
 * FW-1315 — Akışmetre arızası ve müdahale tespiti (saf mantık).
 *
 *  - Röle açık, hiç pals yok: önce uyarı, sonra kesme (kopuk kablo, sıkışmış/mıknatıslı sayaç;
 *    yakıt ÖLÇÜLMEDEN akıyor olabilir). Akış bir kez başladıysa bu kural susar: akışın durması
 *    ikmalin olağan bitişidir (yt_session YT_NO_FLOW_FINISH_MS).
 *  - Röle kapalı, pals var: kaçak/baypas, kaynamış röle ya da sayaca müdahale → anında alarm.
 *    Röle kapandıktan sonraki kısa süre (valf kapanması, hortum boşalması) sayılmaz.
 *  - Fiziksel olarak imkânsız debi: pals hattına enjeksiyon/parazit → kesme.
 *
 * Tek başına röleyi sürmez; kararı çağıran yt_session'a olay olarak verir (tek kapı kuralı).
 */
#pragma once

#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define YT_FAULT_SHOW_MS 30000            /* son beklenmedik palsten sonra ekranda kalma */
#define YT_FAULT_REPEAT_MS (5 * 60 * 1000) /* süren kaçak bu aralıkla yeniden bildirilir */

typedef enum {
    YT_FAULT_NONE = 0,
    YT_FAULT_NO_FLOW,          /* röle açık, süre doldu, hiç pals yok */
    YT_FAULT_UNEXPECTED_FLOW,  /* röle kapalı, pals var */
    YT_FAULT_OVER_RATE,        /* imkânsız debi */
    /* FW-1312: harici RTC (app_clock bildirir; bu durum makinesi üretmez) */
    YT_FAULT_RTC_NO_DEVICE,    /* I2C'de yanıt yok */
    YT_FAULT_RTC_LOST_POWER,   /* osilatör durmuş: pil bitmiş/çıkarılmış */
    YT_FAULT_RTC_INVALID,      /* bozuk ya da akla aykırı değer */
    YT_FAULT_RTC_DRIFT,        /* ağ saatine göre kristal toleransından fazla kaymış */
    /* FW-1313: açılışta görülen anormal reset (panik, watchdog, düşük gerilim) */
    YT_FAULT_UNEXPECTED_RESET,
    YT_FAULT__COUNT
} yt_fault_type_t;

/** Reset sebebi (FW-1313). esp_reset_reason() değerleri main/app_fault.c'de buna çevrilir. */
typedef enum {
    YT_RESET_NORMAL = 0, /* güç verildi, harici reset, yazılımla yeniden başlatma (OTA, kurulum), derin uyku */
    YT_RESET_PANIC,      /* istisna / abort / assert */
    YT_RESET_TASK_WDT,   /* görev watchdog'u: denetim döngüsü takıldı */
    YT_RESET_INT_WDT,    /* kesme watchdog'u: kesmeler uzun süre kapalı kaldı */
    YT_RESET_OTHER_WDT,  /* RTC / donanım watchdog'u */
    YT_RESET_BROWNOUT,   /* besleme gerilimi düştü */
    YT_RESET_UNKNOWN,    /* sebep belirlenemedi */
} yt_reset_cause_t;

typedef struct {
    uint32_t no_flow_warn_ms;
    uint32_t no_flow_cut_ms;
    double max_lpm;
    uint32_t over_rate_ms;          /* bu kadar süre üst üste aşılırsa (tek dilimlik sıçrama sayılmaz) */
    uint32_t settle_ms;             /* röle kapandıktan sonra beklenen artık akış */
    uint32_t unexpected_pulses;     /* pencere içinde en az bu kadar pals (tek parazit alarm üretmesin) */
    uint32_t unexpected_window_ms;
} yt_fault_cfg_t;

typedef struct {
    yt_fault_cfg_t cfg;
    bool started;
    bool relay_on;
    int64_t relay_since_ms;
    bool flow_seen;                 /* röle açıldığından beri pals geldi mi */
    bool no_flow_fired;
    int64_t over_since_ms;          /* -1: aşılmıyor */
    bool over_fired;
    uint32_t win_pulses;
    int64_t win_start_ms;
    bool leaking;                   /* süren beklenmedik akış dönemi */
    int64_t last_leak_pulse_ms;
    int64_t last_leak_report_ms;
    uint32_t leak_pulses;           /* dönem boyunca */
} yt_fault_t;

void yt_fault_init(yt_fault_t *f, const yt_fault_cfg_t *cfg);

/** Her denetim turunda. Dönüş: bu turda OLUŞAN olay (her dönem için bir kez). */
yt_fault_type_t yt_fault_update(yt_fault_t *f, bool relay_on, uint32_t pulses, double lpm, int64_t now_ms);

/** Röle açık, akış başlamadı, kesmeye az kaldı (ekran uyarısı). */
bool yt_fault_no_flow_warning(const yt_fault_t *f, int64_t now_ms);

/** Beklenmedik akış sürüyor ya da az önce görüldü (ekran). */
bool yt_fault_leak_visible(const yt_fault_t *f, int64_t now_ms);

/** Dönemdeki beklenmedik pals sayısı. */
uint32_t yt_fault_leak_pulses(const yt_fault_t *f);

/** Sunucuya bildirilen ad (POST /telemetry/device-fault type). */
const char *yt_fault_name(yt_fault_type_t t);

/** Bildirilmesi gereken (anormal) reset mi. NORMAL ve UNKNOWN bildirilmez: sebebi bilinmeyen her açılış alarm üretmesin. */
bool yt_reset_is_abnormal(yt_reset_cause_t c);

/** POST /telemetry/device-fault resetReason değeri. */
const char *yt_reset_name(yt_reset_cause_t c);

#ifdef __cplusplus
}
#endif
