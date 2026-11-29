#!/usr/bin/env python3
"""FW-1316 — docs/operator/device-messages.json → C (derleme zamanında gömülür).

    gen_messages.py <device-messages.json> <çıktı dizini>

Üretilenler: yt_messages_ids.h (mesaj ve buzzer kimlikleri), yt_messages_data.inc (tablo).
Ekrana sığmayan satır, tekrarlanan kod ya da eksik alan derlemeyi DURDURUR.
"""
import json
import re
import sys
from pathlib import Path


def fail(msg):
    sys.exit(f"device-messages.json: {msg}")


def cstr(s):
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def main(src, out_dir):
    cat = json.loads(Path(src).read_text(encoding="utf-8"))
    cols, rows = cat["display"]["cols"], cat["display"]["rows"]
    holders = cat["placeholders"]
    if (cols, rows) != (16, 4):
        fail(f"ekran {cols}x{rows} desteklenmiyor (16x4 bekleniyor)")

    def expand(line):
        def sub(m):
            if m.group(1) not in holders:
                fail(f"bilinmeyen yer tutucu {{{m.group(1)}}}")
            return holders[m.group(1)]
        return re.sub(r"\{(\w+)\}", sub, line)

    buzz = list(cat["buzzer"])
    ids, seen_code, table = [], {}, []
    for m in cat["messages"]:
        mid, lines = m["id"], m["lines"]
        if mid in ids:
            fail(f"yinelenen mesaj {mid}")
        if not re.fullmatch(r"[A-Z][A-Z0-9_]*", mid):
            fail(f"geçersiz kimlik {mid}")
        if not 1 <= len(lines) <= rows:
            fail(f"{mid}: {len(lines)} satır")
        for line in lines:
            if len(expand(line)) > cols:
                fail(f"{mid}: ekrana sığmıyor: {line!r}")
        if m["buzzer"] not in buzz:
            fail(f"{mid}: bilinmeyen buzzer {m['buzzer']}")
        ids.append(mid)
        codes = m["source"].get("codes", [m["source"]["code"]])
        for c in codes:
            if c in seen_code:
                fail(f"{c} kodu iki mesajda: {seen_code[c]}, {mid}")
            seen_code[c] = mid
        padded = [cstr(x) for x in lines] + ["NULL"] * (rows - len(lines))
        table.append(f"    [YT_MSG_{mid}] = {{ {cstr(mid)}, {{ {', '.join(padded)} }}, YT_BUZZ_{m['buzzer']} }},")

    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    head = "/* gen_messages.py üretti — ELLE DEĞİŞTİRMEYİN (kaynak: docs/operator/device-messages.json) */\n"

    def write(name, text):
        p = out / name
        if not p.exists() or p.read_text(encoding="utf-8") != text:
            p.write_text(text, encoding="utf-8")

    write("yt_messages_ids.h", head + "#pragma once\n\ntypedef enum {\n"
          + "".join(f"    YT_MSG_{i},\n" for i in ids) + "    YT_MSG__COUNT\n} yt_msg_id_t;\n\ntypedef enum {\n"
          + "".join(f"    YT_BUZZ_{b},\n" for b in buzz) + "    YT_BUZZ__COUNT\n} yt_buzz_t;\n")
    codes = "".join(f"    {{ {cstr(c)}, YT_MSG_{m} }},\n" for c, m in sorted(seen_code.items()))
    patterns = "".join(
        f"    [YT_BUZZ_{b}] = {{ {{ {', '.join(str(int(x)) for x in v['pattern']) or '0'} }}, {len(v['pattern'])} }},\n"
        for b, v in cat["buzzer"].items())
    write("yt_messages_data.inc", head
          + "static const yt_msg_t MSGS[YT_MSG__COUNT] = {\n" + "\n".join(table) + "\n};\n\n"
          + "/* kod → mesaj, koda göre sıralı (ikili arama) */\n"
          + "static const struct { const char *code; yt_msg_id_t msg; } CODES[] = {\n" + codes + "};\n\n"
          + "static const yt_buzz_pattern_t BUZZ[YT_BUZZ__COUNT] = {\n" + patterns + "};\n")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
