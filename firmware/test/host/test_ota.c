#include "yt_cmd.h"
#include "yt_ota.h"
#include "yt_test.h"

/* Sabit vektörler: anahtar çifti bir kez üretildi, gizli yarısı saklanmadı (Node crypto, ES256/DER). */
static const char *PUB = "04c501cfe07460c6f9ad19250ce0abf1e72acd8cdb10cbcb7b7a3ca4164fbc904a8c1ae68208a17bd2c5b1e208cd9b8c6d1f6ad71b06352e56a7cf04d40a59ff9d";
static const char *OTHER_PUB = "04447c1e6609b1d62918e5d75477b3263f77c0e7a604e62734ecd8a4438c0e73d6b71805f36038ea8930a500a6872a7b7a26564881ec090f67d29a833d91123c9a";
#define SHA "d8a23d2268a7c85e11cb9a1ed724a747a4502ab3c4e9dcc5f1ad3e5e3b81e69f"
#define HW "YT-PUMP-R1"
#define SIG_140 "MEQCIHk3ZMABK7MkyFrAv0J+btPC+ITQxbCVPWjvE3dBqrqvAiBfeoMpMeJ32OJQGZYM+q3JFBdmc4RuzHqfUxpRPtv4sA=="
#define SIG_130 "MEYCIQDEuTkg+SQ+ViEfebZbbtJ/24Vp3WOP5ILGFP3yXhV14wIhAN83804cIq+JLe/t5xoFH1vZq79JVkBsE55Hq4Yz7IGt"
#define SIG_129 "MEQCIAo25BRm2ZY9STO/SFGZy+CKsudpAQi0/xORQVfRwYgeAiB4KZdcqkRe/17Ra7Z+Zj3SqoUD6yFPJJG2l7AbKmfTYA=="
#define SIG_R2 "MEQCIADytbxMKJkGIGt4ru7psnnJxUeLLWvxL7hhsHShplb3AiB0AZS/S0QCVAxtsyD7MqAELsFEPhD1gqgw20BpGtOLqQ=="

static char s_json[2048];

static const char *cmd_json(const char *id, const char *version, const char *hw, const char *url, const char *sha,
                            const char *sig)
{
    snprintf(s_json, sizeof s_json,
             "{\"command\":\"OTA_UPDATE\",\"commandId\":\"%s\",\"artifactId\":\"fwart-1\",\"version\":\"%s\","
             "\"hardwareRevision\":\"%s\",\"artifactUrl\":\"%s\",\"sha256\":\"%s\",\"signature\":\"%s\","
             "\"issuedAt\":\"2026-12-01T10:00:00.000Z\"}", id, version, hw, url, sha, sig);
    return s_json;
}

#define URL "https://cdn.example.com/fw.bin"

static bool parse(const char *j, yt_ota_cmd_t *c)
{
    return yt_ota_parse(j, strlen(j), c);
}

static yt_ota_cmd_t good(void)
{
    yt_ota_cmd_t c;
    CHECK(parse(cmd_json("cmd-1", "1.4.0", HW, URL, SHA, SIG_140), &c));
    return c;
}

static yt_ota_policy_t policy(void)
{
    yt_ota_policy_t p = { .pub_hex = PUB, .running_version = "1.3.0", .hw_rev = HW };
    return p;
}

static void test_parse(void)
{
    yt_ota_cmd_t c = good();
    CHECK_STR(c.command_id, "cmd-1");
    CHECK_STR(c.artifact_id, "fwart-1");
    CHECK_STR(c.version, "1.4.0");
    CHECK_STR(c.hw_rev, HW);
    CHECK_STR(c.url, URL);
    CHECK_STR(c.sha_hex, SHA);
    CHECK(c.sha256[0] == 0xd8 && c.sha256[31] == 0x9f);
    CHECK(c.sig_len == 70);

    /* Büyük harf özet: imzalı metin küçük harfle kurulur. */
    char upper[65];
    for (int i = 0; i <= 64; i++) upper[i] = SHA[i] >= 'a' && SHA[i] <= 'f' ? (char)(SHA[i] - 32) : SHA[i];
    CHECK(parse(cmd_json("cmd-1", "1.4.0", HW, URL, upper, SIG_140), &c));
    CHECK_STR(c.sha_hex, SHA);
    CHECK(yt_ota_signature_ok(PUB, &c));

    CHECK(!yt_ota_parse(NULL, 0, &c));
    CHECK(!parse("", &c));
    CHECK(!parse("[]", &c));
    CHECK(!parse("{\"command\":\"OTA_UPDATE\"", &c));
    CHECK(!parse(cmd_json("", "1.4.0", HW, URL, SHA, SIG_140), &c));
    CHECK(!parse(cmd_json("cmd 1", "1.4.0", HW, URL, SHA, SIG_140), &c)); /* kimlik gövdeye kaçışsız girer */
    CHECK(c.command_id[0] == '\0');
    /* Kimlik geçerli, gerisi bozuk: kimlik kalır (ret bildirilebilsin). */
    CHECK(!parse(cmd_json("cmd-1", "", HW, URL, SHA, SIG_140), &c));
    CHECK_STR(c.command_id, "cmd-1");
    CHECK(!parse(cmd_json("cmd-1", "1.4.0\\nYT", HW, URL, SHA, SIG_140), &c)); /* satır ayracı kaçırma */
    CHECK(!parse(cmd_json("cmd-1", "1.4.0", "R1\\nx", URL, SHA, SIG_140), &c));
    CHECK(!parse(cmd_json("cmd-1", "1.4.0", HW, "https://a b", SHA, SIG_140), &c));
    CHECK(!parse(cmd_json("cmd-1", "1.4.0", HW, "", SHA, SIG_140), &c));
    CHECK(!parse(cmd_json("cmd-1", "1.4.0", HW, URL, "abc", SIG_140), &c));
    CHECK(!parse(cmd_json("cmd-1", "1.4.0", HW, URL, "z8a23d2268a7c85e11cb9a1ed724a747a4502ab3c4e9dcc5f1ad3e5e3b81e69f", SIG_140), &c));
    CHECK(!parse(cmd_json("cmd-1", "1.4.0", HW, URL, SHA, ""), &c));
    CHECK(!parse(cmd_json("cmd-1", "1.4.0", HW, URL, SHA, "@@@@"), &c));

    /* Taşan alanlar kesilmez, reddedilir. */
    char big[700];
    memset(big, 'a', sizeof big);
    big[YT_OTA_URL_MAX] = '\0';
    CHECK(!parse(cmd_json("cmd-1", "1.4.0", HW, big, SHA, SIG_140), &c));
    big[YT_OTA_URL_MAX - 1] = '\0';
    CHECK(parse(cmd_json("cmd-1", "1.4.0", HW, big, SHA, SIG_140), &c)); /* sunucu sınırı: 512 */
    big[YT_OTA_VERSION_MAX] = '\0';
    CHECK(!parse(cmd_json("cmd-1", big, HW, URL, SHA, SIG_140), &c));
    big[200] = '\0';
    memset(big, 'A', 200);
    CHECK(!parse(cmd_json("cmd-1", "1.4.0", HW, URL, SHA, big), &c)); /* imza 72 bayttan uzun olamaz */
    big[112] = '\0';
    CHECK(!parse(cmd_json("cmd-1", "1.4.0", HW, URL, SHA, big), &c));
}

static void test_signature(void)
{
    char msg[YT_OTA_MESSAGE_MAX];
    CHECK(yt_ota_message(msg, sizeof msg, "1.4.0", HW, SHA) > 0);
    CHECK_STR(msg, "YAKITTAKIP-OTA-1\n1.4.0\n" HW "\n" SHA);
    CHECK(yt_ota_message(msg, 20, "1.4.0", HW, SHA) == 0);

    yt_ota_cmd_t c = good();
    CHECK(yt_ota_signature_ok(PUB, &c));
    CHECK(!yt_ota_signature_ok(OTHER_PUB, &c));
    CHECK(!yt_ota_signature_ok("", &c));
    CHECK(!yt_ota_signature_ok(NULL, &c));
    CHECK(!yt_ota_signature_ok("04zz", &c));

    char bad_pub[YT_OTA_PUB_HEX_LEN + 1];
    strcpy(bad_pub, PUB);
    bad_pub[129] = bad_pub[129] == 'd' ? 'e' : 'd'; /* eğri üzerinde değil */
    CHECK(!yt_ota_signature_ok(bad_pub, &c));

    /* İmza bildirimin her alanını bağlar. */
    yt_ota_cmd_t x = c;
    strcpy(x.version, "1.5.0");
    CHECK(!yt_ota_signature_ok(PUB, &x));
    x = c;
    strcpy(x.hw_rev, "YT-PUMP-R2");
    CHECK(!yt_ota_signature_ok(PUB, &x));
    x = c;
    x.sha_hex[0] = '0';
    CHECK(!yt_ota_signature_ok(PUB, &x));
    for (uint32_t i = 0; i < c.sig_len; i++) {
        x = c;
        x.sig[i] ^= 0x01;
        CHECK(!yt_ota_signature_ok(PUB, &x));
    }
    x = c;
    x.sig_len--;
    CHECK(!yt_ota_signature_ok(PUB, &x));
    /* Adres imzaya dahil değil: indirilen baytlar özetle zaten bağlı (CDN değişebilir). */
    x = c;
    strcpy(x.url, "https://baska.example.com/x.bin");
    CHECK(yt_ota_signature_ok(PUB, &x));
}

static void cmp(const char *a, const char *b, int want)
{
    bool ok;
    CHECK(yt_ota_version_cmp(a, b, &ok) == want);
    CHECK(ok);
    CHECK(yt_ota_version_cmp(b, a, &ok) == -want);
}

static void not_comparable(const char *a, const char *b)
{
    bool ok = true;
    CHECK(yt_ota_version_cmp(a, b, &ok) == 0);
    CHECK(!ok);
}

static void test_version(void)
{
    cmp("1.2.3", "1.2.3", 0);
    cmp("v1.2.3", "1.2.3", 0);
    cmp("1.2.10", "1.2.9", 1);
    cmp("1.10.0", "1.9.9", 1);
    cmp("2.0.0", "1.99.99", 1);
    cmp("1.2.3", "1.2.3-rc.1", 1);       /* yayın, ön sürümden büyük */
    cmp("1.2.3-rc.10", "1.2.3-rc.9", 1);
    cmp("1.2.3-rc.1", "1.2.3-rc", 1);
    cmp("1.2.3-rc", "1.2.3-beta", 1);
    cmp("1.2.3-rc", "1.2.3-1", 1);       /* sayısal olan küçük */
    cmp("1.2.3-rc.01", "1.2.3-rc.1", 0);
    cmp("1.2.3+abc", "1.2.3+def", 0);    /* yapı bilgisi sıralamaya girmez */
    cmp("1.2.3-rc.1+a", "1.2.3-rc.1", 0);
    /* git describe: etiketten 5 commit sonrası, semver'de ön sürüm sayılır. */
    cmp("1.2.4", "1.2.3-5-gabcdef", 1);
    not_comparable("dev", "1.2.3");
    not_comparable("1.2", "1.2.3");
    not_comparable("1.2.3.4", "1.2.3");
    not_comparable("1.2.3-", "1.2.3");
    not_comparable("", "1.2.3");
    not_comparable("9999999999.0.0", "1.0.0");
}

static void test_check(void)
{
    yt_ota_cmd_t c = good();
    yt_ota_policy_t p = policy();
    CHECK(yt_ota_check(&c, &p) == YT_OTA_OK);

    p.pub_hex = ""; /* anahtar yazılmamış cihaz: hiçbir güncelleme kurulmaz */
    CHECK(yt_ota_check(&c, &p) == YT_OTA_NO_KEY);
    p.pub_hex = OTHER_PUB;
    CHECK(yt_ota_check(&c, &p) == YT_OTA_BAD_SIGNATURE);

    p = policy();
    CHECK(parse(cmd_json("cmd-2", "1.4.0", "YT-PUMP-R2", URL, SHA, SIG_R2), &c));
    CHECK(yt_ota_check(&c, &p) == YT_OTA_WRONG_HARDWARE); /* geçerli imza, başka donanım */

    CHECK(parse(cmd_json("cmd-3", "1.2.9", HW, URL, SHA, SIG_129), &c));
    CHECK(yt_ota_check(&c, &p) == YT_OTA_DOWNGRADE); /* eski imzalı imaj yeniden sunulamaz */
    p.running_version = "dev-abc";
    CHECK(yt_ota_check(&c, &p) == YT_OTA_OK); /* geliştirme imajından çıkış */

    p = policy();
    CHECK(parse(cmd_json("cmd-4", "1.3.0", HW, URL, SHA, SIG_130), &c));
    CHECK(yt_ota_check(&c, &p) == YT_OTA_ALREADY_RUNNING);

    CHECK(parse(cmd_json("cmd-5", "1.4.0", HW, "http://cdn.example.com/fw.bin", SHA, SIG_140), &c));
    CHECK(yt_ota_check(&c, &p) == YT_OTA_INSECURE_URL);
    p.allow_http = true;
    CHECK(yt_ota_check(&c, &p) == YT_OTA_OK);
    CHECK(parse(cmd_json("cmd-5", "1.4.0", HW, "file:///x", SHA, SIG_140), &c));
    CHECK(yt_ota_check(&c, &p) == YT_OTA_INSECURE_URL);

    memset(&c, 0, sizeof c);
    CHECK(yt_ota_check(&c, &p) == YT_OTA_BAD_PAYLOAD);
    for (int v = YT_OTA_OK; v <= YT_OTA_BUSY; v++) CHECK(strcmp(yt_ota_verdict_name((yt_ota_verdict_t)v), "?") != 0);
}

static void test_image(void)
{
    uint8_t h[YT_OTA_HEADER_BYTES] = { 0 };
    h[0] = 0xE9;
    h[32] = 0x32; h[33] = 0x54; h[34] = 0xCD; h[35] = 0xAB;
    strcpy((char *)h + 48, "1.4.0");
    strcpy((char *)h + 80, "yakittakip_pump");
    CHECK(yt_ota_image_ok(h, sizeof h, "yakittakip_pump", "1.4.0"));
    CHECK(!yt_ota_image_ok(h, sizeof h - 1, "yakittakip_pump", "1.4.0"));
    CHECK(!yt_ota_image_ok(h, sizeof h, "baska", "1.4.0"));
    CHECK(!yt_ota_image_ok(h, sizeof h, "yakittakip_pump", "1.4.1")); /* imzalanan sürüm ≠ imajdaki */
    h[12] = 9; /* ESP32-S3 imajı */
    CHECK(!yt_ota_image_ok(h, sizeof h, "yakittakip_pump", "1.4.0"));
    h[12] = 0;
    h[35] = 0;
    CHECK(!yt_ota_image_ok(h, sizeof h, "yakittakip_pump", "1.4.0"));
    h[35] = 0xAB;
    h[0] = 0x3C; /* HTML hata sayfası */
    CHECK(!yt_ota_image_ok(h, sizeof h, "yakittakip_pump", "1.4.0"));
    h[0] = 0xE9;
    memset(h + 48, 'x', 32); /* sonlandırılmamış sürüm */
    CHECK(!yt_ota_image_ok(h, sizeof h, "yakittakip_pump", "1.4.0"));
}

/* Boştayken indirmenin başladığı ilk an (-1: until'a kadar başlamadı). */
static int64_t start_at(yt_ota_t *o, bool busy, bool net, int64_t from, int64_t until)
{
    for (int64_t t = from; t < until; t += 100) {
        yt_ota_tick(o, busy, t);
        if (yt_ota_take_start(o, net, true, t)) return t;
    }
    return -1;
}

static void restart(yt_ota_t *o, const char *running, bool pending)
{
    yt_ota_state_t saved = o->st;
    yt_ota_init(o, &saved);
    yt_ota_on_boot(o, running, pending);
}

static void check_report(yt_ota_t *o, const char *status, const char *reason, const char *id)
{
    CHECK_STR(yt_ota_report_name((yt_ota_report_t)o->st.report), status);
    CHECK_STR(o->st.report_reason, reason);
    CHECK_STR(o->st.report_command_id, id);
}

static void test_happy(void)
{
    yt_ota_t o;
    yt_ota_cmd_t c = good();
    char body[512];
    yt_ota_init(&o, NULL);
    yt_ota_on_boot(&o, "1.3.0", false);
    CHECK(o.st.phase == YT_OTA_IDLE);
    CHECK(yt_ota_status_body(body, sizeof body, &o, "1.3.0") == 0);

    CHECK(yt_ota_accept(&o, &c, YT_OTA_OK, 0) == YT_OTA_ACCEPTED);
    CHECK(yt_ota_accept(&o, &c, YT_OTA_OK, 10) == YT_OTA_DUPLICATE); /* QoS 1 yinelemesi */
    /* AC: ikmal sürerken başlamaz; ağ yokken başlamaz. */
    CHECK(start_at(&o, true, true, 0, 60000) == -1);
    CHECK(start_at(&o, false, false, 60000, 90000) == -1);
    yt_ota_tick(&o, true, 90000);
    CHECK(start_at(&o, false, true, 90100, 200000) == 90100 + YT_OTA_IDLE_MS); /* son ikmalden 15 sn sonra */
    CHECK(o.st.phase == YT_OTA_DOWNLOADING && o.st.attempts == 1 && o.st.reader_was_ok);
    CHECK(!yt_ota_take_start(&o, true, true, 300000));
    CHECK(!yt_ota_must_cancel(&o));

    yt_ota_on_download(&o, YT_OTA_DL_OK, 130000);
    CHECK(o.st.phase == YT_OTA_READY);
    /* İndirme bitti, kart okundu: ikmal bitip 15 sn boşta kalmadan yeniden başlamaz. */
    yt_ota_tick(&o, true, 130100);
    CHECK(!yt_ota_take_reboot(&o, 130100));
    yt_ota_tick(&o, false, 200000);
    CHECK(!yt_ota_take_reboot(&o, 200000 + YT_OTA_IDLE_MS - 1));
    CHECK(yt_ota_take_reboot(&o, 200000 + YT_OTA_IDLE_MS));
    CHECK(!yt_ota_take_reboot(&o, 200000 + YT_OTA_IDLE_MS));
    CHECK(o.st.phase == YT_OTA_BOOTING);

    restart(&o, "1.4.0", true);
    CHECK(o.st.phase == YT_OTA_VERIFYING && o.st.report == YT_OTA_REPORT_NONE);
    yt_ota_health_t h = { .self_test_ok = true, .server_ok = false, .reader_ok = false };
    yt_ota_tick(&o, false, 1000);
    CHECK(yt_ota_health(&o, &h, 30000) == YT_OTA_HEALTH_WAIT);
    h.server_ok = true;
    CHECK(yt_ota_health(&o, &h, 40000) == YT_OTA_HEALTH_WAIT); /* okuyucu önceden çalışıyordu */
    h.reader_ok = true;
    CHECK(yt_ota_health(&o, &h, 19000) == YT_OTA_HEALTH_WAIT); /* ilk 20 sn onay yok */
    yt_ota_tick(&o, true, 41000);
    CHECK(yt_ota_health(&o, &h, 41000) == YT_OTA_HEALTH_PASS); /* onay ikmali etkilemez */
    CHECK(o.st.phase == YT_OTA_IDLE);
    check_report(&o, "INSTALLED", "", "cmd-1");

    size_t n = yt_ota_status_body(body, sizeof body, &o, "1.4.0");
    CHECK(n == strlen(body));
    CHECK_STR(body, "{\"commandId\":\"cmd-1\",\"artifactId\":\"fwart-1\",\"version\":\"1.4.0\",\"status\":\"INSTALLED\","
                    "\"currentVersion\":\"1.4.0\"}");
    CHECK(yt_ota_status_body(body, 40, &o, "1.4.0") == 0);

    /* Bildirilemeden güç kesildi: sonuç kaybolmaz. */
    restart(&o, "1.4.0", false);
    check_report(&o, "INSTALLED", "", "cmd-1");
    yt_ota_report_done(&o);
    CHECK(yt_ota_status_body(body, sizeof body, &o, "1.4.0") == 0);
}

static void test_priority(void)
{
    /* Not (#133): indirme sırasında kart okunursa OTA iptal, ikmale öncelik. */
    yt_ota_t o;
    yt_ota_cmd_t c = good();
    yt_ota_init(&o, NULL);
    yt_ota_accept(&o, &c, YT_OTA_OK, 0);
    CHECK(start_at(&o, false, true, 0, 60000) == YT_OTA_IDLE_MS);
    for (int i = 0; i < 20; i++) { /* defalarca bölünse de deneme hakkı bitmez */
        int64_t t = 100000LL * (i + 1);
        yt_ota_tick(&o, true, t);
        CHECK(yt_ota_must_cancel(&o));
        yt_ota_on_download(&o, YT_OTA_DL_CANCELLED, t);
        CHECK(o.st.phase == YT_OTA_WAITING && !yt_ota_must_cancel(&o));
        CHECK(start_at(&o, false, true, t + 100, t + 90000) == t + YT_OTA_RETRY_MIN_MS);
        CHECK(o.st.attempts == 1);
    }
    CHECK(o.st.report == YT_OTA_REPORT_NONE);
}

static void test_download_failures(void)
{
    yt_ota_t o;
    yt_ota_cmd_t c = good();
    yt_ota_init(&o, NULL);
    yt_ota_accept(&o, &c, YT_OTA_OK, 0);
    int64_t t = 0, last = 0;
    static const int64_t waits[] = { 0, 30000, 60000, 120000, 240000 };
    for (int i = 0; i < YT_OTA_MAX_ATTEMPTS; i++) {
        CHECK(o.st.phase == YT_OTA_WAITING);
        t = start_at(&o, false, true, t, t + 3600000);
        if (i > 0) CHECK(t - last == waits[i]);
        last = t;
        yt_ota_on_download(&o, YT_OTA_DL_NETWORK, t);
    }
    CHECK(o.st.phase == YT_OTA_IDLE);
    check_report(&o, "FAILED", "DOWNLOAD_FAILED", "cmd-1");

    /* AC: özeti tutmayan ya da başka imaj kurulmaz, yeniden de denenmez. */
    static const struct { yt_ota_dl_t r; const char *reason; } hard[] = {
        { YT_OTA_DL_HASH, "HASH_MISMATCH" }, { YT_OTA_DL_IMAGE, "BAD_IMAGE" },
    };
    for (size_t i = 0; i < 2; i++) {
        yt_ota_init(&o, NULL);
        yt_ota_accept(&o, &c, YT_OTA_OK, 0);
        start_at(&o, false, true, 0, 60000);
        yt_ota_on_download(&o, hard[i].r, 20000);
        CHECK(o.st.phase == YT_OTA_IDLE && o.st.cmd.command_id[0] == '\0');
        check_report(&o, "FAILED", hard[i].reason, "cmd-1");
        yt_ota_on_download(&o, YT_OTA_DL_OK, 21000); /* geç gelen sonuç */
        CHECK(o.st.phase == YT_OTA_IDLE && !yt_ota_take_reboot(&o, 9999999));
    }

    yt_ota_init(&o, NULL);
    yt_ota_accept(&o, &c, YT_OTA_OK, 0);
    for (int i = 0; i < YT_OTA_MAX_ATTEMPTS; i++) {
        t = start_at(&o, false, true, 1000000LL * i, 1000000LL * i + 900000);
        CHECK(t >= 0);
        yt_ota_on_download(&o, YT_OTA_DL_FLASH, t);
    }
    check_report(&o, "FAILED", "FLASH_ERROR", "cmd-1");

    /* İndirme sırasında her seferinde yeniden başlanıyor: sonsuza dek denenmez. */
    yt_ota_init(&o, NULL);
    yt_ota_accept(&o, &c, YT_OTA_OK, 0);
    for (int i = 0; i < YT_OTA_MAX_ATTEMPTS; i++) {
        CHECK(start_at(&o, false, true, 0, 60000) == YT_OTA_IDLE_MS);
        restart(&o, "1.3.0", false);
        CHECK(o.st.phase == YT_OTA_WAITING && o.st.attempts == i + 1);
    }
    CHECK(start_at(&o, false, true, 0, 60000) == -1);
    check_report(&o, "FAILED", "ATTEMPTS_EXHAUSTED", "cmd-1");
}

static void to_ready(yt_ota_t *o, yt_ota_cmd_t *c)
{
    *c = good();
    yt_ota_init(o, NULL);
    yt_ota_accept(o, c, YT_OTA_OK, 0);
    start_at(o, false, true, 0, 60000);
    yt_ota_on_download(o, YT_OTA_DL_OK, 20000);
}

static void to_booting(yt_ota_t *o, yt_ota_cmd_t *c)
{
    to_ready(o, c);
    CHECK(yt_ota_take_reboot(o, 60000));
}

static void test_rollback(void)
{
    yt_ota_t o;
    yt_ota_cmd_t c;

    /* AC: çöken imaj — bootloader eski yuvaya döndü. */
    to_booting(&o, &c);
    restart(&o, "1.3.0", false);
    CHECK(o.st.phase == YT_OTA_IDLE);
    check_report(&o, "ROLLED_BACK", "BOOT_FAILED", "cmd-1");

    /* Yeni imaj açıldı, denetim sırasında çöktü. */
    to_booting(&o, &c);
    restart(&o, "1.4.0", true);
    CHECK(o.st.phase == YT_OTA_VERIFYING);
    restart(&o, "1.3.0", false);
    check_report(&o, "ROLLED_BACK", "BOOT_FAILED", "cmd-1");

    /* AC: sunucuya ulaşamayan imaj süre dolunca geri alınır — ikmal ortasında değil. */
    to_booting(&o, &c);
    restart(&o, "1.4.0", true);
    o.health_timeout_ms = 60000;
    yt_ota_health_t h = { .self_test_ok = true, .server_ok = false, .reader_ok = true };
    yt_ota_tick(&o, false, 0);
    CHECK(yt_ota_health(&o, &h, 59900) == YT_OTA_HEALTH_WAIT);
    yt_ota_tick(&o, true, 60000);
    CHECK(yt_ota_health(&o, &h, 60000) == YT_OTA_HEALTH_WAIT);
    yt_ota_tick(&o, false, 90000);
    CHECK(yt_ota_health(&o, &h, 90000) == YT_OTA_HEALTH_FAIL);
    CHECK_STR(o.st.reason, "SERVER_UNREACHABLE");
    restart(&o, "1.3.0", false);
    check_report(&o, "ROLLED_BACK", "SERVER_UNREACHABLE", "cmd-1");
    CHECK(o.st.reason[0] == '\0');

    /* Okuyucu önceden çalışıyordu, yeni imajda çalışmıyor. */
    to_booting(&o, &c);
    restart(&o, "1.4.0", true);
    yt_ota_tick(&o, false, 0);
    h = (yt_ota_health_t){ .self_test_ok = true, .server_ok = true, .reader_ok = false };
    CHECK(yt_ota_health(&o, &h, YT_OTA_HEALTH_TIMEOUT_MS) == YT_OTA_HEALTH_FAIL);
    CHECK_STR(o.st.reason, "READER_FAILED");
    /* …önceden de çalışmıyorsa engel değil (okuyucusuz / arızalı saha). */
    to_booting(&o, &c);
    o.st.reader_was_ok = 0;
    restart(&o, "1.4.0", true);
    CHECK(yt_ota_health(&o, &h, 30000) == YT_OTA_HEALTH_PASS);

    /* Öz-test başarısız: beklemenin anlamı yok. */
    to_booting(&o, &c);
    restart(&o, "1.4.0", true);
    yt_ota_tick(&o, false, 0);
    h = (yt_ota_health_t){ .self_test_ok = false, .server_ok = true, .reader_ok = true };
    CHECK(yt_ota_health(&o, &h, 19999) == YT_OTA_HEALTH_WAIT);
    CHECK(yt_ota_health(&o, &h, 20000) == YT_OTA_HEALTH_FAIL);
    CHECK_STR(o.st.reason, "SELF_TEST_FAILED");
    /* Eski yuva geçersizse geri alınamaz: cihaz sahada çalışmaya devam eder, başarısız bildirir. */
    yt_ota_on_rollback_failed(&o);
    CHECK(o.st.phase == YT_OTA_IDLE);
    check_report(&o, "FAILED", "ROLLBACK_FAILED", "cmd-1");

    to_booting(&o, &c);
    yt_ota_on_activate_failed(&o);
    check_report(&o, "FAILED", "ACTIVATE_FAILED", "cmd-1");
}

static void test_power_loss(void)
{
    yt_ota_t o;
    yt_ota_cmd_t c;
    /* İndirildi, etkinleştirilmeden güç kesildi: yeniden indirilir (yarım yuvaya güvenilmez). */
    to_ready(&o, &c);
    restart(&o, "1.3.0", false);
    CHECK(o.st.phase == YT_OTA_WAITING && o.st.report == YT_OTA_REPORT_NONE);

    /* Kalıcı işaretlendi, kayıt yazılamadan güç kesildi. */
    to_booting(&o, &c);
    restart(&o, "1.4.0", true);
    restart(&o, "1.4.0", false);
    CHECK(o.st.phase == YT_OTA_IDLE);
    check_report(&o, "INSTALLED", "", "cmd-1");

    /* NVS kaydı yok ama bootloader onay bekliyor: denetlenmeden kalıcı olamaz, bildirim de yok. */
    yt_ota_init(&o, NULL);
    yt_ota_on_boot(&o, "1.4.0", true);
    CHECK(o.st.phase == YT_OTA_VERIFYING);
    yt_ota_health_t h = { .self_test_ok = true, .server_ok = true, .reader_ok = false };
    CHECK(yt_ota_health(&o, &h, 30000) == YT_OTA_HEALTH_PASS);
    CHECK(o.st.report == YT_OTA_REPORT_NONE);

    /* Bozuk / eski biçimli kayıt yok sayılır. */
    yt_ota_state_t s;
    memset(&s, 0xff, sizeof s);
    yt_ota_init(&o, &s);
    CHECK(o.st.phase == YT_OTA_IDLE && o.st.magic == YT_OTA_MAGIC && o.st.cmd.sig_len == 0);
    s.magic = YT_OTA_MAGIC;
    yt_ota_init(&o, &s);
    CHECK(o.st.phase == YT_OTA_IDLE);
    s.phase = YT_OTA_WAITING;
    s.report = YT_OTA_REPORT_FAILED;
    s.cmd.sig_len = 70;
    yt_ota_init(&o, &s); /* sonlandırılmamış metinler güvenli */
    CHECK(strlen(o.st.cmd.url) == YT_OTA_URL_MAX - 1);
    CHECK(strlen(o.st.report_command_id) == YT_OTA_ID_MAX - 1);
    char body[512];
    CHECK(yt_ota_status_body(body, sizeof body, &o, "1.3.0") == 0); /* kaçışsız kimlik yazılmaz */
}

static void test_accept(void)
{
    yt_ota_t o;
    yt_ota_cmd_t c = good(), d;
    char body[512];

    /* AC: geçersiz imza kurulmaz; sunucu sebebi öğrenir. */
    yt_ota_init(&o, NULL);
    CHECK(yt_ota_accept(&o, &c, YT_OTA_BAD_SIGNATURE, 0) == YT_OTA_REFUSED);
    CHECK(o.st.phase == YT_OTA_IDLE);
    check_report(&o, "FAILED", "BAD_SIGNATURE", "cmd-1");
    CHECK(yt_ota_status_body(body, sizeof body, &o, "1.3.0") > 0);
    CHECK(strstr(body, "\"reason\":\"BAD_SIGNATURE\"") && strstr(body, "\"currentVersion\":\"1.3.0\""));
    CHECK(start_at(&o, false, true, 0, 60000) == -1);
    /* Bildirim beklerken gelen ikinci ret öncekini ezmez. */
    d = c;
    strcpy(d.command_id, "cmd-2");
    CHECK(yt_ota_accept(&o, &d, YT_OTA_DOWNGRADE, 0) == YT_OTA_REFUSED);
    check_report(&o, "FAILED", "BAD_SIGNATURE", "cmd-1");
    /* Kimliksiz ret bildirilemez. */
    yt_ota_init(&o, NULL);
    memset(&d, 0, sizeof d);
    CHECK(yt_ota_accept(&o, &d, YT_OTA_BAD_PAYLOAD, 0) == YT_OTA_REFUSED);
    CHECK(o.st.report == YT_OTA_REPORT_NONE);

    /* Hedef sürüm zaten çalışıyor: iş yok, başarı bildirilir. */
    CHECK(yt_ota_accept(&o, &c, YT_OTA_ALREADY_RUNNING, 0) == YT_OTA_DUPLICATE);
    CHECK(o.st.phase == YT_OTA_IDLE);
    check_report(&o, "INSTALLED", "ALREADY_RUNNING", "cmd-1");

    /* Beklerken yeni sürüm: yenisi geçerli. */
    yt_ota_init(&o, NULL);
    CHECK(yt_ota_accept(&o, &c, YT_OTA_OK, 0) == YT_OTA_ACCEPTED);
    d = c;
    strcpy(d.command_id, "cmd-2");
    strcpy(d.version, "1.5.0");
    CHECK(yt_ota_accept(&o, &d, YT_OTA_OK, 0) == YT_OTA_ACCEPTED);
    CHECK_STR(o.st.cmd.version, "1.5.0");
    check_report(&o, "FAILED", "SUPERSEDED", "cmd-1");
    yt_ota_report_done(&o);

    /* İndirirken başka imaj reddedilir; aynı imajın yeni dağıtımı benimsenir. */
    start_at(&o, false, true, 0, 60000);
    CHECK(yt_ota_accept(&o, &c, YT_OTA_OK, 20000) == YT_OTA_REFUSED);
    check_report(&o, "FAILED", "OTA_IN_PROGRESS", "cmd-1");
    strcpy(d.command_id, "cmd-3");
    CHECK(yt_ota_accept(&o, &d, YT_OTA_OK, 20000) == YT_OTA_DUPLICATE);
    CHECK_STR(o.st.cmd.command_id, "cmd-3");
    CHECK(o.st.phase == YT_OTA_DOWNLOADING);

    /* Denetim sürerken aynı komut: henüz kalıcı değil, "kuruldu" denmez. */
    yt_ota_t v;
    to_booting(&v, &c);
    restart(&v, "1.4.0", true);
    d = c;
    strcpy(d.command_id, "cmd-9");
    CHECK(yt_ota_accept(&v, &d, YT_OTA_ALREADY_RUNNING, 0) == YT_OTA_DUPLICATE);
    CHECK(v.st.report == YT_OTA_REPORT_NONE && v.st.phase == YT_OTA_VERIFYING);
    CHECK_STR(v.st.cmd.command_id, "cmd-9");
}

static void test_command(void)
{
    /* yt_cmd: OTA komutu tanınır, bayatı uygulanmaz (dağıtım sunucuda çoktan başarısız sayıldı). */
    yt_cmd_t c;
    const char *j = cmd_json("cmd-1", "1.4.0", HW, URL, SHA, SIG_140);
    CHECK(yt_cmd_parse(j, strlen(j), &c) == YT_CMD_OTA_UPDATE);
    CHECK_STR(c.command_id, "cmd-1");
    CHECK(yt_cmd_freshness(&c, "", c.issued_ms + 1000) == YT_CMD_APPLY);
    CHECK(yt_cmd_freshness(&c, "", c.issued_ms + YT_CMD_OTA_MAX_AGE_MS + 1) == YT_CMD_IGNORE_STALE);
    CHECK(yt_cmd_freshness(&c, "", 0) == YT_CMD_IGNORE_CLOCK_UNTRUSTED);
    CHECK(yt_cmd_parse("{\"command\":\"OTA_UPDATE\"}", 24, &c) == YT_CMD_INVALID); /* kimliksiz: yanıtlanamaz */
}

void test_ota(void)
{
    test_parse();
    test_signature();
    test_version();
    test_check();
    test_image();
    test_happy();
    test_priority();
    test_download_failures();
    test_rollback();
    test_power_loss();
    test_accept();
    test_command();
}
