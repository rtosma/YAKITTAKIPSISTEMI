#include "yt_portal.h"

#include <stdlib.h>
#include <string.h>

#include "esp_http_server.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "lwip/sockets.h"
#include "yt_net.h"
#include "yt_setup.h"

static const char *TAG = "portal";

#define JSON_MAX 2048
#define BODY_MAX 1536

extern const char portal_html_start[] asm("_binary_portal_html_start");
extern const char portal_html_end[] asm("_binary_portal_html_end");

static yt_portal_cb_t s_cb;
static httpd_handle_t s_httpd;
static int s_dns = -1;

static bool allowed(httpd_req_t *r)
{
    if (yt_net_setup_is_own_client(httpd_req_to_sockfd(r))) return true;
    httpd_resp_send_err(r, HTTPD_403_FORBIDDEN, "");
    return false;
}

static void common_headers(httpd_req_t *r)
{
    httpd_resp_set_hdr(r, "Cache-Control", "no-store");
    httpd_resp_set_hdr(r, "X-Frame-Options", "DENY");
    httpd_resp_set_hdr(r, "Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'");
}

static esp_err_t page(httpd_req_t *r)
{
    if (!allowed(r)) return ESP_OK;
    common_headers(r);
    httpd_resp_set_type(r, "text/html; charset=utf-8");
    return httpd_resp_send(r, portal_html_start, portal_html_end - portal_html_start - 1);
}

static esp_err_t send_json(httpd_req_t *r, size_t (*make)(char *, size_t))
{
    if (!allowed(r)) return ESP_OK;
    char *buf = malloc(JSON_MAX);
    size_t n = buf ? make(buf, JSON_MAX) : 0;
    esp_err_t err;
    if (!n) {
        err = httpd_resp_send_err(r, HTTPD_500_INTERNAL_SERVER_ERROR, "");
    } else {
        common_headers(r);
        httpd_resp_set_type(r, "application/json");
        err = httpd_resp_send(r, buf, (ssize_t)n);
    }
    free(buf);
    return err;
}

static esp_err_t state(httpd_req_t *r)
{
    return send_json(r, s_cb.state);
}

static esp_err_t scan(httpd_req_t *r)
{
    return send_json(r, s_cb.scan);
}

static esp_err_t submit(httpd_req_t *r)
{
    if (!allowed(r)) return ESP_OK;
    /* Özel başlık: telefonda açık başka bir sayfa (çapraz köken) form gönderemesin. */
    if (httpd_req_get_hdr_value_len(r, "X-YT-Setup") == 0) return httpd_resp_send_err(r, HTTPD_403_FORBIDDEN, "");
    if (r->content_len == 0 || r->content_len >= BODY_MAX) return httpd_resp_send_err(r, HTTPD_400_BAD_REQUEST, "");
    char *body = malloc(BODY_MAX), *resp = malloc(JSON_MAX);
    size_t n = 0;
    esp_err_t err = ESP_FAIL;
    while (body && resp && n < r->content_len) {
        int got = httpd_req_recv(r, body + n, r->content_len - n);
        if (got == HTTPD_SOCK_ERR_TIMEOUT) continue;
        if (got <= 0) break;
        n += (size_t)got;
    }
    if (body && resp && n == r->content_len) {
        body[n] = '\0';
        resp[0] = '\0';
        int status = s_cb.submit(body, n, resp, JSON_MAX);
        common_headers(r);
        httpd_resp_set_status(r, status == 202 ? "202 Accepted" : status == 409 ? "409 Conflict" : "400 Bad Request");
        httpd_resp_set_type(r, "application/json");
        err = httpd_resp_send(r, resp, HTTPD_RESP_USE_STRLEN);
    }
    if (body) memset(body, 0, BODY_MAX); /* WiFi parolası yığında kalmasın */
    free(body);
    free(resp);
    return err;
}

/* Telefonların bağlantı denetimi adresleri: kurulum sayfasına yönlendir. */
static esp_err_t redirect(httpd_req_t *r)
{
    if (!allowed(r)) return ESP_OK;
    httpd_resp_set_status(r, "302 Found");
    httpd_resp_set_hdr(r, "Location", yt_net_setup_portal_url());
    httpd_resp_set_hdr(r, "Cache-Control", "no-store");
    return httpd_resp_send(r, NULL, 0);
}

static void dns_task(void *arg)
{
    uint8_t q[512], a[560];
    const uint8_t ip[4] = { 192, 168, 4, 1 };
    for (;;) {
        struct sockaddr_in from;
        socklen_t fl = sizeof from;
        int n = recvfrom(s_dns, q, sizeof q, 0, (struct sockaddr *)&from, &fl);
        if (n < 0) break; /* yt_portal_stop soketi kapattı */
        size_t m = yt_dns_captive_reply(q, (size_t)n, a, sizeof a, ip);
        if (m) sendto(s_dns, a, m, 0, (struct sockaddr *)&from, fl);
    }
    vTaskDelete(NULL);
}

static void dns_start(void)
{
    s_dns = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    struct sockaddr_in me = { .sin_family = AF_INET, .sin_port = htons(53), .sin_addr.s_addr = inet_addr("192.168.4.1") };
    if (s_dns < 0 || bind(s_dns, (struct sockaddr *)&me, sizeof me) != 0) {
        ESP_LOGW(TAG, "captive DNS açılamadı — sayfa 192.168.4.1 adresinden açılır");
        if (s_dns >= 0) close(s_dns);
        s_dns = -1;
        return;
    }
    xTaskCreate(dns_task, "yt_dns", 3072, NULL, tskIDLE_PRIORITY + 2, NULL);
}

esp_err_t yt_portal_start(const yt_portal_cb_t *cb)
{
    s_cb = *cb;
    httpd_config_t c = HTTPD_DEFAULT_CONFIG();
    c.stack_size = 6144;
    c.max_open_sockets = 4;
    c.lru_purge_enable = true;
    c.uri_match_fn = httpd_uri_match_wildcard;
    esp_err_t err = httpd_start(&s_httpd, &c);
    if (err != ESP_OK) return err;
    static const httpd_uri_t uris[] = {
        { .uri = "/", .method = HTTP_GET, .handler = page },
        { .uri = "/api/state", .method = HTTP_GET, .handler = state },
        { .uri = "/api/scan", .method = HTTP_GET, .handler = scan },
        { .uri = "/api/setup", .method = HTTP_POST, .handler = submit },
        { .uri = "/*", .method = HTTP_GET, .handler = redirect },
    };
    for (size_t i = 0; i < sizeof uris / sizeof uris[0]; i++) httpd_register_uri_handler(s_httpd, &uris[i]);
    if (yt_net_setup_has_ap()) dns_start();
    return ESP_OK;
}

void yt_portal_stop(void)
{
    if (s_dns >= 0) close(s_dns);
    s_dns = -1;
    if (s_httpd) httpd_stop(s_httpd);
    s_httpd = NULL;
}
