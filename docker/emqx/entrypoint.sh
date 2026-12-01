#!/bin/sh
# ==============================================================================
# EMQX açılış sarmalayıcısı — kimlik doğrulama ve yetki (ACL) ayarını ortam
# değişkenlerinden kurar; depoda hiçbir parola durmaz.
#
#   MQTT_USERNAME / MQTT_PASSWORD  backend'in kimliği (zorunlu). Bütün konulara yetkilidir;
#                                  CİHAZLARA VERİLMEZ.
#   MQTT_AUTH_URL                  backend'in cihaz kimlik doğrulama ucu (boşsa cihazlar bağlanamaz)
#
# Cihazlar (IOT-304): kullanıcı adı = deviceId, parola cihazın secret'ından türetilir. EMQX her
# bağlantıda backend'e sorar; backend o cihazın yalnızca kendi konularına izin veren kuralları döner
# (backend/src/services/mqttAuthService.ts). Hiçbir kurala uymayan istek REDDEDİLİR.
# ==============================================================================
set -e

if [ -z "$MQTT_USERNAME" ] || [ -z "$MQTT_PASSWORD" ]; then
  echo "FATAL: MQTT_USERNAME ve MQTT_PASSWORD ortam değişkenleri zorunludur (anonim MQTT erişimi kapatıldı)." >&2
  echo "Kök .env dosyanıza güçlü bir MQTT_USERNAME / MQTT_PASSWORD ekleyin." >&2
  exit 1
fi
case "$MQTT_USERNAME" in
  *[!A-Za-z0-9_.-]*)
    echo "FATAL: MQTT_USERNAME yalnızca harf, rakam, _ . - içerebilir (ACL dosyasına yazılır)." >&2
    exit 1 ;;
esac

mkdir -p /opt/emqx/data
# bootstrap_type=plain expects a HEADER row plus user_id,password,is_superuser
# columns — a headerless 2-column file is silently ignored (no error, no user).
printf 'user_id,password,is_superuser\n%s,%s,false\n' "$MQTT_USERNAME" "$MQTT_PASSWORD" > /opt/emqx/data/authn_bootstrap.csv

# Yetki: imajdaki varsayılan acl.conf "herkese izin" ile biter — kullanılmaz. Süper kullanıcı bayrağı
# yerine kural: eski veri birimlerinde backend kullanıcısı süper kullanıcı olmadan kayıtlıdır.
printf '{allow, {username, "%s"}, all, ["#"]}.\n{allow, {username, "dashboard"}, subscribe, ["$SYS/#"]}.\n{deny, all}.\n' "$MQTT_USERNAME" > /opt/emqx/data/acl.conf
export EMQX_AUTHORIZATION__NO_MATCH=deny
export EMQX_AUTHORIZATION__DENY_ACTION=ignore
export EMQX_AUTHORIZATION__SOURCES__1__TYPE=file
export EMQX_AUTHORIZATION__SOURCES__1__ENABLE=true
export EMQX_AUTHORIZATION__SOURCES__1__PATH=/opt/emqx/data/acl.conf

# 1) backend kullanıcısı (yerleşik veritabanı); bilinmeyen kullanıcı bir sonrakine geçer.
export EMQX_AUTHENTICATION__1__MECHANISM=password_based
export EMQX_AUTHENTICATION__1__BACKEND=built_in_database
export EMQX_AUTHENTICATION__1__USER_ID_TYPE=username
export EMQX_AUTHENTICATION__1__PASSWORD_HASH_ALGORITHM__NAME=plain
export EMQX_AUTHENTICATION__1__BOOTSTRAP_FILE=/opt/emqx/data/authn_bootstrap.csv
export EMQX_AUTHENTICATION__1__BOOTSTRAP_TYPE=plain

# 2) cihazlar: backend'e sor. Belirteç, iki tarafın da bildiği MQTT_PASSWORD'den türetilir (ek ayar yok).
if [ -n "$MQTT_AUTH_URL" ]; then
  token=$(printf 'yt-mqtt-auth-1:%s' "$MQTT_PASSWORD" | sha256sum | cut -d' ' -f1)
  export EMQX_AUTHENTICATION__2__MECHANISM=password_based
  export EMQX_AUTHENTICATION__2__BACKEND=http
  export EMQX_AUTHENTICATION__2__METHOD=post
  export EMQX_AUTHENTICATION__2__URL="$MQTT_AUTH_URL"
  export EMQX_AUTHENTICATION__2__HEADERS="{\"content-type\"=\"application/json\",\"x-mqtt-auth-token\"=\"$token\"}"
  export EMQX_AUTHENTICATION__2__BODY='{username="${username}",password="${password}",clientid="${clientid}"}'
  export EMQX_AUTHENTICATION__2__REQUEST_TIMEOUT=5s
fi

exec /usr/bin/docker-entrypoint.sh "$@"
