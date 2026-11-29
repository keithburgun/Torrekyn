#!/usr/bin/env python3
"""Trinket icons: Keith's scroll (pink) for Lesser Trinkets and a blue hue-shifted copy for Greater ones.
Source: tools/ui_src/trinket_scroll.png (32x32). Writes tools/ui_src/native/ui/gem_{lesser,greater}.png; then run tools/upscale_ui.py.
The source runs from purple (hue ~270) to pink (~345); a plain rotation would turn the purple shadows green, so the hues are
remapped into blue instead: shadows to a deeper indigo-blue, highlights to a lighter sky blue."""
import colorsys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
src = Image.open(ROOT / 'tools/ui_src/trinket_scroll.png').convert('RGBA')
src.save(ROOT / 'tools/ui_src/native/ui/gem_lesser.png')
out = src.copy()
for y in range(src.height):
    for x in range(src.width):
        r, g, b, a = src.getpixel((x, y))
        if not a:
            continue
        h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
        if s > 0.08:
            deg = h * 360
            t = min(1, max(0, (deg - 270) / 75)) if deg >= 200 else 1
            h = (228 - 22 * t) / 360
        r2, g2, b2 = colorsys.hsv_to_rgb(h, s, v)
        out.putpixel((x, y), (round(r2 * 255), round(g2 * 255), round(b2 * 255), a))
out.save(ROOT / 'tools/ui_src/native/ui/gem_greater.png')
