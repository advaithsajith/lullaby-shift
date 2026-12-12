# Lullaby Shift

Five night shifts on Ward C of St. Wren's children's hospital. The call bells keep ringing from rooms that should be empty, a dead girl keeps texting your phone, and the porter is listening for your breath.

A first-person horror game with no gore, built with three.js. It runs in the browser on a phone or computer, and ships as desktop apps for Windows, Mac and Linux and as an Android app. Best played alone, in the dark, with headphones.

![Room 12 calling](docs/screenshots/01-room-12-calling.jpg)

## Play

**Play in your browser:** https://advaithsajith.github.io/lullaby-shift/ (Chrome, Edge or Firefox; headphones recommended)

Or download the latest build for your device from **[Releases](../../releases/latest)**:

| File | For | How to run it |
|---|---|---|
| `Lullaby-Shift-1.0.0-windows-x64.zip` | Windows 10/11 | Unzip, run "Lullaby Shift.exe". If SmartScreen warns, click "More info", then "Run anyway". |
| `Lullaby-Shift-1.0.0-mac-arm64.zip` | Macs with Apple silicon | Unzip, right-click the app, Open. |
| `Lullaby-Shift-1.0.0-mac-x64.zip` | Intel Macs | Same. |
| `Lullaby-Shift-1.0.0-linux-x64.tar.gz` | Linux | Extract, run `./lullaby-shift`. |
| `Lullaby-Shift-1.0.0-android.apk` | Android 6 and later | Open the file, allow "install unknown apps". |
| `lullaby-shift-1.0.0-web.zip` | Any modern browser | Unzip and open `index.html` in Chrome, Edge or Firefox. No internet needed. |

**The microphone is optional.** With your permission the game listens for your breathing, so you can hold your breath to hide. Nothing is recorded or sent anywhere.

## Content warning

This game contains: eating disorders, child abduction, stalking, body horror and decay, death of a child (implied), death of the main character, graphic violence (a decapitation, shown in strobe light), torture (waterboarding), blood, flashing images, eye injury, self-harm (referenced), medical settings and institutional neglect. It never shows how to restrict food or hurt yourself. Need to talk to someone? [findahelpline.com](https://findahelpline.com)

## Screenshots

| | |
|---|---|
| ![Hale in the corridor](docs/screenshots/02-hale-in-the-corridor.jpg) | ![Hale chase](docs/screenshots/05-hale-chase.jpg) |
| ![The fish breaches](docs/screenshots/06-the-fish-breaches.jpg) | ![Dream: desolate world](docs/screenshots/08-dream-desolate-world.jpg) |

## Build from source

Needs Node.js 20 or later.

```sh
npm ci
npm run build        # writes dist/index.html, a single self-contained offline file
```

Open `dist/index.html` in a browser to play.

To build every package (web zip, Windows, Mac, Linux, Android):

```sh
KEYSTORE=/path/to/lullaby-shift-release.jks STOREPASS=... scripts/build-all.sh out
```

Android needs the Android SDK build tools. The Android release signing key is **not** in this repository; keep it backed up privately, because every future update must be signed with the same key. Without `KEYSTORE` the script skips Android. On a Mac, `scripts/make-dmg-on-mac.command` signs the Mac apps and makes `.dmg` files.

## Layout

| Path | What |
|---|---|
| `src/main.js` | Game entry point and main loop |
| `src/story.js`, `src/cutscenes.js` | The five nights, phone messages and endings |
| `src/mods/world` | Ward C: level cells, materials, post-processing |
| `src/mods/poolrooms` | The pool rooms and water shaders |
| `src/mods/creatures` | Hale the porter and the fish |
| `src/mods/fauna` | Small creatures (`fauna.py` generates `fauna.glb`) |
| `src/mods/body` | Mara's hands and body |
| `src/mods/movement` | Walking, crouching, hiding in lockers and under beds |
| `src/mods/audio` | Procedural sound, music and the breathing microphone |
| `src/mods/dreams` | Dream sequences between shifts |
| `art/` | Dream backdrops and app icons |
| `template.html` | Page shell the bundle is injected into |
| `desktop/` | Electron wrapper for Windows, Mac and Linux |
| `android/` | Android WebView wrapper |
| `scripts/` | Packaging and store-art scripts |
| `docs/STORE-PAGE.md` | Store page copy for itch.io and Steam |

## License

Copyright © 2026 Sajith Kumar. All rights reserved. The source is public to read and learn from, but it is not open source: please ask before reusing the code, art or story.
