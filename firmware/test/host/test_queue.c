#include <stdlib.h>

#include "yt_api.h"
#include "yt_lists.h"
#include "yt_queue.h"
#include "yt_test.h"

/* ---- simüle NOR flash: yazma yalnızca 1→0, silme sektörü 0xFF; güç kesintisi enjeksiyonu ---- */
#define SECTOR 4096
#define SECTORS 8

typedef struct {
    uint8_t mem[SECTOR * SECTORS];
    long cut_after;   /* >= 0: bir sonraki yazma bu kadar bayttan sonra "güç kesilir" */
    int erases;
} sim_t;

static int sim_read(void *c, size_t off, void *buf, size_t len)
{
    sim_t *s = c;
    if (off + len > sizeof s->mem) return -1;
    memcpy(buf, s->mem + off, len);
    return 0;
}

static int sim_write(void *c, size_t off, const void *buf, size_t len)
{
    sim_t *s = c;
    if (off + len > sizeof s->mem) return -1;
    size_t n = len;
    if (s->cut_after >= 0) {
        n = (size_t)s->cut_after < len ? (size_t)s->cut_after : len;
        s->cut_after = -1;
    }
    const uint8_t *b = buf;
    for (size_t i = 0; i < n; i++) s->mem[off + i] &= b[i]; /* NOR */
    return 0;
}

static int sim_erase(void *c, size_t sector)
{
    sim_t *s = c;
    memset(s->mem + sector * SECTOR, 0xFF, SECTOR);
    s->erases++;
    return 0;
}

static yt_qrec_t rec(const char *plate, double liters, int64_t ts)
{
    yt_qrec_t r;
    memset(&r, 0, sizeof r);
    r.device_ts_ms = ts;
    r.liters = liters;
    r.start_totalizer = 1000.0;
    r.end_totalizer = 1000.0 + liters;
    r.flow_rate_lpm = 48.5f;
    r.flags = YT_QREC_OFFLINE_AUTHORIZED;
    snprintf(r.card, sizeof r.card, "04A1B2C3D4E5F6");
    snprintf(r.plate, sizeof r.plate, "%s", plate);
    snprintf(r.driver, sizeof r.driver, "Ahmet Yılmaz");
    snprintf(r.site, sizeof r.site, "Gebze Ana Şantiye");
    snprintf(r.tank, sizeof r.tank, "Gebze Ana Tank (T-1)");
    return r;
}

void test_queue(void)
{
    static sim_t sim;
    memset(sim.mem, 0xFF, sizeof sim.mem);
    sim.cut_after = -1;
    yt_flash_t fl = { &sim, SECTOR, SECTORS, sim_read, sim_write, sim_erase };
    const int64_t now = 1795698636000LL;  /* 2026-11-26T13:10:36Z = İstanbul 16:10 */
    yt_queue_t q;

    /* --- boş bölüm; sıra NVS tabanından devam eder --- */
    CHECK(yt_queue_init(&q, &fl, 41) == 0);
    CHECK(q.pending == 0 && q.next_seq == 42);
    CHECK(yt_queue_capacity(&q) == (SECTORS - 1) * (SECTOR / YT_QUEUE_RECORD_SIZE));

    /* --- ekle / oku: alanlar (Türkçe UTF-8 dahil) birebir --- */
    yt_qrec_t a = rec("34 CTP 82", 30.25, now), b = rec("34 BKT 19", 12.5, now), c = rec("34 CTP 82", 7.0, now);
    CHECK(yt_queue_push(&q, &a) == 0 && a.seq == 42);
    CHECK(yt_queue_push(&q, &b) == 0 && b.seq == 43);
    CHECK(yt_queue_push(&q, &c) == 0 && c.seq == 44);
    CHECK(q.pending == 3);
    yt_qrec_t out[8];
    CHECK(yt_queue_peek(&q, out, 8) == 3);
    CHECK(out[0].seq == 42 && out[1].seq == 43 && out[2].seq == 44);
    CHECK_STR(out[0].plate, "34 CTP 82");
    CHECK_STR(out[0].site, "Gebze Ana Şantiye");
    CHECK_STR(out[0].driver, "Ahmet Yılmaz");
    CHECK_NEAR(out[0].liters, 30.25, 0);
    CHECK_NEAR(out[0].end_totalizer, 1030.25, 0);
    CHECK_NEAR(out[0].flow_rate_lpm, 48.5, 1e-6);
    CHECK(out[0].device_ts_ms == now);
    CHECK(yt_queue_peek(&q, out, 2) == 2 && out[0].seq == 42 && out[1].seq == 43);   /* en eskiler önce */

    /* --- sunucu yanıtı: ulaştı / park --- */
    CHECK(yt_queue_mark(&q, 42, YT_QSTATE_SYNCED) == 0);
    CHECK(yt_queue_mark(&q, 43, YT_QSTATE_PARKED) == 0);
    CHECK(yt_queue_mark(&q, 999, YT_QSTATE_SYNCED) == -1);
    CHECK(q.pending == 1 && q.parked == 1);
    CHECK(yt_queue_peek(&q, out, 8) == 1 && out[0].seq == 44);

    /* --- yeniden başlatma: durum flash'tan kurulur --- */
    CHECK(yt_queue_init(&q, &fl, 0) == 0);
    CHECK(q.pending == 1 && q.parked == 1 && q.next_seq == 45);

    /* --- günlük alım sayısı (İstanbul günü, yalnızca çevrimdışı yetkili) --- */
    CHECK(yt_queue_count_today(&q, "34 CTP 82", now) == 2);       /* gönderilmiş olan da sayılır */
    CHECK(yt_queue_count_today(&q, "34 CTP 82", now + 86400000LL) == 0);
    yt_qrec_t online = rec("34 CTP 82", 1.0, now);
    online.flags = 0;
    CHECK(yt_queue_push(&q, &online) == 0);
    CHECK(yt_queue_count_today(&q, "34 CTP 82", now) == 2);
    /* İstanbul gece yarısı = 21:00 UTC: 20:59 ve 21:01 UTC farklı günler. */
    yt_qrec_t late = rec("06 ABC 01", 5, 1795726740000LL);   /* 2026-11-26T20:59Z → İst. 23:59 */
    CHECK(yt_queue_push(&q, &late) == 0);
    CHECK(yt_queue_count_today(&q, "06 ABC 01", 1795726860000LL) == 0);  /* 21:01Z → İst. ertesi gün */
    CHECK(yt_queue_count_today(&q, "06 ABC 01", 1795726800000LL - 1000) == 1);

    /* --- güç kesintisi: kayıt yazılırken kesilir → yırtık, diğerleri sağlam --- */
    uint32_t before_seq = q.next_seq;
    sim.cut_after = 100;
    yt_qrec_t torn = rec("34 TRN 01", 99, now);
    CHECK(yt_queue_push(&q, &torn) == 0);   /* cihaz bunu bilemez; güç gitti */
    CHECK(yt_queue_init(&q, &fl, before_seq - 1) == 0);   /* NVS'e yazılamadı: taban eski */
    CHECK(q.torn == 1);
    CHECK(q.next_seq == before_seq);        /* sunucu o sırayı hiç görmedi: yeniden kullanılabilir */
    size_t pend = q.pending;
    yt_qrec_t after = rec("34 AFT 01", 3, now);
    CHECK(yt_queue_push(&q, &after) == 0);  /* yırtık yuva atlanır */
    CHECK(q.pending == pend + 1);
    CHECK(yt_queue_init(&q, &fl, 0) == 0 && q.pending == pend + 1);

    /* Tek bit bozulması → kayıt okunmaz (hatalı veri sunucuya gitmez). */
    static sim_t copy;
    copy = sim;
    yt_flash_t fl2 = { &copy, SECTOR, SECTORS, sim_read, sim_write, sim_erase };
    copy.mem[YT_QUEUE_RECORD_SIZE * 2 + 20] ^= 0x04;  /* 44 numaralı kaydın litresi */
    yt_queue_t q2;
    CHECK(yt_queue_init(&q2, &fl2, 0) == 0);
    CHECK(q2.torn == q.torn + 1);
    CHECK(yt_queue_peek(&q2, out, 8) >= 1 && out[0].seq != 44);

    /* --- doluluk: gönderilmemiş kayıtların üzerine ASLA yazılmaz --- */
    memset(sim.mem, 0xFF, sizeof sim.mem);
    CHECK(yt_queue_init(&q, &fl, 0) == 0);
    int pushed = 0, warn_at = -1;
    for (int i = 0; i < 1000; i++) {
        yt_qrec_t r = rec("34 FUL 01", 1, now);
        if (yt_queue_push(&q, &r) != 0) break;
        pushed++;
        if (warn_at < 0 && yt_queue_fill_percent(&q) >= YT_QUEUE_WARN_PERCENT) warn_at = pushed;
    }
    CHECK(pushed == SECTORS * (SECTOR / YT_QUEUE_RECORD_SIZE));   /* tüm yuvalar, sonra RED */
    CHECK(q.full);
    CHECK(warn_at > 0 && warn_at < pushed);                        /* %90 uyarısı dolmadan önce */
    yt_qrec_t extra = rec("34 FUL 01", 1, now);
    CHECK(yt_queue_push(&q, &extra) == -1);
    CHECK(yt_queue_peek(&q, out, 1) == 1 && out[0].seq == 1);      /* en eski hâlâ yerinde */

    /* İlk sektördeki kayıtlar gönderilince o sektör silinip yeniden kullanılır. */
    for (uint32_t s = 1; s <= SECTOR / YT_QUEUE_RECORD_SIZE; s++) CHECK(yt_queue_mark(&q, s, YT_QSTATE_SYNCED) == 0);
    int erases = sim.erases;
    CHECK(yt_queue_push(&q, &extra) == 0);
    CHECK(sim.erases == erases + 1);
    CHECK(extra.seq == (uint32_t)pushed + 1);                       /* sıra geri gitmez */
    CHECK(yt_queue_init(&q, &fl, 0) == 0 && q.next_seq == (uint32_t)pushed + 2);

    /* Park edilmiş kayıt da korunur (mutabakat): sektör silinmez. */
    memset(sim.mem, 0xFF, sizeof sim.mem);
    CHECK(yt_queue_init(&q, &fl, 0) == 0);
    for (int i = 0; i < SECTORS * (SECTOR / YT_QUEUE_RECORD_SIZE); i++) {
        yt_qrec_t r = rec("34 PRK 01", 1, now);
        yt_queue_push(&q, &r);
        yt_queue_mark(&q, r.seq, r.seq == 1 ? YT_QSTATE_PARKED : YT_QSTATE_SYNCED);
    }
    yt_qrec_t more = rec("34 PRK 01", 1, now);
    CHECK(yt_queue_push(&q, &more) == -1);   /* 0. sektörde park kaydı var */

    /* En uzun şantiye adı (56 bayt UTF-8) kesilmeden gidip gelir. Daha uzun adları kayda
     * kopyalarken uygulama strlcpy dönüşüyle yakalar ve çevrimdışı ikmali reddeder. */
    yt_qrec_t big = rec("34 BIG 01", 1, now);
    memset(big.site, 'X', sizeof big.site - 1);
    big.site[sizeof big.site - 1] = '\0';
    memset(sim.mem, 0xFF, sizeof sim.mem);
    CHECK(yt_queue_init(&q, &fl, 0) == 0);
    CHECK(yt_queue_push(&q, &big) == 0);
    CHECK(yt_queue_peek(&q, out, 1) == 1 && strlen(out[0].site) == sizeof big.site - 1);
}

void test_sync(void)
{
    char ts[32];
    CHECK(yt_api_format_iso8601(1795698636123LL, ts, sizeof ts) == 24);
    CHECK_STR(ts, "2026-11-26T13:10:36.123Z");
    CHECK(yt_api_parse_iso8601(ts) == 1795698636123LL);
    CHECK(yt_api_format_iso8601(951782400000LL, ts, sizeof ts) > 0);   /* artık gün */
    CHECK_STR(ts, "2000-02-29T00:00:00.000Z");
    CHECK(yt_api_format_iso8601(0, ts, sizeof ts) == 0);

    yt_qrec_t r[2];
    r[0] = rec("34 CTP 82", 30.25, 1795698636123LL);
    r[0].seq = 7;
    r[1] = rec("34 BKT 19", 12.5, 1795698700000LL);
    r[1].seq = 8;
    r[1].flow_rate_lpm = 0;
    r[1].driver[0] = '\0';
    char body[YT_SYNC_BODY_MAX];
    size_t n = yt_api_body_sync_batch(body, sizeof body, r, 2);
    CHECK(n > 0);
    CHECK_STR(body,
        "{\"records\":[{\"localSequenceId\":7,\"deviceTimestamp\":\"2026-11-26T13:10:36.123Z\","
        "\"siteName\":\"Gebze Ana Şantiye\",\"vehiclePlate\":\"34 CTP 82\",\"tankName\":\"Gebze Ana Tank (T-1)\","
        "\"amountLiters\":30.250,\"driverName\":\"Ahmet Yılmaz\",\"flowRateLpm\":48.5},"
        "{\"localSequenceId\":8,\"deviceTimestamp\":\"2026-11-26T13:11:40.000Z\",\"siteName\":\"Gebze Ana Şantiye\","
        "\"vehiclePlate\":\"34 BKT 19\",\"tankName\":\"Gebze Ana Tank (T-1)\",\"amountLiters\":12.500}]}");
    CHECK(yt_api_body_sync_batch(body, 100, r, 2) == 0);         /* sığmadı */
    r[1].site[0] = '\0';
    CHECK(yt_api_body_sync_batch(body, sizeof body, r, 2) == 0); /* şantiye adı zorunlu */

    /* Rehber §7'deki örnek yanıt */
    yt_sync_result_t res[8];
    size_t m = 0;
    CHECK(yt_api_parse_sync_batch(200,
        "{\"success\":true,\"summary\":{\"totalReceived\":3,\"accepted\":2,\"duplicateSkipped\":1,\"failed\":0},"
        "\"results\":[{\"localSequenceId\":1,\"status\":\"ACCEPTED\",\"transactionId\":\"tx-1\"},"
        "{\"localSequenceId\":2,\"status\":\"DUPLICATE_SKIPPED\",\"transactionId\":\"tx-2\"},"
        "{\"localSequenceId\":3,\"status\":\"ERROR\",\"error\":\"NEGATIVE_STOCK_DETECTED\"},"
        "{\"localSequenceId\":4,\"status\":\"WHAT\"}]}", res, 8, &m) == YT_API_OK);
    CHECK(m == 3);
    CHECK(res[0].seq == 1 && res[0].state == YT_QSTATE_SYNCED);
    CHECK(res[1].seq == 2 && res[1].state == YT_QSTATE_SYNCED);
    CHECK(res[2].seq == 3 && res[2].state == YT_QSTATE_PARKED);
    CHECK_STR(res[2].error, "NEGATIVE_STOCK_DETECTED");
    CHECK(yt_api_parse_sync_batch(400, "{\"success\":false}", res, 8, &m) == YT_API_REJECTED && m == 0);
    CHECK(yt_api_parse_sync_batch(-1, NULL, res, 8, &m) == YT_API_RETRY);
    CHECK(yt_api_parse_sync_batch(503, NULL, res, 8, &m) == YT_API_RETRY);
    CHECK(yt_api_parse_sync_batch(401, "{\"error\":\"INVALID_HARDWARE_SIGNATURE\"}", res, 8, &m) == YT_API_RETRY);
}

void test_lists(void)
{
    static sim_t sim;
    memset(sim.mem, 0xFF, sizeof sim.mem);
    sim.cut_after = -1;
    yt_flash_t fl = { &sim, SECTOR, SECTORS, sim_read, sim_write, sim_erase };
    const size_t SLOT = 4 * SECTOR, A = 0, B = SLOT;
    yt_lists_writer_t w;
    yt_lists_info_t info;
    char plate[YT_LISTS_PLATE_MAX], driver[YT_LISTS_DRIVER_MAX];

    /* --- yaz (sunucu sırasıyla), aç, ara --- */
    CHECK(yt_lists_begin(&w, &fl, A, SLOT) == 0);
    CHECK(yt_lists_add_entry(&w, "04A1B2C3D4E5F6", "34 CTP 82", "Ahmet Yılmaz") == 0);
    CHECK(yt_lists_add_entry(&w, "922E5832", "34 BKT 19", "Mehmet Demir") == 0);
    CHECK(yt_lists_add_entry(&w, "CARD-881204", "41 KCL 05", "İbrahim Çelik") == 0);
    CHECK(yt_lists_add_denied(&w, "11223344") == 0);
    CHECK(yt_lists_add_denied(&w, "922E5832") == 0);   /* hem listede hem kara listede */
    CHECK(yt_lists_add_entry(&w, "FFFF0000", "X", "") != 0); /* denylist'ten sonra whitelist yok */
    CHECK(yt_lists_begin(&w, &fl, A, SLOT) == 0);      /* baştan, hatasız */
    CHECK(yt_lists_add_entry(&w, "04A1B2C3D4E5F6", "34 CTP 82", "Ahmet Yılmaz") == 0);
    CHECK(yt_lists_add_entry(&w, "922E5832", "34 BKT 19", "Mehmet Demir") == 0);
    CHECK(yt_lists_add_entry(&w, "CARD-881204", "41 KCL 05", "İbrahim Çelik") == 0);
    CHECK(yt_lists_add_denied(&w, "11223344") == 0);
    CHECK(yt_lists_add_denied(&w, "922E5832") == 0);
    CHECK(!yt_lists_open(&fl, A, SLOT, &info));        /* başlık yazılmadan geçersiz */
    CHECK(yt_lists_commit(&w, 1, 1795698636, "800aacce8489dde7", "Gebze Ana Şantiye") == 0);
    CHECK(yt_lists_open(&fl, A, SLOT, &info));
    CHECK(info.generation == 1 && info.wl_count == 3 && info.dl_count == 2 && info.synced_at_s == 1795698636);
    CHECK_STR(info.version, "800aacce8489dde7");
    CHECK_STR(info.site, "Gebze Ana Şantiye");
    CHECK(yt_lists_find(&fl, A, &info, "CARD-881204", plate, driver) == 1);
    CHECK_STR(plate, "41 KCL 05");
    CHECK_STR(driver, "İbrahim Çelik");
    CHECK(yt_lists_find(&fl, A, &info, "04A1B2C3D4E5F6", plate, NULL) == 1);
    CHECK_STR(plate, "34 CTP 82");
    CHECK(yt_lists_find(&fl, A, &info, "DEADBEEF", plate, driver) == 0);
    CHECK(yt_lists_find(&fl, A, &info, "", plate, driver) == 0);
    CHECK(yt_lists_is_denied(&fl, A, &info, "922E5832"));
    CHECK(yt_lists_is_denied(&fl, A, &info, "11223344"));
    CHECK(!yt_lists_is_denied(&fl, A, &info, "04A1B2C3D4E5F6"));

    /* --- sunucu sırası bozuksa (tekrar / geri) yazım reddedilir --- */
    CHECK(yt_lists_begin(&w, &fl, B, SLOT) == 0);
    CHECK(yt_lists_add_entry(&w, "B", "34 A 1", "") == 0);
    CHECK(yt_lists_add_entry(&w, "A", "34 A 2", "") == -3);
    CHECK(yt_lists_commit(&w, 2, 1, "v", "s") == -3);   /* hatalı görüntü etkinleşemez */

    /* --- yenileme yarıda kesilirse (başlık yarım) eski liste geçerli kalır --- */
    CHECK(yt_lists_begin(&w, &fl, B, SLOT) == 0);
    CHECK(yt_lists_add_entry(&w, "AAAA0001", "06 YEN 01", "") == 0);
    sim.cut_after = 40;
    CHECK(yt_lists_commit(&w, 2, 1795700000, "yeni", "Gebze Ana Şantiye") == 0);
    CHECK(!yt_lists_open(&fl, B, SLOT, &info));
    CHECK(yt_lists_open(&fl, A, SLOT, &info) && info.generation == 1);
    /* Gövdede tek bit bozulursa da geçersiz. */
    CHECK(yt_lists_begin(&w, &fl, B, SLOT) == 0);
    CHECK(yt_lists_add_entry(&w, "AAAA0001", "06 YEN 01", "") == 0);
    CHECK(yt_lists_commit(&w, 2, 1795700000, "yeni", "Gebze Ana Şantiye") == 0);
    CHECK(yt_lists_open(&fl, B, SLOT, &info) && info.generation == 2);
    sim.mem[B + YT_LISTS_HEADER_SIZE + YT_LISTS_UID_MAX + 1] &= 0x0F;  /* plakanın 2. harfi */
    CHECK(!yt_lists_open(&fl, B, SLOT, &info));

    /* --- kapasite: sığmayan liste etkinleşmez --- */
    CHECK(yt_lists_begin(&w, &fl, B, SECTOR) == 0);
    char uid[16];
    int ok = 0;
    for (int i = 0; i < 100; i++) {
        snprintf(uid, sizeof uid, "U%05d", i);
        if (yt_lists_add_entry(&w, uid, "34 A 1", "") != 0) break;
        ok++;
    }
    CHECK(ok == (SECTOR - YT_LISTS_HEADER_SIZE) / YT_LISTS_ENTRY_SIZE);
    CHECK(yt_lists_commit(&w, 3, 1, "v", "s") == -1);

    /* --- UTF-8: uzun sürücü adı harf ortasından bölünmez --- */
    char d[8];
    yt_utf8_copy(d, sizeof d, "ÇŞĞÜÖİ");          /* her biri 2 bayt: 7 baytlık yere 3 harf */
    CHECK_STR(d, "ÇŞĞ");
    yt_utf8_copy(d, sizeof d, "abc");
    CHECK_STR(d, "abc");
}

typedef struct {
    int n;
    char uids[8][21];
    char plates[8][17];
    char drivers[8][64];
} collect_t;

static void collect_wl(void *ctx, const char *uid, const char *plate, const char *driver)
{
    collect_t *c = ctx;
    if (c->n >= 8) return;
    snprintf(c->uids[c->n], 21, "%s", uid);
    snprintf(c->plates[c->n], 17, "%s", plate);
    snprintf(c->drivers[c->n], 64, "%s", driver);
    c->n++;
}

static void collect_uid(void *ctx, const char *uid)
{
    collect_wl(ctx, uid, "", "");
}

void test_list_api(void)
{
    /* Politika — sunucunun GERÇEK cihaz yanıtı (rehber §8). */
    yt_failopen_policy_t p;
    CHECK(yt_api_parse_failopen_policy(200,
        "{\"success\":true,\"data\":{\"id\":\"system-default\",\"offlineDispenseAllowed\":true,\"failClose\":false,"
        "\"maxLitersPerVehicle\":200,\"maxDailyDispensesPerVehicle\":1,\"whitelistFreshnessHours\":24}}", &p) == YT_API_OK);
    CHECK(p.received && p.offline_dispense_allowed && !p.fail_close);
    CHECK_NEAR(p.max_liters_per_vehicle, 200, 0);
    CHECK(p.max_daily_dispenses_per_vehicle == 1 && p.whitelist_freshness_hours == 24);
    /* Eski (ham DB satırı) biçim alınmamış sayılır — çevrimdışı ikmal kapalı kalır. */
    CHECK(yt_api_parse_failopen_policy(200,
        "{\"success\":true,\"data\":{\"offline_dispense_allowed\":true,\"max_liters_per_vehicle\":\"200\"}}", &p) ==
          YT_API_REJECTED);
    CHECK(!p.received);
    CHECK(yt_api_parse_failopen_policy(-1, NULL, &p) == YT_API_RETRY && !p.received);

    /* Whitelist sayfası */
    collect_t c = { 0 };
    yt_api_wl_page_t pg;
    CHECK(yt_api_parse_whitelist_page(200,
        "{\"success\":true,\"data\":{\"version\":\"800aacce8489dde7\",\"generatedAt\":\"2026-11-27T12:50:17.132Z\","
        "\"siteName\":\"Gebze Ana Şantiye\",\"totalCount\":3,\"entries\":["
        "{\"cardUid\":\"04A1B2C3D4E5F6\",\"vehiclePlate\":\"34 CTP 82\",\"driverName\":\"Ahmet Yılmaz\"},"
        "{\"cardUid\":\"\",\"vehiclePlate\":\"X\"},"
        "{\"cardUid\":\"CARD-881204\",\"vehiclePlate\":\"41 KCL 05\",\"driverName\":\"Ibrahim Çelik\"}],"
        "\"nextCursor\":\"CARD-881204\"}}", &pg, collect_wl, &c) == YT_API_OK);
    CHECK(pg.count == 2 && c.n == 2 && pg.total == 3);
    CHECK_STR(pg.version, "800aacce8489dde7");
    CHECK_STR(pg.site, "Gebze Ana Şantiye");
    CHECK_STR(pg.next_cursor, "CARD-881204");
    CHECK_STR(c.uids[1], "CARD-881204");
    CHECK_STR(c.plates[0], "34 CTP 82");
    CHECK_STR(c.drivers[0], "Ahmet Yılmaz");
    c.n = 0;
    CHECK(yt_api_parse_whitelist_page(200,
        "{\"success\":true,\"data\":{\"version\":\"v\",\"siteName\":\"S\",\"totalCount\":0,\"entries\":[],"
        "\"nextCursor\":null}}", &pg, collect_wl, &c) == YT_API_OK);
    CHECK(pg.next_cursor[0] == '\0' && pg.count == 0);       /* son sayfa */
    CHECK(yt_api_parse_whitelist_page(200, "{\"success\":true,\"data\":{\"version\":\"v\",\"entr", &pg, NULL, NULL) ==
          YT_API_REJECTED);                                     /* kesik yanıt */
    CHECK(yt_api_parse_whitelist_page(503, NULL, &pg, NULL, NULL) == YT_API_RETRY);

    /* Denylist */
    char ver[17];
    int n = 0;
    c.n = 0;
    CHECK(yt_api_parse_denylist(200,
        "{\"success\":true,\"data\":{\"version\":\"abc123\",\"deniedCardUids\":[\"922E5832\",\"\",\"11223344\"]}}",
        ver, sizeof ver, collect_uid, &c, &n) == YT_API_OK);
    CHECK(n == 2 && c.n == 2);
    CHECK_STR(ver, "abc123");
    CHECK_STR(c.uids[0], "922E5832");
    CHECK(yt_api_parse_denylist(200, "{\"success\":true,\"data\":{\"version\":\"empty\",\"deniedCardUids\":[]}}", ver,
                                sizeof ver, collect_uid, &c, &n) == YT_API_OK && n == 0);
    CHECK(yt_api_parse_denylist(200, "{\"success\":true,\"data\":{\"deniedCardUids\":[\"A", ver, sizeof ver, NULL, NULL,
                                &n) == YT_API_REJECTED);
}
