idf_component_register(
  SRCS "app_main.c" "app_link.c" "app_console.c" "app_offline.c" "app_ui.c" "app_fault.c" "app_ota.c" "app_setup.c" "app_clock.c"
  INCLUDE_DIRS "."
  REQUIRES yt_core yt_relay yt_pcnt yt_store yt_net yt_mqtt yt_reader yt_display yt_portal json esp_app_format app_update esp_http_client mbedtls esp_timer esp_driver_gpio esp_driver_uart esp_driver_i2c spi_flash
)

# Yalnız FW-1311 geri alma testi (make_ota_images.sh): onaylanmamış imaj açılışta çöker.
if(YT_TEST_CRASH_ON_BOOT)
  target_compile_definitions(${COMPONENT_LIB} PRIVATE YT_TEST_CRASH_ON_BOOT=1)
endif()
