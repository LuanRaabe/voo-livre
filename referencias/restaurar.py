#!/usr/bin/env python3
"""Decodifica os .b64 desta pasta para os arquivos originais."""
import base64
from pathlib import Path

here = Path(__file__).parent
for b64 in sorted(here.rglob("*.b64")):
    target = b64.with_suffix("")
    target.write_bytes(base64.b64decode(b64.read_bytes()))
    print("restaurado", target.relative_to(here))
