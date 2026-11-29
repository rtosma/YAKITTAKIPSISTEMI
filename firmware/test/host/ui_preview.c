/*
 * FW-1316 — kataloğdaki TÜM ekranların önizlemesi (PBM, stdout). Saha/HIL görüntü kontrolü için:
 *   build/fw-host/yt_ui_preview > ekranlar.pbm
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "yt_ui.h"

#define COLS 6
#define PAD 6

int main(void)
{
    yt_session_t s;
    yt_session_init(&s);
    strcpy(s.denial, "ORNEK_KOD");
    s.max_allowed_liters = 200;
    yt_ui_in_t in = { .session = &s, .liters = 123.4, .lpm = 62.5, .plate = "34 ABC 1234", .cutoff_code = "", .offline_limit = 200 };
    int rows = (YT_MSG__COUNT + COLS - 1) / COLS;
    int w = COLS * (YT_FB_W + PAD) + PAD, h = rows * (YT_FB_H + PAD) + PAD;
    unsigned char *img = calloc((size_t)w * h, 1);
    if (!img) return 1;
    for (int id = 0; id < YT_MSG__COUNT; id++) {
        char lines[YT_TEXT_ROWS][YT_TEXT_LINE_MAX];
        const char *p[YT_TEXT_ROWS];
        uint8_t fb[YT_FB_SIZE];
        yt_ui_lines((yt_msg_id_t)id, &in, lines);
        for (int i = 0; i < YT_TEXT_ROWS; i++) p[i] = lines[i];
        yt_fb_draw_text(fb, p);
        int ox = PAD + (id % COLS) * (YT_FB_W + PAD), oy = PAD + (id / COLS) * (YT_FB_H + PAD);
        for (int y = 0; y < YT_FB_H; y++)
            for (int x = 0; x < YT_FB_W; x++) img[(oy + y) * w + ox + x] = yt_fb_pixel(fb, x, y) ? 1 : 2;
    }
    printf("P1\n%d %d\n", w, h);
    for (int y = 0; y < h; y++) {
        for (int x = 0; x < w; x++) putchar(img[y * w + x] == 2 ? '1' : '0'); /* ekran siyah, yazı ve aralık beyaz */
        putchar('\n');
    }
    free(img);
    return 0;
}
