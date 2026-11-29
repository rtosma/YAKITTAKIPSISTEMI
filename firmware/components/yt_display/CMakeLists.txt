idf_component_register(
  SRCS "yt_display.c" "yt_buzzer.c"
  INCLUDE_DIRS "include"
  REQUIRES yt_core esp_driver_i2c esp_driver_ledc esp_driver_gpio
)
