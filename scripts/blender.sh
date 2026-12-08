#!/usr/bin/env bash
# Run one of the art-src/ Blender scripts headless, so every v2 asset can be rebuilt from source without opening Blender.
#   scripts/blender.sh art-src/fish_true/build.py out/fish_true.glb [render_dir]
# Finds Blender on macOS, Linux or Windows (Git Bash). Override with BLENDER=/path/to/blender.
set -euo pipefail
script="${1:?usage: scripts/blender.sh <art-src/script.py> [args...]}"; shift
B="${BLENDER:-}"
if [ -z "$B" ]; then
  for c in /Applications/Blender.app/Contents/MacOS/Blender "$(command -v blender || true)" \
           "/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" "/c/Program Files/Blender Foundation/Blender 5.2/blender.exe"; do
    if [ -n "$c" ] && [ -x "$c" ]; then B="$c"; break; fi
  done
fi
[ -n "$B" ] || { echo "Blender not found. Install 4.2+ (5.2 LTS recommended) or set BLENDER=/path/to/blender" >&2; exit 1; }
echo "using $("$B" -b --factory-startup --version 2>/dev/null | head -1)"
exec "$B" -b --factory-startup --python-exit-code 1 --python "$script" -- "$@"
