/*
 * FW-1316 — Operatör ekranı ve buzzer: hangi mesaj, hangi değerlerle, hangi sesle.
 * Saf mantık; mesaj metinleri docs/operator/device-messages.json'dan derlemede gömülür
 * (gen_messages.py). Çizim yt_fb, sürücüler components/yt_display.
 */
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "yt_fb.h"
#include "yt_messages_ids.h"
#include "yt_session.h"

#ifdef __cplusplus
extern "C" {
#endif

#define YT_UI_IDLE_SLOT_MS 3000                 /* boşta birden çok bilgi varsa sırayla gösterilir */
#define YT_UI_CARD_READ_MS 800                  /* "Kart okundu" → "Yetki kontrol ediliyor" */
#define YT_UI_IDLE_BEEP_EVERY_MS (10 * 60 * 1000) /* boştaki uyarı (çevrimdışı, kuyruk) tekrarı */
#define YT_UI_QUEUE_WARN_PERCENT 90

typedef struct {
    const char *id;
    const char *lines[YT_TEXT_ROWS];
    yt_buzz_t buzz;
} yt_msg_t;

/* Ses, sessizlik, ses… (ms). HATA'nın ilk sesi alçak tondur. */
typedef struct {
    uint16_t ms[5];
    uint8_t n;
} yt_buzz_pattern_t;

typedef enum {
    YT_UI_SETUP_OFF = 0,
    YT_UI_SETUP_OPEN,
    YT_UI_SETUP_BUSY,
    YT_UI_SETUP_FAILED,
    YT_UI_SETUP_DONE,
} yt_ui_setup_t;

typedef struct {
    const yt_session_t *session;
    double liters;            /* bu ikmalde akan */
    double lpm;               /* anlık debi */
    const char *plate;        /* yetki yanıtındaki plaka (yoksa "") */
    const char *cutoff_code;  /* sunucunun kesme sebebi (yoksa "") */
    bool fault;               /* cihaz ikmal yapamaz (kalıcı bellek, akışmetre, yapılandırma) */
    bool estop;
    bool leak;                /* FW-1315: pompa kapalıyken akış */
    bool no_flow_warning;     /* FW-1315: röle açık, akış başlamadı */
    bool setup_required;      /* FW-1317: kimlik ya da ayar eksik */
    yt_ui_setup_t setup;      /* FW-1317: kurulum kipi */
    const char *setup_ssid;
    const char *setup_pass;
    bool net_up;
    bool offline_allowed;     /* politika çevrimdışı ikmale izin veriyor */
    double offline_limit;     /* araç başı litre */
    size_t pending;           /* gönderilmemiş kayıt */
    int queue_fill;           /* % */
} yt_ui_in_t;

typedef struct {
    bool started;
    yt_msg_id_t last;
    bool idle_beeped[YT_MSG__COUNT];
    int64_t idle_beep_ms[YT_MSG__COUNT];
} yt_ui_t;

const yt_msg_t *yt_msg_get(yt_msg_id_t id);

/** Sunucu/cihaz kodunun mesajı; katalogda yoksa YT_MSG_DENIED_OTHER. */
yt_msg_id_t yt_msg_for_code(const char *code);

const yt_buzz_pattern_t *yt_buzz_pattern(yt_buzz_t b);

void yt_ui_init(yt_ui_t *ui);

/** Şu an gösterilecek mesaj. */
yt_msg_id_t yt_ui_select(const yt_ui_in_t *in, int64_t now_ms);

/** Yer tutucular doldurulmuş satırlar (boş satır ""). */
void yt_ui_lines(yt_msg_id_t id, const yt_ui_in_t *in, char out[YT_TEXT_ROWS][YT_TEXT_LINE_MAX]);

/** Mesaj değiştiyse çalınacak ses (değişmediyse ya da sessizse YT_BUZZ_YOK). *changed: mesaj değişti. */
yt_buzz_t yt_ui_update(yt_ui_t *ui, yt_msg_id_t id, bool idle, int64_t now_ms, bool *changed);

#ifdef __cplusplus
}
#endif
