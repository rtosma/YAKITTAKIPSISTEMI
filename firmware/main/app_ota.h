/*
 * FW-1311 — Güvenli OTA: OTA_UPDATE komutu → imza/sürüm denetimi (yt_ota) → pasif yuvaya indirme
 * (ayrı görev) → yeniden başlatma → sağlık denetimi → kalıcı işaretleme ya da geri alma → sonucun
 * bildirilmesi (POST /telemetry/firmware-status).
 *
 * İkmal önceliklidir: ikmal sürerken komut reddedilir, indirme başlamaz; süren indirme kart
 * okununca bırakılır. Yeniden başlatma ve geri alma yalnızca boşta yapılır.
 */
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "app_link.h"

/** NVS hazır olduktan sonra. before_restart: planlı yeniden başlatmadan hemen önce çağrılır. */
void app_ota_init(void (*before_restart)(void));

/** Öz-test geçilemedi: onaylanmamış imajsa hemen eski yuvaya dön (değilse hiçbir şey yapmaz). */
void app_ota_boot_failed(void);

/** MQTT OTA_UPDATE yükü. */
void app_ota_command(const char *json, size_t len, bool busy, int64_t t);

/** Denetim döngüsünden her turda. busy: ikmal sürüyor ya da sayaç dönüyor. */
void app_ota_update(bool busy, bool self_test_ok, int64_t t);

/** Bu açılışta imzalı bir istek sunucudan 2xx aldı. */
void app_ota_on_server_ok(void);

/** İndirme bağlantıyı (TLS belleğini) tutuyor: yeni istek bırakma. İptalde en çok 3 sn sürer. */
bool app_ota_blocks_link(int64_t t);

/** Bağlantı boşken sıradaki bildirim; true = istek bırakıldı. */
bool app_ota_next_request(int64_t t);
void app_ota_on_response(const yt_http_resp_t *r, int64_t t);
void app_ota_on_network_up(int64_t t);
