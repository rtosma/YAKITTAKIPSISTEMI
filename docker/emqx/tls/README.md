# MQTT TLS sertifikası (FW-1307)

Bu dizin (ya da `.env`'deki `MQTT_TLS_DIR`) EMQX'e salt okunur bağlanır:

| Dosya | İçerik |
|---|---|
| `cert.pem` | Sunucu sertifikası + ara sertifikalar (Let's Encrypt: `fullchain.pem`) |
| `key.pem` | Özel anahtar (Let's Encrypt: `privkey.pem`) |

İkisi de varsa ve okunabiliyorsa 8883 açılır; yoksa TLS dinleyicisi kapalı kalır. Kurulum, yenileme ve
izleme: [docs/ENVIRONMENTS.md §10](../../../docs/ENVIRONMENTS.md#10-mqtt-tls-fw-1307). Bu dizindeki
sertifikalar git'e girmez.
