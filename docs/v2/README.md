# Lullaby Shift v2: tools and pipeline

v2 has two goals: a **graphics upgrade that stays fast on a mid phone**, and the **Fish's true form**. Both are built with
four new tools: the cinema skill, the Scales Blender MCP, the 4K shot recipe library and the Blender shot book.

| Doc | What |
|---|---|
| [FISH-TRUE-FORM.md](FISH-TRUE-FORM.md) | The Lovecraftian true form: design, where it appears, how it is built |
| [GRAPHICS.md](GRAPHICS.md) | The graphics upgrade, item by item, with frame-time and file-size budgets |
| [SHOTS.md](SHOTS.md) | Every v2 shot (in-game beats, cutscenes, trailer, store art), each tied to a recipe and a check |
| [../../CLAUDE.md](../../CLAUDE.md) | Standing rules for Claude when working on v2 |

## One-time setup (on the Mac)

1. **Blender 5.2 LTS** (or 4.2+) from blender.org, in `/Applications`.
2. **The add-on:** Blender → Edit → Preferences → Add-ons → ⌄ → Install from Disk → `tools/blender-mcp/addon/scales_blender_mcp.py`,
   tick it. In the 3D view press **N**, open **Scales MCP**, click **Start** (it auto-starts after that). It listens on
   `127.0.0.1:9888` only.
3. **uv** (runs the MCP server): `curl -LsSf https://astral.sh/uv/install.sh | sh`
4. **Claude Code** picks the server up from `.mcp.json` when you open this repo (approve it once). For Claude Desktop, add
   the same entry under Settings → Developer → Edit Config, with the full path to `tools/blender-mcp`.
   We run it from the vendored folder, not from the GitHub URL in its README, so a change upstream can't change what runs.
5. **The cinema skill** is already in your Claude skills (`/cinema-skill`). Higgsfield is optional: without it the skill
   takes its "Blender only" route and leans on the test still.
6. Check: ask Claude to call `blender_status`. It reports the Blender version, the open file and whether ffmpeg exists.

## Where each tool sits in the pipeline

```
                 ┌──────────── reference frame (Higgsfield, optional) ─────────────┐
 idea ─► recipe (shot library L#.# / shot book ##) ─► shot brief (cinema skill format)
                                                         │
          ┌──────────────────────────────────────────────┴─────────────────────────┐
          ▼                                                                        ▼
  IN-GAME ASSET                                                          RENDERED MEDIA
  art-src/<asset>/build.py  (bpy script, reproducible)                   Blender scene via the MCP
  Blender MCP: build, render_still, check, iterate live                  setup_shot → build → check_in_frame
  scripts/blender.sh → .glb                                              render_still (approve) → render_animation
  scripts/glb2js.mjs --budget-kb → src/mods/<module>/models.js           → encode_video → ~/Downloads/<shot>/
  in-engine "Check the result" on real frames (headless Chrome)          trailer edit (trailers/source/edit.py)
```

**Cinema skill** sets the method for everything: agree a picture, write the brief, build, prove it with one frame, then
render. Its house rules (key/rim/fill, haze, thin rim not halo, low grain, slow camera, one idea per shot) are the v2 look.

**Blender MCP** is how Claude works in Blender: `run_python` for each build step, `render_still(quality='draft')` while
iterating, `check_in_frame` for any text, `add_haze`/`finish_look` for the look, `render_animation` + `render_status` +
`encode_video` for media. For game assets the same session is used to iterate; the final asset is always saved back into
`art-src/<asset>/build.py` so it rebuilds without the MCP.

**Shot library** (40 recipes) gives trailer and marketing shots their structure, timings and traps. **Shot book**
(51 prompts) gives short motion ideas and the "Check the result" habit. Both are mapped shot by shot in
[SHOTS.md](SHOTS.md).

## Folders added in v2

| Path | What |
|---|---|
| `.mcp.json` | The `blender` MCP server, run from the vendored copy |
| `tools/blender-mcp/` | Scales Blender MCP 1.0.0, vendored unchanged (see its `NOTICE.md`) |
| `scripts/blender.sh` | Run an `art-src/` script headless: finds Blender on macOS, Linux or Windows |
| `scripts/export-models.mjs` | Exports the game's own Fish and Hale (Nights 1–4) as `.glb`: the supplied models for Blender |
| `scripts/glb2js.mjs` | `.glb` → bundled ES module, with a size budget. Verified byte-identical on `fauna.glb` |
| `art-src/` | One folder per Blender-built asset (`build.py`, `brief.md`, check stills). First one: `creature_lods/` |

The original tool files (skill zip, MCP zip, both PDFs) are kept privately in the project files under
`lullaby-shift-v2/tool-sources/`, not in this public repo.
