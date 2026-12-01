/*
 * FW-1316 — Operatör ekranı ve buzzer'ı denetim döngüsüne bağlar: hangi mesajın gösterileceği
 * yt_ui'de (saf mantık), çizim ve ses yt_display'de. Her mesaj değişimi log'a da yazılır
 * ("ekran: …"); donanımsız testler bu satırı okur.
 */
#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "driver/i2c_master.h"
#include "yt_session.h"
#include "yt_ui.h"

/** bus NULL ise ekran yok (yalnız buzzer ve log). */
void app_ui_start(i2c_master_bus_handle_t bus);

/** Yetki yanıtındaki plaka / sunucunun kesme sebebi (yeni kartta temizlenir). */
void app_ui_set_plate(const char *plate);
void app_ui_set_cutoff(const char *code);

/** İkmal bitti: ekranda kalacak litre (akışmetre oturumu kapanınca anlık değer sıfırlanır). */
void app_ui_set_final_liters(double liters);

typedef struct {
    const yt_session_t *session;
    double liters;
    double lpm;
    bool fault;
    bool estop;
    bool leak;
    bool no_flow_warning;
    bool net_up;
    bool setup_required;
    yt_ui_setup_t setup;
    const char *setup_ssid;
    const char *setup_pass;
} app_ui_state_t;

/** Denetim döngüsünden her turda. */
void app_ui_update(const app_ui_state_t *st, int64_t t);
