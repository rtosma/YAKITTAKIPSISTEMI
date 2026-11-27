#include "yt_lists.h"

#include <string.h>

#include "yt_persist.h" /* yt_crc32_update */

#define MAGIC 0x314C5459u /* "YTL1" */
#define OFF_BODY_CRC 120
#define OFF_HDR_CRC 124

static void put_u32(uint8_t *p, uint32_t v)
{
    for (int i = 0; i < 4; i++) p[i] = (uint8_t)(v >> (8 * i));
}

static uint32_t get_u32(const uint8_t *p)
{
    return (uint32_t)p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}

void yt_utf8_copy(char *dst, size_t cap, const char *src)
{
    if (!dst || cap == 0) return;
    size_t n = src ? strlen(src) : 0;
    if (n >= cap) {
        n = cap - 1;
        /* Çok baytlı bir karakterin ortasında kesme: devam baytlarından (10xxxxxx) geri çekil. */
        while (n > 0 && ((unsigned char)src[n] & 0xC0) == 0x80) n--;
    }
    if (n) memcpy(dst, src, n);
    dst[n] = '\0';
}

static int fail(yt_lists_writer_t *w, int e)
{
    if (!w->error) w->error = e;
    return w->error;
}

int yt_lists_begin(yt_lists_writer_t *w, const yt_flash_t *fl, size_t base, size_t cap)
{
    memset(w, 0, sizeof *w);
    w->fl = fl;
    w->base = base;
    w->cap = cap;
    w->wl_off = base + YT_LISTS_HEADER_SIZE;
    w->body_crc = 0xFFFFFFFFu;
    if (cap < YT_LISTS_HEADER_SIZE || base % fl->sector_size || cap % fl->sector_size) return fail(w, -4);
    for (size_t s = base / fl->sector_size; s < (base + cap) / fl->sector_size; s++) {
        if (fl->erase_sector(fl->ctx, s) != 0) return fail(w, -2);
    }
    return 0;
}

static int write_body(yt_lists_writer_t *w, size_t off, const uint8_t *buf, size_t len)
{
    if (off + len > w->base + w->cap) return fail(w, -1);
    if (w->fl->write(w->fl->ctx, off, buf, len) != 0) return fail(w, -2);
    w->body_crc = yt_crc32_update(w->body_crc, buf, len);
    return 0;
}

static bool uid_ok(const char *uid)
{
    size_t n = uid ? strlen(uid) : 0;
    return n > 0 && n < YT_LISTS_UID_MAX;
}

int yt_lists_add_entry(yt_lists_writer_t *w, const char *uid, const char *plate, const char *driver)
{
    if (w->error) return w->error;
    if (w->denied_phase || !uid_ok(uid) || !plate || strlen(plate) >= YT_LISTS_PLATE_MAX) return fail(w, -4);
    if (w->wl_count && strcmp(uid, w->last) <= 0) return fail(w, -3); /* sunucu sırası bozuk / tekrar */
    uint8_t rec[YT_LISTS_ENTRY_SIZE];
    memset(rec, 0, sizeof rec);
    memcpy(rec, uid, strlen(uid));
    memcpy(rec + YT_LISTS_UID_MAX, plate, strlen(plate));
    yt_utf8_copy((char *)rec + YT_LISTS_UID_MAX + YT_LISTS_PLATE_MAX, YT_LISTS_DRIVER_MAX, driver ? driver : "");
    int e = write_body(w, w->wl_off + (size_t)w->wl_count * YT_LISTS_ENTRY_SIZE, rec, sizeof rec);
    if (e) return e;
    w->wl_count++;
    strcpy(w->last, uid);
    return 0;
}

int yt_lists_add_denied(yt_lists_writer_t *w, const char *uid)
{
    if (w->error) return w->error;
    if (!uid_ok(uid)) return fail(w, -4);
    if (!w->denied_phase) {
        w->denied_phase = true;
        w->last[0] = '\0';
    }
    if (w->dl_count && strcmp(uid, w->last) <= 0) return fail(w, -3);
    uint8_t rec[YT_LISTS_DENIED_SIZE];
    memset(rec, 0, sizeof rec);
    memcpy(rec, uid, strlen(uid));
    size_t off = w->wl_off + (size_t)w->wl_count * YT_LISTS_ENTRY_SIZE + (size_t)w->dl_count * YT_LISTS_DENIED_SIZE;
    int e = write_body(w, off, rec, sizeof rec);
    if (e) return e;
    w->dl_count++;
    strcpy(w->last, uid);
    return 0;
}

int yt_lists_commit(yt_lists_writer_t *w, uint32_t generation, int64_t synced_at_s, const char *version,
                    const char *site)
{
    if (w->error) return w->error;
    if (!version || strlen(version) >= YT_LISTS_VERSION_MAX || !site || strlen(site) >= YT_LISTS_SITE_MAX) {
        return fail(w, -4);
    }
    uint8_t h[YT_LISTS_HEADER_SIZE];
    memset(h, 0xFF, sizeof h);
    put_u32(h + 0, MAGIC);
    put_u32(h + 4, generation);
    put_u32(h + 8, w->wl_count);
    put_u32(h + 12, w->dl_count);
    put_u32(h + 16, (uint32_t)(uint64_t)synced_at_s);
    put_u32(h + 20, (uint32_t)((uint64_t)synced_at_s >> 32));
    memset(h + 24, 0, YT_LISTS_VERSION_MAX + YT_LISTS_SITE_MAX);
    memcpy(h + 24, version, strlen(version));
    memcpy(h + 24 + YT_LISTS_VERSION_MAX, site, strlen(site));
    put_u32(h + OFF_BODY_CRC, ~w->body_crc);
    put_u32(h + OFF_HDR_CRC, yt_crc32(h, OFF_HDR_CRC));
    if (w->fl->write(w->fl->ctx, w->base, h, sizeof h) != 0) return fail(w, -2);
    return 0;
}

bool yt_lists_open(const yt_flash_t *fl, size_t base, size_t cap, yt_lists_info_t *info)
{
    uint8_t h[YT_LISTS_HEADER_SIZE];
    memset(info, 0, sizeof *info);
    if (fl->read(fl->ctx, base, h, sizeof h) != 0) return false;
    if (get_u32(h) != MAGIC || yt_crc32(h, OFF_HDR_CRC) != get_u32(h + OFF_HDR_CRC)) return false;
    info->generation = get_u32(h + 4);
    info->wl_count = get_u32(h + 8);
    info->dl_count = get_u32(h + 12);
    info->synced_at_s = (int64_t)((uint64_t)get_u32(h + 16) | (uint64_t)get_u32(h + 20) << 32);
    memcpy(info->version, h + 24, YT_LISTS_VERSION_MAX);
    info->version[YT_LISTS_VERSION_MAX - 1] = '\0';
    memcpy(info->site, h + 24 + YT_LISTS_VERSION_MAX, YT_LISTS_SITE_MAX);
    info->site[YT_LISTS_SITE_MAX - 1] = '\0';

    size_t body = (size_t)info->wl_count * YT_LISTS_ENTRY_SIZE + (size_t)info->dl_count * YT_LISTS_DENIED_SIZE;
    if (YT_LISTS_HEADER_SIZE + body > cap) return false;
    uint32_t c = 0xFFFFFFFFu;
    uint8_t buf[256];
    for (size_t off = 0; off < body; off += sizeof buf) {
        size_t n = body - off < sizeof buf ? body - off : sizeof buf;
        if (fl->read(fl->ctx, base + YT_LISTS_HEADER_SIZE + off, buf, n) != 0) return false;
        c = yt_crc32_update(c, buf, n);
    }
    return ~c == get_u32(h + OFF_BODY_CRC);
}

/* [lo, hi) aralığında sabit boyutlu, uid'e göre sıralı kayıtlarda ikili arama. */
static long bsearch_flash(const yt_flash_t *fl, size_t start, size_t stride, uint32_t count, const char *uid, int *err)
{
    long lo = 0, hi = (long)count - 1;
    char key[YT_LISTS_UID_MAX];
    *err = 0;
    while (lo <= hi) {
        long mid = lo + (hi - lo) / 2;
        if (fl->read(fl->ctx, start + (size_t)mid * stride, key, sizeof key) != 0) {
            *err = 1;
            return -1;
        }
        key[sizeof key - 1] = '\0';
        int c = strcmp(uid, key);
        if (c == 0) return mid;
        if (c < 0) hi = mid - 1;
        else lo = mid + 1;
    }
    return -1;
}

int yt_lists_find(const yt_flash_t *fl, size_t base, const yt_lists_info_t *info, const char *uid, char *plate,
                  char *driver)
{
    if (!uid_ok(uid)) return 0;
    int err;
    size_t start = base + YT_LISTS_HEADER_SIZE;
    long i = bsearch_flash(fl, start, YT_LISTS_ENTRY_SIZE, info->wl_count, uid, &err);
    if (err) return -1;
    if (i < 0) return 0;
    uint8_t rec[YT_LISTS_ENTRY_SIZE];
    if (fl->read(fl->ctx, start + (size_t)i * YT_LISTS_ENTRY_SIZE, rec, sizeof rec) != 0) return -1;
    if (plate) {
        memcpy(plate, rec + YT_LISTS_UID_MAX, YT_LISTS_PLATE_MAX);
        plate[YT_LISTS_PLATE_MAX - 1] = '\0';
    }
    if (driver) {
        memcpy(driver, rec + YT_LISTS_UID_MAX + YT_LISTS_PLATE_MAX, YT_LISTS_DRIVER_MAX);
        driver[YT_LISTS_DRIVER_MAX - 1] = '\0';
    }
    return 1;
}

bool yt_lists_is_denied(const yt_flash_t *fl, size_t base, const yt_lists_info_t *info, const char *uid)
{
    if (!uid_ok(uid)) return true;
    int err;
    size_t start = base + YT_LISTS_HEADER_SIZE + (size_t)info->wl_count * YT_LISTS_ENTRY_SIZE;
    long i = bsearch_flash(fl, start, YT_LISTS_DENIED_SIZE, info->dl_count, uid, &err);
    return err || i >= 0;
}
