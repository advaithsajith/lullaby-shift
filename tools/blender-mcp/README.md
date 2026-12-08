# Scales Blender MCP

Lets Claude build, check and render shots inside your Blender. Pairs with the `/fuckscales-blender` skill.

Two parts:

- **`addon/scales_blender_mcp.py`** is the Blender add-on. It listens on `127.0.0.1:9888` (your machine only).
- **`scales-blender-mcp`** is the MCP server that Claude talks to. It passes each call to the add-on.

## Setup (once)

1. **Blender 4.2 or newer** (free, blender.org).
2. **Add-on:** in Blender, go to Edit → Preferences → Add-ons → ⌄ menu → **Install from Disk**, pick `addon/scales_blender_mcp.py` and tick it on.
   Press **N** in the 3D view, open the **Scales MCP** tab and click **Start**. After this it starts on its own every time Blender opens.
3. **uv** (runs the MCP server, nothing else to install): https://docs.astral.sh/uv/
4. **Connect Claude:**

   Claude Code:
   ```
   claude mcp add blender -- uvx --from git+https://github.com/Ahmednadeem666/fuckscalesstyle#subdirectory=mcp scales-blender-mcp
   ```

   Claude Desktop: Settings → Developer → Edit Config, then add:
   ```json
   {
     "mcpServers": {
       "blender": {
         "command": "uvx",
         "args": ["--from", "git+https://github.com/Ahmednadeem666/fuckscalesstyle#subdirectory=mcp", "scales-blender-mcp"]
       }
     }
   }
   ```
   Restart Claude Desktop.

   Running from the unzipped folder instead of GitHub: replace the git URL with the folder path, e.g. `uvx --from /path/to/mcp scales-blender-mcp`.

## Tools

| Tool | What it does |
|---|---|
| `blender_status` | Is Blender connected; version, open file, ffmpeg present |
| `create_project` | `Downloads/<name>/` with `stills/`, `frames/`, saves the .blend there |
| `setup_shot` | 4K / 30 fps / Cycles defaults, seconds → frames, GPU, vertical, transparent |
| `run_python` | Runs bpy code in Blender; variables persist between calls |
| `scene_info` / `object_info` | What's in the scene, transforms, bounds, keyframes |
| `import_model` | .blend .fbx .glb .obj .usd .stl .ply; reports rig and missing textures |
| `add_haze` | Volume cube so light beams read |
| `finish_look` | Soft bloom + gentle vignette (works on Blender 4.2+ and 5.x) |
| `check_in_frame` | Text, labels and cards inside the frame at start / middle / end |
| `render_still` | Draft or final still, shown in chat; final also estimates the full render time |
| `viewport_snapshot` | Instant screenshot of the 3D view |
| `render_animation` | Renders frames in a separate Blender process (Blender stays usable) |
| `render_status` / `stop_render` | Progress, sec/frame, ETA, errors |
| `encode_video` | Frames → H.264 MP4 (ffmpeg, or Blender's video sequencer if ffmpeg is missing) |
| `list_fonts` | Fonts on your machine for text roles |

## Settings

- Port: change it in the add-on preferences, and set `SCALES_BLENDER_PORT` for the server to match.
- `SCALES_BLENDER_BIN`: path to the Blender executable for background jobs, only needed if Blender can't find itself.

## Safety

`run_python` runs code inside your Blender, the same way the Scripting tab does. The add-on only accepts connections from your own computer. Click **Stop** in the panel to cut Claude off.

MIT licence.
