#include "yt_setup.h"

#include <stdio.h>
#include <string.h>

#include "cJSON.h"
#include "yt_api.h"

/* ---------- düğme ---------- */

void yt_button_init(yt_button_t *b)
{
    memset(b, 0, sizeof *b);
    b->since_ms = -1;
}

bool yt_button_long(yt_button_t *b, bool pressed, int64_t now_ms)
{
    if (!pressed) {
        b->released = true;
        b->fired = false;
        b->since_ms = -1;
        return false;
    }
    if (!b->released || b->fired) return false;
    if (b->since_ms < 0) b->since_ms = now_ms;
    if (now_ms - b->since_ms < YT_SETUP_HOLD_MS) return false;
    b->fired = true;
    return true;
}

/* ---------- form ---------- */

static int hex(char c)
{
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

bool yt_form_field(const char *body, size_t len, const char *key, char *out, size_t cap)
{
    size_t klen = strlen(key);
    const char *p = body, *end = body + len;
    out[0] = '\0';
    while (p < end) {
        const char *amp = memchr(p, '&', (size_t)(end - p));
        const char *stop = amp ? amp : end;
        if ((size_t)(stop - p) > klen && memcmp(p, key, klen) == 0 && p[klen] == '=') {
            size_t n = 0;
            for (const char *v = p + klen + 1; v < stop; v++) {
                char c = *v;
                if (c == '+') {
                    c = ' ';
                } else if (c == '%') {
                    int hi = stop - v > 2 ? hex(v[1]) : -1, lo = stop - v > 2 ? hex(v[2]) : -1;
                    if (hi < 0 || lo < 0) return false;
                    c = (char)(hi << 4 | lo);
                    v += 2;
                }
                /* Kontrol karakteri (satır sonu, NUL) hiçbir ayarda geçerli değil. */
                if ((unsigned char)c < 0x20 || c == 0x7f || n + 1 >= cap) {
                    out[0] = '\0';
                    return false;
                }
                out[n++] = c;
            }
            out[n] = '\0';
            return true;
        }
        if (!amp) break;
        p = amp + 1;
    }
    return true;
}

static void trim(char *s)
{
    size_t n = strlen(s), i = 0;
    while (n && s[n - 1] == ' ') s[--n] = '\0';
    while (s[i] == ' ') i++;
    memmove(s, s + i, n - i + 1);
}

static bool id_chars(const char *s)
{
    for (; *s; s++) {
        bool ok = (*s >= 'A' && *s <= 'Z') || (*s >= 'a' && *s <= 'z') || (*s >= '0' && *s <= '9') || *s == '-' || *s == '_';
        if (!ok) return false;
    }
    return true;
}

/* Boşluk, tırnak, kullanıcı bilgisi (@) ve sorgu içermeyen sade adres. */
static bool url_chars(const char *s)
{
    for (; *s; s++) {
        if ((unsigned char)*s <= 0x20 || (unsigned char)*s >= 0x7f || strchr("\"'<>\\@?#", *s)) return false;
    }
    return true;
}

/* ad[:port] — ad harf, rakam, nokta, tire. */
static bool host_ok(const char *s, size_t n)
{
    const char *colon = memchr(s, ':', n);
    size_t name = colon ? (size_t)(colon - s) : n;
    if (name == 0 || s[0] == '.' || s[0] == '-') return false;
    for (size_t i = 0; i < name; i++) {
        char c = s[i];
        if (!((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '.' || c == '-')) return false;
    }
    if (!colon) return true;
    size_t digits = n - name - 1;
    return digits >= 1 && digits <= 5 && strspn(colon + 1, "0123456789") >= digits;
}

/* "yakit.example.com" → "https://yakit.example.com/api/v1" */
static bool normalize_server(char *url, size_t cap, bool allow_http)
{
    char in[128];
    trim(url);
    if (snprintf(in, sizeof in, "%s", url) >= (int)sizeof in || !in[0]) return false;
    size_t n = strlen(in);
    while (n && in[n - 1] == '/') in[--n] = '\0';
    const char *scheme = "https://", *rest = in;
    char *sep = strstr(in, "://");
    if (sep) {
        if (strncmp(in, "https://", 8) == 0) rest = in + 8;
        else if (allow_http && strncmp(in, "http://", 7) == 0) scheme = "http://", rest = in + 7;
        else return false;
    }
    if (!url_chars(rest) || !host_ok(rest, strcspn(rest, "/"))) return false;
    int w = snprintf(url, cap, "%s%s%s", scheme, rest, strchr(rest, '/') ? "" : "/api/v1");
    return w > 0 && (size_t)w < cap;
}

static bool mqtt_ok(const char *url, bool allow_plain)
{
    const char *host = strncmp(url, "mqtts://", 8) == 0                 ? url + 8
                       : allow_plain && strncmp(url, "mqtt://", 7) == 0 ? url + 7
                                                                        : NULL;
    return host && url_chars(host) && host_ok(host, strlen(host));
}

yt_setup_err_t yt_setup_parse(const char *body, size_t len, const yt_setup_ctx_t *ctx, yt_setup_form_t *out)
{
    memset(out, 0, sizeof *out);
    if (!body || !len) return YT_SETUP_BAD_FORM;

    /* Ağ adı ve parolada baştaki/sondaki boşluk anlamlı olabilir: kırpılmaz. */
    if (!yt_form_field(body, len, "ssid", out->ssid, sizeof out->ssid) || !out->ssid[0]) return YT_SETUP_BAD_SSID;
    if (!yt_form_field(body, len, "pass", out->pass, sizeof out->pass)) return YT_SETUP_BAD_PASS;
    size_t pl = strlen(out->pass);
    if (pl != 0 && pl < 8) return YT_SETUP_BAD_PASS;
    if (pl == 64) {
        for (size_t i = 0; i < pl; i++) {
            if (hex(out->pass[i]) < 0) return YT_SETUP_BAD_PASS; /* 64 karakter yalnızca ham PSK olabilir */
        }
    }

    if (!yt_form_field(body, len, "server", out->srv_url, sizeof out->srv_url) ||
        !normalize_server(out->srv_url, sizeof out->srv_url, ctx->allow_http)) {
        return YT_SETUP_BAD_URL;
    }

    char raw[40];
    if (!yt_form_field(body, len, "claim", raw, sizeof raw)) return YT_SETUP_BAD_CLAIM;
    size_t n = 0;
    for (const char *p = raw; *p; p++) {
        char c = *p;
        if (c == ' ' || c == '-') continue;
        if (c >= 'a' && c <= 'z') c = (char)(c - 'a' + 'A');
        if (!((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) || n + 1 >= sizeof out->claim) return YT_SETUP_BAD_CLAIM;
        out->claim[n++] = c;
    }
    out->claim[n] = '\0';
    if (n == 0 ? !ctx->claimed : n < 6) return YT_SETUP_BAD_CLAIM;

    if (!yt_form_field(body, len, "device", out->device_id, sizeof out->device_id)) return YT_SETUP_BAD_DEVICE_ID;
    trim(out->device_id);
    if (!out->device_id[0] && ctx->default_device_id) {
        snprintf(out->device_id, sizeof out->device_id, "%s", ctx->default_device_id);
    }
    if (strlen(out->device_id) < 3 || !id_chars(out->device_id)) return YT_SETUP_BAD_DEVICE_ID;

    if (!yt_form_field(body, len, "tank", out->tank, sizeof out->tank)) return YT_SETUP_BAD_TANK;
    trim(out->tank);

    if (!yt_form_field(body, len, "mqtt", out->mqtt_url, sizeof out->mqtt_url)) return YT_SETUP_BAD_MQTT;
    trim(out->mqtt_url);
    if (out->mqtt_url[0] && !mqtt_ok(out->mqtt_url, ctx->allow_http)) return YT_SETUP_BAD_MQTT;
    return YT_SETUP_OK;
}

const char *yt_setup_err_field(yt_setup_err_t e)
{
    switch (e) {
    case YT_SETUP_BAD_SSID: return "ssid";
    case YT_SETUP_BAD_PASS: return "pass";
    case YT_SETUP_BAD_URL: return "server";
    case YT_SETUP_BAD_CLAIM: return "claim";
    case YT_SETUP_BAD_DEVICE_ID: return "device";
    case YT_SETUP_BAD_TANK: return "tank";
    case YT_SETUP_BAD_MQTT: return "mqtt";
    default: return "";
    }
}

const char *yt_setup_err_text(yt_setup_err_t e)
{
    switch (e) {
    case YT_SETUP_OK: return "";
    case YT_SETUP_BAD_SSID: return "WiFi ağını seçin ya da yazın (en çok 32 karakter).";
    case YT_SETUP_BAD_PASS: return "WiFi parolası 8-63 karakter olmalı (açık ağda boş).";
    case YT_SETUP_BAD_URL: return "Sunucu adresi geçersiz. Örnek: yakit.example.com";
    case YT_SETUP_BAD_CLAIM: return "Eşleştirme kodu eksik ya da hatalı. Panelde yeni kod üretin.";
    case YT_SETUP_BAD_DEVICE_ID: return "Cihaz kimliği 3-63 karakter; harf, rakam, - ve _ olabilir.";
    case YT_SETUP_BAD_TANK: return "Tank adı çok uzun ya da geçersiz.";
    case YT_SETUP_BAD_MQTT: return "MQTT adresi mqtts:// ile başlamalı.";
    default: return "Form okunamadı.";
    }
}

/* ---------- claim ---------- */

size_t yt_setup_claim_body(char *buf, size_t cap, const yt_setup_form_t *f, const char *mac, const char *model,
                           const char *hw_rev)
{
    cJSON *j = cJSON_CreateObject();
    cJSON_AddStringToObject(j, "code", f->claim);
    cJSON_AddStringToObject(j, "deviceId", f->device_id);
    cJSON_AddStringToObject(j, "macAddress", mac);
    cJSON_AddStringToObject(j, "model", model);
    cJSON_AddStringToObject(j, "hardwareRevision", hw_rev);
    bool ok = cJSON_PrintPreallocated(j, buf, (int)cap, false);
    cJSON_Delete(j);
    return ok ? strlen(buf) : 0;
}

static bool take(const cJSON *o, const char *key, char *dst, size_t cap)
{
    const cJSON *v = cJSON_GetObjectItemCaseSensitive(o, key);
    if (!cJSON_IsString(v) || !v->valuestring || strlen(v->valuestring) >= cap) return false;
    strcpy(dst, v->valuestring);
    return true;
}

void yt_setup_slug(const char *name, char *out, size_t cap)
{
    size_t n = 0;
    for (const unsigned char *p = (const unsigned char *)name; *p && n + 1 < cap; p++) {
        if ((*p & 0xC0) == 0x80) continue; /* çok baytlı karakter tek '-' */
        bool ok = (*p >= 'A' && *p <= 'Z') || (*p >= 'a' && *p <= 'z') || (*p >= '0' && *p <= '9') || *p == '_' || *p == '-';
        out[n++] = ok ? (char)*p : '-';
    }
    out[n] = '\0';
}

yt_claim_outcome_t yt_setup_parse_claim(int http_status, const char *json, yt_setup_claim_t *out, char *code, size_t cap)
{
    memset(out, 0, sizeof *out);
    code[0] = '\0';
    if (http_status == 200) {
        cJSON *root = cJSON_Parse(json ? json : "");
        const cJSON *d = cJSON_GetObjectItemCaseSensitive(root, "data");
        char site[129] = "";
        bool ok = take(d, "secret", out->secret, sizeof out->secret) && strlen(out->secret) >= 32 &&
                  take(d, "deviceId", out->device_id, sizeof out->device_id) &&
                  take(d, "tenantId", out->tenant_id, sizeof out->tenant_id);
        if (ok && !take(d, "tankName", out->tank, sizeof out->tank)) out->tank[0] = '\0';
        if (ok && (!take(d, "mqttUrl", out->mqtt_url, sizeof out->mqtt_url) || !mqtt_ok(out->mqtt_url, true))) out->mqtt_url[0] = '\0';
        if (ok && take(d, "siteName", site, sizeof site)) yt_setup_slug(site, out->site_id, sizeof out->site_id);
        cJSON_Delete(root);
        if (ok) return YT_CLAIM_OK;
        /* Yanıt kesilmiş olabilir: sunucu aynı cihaza aynı kodla yeniden verir. */
        memset(out, 0, sizeof *out);
        snprintf(code, cap, "BAD_RESPONSE");
        return YT_CLAIM_RETRY;
    }
    if (http_status > 0) {
        char c[YT_API_CODE_MAX];
        yt_api_error_code(json, c, sizeof c);
        if (c[0]) snprintf(code, cap, "%s", c);
        else snprintf(code, cap, "HTTP_%d", http_status);
    } else {
        snprintf(code, cap, "NO_RESPONSE");
    }
    if (http_status == 400 || http_status == 403 || http_status == 404 || http_status == 409) return YT_CLAIM_REJECTED;
    return YT_CLAIM_RETRY;
}

const char *yt_setup_claim_text(const char *code)
{
    static const struct { const char *code, *text; } T[] = {
        { "CLAIM_CODE_INVALID", "Eşleştirme kodu geçersiz. Kodu kontrol edin." },
        { "CLAIM_CODE_EXPIRED", "Eşleştirme kodunun süresi dolmuş. Panelde yeni kod üretin." },
        { "CLAIM_CODE_ALREADY_USED", "Bu kod daha önce kullanılmış. Panelde yeni kod üretin." },
        { "DEVICE_ID_TAKEN", "Bu cihaz kimliği başka bir cihazda kayıtlı. Farklı kimlik yazın." },
        { "NO_RESPONSE", "Sunucuya ulaşılamadı. Adresi ve internet bağlantısını kontrol edin." },
        { "BAD_RESPONSE", "Sunucunun yanıtı okunamadı. Yeniden deneyin." },
        { "HTTP_404", "Adres bulunamadı. Sunucu adresini kontrol edin." },
        { "HTTP_429", "Çok fazla deneme. Bir dakika sonra yeniden deneyin." },
    };
    for (size_t i = 0; i < sizeof T / sizeof T[0]; i++) {
        if (strcmp(T[i].code, code) == 0) return T[i].text;
    }
    return "Sunucu eşleştirmeyi reddetti.";
}

/* ---------- erişim noktası ---------- */

void yt_setup_ap_ssid(const uint8_t mac[6], char *out, size_t cap)
{
    snprintf(out, cap, "YAKIT-%02X%02X%02X", mac[3], mac[4], mac[5]);
}

void yt_setup_default_device_id(const uint8_t mac[6], char *out, size_t cap)
{
    snprintf(out, cap, "ESP32-%02X%02X%02X%02X%02X%02X", mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
}

void yt_setup_ap_password(void (*rng)(void *buf, size_t len), char out[YT_SETUP_AP_PASS_LEN + 1])
{
    static const char set[] = "abcdefghjkmnpqrstuvwxyz23456789"; /* 31: i, l, o, 0, 1 yok */
    const unsigned n = sizeof set - 1;
    for (int i = 0; i < YT_SETUP_AP_PASS_LEN;) {
        uint8_t b;
        rng(&b, 1);
        if (b >= 256 - 256 % n) continue; /* yanlılık olmasın */
        out[i++] = set[b % n];
    }
    out[YT_SETUP_AP_PASS_LEN] = '\0';
}

size_t yt_dns_captive_reply(const uint8_t *q, size_t n, uint8_t *out, size_t cap, const uint8_t ip[4])
{
    /* Başlık 12 bayt; tek soru, standart sorgu. */
    if (n < 17 || n > 512 || (q[2] & 0x80) || ((q[2] >> 3) & 0x0f) != 0 || q[4] != 0 || q[5] != 1) return 0;
    size_t i = 12;
    while (i < n && q[i] != 0) {
        if (q[i] > 63) return 0; /* sıkıştırma soruda olmaz */
        i += q[i] + 1u;
    }
    if (i + 5 > n) return 0;
    size_t qend = i + 5;
    bool is_a = q[i + 1] == 0 && q[i + 2] == 1 && q[i + 3] == 0 && q[i + 4] == 1;
    size_t total = qend + (is_a ? 16 : 0);
    if (total > cap) return 0;
    memcpy(out, q, qend);
    out[2] = (uint8_t)(0x84 | (q[2] & 0x01)); /* yanıt, yetkili; RD aynen */
    out[3] = 0;
    memset(out + 6, 0, 6);
    if (!is_a) return qend; /* AAAA vb.: boş yanıt (telefon A'ya düşsün) */
    out[7] = 1;
    static const uint8_t rr[12] = { 0xC0, 0x0C, 0, 1, 0, 1, 0, 0, 0, 10, 0, 4 };
    memcpy(out + qend, rr, sizeof rr);
    memcpy(out + qend + 12, ip, 4);
    return total;
}
