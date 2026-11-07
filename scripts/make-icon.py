#!/usr/bin/env python3
"""
Draws the app icon, src/icon.png (512x512): Earth's horizon from orbit with a sunrise flare,
to match the space wallpapers. Pillow + NumPy only.

  python3 scripts/make-icon.py
"""
import os

import numpy as np
from PIL import Image

SIZE = 512
SS = 4                      # supersampling for smooth edges
N = SIZE * SS
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))

y, x = np.mgrid[0:N, 0:N].astype(np.float32) / N   # 0..1

# Sky: deep navy at the top to near-black at the horizon.
top = np.array([10, 16, 44], np.float32)
low = np.array([3, 5, 14], np.float32)
img = top + (low - top) * np.clip(y / 0.7, 0, 1)[..., None]

# A few stars (fixed seed, so the icon is the same on every build).
rng = np.random.default_rng(7)
for _ in range(38):
    sx, sy = rng.uniform(0.06, 0.94), rng.uniform(0.05, 0.58)
    r = rng.uniform(0.0025, 0.006)
    b = rng.uniform(0.45, 1.0)
    d = np.sqrt((x - sx) ** 2 + (y - sy) ** 2)
    img += (255 * b * np.clip(1 - d / r, 0, 1) ** 2)[..., None]

# Planet: a big circle whose top edge curves across the lower third.
cx, cy, R = 0.5, 1.62, 1.0
dist = np.sqrt((x - cx) ** 2 + (y - cy) ** 2)
inside = dist < R
edge = R - dist                                     # >0 inside, distance from the rim

# Night side: dark blue, a touch lighter near the rim.
night = np.array([6, 14, 38], np.float32) + np.array([10, 30, 70], np.float32) * np.clip(1 - edge / 0.12, 0, 1)[..., None]
img = np.where(inside[..., None], night, img)

# Atmosphere: a thin bright blue line on the rim and a soft glow above it.
rim = np.exp(-((dist - R) / 0.006) ** 2)
glow = np.exp(-np.clip(dist - R, 0, None) / 0.05) * (dist >= R)
img += rim[..., None] * np.array([110, 190, 255], np.float32)
img += glow[..., None] * np.array([20, 70, 160], np.float32) * 0.9

# Sunrise flare where the rim crosses the middle, warm at the core.
fx, fy = 0.5, cy - R
fd = np.sqrt(((x - fx) / 1.0) ** 2 + ((y - fy) / 0.55) ** 2)
img += (np.exp(-(fd / 0.035) ** 2) * 255)[..., None] * np.array([1.0, 0.92, 0.75], np.float32)
img += (np.exp(-(fd / 0.12) ** 2) * 120)[..., None] * np.array([1.0, 0.7, 0.4], np.float32)
# Horizontal streak along the horizon.
streak = np.exp(-((y - fy) / 0.008) ** 2) * np.exp(-((x - fx) / 0.28) ** 2)
img += (streak * 200)[..., None] * np.array([1.0, 0.85, 0.7], np.float32)

big = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
out = big.resize((SIZE, SIZE), Image.LANCZOS)

# Name above the horizon, in Noto Sans, from the mask made by scripts/make-icon-text.py
# (red = "Claude", green = "SmartOS"). Without the mask the icon is the artwork alone.
text_path = os.path.join(ROOT, 'scripts', 'icon-text.png')
if os.path.exists(text_path):
    m = np.asarray(Image.open(text_path).convert('RGB'), np.float32) / 255
    a = np.asarray(out, np.float32)
    for channel, colour in ((0, (200, 212, 238)), (1, (255, 255, 255))):
        cover = m[..., channel][..., None]
        a = a * (1 - cover) + np.array(colour, np.float32) * cover
    out = Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8))
path = os.path.join(ROOT, 'src', 'icon.png')
out.save(path, optimize=True)
print('Wrote', path)
