/*
 * FW-1311 — Güvenli OTA: komut doğrulama, imza, sürüm kuralları ve durum makinesi (saf mantık).
 *
 * İMZA: ECDSA P-256 / SHA-256. İmzalanan metin imajın kendisi değil, ONA BAĞLANAN bildirimdir:
 *
 *     YAKITTAKIP-OTA-1\n<sürüm>\n<donanım revizyonu>\n<imajın SHA-256'sı, küçük hex>
 *
 * Böylece imza indirmeden ÖNCE doğrulanır (imzasız komutta tek bayt indirilmez), eski imzalı bir
 * imaj başka bir sürüm numarası ya da donanımla yeniden sunulamaz. İndirilen baytların özeti
 * imzalı özetle, imajın içindeki proje adı ve sürüm komuttakiyle karşılaştırılır; tutmadan yuva
 * etkinleştirilmez. Açık anahtar üretimde NVS'e yazılır (yt_sec/ota_pub); yoksa HER güncelleme
 * reddedilir.
 *
 * AKIŞ: kabul → (boşta) indir → doğrula → (boşta) yeniden başla → sağlık denetimi → kalıcı.
 * Denetim süresinde geçilemezse ya da yeni imaj çökerse bootloader eski yuvaya döner.
 * İkmal her zaman önceliklidir: kart okununca indirme bırakılır, sonra yeniden denenir.
 */
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define YT_OTA_ID_MAX 64
#define YT_OTA_VERSION_MAX 32        /* esp_app_desc_t.version ile aynı */
#define YT_OTA_HW_MAX 65
#define YT_OTA_URL_MAX 513
#define YT_OTA_SIG_MAX 80            /* DER, P-256: en çok 72 bayt */
#define YT_OTA_PUB_HEX_LEN 130       /* 04 || X || Y */
#define YT_OTA_REASON_MAX 32
#define YT_OTA_MESSAGE_MAX 256
#define YT_OTA_HEADER_BYTES 288      /* imaj başlığı + bölüt başlığı + esp_app_desc_t */

#define YT_OTA_MAX_ATTEMPTS 5
#define YT_OTA_IDLE_MS 15000                       /* son ikmalden sonra bekleme */
#define YT_OTA_RETRY_MIN_MS 30000
#define YT_OTA_RETRY_MAX_MS (10 * 60 * 1000)
#define YT_OTA_HEALTH_TIMEOUT_MS (10 * 60 * 1000)  /* ağ + sunucu + sensörler bu sürede doğrulanmalı */
#define YT_OTA_HEALTH_MIN_MS 20000                 /* hemen onaylama: erken çöküşler yakalansın */

typedef struct {
    char command_id[YT_OTA_ID_MAX];
    char artifact_id[YT_OTA_ID_MAX];
    char version[YT_OTA_VERSION_MAX];
    char hw_rev[YT_OTA_HW_MAX];
    char url[YT_OTA_URL_MAX];
    char sha_hex[65];
    uint8_t sha256[32];
    uint8_t sig[YT_OTA_SIG_MAX];
    uint32_t sig_len;
} yt_ota_cmd_t;

typedef enum {
    YT_OTA_OK = 0,
    YT_OTA_BAD_PAYLOAD,
    YT_OTA_NO_KEY,
    YT_OTA_BAD_SIGNATURE,
    YT_OTA_WRONG_HARDWARE,
    YT_OTA_ALREADY_RUNNING,
    YT_OTA_DOWNGRADE,
    YT_OTA_INSECURE_URL,
    YT_OTA_BUSY,            /* ikmal sürüyor: imza denetimi döngüyü bekletir, operatör yeniden gönderir */
} yt_ota_verdict_t;

const char *yt_ota_verdict_name(yt_ota_verdict_t v);

/** OTA_UPDATE komut yükü. Eksik/taşan/biçimsiz alan → false (commandId yine de doldurulabilir). */
bool yt_ota_parse(const char *json, size_t len, yt_ota_cmd_t *out);

/** İmzalanan bildirim. Dönüş: uzunluk (0 = sığmadı). */
size_t yt_ota_message(char *buf, size_t cap, const char *version, const char *hw_rev, const char *sha_hex);

bool yt_ota_signature_ok(const char *pub_hex, const yt_ota_cmd_t *c);

/** Sürüm karşılaştırma ([v]1.2.3[-ek][+yapı], semver); biri sürüm değilse *comparable=false. */
int yt_ota_version_cmp(const char *a, const char *b, bool *comparable);

typedef struct {
    const char *pub_hex;
    const char *running_version;
    const char *hw_rev;
    bool allow_http;        /* yalnız geliştirme */
} yt_ota_policy_t;

yt_ota_verdict_t yt_ota_check(const yt_ota_cmd_t *c, const yt_ota_policy_t *p);

/** İmajın ilk YT_OTA_HEADER_BYTES baytı: bu çip, bu proje, imzalanan sürüm mü? */
bool yt_ota_image_ok(const uint8_t *head, size_t len, const char *project, const char *version);

/* ---------- durum makinesi ---------- */

typedef enum {
    YT_OTA_IDLE = 0,
    YT_OTA_WAITING,       /* kabul edildi; boşta kalma / geri çekilme bekleniyor */
    YT_OTA_DOWNLOADING,
    YT_OTA_READY,         /* yazıldı ve doğrulandı; boşta yeniden başlatılacak */
    YT_OTA_BOOTING,       /* yeni yuva etkinleştiriliyor, yeniden başlatılıyor */
    YT_OTA_VERIFYING,     /* yeni imaj çalışıyor, sağlık denetimi sürüyor */
} yt_ota_phase_t;

typedef enum {
    YT_OTA_REPORT_NONE = 0,
    YT_OTA_REPORT_INSTALLED,
    YT_OTA_REPORT_FAILED,
    YT_OTA_REPORT_ROLLED_BACK,
} yt_ota_report_t;

/* Olduğu gibi NVS'e yazılır (güç kesilse de güncelleme ve sonucu kaybolmaz). */
typedef struct {
    uint32_t magic;
    uint8_t phase;
    uint8_t attempts;
    uint8_t report;                    /* gönderilmeyi bekleyen sonuç */
    uint8_t reader_was_ok;             /* güncelleme öncesi okuyucu çalışıyordu: sonra da çalışmalı */
    char reason[YT_OTA_REASON_MAX];    /* sağlık denetiminin geri alma sebebi */
    char report_reason[YT_OTA_REASON_MAX];
    char report_command_id[YT_OTA_ID_MAX];
    char report_artifact_id[YT_OTA_ID_MAX];
    char report_version[YT_OTA_VERSION_MAX];
    yt_ota_cmd_t cmd;
} yt_ota_state_t;

#define YT_OTA_MAGIC 0x3141544FU  /* "OTA1" */

typedef struct {
    yt_ota_state_t st;
    int64_t next_try_ms;
    int64_t idle_since_ms;             /* -1: meşgul */
    uint32_t health_timeout_ms;
} yt_ota_t;

/** NVS'ten okunan durum geçerliyse kullanılır; değilse sıfırlanır (saved NULL olabilir). */
void yt_ota_init(yt_ota_t *o, const yt_ota_state_t *saved);

/** Açılışta bir kez. pending_verify: bootloader yeni imajı henüz onaylanmamış başlattı. */
void yt_ota_on_boot(yt_ota_t *o, const char *running_version, bool pending_verify);

typedef enum { YT_OTA_ACCEPTED = 0, YT_OTA_DUPLICATE, YT_OTA_REFUSED } yt_ota_accept_t;

/** Denetimi yapılmış komut. REFUSED (NACK) ve "zaten çalışıyor" sonucu da bildirim kuyruğuna girer. */
yt_ota_accept_t yt_ota_accept(yt_ota_t *o, const yt_ota_cmd_t *c, yt_ota_verdict_t verdict, int64_t now_ms);

/** Her turda. busy: oturum sürüyor ya da akış var. */
void yt_ota_tick(yt_ota_t *o, bool busy, int64_t now_ms);

/** İndirme başlasın mı (bir kez true döner, faz DOWNLOADING olur). */
bool yt_ota_take_start(yt_ota_t *o, bool net_up, bool reader_ok, int64_t now_ms);

/** Süren indirme bırakılmalı mı (ikmal önceliği). */
bool yt_ota_must_cancel(const yt_ota_t *o);

typedef enum {
    YT_OTA_DL_OK = 0,
    YT_OTA_DL_CANCELLED,
    YT_OTA_DL_NETWORK,     /* geçici: yeniden denenir */
    YT_OTA_DL_FLASH,       /* geçici sayılır: yeniden denenir */
    YT_OTA_DL_HASH,        /* baytlar imzalı özetle tutmuyor: kalıcı ret */
    YT_OTA_DL_IMAGE,       /* başka proje/sürüm/çip ya da bozuk imaj: kalıcı ret */
} yt_ota_dl_t;

void yt_ota_on_download(yt_ota_t *o, yt_ota_dl_t r, int64_t now_ms);

/** Yeniden başlatma zamanı (READY ve boşta). Bir kez true döner, faz BOOTING olur: önce kaydet. */
bool yt_ota_take_reboot(yt_ota_t *o, int64_t now_ms);

/** Yuva etkinleştirilemedi (yeniden başlatılmadı). */
void yt_ota_on_activate_failed(yt_ota_t *o);

typedef struct {
    bool self_test_ok;    /* kalıcı bellek, akışmetre */
    bool server_ok;       /* bu açılışta imzalı bir istek sunucudan 2xx aldı */
    bool reader_ok;
} yt_ota_health_t;

typedef enum { YT_OTA_HEALTH_WAIT = 0, YT_OTA_HEALTH_PASS, YT_OTA_HEALTH_FAIL } yt_ota_health_result_t;

/** VERIFYING'de. PASS: imajı kalıcı işaretle. FAIL: kaydet, geri al (yalnız boşta döner). */
yt_ota_health_result_t yt_ota_health(yt_ota_t *o, const yt_ota_health_t *h, int64_t uptime_ms);

/** Geri alınamadı (eski yuva geçersiz): yeni imajla devam, başarısız bildir. */
void yt_ota_on_rollback_failed(yt_ota_t *o);

/** Sonuç sunucuya ulaştı (ya da kalıcı reddedildi). */
void yt_ota_report_done(yt_ota_t *o);

const char *yt_ota_report_name(yt_ota_report_t r);

/** POST /telemetry/firmware-status gövdesi. 0 = bildirilecek sonuç yok / sığmadı. */
size_t yt_ota_status_body(char *buf, size_t cap, const yt_ota_t *o, const char *running_version);

#ifdef __cplusplus
}
#endif
