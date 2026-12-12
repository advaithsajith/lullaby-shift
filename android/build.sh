#!/bin/sh
# usage: build.sh <game.html> <keystore> <storepass> <out.apk>
set -e
HERE=$(cd "$(dirname "$0")" && pwd); BT=/usr/lib/android-sdk/build-tools/debian; AJ=/usr/lib/android-sdk/platforms/android-23/android.jar
W=$(mktemp -d); mkdir -p "$W/gen" "$W/cls" "$W/assets"
cp "$1" "$W/assets/index.html"
aapt package -f -m -J "$W/gen" -M "$HERE/AndroidManifest.xml" -S "$HERE/res" -I "$AJ"
javac -nowarn -Xlint:-options --release 8 -classpath "$AJ" -d "$W/cls" "$W/gen/com/lullabyshift/game/R.java" "$HERE"/src/com/lullabyshift/game/*.java
"$BT/dx" --dex --output="$W/classes.dex" "$W/cls"
aapt package -f -M "$HERE/AndroidManifest.xml" -S "$HERE/res" -I "$AJ" -A "$W/assets" -F "$W/u.apk"
(cd "$W" && aapt add -f u.apk classes.dex >/dev/null)
zipalign -f -p 4 "$W/u.apk" "$W/a.apk"
apksigner sign --ks "$2" --ks-pass "pass:$3" --out "$4" "$W/a.apk"
apksigner verify --verbose "$4" | head -5
rm -rf "$W" "$4.idsig"
