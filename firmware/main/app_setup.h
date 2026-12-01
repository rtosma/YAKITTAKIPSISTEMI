/*
 * FW-1317 — Kurulum kipi: ayrı bir açılıştır. Servis düğmesine 5 sn basılınca cihaz yeniden başlar ve
 * yalnızca portal çalışır (ikmal yok). Kurulum bitince ya da süre (YT_SETUP_TIMEOUT_S) dolunca olağan
 * kipe döner; enerji kesilirse de olağan kiple açılır.
 *
 * Form → ağa katıl → claim (IOT-304) ya da sunucu denetimi → NVS → yeniden başla. Doğrulanmayan ayar
 * yazılmaz: yanlış parola çalışan bir cihazı bozmaz.
 */
#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "yt_ui.h"

/** Bu açılış kurulum kipi mi (bayrak okununca silinir). Açılışta bir kez. */
bool app_setup_requested(void);

/** Kurulum kipine yeniden başlat (dönmez). Çağıran önce güvenli duruma geçmeli. */
void app_setup_reboot(void);

/** unsent: sunucuya ulaşmamış ikmal var — kimlik değiştirilemez (kayıtlar eski kimliğe ait). */
void app_setup_start(bool unsent);

/** Her turda; kapanma zamanı gelince before_restart çağrılıp yeniden başlanır (dönmez). */
void app_setup_update(int64_t t, void (*before_restart)(void));

yt_ui_setup_t app_setup_ui(const char **ssid, const char **pass);
