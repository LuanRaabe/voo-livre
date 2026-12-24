#!/usr/bin/env python3
"""Decodifica os .b64 (e .gz.b64, inclusive em partes .001/.002) desta pasta."""
import base64
import gzip
import re
from pathlib import Path

here = Path(__file__).parent
parts = {}
for f in sorted(here.rglob("*.b64*")):
    m = re.match(r"^(.*\.b64)(?:\.(\d+))?$", f.name)
    if not m:
        continue
    key = f.parent / m.group(1)
    parts.setdefault(key, []).append((int(m.group(2) or 0), f))
for key, chunks in sorted(parts.items()):
    raw = b"".join(f.read_bytes() for _, f in sorted(chunks))
    data = base64.b64decode(raw)
    if key.name.endswith(".gz.b64"):
        target = key.with_name(key.name[: -len(".gz.b64")])
        data = gzip.decompress(data)
    else:
        target = key.with_suffix("")
    target.write_bytes(data)
    print("restaurado", target.relative_to(here))
