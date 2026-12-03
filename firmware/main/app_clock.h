/*
 * FW-1312 — Harici pilli RTC (DS3231): güç kesintisinden sonra doğru saatle açılış.
 *
 * Açılış: RTC okunur; osilatör durmamış (OSF), değer bozuk değil ve akla yatkınsa (derleme zamanından
 * ve ağın son doğruladığı zamandan geride değil) sistem saati ondan kurulur → imzalı istekler, çevrimdışı
 * yetki ve kayıt zaman damgası ağ olmadan da çalışır. Değilse saat ağ gelene kadar güvenilmez kalır
 * (çevrimdışı yetki verilmez, sahte zaman yazılmaz) ve arıza sunucuya bildirilir.
 *
 * Ağ saati (SNTP / sunucu) geldiğinde RTC onunla karşılaştırılır: kayma kristal toleransını aşıyorsa
 * RTC_DRIFT bildirilir; fark ≥ 1 sn ya da RTC geçersizse ağ saati RTC'ye saniye sınırında yazılır.
 */
#pragma once

#include <stdint.h>

#include "driver/i2c_master.h"

/** NVS ve app_fault hazır olduktan sonra, sunucu bağlantısı başlamadan önce. bus NULL olabilir. */
void app_clock_init(i2c_master_bus_handle_t bus, int64_t t);

/** Denetim döngüsünden her turda (ucuz: ağ saati yeni doğrulanmadıkça hiçbir şey yapmaz). */
void app_clock_update(int64_t t);
