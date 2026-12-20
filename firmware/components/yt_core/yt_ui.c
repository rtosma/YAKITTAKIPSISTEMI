#include "yt_ui.h"

#include <math.h>
#include <stdio.h>
#include <string.h>

#include "yt_messages_data.inc"

const yt_msg_t *yt_msg_get(yt_msg_id_t id)
{
    return &MSGS[(unsigned)id < YT_MSG__COUNT ? id : YT_MSG_DEVICE_FAULT];
}

const yt_buzz_pattern_t *yt_buzz_pattern(yt_buzz_t b)
{
    return &BUZZ[(unsigned)b < YT_BUZZ__COUNT ? b : YT_BUZZ_YOK];
}

yt_msg_id_t yt_msg_for_code(const char *code)
{
    size_t lo = 0, hi = sizeof CODES / sizeof CODES[0];
    while (code && lo < hi) {
        size_t mid = lo + (hi - lo) / 2;
        int c = strcmp(CODES[mid].code, code);
        if (c == 0) return CODES[mid].msg;
        if (c < 0) lo = mid + 1;
        else hi = mid;
    }
    return YT_MSG_DENIED_OTHER;
}

void yt_ui_init(yt_ui_t *ui)
{
    memset(ui, 0, sizeof *ui);
}

static yt_msg_id_t ended_message(const yt_ui_in_t *in)
{
    const yt_session_t *s = in->session;
    switch (s->end_reason) {
    case YT_END_LIMIT_REACHED:
        return s->offline ? YT_MSG_OFFLINE_LIMIT : YT_MSG_MAX_LITERS_EXCEEDED;
    case YT_END_FORCE_CUTOFF: {
        /* Katalogda karşılığı olan sebep (en çok litre/süre…); değilse panelden kesilmiştir. */
        yt_msg_id_t m = in->cutoff_code && in->cutoff_code[0] ? yt_msg_for_code(in->cutoff_code) : YT_MSG_REMOTE_CUTOFF;
        return m == YT_MSG_DENIED_OTHER ? YT_MSG_REMOTE_CUTOFF : m;
    }
    case YT_END_EMERGENCY_STOP:
        return YT_MSG_EMERGENCY_STOP;
    case YT_END_NO_FLOW_STARTED:
        return YT_MSG_FLOW_FAULT;
    case YT_END_METER_FAULT:
        return YT_MSG_FLOW_RATE_FAULT;
    case YT_END_LINK_LOST:
        return YT_MSG_CONNECTION_LOST;
    case YT_END_ABNORMAL_RESTART:
        return YT_MSG_SYNCING;
    default:
        return YT_MSG_TAMAMLANDI;
    }
}

static yt_msg_id_t idle_message(const yt_ui_in_t *in, int64_t now_ms)
{
    yt_msg_id_t slot[4];
    int n = 0;
    slot[n++] = YT_MSG_BEKLEME;
    if (!in->net_up) slot[n++] = in->offline_allowed ? YT_MSG_OFFLINE : YT_MSG_OFFLINE_CLOSED;
    else if (in->pending > 0) slot[n++] = YT_MSG_SYNCING;
    if (in->queue_fill >= 100) slot[n++] = YT_MSG_QUEUE_FULL;
    else if (in->queue_fill >= YT_UI_QUEUE_WARN_PERCENT) slot[n++] = YT_MSG_QUEUE_ALMOST_FULL;
    return slot[(now_ms / YT_UI_IDLE_SLOT_MS) % n];
}

yt_msg_id_t yt_ui_select(const yt_ui_in_t *in, int64_t now_ms)
{
    const yt_session_t *s = in->session;
    /* Acil durdurma ve arıza her ekranın önündedir: pompa neden çalışmıyor sorusunun cevabı. */
    if (in->estop) return YT_MSG_EMERGENCY_STOP;
    switch (in->setup) { /* kurulum kipinde ikmal yok: teknisyenin ekranı */
    case YT_UI_SETUP_OPEN: return YT_MSG_SETUP_MODE;
    case YT_UI_SETUP_BUSY: return YT_MSG_SETUP_CONNECTING;
    case YT_UI_SETUP_FAILED: return YT_MSG_SETUP_FAILED;
    case YT_UI_SETUP_DONE: return YT_MSG_SETUP_DONE;
    default: break;
    }
    if (in->fault) return YT_MSG_DEVICE_FAULT;
    if (in->setup_required) return YT_MSG_SETUP_REQUIRED;
    /* Kaçak uyarısı, süren bir ikmalin ekranını (plaka, litre) kapatmaz. */
    if (in->leak && s->state != YT_S_REQUESTING && s->state != YT_S_AUTHORIZED && s->state != YT_S_PUMPING)
        return YT_MSG_UNEXPECTED_FLOW;
    switch (s->state) {
    case YT_S_REQUESTING:
        return now_ms - s->state_since_ms < YT_UI_CARD_READ_MS ? YT_MSG_KART_OKUNDU : YT_MSG_YETKI_BEKLENIYOR;
    case YT_S_AUTHORIZED:
        if (in->no_flow_warning) return YT_MSG_NO_FLOW_WARNING;
        return s->offline ? YT_MSG_OFFLINE : YT_MSG_YETKI_VERILDI;
    case YT_S_PUMPING:
        if (in->no_flow_warning) return YT_MSG_NO_FLOW_WARNING;
        /* İlk heartbeat yanıtı oturumu akış başlamadan PUMPING yapar (yetkiden ~0,1 sn sonra):
         * plaka ve limit okunabilsin diye yetki ekranı ilk akışa kadar kalır. */
        return in->liters > 0 || s->offline ? YT_MSG_AKIS : YT_MSG_YETKI_VERILDI;
    case YT_S_FINALIZING:
        return ended_message(in);
    case YT_S_COMPLETED:
        /* Çevrimdışı ikmal bitti: sürücü kaydın kaybolmadığını bilsin. */
        if (s->offline && s->end_reason == YT_END_FLOW_STOPPED) return YT_MSG_CONNECTION_LOST;
        return ended_message(in);
    case YT_S_ABORTED:
        return s->denial[0] ? yt_msg_for_code(s->denial) : YT_MSG_SESSION_NOT_FOUND;
    default:
        return idle_message(in, now_ms);
    }
}

static void format_liters(char *out, size_t cap, double v, bool trim)
{
    if (!(v > 0)) v = 0;
    if (v > 9999.9) v = 9999.9;
    if (trim && fabs(v - round(v)) < 0.05) snprintf(out, cap, "%.0f", v);
    else snprintf(out, cap, "%.1f", v);
}

/* Yer tutucunun değeri; en çok max_glyphs karakter (ekran satırı taşmasın). */
static void append(char *out, size_t cap, const char *v, size_t max_glyphs)
{
    size_t len = strlen(out), n = 0;
    while (*v && n < max_glyphs) {
        const char *next = v;
        yt_utf8_next(&next);
        size_t b = (size_t)(next - v);
        if (len + b + 1 > cap) break;
        memcpy(out + len, v, b);
        len += b;
        v = next;
        n++;
    }
    out[len] = '\0';
}

void yt_ui_lines(yt_msg_id_t id, const yt_ui_in_t *in, char out[YT_TEXT_ROWS][YT_TEXT_LINE_MAX])
{
    const yt_msg_t *m = yt_msg_get(id);
    char liters[16], lpm[16];
    if (id == YT_MSG_YETKI_VERILDI) format_liters(liters, sizeof liters, in->session->max_allowed_liters, true);
    else if (id == YT_MSG_OFFLINE)
        format_liters(liters, sizeof liters, in->session->state == YT_S_AUTHORIZED ? in->session->max_allowed_liters
                                                                                  : in->offline_limit, true);
    else format_liters(liters, sizeof liters, in->liters, false);
    format_liters(lpm, sizeof lpm, in->lpm > 99.9 ? 99.9 : in->lpm, false);

    for (int i = 0; i < YT_TEXT_ROWS; i++) {
        out[i][0] = '\0';
        const char *p = m->lines[i];
        while (p && *p) {
            if (strncmp(p, "{litre}", 7) == 0) {
                append(out[i], YT_TEXT_LINE_MAX, liters, 6);
                p += 7;
            } else if (strncmp(p, "{debi}", 6) == 0) {
                append(out[i], YT_TEXT_LINE_MAX, lpm, 4);
                p += 6;
            } else if (strncmp(p, "{plaka}", 7) == 0) {
                append(out[i], YT_TEXT_LINE_MAX, in->plate ? in->plate : "", YT_TEXT_COLS);
                p += 7;
            } else if (strncmp(p, "{ag}", 4) == 0) {
                append(out[i], YT_TEXT_LINE_MAX, in->setup_ssid ? in->setup_ssid : "", 12);
                p += 4;
            } else if (strncmp(p, "{parola}", 8) == 0) {
                append(out[i], YT_TEXT_LINE_MAX, in->setup_pass ? in->setup_pass : "", YT_TEXT_COLS);
                p += 8;
            } else if (strncmp(p, "{kod}", 5) == 0) {
                append(out[i], YT_TEXT_LINE_MAX, in->session->denial, 11);
                p += 5;
            } else {
                const char *next = p;
                yt_utf8_next(&next);
                char ch[5] = { 0 };
                memcpy(ch, p, (size_t)(next - p));
                append(out[i], YT_TEXT_LINE_MAX, ch, 1);
                p = next;
            }
        }
    }
}

yt_buzz_t yt_ui_update(yt_ui_t *ui, yt_msg_id_t id, bool idle, int64_t now_ms, bool *changed)
{
    *changed = !ui->started || ui->last != id;
    if (!*changed) return YT_BUZZ_YOK;
    ui->started = true;
    ui->last = id;
    if (idle) {
        /* Boşta mesajlar sırayla döner: her dönüşte ötmesin. */
        if (ui->idle_beeped[id] && now_ms - ui->idle_beep_ms[id] < YT_UI_IDLE_BEEP_EVERY_MS) return YT_BUZZ_YOK;
        ui->idle_beeped[id] = true;
        ui->idle_beep_ms[id] = now_ms;
    }
    return yt_msg_get(id)->buzz;
}
