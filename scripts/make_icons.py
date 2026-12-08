#!/usr/bin/env python3
"""Draw the PWA icons: a sun rising over green hills with a bird, as PNG (stdlib only).

Content stays inside the middle 80% so the 512px icon also works as "maskable".
"""
import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "app" / "public"
SS = 3  # samples per axis per pixel


def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def over(base, col, alpha):
    return mix(base, col, alpha)


def ring_top(x, y, cx, cy, r, w):
    """Upper half of a ring: one wing of the bird."""
    d = math.hypot(x - cx, y - cy)
    return y <= cy and abs(d - r) <= w / 2


def color(x, y):
    c = mix((255, 205, 120), (252, 139, 23), y)  # sky, warm to orange
    d = math.hypot(x - 0.5, y - 0.46)
    if d <= 0.27:
        c = over(c, (255, 248, 235), 0.22)  # halo
    if d <= 0.19:
        c = (255, 248, 235)  # sun
    if math.hypot(x - 0.62, y - 1.12) <= 0.52:
        c = (116, 168, 112)  # far hill
    if math.hypot(x - 0.24, y - 1.04) <= 0.44 or math.hypot(x - 0.80, y - 1.06) <= 0.40:
        c = (45, 106, 74)  # near hills
    if ring_top(x, y, 0.69, 0.27, 0.04, 0.012) or ring_top(x, y, 0.77, 0.27, 0.04, 0.012):
        c = (70, 44, 30)  # bird
    return c


def png(size):
    rows = []
    for py in range(size):
        row = bytearray([0])
        for px in range(size):
            r = g = b = 0.0
            for sy in range(SS):
                for sx in range(SS):
                    cr, cg, cb = color((px + (sx + .5) / SS) / size, (py + (sy + .5) / SS) / size)
                    r, g, b = r + cr, g + cg, b + cb
            n = SS * SS
            row += bytes((round(r / n), round(g / n), round(b / n)))
        rows.append(bytes(row))
    raw = zlib.compress(b"".join(rows), 9)

    def chunk(t, data):
        return struct.pack(">I", len(data)) + t + data + struct.pack(">I", zlib.crc32(t + data) & 0xFFFFFFFF)

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", raw) + chunk(b"IEND", b""))


OUT.mkdir(parents=True, exist_ok=True)
for name, size in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)]:
    (OUT / name).write_bytes(png(size))
    print(name)
