# Firmware çekirdeğinin (components/yt_core) bilgisayarda birim testleri.
#
# mbedTLS ve cJSON: ESP-IDF içindeyse (CI: espressif/idf imajı, IDF_PATH tanımlı) cihazdaki
# AYNI kaynaklar host için derlenir; değilse sistemdeki libmbedcrypto / libcjson aranır.
#
#   cmake -S firmware/test/host -B build/fw-host && cmake --build build/fw-host && ctest --test-dir build/fw-host
cmake_minimum_required(VERSION 3.16)
project(yt_core_host_tests C)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)

if(DEFINED ENV{IDF_PATH} AND EXISTS "$ENV{IDF_PATH}/components/mbedtls/mbedtls/CMakeLists.txt")
  set(ENABLE_PROGRAMS OFF CACHE BOOL "" FORCE)
  set(ENABLE_TESTING OFF CACHE BOOL "" FORCE)
  set(MBEDTLS_FATAL_WARNINGS OFF CACHE BOOL "" FORCE)
  add_subdirectory($ENV{IDF_PATH}/components/mbedtls/mbedtls mbedtls EXCLUDE_FROM_ALL)
  set(YT_MBEDCRYPTO mbedcrypto)
  message(STATUS "mbedTLS: ESP-IDF kaynağı ($ENV{IDF_PATH})")
else()
  find_library(YT_MBEDCRYPTO mbedcrypto REQUIRED)
  message(STATUS "mbedTLS: sistem kütüphanesi ${YT_MBEDCRYPTO}")
endif()

if(DEFINED ENV{IDF_PATH} AND EXISTS "$ENV{IDF_PATH}/components/json/cJSON/cJSON.c")
  add_library(yt_cjson STATIC $ENV{IDF_PATH}/components/json/cJSON/cJSON.c)
  target_include_directories(yt_cjson PUBLIC $ENV{IDF_PATH}/components/json/cJSON)
  set(YT_CJSON yt_cjson)
else()
  find_path(YT_CJSON_INC cJSON.h PATH_SUFFIXES cjson REQUIRED)
  find_library(YT_CJSON cjson REQUIRED)
  include_directories(${YT_CJSON_INC})
endif()

set(CORE ${CMAKE_CURRENT_SOURCE_DIR}/../../components/yt_core)

find_package(Python3 REQUIRED COMPONENTS Interpreter)
set(YT_MSG_JSON ${CMAKE_CURRENT_SOURCE_DIR}/../../../docs/operator/device-messages.json)
set(YT_MSG_OUT ${CMAKE_CURRENT_BINARY_DIR}/yt_messages)
add_custom_command(
  OUTPUT ${YT_MSG_OUT}/yt_messages_ids.h ${YT_MSG_OUT}/yt_messages_data.inc
  COMMAND ${Python3_EXECUTABLE} ${CORE}/gen_messages.py ${YT_MSG_JSON} ${YT_MSG_OUT}
  DEPENDS ${YT_MSG_JSON} ${CORE}/gen_messages.py VERBATIM)

add_executable(yt_core_tests
  test_main.c
  test_hmac.c
  test_flow.c
  test_session.c
  test_failopen.c
  test_persist.c
  test_api.c
  test_cmd.c
  test_rfid.c
  test_queue.c
  test_ui.c
  test_fault.c
  test_ota.c
  test_setup.c
  test_rtc.c
  ${CORE}/yt_hmac.c
  ${CORE}/yt_flow.c
  ${CORE}/yt_session.c
  ${CORE}/yt_failopen.c
  ${CORE}/yt_persist.c
  ${CORE}/yt_api.c
  ${CORE}/yt_cmd.c
  ${CORE}/yt_pn532.c
  ${CORE}/yt_rfid.c
  ${CORE}/yt_queue.c
  ${CORE}/yt_lists.c
  ${CORE}/yt_fb.c
  ${CORE}/yt_font8x16.c
  ${CORE}/yt_ui.c
  ${CORE}/yt_fault.c
  ${CORE}/yt_ota.c
  ${CORE}/yt_setup.c
  ${CORE}/yt_rtc.c
  ${YT_MSG_OUT}/yt_messages_ids.h
)
target_include_directories(yt_core_tests PRIVATE ${CORE}/include ${YT_MSG_OUT})
target_compile_options(yt_core_tests PRIVATE -Wall -Wextra -Werror -Wno-unused-parameter)
target_link_libraries(yt_core_tests PRIVATE ${YT_MBEDCRYPTO} ${YT_CJSON} m)

enable_testing()
add_test(NAME yt_core_tests COMMAND yt_core_tests)

# Ekran önizlemesi (FW-1316 saha görüntü kontrolü)
add_executable(yt_ui_preview ui_preview.c ${CORE}/yt_fb.c ${CORE}/yt_font8x16.c ${CORE}/yt_ui.c ${CORE}/yt_session.c
  ${YT_MSG_OUT}/yt_messages_ids.h)
target_include_directories(yt_ui_preview PRIVATE ${CORE}/include ${YT_MSG_OUT})
target_link_libraries(yt_ui_preview PRIVATE m)
add_dependencies(yt_ui_preview yt_core_tests)
