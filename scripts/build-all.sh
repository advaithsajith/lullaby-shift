#!/bin/sh
# Build every Lullaby Shift package from this repo.
# usage: KEYSTORE=/path/release.jks STOREPASS=... scripts/build-all.sh <outdir>
# Needs: Node 20+, zip, and for Android the Android SDK tools (aapt, dx, zipalign, apksigner).
# The Android release key is NOT in this repo. Keep it backed up privately.
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd); O=$(mkdir -p "$1" && cd "$1" && pwd); V=1.0.0
cd "$ROOT" && npm ci && npm run build
H="$ROOT/dist/index.html"
mkdir -p "$O/desktop" "$O/android" "$O/web"
# Browser build: index.html at the zip root (itch.io, GitHub Pages)
T=$(mktemp -d); cp "$H" "$T/index.html"; (cd "$T" && rm -f "$O/web/lullaby-shift-$V-web.zip" && zip -q9 "$O/web/lullaby-shift-$V-web.zip" index.html); rm -rf "$T"
# Desktop (Electron)
cp "$H" "$ROOT/desktop/app/index.html"
(cd "$ROOT/desktop" && npm i --no-save @electron/packager && node pack.mjs >/dev/null)
cd "$ROOT/desktop/out"
rm -f "$O"/desktop/*
(cd "Lullaby Shift-win32-x64" && zip -qry "$O/desktop/Lullaby-Shift-$V-windows-x64.zip" .)
tar czf "$O/desktop/Lullaby-Shift-$V-linux-x64.tar.gz" "Lullaby Shift-linux-x64"
for a in x64 arm64; do (cd "Lullaby Shift-darwin-$a" && zip -qry "$O/desktop/Lullaby-Shift-$V-mac-$a.zip" "Lullaby Shift.app"); done
# Android (signed with your private release key)
if [ -n "$KEYSTORE" ] && [ -n "$STOREPASS" ]; then
  rm -f "$O"/android/*
  "$ROOT/android/build.sh" "$H" "$KEYSTORE" "$STOREPASS" "$O/android/Lullaby-Shift-$V-android.apk" >/dev/null
  rm -f "$O"/android/*.idsig
else
  echo "Skipping Android: set KEYSTORE and STOREPASS to sign the APK."
fi
ls -la "$O"/*/
