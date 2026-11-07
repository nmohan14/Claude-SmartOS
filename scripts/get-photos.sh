#!/bin/sh
# Downloads the NASA photos this launcher uses (run on a computer with internet).
#   sh scripts/get-photos.sh [wallpaper folder]
# Home wallpapers (space, Earth from orbit) go to the folder given, default photos/raw/wallpapers,
# so they can sit next to your own photos. Screen saver cities at night from the ISS go to
# photos/raw/city.
# NASA imagery is generally not copyrighted (https://www.nasa.gov/nasa-brand-center/images-and-media/).
# Anything that fails to download is skipped; prepare-photos.py works with whatever arrived.
set -u
cd "$(dirname "$0")/.."

ASSETS=https://images-assets.nasa.gov/image
EOL=https://eol.jsc.nasa.gov/DatabaseImages/ESC/large

WALL_DIR=${1:-photos/raw/wallpapers}

get() { # folder name url [fallback-url]
    if [ "$1" = wallpapers ]; then out="$WALL_DIR/$2.jpg"; else out="photos/raw/$1/$2.jpg"; fi
    [ -s "$out" ] && { echo "have  $1/$2"; return; }
    for url in "$3" "${4:-}"; do
        [ -n "$url" ] || continue
        if curl -fsSL --retry 2 --max-time 120 -o "$out" "$url"; then echo "ok    $1/$2"; return; fi
    done
    rm -f "$out"; echo "skip  $1/$2"
}
nasa() { get wallpapers "$1" "$ASSETS/$1/$1~orig.jpg" "$ASSETS/$1/$1~large.jpg"; }
iss() { # folder name MISSION-E-FRAME
    m=${3%%-*}; get "$1" "$2" "$EOL/$m/$3.JPG"
}

mkdir -p "$WALL_DIR" photos/raw/city

# Home wallpapers
nasa carina_nebula
nasa PIA15985
nasa PIA14444
nasa PIA17563
nasa as08-14-2383
nasa AS08-16-2593
nasa as17-148-22727
nasa iss066e144602
nasa art002e012273
iss wallpapers limb ISS062-E-98264
iss wallpapers aurora ISS006-E-51573

# Screen saver cities
iss city los-angeles ISS016-E-27167
iss city long-beach ISS016-E-27162
iss city las-vegas ISS016-E-27168
iss city denver ISS016-E-26150
iss city tokyo ISS016-E-27586
iss city chicago ISS007-E-16525
iss city new-york ISS050-E-29655
iss city new-york-2 ISS026-E-26573
iss city el-paso ISS006-E-44123
iss city jeddah ISS016-E-16189
iss city british-isles ISS016-E-27034
get city paris https://www.nasa.gov/wp-content/uploads/2023/03/iss043e093480_lrg.jpg

echo
echo "Wallpaper folder now holds $(ls "$WALL_DIR" | wc -l | tr -d ' ') photos; $(ls photos/raw/city | wc -l | tr -d ' ') city photos."
