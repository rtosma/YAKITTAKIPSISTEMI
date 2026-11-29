/*
 * FW-1316 — 128×64 tek renk çerçeve tamponu ve 16×4 metin (8×16 yazı tipi, Türkçe dahil).
 * Saf mantık: tampon SSD1306'nın sayfa düzenindedir (bayt = 8 dikey piksel, LSB üstte),
 * sürücü olduğu gibi gönderir; bilgisayarda birim testle doğrulanır.
 */
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define YT_FB_W 128
#define YT_FB_H 64
#define YT_FB_PAGES (YT_FB_H / 8)
#define YT_FB_SIZE (YT_FB_W * YT_FB_PAGES)
#define YT_TEXT_COLS 16
#define YT_TEXT_ROWS 4
/* 16 karakter × en çok 3 bayt UTF-8 (…) + NUL */
#define YT_TEXT_LINE_MAX 49

typedef struct {
    uint16_t cp;
    uint8_t rows[16];
} yt_glyph_t;

extern const yt_glyph_t yt_font8x16[];
extern const size_t yt_font8x16_count;

/** Sıradaki UTF-8 kod noktası (*s ilerler). Metin sonunda 0; bozuk dizide U+FFFD (bir bayt ilerler). */
uint32_t yt_utf8_next(const char **s);

/** Görünen karakter sayısı (bayt değil). */
size_t yt_utf8_len(const char *s);

/** Yazı tipinde var mı (yoksa NULL; çizimde '?' kullanılır). */
const yt_glyph_t *yt_font_find(uint32_t cp);

/** Dört satırı çizer (tampon önce temizlenir). Satırlar ortalanır, 16 karakterden uzunu kesilir. NULL satır boş. */
void yt_fb_draw_text(uint8_t fb[YT_FB_SIZE], const char *const lines[YT_TEXT_ROWS]);

bool yt_fb_pixel(const uint8_t fb[YT_FB_SIZE], int x, int y);

#ifdef __cplusplus
}
#endif
