#include "yt_queue.h"

#include <string.h>

#include "yt_persist.h" /* yt_crc32 */

#define MAGIC 0x31515459u /* "YTQ1" */
#define OFF_CRC 248
#define OFF_STATE 255
#define ISTANBUL_OFFSET_MS (3LL * 3600 * 1000) /* UTC+3, 2016'dan beri yaz saati yok */
#define DAY_MS (86400LL * 1000)

/* ---------- kodlama ---------- */

static void put_u32(uint8_t *p, uint32_t v)
{
    for (int i = 0; i < 4; i++) p[i] = (uint8_t)(v >> (8 * i));
}

static uint32_t get_u32(const uint8_t *p)
{
    return (uint32_t)p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}

static void put_u64(uint8_t *p, uint64_t v)
{
    for (int i = 0; i < 8; i++) p[i] = (uint8_t)(v >> (8 * i));
}

static uint64_t get_u64(const uint8_t *p)
{
    uint64_t v = 0;
    for (int i = 7; i >= 0; i--) v = v << 8 | p[i];
    return v;
}

static bool put_str(uint8_t *p, size_t field, const char *s)
{
    size_t n = s ? strlen(s) : 0;
    if (n >= field) return false;
    memset(p, 0, field);
    if (n) memcpy(p, s, n);
    return true;
}

static void get_str(const uint8_t *p, size_t field, char *out)
{
    memcpy(out, p, field);
    out[field - 1] = '\0';
}

bool yt_qrec_encode(const yt_qrec_t *r, uint8_t out[YT_QUEUE_RECORD_SIZE])
{
    memset(out, 0xFF, YT_QUEUE_RECORD_SIZE);
    put_u32(out + 0, MAGIC);
    put_u32(out + 4, r->seq);
    put_u64(out + 8, (uint64_t)r->device_ts_ms);
    uint64_t b;
    memcpy(&b, &r->liters, 8);
    put_u64(out + 16, b);
    memcpy(&b, &r->start_totalizer, 8);
    put_u64(out + 24, b);
    memcpy(&b, &r->end_totalizer, 8);
    put_u64(out + 32, b);
    uint32_t f;
    memcpy(&f, &r->flow_rate_lpm, 4);
    put_u32(out + 40, f);
    out[44] = r->flags;
    if (!put_str(out + 45, YT_QUEUE_CARD_MAX, r->card) || !put_str(out + 66, YT_QUEUE_PLATE_MAX, r->plate) ||
        !put_str(out + 83, YT_QUEUE_DRIVER_MAX, r->driver) || !put_str(out + 132, YT_QUEUE_NAME_MAX, r->site) ||
        !put_str(out + 189, YT_QUEUE_NAME_MAX, r->tank)) {
        return false;
    }
    put_u32(out + OFF_CRC, yt_crc32(out, OFF_CRC));
    out[OFF_STATE] = YT_QSTATE_PENDING;
    return true;
}

bool yt_qrec_decode(const uint8_t in[YT_QUEUE_RECORD_SIZE], yt_qrec_t *r, yt_qstate_t *state)
{
    if (get_u32(in) != MAGIC || yt_crc32(in, OFF_CRC) != get_u32(in + OFF_CRC)) return false;
    uint8_t st = in[OFF_STATE];
    if (st != YT_QSTATE_PENDING && st != YT_QSTATE_PARKED && st != YT_QSTATE_SYNCED) return false;
    memset(r, 0, sizeof *r);
    r->seq = get_u32(in + 4);
    r->device_ts_ms = (int64_t)get_u64(in + 8);
    uint64_t b = get_u64(in + 16);
    memcpy(&r->liters, &b, 8);
    b = get_u64(in + 24);
    memcpy(&r->start_totalizer, &b, 8);
    b = get_u64(in + 32);
    memcpy(&r->end_totalizer, &b, 8);
    uint32_t f = get_u32(in + 40);
    memcpy(&r->flow_rate_lpm, &f, 4);
    r->flags = in[44];
    get_str(in + 45, YT_QUEUE_CARD_MAX, r->card);
    get_str(in + 66, YT_QUEUE_PLATE_MAX, r->plate);
    get_str(in + 83, YT_QUEUE_DRIVER_MAX, r->driver);
    get_str(in + 132, YT_QUEUE_NAME_MAX, r->site);
    get_str(in + 189, YT_QUEUE_NAME_MAX, r->tank);
    if (state) *state = (yt_qstate_t)st;
    return r->seq != 0;
}

/* ---------- yuvalar ---------- */

typedef enum { SLOT_EMPTY, SLOT_VALID, SLOT_TORN, SLOT_IOERR } slot_kind_t;

static size_t slot_off(const yt_queue_t *q, size_t slot)
{
    size_t sector = slot / q->slots_per_sector;
    return sector * q->flash->sector_size + (slot % q->slots_per_sector) * YT_QUEUE_RECORD_SIZE;
}

static slot_kind_t read_slot(const yt_queue_t *q, size_t slot, yt_qrec_t *r, yt_qstate_t *st)
{
    uint8_t buf[YT_QUEUE_RECORD_SIZE];
    /* Önce yalnızca baş (8 bayt): yazma baştan başladığı için silinmiş baş = boş yuva. Boş
     * kuyrukta açılış taraması böylece sektör başına tek küçük okumaya iner. */
    if (q->flash->read(q->flash->ctx, slot_off(q, slot), buf, 8) != 0) return SLOT_IOERR;
    bool empty = true;
    for (size_t i = 0; i < 8; i++) empty &= buf[i] == 0xFF;
    if (empty) return SLOT_EMPTY;
    if (q->flash->read(q->flash->ctx, slot_off(q, slot) + 8, buf + 8, sizeof buf - 8) != 0) return SLOT_IOERR;
    return yt_qrec_decode(buf, r, st) ? SLOT_VALID : SLOT_TORN;
}

/* Yuvalar silinmiş bir sektöre sırayla yazılır: sektördeki ilk boş yuvadan sonrası da boştur. */
#define FOR_EACH_USED_SLOT(q, s, kind, r, st)                                                  \
    for (size_t sec_ = 0; sec_ < (q)->flash->sector_count; sec_++)                             \
        for (size_t i_ = 0, s = sec_ * (q)->slots_per_sector;                                  \
             i_ < (q)->slots_per_sector && ((kind) = read_slot((q), s, &(r), &(st))) != SLOT_EMPTY; \
             i_++, s++)

int yt_queue_init(yt_queue_t *q, const yt_flash_t *flash, uint32_t seq_floor)
{
    memset(q, 0, sizeof *q);
    q->flash = flash;
    q->slots_per_sector = flash->sector_size / YT_QUEUE_RECORD_SIZE;
    q->slot_count = q->slots_per_sector * flash->sector_count;
    if (q->slots_per_sector == 0 || flash->sector_count < 2) return -1;

    uint32_t max_seq = 0;
    size_t max_slot = 0;
    yt_qrec_t r;
    yt_qstate_t st;
    slot_kind_t kind;
    FOR_EACH_USED_SLOT(q, s, kind, r, st) {
        switch (kind) {
        case SLOT_VALID:
            if (st == YT_QSTATE_PENDING) q->pending++;
            else if (st == YT_QSTATE_PARKED) q->parked++;
            if (r.seq > max_seq) {
                max_seq = r.seq;
                max_slot = s;
            }
            break;
        case SLOT_TORN:
            q->torn++;
            break;
        case SLOT_IOERR:
            return -2;
        default:
            break;
        }
    }
    q->head = max_seq ? (max_slot + 1) % q->slot_count : 0;
    q->next_seq = (max_seq > seq_floor ? max_seq : seq_floor) + 1;
    return 0;
}

/* Sektör silinebilir mi: içinde gönderilmemiş (bekleyen / park) kayıt yok. */
static int sector_state(const yt_queue_t *q, size_t sector, bool *all_empty, bool *erasable)
{
    *all_empty = true;
    *erasable = true;
    for (size_t i = 0; i < q->slots_per_sector; i++) {
        yt_qrec_t r;
        yt_qstate_t st;
        slot_kind_t k = read_slot(q, sector * q->slots_per_sector + i, &r, &st);
        if (k == SLOT_IOERR) return -1;
        if (k != SLOT_EMPTY) *all_empty = false;
        if (k == SLOT_VALID && st != YT_QSTATE_SYNCED) *erasable = false;
    }
    return 0;
}

int yt_queue_push(yt_queue_t *q, yt_qrec_t *r)
{
    uint8_t buf[YT_QUEUE_RECORD_SIZE];
    r->seq = q->next_seq;
    if (!yt_qrec_encode(r, buf)) return -3;

    for (size_t tries = 0; tries < q->slot_count + q->slots_per_sector; tries++) {
        size_t s = q->head;
        if (s % q->slots_per_sector == 0) {
            /* Yeni sektöre giriliyor: boş değilse ancak tamamı gönderilmişse silinir. */
            bool all_empty, erasable;
            size_t sector = s / q->slots_per_sector;
            if (sector_state(q, sector, &all_empty, &erasable) != 0) return -2;
            if (!all_empty) {
                if (!erasable) {
                    q->full = true; /* en eskisi gönderilmemiş: üzerine YAZILMAZ */
                    return -1;
                }
                if (q->flash->erase_sector(q->flash->ctx, sector) != 0) return -2;
            }
        }
        yt_qrec_t tmp;
        yt_qstate_t st;
        slot_kind_t k = read_slot(q, s, &tmp, &st);
        if (k == SLOT_IOERR) return -2;
        q->head = (s + 1) % q->slot_count;
        if (k != SLOT_EMPTY) continue; /* yırtık / dolu yuva atlanır */
        if (q->flash->write(q->flash->ctx, slot_off(q, s), buf, sizeof buf) != 0) return -2;
        q->next_seq++;
        q->pending++;
        q->full = false;
        return 0;
    }
    q->full = true;
    return -1;
}

size_t yt_queue_peek(const yt_queue_t *q, yt_qrec_t *out, size_t max)
{
    size_t n = 0;
    yt_qrec_t r;
    yt_qstate_t st;
    slot_kind_t kind;
    if (max == 0) return 0;
    FOR_EACH_USED_SLOT(q, s, kind, r, st) {
        if (kind != SLOT_VALID || st != YT_QSTATE_PENDING) continue;
        /* En küçük sıralı max kaydı tut (ekleme sıralaması; max küçük). */
        if (n < max) {
            out[n++] = r;
        } else if (r.seq < out[n - 1].seq) {
            out[n - 1] = r;
        } else {
            continue;
        }
        for (size_t i = n - 1; i > 0 && out[i].seq < out[i - 1].seq; i--) {
            yt_qrec_t t = out[i];
            out[i] = out[i - 1];
            out[i - 1] = t;
        }
    }
    return n;
}

int yt_queue_mark(yt_queue_t *q, uint32_t seq, yt_qstate_t state)
{
    yt_qrec_t r;
    yt_qstate_t st;
    slot_kind_t kind;
    FOR_EACH_USED_SLOT(q, s, kind, r, st) {
        if (kind != SLOT_VALID || r.seq != seq) continue;
        if (st == state) return 0;
        uint8_t b = (uint8_t)state;
        if (q->flash->write(q->flash->ctx, slot_off(q, s) + OFF_STATE, &b, 1) != 0) return -2;
        if (st == YT_QSTATE_PENDING) q->pending--;
        else if (st == YT_QSTATE_PARKED) q->parked--;
        if (state == YT_QSTATE_PARKED) q->parked++;
        return 0;
    }
    return -1;
}

size_t yt_queue_capacity(const yt_queue_t *q)
{
    return q->slot_count - q->slots_per_sector;
}

int yt_queue_fill_percent(const yt_queue_t *q)
{
    size_t cap = yt_queue_capacity(q);
    size_t used = q->pending + q->parked;
    if (cap == 0) return 100;
    return used >= cap ? 100 : (int)(used * 100 / cap);
}

static int64_t istanbul_day(int64_t ms)
{
    int64_t t = ms + ISTANBUL_OFFSET_MS;
    return t >= 0 ? t / DAY_MS : (t - DAY_MS + 1) / DAY_MS;
}

int yt_queue_count_today(const yt_queue_t *q, const char *plate, int64_t now_ms)
{
    if (!plate || !plate[0] || now_ms <= 0) return 0;
    int64_t today = istanbul_day(now_ms);
    int n = 0;
    yt_qrec_t r;
    yt_qstate_t st;
    slot_kind_t kind;
    FOR_EACH_USED_SLOT(q, s, kind, r, st) {
        if (kind != SLOT_VALID) continue;
        if ((r.flags & YT_QREC_OFFLINE_AUTHORIZED) && strcmp(r.plate, plate) == 0 &&
            istanbul_day(r.device_ts_ms) == today) {
            n++;
        }
    }
    return n;
}
