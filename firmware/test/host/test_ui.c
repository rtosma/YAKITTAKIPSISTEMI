#include <stdlib.h>

#include "yt_test.h"
#include "yt_ui.h"

static yt_session_t s;
static yt_ui_in_t in;

static void fresh(void)
{
    yt_session_init(&s);
    memset(&in, 0, sizeof in);
    in.session = &s;
    in.plate = "";
    in.cutoff_code = "";
    in.net_up = true;
    in.offline_allowed = true;
    in.offline_limit = 200;
}

static bool glyph_same(const char *a, const char *b)
{
    const yt_glyph_t *ga = yt_font_find(yt_utf8_next(&a)), *gb = yt_font_find(yt_utf8_next(&b));
    return ga && gb && memcmp(ga->rows, gb->rows, sizeof ga->rows) == 0;
}

static void line_at(yt_msg_id_t id, int row, const char *expect)
{
    char l[YT_TEXT_ROWS][YT_TEXT_LINE_MAX];
    yt_ui_lines(id, &in, l);
    CHECK_STR(l[row], expect);
}

static void test_font(void)
{
    /* sıralı (ikili arama) ve boş olmayan */
    for (size_t i = 1; i < yt_font8x16_count; i++) CHECK(yt_font8x16[i - 1].cp < yt_font8x16[i].cp);
    static const char *tr[] = { "ğ", "ü", "ş", "ı", "ö", "ç", "Ğ", "Ü", "Ş", "İ", "Ö", "Ç" };
    static const char *ascii[] = { "g", "u", "s", "i", "o", "c", "G", "U", "S", "I", "O", "C" };
    for (int i = 0; i < 12; i++) {
        const char *p = tr[i];
        CHECK(yt_font_find(yt_utf8_next(&p)) != NULL);
        CHECK(!glyph_same(tr[i], ascii[i])); /* "ş" yerine "s" gösterilmesin */
    }
    CHECK(!glyph_same("ı", "İ"));
    CHECK(yt_font_find(0x4E2D) == NULL);

    /* UTF-8: bozuk ve yarım diziler taşmaz, ilerler */
    CHECK(yt_utf8_len("Kartınızı okutun") == 16);
    const char *bad = "\xC4";
    CHECK(yt_utf8_next(&bad) == 0xFFFD && *bad == '\0');
    CHECK(yt_utf8_len("\xE2\x80") == 2);
    CHECK(yt_utf8_len("\x80" "a") == 2);
    CHECK(yt_utf8_len("") == 0);

    /* katalogdaki HER karakter yazı tipinde var; yer tutucusuz satırlar ekrana sığar */
    for (int id = 0; id < YT_MSG__COUNT; id++) {
        const yt_msg_t *m = yt_msg_get((yt_msg_id_t)id);
        CHECK(m->lines[0] && m->lines[0][0]);
        for (int r = 0; r < YT_TEXT_ROWS; r++) {
            const char *p = m->lines[r];
            uint32_t cp;
            while (p && (cp = yt_utf8_next(&p)) != 0) CHECK(yt_font_find(cp) != NULL);
            if (m->lines[r] && !strchr(m->lines[r], '{')) CHECK(yt_utf8_len(m->lines[r]) <= YT_TEXT_COLS);
        }
    }

    /* çizim: ortalama, kesme, bilinmeyen karakter, sınırlar */
    uint8_t fb[YT_FB_SIZE + 8];
    memset(fb, 0xA5, sizeof fb);
    const char *full[4] = { "ABCDEFGHIJKLMNOPQRSTUV", NULL, "", "ğ" };
    yt_fb_draw_text(fb, full);
    for (int i = YT_FB_SIZE; i < YT_FB_SIZE + 8; i++) CHECK(fb[i] == 0xA5);
    int lit = 0, mid = 0;
    for (int y = 16; y < 48; y++) for (int x = 0; x < YT_FB_W; x++) lit += yt_fb_pixel(fb, x, y);
    CHECK(lit == 0); /* boş satırlar boş */
    for (int y = 48; y < 64; y++) for (int x = 56; x < 64; x++) mid += yt_fb_pixel(fb, x, y);
    CHECK(mid > 0); /* tek karakter ortada (7. sütun) */
    const char *unk[4] = { "中", NULL, NULL, NULL }, *q[4] = { "?", NULL, NULL, NULL };
    uint8_t a[YT_FB_SIZE], b[YT_FB_SIZE];
    yt_fb_draw_text(a, unk);
    yt_fb_draw_text(b, q);
    CHECK(memcmp(a, b, sizeof a) == 0);
    CHECK(!yt_fb_pixel(a, -1, 0) && !yt_fb_pixel(a, 0, 64));
}

static void test_codes(void)
{
    CHECK(yt_msg_for_code("QUOTA_EXHAUSTED") == YT_MSG_QUOTA_EXHAUSTED);
    CHECK(yt_msg_for_code("DB_BUSY") == YT_MSG_SERVER_BUSY);
    CHECK(yt_msg_for_code("REPLAY_ATTACK_DETECTED") == YT_MSG_SECURITY_ERROR);
    /* cihazın çevrimdışı ret sebeplerinin hepsi (app_offline.c, yt_failopen.c) */
    CHECK(yt_msg_for_code("DAILY_LIMIT") == YT_MSG_OFFLINE_DAILY_LIMIT);
    CHECK(yt_msg_for_code("NOT_WHITELISTED") == YT_MSG_OFFLINE_CARD_UNKNOWN);
    CHECK(yt_msg_for_code("WHITELIST_STALE") == YT_MSG_OFFLINE_LIST_STALE);
    CHECK(yt_msg_for_code("NO_OFFLINE_LIST") == YT_MSG_OFFLINE_LIST_STALE);
    CHECK(yt_msg_for_code("OFFLINE_LIST_READ_ERROR") == YT_MSG_OFFLINE_LIST_STALE);
    CHECK(yt_msg_for_code("FAIL_CLOSE") == YT_MSG_OFFLINE_CLOSED);
    CHECK(yt_msg_for_code("OFFLINE_DISABLED") == YT_MSG_OFFLINE_CLOSED);
    CHECK(yt_msg_for_code("NO_POLICY") == YT_MSG_OFFLINE_CLOSED);
    CHECK(yt_msg_for_code("CLOCK_UNTRUSTED") == YT_MSG_CLOCK_DRIFT);
    CHECK(yt_msg_for_code("OFFLINE_QUEUE_FULL") == YT_MSG_QUEUE_FULL);
    CHECK(yt_msg_for_code("OFFLINE_QUEUE_UNAVAILABLE") == YT_MSG_DEVICE_FAULT);
    CHECK(yt_msg_for_code("NAME_TOO_LONG") == YT_MSG_DEVICE_FAULT);
    CHECK(yt_msg_for_code("RFID_CARD_BLOCKED") == YT_MSG_RFID_CARD_BLOCKED);
    /* bilinmeyen kod: sebep yine ekranda */
    CHECK(yt_msg_for_code("YEPYENI_KOD") == YT_MSG_DENIED_OTHER);
    CHECK(yt_msg_for_code("") == YT_MSG_DENIED_OTHER && yt_msg_for_code(NULL) == YT_MSG_DENIED_OTHER);
}

static void test_flow_of_screens(void)
{
    fresh();
    CHECK(yt_ui_select(&in, 0) == YT_MSG_BEKLEME);
    yt_session_on_card(&s, "CARD-1", 1000);
    CHECK(yt_ui_select(&in, 1100) == YT_MSG_KART_OKUNDU);
    CHECK(yt_ui_select(&in, 1000 + YT_UI_CARD_READ_MS) == YT_MSG_YETKI_BEKLENIYOR);
    yt_session_on_auth_granted(&s, "S-1", 350, 10, "D", 2000);
    in.plate = "34 ABC 1234";
    CHECK(yt_ui_select(&in, 2000) == YT_MSG_YETKI_VERILDI);
    line_at(YT_MSG_YETKI_VERILDI, 1, "34 ABC 1234");
    line_at(YT_MSG_YETKI_VERILDI, 2, "En çok 350 L");
    s.max_allowed_liters = 99.5;
    line_at(YT_MSG_YETKI_VERILDI, 2, "En çok 99.5 L");
    yt_session_on_heartbeat_ack(&s, false, 2100);
    /* İlk heartbeat akıştan önce PUMPING yapar: plaka ve limit akış başlayana kadar ekranda kalır. */
    CHECK(s.state == YT_S_PUMPING && yt_ui_select(&in, 9000) == YT_MSG_YETKI_VERILDI);
    in.no_flow_warning = true;
    CHECK(yt_ui_select(&in, 9000) == YT_MSG_NO_FLOW_WARNING);
    in.no_flow_warning = false;
    yt_session_tick(&s, 1, true, 2200);
    in.liters = 1;
    CHECK(s.state == YT_S_PUMPING && yt_ui_select(&in, 2300) == YT_MSG_AKIS);
    /* AC: litre ve debi canlı */
    in.liters = 12.34;
    in.lpm = 60.05;
    line_at(YT_MSG_AKIS, 1, "12.3 L");
    line_at(YT_MSG_AKIS, 2, "60.0 L/dk");
    in.liters = 12.46;
    line_at(YT_MSG_AKIS, 1, "12.5 L");
    in.liters = 1e9;
    in.lpm = 1e9;
    line_at(YT_MSG_AKIS, 1, "9999.9 L");
    line_at(YT_MSG_AKIS, 2, "99.9 L/dk");
    in.liters = -1;
    in.lpm = NAN;
    line_at(YT_MSG_AKIS, 1, "0.0 L");
    line_at(YT_MSG_AKIS, 2, "0.0 L/dk");

    /* bitiş sebepleri */
    static const struct { yt_end_reason_t r; yt_msg_id_t m; } ends[] = {
        { YT_END_FLOW_STOPPED, YT_MSG_TAMAMLANDI },       { YT_END_LIMIT_REACHED, YT_MSG_MAX_LITERS_EXCEEDED },
        { YT_END_FORCE_CUTOFF, YT_MSG_REMOTE_CUTOFF },    { YT_END_EMERGENCY_STOP, YT_MSG_EMERGENCY_STOP },
        { YT_END_NO_FLOW_STARTED, YT_MSG_FLOW_FAULT },    { YT_END_ABNORMAL_RESTART, YT_MSG_SYNCING },
        { YT_END_LINK_LOST, YT_MSG_CONNECTION_LOST },     { YT_END_CARD_REMOVED, YT_MSG_TAMAMLANDI },
        { YT_END_METER_FAULT, YT_MSG_FLOW_RATE_FAULT },
    };
    CHECK(sizeof ends / sizeof ends[0] == YT_END__COUNT - 1); /* yeni sebep eklenirse burada da düşünülsün */
    for (size_t i = 0; i < sizeof ends / sizeof ends[0]; i++) {
        s.end_reason = ends[i].r;
        s.state = YT_S_FINALIZING;
        CHECK(yt_ui_select(&in, 3000) == ends[i].m);
        s.state = YT_S_COMPLETED;
        CHECK(yt_ui_select(&in, 3000) == ends[i].m);
    }
    s.end_reason = YT_END_FORCE_CUTOFF;
    in.cutoff_code = "MAX_DURATION_EXCEEDED";
    CHECK(yt_ui_select(&in, 3000) == YT_MSG_MAX_DURATION_EXCEEDED);
    in.cutoff_code = "E2E_TEST";
    CHECK(yt_ui_select(&in, 3000) == YT_MSG_REMOTE_CUTOFF);

    /* ret: sebep ekranda (AC) */
    fresh();
    yt_session_on_card(&s, "C", 0);
    yt_session_on_auth_denied(&s, "QUOTA_EXHAUSTED", 10);
    CHECK(yt_ui_select(&in, 20) == YT_MSG_QUOTA_EXHAUSTED);
    line_at(YT_MSG_QUOTA_EXHAUSTED, 0, "Kota doldu");
    fresh();
    yt_session_on_card(&s, "C", 0);
    yt_session_on_auth_denied(&s, "BILINMEYEN_UZUN_KOD", 10);
    CHECK(yt_ui_select(&in, 20) == YT_MSG_DENIED_OTHER);
    line_at(YT_MSG_DENIED_OTHER, 2, "Kod: BILINMEYEN_"); /* 16 karakter */

    /* finalize reddi */
    fresh();
    s.state = YT_S_ABORTED;
    CHECK(yt_ui_select(&in, 0) == YT_MSG_SESSION_NOT_FOUND);

    /* çevrimdışı */
    fresh();
    in.net_up = false;
    yt_session_on_card(&s, "C", 0);
    yt_session_on_offline_authorized(&s, "off-1", 150, 0, 10);
    CHECK(yt_ui_select(&in, 20) == YT_MSG_OFFLINE);
    line_at(YT_MSG_OFFLINE, 2, "Limit: 150 L");
    s.state = YT_S_FINALIZING;
    s.end_reason = YT_END_LIMIT_REACHED;
    CHECK(yt_ui_select(&in, 20) == YT_MSG_OFFLINE_LIMIT);
    s.end_reason = YT_END_FLOW_STOPPED;
    CHECK(yt_ui_select(&in, 20) == YT_MSG_TAMAMLANDI);
    s.state = YT_S_COMPLETED;
    CHECK(yt_ui_select(&in, 20) == YT_MSG_CONNECTION_LOST); /* "kayıt cihazda saklanıyor" */

    /* FW-1315: uyarı yetki ekranının yerini alır; kaçak oturumdan önce gelir */
    fresh();
    s.state = YT_S_AUTHORIZED;
    in.no_flow_warning = true;
    CHECK(yt_ui_select(&in, 0) == YT_MSG_NO_FLOW_WARNING);
    s.state = YT_S_IDLE;
    CHECK(yt_ui_select(&in, 0) == YT_MSG_BEKLEME);
    in.leak = true;
    CHECK(yt_ui_select(&in, 0) == YT_MSG_UNEXPECTED_FLOW);
    s.state = YT_S_PUMPING;
    in.no_flow_warning = false;
    in.liters = 5;
    CHECK(yt_ui_select(&in, 0) == YT_MSG_AKIS);
    in.estop = true;
    CHECK(yt_ui_select(&in, 0) == YT_MSG_EMERGENCY_STOP);

    /* öncelik: acil durdurma > arıza > oturum */
    fresh();
    s.state = YT_S_PUMPING;
    in.fault = true;
    CHECK(yt_ui_select(&in, 0) == YT_MSG_DEVICE_FAULT);
    in.estop = true;
    CHECK(yt_ui_select(&in, 0) == YT_MSG_EMERGENCY_STOP);
}

static void test_idle(void)
{
    fresh();
    for (int64_t t = 0; t < 60000; t += 500) CHECK(yt_ui_select(&in, t) == YT_MSG_BEKLEME);

    /* FW-1317: kurulum kipi arızanın önünde, acil durdurmanın arkasında; kurulmamış cihaz arıza göstermez */
    in.setup_required = true;
    CHECK(yt_ui_select(&in, 0) == YT_MSG_SETUP_REQUIRED);
    in.fault = true;
    CHECK(yt_ui_select(&in, 0) == YT_MSG_DEVICE_FAULT);
    static const yt_msg_id_t by_setup[] = { YT_MSG_DEVICE_FAULT, YT_MSG_SETUP_MODE, YT_MSG_SETUP_CONNECTING, YT_MSG_SETUP_FAILED, YT_MSG_SETUP_DONE };
    for (int s = YT_UI_SETUP_OFF; s <= YT_UI_SETUP_DONE; s++) {
        in.setup = (yt_ui_setup_t)s;
        CHECK(yt_ui_select(&in, 0) == by_setup[s]);
    }
    in.setup_ssid = "YAKIT-A1B2C3";
    in.setup_pass = "abcdefgh23";
    line_at(YT_MSG_SETUP_MODE, 1, "Ağ: YAKIT-A1B2C3");
    line_at(YT_MSG_SETUP_MODE, 2, "Parola:");
    line_at(YT_MSG_SETUP_MODE, 3, "abcdefgh23");
    in.setup_ssid = "COK-UZUN-BIR-AG-ADI";
    line_at(YT_MSG_SETUP_MODE, 1, "Ağ: COK-UZUN-BIR"); /* ekrandan taşmaz */
    in.estop = true;
    CHECK(yt_ui_select(&in, 0) == YT_MSG_EMERGENCY_STOP);
    in.estop = in.fault = in.setup_required = false;
    in.setup = YT_UI_SETUP_OFF;

    /* çevrimdışı + dolu kuyruk: "HAZIR" kaybolmadan hepsi sırayla görünür */
    in.net_up = false;
    in.queue_fill = YT_UI_QUEUE_WARN_PERCENT;
    in.pending = 900;
    int seen[YT_MSG__COUNT] = { 0 };
    for (int64_t t = 0; t < 9 * YT_UI_IDLE_SLOT_MS; t += 100) seen[yt_ui_select(&in, t)]++;
    CHECK(seen[YT_MSG_BEKLEME] == seen[YT_MSG_OFFLINE] && seen[YT_MSG_OFFLINE] == seen[YT_MSG_QUEUE_ALMOST_FULL]);
    CHECK(seen[YT_MSG_BEKLEME] == 90);
    line_at(YT_MSG_OFFLINE, 2, "Limit: 200 L");
    in.queue_fill = YT_UI_QUEUE_WARN_PERCENT - 1;
    memset(seen, 0, sizeof seen);
    for (int64_t t = 0; t < 9 * YT_UI_IDLE_SLOT_MS; t += 100) seen[yt_ui_select(&in, t)]++;
    CHECK(seen[YT_MSG_QUEUE_ALMOST_FULL] == 0); /* %90'ın altında uyarı yok */
    in.queue_fill = 100;
    in.offline_allowed = false;
    memset(seen, 0, sizeof seen);
    for (int64_t t = 0; t < 9 * YT_UI_IDLE_SLOT_MS; t += 100) seen[yt_ui_select(&in, t)]++;
    CHECK(seen[YT_MSG_QUEUE_FULL] > 0 && seen[YT_MSG_OFFLINE_CLOSED] > 0 && seen[YT_MSG_OFFLINE] == 0);
    in.net_up = true;
    in.queue_fill = 1;
    memset(seen, 0, sizeof seen);
    for (int64_t t = 0; t < 9 * YT_UI_IDLE_SLOT_MS; t += 100) seen[yt_ui_select(&in, t)]++;
    CHECK(seen[YT_MSG_SYNCING] > 0 && seen[YT_MSG_OFFLINE_CLOSED] == 0);
}

static void test_buzz(void)
{
    yt_ui_t ui;
    bool ch;
    yt_ui_init(&ui);
    CHECK(yt_ui_update(&ui, YT_MSG_BEKLEME, true, 0, &ch) == YT_BUZZ_YOK && ch);
    CHECK(yt_ui_update(&ui, YT_MSG_BEKLEME, true, 100, &ch) == YT_BUZZ_YOK && !ch);
    CHECK(yt_ui_update(&ui, YT_MSG_KART_OKUNDU, false, 200, &ch) == YT_BUZZ_KISA && ch);
    CHECK(yt_ui_update(&ui, YT_MSG_YETKI_VERILDI, false, 300, &ch) == YT_BUZZ_KABUL);
    CHECK(yt_ui_update(&ui, YT_MSG_YETKI_VERILDI, false, 400, &ch) == YT_BUZZ_YOK && !ch);
    CHECK(yt_ui_update(&ui, YT_MSG_QUOTA_EXHAUSTED, false, 500, &ch) == YT_BUZZ_RET);
    /* aynı ret art arda iki karttan gelirse ikisinde de öter (arada BEKLEME var) */
    yt_ui_update(&ui, YT_MSG_BEKLEME, true, 600, &ch);
    CHECK(yt_ui_update(&ui, YT_MSG_QUOTA_EXHAUSTED, false, 700, &ch) == YT_BUZZ_RET);
    /* boşta dönen uyarı: ilkinde öter, dönüşlerde susar, 10 dk sonra yeniden */
    CHECK(yt_ui_update(&ui, YT_MSG_QUEUE_ALMOST_FULL, true, 1000, &ch) == YT_BUZZ_UYARI);
    int beeps = 0;
    for (int64_t t = 4000; t < 1000 + YT_UI_IDLE_BEEP_EVERY_MS; t += 6000) {
        yt_ui_update(&ui, YT_MSG_BEKLEME, true, t - 3000, &ch);
        beeps += yt_ui_update(&ui, YT_MSG_QUEUE_ALMOST_FULL, true, t, &ch) != YT_BUZZ_YOK;
    }
    CHECK(beeps == 0);
    yt_ui_update(&ui, YT_MSG_BEKLEME, true, 900000, &ch);
    CHECK(yt_ui_update(&ui, YT_MSG_QUEUE_ALMOST_FULL, true, 903000, &ch) == YT_BUZZ_UYARI);

    CHECK(yt_buzz_pattern(YT_BUZZ_YOK)->n == 0);
    CHECK(yt_buzz_pattern(YT_BUZZ_RET)->n == 5 && yt_buzz_pattern(YT_BUZZ_RET)->ms[0] == 150);
    CHECK(yt_buzz_pattern((yt_buzz_t)99)->n == 0);
    CHECK(yt_msg_get((yt_msg_id_t)9999) == yt_msg_get(YT_MSG_DEVICE_FAULT));
}

void test_ui(void)
{
    test_font();
    test_codes();
    test_flow_of_screens();
    test_idle();
    test_buzz();
}
