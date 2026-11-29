#include "yt_fb.h"

#include <string.h>

uint32_t yt_utf8_next(const char **s)
{
    const unsigned char *p = (const unsigned char *)*s;
    if (!p[0]) return 0;
    uint32_t cp;
    int extra;
    if (p[0] < 0x80) {
        *s += 1;
        return p[0];
    } else if ((p[0] & 0xE0) == 0xC0) {
        cp = p[0] & 0x1F;
        extra = 1;
    } else if ((p[0] & 0xF0) == 0xE0) {
        cp = p[0] & 0x0F;
        extra = 2;
    } else if ((p[0] & 0xF8) == 0xF0) {
        cp = p[0] & 0x07;
        extra = 3;
    } else {
        *s += 1;
        return 0xFFFD;
    }
    for (int i = 1; i <= extra; i++) {
        if ((p[i] & 0xC0) != 0x80) { /* NUL da burada yakalanır: metin dışına taşılmaz */
            *s += 1;
            return 0xFFFD;
        }
        cp = (cp << 6) | (p[i] & 0x3F);
    }
    *s += extra + 1;
    return cp;
}

size_t yt_utf8_len(const char *s)
{
    size_t n = 0;
    while (yt_utf8_next(&s)) n++;
    return n;
}

const yt_glyph_t *yt_font_find(uint32_t cp)
{
    size_t lo = 0, hi = yt_font8x16_count;
    while (lo < hi) {
        size_t mid = lo + (hi - lo) / 2;
        if (yt_font8x16[mid].cp == cp) return &yt_font8x16[mid];
        if (yt_font8x16[mid].cp < cp) lo = mid + 1;
        else hi = mid;
    }
    return NULL;
}

static void draw_glyph(uint8_t *fb, int col, int row, uint32_t cp)
{
    const yt_glyph_t *g = yt_font_find(cp);
    if (!g) g = yt_font_find('?');
    int x0 = col * 8, page = row * 2;
    for (int y = 0; y < 16; y++) {
        uint8_t bits = g->rows[y];
        for (int x = 0; x < 8; x++) {
            if (bits & (0x80 >> x)) fb[(page + y / 8) * YT_FB_W + x0 + x] |= (uint8_t)(1u << (y % 8));
        }
    }
}

void yt_fb_draw_text(uint8_t fb[YT_FB_SIZE], const char *const lines[YT_TEXT_ROWS])
{
    memset(fb, 0, YT_FB_SIZE);
    for (int row = 0; row < YT_TEXT_ROWS; row++) {
        const char *s = lines[row];
        if (!s) continue;
        size_t len = yt_utf8_len(s);
        int col = len < YT_TEXT_COLS ? (int)((YT_TEXT_COLS - len) / 2) : 0;
        uint32_t cp;
        while (col < YT_TEXT_COLS && (cp = yt_utf8_next(&s)) != 0) draw_glyph(fb, col++, row, cp);
    }
}

bool yt_fb_pixel(const uint8_t fb[YT_FB_SIZE], int x, int y)
{
    if (x < 0 || y < 0 || x >= YT_FB_W || y >= YT_FB_H) return false;
    return (fb[(y / 8) * YT_FB_W + x] >> (y % 8)) & 1;
}
