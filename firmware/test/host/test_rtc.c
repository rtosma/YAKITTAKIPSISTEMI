/* FW-1312 — DS3231 kayıt çözümü, geçerlilik ve ağ saatiyle karşılaştırma. */
#define _DEFAULT_SOURCE
#include <time.h>

#include "yt_rtc.h"
#include "yt_test.h"

static const int64_t T_2026 = 1796205508; /* 2026-12-02T09:58:28Z, Çarşamba */

static void vectors(void)
{
    CHECK(yt_rtc_days_from_civil(1970, 1, 1) == 0);
    CHECK(yt_rtc_days_from_civil(2000, 3, 1) == 11017);
    CHECK(yt_rtc_days_from_civil(1969, 12, 31) == -1);

    uint8_t r[7];
    CHECK(yt_ds3231_encode(T_2026, r));
    const uint8_t want[7] = { 0x28, 0x58, 0x09, 3, 0x02, 0x12, 0x26 };
    CHECK(memcmp(r, want, 7) == 0);
    int64_t s = 0;
    CHECK(yt_ds3231_decode(want, &s) && s == T_2026);

    /* Yüzyıl biti: 2100-03-01T12:00:00Z (Pazartesi) */
    CHECK(yt_ds3231_encode(4107585600, r));
    CHECK(r[5] == (0x80 | 0x03) && r[6] == 0x00 && r[3] == 1);
    CHECK(yt_ds3231_decode(r, &s) && s == 4107585600);

    /* Artık yıl: 2028-02-29T23:59:59Z */
    CHECK(yt_ds3231_encode(1835481599, r));
    CHECK(r[4] == 0x29 && r[5] == 0x02 && r[0] == 0x59 && r[2] == 0x23);
    CHECK(yt_ds3231_decode(r, &s) && s == 1835481599);

    /* Aralık dışı yazılamaz. */
    CHECK(!yt_ds3231_encode(946684799, r)); /* 1999-12-31T23:59:59Z */
    CHECK(yt_ds3231_encode(946684800, r));  /* 2000-01-01 */
    CHECK(!yt_ds3231_encode(-1, r));
}

/* Bağımsız kâhin: libc gmtime_r/timegm ile 2000–2199 boyunca gidiş-dönüş. */
static void round_trip_against_libc(void)
{
    int bad = 0, n = 0;
    for (int64_t t = 946684800; t < 7258118400LL; t += 86400LL * 13 + 3607 * 5 + 11) {
        uint8_t r[7];
        int64_t back = -1;
        struct tm tm;
        time_t tt = (time_t)t;
        gmtime_r(&tt, &tm);
        n++;
        if (!yt_ds3231_encode(t, r) || !yt_ds3231_decode(r, &back) || back != t) { bad++; continue; }
        int year = 2000 + (r[6] >> 4) * 10 + (r[6] & 0x0F) + ((r[5] & 0x80) ? 100 : 0);
        int mon = ((r[5] & 0x1F) >> 4) * 10 + (r[5] & 0x0F);
        int day = (r[4] >> 4) * 10 + (r[4] & 0x0F);
        int wd = tm.tm_wday == 0 ? 7 : tm.tm_wday;
        if (year != tm.tm_year + 1900 || mon != tm.tm_mon + 1 || day != tm.tm_mday || r[3] != wd) bad++;
    }
    CHECK(n > 5000);
    CHECK(bad == 0);
}

static void decode_rejects_garbage(void)
{
    int64_t s;
    const uint8_t ok[7] = { 0x28, 0x58, 0x09, 3, 0x02, 0x12, 0x26 };
    uint8_t r[7];
#define MUT(i, v) (memcpy(r, ok, 7), r[i] = (v), yt_ds3231_decode(r, &s))
    CHECK(!MUT(0, 0x5A));        /* basamak > 9 */
    CHECK(!MUT(0, 0x60));        /* 60 sn */
    CHECK(!MUT(0, 0x80 | 0x28)); /* DS3231'de bu bit hep 0 */
    CHECK(!MUT(1, 0x60));
    CHECK(!MUT(2, 0x24));        /* 24:xx */
    CHECK(!MUT(4, 0x00));        /* gün 0 */
    CHECK(!MUT(4, 0x32));
    CHECK(!MUT(5, 0x00));        /* ay 0 */
    CHECK(!MUT(5, 0x13));
    CHECK(!MUT(5, 0x20 | 0x01)); /* kullanılmayan bitler */
    CHECK(!MUT(6, 0xA0));
    memcpy(r, ok, 7);
    r[4] = 0x29, r[5] = 0x02, r[6] = 0x27; /* 2027-02-29 yok */
    CHECK(!yt_ds3231_decode(r, &s));
    r[6] = 0x28;
    CHECK(yt_ds3231_decode(r, &s));
    r[4] = 0x31, r[5] = 0x04; /* 31 Nisan yok */
    CHECK(!yt_ds3231_decode(r, &s));
    const uint8_t ff[7] = { 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF };
    CHECK(!yt_ds3231_decode(ff, &s));
    CHECK(!yt_ds3231_decode(NULL, &s));
#undef MUT

    /* 12 saat kipi */
    memcpy(r, ok, 7);
    r[2] = 0x40 | 0x20 | 0x12; /* 12 ÖS = 12:xx */
    CHECK(yt_ds3231_decode(r, &s) && (s % 86400) / 3600 == 12);
    r[2] = 0x40 | 0x12; /* 12 ÖÖ = 00:xx */
    CHECK(yt_ds3231_decode(r, &s) && (s % 86400) / 3600 == 0);
    r[2] = 0x40 | 0x20 | 0x01; /* 1 ÖS = 13 */
    CHECK(yt_ds3231_decode(r, &s) && (s % 86400) / 3600 == 13);
    r[2] = 0x40 | 0x13; /* 12 saatte 13 yok */
    CHECK(!yt_ds3231_decode(r, &s));
    r[2] = 0x40 | 0x00;
    CHECK(!yt_ds3231_decode(r, &s));
}

static void assess(void)
{
    uint8_t r[7];
    yt_ds3231_encode(T_2026, r);
    int64_t s = 0;
    const int64_t floor = T_2026 - 86400;
    CHECK(yt_rtc_assess(r, 0x00, floor, &s) == YT_RTC_OK && s == T_2026);
    /* OSF: değer düzgün görünse de süreklilik kopmuş. */
    CHECK(yt_rtc_assess(r, YT_DS3231_STATUS_OSF, floor, &s) == YT_RTC_LOST_POWER);
    /* Diğer durum bitleri (32 kHz, alarm bayrakları) karara girmez. */
    CHECK(yt_rtc_assess(r, 0x0B, floor, &s) == YT_RTC_OK);
    /* Fabrika/pil değişimi sonrası: 2000-01-01 + OSF. OSF bir şekilde temizlenmişse de alt sınır yakalar. */
    uint8_t reset[7] = { 0, 0, 0, 1, 0x01, 0x01, 0x00 };
    CHECK(yt_rtc_assess(reset, YT_DS3231_STATUS_OSF, floor, &s) == YT_RTC_LOST_POWER);
    CHECK(yt_rtc_assess(reset, 0, floor, &s) == YT_RTC_IMPLAUSIBLE);
    uint8_t ff[7];
    memset(ff, 0xFF, sizeof ff);
    CHECK(yt_rtc_assess(ff, 0, floor, &s) == YT_RTC_BAD_VALUE);
    /* Alt sınırın biraz gerisi (≤ 5 sn) kabul, fazlası değil. */
    yt_ds3231_encode(floor - 5, r);
    CHECK(yt_rtc_assess(r, 0, floor, &s) == YT_RTC_OK);
    yt_ds3231_encode(floor - 6, r);
    CHECK(yt_rtc_assess(r, 0, floor, &s) == YT_RTC_IMPLAUSIBLE);
    /* 30 yıldan ileri: akla aykırı. */
    yt_ds3231_encode(floor + (int64_t)31 * 365 * 86400, r);
    CHECK(yt_rtc_assess(r, 0, floor, &s) == YT_RTC_IMPLAUSIBLE);
    yt_ds3231_encode(floor + (int64_t)29 * 365 * 86400, r);
    CHECK(yt_rtc_assess(r, 0, floor, &s) == YT_RTC_OK);
}

static void network_compare(void)
{
    CHECK(yt_rtc_drift_allowance_ms(0) == 2000);
    CHECK(yt_rtc_drift_allowance_ms(-50) == 2000);
    CHECK(yt_rtc_drift_allowance_ms(86400) == 2432);
    CHECK(yt_rtc_drift_allowance_ms(30 * 86400) == 14960);

    const int64_t net = T_2026 * 1000 + 250, day_ago = T_2026 - 86400;
    yt_rtc_sync_t r = yt_rtc_on_network_time(YT_RTC_NO_DEVICE, 0, net, day_ago);
    CHECK(!r.write && !r.drift_fault);
    r = yt_rtc_on_network_time(YT_RTC_LOST_POWER, 0, net, day_ago);
    CHECK(r.write && !r.drift_fault);
    r = yt_rtc_on_network_time(YT_RTC_IMPLAUSIBLE, 0, net, day_ago);
    CHECK(r.write && !r.drift_fault);
    /* Ne zaman ayarlandığı bilinmiyor: büyük fark olsa da arıza denmez, ayarlanır. */
    r = yt_rtc_on_network_time(YT_RTC_OK, net + 60000, net, 0);
    CHECK(r.write && !r.drift_fault && r.drift_ms == 60000);
    /* Çözünürlük içinde: dokunma. */
    r = yt_rtc_on_network_time(YT_RTC_OK, net + 300, net, day_ago);
    CHECK(!r.write && !r.drift_fault);
    r = yt_rtc_on_network_time(YT_RTC_OK, net - 999, net, day_ago);
    CHECK(!r.write && !r.drift_fault);
    /* Tolerans içinde ama ≥ 1 sn: düzelt. */
    r = yt_rtc_on_network_time(YT_RTC_OK, net + 1500, net, day_ago);
    CHECK(r.write && !r.drift_fault);
    /* 1 günde 3 sn: kristal toleransının (2.43 sn) dışında → arıza, iki yönde de. */
    r = yt_rtc_on_network_time(YT_RTC_OK, net + 3000, net, day_ago);
    CHECK(r.write && r.drift_fault && r.drift_ms == 3000);
    r = yt_rtc_on_network_time(YT_RTC_OK, net - 3000, net, day_ago);
    CHECK(r.write && r.drift_fault && r.drift_ms == -3000);
    /* 30 günde 10 sn: tolerans içinde. */
    r = yt_rtc_on_network_time(YT_RTC_OK, net + 10000, net, T_2026 - 30 * 86400);
    CHECK(r.write && !r.drift_fault);
    /* Ayar işareti gelecekte (saat geri alınmış): yargılama, ayarla. */
    r = yt_rtc_on_network_time(YT_RTC_OK, net + 30000, net, T_2026 + 3600);
    CHECK(r.write && !r.drift_fault);
}

static void build_floor(void)
{
    CHECK(yt_rtc_build_floor_s("Dec  2 2026", "09:58:28") == T_2026 - 86400);
    CHECK(yt_rtc_build_floor_s("Feb 29 2028", "23:59:59") == 1835481599 - 86400);
    CHECK(yt_rtc_build_floor_s("Feb 29 2027", "00:00:00") == 0);
    CHECK(yt_rtc_build_floor_s("Foo  2 2026", "09:58:28") == 0);
    CHECK(yt_rtc_build_floor_s("anF  2 2026", "09:58:28") == 0); /* ay tablosunda hizasız eşleşme */
    CHECK(yt_rtc_build_floor_s("Dec  2 2026", "24:00:00") == 0);
    CHECK(yt_rtc_build_floor_s(NULL, "09:58:28") == 0);
    CHECK(yt_rtc_build_floor_s("Dec  2 2026", NULL) == 0);
}

void test_rtc(void)
{
    vectors();
    round_trip_against_libc();
    decode_rejects_garbage();
    assess();
    network_compare();
    build_floor();
    CHECK(strcmp(yt_rtc_status_text(YT_RTC_LOST_POWER), "?") != 0);
}
