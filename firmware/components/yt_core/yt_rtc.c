#include "yt_rtc.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define DAY_S 86400
/* Alt sınır en çok saatte bir ileri alınır; RTC'nin küçük gerilemesi (≤ izinli kayma) geçersiz sayılmasın. */
#define FLOOR_SLACK_S 5
#define MAX_AHEAD_S ((int64_t)30 * 365 * DAY_S)

int64_t yt_rtc_days_from_civil(int y, unsigned m, unsigned d)
{
    /* H. Hinnant, "chrono-Compatible Low-Level Date Algorithms". */
    y -= m <= 2;
    const int era = (y >= 0 ? y : y - 399) / 400;
    const unsigned yoe = (unsigned)(y - era * 400);
    const unsigned doy = (153 * (m > 2 ? m - 3 : m + 9) + 2) / 5 + d - 1;
    const unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    return (int64_t)era * 146097 + (int64_t)doe - 719468;
}

static void civil_from_days(int64_t z, int *y, unsigned *m, unsigned *d)
{
    z += 719468;
    const int64_t era = (z >= 0 ? z : z - 146096) / 146097;
    const unsigned doe = (unsigned)(z - era * 146097);
    const unsigned yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    const unsigned doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    const unsigned mp = (5 * doy + 2) / 153;
    *d = doy - (153 * mp + 2) / 5 + 1;
    *m = mp < 10 ? mp + 3 : mp - 9;
    *y = (int)(yoe + era * 400) + (*m <= 2);
}

static bool leap(int y)
{
    return (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
}

static unsigned days_in_month(int y, unsigned m)
{
    static const unsigned dm[12] = { 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31 };
    return m == 2 && leap(y) ? 29 : dm[m - 1];
}

/* BCD → sayı; basamak > 9 ise -1. */
static int bcd(uint8_t v)
{
    if ((v & 0x0F) > 9 || (v >> 4) > 9) return -1;
    return (v >> 4) * 10 + (v & 0x0F);
}

static uint8_t to_bcd(unsigned v)
{
    return (uint8_t)(((v / 10) << 4) | (v % 10));
}

bool yt_ds3231_decode(const uint8_t r[7], int64_t *epoch_s)
{
    if (!r || !epoch_s) return false;
    if ((r[0] & 0x80) || (r[1] & 0x80) || (r[2] & 0x80) || (r[4] & 0xC0) || (r[5] & 0x60)) return false;
    const int sec = bcd(r[0]), min = bcd(r[1]);
    int hour;
    if (r[2] & 0x40) { /* 12 saat kipi: bit5 = ÖS */
        const int h12 = bcd(r[2] & 0x1F);
        if (h12 < 1 || h12 > 12) return false;
        hour = h12 % 12 + ((r[2] & 0x20) ? 12 : 0);
    } else {
        hour = bcd(r[2] & 0x3F);
    }
    const int day = bcd(r[4]), mon = bcd(r[5] & 0x1F), yy = bcd(r[6]);
    if (sec < 0 || sec > 59 || min < 0 || min > 59 || hour < 0 || hour > 23 || yy < 0) return false;
    const int year = 2000 + yy + ((r[5] & 0x80) ? 100 : 0);
    if (mon < 1 || mon > 12 || day < 1 || (unsigned)day > days_in_month(year, (unsigned)mon)) return false;
    *epoch_s = yt_rtc_days_from_civil(year, (unsigned)mon, (unsigned)day) * DAY_S + hour * 3600 + min * 60 + sec;
    return true;
}

bool yt_ds3231_encode(int64_t epoch_s, uint8_t r[7])
{
    if (!r || epoch_s < 0) return false;
    const int64_t days = epoch_s / DAY_S;
    const int64_t sod = epoch_s % DAY_S;
    int y;
    unsigned m, d;
    civil_from_days(days, &y, &m, &d);
    if (y < 2000 || y > 2199) return false;
    r[0] = to_bcd((unsigned)(sod % 60));
    r[1] = to_bcd((unsigned)(sod / 60 % 60));
    r[2] = to_bcd((unsigned)(sod / 3600)); /* 24 saat kipi (bit6 = 0) */
    r[3] = (uint8_t)((days + 3) % 7 + 1);   /* ISO: Pazartesi = 1; 1970-01-01 Perşembe */
    r[4] = to_bcd(d);
    r[5] = (uint8_t)(to_bcd(m) | (y >= 2100 ? 0x80 : 0));
    r[6] = to_bcd((unsigned)(y % 100));
    return true;
}

yt_rtc_status_t yt_rtc_assess(const uint8_t r[7], uint8_t status_reg, int64_t floor_s, int64_t *epoch_s)
{
    if (status_reg & YT_DS3231_STATUS_OSF) return YT_RTC_LOST_POWER;
    int64_t s;
    if (!yt_ds3231_decode(r, &s)) return YT_RTC_BAD_VALUE;
    if (floor_s > 0 && (s < floor_s - FLOOR_SLACK_S || s > floor_s + MAX_AHEAD_S)) return YT_RTC_IMPLAUSIBLE;
    if (epoch_s) *epoch_s = s;
    return YT_RTC_OK;
}

int64_t yt_rtc_drift_allowance_ms(int64_t since_set_s)
{
    if (since_set_s < 0) since_set_s = 0;
    return 2000 + since_set_s * 5 / 1000; /* 5 ppm = 5 µs/sn = 0.005 ms/sn */
}

yt_rtc_sync_t yt_rtc_on_network_time(yt_rtc_status_t st, int64_t rtc_ms, int64_t net_ms, int64_t set_s)
{
    yt_rtc_sync_t out = { 0 };
    if (st == YT_RTC_NO_DEVICE) return out;
    if (st != YT_RTC_OK) {
        out.write = true; /* bozuk/boş RTC ağ saatiyle onarılır */
        return out;
    }
    out.drift_ms = rtc_ms - net_ms;
    const int64_t abs_drift = llabs(out.drift_ms);
    const int64_t since = net_ms / 1000 - set_s;
    if (set_s <= 0 || since < 0) {
        out.write = true; /* ne zaman ayarlandığı bilinmiyor: yargılama, ayarla ve işaretle */
        return out;
    }
    if (abs_drift > yt_rtc_drift_allowance_ms(since)) {
        out.drift_fault = true;
        out.write = true;
        return out;
    }
    out.write = abs_drift >= 1000;
    return out;
}

int64_t yt_rtc_build_floor_s(const char *date, const char *time)
{
    static const char months[] = "JanFebMarAprMayJunJulAugSepOctNovDec";
    char mon[4] = { 0 };
    int d = 0, y = 0, hh = 0, mm = 0, ss = 0;
    if (!date || !time || sscanf(date, "%3s %d %d", mon, &d, &y) != 3) return 0;
    if (sscanf(time, "%d:%d:%d", &hh, &mm, &ss) != 3) return 0;
    const char *p = strlen(mon) == 3 ? strstr(months, mon) : NULL;
    if (!p || (p - months) % 3 != 0) return 0;
    const unsigned m = (unsigned)((p - months) / 3 + 1);
    if (y < 2000 || y > 2199 || d < 1 || (unsigned)d > days_in_month(y, m) || hh < 0 || hh > 23 || mm < 0 || mm > 59 ||
        ss < 0 || ss > 59) {
        return 0;
    }
    return yt_rtc_days_from_civil(y, m, (unsigned)d) * DAY_S + hh * 3600 + mm * 60 + ss - DAY_S;
}

const char *yt_rtc_status_text(yt_rtc_status_t s)
{
    switch (s) {
    case YT_RTC_OK: return "geçerli";
    case YT_RTC_NO_DEVICE: return "yanıt vermiyor";
    case YT_RTC_LOST_POWER: return "osilatör durmuş (pil bitmiş/çıkarılmış ya da hiç ayarlanmamış)";
    case YT_RTC_BAD_VALUE: return "değer bozuk";
    case YT_RTC_IMPLAUSIBLE: return "değer akla aykırı (bilinen son doğru zamandan geride ya da çok ileride)";
    default: return "?";
    }
}
