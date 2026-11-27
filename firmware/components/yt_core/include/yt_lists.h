/*
 * FW-1310 — Çevrimdışı yetki listelerinin flash önbelleği (saf mantık; flash soyut).
 *
 * Bir "anlık görüntü" = whitelist (kart → plaka, sürücü; uid'e göre sıralı) + denylist
 * (uid'ler, sıralı) + başlık (sürüm, şantiye adı, senkron zamanı, nesil, iki CRC).
 * İki yuva (A/B): yenileme her zaman ETKİN OLMAYAN yuvaya yazılır, başlık EN SON yazılır;
 * güç yenileme ortasında kesilirse o yuvanın başlığı/CRC'si tutmaz ve eski liste geçerli
 * kalır. Açılışta geçerli yuvalardan nesli büyük olan seçilir.
 *
 * Sunucu sayfaları uid'e göre sıralı gönderir (rehber §8); yazıcı sırayı denetler,
 * okuyucu flash'tan doğrudan ikili arama yapar (liste RAM'e alınmaz).
 */
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "yt_queue.h" /* yt_flash_t */

#ifdef __cplusplus
extern "C" {
#endif

#define YT_LISTS_UID_MAX 21
#define YT_LISTS_PLATE_MAX 17
#define YT_LISTS_DRIVER_MAX 42       /* UTF-8; daha uzun ad karakter sınırından kesilir */
#define YT_LISTS_VERSION_MAX 17
#define YT_LISTS_SITE_MAX 57
#define YT_LISTS_HEADER_SIZE 128
#define YT_LISTS_ENTRY_SIZE 80
#define YT_LISTS_DENIED_SIZE 21

typedef struct {
    uint32_t generation;
    uint32_t wl_count;
    uint32_t dl_count;
    int64_t synced_at_s;             /* listenin sunucudan alındığı an (epoch sn) */
    char version[YT_LISTS_VERSION_MAX];
    char site[YT_LISTS_SITE_MAX];
} yt_lists_info_t;

typedef struct {
    const yt_flash_t *fl;
    size_t base;                     /* yuvanın bölümdeki başlangıcı */
    size_t cap;                      /* yuva boyutu */
    size_t wl_off;                   /* sıradaki whitelist kaydının yeri */
    uint32_t wl_count, dl_count;
    uint32_t body_crc;
    bool denied_phase;               /* denylist'e geçildi (whitelist kapandı) */
    char last[YT_LISTS_UID_MAX];
    int error;                       /* ilk hata: -1 sığmadı, -2 flash, -3 sıra bozuk, -4 alan */
} yt_lists_writer_t;

/** Yuvayı siler ve yazmaya hazırlar. */
int yt_lists_begin(yt_lists_writer_t *w, const yt_flash_t *fl, size_t base, size_t cap);
/** Whitelist kaydı (uid artan sırada). Denylist'e geçildikten sonra çağrılamaz. */
int yt_lists_add_entry(yt_lists_writer_t *w, const char *uid, const char *plate, const char *driver);
/** Denylist uid'i (artan sırada). İlk çağrı whitelist'i kapatır. */
int yt_lists_add_denied(yt_lists_writer_t *w, const char *uid);
/** Başlığı yazar; bundan sonra yuva geçerli. */
int yt_lists_commit(yt_lists_writer_t *w, uint32_t generation, int64_t synced_at_s, const char *version,
                    const char *site);

/** Yuvanın başlığını ve gövde CRC'sini doğrular. */
bool yt_lists_open(const yt_flash_t *fl, size_t base, size_t cap, yt_lists_info_t *info);

/** Kart whitelist'te mi; varsa plaka/sürücü (NULL verilebilir). 1 var, 0 yok, < 0 flash hatası. */
int yt_lists_find(const yt_flash_t *fl, size_t base, const yt_lists_info_t *info, const char *uid, char *plate,
                  char *driver);

/** Kart denylist'te mi (flash hatasında da true — güvenli taraf). */
bool yt_lists_is_denied(const yt_flash_t *fl, size_t base, const yt_lists_info_t *info, const char *uid);

/** UTF-8'i karakter ortasından bölmeden en fazla cap-1 bayta kısaltarak kopyalar. */
void yt_utf8_copy(char *dst, size_t cap, const char *src);

#ifdef __cplusplus
}
#endif
