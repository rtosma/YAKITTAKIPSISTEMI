idf_component_register(
  SRCS "yt_net.c" "yt_http.c"
  INCLUDE_DIRS "include"
  REQUIRES yt_core esp_netif esp_event esp_wifi esp_eth esp_http_client mbedtls
  PRIV_REQUIRES esp_timer
)

# QEMU: her resetten önce esp_timer alarmını sustur (bkz. yt_net.c, __wrap_esp_restart_noos).
if(CONFIG_YT_NET_OPENETH)
  target_link_libraries(${COMPONENT_LIB} INTERFACE "-Wl,--wrap=esp_restart_noos")
endif()

# FW-1307: kurum içi (özel) CA — idf.py -D YT_TLS_CA_FILE=/yol/ca.pem build. Verilirse sunucu, broker ve
# OTA sertifikaları YALNIZCA bu CA'ya göre doğrulanır; verilmezse ESP-IDF kök paketi (herkese açık CA'lar).
# Önbellekte kalır: kaldırmak için -D YT_TLS_CA_FILE= ile derleyin.
if(YT_TLS_CA_FILE)
  if(NOT EXISTS "${YT_TLS_CA_FILE}")
    message(FATAL_ERROR "YT_TLS_CA_FILE bulunamadı: ${YT_TLS_CA_FILE}")
  endif()
  target_add_binary_data(${COMPONENT_LIB} "${YT_TLS_CA_FILE}" TEXT RENAME_TO yt_tls_ca_pem)
  target_compile_definitions(${COMPONENT_LIB} PRIVATE YT_TLS_CUSTOM_CA=1)
endif()
