idf_component_register(
  SRCS "yt_portal.c"
  INCLUDE_DIRS "include"
  EMBED_TXTFILES "portal.html"
  REQUIRES esp_http_server
  PRIV_REQUIRES yt_core yt_net lwip
)
