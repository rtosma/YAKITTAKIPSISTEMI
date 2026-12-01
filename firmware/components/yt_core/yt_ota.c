#include "yt_ota.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "cJSON.h"
#include "mbedtls/base64.h"
#include "mbedtls/pk.h"
#include "mbedtls/sha256.h"

const char *yt_ota_verdict_name(yt_ota_verdict_t v)
{
    switch (v) {
    case YT_OTA_OK: return "OK";
    case YT_OTA_BAD_PAYLOAD: return "BAD_PAYLOAD";
    case YT_OTA_NO_KEY: return "NO_PUBLIC_KEY";
    case YT_OTA_BAD_SIGNATURE: return "BAD_SIGNATURE";
    case YT_OTA_WRONG_HARDWARE: return "WRONG_HARDWARE";
    case YT_OTA_ALREADY_RUNNING: return "ALREADY_RUNNING";
    case YT_OTA_DOWNGRADE: return "DOWNGRADE";
    case YT_OTA_INSECURE_URL: return "INSECURE_URL";
    case YT_OTA_BUSY: return "DISPENSE_IN_PROGRESS";
    }
    return "?";
}

/* ---------- komut ---------- */

/* Kimlik, sürüm ve donanım revizyonu: gövdelere kaçışsız yazılır, imzalı metinde satır ayırır. */
static bool plain(const char *s, bool space_ok)
{
    if (!*s) return false;
    for (; *s; s++) {
        bool ok = (*s >= 'a' && *s <= 'z') || (*s >= 'A' && *s <= 'Z') || (*s >= '0' && *s <= '9') ||
                  strchr("-_.+:/", *s) || (space_ok && *s == ' ');
        if (!ok) return false;
    }
    return true;
}

static bool url_chars(const char *s)
{
    if (!*s) return false;
    for (; *s; s++) {
        if ((unsigned char)*s <= 0x20 || (unsigned char)*s >= 0x7f || *s == '"' || *s == '\\') return false;
    }
    return true;
}

/* Kesmeden kopyalar: sığmayan alan geçersizdir. */
static bool take(const cJSON *obj, const char *key, char *dst, size_t cap)
{
    const cJSON *v = cJSON_GetObjectItemCaseSensitive(obj, key);
    if (!cJSON_IsString(v) || !v->valuestring) return false;
    size_t n = strlen(v->valuestring);
    if (n >= cap) return false;
    memcpy(dst, v->valuestring, n + 1);
    return true;
}

static int hex_digit(char c)
{
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

static bool from_hex(const char *hex, uint8_t *out, size_t n)
{
    if (!hex || strlen(hex) != 2 * n) return false;
    for (size_t i = 0; i < n; i++) {
        int hi = hex_digit(hex[2 * i]), lo = hex_digit(hex[2 * i + 1]);
        if (hi < 0 || lo < 0) return false;
        out[i] = (uint8_t)(hi << 4 | lo);
    }
    return true;
}

bool yt_ota_parse(const char *json, size_t len, yt_ota_cmd_t *out)
{
    memset(out, 0, sizeof *out);
    if (!json || !len) return false;
    cJSON *root = cJSON_ParseWithLength(json, len);
    if (!cJSON_IsObject(root)) {
        cJSON_Delete(root);
        return false;
    }
    char sig[4 * ((YT_OTA_SIG_MAX + 2) / 3) + 1] = "";
    bool id_ok = take(root, "commandId", out->command_id, sizeof out->command_id) && plain(out->command_id, false);
    if (!id_ok) out->command_id[0] = '\0';
    bool ok = id_ok &&
              take(root, "artifactId", out->artifact_id, sizeof out->artifact_id) && plain(out->artifact_id, false) &&
              take(root, "version", out->version, sizeof out->version) && plain(out->version, false) &&
              take(root, "hardwareRevision", out->hw_rev, sizeof out->hw_rev) && plain(out->hw_rev, true) &&
              take(root, "artifactUrl", out->url, sizeof out->url) && url_chars(out->url) &&
              take(root, "sha256", out->sha_hex, sizeof out->sha_hex) &&
              from_hex(out->sha_hex, out->sha256, sizeof out->sha256) && take(root, "signature", sig, sizeof sig);
    cJSON_Delete(root);
    if (!ok) return false;
    for (char *p = out->sha_hex; *p; p++) {
        if (*p >= 'A' && *p <= 'F') *p = (char)(*p - 'A' + 'a');
    }
    size_t n = 0;
    if (mbedtls_base64_decode(out->sig, sizeof out->sig, &n, (const unsigned char *)sig, strlen(sig)) != 0 || n == 0) {
        return false;
    }
    out->sig_len = (uint32_t)n;
    return true;
}

size_t yt_ota_message(char *buf, size_t cap, const char *version, const char *hw_rev, const char *sha_hex)
{
    int n = snprintf(buf, cap, "YAKITTAKIP-OTA-1\n%s\n%s\n%s", version, hw_rev, sha_hex);
    return n > 0 && (size_t)n < cap ? (size_t)n : 0;
}

bool yt_ota_signature_ok(const char *pub_hex, const yt_ota_cmd_t *c)
{
    /* SubjectPublicKeyInfo (id-ecPublicKey, prime256v1) öneki + sıkıştırılmamış nokta. */
    static const uint8_t spki[26] = {
        0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
        0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00,
    };
    uint8_t der[sizeof spki + YT_OTA_PUB_HEX_LEN / 2];
    memcpy(der, spki, sizeof spki);
    if (!from_hex(pub_hex, der + sizeof spki, YT_OTA_PUB_HEX_LEN / 2)) return false;

    char msg[YT_OTA_MESSAGE_MAX];
    size_t n = yt_ota_message(msg, sizeof msg, c->version, c->hw_rev, c->sha_hex);
    uint8_t hash[32];
    if (!n || mbedtls_sha256((const unsigned char *)msg, n, hash, 0) != 0) return false;

    mbedtls_pk_context pk;
    mbedtls_pk_init(&pk);
    bool ok = mbedtls_pk_parse_public_key(&pk, der, sizeof der) == 0 &&
              mbedtls_pk_verify(&pk, MBEDTLS_MD_SHA256, hash, sizeof hash, c->sig, c->sig_len) == 0;
    mbedtls_pk_free(&pk);
    return ok;
}

/* ---------- sürüm ---------- */

typedef struct {
    unsigned long n[3];
    const char *pre;     /* "-" sonrası; yoksa "" */
    size_t pre_len;
} ver_t;

static bool parse_version(const char *s, ver_t *v)
{
    if (!s) return false;
    if (*s == 'v' || *s == 'V') s++;
    for (int i = 0; i < 3; i++) {
        size_t digits = strspn(s, "0123456789");
        if (digits == 0 || digits > 9) return false;
        v->n[i] = strtoul(s, NULL, 10);
        s += digits;
        if (i < 2 && *s++ != '.') return false;
    }
    v->pre = "";
    v->pre_len = 0;
    if (*s == '-') {
        v->pre = s + 1;
        v->pre_len = strcspn(s + 1, "+");
        if (v->pre_len == 0) return false;
        s += 1 + v->pre_len;
    }
    return *s == '\0' || *s == '+';
}

/* Ön sürüm: sayısal parçalar sayı olarak, sayısal olan olmayandan küçük, kısa olan küçük (semver §11). */
static int cmp_pre(const ver_t *a, const ver_t *b)
{
    const char *p = a->pre, *pe = p + a->pre_len, *q = b->pre, *qe = q + b->pre_len;
    if (p == pe || q == qe) return (p == pe) - (q == qe); /* ön sürümsüz olan büyük */
    for (;;) {
        size_t pl = 0, ql = 0;
        while (p + pl < pe && p[pl] != '.') pl++;
        while (q + ql < qe && q[ql] != '.') ql++;
        bool pn = pl && strspn(p, "0123456789") >= pl, qn = ql && strspn(q, "0123456789") >= ql;
        int c;
        if (pn && qn) {
            while (pl > 1 && *p == '0') p++, pl--;
            while (ql > 1 && *q == '0') q++, ql--;
            c = pl != ql ? (pl > ql) - (pl < ql) : memcmp(p, q, pl);
        } else if (pn != qn) {
            c = pn ? -1 : 1;
        } else {
            c = memcmp(p, q, pl < ql ? pl : ql);
            if (c == 0) c = (pl > ql) - (pl < ql);
        }
        if (c) return c < 0 ? -1 : 1;
        p += pl;
        q += ql;
        if (p == pe || q == qe) return (q == qe) - (p == pe);
        p++;
        q++;
    }
}

int yt_ota_version_cmp(const char *a, const char *b, bool *comparable)
{
    ver_t va, vb;
    *comparable = parse_version(a, &va) && parse_version(b, &vb);
    if (!*comparable) return 0;
    for (int i = 0; i < 3; i++) {
        if (va.n[i] != vb.n[i]) return va.n[i] > vb.n[i] ? 1 : -1;
    }
    return cmp_pre(&va, &vb);
}

yt_ota_verdict_t yt_ota_check(const yt_ota_cmd_t *c, const yt_ota_policy_t *p)
{
    if (!c->command_id[0] || !c->sig_len) return YT_OTA_BAD_PAYLOAD;
    if (!p->pub_hex || !p->pub_hex[0]) return YT_OTA_NO_KEY;
    if (!yt_ota_signature_ok(p->pub_hex, c)) return YT_OTA_BAD_SIGNATURE;
    if (strcmp(c->hw_rev, p->hw_rev) != 0) return YT_OTA_WRONG_HARDWARE;
    if (strcmp(c->version, p->running_version) == 0) return YT_OTA_ALREADY_RUNNING;
    bool comparable;
    if (yt_ota_version_cmp(c->version, p->running_version, &comparable) < 0) return YT_OTA_DOWNGRADE;
    bool https = strncmp(c->url, "https://", 8) == 0;
    if (!https && !(p->allow_http && strncmp(c->url, "http://", 7) == 0)) return YT_OTA_INSECURE_URL;
    return YT_OTA_OK;
}

/* esp_image_header_t (24) + esp_image_segment_header_t (8) + esp_app_desc_t; düzen
 * app_ota.c'de ESP-IDF yapılarıyla derleme zamanında denetlenir. */
bool yt_ota_image_ok(const uint8_t *head, size_t len, const char *project, const char *version)
{
    if (len < YT_OTA_HEADER_BYTES) return false;
    if (head[0] != 0xE9 || head[12] != 0 || head[13] != 0) return false; /* ESP_IMAGE_HEADER_MAGIC, ESP_CHIP_ID_ESP32 */
    if (head[32] != 0x32 || head[33] != 0x54 || head[34] != 0xCD || head[35] != 0xAB) return false;
    char ver[33] = "", name[33] = "";
    memcpy(ver, head + 48, 32);
    memcpy(name, head + 80, 32);
    return strcmp(ver, version) == 0 && strcmp(name, project) == 0;
}

/* ---------- durum makinesi ---------- */

static void set_text(char *dst, size_t cap, const char *src)
{
    snprintf(dst, cap, "%s", src);
}

/* force: etkin güncellemenin kesin sonucu. Ret bildirimleri bekleyen bir sonucu ezmez (sunucu
 * reddi zaten MQTT NACK'ten bilir). */
static void queue_report(yt_ota_t *o, yt_ota_report_t r, const yt_ota_cmd_t *c, const char *reason, bool force)
{
    if (!c->command_id[0]) return;
    if (o->st.report != YT_OTA_REPORT_NONE && !force) return;
    o->st.report = (uint8_t)r;
    set_text(o->st.report_reason, sizeof o->st.report_reason, reason);
    set_text(o->st.report_command_id, sizeof o->st.report_command_id, c->command_id);
    set_text(o->st.report_artifact_id, sizeof o->st.report_artifact_id, c->artifact_id);
    set_text(o->st.report_version, sizeof o->st.report_version, c->version);
}

static void finish(yt_ota_t *o, yt_ota_report_t r, const char *reason)
{
    queue_report(o, r, &o->st.cmd, reason, true);
    o->st.phase = YT_OTA_IDLE;
    o->st.attempts = 0;
    o->st.reason[0] = '\0';
    memset(&o->st.cmd, 0, sizeof o->st.cmd);
}

void yt_ota_init(yt_ota_t *o, const yt_ota_state_t *saved)
{
    memset(o, 0, sizeof *o);
    o->idle_since_ms = -1;
    o->health_timeout_ms = YT_OTA_HEALTH_TIMEOUT_MS;
    if (saved && saved->magic == YT_OTA_MAGIC && saved->phase <= YT_OTA_VERIFYING &&
        saved->report <= YT_OTA_REPORT_ROLLED_BACK && saved->cmd.sig_len <= YT_OTA_SIG_MAX) {
        o->st = *saved;
        o->st.reason[sizeof o->st.reason - 1] = '\0';
        o->st.report_reason[sizeof o->st.report_reason - 1] = '\0';
        o->st.report_command_id[sizeof o->st.report_command_id - 1] = '\0';
        o->st.report_artifact_id[sizeof o->st.report_artifact_id - 1] = '\0';
        o->st.report_version[sizeof o->st.report_version - 1] = '\0';
        o->st.cmd.command_id[sizeof o->st.cmd.command_id - 1] = '\0';
        o->st.cmd.artifact_id[sizeof o->st.cmd.artifact_id - 1] = '\0';
        o->st.cmd.version[sizeof o->st.cmd.version - 1] = '\0';
        o->st.cmd.hw_rev[sizeof o->st.cmd.hw_rev - 1] = '\0';
        o->st.cmd.url[sizeof o->st.cmd.url - 1] = '\0';
        o->st.cmd.sha_hex[sizeof o->st.cmd.sha_hex - 1] = '\0';
    }
    o->st.magic = YT_OTA_MAGIC;
}

void yt_ota_on_boot(yt_ota_t *o, const char *running_version, bool pending_verify)
{
    bool ours = strcmp(o->st.cmd.version, running_version) == 0;
    switch ((yt_ota_phase_t)o->st.phase) {
    case YT_OTA_DOWNLOADING:
    case YT_OTA_READY:
        /* Yarım ya da henüz etkinleştirilmemiş: yeniden indir (deneme sayısı korunur). */
        o->st.phase = YT_OTA_WAITING;
        break;
    case YT_OTA_BOOTING:
    case YT_OTA_VERIFYING:
        if (!ours) {
            finish(o, YT_OTA_REPORT_ROLLED_BACK, o->st.reason[0] ? o->st.reason : "BOOT_FAILED");
        } else if (pending_verify) {
            o->st.phase = YT_OTA_VERIFYING;
        } else {
            finish(o, YT_OTA_REPORT_INSTALLED, ""); /* kalıcı işaretlendi, kayıt yazılamadan kapandı */
        }
        break;
    default:
        break;
    }
    if (pending_verify && o->st.phase != YT_OTA_VERIFYING) {
        /* Kayıt yok (NVS silinmiş): imaj yine de denetlenmeden kalıcı olamaz. */
        memset(&o->st.cmd, 0, sizeof o->st.cmd);
        o->st.reader_was_ok = 0;
        o->st.phase = YT_OTA_VERIFYING;
    }
}

yt_ota_accept_t yt_ota_accept(yt_ota_t *o, const yt_ota_cmd_t *c, yt_ota_verdict_t verdict, int64_t now_ms)
{
    yt_ota_cmd_t *cur = &o->st.cmd;
    bool active = o->st.phase != YT_OTA_IDLE;
    if (active && c->command_id[0] && strcmp(cur->command_id, c->command_id) == 0) return YT_OTA_DUPLICATE;

    if (verdict != YT_OTA_OK && verdict != YT_OTA_ALREADY_RUNNING) {
        queue_report(o, YT_OTA_REPORT_FAILED, c, yt_ota_verdict_name(verdict), false);
        return YT_OTA_REFUSED;
    }
    if (active && o->st.phase != YT_OTA_WAITING) {
        bool same = strcmp(cur->version, c->version) == 0 && strcmp(cur->sha_hex, c->sha_hex) == 0;
        if (same) {
            /* Aynı imajın yeni dağıtımı: sonuç yeni komuta bildirilir. */
            set_text(cur->command_id, sizeof cur->command_id, c->command_id);
            set_text(cur->artifact_id, sizeof cur->artifact_id, c->artifact_id);
            return YT_OTA_DUPLICATE;
        }
        queue_report(o, YT_OTA_REPORT_FAILED, c, "OTA_IN_PROGRESS", false);
        return YT_OTA_REFUSED;
    }
    if (verdict == YT_OTA_ALREADY_RUNNING) {
        queue_report(o, YT_OTA_REPORT_INSTALLED, c, "ALREADY_RUNNING", false);
        return YT_OTA_DUPLICATE;
    }
    if (active) queue_report(o, YT_OTA_REPORT_FAILED, cur, "SUPERSEDED", false);
    *cur = *c;
    o->st.phase = YT_OTA_WAITING;
    o->st.attempts = 0;
    o->st.reason[0] = '\0';
    o->next_try_ms = now_ms;
    return YT_OTA_ACCEPTED;
}

void yt_ota_tick(yt_ota_t *o, bool busy, int64_t now_ms)
{
    if (busy) o->idle_since_ms = -1;
    else if (o->idle_since_ms < 0) o->idle_since_ms = now_ms;
}

static bool idle_long_enough(const yt_ota_t *o, int64_t now_ms)
{
    return o->idle_since_ms >= 0 && now_ms - o->idle_since_ms >= YT_OTA_IDLE_MS;
}

bool yt_ota_take_start(yt_ota_t *o, bool net_up, bool reader_ok, int64_t now_ms)
{
    if (o->st.phase != YT_OTA_WAITING) return false;
    if (o->st.attempts >= YT_OTA_MAX_ATTEMPTS) { /* her denemede güç kesildi / çöktü */
        finish(o, YT_OTA_REPORT_FAILED, "ATTEMPTS_EXHAUSTED");
        return false;
    }
    if (!net_up || now_ms < o->next_try_ms || !idle_long_enough(o, now_ms)) return false;
    o->st.attempts++;
    o->st.reader_was_ok = reader_ok;
    o->st.phase = YT_OTA_DOWNLOADING;
    return true;
}

bool yt_ota_must_cancel(const yt_ota_t *o)
{
    return o->st.phase == YT_OTA_DOWNLOADING && o->idle_since_ms < 0;
}

void yt_ota_on_download(yt_ota_t *o, yt_ota_dl_t r, int64_t now_ms)
{
    if (o->st.phase != YT_OTA_DOWNLOADING) return;
    switch (r) {
    case YT_OTA_DL_OK:
        o->st.phase = YT_OTA_READY;
        break;
    case YT_OTA_DL_CANCELLED:
        if (o->st.attempts) o->st.attempts--; /* ikmal önceliği deneme hakkı yemez */
        o->st.phase = YT_OTA_WAITING;
        o->next_try_ms = now_ms + YT_OTA_RETRY_MIN_MS;
        break;
    case YT_OTA_DL_HASH:
        finish(o, YT_OTA_REPORT_FAILED, "HASH_MISMATCH");
        break;
    case YT_OTA_DL_IMAGE:
        finish(o, YT_OTA_REPORT_FAILED, "BAD_IMAGE");
        break;
    default: {
        if (o->st.attempts >= YT_OTA_MAX_ATTEMPTS) {
            finish(o, YT_OTA_REPORT_FAILED, r == YT_OTA_DL_FLASH ? "FLASH_ERROR" : "DOWNLOAD_FAILED");
            break;
        }
        int64_t wait = (int64_t)YT_OTA_RETRY_MIN_MS << (o->st.attempts > 0 ? o->st.attempts - 1 : 0);
        o->st.phase = YT_OTA_WAITING;
        o->next_try_ms = now_ms + (wait > YT_OTA_RETRY_MAX_MS ? YT_OTA_RETRY_MAX_MS : wait);
        break;
    }
    }
}

bool yt_ota_take_reboot(yt_ota_t *o, int64_t now_ms)
{
    if (o->st.phase != YT_OTA_READY || !idle_long_enough(o, now_ms)) return false;
    o->st.phase = YT_OTA_BOOTING;
    o->st.reason[0] = '\0';
    return true;
}

void yt_ota_on_activate_failed(yt_ota_t *o)
{
    if (o->st.phase == YT_OTA_BOOTING) finish(o, YT_OTA_REPORT_FAILED, "ACTIVATE_FAILED");
}

yt_ota_health_result_t yt_ota_health(yt_ota_t *o, const yt_ota_health_t *h, int64_t uptime_ms)
{
    if (o->st.phase != YT_OTA_VERIFYING || uptime_ms < YT_OTA_HEALTH_MIN_MS) return YT_OTA_HEALTH_WAIT;
    bool reader = h->reader_ok || !o->st.reader_was_ok;
    if (h->self_test_ok && h->server_ok && reader) {
        finish(o, YT_OTA_REPORT_INSTALLED, "");
        return YT_OTA_HEALTH_PASS;
    }
    if (o->idle_since_ms < 0) return YT_OTA_HEALTH_WAIT; /* ikmal ortasında geri alma yok */
    /* Öz-test beklemekle düzelmez; ağ, sunucu ve okuyucu için süre tanınır. */
    if (h->self_test_ok && uptime_ms < (int64_t)o->health_timeout_ms) return YT_OTA_HEALTH_WAIT;
    set_text(o->st.reason, sizeof o->st.reason,
             !h->self_test_ok ? "SELF_TEST_FAILED" : !h->server_ok ? "SERVER_UNREACHABLE" : "READER_FAILED");
    return YT_OTA_HEALTH_FAIL;
}

void yt_ota_on_rollback_failed(yt_ota_t *o)
{
    if (o->st.phase == YT_OTA_VERIFYING) finish(o, YT_OTA_REPORT_FAILED, "ROLLBACK_FAILED");
}

void yt_ota_report_done(yt_ota_t *o)
{
    o->st.report = YT_OTA_REPORT_NONE;
    o->st.report_reason[0] = o->st.report_command_id[0] = o->st.report_artifact_id[0] = o->st.report_version[0] = '\0';
}

const char *yt_ota_report_name(yt_ota_report_t r)
{
    switch (r) {
    case YT_OTA_REPORT_INSTALLED: return "INSTALLED";
    case YT_OTA_REPORT_FAILED: return "FAILED";
    case YT_OTA_REPORT_ROLLED_BACK: return "ROLLED_BACK";
    default: return "NONE";
    }
}

size_t yt_ota_status_body(char *buf, size_t cap, const yt_ota_t *o, const char *running_version)
{
    const yt_ota_state_t *s = &o->st;
    if (s->report == YT_OTA_REPORT_NONE || !plain(s->report_command_id, false)) return 0;
    cJSON *j = cJSON_CreateObject();
    cJSON_AddStringToObject(j, "commandId", s->report_command_id);
    if (s->report_artifact_id[0]) cJSON_AddStringToObject(j, "artifactId", s->report_artifact_id);
    if (s->report_version[0]) cJSON_AddStringToObject(j, "version", s->report_version);
    cJSON_AddStringToObject(j, "status", yt_ota_report_name((yt_ota_report_t)s->report));
    if (s->report_reason[0]) cJSON_AddStringToObject(j, "reason", s->report_reason);
    cJSON_AddStringToObject(j, "currentVersion", running_version);
    bool ok = cJSON_PrintPreallocated(j, buf, (int)cap, false);
    cJSON_Delete(j);
    return ok ? strlen(buf) : 0;
}
