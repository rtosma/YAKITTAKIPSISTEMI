idf_component_register(
  SRCS "yt_store.c"
  INCLUDE_DIRS "include"
  REQUIRES yt_core nvs_flash esp_partition
)
