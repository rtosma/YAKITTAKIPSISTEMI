/*
 * FW-1317 — Kurulum portalı (saf mantık): düğme, form doğrulama, claim (IOT-304) gövde/yanıt,
 * captive DNS yanıtı. Erişim noktası ve HTTP sunucusu components/yt_portal, akış main/app_setup.c.
 *
 * Kurulum ayrı bir AÇILIŞ KİPİDİR: düğmeye 5 sn basınca cihaz yeniden başlar, yalnızca portal çalışır
 * (ikmal yok); kurulum bitince ya da süre dolunca olağan kipe döner.
 */
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define YT_SETUP_HOLD_MS 5000

typedef struct {
    bool released;      /* açılıştan beri en az bir kez bırakıldı (takılı düğme kurulum açmasın) */
    bool fired;
    int64_t since_ms;   /* -1: basılı değil */
} yt_button_t;

void yt_button_init(yt_button_t *b);

/** Her turda. 5 sn kesintisiz basılınca bir kez true. */
bool yt_button_long(yt_button_t *b, bool pressed, int64_t now_ms);

/* ---------- form ---------- */

typedef struct {
    char ssid[33];
    char pass[65];
    char srv_url[128];
    char claim[17];         /* "" = yalnızca ağ/sunucu ayarı (cihaz zaten eşleştirilmiş) */
    char device_id[64];
    char tank[64];
    char mqtt_url[128];     /* "" = claim yanıtındaki (ya da kayıtlı) adres */
} yt_setup_form_t;

typedef enum {
    YT_SETUP_OK = 0,
    YT_SETUP_BAD_FORM,
    YT_SETUP_BAD_SSID,
    YT_SETUP_BAD_PASS,
    YT_SETUP_BAD_URL,
    YT_SETUP_BAD_CLAIM,
    YT_SETUP_BAD_DEVICE_ID,
    YT_SETUP_BAD_TANK,
    YT_SETUP_BAD_MQTT,
} yt_setup_err_t;

typedef struct {
    bool claimed;                   /* cihaz kimliği ve secret'ı var */
    bool allow_http;                /* yalnız geliştirme */
    const char *default_device_id;  /* formda boşsa */
} yt_setup_ctx_t;

/** application/x-www-form-urlencoded alanı. Yoksa out = "" ve true; sığmazsa / bozuksa false. */
bool yt_form_field(const char *body, size_t len, const char *key, char *out, size_t cap);

/** Formu çözer, düzeltir (adres, claim kodu) ve doğrular. Parola hiçbir log'a yazılmamalıdır. */
yt_setup_err_t yt_setup_parse(const char *body, size_t len, const yt_setup_ctx_t *ctx, yt_setup_form_t *out);

/** Hatanın form alanı (arayüz işaretlesin) ve Türkçe açıklaması. */
const char *yt_setup_err_field(yt_setup_err_t e);
const char *yt_setup_err_text(yt_setup_err_t e);

/* ---------- claim (rehber §6) ---------- */

size_t yt_setup_claim_body(char *buf, size_t cap, const yt_setup_form_t *f, const char *mac, const char *model,
                           const char *hw_rev);

typedef struct {
    char secret[129];
    char device_id[64];
    char tenant_id[48];
    char site_id[48];       /* MQTT topic'i için: şantiye adından türetilir */
    char tank[64];          /* "" = kodda tank seçilmemiş */
    char mqtt_url[128];     /* "" = sunucu adres bildirmedi */
} yt_setup_claim_t;

typedef enum {
    YT_CLAIM_OK = 0,
    YT_CLAIM_REJECTED,      /* kod/kimlik reddedildi: kullanıcı düzeltmeli */
    YT_CLAIM_RETRY,         /* ağ / sunucu: aynı kodla yeniden denenebilir */
} yt_claim_outcome_t;

/** Başarıda out dolar; değilse code = sunucu kodu (yoksa "HTTP_<durum>"). */
yt_claim_outcome_t yt_setup_parse_claim(int http_status, const char *json, yt_setup_claim_t *out, char *code, size_t cap);

/** Reddin Türkçe açıklaması. */
const char *yt_setup_claim_text(const char *code);

/** Topic'e konabilir kısa ad: harf, rakam, - ve _ dışındaki her karakter '-' olur. */
void yt_setup_slug(const char *name, char *out, size_t cap);

/* ---------- erişim noktası ---------- */

/** "YAKIT-A1B2C3" (MAC'in son 3 baytı). */
void yt_setup_ap_ssid(const uint8_t mac[6], char *out, size_t cap);

#define YT_SETUP_AP_PASS_LEN 10

/**
 * Karışmayan 31 karakterden 10 harf-rakam (~50 bit). Daha kısası WPA2'de yetmez: telefonun bağlanma
 * anını yakalayan biri parolayı çevrimdışı deneyip formdaki WiFi parolasını okuyabilir.
 */
void yt_setup_ap_password(void (*rng)(void *buf, size_t len), char out[YT_SETUP_AP_PASS_LEN + 1]);

/** "ESP32-A1B2C3D4E5F6" */
void yt_setup_default_device_id(const uint8_t mac[6], char *out, size_t cap);

/** Captive DNS: her A sorusuna ip. Dönüş: yanıt uzunluğu (0 = yanıtlama). */
size_t yt_dns_captive_reply(const uint8_t *q, size_t n, uint8_t *out, size_t cap, const uint8_t ip[4]);

#ifdef __cplusplus
}
#endif
