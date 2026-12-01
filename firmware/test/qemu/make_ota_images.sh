#!/usr/bin/env bash
# FW-1311 uçtan uca testinin güncelleme imajları: sdkconfig.qemu derlemesinden, yalnız sürüm
# (ve çöken imajda tek bir derleme tanımı) değiştirilerek üretilir.
#
#   . "$IDF_PATH/export.sh" && bash firmware/test/qemu/make_ota_images.sh /tmp/bq /fw
#
# Çıktı: ota-1.1.0.bin (sağlam), ota-1.2.0.bin (açılışta çöker), ota-1.3.0.bin (sağlam)
set -euo pipefail

BUILD=${1:?kullanım: make_ota_images.sh <qemu build dizini> <çıktı dizini>}
OUT=${2:?çıktı dizini}
cd "$(dirname "$0")/../.."

build() { # sürüm, açılışta çöksün mü
  YT_FW_VERSION=$1 idf.py -B "$BUILD" -D SDKCONFIG="$BUILD/sdkconfig" \
    -D SDKCONFIG_DEFAULTS="sdkconfig.defaults;sdkconfig.qemu" -D YT_TEST_CRASH_ON_BOOT="$2" \
    reconfigure build > "$BUILD.ota.log" 2>&1 || { tail -60 "$BUILD.ota.log"; exit 1; }
  cp "$BUILD/yakittakip_pump.bin" "$OUT/ota-$1.bin"
}

build 1.1.0 0
build 1.2.0 1
build 1.3.0 0
echo "güncelleme imajları hazır: $OUT/ota-*.bin"
