/*
 * FW-1314 / FW-1304 / FW-1308 — Kalıcı cihaz durumu (NVS).
 *
 * Ad alanı "yt":     tot_ml (u64, totalizatör mL), k_factor (double), sess (oturum kaydı)
 * Ad alanı "yt_sec": dev_id, secret (claim ile gelen HMAC secret'ı), ota_pub (FW-1311 açık anahtar)
 * Ad alanı "yt_cfg": srv_url, tank_name, wifi_ssid, wifi_pass, mqtt_url, tenant_id, site_id
 *
 * NVS AÇILAMAZSA OTOMATİK SİLİNMEZ. ESP-IDF örneklerindeki "hata → nvs_flash_erase()"
 * kalıbı burada yanlış olur: totalizatör, K-faktörü ve secret sessizce sıfırlanır,
 * faturalama zinciri kopar. Bunun yerine yt_store_init() hata döner, diğer tüm
 * yt_store_* çağrıları ESP_ERR_INVALID_STATE verir, cihaz ikmal kabul etmez ve
 * servis gerekir.
 *
 * Üretimde secret şifreli saklanır: flash şifreleme + CONFIG_NVS_ENCRYPTION açılınca
 * nvs_flash_init() anahtarları "nvs_keys" bölümünden kendisi okur (kod değişmez).
 */
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "esp_err.h"
#include "nvs.h" /* ESP_ERR_NVS_* dönüş kodları */
#include "yt_failopen.h"
#include "yt_persist.h"
#include "yt_queue.h"

#ifdef __cplusplus
extern "C" {
#endif

#define YT_DEVICE_ID_MAX 64
#define YT_SECRET_MAX 129   /* 64 bayt hex + NUL */

esp_err_t yt_store_init(void);

/** ESP_ERR_NVS_NOT_FOUND: ilk kurulum (0'dan başlanır). */
esp_err_t yt_store_load_totalizer_ml(uint64_t *ml);
esp_err_t yt_store_save_totalizer_ml(uint64_t ml);

/** ESP_ERR_NVS_NOT_FOUND: hiç kalibre edilmedi; ESP_ERR_INVALID_STATE: kayıtlı değer aralık dışı. */
esp_err_t yt_store_load_k_factor(double *k);
esp_err_t yt_store_save_k_factor(double k);

/** ESP_ERR_NVS_NOT_FOUND: yarım oturum yok; ESP_ERR_INVALID_CRC: kayıt bozuk/eski sürüm. */
esp_err_t yt_store_load_marker(yt_session_marker_t *m);
esp_err_t yt_store_save_marker(const yt_session_marker_t *m);
esp_err_t yt_store_clear_marker(void);

/**
 * Saha yapılandırması, ad alanı "yt_cfg": srv_url, tank_name, wifi_ssid, wifi_pass.
 * Bugün üretim hattında NVS imajıyla yazılır; FW-1317 kurulum portalı da buraya yazacak.
 */
esp_err_t yt_store_get_config(const char *key, char *buf, size_t cap);

/** FW-1317 kurulum portalı. */
esp_err_t yt_store_set_config(const char *key, const char *value);

/** "yt_sec" ad alanından gizli metin (ör. ota_pub). */
esp_err_t yt_store_get_secret(const char *key, char *buf, size_t cap);

/** Claim (IOT-304) sonrası cihaz kimliği ve HMAC secret'ı. */
esp_err_t yt_store_load_credentials(char *device_id, size_t id_cap, char *secret, size_t secret_cap);
esp_err_t yt_store_save_credentials(const char *device_id, const char *secret);

/* ---------- FW-1309 / FW-1310 ---------- */

/** Ham veri bölümü için flash erişimi (yt_queue / yt_lists). Bulunamazsa NULL. */
const yt_flash_t *yt_store_partition_flash(const char *label);

/** Kuyruğun son kullanılan local_sequence_id'si (açılışta taban; geri gitmez). */
uint32_t yt_store_load_queue_seq(void);
esp_err_t yt_store_save_queue_seq(uint32_t seq);

/** Son alınan fail-open politikası (ESP_ERR_NVS_NOT_FOUND: hiç alınmadı). */
esp_err_t yt_store_load_policy(yt_failopen_policy_t *p);
esp_err_t yt_store_save_policy(const yt_failopen_policy_t *p);

/** FW-1315: sunucuya henüz bildirilemeyen arızalar (güç kesilse de kaybolmaz). Boyut tutmuyorsa hata. */
esp_err_t yt_store_load_faults(void *buf, size_t size);
esp_err_t yt_store_save_faults(const void *buf, size_t size);

/** FW-1312: harici RTC işaretleri (ağın son doğruladığı zaman, RTC'nin son ayarlandığı an). Boyut tutmuyorsa hata. */
esp_err_t yt_store_load_clock(void *buf, size_t size);
esp_err_t yt_store_save_clock(const void *buf, size_t size);

/** FW-1311: süren güncelleme ve bildirilmemiş sonucu. Boyut tutmuyorsa hata. */
esp_err_t yt_store_load_ota(void *buf, size_t size);
esp_err_t yt_store_save_ota(const void *buf, size_t size);

#ifdef __cplusplus
}
#endif
