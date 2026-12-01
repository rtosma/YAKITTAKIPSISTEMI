#include <stdlib.h>

#include "yt_setup.h"
#include "yt_test.h"

static const yt_setup_ctx_t FRESH = { .claimed = false, .allow_http = false, .default_device_id = "ESP32-A1B2C3" };
static const yt_setup_ctx_t CLAIMED = { .claimed = true, .allow_http = false, .default_device_id = "ESP32-A1B2C3" };
static const yt_setup_ctx_t DEV = { .claimed = false, .allow_http = true, .default_device_id = "ESP32-A1B2C3" };

static yt_setup_form_t F;

static yt_setup_err_t parse(const char *body, const yt_setup_ctx_t *ctx)
{
    return yt_setup_parse(body, strlen(body), ctx, &F);
}

static void test_button(void)
{
    yt_button_t b;
    yt_button_init(&b);
    /* Açılışta takılı düğme kurulum açmaz. */
    for (int64_t t = 0; t < 60000; t += 100) CHECK(!yt_button_long(&b, true, t));
    CHECK(!yt_button_long(&b, false, 60000));
    /* 5 sn kesintisiz: bir kez. */
    int fired = 0;
    for (int64_t t = 61000; t < 80000; t += 100) {
        if (yt_button_long(&b, true, t)) {
            fired++;
            CHECK(t == 66000);
        }
    }
    CHECK(fired == 1);
    /* Kısa basışlar birikmez. */
    for (int64_t t = 80000; t < 120000; t += 100) CHECK(!yt_button_long(&b, (t / 4000) % 2 == 0, t));
}

static void test_fields(void)
{
    char v[16];
    const char *b = "a=1&ssid=Saha+A%C4%9F%C4%B1&ssid2=x&bos=&yok";
    CHECK(yt_form_field(b, strlen(b), "ssid", v, sizeof v));
    CHECK_STR(v, "Saha Ağı");
    CHECK(yt_form_field(b, strlen(b), "ssid2", v, sizeof v));
    CHECK_STR(v, "x");
    CHECK(yt_form_field(b, strlen(b), "bos", v, sizeof v));
    CHECK_STR(v, "");
    CHECK(yt_form_field(b, strlen(b), "yok", v, sizeof v));
    CHECK_STR(v, "");
    CHECK(yt_form_field(b, strlen(b), "id", v, sizeof v)); /* "ssid" ile karışmaz */
    CHECK_STR(v, "");
    CHECK(!yt_form_field("k=%4", 4, "k", v, sizeof v));
    CHECK(!yt_form_field("k=%zz", 5, "k", v, sizeof v));
    CHECK(!yt_form_field("k=a%00b", 7, "k", v, sizeof v)); /* NUL ile kesme */
    CHECK(!yt_form_field("k=a%0Ab", 7, "k", v, sizeof v)); /* satır enjeksiyonu */
    CHECK(!yt_form_field("k=1234567890123456", 18, "k", v, sizeof v)); /* 16: sığmaz, kesilmez */
    CHECK_STR(v, "");
    CHECK(yt_form_field("k=123456789012345", 17, "k", v, sizeof v));
}

static void test_parse(void)
{
    CHECK(parse("ssid=Saha&pass=gizli123&server=yakit.example.com&claim=abcde-23456", &FRESH) == YT_SETUP_OK);
    CHECK_STR(F.ssid, "Saha");
    CHECK_STR(F.pass, "gizli123");
    CHECK_STR(F.srv_url, "https://yakit.example.com/api/v1"); /* teknisyen yalnız alan adını yazar */
    CHECK_STR(F.claim, "ABCDE23456");                         /* küçük harf ve tire düzeltilir */
    CHECK_STR(F.device_id, "ESP32-A1B2C3");
    CHECK_STR(F.tank, "");

    /* Parola boşlukları korunur; ağ adı Türkçe olabilir. */
    CHECK(parse("ssid=%C5%9Eantiye&pass=+a+b+c+d+&server=https%3A%2F%2Fx.com%2Fapi%2Fv1%2F&claim=ABCDE23456&tank=+T-1+", &FRESH) == YT_SETUP_OK);
    CHECK_STR(F.ssid, "Şantiye");
    CHECK_STR(F.pass, " a b c d ");
    CHECK_STR(F.srv_url, "https://x.com/api/v1");
    CHECK_STR(F.tank, "T-1");
    CHECK(parse("ssid=A&pass=&server=x.com%3A8443&claim=ABCDE23456&device=POMPA_01", &FRESH) == YT_SETUP_OK); /* açık ağ, port */
    CHECK_STR(F.srv_url, "https://x.com:8443/api/v1");
    CHECK_STR(F.device_id, "POMPA_01");

    CHECK(yt_setup_parse(NULL, 0, &FRESH, &F) == YT_SETUP_BAD_FORM);
    CHECK(parse("pass=gizli123&server=x.com&claim=ABCDE23456", &FRESH) == YT_SETUP_BAD_SSID);
    CHECK(parse("ssid=123456789012345678901234567890123&pass=&server=x.com&claim=ABCDE23456", &FRESH) == YT_SETUP_BAD_SSID);
    CHECK(parse("ssid=A&pass=1234567&server=x.com&claim=ABCDE23456", &FRESH) == YT_SETUP_BAD_PASS);
    CHECK(parse("ssid=A&pass=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx&server=x.com&claim=ABCDE23456", &FRESH) == YT_SETUP_BAD_PASS);
    CHECK(parse("ssid=A&pass=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef&server=x.com&claim=ABCDE23456", &FRESH) == YT_SETUP_OK);

    static const char *bad_urls[] = { "", "%20", "http%3A%2F%2Fx.com", "ftp%3A%2F%2Fx.com", "https%3A%2F%2F", "https%3A%2F%2F%2Fa", "x.com%20y",
                                      "kul%40x.com", "x.com%3Fa", "x.com%23a", "x%22y.com", "https%3A", "x.com%3A", "x.com%3Aabc", "x.com%3A123456", "-x.com", "x_y.com" };
    for (size_t i = 0; i < sizeof bad_urls / sizeof bad_urls[0]; i++) {
        char b[160];
        snprintf(b, sizeof b, "ssid=A&pass=&server=%s&claim=ABCDE23456", bad_urls[i]);
        CHECK(parse(b, &FRESH) == YT_SETUP_BAD_URL);
    }
    char longurl[300] = "ssid=A&pass=&claim=ABCDE23456&server=";
    memset(longurl + strlen(longurl), 'a', 125); /* https:// + /api/v1 eklenince sığmaz */
    CHECK(parse(longurl, &FRESH) == YT_SETUP_BAD_URL);
    CHECK(parse("ssid=A&pass=&server=http%3A%2F%2F10.0.2.2%3A5000&claim=ABCDE23456", &DEV) == YT_SETUP_OK);
    CHECK_STR(F.srv_url, "http://10.0.2.2:5000/api/v1");

    /* Kod: ilk kurulumda zorunlu; eşleştirilmiş cihazda boş = yalnız ağ ayarı. */
    CHECK(parse("ssid=A&pass=&server=x.com", &FRESH) == YT_SETUP_BAD_CLAIM);
    CHECK(parse("ssid=A&pass=&server=x.com&claim=+-+", &FRESH) == YT_SETUP_BAD_CLAIM);
    CHECK(parse("ssid=A&pass=&server=x.com", &CLAIMED) == YT_SETUP_OK);
    CHECK_STR(F.claim, "");
    CHECK(parse("ssid=A&pass=&server=x.com&claim=AB", &CLAIMED) == YT_SETUP_BAD_CLAIM);
    CHECK(parse("ssid=A&pass=&server=x.com&claim=ABCDE%2723456", &FRESH) == YT_SETUP_BAD_CLAIM);
    CHECK(parse("ssid=A&pass=&server=x.com&claim=ABCDEFGHJKLMNPQRS", &FRESH) == YT_SETUP_BAD_CLAIM);

    CHECK(parse("ssid=A&pass=&server=x.com&claim=ABCDE23456&device=ab", &FRESH) == YT_SETUP_BAD_DEVICE_ID);
    CHECK(parse("ssid=A&pass=&server=x.com&claim=ABCDE23456&device=a%2Fb%2Fc", &FRESH) == YT_SETUP_BAD_DEVICE_ID); /* MQTT ayracı */
    CHECK(parse("ssid=A&pass=&server=x.com&claim=ABCDE23456&device=a%2Bbc", &FRESH) == YT_SETUP_BAD_DEVICE_ID);

    CHECK(parse("ssid=A&pass=&server=x.com&claim=ABCDE23456&mqtt=mqtts%3A%2F%2Fx.com%3A8883", &FRESH) == YT_SETUP_OK);
    CHECK_STR(F.mqtt_url, "mqtts://x.com:8883");
    CHECK(parse("ssid=A&pass=&server=x.com&claim=ABCDE23456&mqtt=mqtt%3A%2F%2Fx.com", &FRESH) == YT_SETUP_BAD_MQTT);
    CHECK(parse("ssid=A&pass=&server=x.com&claim=ABCDE23456&mqtt=mqtts%3A%2F%2F", &FRESH) == YT_SETUP_BAD_MQTT);
    CHECK(parse("ssid=A&pass=&server=x.com&claim=ABCDE23456&mqtt=mqtts%3A%2F%2Fu%3Ap%40x.com", &FRESH) == YT_SETUP_BAD_MQTT); /* adreste kimlik yok */
    CHECK(parse("ssid=A&pass=&server=x.com&claim=ABCDE23456&mqtt=mqtts%3A%2F%2Fx.com%2Fyol", &FRESH) == YT_SETUP_BAD_MQTT);
    CHECK(parse("ssid=A&pass=&server=x.com&claim=ABCDE23456&mqtt=mqtt%3A%2F%2F10.0.2.2", &DEV) == YT_SETUP_OK);

    for (int e = YT_SETUP_BAD_FORM; e <= YT_SETUP_BAD_MQTT; e++) CHECK(yt_setup_err_text((yt_setup_err_t)e)[0] != '\0');
    CHECK_STR(yt_setup_err_field(YT_SETUP_BAD_PASS), "pass");
    CHECK_STR(yt_setup_err_text(YT_SETUP_OK), "");
}

static void test_claim(void)
{
    char buf[512], code[40];
    yt_setup_claim_t c;
    parse("ssid=A&pass=&server=x.com&claim=ABCDE23456", &FRESH);
    CHECK(yt_setup_claim_body(buf, sizeof buf, &F, "24:6F:28:00:11:22", "ESP32", "rev-1") == strlen(buf));
    CHECK_STR(buf, "{\"code\":\"ABCDE23456\",\"deviceId\":\"ESP32-A1B2C3\",\"macAddress\":\"24:6F:28:00:11:22\",\"model\":\"ESP32\","
                   "\"hardwareRevision\":\"rev-1\"}");
    CHECK(strstr(buf, "ssid") == NULL && strstr(buf, "pass") == NULL); /* WiFi bilgisi sunucuya gitmez */
    CHECK(yt_setup_claim_body(buf, 20, &F, "x", "y", "z") == 0);

#define SECRET "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
    const char *ok = "{\"success\":true,\"data\":{\"deviceId\":\"ESP32-A1B2C3\",\"name\":\"Pompa\",\"siteName\":\"Gebze Ana Şantiye\","
                     "\"tenantId\":\"comp-camsa\",\"tankName\":\"Gebze Ana Tank (T-1)\",\"secret\":\"" SECRET "\"}}";
    CHECK(yt_setup_parse_claim(200, ok, &c, code, sizeof code) == YT_CLAIM_OK);
    CHECK_STR(c.secret, SECRET);
    CHECK_STR(c.device_id, "ESP32-A1B2C3");
    CHECK_STR(c.tenant_id, "comp-camsa");
    CHECK_STR(c.site_id, "Gebze-Ana--antiye");
    CHECK_STR(c.tank, "Gebze Ana Tank (T-1)");
    CHECK_STR(c.mqtt_url, "");
    CHECK(yt_setup_parse_claim(200, "{\"data\":{\"deviceId\":\"D01\",\"tenantId\":\"t\",\"mqttUrl\":\"mqtts://m.x.com:8883\",\"secret\":\"" SECRET "\"}}", &c, code, sizeof code) == YT_CLAIM_OK);
    CHECK_STR(c.mqtt_url, "mqtts://m.x.com:8883");
    CHECK(yt_setup_parse_claim(200, "{\"data\":{\"deviceId\":\"D01\",\"tenantId\":\"t\",\"mqttUrl\":\"ftp://x\",\"secret\":\"" SECRET "\"}}", &c, code, sizeof code) == YT_CLAIM_OK);
    CHECK_STR(c.mqtt_url, ""); /* geçersiz adres kurulumu bozmaz */
    CHECK(yt_setup_parse_claim(200, "{\"data\":{\"deviceId\":\"D01\",\"tenantId\":\"t\",\"siteName\":\"S\",\"tankName\":null,\"secret\":\"" SECRET "\"}}", &c, code, sizeof code) == YT_CLAIM_OK);
    CHECK_STR(c.tank, "");

    /* Kesilmiş / eksik yanıt: yeniden denenir (sunucu aynı cihaza yeniden verir), yarım secret tutulmaz. */
    static const char *broken[] = { "", "{", "{\"data\":{}}", "{\"data\":{\"secret\":\"kisa\",\"deviceId\":\"D01\",\"tenantId\":\"t\"}}",
                                    "{\"data\":{\"secret\":\"" SECRET "\",\"deviceId\":\"D01\"}}" };
    for (size_t i = 0; i < sizeof broken / sizeof broken[0]; i++) {
        CHECK(yt_setup_parse_claim(200, broken[i], &c, code, sizeof code) == YT_CLAIM_RETRY);
        CHECK_STR(code, "BAD_RESPONSE");
        CHECK(c.secret[0] == '\0' && c.device_id[0] == '\0');
    }
    CHECK(yt_setup_parse_claim(200, NULL, &c, code, sizeof code) == YT_CLAIM_RETRY);

    const char *err = "{\"success\":false,\"error\":\"ForbiddenError\",\"details\":{\"error\":\"CLAIM_CODE_EXPIRED\"}}";
    CHECK(yt_setup_parse_claim(403, err, &c, code, sizeof code) == YT_CLAIM_REJECTED);
    CHECK_STR(code, "CLAIM_CODE_EXPIRED");
    CHECK(strstr(yt_setup_claim_text(code), "süresi dolmuş") != NULL);
    CHECK(yt_setup_parse_claim(404, "<html>", &c, code, sizeof code) == YT_CLAIM_REJECTED);
    CHECK_STR(code, "HTTP_404");
    CHECK(yt_setup_parse_claim(500, "", &c, code, sizeof code) == YT_CLAIM_RETRY);
    CHECK(yt_setup_parse_claim(429, "", &c, code, sizeof code) == YT_CLAIM_RETRY);
    CHECK(yt_setup_parse_claim(-1, "", &c, code, sizeof code) == YT_CLAIM_RETRY);
    CHECK_STR(code, "NO_RESPONSE");
    CHECK(yt_setup_claim_text("BILINMEYEN")[0] != '\0');

    char slug[8];
    yt_setup_slug("a/b+c#dEFGH", slug, sizeof slug); /* MQTT joker/ayraç */
    CHECK_STR(slug, "a-b-c-d");
    yt_setup_slug("", slug, sizeof slug);
    CHECK_STR(slug, "");
}

static void fake_rng(void *buf, size_t len)
{
    static uint8_t next = 246;
    for (size_t i = 0; i < len; i++) ((uint8_t *)buf)[i] = next++;
}

static void test_ap(void)
{
    const uint8_t mac[6] = { 0x24, 0x6F, 0x28, 0xA1, 0xB2, 0xC3 };
    char s[40], p[YT_SETUP_AP_PASS_LEN + 1];
    yt_setup_ap_ssid(mac, s, sizeof s);
    CHECK_STR(s, "YAKIT-A1B2C3");
    yt_setup_default_device_id(mac, s, sizeof s);
    CHECK_STR(s, "ESP32-246F28A1B2C3");
    yt_setup_ap_password(fake_rng, p); /* 246→y, 247→… 248-255 atlanır, 0→a, 1→b … */
    CHECK_STR(p, "89abcdefgh");
    CHECK(strpbrk(p, "ilo01") == NULL);

    /* Captive DNS */
    uint8_t q[64] = { 0xAB, 0xCD, 0x01, 0x00, 0, 1, 0, 0, 0, 0, 0, 0, 7, 'e', 'x', 'a', 'm', 'p', 'l', 'e', 3, 'c', 'o', 'm', 0, 0, 1, 0, 1 };
    const size_t n = 29;
    const uint8_t ip[4] = { 192, 168, 4, 1 };
    uint8_t out[128];
    CHECK(yt_dns_captive_reply(q, n, out, sizeof out, ip) == n + 16);
    CHECK(out[0] == 0xAB && out[1] == 0xCD && (out[2] & 0x80) && (out[2] & 1) && out[7] == 1);
    CHECK(memcmp(out + n + 12, ip, 4) == 0);
    q[26] = 28; /* AAAA: boş yanıt */
    CHECK(yt_dns_captive_reply(q, n, out, sizeof out, ip) == n && out[7] == 0);
    q[26] = 1;
    CHECK(yt_dns_captive_reply(q, n, out, n + 15, ip) == 0);      /* tampon yetmez */
    for (size_t k = 0; k < n; k++) CHECK(yt_dns_captive_reply(q, k, out, sizeof out, ip) == 0); /* kesik paket */
    q[2] |= 0x80;
    CHECK(yt_dns_captive_reply(q, n, out, sizeof out, ip) == 0);  /* yanıta yanıt verilmez */
    q[2] = 0x01;
    q[12] = 0xC0;
    CHECK(yt_dns_captive_reply(q, n, out, sizeof out, ip) == 0);  /* sıkıştırma */
    q[12] = 63;
    CHECK(yt_dns_captive_reply(q, n, out, sizeof out, ip) == 0);  /* etiket paketin dışına taşar */
}

void test_setup(void)
{
    test_button();
    test_fields();
    test_parse();
    test_claim();
    test_ap();
}
