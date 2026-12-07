#include "yt_fault.h"

#include <string.h>

void yt_fault_init(yt_fault_t *f, const yt_fault_cfg_t *cfg)
{
    memset(f, 0, sizeof *f);
    f->cfg = *cfg;
    f->over_since_ms = -1;
}

static yt_fault_type_t check_relay_on(yt_fault_t *f, uint32_t pulses, int64_t now_ms)
{
    if (pulses) f->flow_seen = true;
    if (!f->flow_seen && !f->no_flow_fired && now_ms - f->relay_since_ms >= (int64_t)f->cfg.no_flow_cut_ms) {
        f->no_flow_fired = true;
        return YT_FAULT_NO_FLOW;
    }
    return YT_FAULT_NONE;
}

static yt_fault_type_t check_relay_off(yt_fault_t *f, uint32_t pulses, int64_t now_ms)
{
    if (now_ms - f->relay_since_ms < (int64_t)f->cfg.settle_ms) return YT_FAULT_NONE;
    if (now_ms - f->win_start_ms > (int64_t)f->cfg.unexpected_window_ms) {
        f->win_start_ms = now_ms;
        f->win_pulses = 0;
    }
    /* Uzun süre sessizlik: dönem bitti, sonraki akış yeni olaydır. */
    if (f->leaking && now_ms - f->last_leak_pulse_ms >= YT_FAULT_SHOW_MS * 2) f->leaking = false;
    if (!pulses) return YT_FAULT_NONE;

    f->win_pulses += pulses;
    if (f->leaking) {
        f->leak_pulses += pulses;
        f->last_leak_pulse_ms = now_ms;
        if (now_ms - f->last_leak_report_ms < YT_FAULT_REPEAT_MS) return YT_FAULT_NONE;
        f->last_leak_report_ms = now_ms;
        return YT_FAULT_UNEXPECTED_FLOW;
    }
    if (f->win_pulses < f->cfg.unexpected_pulses) return YT_FAULT_NONE;
    f->leaking = true;
    f->leak_pulses = f->win_pulses;
    f->last_leak_pulse_ms = now_ms;
    f->last_leak_report_ms = now_ms;
    return YT_FAULT_UNEXPECTED_FLOW;
}

yt_fault_type_t yt_fault_update(yt_fault_t *f, bool relay_on, uint32_t pulses, double lpm, int64_t now_ms)
{
    if (!f->started || relay_on != f->relay_on) {
        f->started = true;
        f->relay_on = relay_on;
        f->relay_since_ms = now_ms;
        f->flow_seen = false;
        f->no_flow_fired = false;
        f->over_fired = false;
        f->over_since_ms = -1;
        f->win_pulses = 0;
        f->win_start_ms = now_ms;
    }
    if (!relay_on) return check_relay_off(f, pulses, now_ms);

    if (lpm > f->cfg.max_lpm) {
        if (f->over_since_ms < 0) f->over_since_ms = now_ms;
        if (!f->over_fired && now_ms - f->over_since_ms >= (int64_t)f->cfg.over_rate_ms) {
            f->over_fired = true;
            return YT_FAULT_OVER_RATE;
        }
    } else {
        f->over_since_ms = -1;
    }
    return check_relay_on(f, pulses, now_ms);
}

bool yt_fault_no_flow_warning(const yt_fault_t *f, int64_t now_ms)
{
    return f->started && f->relay_on && !f->flow_seen && now_ms - f->relay_since_ms >= (int64_t)f->cfg.no_flow_warn_ms;
}

bool yt_fault_leak_visible(const yt_fault_t *f, int64_t now_ms)
{
    return f->leaking && now_ms - f->last_leak_pulse_ms < YT_FAULT_SHOW_MS;
}

uint32_t yt_fault_leak_pulses(const yt_fault_t *f)
{
    return f->leaking ? f->leak_pulses : 0;
}

const char *yt_fault_name(yt_fault_type_t t)
{
    switch (t) {
    case YT_FAULT_NO_FLOW: return "NO_FLOW";
    case YT_FAULT_UNEXPECTED_FLOW: return "UNEXPECTED_FLOW";
    case YT_FAULT_OVER_RATE: return "FLOW_RATE_IMPLAUSIBLE";
    case YT_FAULT_RTC_NO_DEVICE: return "RTC_NOT_RESPONDING";
    case YT_FAULT_RTC_LOST_POWER: return "RTC_LOST_POWER";
    case YT_FAULT_RTC_INVALID: return "RTC_INVALID_TIME";
    case YT_FAULT_RTC_DRIFT: return "RTC_DRIFT";
    case YT_FAULT_UNEXPECTED_RESET: return "UNEXPECTED_RESET";
    default: return "NONE";
    }
}

bool yt_reset_is_abnormal(yt_reset_cause_t c)
{
    return c != YT_RESET_NORMAL && c != YT_RESET_UNKNOWN;
}

const char *yt_reset_name(yt_reset_cause_t c)
{
    switch (c) {
    case YT_RESET_NORMAL: return "NORMAL";
    case YT_RESET_PANIC: return "PANIC";
    case YT_RESET_TASK_WDT: return "TASK_WATCHDOG";
    case YT_RESET_INT_WDT: return "INTERRUPT_WATCHDOG";
    case YT_RESET_OTHER_WDT: return "OTHER_WATCHDOG";
    case YT_RESET_BROWNOUT: return "BROWNOUT";
    default: return "UNKNOWN";
    }
}
