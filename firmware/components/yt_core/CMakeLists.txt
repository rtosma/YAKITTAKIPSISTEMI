# Donanımdan bağımsız çekirdek (yalnızca mbedTLS). Bilgisayarda test: firmware/test/host
idf_component_register(
  SRCS "yt_hmac.c" "yt_flow.c" "yt_session.c" "yt_failopen.c" "yt_persist.c" "yt_api.c" "yt_cmd.c" "yt_pn532.c" "yt_rfid.c" "yt_queue.c" "yt_lists.c"
  INCLUDE_DIRS "include"
  REQUIRES mbedtls json
)
