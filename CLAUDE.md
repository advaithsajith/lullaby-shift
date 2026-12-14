# Lullaby Shift: working rules for Claude (v2)

Lullaby Shift is a first-person browser horror game (three.js 0.187, esbuild, one offline HTML file). v1.0.0 shipped from
`main`. Version 2 is built on the `v2` branch and has two goals: **a graphics upgrade that stays fast on a mid phone**, and
**the Fish's Lovecraftian true form** (players asked for more cosmic horror). The plan is in `docs/v2/`.

## The v2 toolset: use these for all art, cutscene and trailer work

| Tool | Where | Use it for |
|---|---|---|
| **cinema-skill** (`/cinema-skill`) | the user's Claude skills | Any rendered shot: trailer inserts, title and end cards, dream plates, store art, key art. Follow its method exactly: reference frame first, shot brief, build, one test still, then render. Its house rules apply to every Blender render in this repo. |
| **Blender MCP** (`blender` server) | `tools/blender-mcp/` (vendored, MIT), wired in `.mcp.json` | Driving the user's Blender live: building and checking scenes, `render_still`, `check_in_frame`, `add_haze`, `finish_look`, background renders, `encode_video`. |
| **Shot library** (40 recipes, L1.1 to L8.5) | `docs/v2/SHOTS.md` maps them; the PDF itself is in the project files (`lullaby-shift-v2/tool-sources/shot-library.pdf`) | Picking the structure, timings, light and traps for a 4K trailer or marketing shot. Cite the recipe id (e.g. `L8.5`) in every shot brief. |
| **Blender shot book** (51 prompts, Shot 01 to 51) | same; `blender-shot-book.pdf` | Short motion ideas and, above all, its **"Check the result" line**: every v2 shot and every scripted in-game camera beat gets one, and it is verified on rendered frames before showing anything. Match cuts use its overlay check (Shot 51). |

The PDFs and the skill are not committed (third-party, no licence for redistribution, and this repo is public).
Reference them by recipe id and quote only short lines.

## How the tools apply to a real-time game

The cinema skill was written for 4K Cycles video. Here it splits in two:

- **Rendered media** (trailer, shorts, cards, store art, prerendered dream plates): the skill applies as written:
  3840x2160, 30 fps, Cycles, under three hours a render, files in `~/Downloads/<shot>/` unless the user names a folder.
  Shorts are 2160x3840 recomposed, never cropped.
- **In-game assets** (meshes, baked lightmaps, baked textures): Blender is the authoring tool, not the renderer. Build
  with a script in `art-src/<asset>/build.py` (reproducible, like `src/mods/fauna/fauna.py`), export `.glb`, convert with
  `node scripts/glb2js.mjs`, and keep the game's rules: no network at run time, one draw call per creature where possible,
  30+ fps on a mid phone, portrait and landscape. The skill's *look* rules still apply (key + rim + fill, haze so beams
  read, thin rim not a halo, very little grain, texture over clean surfaces) and its *process* rules too (agree a
  picture first, prove it with one frame, check every named light is visible).

## House rules that bite in this project

- **Never model a hero creature or person from scratch** (cinema skill asset rule). Hale and the Fish exist as
  procedural models in `src/mods/creatures/`; export them from the running game with three's `GLTFExporter` and use that
  as the supplied model in Blender. For a new face sculpt, ask the user for a base model first.
- The Fish's true form is **never seen whole**. Scale comes from tiny things in a huge set (L8.5), haze and partial
  views. That is both the Lovecraftian rule and the skill's "treatment that hides the gap".
- One idea per shot; the camera always moves slowly; reveal one element at a time.
- Since 2.0 the game has gore (a decapitation in strobe light, blood, waterboarding, eye injury), and the store pages, README and in-game warning say so. Any new violent beat must be added to those warnings. Gentle Mode must always have a version that cuts away.
- All names, logos and text are original (St. Wren's, Ward C, Inspector Inkwell). No real brands, no other game's art.
- Story canon: `src/story.js`, `src/cutscenes.js`, `docs/v2/FISH-TRUE-FORM.md`.

## Commands

```sh
npm ci && npm run build                     # dist/index.html, the whole game in one file
scripts/blender.sh art-src/<asset>/build.py <out.glb> [render_dir]   # rebuild an asset headless
node scripts/glb2js.mjs <in.glb> <out.js> <EXPORT_NAME> --budget-kb=N   # bundle it, fail if over budget
```

Size budget: the v1 build is about 1.8 MB. v2 may grow to 4 MB total; every asset states its budget in `docs/v2/GRAPHICS.md`.
