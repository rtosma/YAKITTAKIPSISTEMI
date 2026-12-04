/*
 * FW-1315 — Akışmetre arızası/müdahale: tespit (yt_fault) → kesme (yt_session) → yerel alarm
 * (ekran/buzzer) → sunucuya bildirim (POST /telemetry/device-fault).
 *
 * Bildirilemeyen olaylar NVS'te bekler: ağ ya da güç kesilerek iz kaybettirilemez. Aynı türden
 * olaylar tek bildirimde birikir (count).
 */
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "app_link.h"
#include "yt_fault.h"
#include "yt_session.h"

/** NVS hazır olduktan sonra. */
void app_fault_init(void);

/** FW-1312: harici RTC arızası (YT_FAULT_RTC_*); ikmalle ilgisiz, bildirim kuyruğuna girer. */
void app_fault_report_clock(yt_fault_type_t type, bool has_drift, int64_t drift_ms, int64_t t);

/** FW-1313: açılışta bir kez. Anormal resetse (panik, watchdog, düşük gerilim) bildirim kuyruğuna girer;
 *  s: açılışta kurtarılan oturum (yoksa boş) — reset ikmal sırasında olduysa oturumu bağlar. */
void app_fault_report_reset(yt_reset_cause_t cause, const yt_session_t *s, int64_t t);

/** Denetim döngüsünden her turda; gerekiyorsa oturumu keser. */
void app_fault_update(yt_session_t *s, bool relay_on, uint32_t pulses, double lpm, double k_factor, int64_t t);

/** Ekran durumu. */
bool app_fault_leak(int64_t t);
bool app_fault_no_flow_warning(int64_t t);

/** Bağlantı boşken sıradaki bildirim; true = istek bırakıldı. */
bool app_fault_next_request(int64_t t);
void app_fault_on_response(const yt_http_resp_t *r, int64_t t);
void app_fault_on_network_up(int64_t t);
