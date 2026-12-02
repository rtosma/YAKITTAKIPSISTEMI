#include "app_clock.h"

#include <string.h>

#include "app_fault.h"
#include "esp_app_desc.h"
#include "esp_log.h"
#include "sdkconfig.h"
#include "yt_api.h"
#include "yt_net.h"
#include "yt_rtc.h"
#include "yt_store.h"

#if CONFIG_YT_RTC_SIM
#include "esp_flash.h"
#include "esp_timer.h"
#endif

static const char *TAG = "saat";

#if CONFIG_YT_RTC_ENABLE

#define CHECK_EVERY_MS (10 * 60 * 1000) /* ağ saatiyle karşılaştırma aralığı */
#define FLOOR_EVERY_S 3600              /* alt sınır NVS'e en çok saatte bir yazılır */
#define WRITE_WINDOW_MS 150             /* saniye sınırından sonra yazma penceresi (döngü 100 ms) */
#define I2C_TIMEOUT_MS 50

typedef struct {
    uint8_t time[7];
    uint8_t control;
    uint8_t status;
} regs_t;

/* NVS'te; boyut değişirse sıfırdan başlanır (yalnızca kayma yargısı bir eşitleme gecikir). */
typedef struct {
    int64_t floor_s; /* ağın son doğruladığı zaman: RTC bunun gerisinde olamaz */
    int64_t set_s;   /* RTC'nin ağ saatiyle son ayarlandığı an (0: bilinmiyor) */
} marks_t;

static marks_t s_marks;
static int64_t s_build_floor_s;
static bool s_enabled;
static uint32_t s_seen_seq;
static int64_t s_next_check_ms;
static bool s_write_pending;
static regs_t s_write_prev; /* yazarken korunacak denetim/durum bitleri */
static int64_t s_write_drift_ms;
static bool s_write_drift_known;
static bool s_reported[YT_FAULT__COUNT];

/* ---------- erişim: gerçek DS3231 (I2C) ya da QEMU'da flash kaydı ---------- */

#if CONFIG_YT_RTC_SIM
/*
 * QEMU'da DS3231 yok. Kayıt bölüm tablosunun dışında, kullanılmayan 0x18000–0x1FFFF aralığında durur;
 * test düzeneği her açılıştan önce "pilli RTC'nin" o anki değerini yazar (uptime_ms ≤ 0: açılıştan önce).
 * Okunan zaman = kayıttaki zaman + (şimdiki çalışma süresi − kayıttaki çalışma süresi): RTC çalışırken
 * işler, yazıldığı anda saymaya baştan başlar (DS3231'de saniye kaydı yazılınca sayaç sıfırlanır).
 */
#define SIM_ADDR 0x1F000
#define SIM_MAGIC "YTRTC1"

typedef struct __attribute__((packed)) {
    char magic[6];
    uint8_t time[7];
    uint8_t control;
    uint8_t status;
    uint8_t pad;
    int64_t uptime_ms;
} sim_rec_t;
_Static_assert(sizeof(sim_rec_t) == 24, "test düzeneğiyle aynı düzen");

static int64_t uptime_ms(void)
{
    return esp_timer_get_time() / 1000;
}

static bool io_open(i2c_master_bus_handle_t bus)
{
    (void)bus;
    ESP_LOGW(TAG, "RTC TAKLİDİ (QEMU): flash 0x%x", SIM_ADDR);
    return true;
}

static bool io_read(regs_t *r)
{
    sim_rec_t rec;
    if (esp_flash_read(NULL, &rec, SIM_ADDR, sizeof rec) != ESP_OK || memcmp(rec.magic, SIM_MAGIC, 6) != 0) return false;
    r->control = rec.control;
    r->status = rec.status;
    memcpy(r->time, rec.time, 7);
    int64_t s;
    if (yt_ds3231_decode(rec.time, &s)) {
        const int64_t ms = s * 1000 + (uptime_ms() - rec.uptime_ms);
        if (ms >= 0) yt_ds3231_encode(ms / 1000, r->time);
    }
    return true;
}

static bool io_write_time(const uint8_t time[7], const regs_t *prev)
{
    sim_rec_t rec = { .control = prev->control & ~YT_DS3231_CONTROL_EOSC,
                      .status = prev->status & ~YT_DS3231_STATUS_OSF,
                      .uptime_ms = uptime_ms() };
    memcpy(rec.magic, SIM_MAGIC, 6);
    memcpy(rec.time, time, 7);
    return esp_flash_erase_region(NULL, SIM_ADDR, 4096) == ESP_OK && esp_flash_write(NULL, &rec, SIM_ADDR, sizeof rec) == ESP_OK;
}

#else /* gerçek DS3231 */

static i2c_master_dev_handle_t s_dev;

static bool io_open(i2c_master_bus_handle_t bus)
{
    if (!bus) return false;
    const i2c_device_config_t dc = {
        .dev_addr_length = I2C_ADDR_BIT_LEN_7,
        .device_address = YT_DS3231_ADDR,
        .scl_speed_hz = 100000,
    };
    return i2c_master_bus_add_device(bus, &dc, &s_dev) == ESP_OK;
}

static bool io_read(regs_t *r)
{
    /* 0x00–0x0F tek okumada: zaman tutarlı (DS3231 okuma başında tamponlar), denetim ve durum dahil. */
    const uint8_t reg = YT_DS3231_REG_TIME;
    uint8_t buf[16];
    if (i2c_master_transmit_receive(s_dev, &reg, 1, buf, sizeof buf, I2C_TIMEOUT_MS) != ESP_OK) return false;
    memcpy(r->time, buf, 7);
    r->control = buf[YT_DS3231_REG_CONTROL];
    r->status = buf[YT_DS3231_REG_STATUS];
    return true;
}

static bool io_write_time(const uint8_t time[7], const regs_t *prev)
{
    uint8_t w[8] = { YT_DS3231_REG_TIME };
    memcpy(w + 1, time, 7);
    if (i2c_master_transmit(s_dev, w, sizeof w, I2C_TIMEOUT_MS) != ESP_OK) return false;
    /* EOSC = 0 (pilde de çalışsın), OSF temizlenir; diğer bitler (32 kHz, alarm) korunur. */
    const uint8_t cs[3] = { YT_DS3231_REG_CONTROL, (uint8_t)(prev->control & ~YT_DS3231_CONTROL_EOSC),
                            (uint8_t)(prev->status & ~YT_DS3231_STATUS_OSF) };
    return i2c_master_transmit(s_dev, cs, sizeof cs, I2C_TIMEOUT_MS) == ESP_OK;
}

#endif

/* ---------- karar ---------- */

static int64_t floor_s(void)
{
    return s_marks.floor_s > s_build_floor_s ? s_marks.floor_s : s_build_floor_s;
}

static void save_marks(void)
{
    if (yt_store_save_clock(&s_marks, sizeof s_marks) != ESP_OK) ESP_LOGE(TAG, "RTC işaretleri kaydedilemedi");
}

static void iso(int64_t ms, char out[32])
{
    if (!yt_api_format_iso8601(ms, out, 32)) strlcpy(out, "?", 32);
}

static void report(yt_fault_type_t type, bool has_drift, int64_t drift_ms, int64_t t)
{
    if (s_reported[type]) return; /* açılış başına tür başına bir kez */
    s_reported[type] = true;
    app_fault_report_clock(type, has_drift, drift_ms, t);
}

static void report_status(yt_rtc_status_t st, int64_t t)
{
    switch (st) {
    case YT_RTC_NO_DEVICE: report(YT_FAULT_RTC_NO_DEVICE, false, 0, t); break;
    case YT_RTC_LOST_POWER: report(YT_FAULT_RTC_LOST_POWER, false, 0, t); break;
    case YT_RTC_BAD_VALUE:
    case YT_RTC_IMPLAUSIBLE: report(YT_FAULT_RTC_INVALID, false, 0, t); break;
    default: break;
    }
}

static yt_rtc_status_t read_rtc(regs_t *r, int64_t *epoch_s)
{
    if (!io_read(r)) return YT_RTC_NO_DEVICE;
    return yt_rtc_assess(r->time, r->status, floor_s(), epoch_s);
}

void app_clock_init(i2c_master_bus_handle_t bus, int64_t t)
{
    const esp_app_desc_t *app = esp_app_get_description();
    s_build_floor_s = yt_rtc_build_floor_s(app->date, app->time);
    if (yt_store_load_clock(&s_marks, sizeof s_marks) != ESP_OK) memset(&s_marks, 0, sizeof s_marks);

    s_enabled = io_open(bus);
    if (!s_enabled) {
        ESP_LOGE(TAG, "RTC: I2C hattı yok — saat ağ gelene kadar güvenilmez");
        report(YT_FAULT_RTC_NO_DEVICE, false, 0, t);
        return;
    }
    regs_t r;
    int64_t s = 0;
    yt_rtc_status_t st = read_rtc(&r, &s);
    if (st != YT_RTC_OK) {
        ESP_LOGE(TAG, "RTC %s — saat ağ gelene kadar güvenilmez (çevrimdışı yetki ve zaman damgası yok)",
                 yt_rtc_status_text(st));
        report_status(st, t);
        return;
    }
    if (r.control & YT_DS3231_CONTROL_EOSC) {
        ESP_LOGW(TAG, "RTC'de EOSC açık: pilde osilatör durur — ağ saatiyle ilk ayarda kapatılacak");
    }
    yt_time_set_from_rtc(s * 1000 + 500); /* okunan saniye [S, S+1): ortası */
    char ts[32];
    iso(s * 1000, ts);
    ESP_LOGI(TAG, "saat RTC'den kuruldu: %s (ağ gelince doğrulanacak)", ts);
}

static void try_write(void)
{
    const int64_t now_ms = yt_time_now_ms();
    if (now_ms <= 0 || yt_time_source() != YT_TIME_NETWORK) {
        s_write_pending = false;
        return;
    }
    if (now_ms % 1000 >= WRITE_WINDOW_MS) return; /* saniye sınırını bekle: yazma anı = yeni saniyenin başı */
    s_write_pending = false;
    uint8_t regs[7];
    if (!yt_ds3231_encode(now_ms / 1000, regs) || !io_write_time(regs, &s_write_prev)) {
        ESP_LOGE(TAG, "RTC'ye yazılamadı — sonraki doğrulamada yeniden denenecek");
        s_next_check_ms = 0;
        return;
    }
    s_marks.set_s = now_ms / 1000;
    if (s_marks.set_s > s_marks.floor_s) s_marks.floor_s = s_marks.set_s;
    save_marks();
    char ts[32];
    iso(now_ms, ts);
    if (s_write_drift_known) {
        ESP_LOGI(TAG, "RTC ağ saatiyle ayarlandı: %s (önceki fark %+lld ms)", ts, (long long)s_write_drift_ms);
    } else {
        ESP_LOGI(TAG, "RTC ağ saatiyle ayarlandı: %s", ts);
    }
}

void app_clock_update(int64_t t)
{
    if (!s_enabled) return;
    if (s_write_pending) {
        try_write();
        return;
    }
    if (yt_time_source() != YT_TIME_NETWORK) return;
    const uint32_t seq = yt_time_network_seq();
    if (seq == s_seen_seq || t < s_next_check_ms) return;
    s_seen_seq = seq;
    s_next_check_ms = t + CHECK_EVERY_MS;

    const int64_t net_ms = yt_time_now_ms();
    if (net_ms / 1000 - s_marks.floor_s >= FLOOR_EVERY_S) {
        s_marks.floor_s = net_ms / 1000;
        save_marks();
    }
    regs_t r;
    int64_t rtc_s = 0;
    const yt_rtc_status_t st = read_rtc(&r, &rtc_s);
    if (st != YT_RTC_OK) report_status(st, t);
    const yt_rtc_sync_t d = yt_rtc_on_network_time(st, rtc_s * 1000 + 500, net_ms, s_marks.set_s);
    if (d.drift_fault) {
        const int64_t since = net_ms / 1000 - s_marks.set_s;
        ESP_LOGE(TAG, "RTC KAYMASI: ağ saatinden %+lld ms (izin %lld ms, son ayardan %lld sn) — RTC arızalı olabilir",
                 (long long)d.drift_ms, (long long)yt_rtc_drift_allowance_ms(since), (long long)since);
        report(YT_FAULT_RTC_DRIFT, true, d.drift_ms, t);
    }
    if (d.write) {
        s_write_pending = true;
        s_write_prev = st == YT_RTC_NO_DEVICE ? (regs_t){ 0 } : r;
        s_write_drift_known = st == YT_RTC_OK;
        s_write_drift_ms = d.drift_ms;
    }
}

#else /* !CONFIG_YT_RTC_ENABLE */

void app_clock_init(i2c_master_bus_handle_t bus, int64_t t)
{
    (void)bus;
    (void)t;
    ESP_LOGW(TAG, "harici RTC yapılandırılmamış — güç kesintisinden sonra saat ağ gelene kadar güvenilmez");
}

void app_clock_update(int64_t t)
{
    (void)t;
}

#endif
