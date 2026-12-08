#!/bin/sh
# Run this on a Mac, in the folder that holds the Lullaby-Shift-1.0.0-mac-*.zip files.
# It turns each zip into a .dmg. With no Apple Developer ID it signs the app "ad hoc",
# so players still see an "unidentified developer" warning the first time.
# With a Developer ID, set IDENTITY="Developer ID Application: Your Name (TEAMID)" first.
set -e
cd "$(dirname "$0")"
for z in Lullaby-Shift-*-mac-*.zip; do
  n="${z%.zip}"; rm -rf "$n"; mkdir "$n"; ditto -x -k "$z" "$n"
  codesign --force --deep --options runtime --sign "${IDENTITY:--}" "$n/Lullaby Shift.app"
  ln -s /Applications "$n/Applications"
  hdiutil create -volname "Lullaby Shift" -srcfolder "$n" -ov -format UDZO "$n.dmg"
  rm -rf "$n"
done
echo "Done. To notarize (needs an Apple Developer account): xcrun notarytool submit <file>.dmg --keychain-profile <profile> --wait, then xcrun stapler staple <file>.dmg"
