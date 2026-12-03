#include "yt_api.h"
#include "yt_fault.h"
#include "yt_session.h"
#include "yt_test.h"

static const yt_fault_cfg_t CFG = {
    .no_flow_warn_ms = 10000,
    .no_flow_cut_ms = 30000,
    .max_lpm = 300,
    .over_rate_ms = 1000,
    .settle_ms = 3000,
    .unexpected_pulses = 5,
    .unexpected_window_ms = 10000,
};

/* t0'dan itibaren 100 ms'lik turlar; ilk olayı ve zamanını döndürür. */
static yt_fault_type_t run(yt_fault_t *f, bool relay, uint32_t pulses, double lpm, int64_t *t, int64_t until, int *events)
{
    yt_fault_type_t first = YT_FAULT_NONE;
    *events = 0;
    for (; *t < until; *t += 100) {
        yt_fault_type_t e = yt_fault_update(f, relay, pulses, lpm, *t);
        if (e != YT_FAULT_NONE) {
            (*events)++;
            if (first == YT_FAULT_NONE) first = e;
        }
    }
    return first;
}

static void test_no_flow(void)
{
    yt_fault_t f;
    int ev;
    int64_t t = 0;
    yt_fault_init(&f, &CFG);
    CHECK(!yt_fault_no_flow_warning(&f, 999999));
    CHECK(run(&f, false, 0, 0, &t, 100000, &ev) == YT_FAULT_NONE); /* röle kapalı, pals yok: olağan */

    /* AC: röle açık, pals yok → 10 sn'de uyarı, 30 sn'de kesme (bir kez) */
    int64_t on = t;
    yt_fault_update(&f, true, 0, 0, t);
    CHECK(!yt_fault_no_flow_warning(&f, on + 9999));
    CHECK(yt_fault_no_flow_warning(&f, on + 10000));
    for (t = on + 100; t < on + 30000; t += 100) CHECK(yt_fault_update(&f, true, 0, 0, t) == YT_FAULT_NONE);
    CHECK(yt_fault_update(&f, true, 0, 0, on + 30000) == YT_FAULT_NO_FLOW);
    t = on + 30100;
    CHECK(run(&f, true, 0, 0, &t, on + 60000, &ev) == YT_FAULT_NONE && ev == 0);

    /* yeni ikmal: sayaç baştan */
    yt_fault_update(&f, false, 0, 0, t);
    t += 5000;
    on = t;
    yt_fault_update(&f, true, 0, 0, t);
    CHECK(!yt_fault_no_flow_warning(&f, on + 9000));
    /* son anda akış başlarsa kesilmez, uyarı kalkar; sonra akış durursa bu kural susar */
    t = on + 29900;
    CHECK(yt_fault_update(&f, true, 1, 1, t) == YT_FAULT_NONE);
    CHECK(!yt_fault_no_flow_warning(&f, t));
    CHECK(run(&f, true, 0, 0, &t, on + 200000, &ev) == YT_FAULT_NONE);
}

static void test_leak(void)
{
    yt_fault_t f;
    int ev;
    int64_t t = 0;
    yt_fault_init(&f, &CFG);
    /* röle kapanırken artık akış (3 sn) sayılmaz */
    yt_fault_update(&f, true, 10, 60, 0);
    for (t = 100; t < 3000; t += 100) CHECK(yt_fault_update(&f, false, 20, 60, t) == YT_FAULT_NONE);
    CHECK(!yt_fault_leak_visible(&f, t));
    t = 3100;
    run(&f, false, 0, 0, &t, 20000, &ev);

    /* tek tük parazit: 10 sn'lik pencerede 4 pals alarm değil */
    for (int w = 0; w < 5; w++) {
        for (int i = 0; i < 4; i++, t += 100) CHECK(yt_fault_update(&f, false, 1, 0, t) == YT_FAULT_NONE);
        run(&f, false, 0, 0, &t, t + 10500, &ev);
        CHECK(ev == 0);
    }

    /* AC: gerçek akış → eşik aşılan turda HEMEN, dönem boyunca bir kez */
    int64_t start = t;
    CHECK(yt_fault_update(&f, false, 4, 0, t) == YT_FAULT_NONE);
    t += 100;
    CHECK(yt_fault_update(&f, false, 1, 0, t) == YT_FAULT_UNEXPECTED_FLOW);
    CHECK(yt_fault_leak_visible(&f, t) && yt_fault_leak_pulses(&f) == 5);
    t += 100;
    CHECK(run(&f, false, 10, 20, &t, start + 60000, &ev) == YT_FAULT_NONE && ev == 0);
    CHECK(yt_fault_leak_pulses(&f) > 5000);
    /* süren kaçak 5 dk'da bir yeniden bildirilir */
    CHECK(run(&f, false, 10, 20, &t, start + 16 * 60000, &ev) == YT_FAULT_UNEXPECTED_FLOW && ev == 3);
    /* durunca ekran 30 sn sonra temizlenir; uzun sessizlikten sonra yeni dönem */
    int64_t stop = t;
    CHECK(yt_fault_leak_visible(&f, stop + YT_FAULT_SHOW_MS - 200) && !yt_fault_leak_visible(&f, stop + YT_FAULT_SHOW_MS));
    run(&f, false, 0, 0, &t, stop + YT_FAULT_SHOW_MS * 2 + 1000, &ev);
    CHECK(ev == 0);
    CHECK(yt_fault_update(&f, false, 50, 100, t) == YT_FAULT_UNEXPECTED_FLOW && yt_fault_leak_pulses(&f) == 50);
    /* röle açıkken akış kaçak değildir */
    yt_fault_init(&f, &CFG);
    t = 0;
    CHECK(run(&f, true, 50, 100, &t, 60000, &ev) == YT_FAULT_NONE && !yt_fault_leak_visible(&f, t));
}

static void test_over_rate(void)
{
    yt_fault_t f;
    int ev;
    int64_t t = 0;
    yt_fault_init(&f, &CFG);
    CHECK(run(&f, true, 10, 300, &t, 20000, &ev) == YT_FAULT_NONE);      /* sınır değeri serbest */
    CHECK(run(&f, true, 90, 301, &t, 20900, &ev) == YT_FAULT_NONE);      /* 1 sn'den kısa sıçrama */
    CHECK(run(&f, true, 10, 100, &t, 22000, &ev) == YT_FAULT_NONE);
    int64_t start = t;
    CHECK(run(&f, true, 90, 5000, &t, start + 1000, &ev) == YT_FAULT_NONE);
    CHECK(yt_fault_update(&f, true, 90, 5000, start + 1000) == YT_FAULT_OVER_RATE);
    t = start + 1100;
    CHECK(run(&f, true, 90, 5000, &t, start + 9000, &ev) == YT_FAULT_NONE); /* bir kez */
    CHECK_STR(yt_fault_name(YT_FAULT_OVER_RATE), "FLOW_RATE_IMPLAUSIBLE");
    CHECK_STR(yt_fault_name(YT_FAULT_NO_FLOW), "NO_FLOW");
    CHECK_STR(yt_fault_name(YT_FAULT_UNEXPECTED_FLOW), "UNEXPECTED_FLOW");
    /* FW-1312: sunucu şemasındaki adlar */
    CHECK_STR(yt_fault_name(YT_FAULT_RTC_NO_DEVICE), "RTC_NOT_RESPONDING");
    CHECK_STR(yt_fault_name(YT_FAULT_RTC_LOST_POWER), "RTC_LOST_POWER");
    CHECK_STR(yt_fault_name(YT_FAULT_RTC_INVALID), "RTC_INVALID_TIME");
    CHECK_STR(yt_fault_name(YT_FAULT_RTC_DRIFT), "RTC_DRIFT");
    for (int i = 1; i < YT_FAULT__COUNT; i++) CHECK(strcmp(yt_fault_name((yt_fault_type_t)i), "NONE") != 0);
}

static void test_session_cut(void)
{
    yt_session_t s;
    yt_session_init(&s);
    CHECK(!yt_session_on_meter_fault(&s, true, 0)); /* oturum yokken etkisiz */
    yt_session_on_card(&s, "C", 0);
    CHECK(!yt_session_on_meter_fault(&s, true, 1));
    yt_session_on_auth_granted(&s, "S", 100, 0, "D", 2);
    CHECK(yt_session_relay_allowed(&s));
    CHECK(yt_session_on_meter_fault(&s, true, 3));
    CHECK(s.state == YT_S_FINALIZING && s.end_reason == YT_END_NO_FLOW_STARTED && !yt_session_relay_allowed(&s));

    yt_session_init(&s);
    yt_session_on_card(&s, "C", 0);
    yt_session_on_auth_granted(&s, "S", 100, 0, "D", 2);
    yt_session_on_heartbeat_ack(&s, false, 3);
    yt_session_tick(&s, 1, true, 4);
    CHECK(s.state == YT_S_PUMPING && yt_session_on_meter_fault(&s, false, 5));
    CHECK(s.end_reason == YT_END_METER_FAULT && !yt_session_relay_allowed(&s));
    yt_session_on_heartbeat_ack(&s, false, 6); /* sunucu "devam" dese de röle açılmaz */
    CHECK(!yt_session_relay_allowed(&s));
    CHECK_STR(yt_end_reason_name(YT_END_METER_FAULT), "METER_FAULT");
}

static void test_report(void)
{
    char b[YT_API_BODY_MAX];
    yt_api_fault_t f = { .id = "f-1a2b", .type = "UNEXPECTED_FLOW", .occurred_ms = 1764500000000LL, .session_id = "",
                         .liters = 1.5, .lpm = 12.34, .count = 2 };
    CHECK(yt_api_body_device_fault(b, sizeof b, &f) == strlen(b));
    CHECK_STR(b, "{\"faultId\":\"f-1a2b\",\"type\":\"UNEXPECTED_FLOW\",\"occurredAt\":\"2025-11-30T10:53:20.000Z\","
                 "\"liters\":1.500,\"flowRateLpm\":12.3,\"count\":2}");
    f.occurred_ms = 0; /* saat güvenilmez: gönderilmez, sunucu alış zamanını kullanır */
    f.session_id = "S-9";
    f.liters = -3;
    f.lpm = NAN;
    f.count = 0;
    CHECK(yt_api_body_device_fault(b, sizeof b, &f) > 0);
    CHECK_STR(b, "{\"faultId\":\"f-1a2b\",\"type\":\"UNEXPECTED_FLOW\",\"sessionId\":\"S-9\",\"liters\":0.000,"
                 "\"flowRateLpm\":0.0,\"count\":1}");
    CHECK(yt_api_body_device_fault(b, 20, &f) == 0);

    /* FW-1312: RTC kayması ölçülen farkla gider (negatif: RTC geride). */
    yt_api_fault_t d = { .id = "f-rtc", .type = "RTC_DRIFT", .occurred_ms = 1764500000000LL, .count = 1,
                         .has_drift = true, .drift_ms = -42500 };
    CHECK(yt_api_body_device_fault(b, sizeof b, &d) > 0);
    CHECK_STR(b, "{\"faultId\":\"f-rtc\",\"type\":\"RTC_DRIFT\",\"occurredAt\":\"2025-11-30T10:53:20.000Z\","
                 "\"liters\":0.000,\"flowRateLpm\":0.0,\"count\":1,\"clockDriftMs\":-42500}");
    /* FW-1313: anormal reset sebebiyle; açılışta kurtarılan oturum varsa o da gider. */
    yt_api_fault_t r = { .id = "f-rst", .type = "UNEXPECTED_RESET", .session_id = "dsess-1", .count = 3,
                         .reset_reason = "TASK_WATCHDOG" };
    CHECK(yt_api_body_device_fault(b, sizeof b, &r) > 0);
    CHECK_STR(b, "{\"faultId\":\"f-rst\",\"type\":\"UNEXPECTED_RESET\",\"sessionId\":\"dsess-1\",\"liters\":0.000,"
                 "\"flowRateLpm\":0.0,\"count\":3,\"resetReason\":\"TASK_WATCHDOG\"}");
    f.id[0] = '\0';
    CHECK(yt_api_body_device_fault(b, sizeof b, &f) == 0);

    CHECK(yt_api_parse_report(200) == YT_API_OK);
    CHECK(yt_api_parse_report(400) == YT_API_REJECTED);
    static const int retry[] = { 0, -1, 401, 403, 404, 429, 500, 503 };
    for (size_t i = 0; i < sizeof retry / sizeof retry[0]; i++)
        CHECK(yt_api_parse_report(retry[i]) == YT_API_RETRY);
}

static void test_reset_cause(void)
{
    CHECK(!yt_reset_is_abnormal(YT_RESET_NORMAL));
    CHECK(!yt_reset_is_abnormal(YT_RESET_UNKNOWN)); /* sebebi bilinmeyen açılış alarm üretmez */
    static const yt_reset_cause_t bad[] = { YT_RESET_PANIC, YT_RESET_TASK_WDT, YT_RESET_INT_WDT, YT_RESET_OTHER_WDT,
                                            YT_RESET_BROWNOUT };
    for (size_t i = 0; i < sizeof bad / sizeof bad[0]; i++) CHECK(yt_reset_is_abnormal(bad[i]));
    CHECK_STR(yt_reset_name(YT_RESET_TASK_WDT), "TASK_WATCHDOG");
    CHECK_STR(yt_reset_name(YT_RESET_BROWNOUT), "BROWNOUT");
    CHECK_STR(yt_reset_name((yt_reset_cause_t)99), "UNKNOWN");
    CHECK_STR(yt_fault_name(YT_FAULT_UNEXPECTED_RESET), "UNEXPECTED_RESET");
}

void test_fault(void)
{
    test_reset_cause();
    test_no_flow();
    test_leak();
    test_over_rate();
    test_session_cut();
    test_report();
}
