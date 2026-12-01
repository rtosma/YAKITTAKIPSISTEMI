/*
 * FW-1309 / FW-1310 — Çevrimdışı ikmal: yetki kararı, kuyruk, senkron ve liste yenileme.
 *
 * Sunucuya ulaşılamadığında (ağ yok veya request-auth ağ hatası) karar sırası:
 *   denylist (kaybolan kart) → politika (failClose / offlineDispenseAllowed / saat) →
 *   whitelist (kart → plaka) + tazelik (whitelistFreshnessHours) → günlük alım sınırı →
 *   kuyrukta yer. İzin verilirse oturum politikanın araç başı litre sınırıyla açılır,
 *   bitince kayıt kuyruğa yazılır ve bağlantı gelince sync-batch ile gönderilir
 *   (sunucuda "Çevrimdışı Senkron", DOĞRULAMA_BEKLIYOR).
 *
 * Arka plan istekleri (bağlantı boşken, oturum istekleri öncelikli): önce kuyruk senkronu
 * (mali kayıt), sonra liste yenileme (30 dk'da bir; başarısızsa 2 dk sonra).
 */
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "app_link.h"
#include "yt_session.h"

typedef struct {
    bool allowed;
    double max_liters;
    char plate[17];
    char driver[42];
    char reason[40];      /* ret sebebi (log / ekran) */
} app_offline_auth_t;

void app_offline_init(const char *tank_name);

app_offline_auth_t app_offline_authorize(const char *card);

/** Çevrimdışı oturum bitti: kuyruğa yaz. Saat güvenilir değilse false (sonra yeniden). */
bool app_offline_record(const yt_session_t *s, double end_totalizer, bool recovered);

/** Ağ (yeniden) geldi: kesintide uzayan geri çekilme süreleri beklenmez. */
void app_offline_on_network_up(int64_t t);

/** Bağlantı boş ve çevrimiçiyken sıradaki arka plan isteği; true = istek bırakıldı. */
bool app_offline_next_request(int64_t t);

void app_offline_on_response(link_kind_t kind, const yt_http_resp_t *r, int64_t t);

size_t app_offline_pending(void);

/** Kuyruk doluluğu (%). */
int app_offline_fill_percent(void);

/** Politika ve listeler şu an çevrimdışı ikmale elverişli mi; *max_liters: araç başı sınır. */
bool app_offline_available(double *max_liters);
