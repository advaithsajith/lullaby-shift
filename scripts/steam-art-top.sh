#!/bin/sh
# usage: steam-art.sh <landscape key image> <portrait key image> <outdir>
set -e
L="$1"; V="$2"; O="$3"; mkdir -p "$O"
F='/usr/share/fonts/truetype/crosextra/Caladea-Regular.ttf'; C='#ece6d6'
cap() { # w h img gravity pointsize sub
  convert "$3" -resize "$1x$2^" -gravity center -extent "$1x$2" \
    \( -size "$1x$2" gradient:"#000c"-"#0000" \) -compose over -composite \
    -font "$F" -fill "$C" -gravity north -pointsize "$5" -annotate +0+$(( $2 / 9 )) 'Lullaby Shift' "$7"; }
cap 920 430 "$L" south 96 x "$O/header_capsule_920x430.png"
cap 462 174 "$L" center 58 x "$O/small_capsule_462x174.png"
cap 1232 706 "$L" south 132 x "$O/main_capsule_1232x706.png"
cap 748 896 "$V" south 104 x "$O/vertical_capsule_748x896.png"
cap 600 900 "$V" south 88 x "$O/library_capsule_600x900.png"
convert "$L" -resize '3840x1240^' -gravity center -extent 3840x1240 "$O/library_hero_3840x1240.png"
convert -size 1280x720 xc:none -font "$F" -fill "$C" -gravity center -pointsize 200 -annotate +0+0 'Lullaby Shift' -trim +repage -bordercolor none -border 20 "$O/library_logo.png"
convert "$L" -resize '1438x810^' -gravity center -extent 1438x810 -modulate 55 -blur 0x6 "$O/page_background_1438x810.png"
