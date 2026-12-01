#include "app_offline.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "esp_log.h"
#include "yt_api.h"
#include "yt_failopen.h"
#include "yt_lists.h"
#include "yt_net.h"
#include "yt_queue.h"
#include "yt_store.h"

static const char *TAG = "cevrimdisi";

#define REFRESH_OK_MS (30 * 60 * 1000)
#define REFRESH_RETRY_MS (2 * 60 * 1000)
#define SYNC_RETRY_MIN_MS 10000
#define SYNC_RETRY_MAX_MS (5 * 60 * 1000)
#define DENY_MAX 256

static yt_queue_t s_queue;
static bool s_queue_ok;
static const yt_flash_t *s_lists_fl;
static size_t s_slot_size;
static int s_active = -1;                 /* geçerli liste yuvası (0/1), -1 yok */
static yt_lists_info_t s_info;
static yt_failopen_policy_t s_policy;
static char s_tank[YT_QUEUE_NAME_MAX];
static bool s_warned_full;

/* senkron */
static uint32_t s_sync_seqs[YT_SYNC_BATCH_MAX];
static size_t s_sync_n;
static int64_t s_sync_next_ms;
static int s_sync_fail;

/* liste yenileme */
typedef enum { RF_IDLE, RF_POLICY, RF_DENYLIST, RF_WHITELIST } rf_state_t;
static rf_state_t s_rf;                   /* sıradaki (ya da uçuştaki) adım */
static bool s_rf_clock_retried;           /* bu turda saat reddi bir kez yeniden denendi mi */
static bool s_rf_failed;                  /* son yenileme başarısız bitti */
static int64_t s_rf_next_ms;
static char s_dl_ver[17];
static char (*s_deny)[YT_LISTS_UID_MAX];   /* yenileme süresince RAM'de, sıralanıp en sona yazılır */
static int s_deny_n;
static yt_lists_writer_t s_w;
static char s_wl_ver[17], s_wl_site[YT_LISTS_SITE_MAX], s_cursor[YT_LISTS_UID_MAX];
static char s_slot_ver[17];               /* yuvaya yazılan sürüm: whitelist(8) + denylist(8) özeti */
static bool s_writing;
static int64_t s_confirmed_s;             /* liste sunucuyla en son doğrulandığında (RAM) */

static size_t slot_base(int i)
{
    return (size_t)i * s_slot_size;
}

static void open_lists(void)
{
    yt_lists_info_t a, b;
    bool va = yt_lists_open(s_lists_fl, slot_base(0), s_slot_size, &a);
    bool vb = yt_lists_open(s_lists_fl, slot_base(1), s_slot_size, &b);
    s_active = -1;
    if (va && (!vb || a.generation >= b.generation)) {
        s_active = 0;
        s_info = a;
    } else if (vb) {
        s_active = 1;
        s_info = b;
    }
}

void app_offline_init(const char *tank_name)
{
    strlcpy(s_tank, tank_name ? tank_name : "", sizeof s_tank);
    const yt_flash_t *qfl = yt_store_partition_flash("yt_queue");
    s_queue_ok = qfl && yt_queue_init(&s_queue, qfl, yt_store_load_queue_seq()) == 0;
    if (s_queue_ok) {
        ESP_LOGI(TAG, "kuyruk: %u bekleyen, %u park, %%%d dolu (kapasite %u)", (unsigned)s_queue.pending,
                 (unsigned)s_queue.parked, yt_queue_fill_percent(&s_queue), (unsigned)yt_queue_capacity(&s_queue));
    } else {
        ESP_LOGE(TAG, "kuyruk açılamadı — çevrimdışı ikmal KAPALI");
    }
    s_lists_fl = yt_store_partition_flash("yt_lists");
    if (s_lists_fl) {
        s_slot_size = (s_lists_fl->sector_count / 2) * s_lists_fl->sector_size;
        open_lists();
    }
    if (s_active >= 0) {
        ESP_LOGI(TAG, "yetki listesi: %u kart, %u kara liste, sürüm %s", (unsigned)s_info.wl_count,
                 (unsigned)s_info.dl_count, s_info.version);
    } else {
        ESP_LOGW(TAG, "yetki listesi yok — sunucudan alınana kadar çevrimdışı ikmal yok");
    }
    if (yt_store_load_policy(&s_policy) != ESP_OK) s_policy.received = false;
}

size_t app_offline_pending(void)
{
    return s_queue_ok ? s_queue.pending : 0;
}

int app_offline_fill_percent(void)
{
    return s_queue_ok ? yt_queue_fill_percent(&s_queue) : 0;
}

bool app_offline_available(double *max_liters)
{
    *max_liters = s_policy.max_liters_per_vehicle;
    return s_queue_ok && s_active >= 0 && s_policy.received && !s_policy.fail_close && s_policy.offline_dispense_allowed;
}

/* ---------- karar ---------- */

app_offline_auth_t app_offline_authorize(const char *card)
{
    app_offline_auth_t a = { 0 };
    int64_t now_ms = yt_time_now_ms();
#define DENY(code)                                     \
    do {                                               \
        strlcpy(a.reason, code, sizeof a.reason);      \
        return a;                                      \
    } while (0)

    if (!s_queue_ok) DENY("OFFLINE_QUEUE_UNAVAILABLE");
    if (s_active < 0) DENY("NO_OFFLINE_LIST");
    if (yt_lists_is_denied(s_lists_fl, slot_base(s_active), &s_info, card)) DENY("RFID_CARD_BLOCKED");
    int found = yt_lists_find(s_lists_fl, slot_base(s_active), &s_info, card, a.plate, a.driver);
    if (found < 0) DENY("OFFLINE_LIST_READ_ERROR");
    int today = found ? yt_queue_count_today(&s_queue, a.plate, now_ms) : 0;
    int64_t fresh_s = s_confirmed_s > s_info.synced_at_s ? s_confirmed_s : s_info.synced_at_s;
    yt_failopen_decision_t d = yt_failopen_decide(&s_policy, found == 1, fresh_s, now_ms / 1000, now_ms > 0, today);
    if (d.verdict != YT_FO_ALLOW) DENY(yt_failopen_verdict_name(d.verdict));
    if (s_queue.full || yt_queue_fill_percent(&s_queue) >= 100) DENY("OFFLINE_QUEUE_FULL");
    if (strlen(s_info.site) >= YT_QUEUE_NAME_MAX || strlen(s_tank) >= YT_QUEUE_NAME_MAX) DENY("NAME_TOO_LONG");
    a.allowed = true;
    a.max_liters = d.max_liters;
    return a;
#undef DENY
}

/* ---------- kuyruğa yazma ---------- */

bool app_offline_record(const yt_session_t *s, double end_totalizer, bool recovered)
{
    int64_t now_ms = yt_time_now_ms();
    if (!s_queue_ok || now_ms <= 0) return false; /* zaman damgası gerekli: saat eşitlenince */
    yt_qrec_t r;
    memset(&r, 0, sizeof r);
    r.device_ts_ms = now_ms;
    r.start_totalizer = s->start_totalizer;
    r.end_totalizer = end_totalizer;
    r.liters = end_totalizer > s->start_totalizer ? end_totalizer - s->start_totalizer : 0;
    r.flags = YT_QREC_OFFLINE_AUTHORIZED | (recovered ? YT_QREC_RECOVERED : 0);
    strlcpy(r.card, s->card_id, sizeof r.card);
    if (s_active < 0 ||
        yt_lists_find(s_lists_fl, slot_base(s_active), &s_info, s->card_id, r.plate, r.driver) != 1) {
        /* Liste bu arada yenilendi ve kart düştüyse: kayıt yine yazılır, plaka bilinmez → sunucu
         * ERROR döner ve kayıt mutabakata park edilir. Akan yakıt kaybolmaz. */
        strlcpy(r.plate, "BILINMIYOR", sizeof r.plate);
    }
    strlcpy(r.site, s_active >= 0 ? s_info.site : "", sizeof r.site);
    strlcpy(r.tank, s_tank, sizeof r.tank);
    if (r.liters <= 0) return true; /* akış olmadı: kayda gerek yok */
    int e = yt_queue_push(&s_queue, &r);
    if (e != 0) {
        ESP_LOGE(TAG, "çevrimdışı kayıt kuyruğa YAZILAMADI (%d) — kuyruk dolu/flash hatası", e);
        return false;
    }
    yt_store_save_queue_seq(r.seq);
    ESP_LOGI(TAG, "çevrimdışı ikmal kuyruğa yazıldı: sıra %u, %s, %.3f L", (unsigned)r.seq, r.plate, r.liters);
    int fill = yt_queue_fill_percent(&s_queue);
    if (fill >= YT_QUEUE_WARN_PERCENT && !s_warned_full) {
        ESP_LOGW(TAG, "UYARI: çevrimdışı kuyruk %%%d dolu — bağlantı sağlanmalı", fill);
        s_warned_full = true;
    }
    return true;
}

/* ---------- arka plan istekleri ---------- */

static void url_encode(const char *in, char *out, size_t cap)
{
    size_t o = 0;
    for (const unsigned char *p = (const unsigned char *)in; *p && o + 4 < cap; p++) {
        if ((*p >= 'A' && *p <= 'Z') || (*p >= 'a' && *p <= 'z') || (*p >= '0' && *p <= '9') || *p == '-' ||
            *p == '_' || *p == '.') {
            out[o++] = (char)*p;
        } else {
            o += snprintf(out + o, cap - o, "%%%02X", *p);
        }
    }
    out[o] = '\0';
}

/* Yenilemenin sıradaki adımı. Yanıt işleyicileri yalnızca s_rf/s_cursor'ı ilerletir, istek
 * BIRAKMAZ: yanıt okunurken bağlantı hâlâ meşguldür (app_link_release sonra çağrılır). */
static bool submit_refresh_step(void)
{
    switch (s_rf) {
    case RF_POLICY:
        return app_link_submit(LINK_POLICY, "/telemetry/fail-open-policy", NULL);
    case RF_DENYLIST:
        return app_link_submit(LINK_DENYLIST, "/telemetry/rfid-denylist", NULL);
    case RF_WHITELIST: {
        char path[128], enc[64];
        url_encode(s_cursor, enc, sizeof enc);
        snprintf(path, sizeof path, "/telemetry/rfid-whitelist?limit=%d%s%s", YT_WL_PAGE_LIMIT,
                 s_cursor[0] ? "&after=" : "", enc);
        return app_link_submit(LINK_WHITELIST, path, NULL);
    }
    default:
        return false;
    }
}

static void refresh_done(bool ok, int64_t t, const char *why)
{
    if (!ok) ESP_LOGW(TAG, "liste yenilemesi başarısız (%s) — %d dk sonra", why, REFRESH_RETRY_MS / 60000);
    s_rf = RF_IDLE;
    s_rf_clock_retried = false;
    s_rf_failed = !ok;
    s_rf_next_ms = t + (ok ? REFRESH_OK_MS : REFRESH_RETRY_MS);
    s_writing = false;
    free(s_deny);
    s_deny = NULL;
    s_deny_n = 0;
}

void app_offline_on_network_up(int64_t t)
{
    s_sync_fail = 0;
    s_sync_next_ms = t;
    if (s_rf_failed) s_rf_next_ms = t;
}

bool app_offline_next_request(int64_t t)
{
    /* 1) Kuyruk senkronu — mali kayıt önce (yarım kalmış bir liste yenilemesinden de). */
    if (s_queue_ok && s_queue.pending > 0 && t >= s_sync_next_ms) {
        static yt_qrec_t recs[YT_SYNC_BATCH_MAX]; /* ~2,6 KB: ana görev yığınında değil */
        size_t n = yt_queue_peek(&s_queue, recs, YT_SYNC_BATCH_MAX);
        static char body[YT_SYNC_BODY_MAX];
        if (n && yt_api_body_sync_batch(body, sizeof body, recs, n)) {
            s_sync_n = n;
            for (size_t i = 0; i < n; i++) s_sync_seqs[i] = recs[i].seq;
            return app_link_submit(LINK_SYNC, "/telemetry/sync-batch", body);
        }
        /* Gövde kurulamadı (ör. şantiye adı yok): ilk kayıt park edilir, kuyruk tıkanmaz. */
        if (n) {
            ESP_LOGE(TAG, "kayıt %u gönderilemez biçimde — park edildi", (unsigned)recs[0].seq);
            yt_queue_mark(&s_queue, recs[0].seq, YT_QSTATE_PARKED);
        }
    }
    /* 2) Liste yenileme: politika → kara liste → whitelist sayfaları */
    if (s_rf == RF_IDLE && t >= s_rf_next_ms) s_rf = RF_POLICY;
    return s_rf != RF_IDLE && submit_refresh_step();
}

static int cmp_uid(const void *a, const void *b)
{
    return strcmp((const char *)a, (const char *)b);
}

static void on_deny_uid(void *ctx, const char *uid)
{
    if (s_deny_n < DENY_MAX && strlen(uid) < YT_LISTS_UID_MAX) strlcpy(s_deny[s_deny_n++], uid, YT_LISTS_UID_MAX);
}

static void on_wl_entry(void *ctx, const char *uid, const char *plate, const char *driver)
{
    if (s_writing) yt_lists_add_entry(&s_w, uid, plate, driver);
}

static void on_whitelist_page(const yt_http_resp_t *r, int64_t t)
{
    yt_api_wl_page_t pg;
    bool first = s_cursor[0] == '\0';
    if (first) {
        /* İlk sayfa: sürüm değişmediyse yazmadan "taze" say (flash aşınması yok). */
        if (yt_api_parse_whitelist_page(r->status, r->body, &pg, NULL, NULL) != YT_API_OK) {
            refresh_done(false, t, "whitelist");
            return;
        }
        snprintf(s_slot_ver, sizeof s_slot_ver, "%.8s%.8s", pg.version, s_dl_ver);
        int64_t now_s = yt_time_now_ms() / 1000;
        int64_t half_window_s = (int64_t)s_policy.whitelist_freshness_hours * 3600 / 2;
        if (s_active >= 0 && strcmp(s_slot_ver, s_info.version) == 0 && strcmp(pg.site, s_info.site) == 0 &&
            now_s - s_info.synced_at_s < half_window_s) {
            /* Liste aynı ve yuva yeterince taze: yazmadan doğrulandı say (flash aşınması yok). Yuva
             * tazelik penceresinin yarısını geçince yeniden yazılır: yeniden başlatmada da taze kalır. */
            s_confirmed_s = now_s;
            ESP_LOGI(TAG, "çevrimdışı listeler doğrulandı (değişmedi): %u kart, %u kara liste", (unsigned)s_info.wl_count,
                     (unsigned)s_info.dl_count);
            refresh_done(true, t, NULL);
            return;
        }
        strlcpy(s_wl_ver, pg.version, sizeof s_wl_ver);
        strlcpy(s_wl_site, pg.site, sizeof s_wl_site);
        int target = s_active == 0 ? 1 : 0;
        s_writing = yt_lists_begin(&s_w, s_lists_fl, slot_base(target), s_slot_size) == 0;
        if (!s_writing) {
            refresh_done(false, t, "flash");
            return;
        }
    }
    if (yt_api_parse_whitelist_page(r->status, r->body, &pg, on_wl_entry, NULL) != YT_API_OK ||
        strcmp(pg.version, s_wl_ver) != 0) {
        /* Sayfalar arasında liste değişti ya da sayfa bozuk: bu tur iptal, eskisi geçerli. */
        refresh_done(false, t, "liste sayfalar arasında değişti");
        return;
    }
    if (pg.next_cursor[0]) {
        strlcpy(s_cursor, pg.next_cursor, sizeof s_cursor);
        return;
    }
    /* Son sayfa: denylist'i (sıralı) ekle, başlığı yaz, yuvayı etkinleştir. */
    for (int i = 0; i < s_deny_n; i++) yt_lists_add_denied(&s_w, s_deny[i]);
    int target = s_active == 0 ? 1 : 0;
    int64_t now_s = yt_time_now_ms() / 1000;
    if (yt_lists_commit(&s_w, s_info.generation + 1, now_s, s_slot_ver, s_wl_site) != 0) {
        refresh_done(false, t, s_w.error == -1 ? "liste yuvaya sığmadı" : "yazım");
        return;
    }
    yt_lists_info_t ni;
    if (!yt_lists_open(s_lists_fl, slot_base(target), s_slot_size, &ni)) {
        refresh_done(false, t, "doğrulama");
        return;
    }
    s_active = target;
    s_info = ni;
    s_confirmed_s = now_s;
    ESP_LOGI(TAG, "çevrimdışı listeler güncellendi: %u kart, %u kara liste, sürüm %s (%s)", (unsigned)ni.wl_count,
             (unsigned)ni.dl_count, ni.version, ni.site);
    refresh_done(true, t, NULL);
}

void app_offline_on_response(link_kind_t kind, const yt_http_resp_t *r, int64_t t)
{
    /* Saat reddi: saat yanıtın Date başlığından düzeltildi, aynı adım bir kez hemen yinelenir. */
    if (kind != LINK_SYNC && s_rf != RF_IDLE && !s_rf_clock_retried && yt_api_is_clock_rejection(r->status, r->body)) {
        s_rf_clock_retried = true;
        return;
    }
    switch (kind) {
    case LINK_SYNC: {
        yt_sync_result_t res[YT_SYNC_BATCH_MAX];
        size_t n = 0;
        yt_api_outcome_t o = yt_api_parse_sync_batch(r->status, r->body, res, YT_SYNC_BATCH_MAX, &n);
        if (o == YT_API_OK) {
            size_t synced = 0, parked = 0;
            for (size_t i = 0; i < n; i++) {
                bool ours = false;
                for (size_t j = 0; j < s_sync_n; j++) ours |= s_sync_seqs[j] == res[i].seq;
                if (!ours) continue;
                yt_queue_mark(&s_queue, res[i].seq, res[i].state);
                if (res[i].state == YT_QSTATE_SYNCED) {
                    synced++;
                } else {
                    parked++;
                    ESP_LOGW(TAG, "kayıt %u sunucuda reddedildi (%s) — mutabakat için saklanıyor", (unsigned)res[i].seq,
                             res[i].error);
                }
            }
            ESP_LOGI(TAG, "senkron: %u kayıt sunucuya ulaştı, %u park, %u bekliyor", (unsigned)synced, (unsigned)parked,
                     (unsigned)s_queue.pending);
            s_sync_fail = 0;
            s_sync_next_ms = t;
            if (yt_queue_fill_percent(&s_queue) < YT_QUEUE_WARN_PERCENT) s_warned_full = false;
        } else if (o == YT_API_REJECTED) {
            /* Gövde reddedildi: aynısını göndermek döngü yaratır — park et, mutabakata kalsın. */
            for (size_t j = 0; j < s_sync_n; j++) yt_queue_mark(&s_queue, s_sync_seqs[j], YT_QSTATE_PARKED);
            ESP_LOGE(TAG, "senkron isteği reddedildi (HTTP %d) — %u kayıt park edildi", r->status, (unsigned)s_sync_n);
        } else {
            int64_t wait = (int64_t)SYNC_RETRY_MIN_MS << (s_sync_fail < 5 ? s_sync_fail : 5);
            if (wait > SYNC_RETRY_MAX_MS) wait = SYNC_RETRY_MAX_MS;
            s_sync_fail++;
            s_sync_next_ms = t + wait;
        }
        s_sync_n = 0;
        break;
    }
    case LINK_POLICY: {
        yt_failopen_policy_t p;
        if (yt_api_parse_failopen_policy(r->status, r->body, &p) != YT_API_OK) {
            refresh_done(false, t, "politika");
            break;
        }
        if (memcmp(&p, &s_policy, sizeof p) != 0) {
            s_policy = p;
            yt_store_save_policy(&p);
            ESP_LOGI(TAG, "fail-open politikası: çevrimdışı %s%s, araç başı %.0f L, günde %d, tazelik %d sa",
                     p.offline_dispense_allowed ? "açık" : "kapalı", p.fail_close ? " (FAIL-CLOSE)" : "",
                     p.max_liters_per_vehicle, p.max_daily_dispenses_per_vehicle, p.whitelist_freshness_hours);
        }
        s_rf = RF_DENYLIST;
        break;
    }
    case LINK_DENYLIST: {
        s_deny = calloc(DENY_MAX, YT_LISTS_UID_MAX);
        s_deny_n = 0;
        char ver[17];
        int n = 0;
        if (!s_deny ||
            yt_api_parse_denylist(r->status, r->body, ver, sizeof ver, on_deny_uid, NULL, &n) != YT_API_OK ||
            n > DENY_MAX) {
            refresh_done(false, t, n > DENY_MAX ? "kara liste çok büyük" : "kara liste");
            break;
        }
        qsort(s_deny, (size_t)s_deny_n, YT_LISTS_UID_MAX, cmp_uid);
        strlcpy(s_dl_ver, ver, sizeof s_dl_ver);
        s_rf = RF_WHITELIST;
        s_cursor[0] = '\0';
        break;
    }
    case LINK_WHITELIST:
        on_whitelist_page(r, t);
        break;
    default:
        break;
    }
}
