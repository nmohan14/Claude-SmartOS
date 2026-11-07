#!/usr/bin/env python3
"""
Renders the app icon's name, "Claude" small over "SmartOS" large, in Noto Sans, into
scripts/icon-text.png. That file is a 512x512 mask: the red channel is the coverage of "Claude",
the green channel the coverage of "SmartOS". scripts/make-icon.py lays it over the artwork, so
the font is only needed when the text changes, not on every build.

  python3 scripts/make-icon-text.py "/path/to/NotoSans[wdth,wght].ttf"

Noto Sans: https://github.com/google/fonts/tree/main/ofl/notosans (SIL Open Font License).
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

SIZE, SS = 512, 4
N = SIZE * SS
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
FONT = sys.argv[1] if len(sys.argv) > 1 else 'NotoSans[wdth,wght].ttf'


def font(px, weight):
    f = ImageFont.truetype(FONT, px * SS)
    axes = [a['name'] for a in f.get_variation_axes()]
    f.set_variation_by_axes([weight if n == b'Weight' else 100 for n in axes])
    return f


def mask(text, f, top):
    """Coverage of `text`, horizontally centred, its ink starting `top` px from the top."""
    m = Image.new('L', (N, N), 0)
    d = ImageDraw.Draw(m)
    l, t, r, b = d.textbbox((0, 0), text, font=f)
    d.text(((N - (r - l)) / 2 - l, top * SS - t), text, font=f, fill=255)
    return m.resize((SIZE, SIZE), Image.LANCZOS), (b - t) / SS


small = font(40, 400)
large = font(84, 700)
claude, h = mask('Claude', small, 132)
smartos, _ = mask('SmartOS', large, 132 + h + 14)

out = Image.merge('RGB', (claude, smartos, Image.new('L', (SIZE, SIZE), 0)))
path = os.path.join(ROOT, 'scripts', 'icon-text.png')
out.save(path, optimize=True)
print('Wrote', path, os.path.getsize(path), 'bytes')
