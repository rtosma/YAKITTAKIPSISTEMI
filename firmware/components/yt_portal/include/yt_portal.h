/*
 * FW-1317 — Kurulum portalı: gömülü sayfa, küçük JSON API ve captive DNS. İçerik ve kararlar
 * çağırandadır (main/app_setup.c). İnternet gerektirmez.
 *
 *   GET  /            sayfa          GET /api/state   durum (parola/secret İÇERMEZ)
 *   GET  /api/scan    WiFi ağları    POST /api/setup  form (X-YT-Setup başlığı zorunlu)
 *   diğer GET         → "/" (telefonun "ağda oturum aç" penceresi)
 *
 * Yalnızca cihazın kendi ağından gelen bağlantılara yanıt verir: kurulum sırasında katılınan
 * saha ağındakiler portalı göremez.
 */
#pragma once

#include <stddef.h>

#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    /** JSON yazar; dönüş uzunluk (0 = hata). HTTP görevinden çağrılır. */
    size_t (*state)(char *buf, size_t cap);
    size_t (*scan)(char *buf, size_t cap);
    /** Form gövdesi. JSON yanıtı resp'e yazar; dönüş HTTP durumu (202 kabul, 400 hata, 409 meşgul). */
    int (*submit)(const char *body, size_t len, char *resp, size_t cap);
} yt_portal_cb_t;

esp_err_t yt_portal_start(const yt_portal_cb_t *cb);
void yt_portal_stop(void);

#ifdef __cplusplus
}
#endif
