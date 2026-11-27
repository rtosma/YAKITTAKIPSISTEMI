/*
 * FW-1309 — Çevrimdışı ikmal kuyruğu: ham flash bölümünde, güç kesintisine dayanıklı,
 * log yapılı halka (saf mantık; flash erişimi soyut, bilgisayarda simüle NOR ile test edilir).
 *
 * Kayıt: sabit 256 bayt, CRC'li. Yazılırken güç kesilirse CRC tutmaz → "yırtık" sayılır,
 * okunmaz ve o yuva bir daha kullanılmaz (sektör silinene dek). Diğer kayıtlar etkilenmez.
 * Durum baytı kaydın sonundadır ve silmeden yerinde değiştirilir (NOR'da 1→0 programlanabilir):
 *   0xFF bekliyor → 0x00 sunucuya ulaştı (ACCEPTED / DUPLICATE_SKIPPED)
 *   0xFF bekliyor → 0xF0 park edildi (sunucu ERROR döndü; mutabakat için saklanır)
 *
 * Kurallar (FW-1309):
 *  - Kayıt YALNIZCA sunucu onayından sonra "gönderildi" olur; silme sektör bazında ve yalnızca
 *    sektördeki her kayıt gönderilmişse yapılır.
 *  - Kuyruk doluysa en eskisi SİLİNMEZ (mali kayıt kaybı): yeni kayıt reddedilir, çağıran
 *    çevrimdışı ikmali durdurur ve alarm verir. %90 dolulukta uyarı.
 *  - local_sequence_id monoton artar; açılışta flash'taki en büyük sıra ile dışarıdan verilen
 *    taban (NVS) karşılaştırılır, hiçbir durumda geri gitmez.
 *  - Bir sektör her zaman boş tutulur (halka ilerlerken yazılacak yer).
 */
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define YT_QUEUE_RECORD_SIZE 256
#define YT_QUEUE_CARD_MAX 21
#define YT_QUEUE_PLATE_MAX 17
#define YT_QUEUE_DRIVER_MAX 49
#define YT_QUEUE_NAME_MAX 57      /* şantiye / tank adı (UTF-8 bayt + NUL) */
#define YT_QUEUE_WARN_PERCENT 90

#define YT_QREC_OFFLINE_AUTHORIZED 0x01  /* fail-open ile çevrimdışı yetki verildi */
#define YT_QREC_RECOVERED 0x02           /* güç kesintisinden kurtarıldı */

/* Flash soyutlaması: NOR — yazma yalnızca 1→0 bit değiştirir, silme sektörü 0xFF yapar. */
typedef struct {
    void *ctx;
    size_t sector_size;
    size_t sector_count;
    int (*read)(void *ctx, size_t off, void *buf, size_t len);
    int (*write)(void *ctx, size_t off, const void *buf, size_t len);
    int (*erase_sector)(void *ctx, size_t sector);
} yt_flash_t;

typedef struct {
    uint32_t seq;                       /* local_sequence_id (≥ 1) */
    int64_t device_ts_ms;               /* ikmal bitiş anı, epoch ms */
    double liters;
    double start_totalizer;
    double end_totalizer;
    float flow_rate_lpm;
    uint8_t flags;
    char card[YT_QUEUE_CARD_MAX];
    char plate[YT_QUEUE_PLATE_MAX];
    char driver[YT_QUEUE_DRIVER_MAX];
    char site[YT_QUEUE_NAME_MAX];
    char tank[YT_QUEUE_NAME_MAX];
} yt_qrec_t;

typedef enum {
    YT_QSTATE_PENDING = 0xFF,
    YT_QSTATE_PARKED = 0xF0,
    YT_QSTATE_SYNCED = 0x00,
} yt_qstate_t;

typedef struct {
    const yt_flash_t *flash;
    size_t slots_per_sector;
    size_t slot_count;
    size_t head;            /* bir sonraki yazılacak yuva */
    uint32_t next_seq;
    size_t pending;         /* bekleyen (gönderilmemiş) */
    size_t parked;
    size_t torn;            /* yırtık (güç kesintisi) yuva sayısı — bilgi */
    bool full;              /* son ekleme yer bulamadı */
} yt_queue_t;

/** Bölümü tarar, başı/sırayı kurar. seq_floor: NVS'te saklanan son kullanılan sıra. */
int yt_queue_init(yt_queue_t *q, const yt_flash_t *flash, uint32_t seq_floor);

/** Kaydı ekler; r->seq'i atar. 0 başarı, -1 kuyruk dolu, -2 flash hatası, -3 alan sığmadı. */
int yt_queue_push(yt_queue_t *q, yt_qrec_t *r);

/** En eski bekleyen kayıtlardan en fazla max tanesi (sıra artan). Dönüş: adet. */
size_t yt_queue_peek(const yt_queue_t *q, yt_qrec_t *out, size_t max);

/** Sunucu yanıtına göre kaydın durumunu değiştirir (seq ile). 0 başarı, -1 bulunamadı. */
int yt_queue_mark(yt_queue_t *q, uint32_t seq, yt_qstate_t state);

/** Bekleyen + park edilmiş kayıtların kapasiteye oranı (%). */
int yt_queue_fill_percent(const yt_queue_t *q);

/** Kapasite (bir sektör halka için boş tutulur). */
size_t yt_queue_capacity(const yt_queue_t *q);

/** Bu İstanbul gününde (UTC+3) plakaya ait çevrimdışı kayıt sayısı — günlük alım sınırı için. */
int yt_queue_count_today(const yt_queue_t *q, const char *plate, int64_t now_ms);

/** 256 baytlık kayıt kodlama/çözme (test ve tanı için açık). */
bool yt_qrec_encode(const yt_qrec_t *r, uint8_t out[YT_QUEUE_RECORD_SIZE]);
bool yt_qrec_decode(const uint8_t in[YT_QUEUE_RECORD_SIZE], yt_qrec_t *r, yt_qstate_t *state);

#ifdef __cplusplus
}
#endif
