/*
 * FW-1307 / FUEL-401 — Sunucu sözleşmesi: istek gövdeleri, HMAC başlıkları ve yanıtların
 * sınıflandırılması (saf mantık; HTTP taşıması components/yt_net'te).
 *
 * Sözleşme: docs/HARDWARE_INTEGRATION_GUIDE.md §2 (HMAC), §9 (ikmal oturumu), §12 (hata kodları).
 *
 * Yanıt sınıfları:
 *   OK       — istek kabul edildi
 *   DENIED   — sunucu bilerek reddetti (kart bilinmiyor, kota bitti…); tekrar denemenin anlamı yok
 *   REJECTED — oturum sunucuda artık geçerli değil (INVALID_STATE_TRANSITION, oturum yok)
 *   RETRY    — geçici: ağ, 5xx, 429, saat sapması (önce saat düzeltilir) — aynı istek yeniden
 */
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "yt_failopen.h"
#include "yt_hmac.h"
#include "yt_queue.h"
#include "yt_session.h"

#ifdef __cplusplus
extern "C" {
#endif

#define YT_API_BODY_MAX 512
#define YT_API_CODE_MAX 40
#define YT_API_PLATE_MAX 24
#define YT_API_NAME_MAX 64

typedef enum {
    YT_API_OK = 0,
    YT_API_DENIED,
    YT_API_REJECTED,
    YT_API_RETRY,
} yt_api_outcome_t;

/* ---------- HMAC başlıkları (§2) ---------- */

typedef struct {
    char timestamp[24];                     /* X-Timestamp: ms epoch */
    char nonce[YT_NONCE_HEX_LEN + 1];       /* X-Nonce */
    char signature[YT_HMAC_HEX_LEN + 1];    /* X-Hardware-Signature */
} yt_api_auth_t;

/** body NULL/boşsa "{}" imzalanır. Başarıda 0. */
int yt_api_sign(const char *secret, int64_t epoch_ms, yt_rng_fn rng, const char *body, size_t body_len,
                yt_api_auth_t *out);

/* ---------- istek gövdeleri (dönüş: yazılan uzunluk, 0 = sığmadı / geçersiz) ---------- */

size_t yt_api_body_request_auth(char *buf, size_t cap, const char *card_id, const char *tank_name);
size_t yt_api_body_heartbeat(char *buf, size_t cap, const char *session_id, double totalizer_liters,
                             double flow_rate_lpm);
/** reportedLiters = end − start; recoveredAfterRestart (FW-1314) ve meterFault (FW-1315)
 * yalnızca true ise eklenir. */
size_t yt_api_body_finalize(char *buf, size_t cap, const yt_session_t *s, double end_totalizer_liters);

typedef struct {
    char id[24];                /* tekrar gönderimde aynı: sunucu mükerrer saymaz */
    const char *type;           /* yt_fault_name */
    int64_t occurred_ms;        /* epoch ms; saat güvenilmezse 0 (gönderilmez) */
    const char *session_id;     /* varsa */
    double liters;              /* ölçülen/kaçan litre */
    double lpm;
    uint32_t count;             /* bildirilemeden biriken olay sayısı (≥ 1) */
    bool has_drift;             /* RTC_DRIFT: ölçülen kayma (FW-1312) */
    int64_t drift_ms;           /* RTC − ağ saati */
    const char *reset_reason;   /* UNEXPECTED_RESET: yt_reset_name (FW-1313); NULL = yok */
} yt_api_fault_t;

/** POST /telemetry/device-fault (FW-1315). */
size_t yt_api_body_device_fault(char *buf, size_t cap, const yt_api_fault_t *f);

/* ---------- yanıtlar ---------- */

/** Yanıttaki makine-okunur kod: details.error, yoksa error. Bulunamazsa "". */
void yt_api_error_code(const char *json, char *code, size_t cap);

typedef struct {
    yt_api_outcome_t outcome;
    char session_id[YT_SESSION_ID_MAX];
    double max_allowed_liters;
    char vehicle_plate[YT_API_PLATE_MAX];
    char driver_name[YT_API_NAME_MAX];
    char code[YT_API_CODE_MAX];             /* DENIED/RETRY sebebi */
} yt_api_auth_result_t;

/** http_status <= 0: ağ hatası (yanıt yok). */
yt_api_outcome_t yt_api_parse_request_auth(int http_status, const char *json, yt_api_auth_result_t *r);

typedef struct {
    yt_api_outcome_t outcome;
    bool force_cutoff;
    char code[YT_API_CODE_MAX];             /* FORCE_CUTOFF sebebi veya hata kodu */
    int64_t server_time_ms;                 /* serverTime (IOT-307), yoksa 0 */
} yt_api_heartbeat_result_t;

yt_api_outcome_t yt_api_parse_heartbeat(int http_status, const char *json, yt_api_heartbeat_result_t *r);

typedef struct {
    yt_api_outcome_t outcome;
    char verification[32];                  /* "DOĞRULANDI" | "DOĞRULAMA_BEKLIYOR" */
    double amount_liters;
    char code[YT_API_CODE_MAX];
} yt_api_finalize_result_t;

yt_api_outcome_t yt_api_parse_finalize(int http_status, const char *json, yt_api_finalize_result_t *r);

/** POST /telemetry/device-fault: OK alındı (ya da mükerrer), REJECTED gövde geçersiz (bırak), RETRY geçici. */
yt_api_outcome_t yt_api_parse_report(int http_status);

/** Yanıt saat sapması yüzünden mi reddedildi (önce saati düzelt, sonra yeniden dene). */
bool yt_api_is_clock_rejection(int http_status, const char *json);

/* ---------- zaman ---------- */

/** RFC 7231 "Wed, 26 Nov 2026 13:10:36 GMT" → epoch ms. Geçersizse -1. */
int64_t yt_api_parse_http_date(const char *s);

/** ISO-8601 UTC "2026-11-26T13:10:36.123Z" → epoch ms. Geçersizse -1. */
int64_t yt_api_parse_iso8601(const char *s);

/** epoch ms → "2026-11-26T13:10:36.123Z". Dönüş: uzunluk (0 = sığmadı / geçersiz). */
size_t yt_api_format_iso8601(int64_t ms, char *out, size_t cap);

/* ---------- çevrimdışı toplu senkron (rehber §7, FW-1309) ---------- */

#define YT_SYNC_BATCH_MAX 8          /* tek istekte kayıt (RAM: gövde ≈ 3 KB) */
#define YT_SYNC_BODY_MAX 4096

/** POST /telemetry/sync-batch gövdesi. Dönüş: uzunluk, 0 = sığmadı. */
size_t yt_api_body_sync_batch(char *buf, size_t cap, const yt_qrec_t *recs, size_t n);

typedef struct {
    uint32_t seq;
    yt_qstate_t state;                      /* SYNCED (ACCEPTED/DUPLICATE_SKIPPED) | PARKED (ERROR) */
    char error[YT_API_CODE_MAX];
} yt_sync_result_t;

/**
 * Kayıt bazlı yanıt. OK: results[0..*n) doldurulur. REJECTED: istek bütünüyle reddedildi (400 —
 * gövde/şema hatası; yeniden göndermek aynı sonucu verir). RETRY: ağ / 5xx / 429 / saat / imza.
 */
yt_api_outcome_t yt_api_parse_sync_batch(int http_status, const char *json, yt_sync_result_t *results, size_t cap,
                                         size_t *n);

/* ---------- çevrimdışı yetki listeleri (rehber §8, FW-1310) ---------- */

#define YT_WL_PAGE_LIMIT 25          /* sayfa ≈ 2,5 KB JSON (yanıt tamponu 4 KB) */

/** GET /telemetry/fail-open-policy. Başarıda p->received = true. */
yt_api_outcome_t yt_api_parse_failopen_policy(int http_status, const char *json, yt_failopen_policy_t *p);

typedef void (*yt_api_wl_cb)(void *ctx, const char *uid, const char *plate, const char *driver);

typedef struct {
    char version[17];
    char site[57];
    char next_cursor[21];      /* "" = son sayfa */
    int total;
    int count;                 /* bu sayfadaki geçerli kayıt */
} yt_api_wl_page_t;

/** GET /telemetry/rfid-whitelist?limit&after — her kayıt için cb. */
yt_api_outcome_t yt_api_parse_whitelist_page(int http_status, const char *json, yt_api_wl_page_t *page,
                                             yt_api_wl_cb cb, void *ctx);

typedef void (*yt_api_uid_cb)(void *ctx, const char *uid);

/** GET /telemetry/rfid-denylist — her uid için cb. */
yt_api_outcome_t yt_api_parse_denylist(int http_status, const char *json, char *version, size_t vcap,
                                       yt_api_uid_cb cb, void *ctx, int *count);

#ifdef __cplusplus
}
#endif
