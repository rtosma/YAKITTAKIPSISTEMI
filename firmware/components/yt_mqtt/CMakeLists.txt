idf_component_register(
  SRCS "yt_mqtt.c"
  INCLUDE_DIRS "include"
  REQUIRES yt_core yt_net mqtt mbedtls esp_timer
)
