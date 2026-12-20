"""PlatformIO ön adımı (platformio.ini → extra_scripts). idf.py derlemesinde kullanılmaz.

1. Yerel ayar: Türkçe yerel ayarda (tr_TR) Xtensa assembler'ı 'I' harfli yazmaçları tanımaz (I → ı):
   "unknown opcode or format name 'rsr.CONFIGID0'". Derleme araçları bu yüzden C.UTF-8 ile çalışır.
2. Ekran mesajları: PlatformIO, ESP-IDF projesini CMake'in dosya listesinden kendi derler ve
   add_custom_command adımlarını çalıştırmaz. components/yt_core/CMakeLists.txt'teki gen_messages.py
   adımı burada, aynı çıktı dizinine (CMAKE_CURRENT_BINARY_DIR/yt_messages) koşturulur.
"""
import os
import subprocess
from pathlib import Path

Import("env")  # noqa: F821 — SCons sağlar

os.environ["LC_ALL"] = "C.UTF-8"
env["ENV"]["LC_ALL"] = "C.UTF-8"  # noqa: F821

project = Path(env.subst("$PROJECT_DIR"))  # noqa: F821
out = Path(env.subst("$BUILD_DIR")) / "esp-idf" / "yt_core" / "yt_messages"  # noqa: F821
out.mkdir(parents=True, exist_ok=True)
subprocess.run(
    [
        env.subst("$PYTHONEXE"),  # noqa: F821
        str(project / "components" / "yt_core" / "gen_messages.py"),
        str(project.parent / "docs" / "operator" / "device-messages.json"),
        str(out),
    ],
    check=True,
)
