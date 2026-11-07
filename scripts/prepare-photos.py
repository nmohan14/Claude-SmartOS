#!/usr/bin/env python3
"""
Turns folders of photos into TV-ready images, with Python + Pillow + NumPy only (no Chrome, no
macOS tools), so it runs anywhere:

  python3 scripts/prepare-photos.py --wallpapers <folder> [--city <folder>]

  --wallpapers  Home backgrounds -> src/img/wallpapers/ + thumbs/, catalog src/js/wallpapers.js
  --city        screen saver photos -> src/img/city/, catalog src/js/screensaver-photos.js

Every image is cover-cropped to 1920x1080 with the readability scrim baked in, so the TV only ever
draws one plain JPEG (see the performance notes at the top of css/style.css). Titles come from
TITLES below or the file name; credits from Unsplash-style file names, or NASA for NASA files.
"""
import argparse
import json
import os
import re
import sys

import numpy as np
from PIL import Image, ImageOps

W, H = 1920, 1080
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))

# Friendly names, keyed by file name without extension. Unknown files get a name from the file.
TITLES = {
    # Your own photos (Unsplash)
    'aron-van-de-pol-hXOGHaGCtdA-unsplash': 'Spiral staircase',
    'ashim-d-silva-iHJOHaUD8RY-unsplash': 'Slot canyon',
    'denys-nevozhai-_QoAuZGAoPY-unsplash': 'City at night',
    'dino-reichmuth-kk3W5-0b6e0-unsplash': 'Starry peaks',
    'garrett-parker-DlkF4-dbCOU-unsplash': 'Mountain lake',
    'ian-dooley-DuBNA1QMpPA-unsplash': 'Hot air balloons',
    'iswanto-arif-OJ74pFtrYi0-unsplash': 'Ocean shore',
    'johannes-plenio-hvrpOmuMrAI-unsplash': 'Forest path',
    'jonatan-pie-h8nxGssjQXs-unsplash': 'Night sky',
    'nasa-Q1p7bh3SHj8-unsplash': 'Earth at night',
    'brady-bellini-_hpk_92Crhs-unsplash': 'Above the clouds',
    'daiwei-lu-tU7sNs6tmt8-unsplash': 'Moonrise over snow',
    'john-cobb-IE_sifhay7o-unsplash': 'Glacier fjord',
    'julien-moreau-688Fna1pwOQ-unsplash': 'Stepped tower',
    'lance-asper-7bBVx1dRYrk-unsplash': 'Coast road',
    'michael-durana-sYegwYtIqJg-unsplash': 'Rocky cove',
    'nattu-adnan-Ai2TRdvI6gM-unsplash': 'Ocean waves',
    'nitish-meena-RbbdzZBKRDY-unsplash': 'Sunset peaks',
    'samuel-scrimshaw-2oFdVd00xOg-unsplash': 'Alpine lake',
    'urban-vintage-78A265wPiO4-unsplash': 'Golden hills',
    # NASA wallpapers (scripts/get-photos.sh)
    'carina_nebula': 'Cosmic Cliffs',
    'PIA15985': 'Mystic Mountain',
    'PIA14444': 'Carina Nebula',
    'PIA17563': 'Crab Nebula',
    'as08-14-2383': 'Earthrise',
    'AS08-16-2593': 'Western Hemisphere',
    'as17-148-22727': 'The Blue Marble',
    'iss066e144602': 'Earth from the ISS',
    'art002e012273': 'Over the Moon',
    'limb': 'Edge of the atmosphere',
    'aurora': 'Aurora from orbit',
    # Screen saver cities (scripts/get-photos.sh)
    'los-angeles': 'Los Angeles',
    'long-beach': 'Long Beach',
    'las-vegas': 'Las Vegas',
    'denver': 'Denver',
    'tokyo': 'Tokyo',
    'chicago': 'Chicago',
    'new-york': 'New York',
    'new-york-2': 'New York',
    'el-paso': 'El Paso and Ciudad Juárez',
    'jeddah': 'Jeddah and Mecca',
    'british-isles': 'The British Isles',
    'paris': 'Paris',
    # Screen saver photos (Desktop/tv OS/Screensavers)
    'W39_Spitzer_WISE_desktop': 'Star nursery W39',
    'a-wispy-aurora-–-desktop-–-image-only': 'A wispy aurora',
    'all-in-a-days-work-–-desktop-–-image-only': 'Spacewalk',
    'aurora-glow-–-desktop-–-image-only': 'Aurora glow',
    'cotton-candy-skies-desktop-image-only-1': 'Cotton candy skies',
    'go-for-launch-desktop-image-only': 'Go for launch',
    'over-the-horizon-–-desktop-–-image-only': 'Over the horizon',
    'stormy-skies-–-desktop-–-image-only': 'Stormy skies',
    'waning-crescent-moon-–-desktop-–-image-only': 'Waning crescent moon',
    'wp2717121': 'Andromeda Galaxy',
    'wp8280844': 'Cosmic pillar',
    'wp8860769': 'Sunrise over Earth',
    'wp8860828': 'Iberian Peninsula at night',
    'wp8860847': 'City lights from orbit',
    'wp8860925': 'Nebula pillars',
}

# Day or night, for Background → Match time of day. Worked out from how bright the photo is;
# list a file here to override (file name without extension).
TIME = {
    # Space and night skies belong to the evening even when they are bright.
    'PIA14444': 'night',            # Carina Nebula
    'PIA15985': 'night',            # Mystic Mountain
    'carina_nebula': 'night',       # Cosmic Cliffs
    'art002e012273': 'night',       # Over the Moon
    'aurora': 'night',              # Aurora from orbit
    'dino-reichmuth-kk3W5-0b6e0-unsplash': 'night',   # Starry peaks
}
NIGHT_BELOW = 70   # mean brightness 0-255 of the cropped photo, before the scrim


def time_of_day(stem, img):
    if stem in TIME:
        return TIME[stem]
    grey = np.asarray(img.convert('L'), dtype=np.float32)
    return 'night' if grey.mean() < NIGHT_BELOW else 'day'


# Photos to leave out without deleting them from their folder (file name without extension).
SKIP = {
    'wp8860847',   # City lights from orbit: soft focus
}

# The 2008-era ISS city shots are dim and get brightened; other screen saver photos are left as is.
LIFT = {'los-angeles', 'long-beach', 'las-vegas', 'denver', 'tokyo', 'chicago', 'new-york',
        'new-york-2', 'el-paso', 'jeddah', 'british-isles', 'paris'}

# Crop focus (0..1 across, 0..1 down) for photos whose subject is off centre. Default centre.
FOCUS = {}

# Whole-globe photos are square: cropping to 16:9 would slice the planet, so these are shown whole
# at full height on black space instead. The value is where the globe's centre sits across the
# screen, nudged right of centre to clear the clock.
CONTAIN = {
    'AS08-16-2593': 0.58,
    'as17-148-22727': 0.58,
}


def credit(stem, city):
    m = re.match(r'^(.*)-[A-Za-z0-9_-]{11}-unsplash$', stem)
    if m:
        name = ' '.join(w[:1].upper() + w[1:] for w in m.group(1).split('-'))
        return name + ' on Unsplash'
    if city:
        return 'NASA / ISS crew' if stem in LIFT else ''
    return 'NASA'


def key_for(stem):
    return re.sub(r'[^a-z0-9]+', '-', stem.lower()).strip('-')[:40]


# Sources must already cover the full screen: an upscaled photo is a soft photo, which is exactly
# what a big 4K panel shows up. Anything smaller is skipped rather than stretched.
class TooSmall(Exception):
    pass


def cover(img, focus):
    """Scale down to cover 1920x1080, then crop around `focus`."""
    img = ImageOps.exif_transpose(img).convert('RGB')
    scale = max(W / img.width, H / img.height)
    if scale > 1.0:
        raise TooSmall('%dx%d is below 1920x1080' % (img.width, img.height))
    w, h = max(W, round(img.width * scale)), max(H, round(img.height * scale))
    img = img.resize((w, h), Image.LANCZOS)
    fx, fy = focus
    left = min(max(round(fx * w - W / 2), 0), w - W)
    top = min(max(round(fy * h - H / 2), 0), h - H)
    return img.crop((left, top, left + W, top + H))


def contain(img, x):
    """Fit the whole photo at full screen height on black, centred at `x` across."""
    img = ImageOps.exif_transpose(img).convert('RGB')
    scale = H / img.height
    if scale > 1.0:
        raise TooSmall('%dx%d is below 1080 tall' % (img.width, img.height))
    w = round(img.width * scale)
    img = img.resize((w, H), Image.LANCZOS)
    canvas = Image.new('RGB', (W, H), (0, 0, 0))
    left = min(max(round(x * W - w / 2), 0), max(W - w, 0))
    canvas.paste(img, (left, 0))
    return canvas


def lift(img):
    """Night photos from orbit are dim: stretch so the brightest lights reach near white, then
    lift the mid-tones a little. Capped so a nearly black frame is not turned into noise."""
    a = np.asarray(img, dtype=np.float32)
    # Old orbit cameras leave a coloured noise floor in the dark (purple, green). Setting each
    # channel's black point at its 40th percentile makes the empty dark neutral black again.
    floor = np.percentile(a.reshape(-1, 3), 40, axis=0)
    a = np.clip(a - floor, 0, 255)
    top = max(np.percentile(a, 99.7), 1.0)
    a = np.clip(a * min(240.0 / top, 2.5), 0, 255)
    a = 255.0 * (a / 255.0) ** 0.85
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def scrim(kind):
    """Darkness (0..1) per pixel. Same shape as scripts/prepare-wallpapers.mjs."""
    ys = np.linspace(0, 1, H)[:, None]
    xs = np.arange(W)[None, :]
    if kind == 'home':
        # Dark top-left behind the clock: ellipse 1300x700 at the corner, fading out by 70%.
        r = np.sqrt((xs / 1300.0) ** 2 + ((ys * H) / 700.0) ** 2)
        radial = 0.55 * np.clip(1 - r / 0.7, 0, 1)
        # Darker towards the bottom behind the tiles; light top-right for the weather.
        linear = np.interp(ys, [0, 0.30, 0.62, 1.0], [0.25, 0.30, 0.62, 0.82])
    else:
        # Screen saver: show off the photo; just enough at the bottom for the clock and caption.
        radial = np.zeros((H, W))
        linear = np.interp(ys, [0, 0.6, 1.0], [0.0, 0.08, 0.45])
    # Two layers composited over each other, as CSS stacks backgrounds.
    return 1 - (1 - radial) * (1 - np.broadcast_to(linear, (H, W)))


def bake(img, dark):
    a = np.asarray(img, dtype=np.float32) * (1 - dark[:, :, None])
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def photos(folder):
    names = sorted(f for f in os.listdir(folder) if re.search(r'\.(jpe?g|png|webp)$', f, re.I))
    return [os.path.join(folder, f) for f in names]


def process(folder, city):
    out_dir = os.path.join(ROOT, 'src/img', 'city' if city else 'wallpapers')
    thumb_dir = os.path.join(out_dir, 'thumbs')
    os.makedirs(thumb_dir, exist_ok=True)
    dark = scrim('saver' if city else 'home')
    catalog, seen = [], set()
    for path in photos(folder):
        stem = os.path.splitext(os.path.basename(path))[0]
        if stem in SKIP:
            print('skip  %s (in SKIP)' % stem)
            continue
        key = key_for(stem)
        if key in seen:
            continue
        seen.add(key)
        try:
            src = Image.open(path)
            if stem in CONTAIN:
                img = contain(src, CONTAIN[stem])
            else:
                img = cover(src, FOCUS.get(stem, (0.5, 0.5)))
            if city and stem in LIFT:
                img = lift(img)
        except Exception as e:  # a broken download should not stop the rest
            print('skip  %s (%s)' % (stem, e))
            continue
        rel = ('img/city/' if city else 'img/wallpapers/') + key + '.jpg'
        bake(img, dark).save(os.path.join(ROOT, 'src', rel), 'JPEG', quality=84, optimize=True, progressive=False)
        entry = {'key': key, 'title': TITLES.get(stem, stem.replace('-', ' ').replace('_', ' ').title()),
                 'file': rel, 'credit': credit(stem, city)}
        if not city:
            entry['time'] = time_of_day(stem, img)
            t = img.copy()
            t.thumbnail((320, 180), Image.LANCZOS)
            t.save(os.path.join(thumb_dir, key + '.jpg'), 'JPEG', quality=80)
            entry['thumb'] = 'img/wallpapers/thumbs/' + key + '.jpg'
        catalog.append(entry)
        print('ok    %-40s %-28s %s' % (rel, entry['title'], entry.get('time', '')))
    return catalog


def clear(folder):
    """Drop previously generated images so removed photos do not linger in the package."""
    for root, _, files in os.walk(folder):
        for f in files:
            if f.endswith('.jpg'):
                path = os.path.join(root, f)
                try:
                    os.remove(path)
                except PermissionError:
                    # Where deleting is not allowed, move it out of src/ (so it is not packaged).
                    rel = os.path.relpath(path, os.path.join(ROOT, 'src'))
                    dest = os.path.join(ROOT, '_to_delete', rel)
                    os.makedirs(os.path.dirname(dest), exist_ok=True)
                    os.replace(path, dest)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--wallpapers', required=True)
    ap.add_argument('--city')
    a = ap.parse_args()

    clear(os.path.join(ROOT, 'src/img/wallpapers'))
    walls = process(a.wallpapers, False)
    if not walls:
        sys.exit('No photos found in ' + a.wallpapers)
    with open(os.path.join(ROOT, 'src/js/wallpapers.js'), 'w') as f:
        f.write('/* Generated by scripts/prepare-photos.py. Unsplash License / NASA public domain. */\n')
        f.write('window.WALLPAPERS = ' + json.dumps(walls, indent=4, ensure_ascii=False) + ';\n')

    cities = []
    if a.city and os.path.isdir(a.city):
        clear(os.path.join(ROOT, 'src/img/city'))
        cities = process(a.city, True)
    with open(os.path.join(ROOT, 'src/js/screensaver-photos.js'), 'w') as f:
        f.write('/* Generated by scripts/prepare-photos.py. Cities at night from the ISS: NASA. */\n')
        f.write('window.SCREENSAVER_PHOTOS = ' + json.dumps(cities, indent=4, ensure_ascii=False) + ';\n')

    print('\n%d wallpapers, %d screen saver photos.' % (len(walls), len(cities)))


if __name__ == '__main__':
    main()
