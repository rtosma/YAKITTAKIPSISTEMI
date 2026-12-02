# Donanımdan bağımsız çekirdek (yalnızca mbedTLS). Bilgisayarda test: firmware/test/host
idf_component_register(
  SRCS "yt_hmac.c" "yt_flow.c" "yt_session.c" "yt_failopen.c" "yt_persist.c" "yt_api.c" "yt_cmd.c" "yt_pn532.c" "yt_rfid.c" "yt_queue.c" "yt_lists.c" "yt_fb.c" "yt_font8x16.c" "yt_ui.c" "yt_fault.c" "yt_ota.c" "yt_setup.c" "yt_rtc.c"
  INCLUDE_DIRS "include"
  REQUIRES mbedtls json
)

# Ekran mesajları tek kaynaktan derlemede gömülür (FW-1316 ↔ DOC-1207).
set(YT_MSG_JSON "${COMPONENT_DIR}/../../../docs/operator/device-messages.json")
set(YT_MSG_OUT "${CMAKE_CURRENT_BINARY_DIR}/yt_messages")
idf_build_get_property(python PYTHON)
add_custom_command(
  OUTPUT "${YT_MSG_OUT}/yt_messages_ids.h" "${YT_MSG_OUT}/yt_messages_data.inc"
  COMMAND ${python} "${COMPONENT_DIR}/gen_messages.py" "${YT_MSG_JSON}" "${YT_MSG_OUT}"
  DEPENDS "${YT_MSG_JSON}" "${COMPONENT_DIR}/gen_messages.py"
  VERBATIM)
add_custom_target(yt_messages DEPENDS "${YT_MSG_OUT}/yt_messages_ids.h" "${YT_MSG_OUT}/yt_messages_data.inc")
add_dependencies(${COMPONENT_LIB} yt_messages)
target_include_directories(${COMPONENT_LIB} PUBLIC "${YT_MSG_OUT}")
