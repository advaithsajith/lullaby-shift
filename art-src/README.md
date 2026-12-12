# art-src: Blender sources for v2 assets

One folder per asset or shot. Each holds a `build.py` that rebuilds it headless with no manual steps (the same pattern as
`src/mods/fauna/fauna.py`), plus its `brief.md` (cinema skill shot-brief format, see `docs/v2/SHOTS.md`) and the check
stills that were approved.

| Folder | What | Status |
|---|---|---|
| `creature_lods/` | LOD 1 and LOD 2 for the Fish and Hale, from the game's own exported models | Built and checked; two issues open (docs/v2/GRAPHICS.md item 2) |
| `tileables/` | Six seamless 256² albedo + normal pairs (paper scales, wet plaster, terrazzo, concrete, pool tile, zinc) baked from Blender node shaders into `src/mods/world/tileables-data.js`; `check.mjs` renders the torch and Night 3 check stills | Built and checked Dec 12 (GRAPHICS item 4) |
| `lure_reveal/` | Reference frames for The Lure: the reveal's hero frame (`ref_frame.py`) and the pool-grate eye (`ref_grate.py`), with briefs | First stills rendered Dec 8, waiting for approval |
| `fish_true/` | The Lure's true form, 3 LODs in one `.glb` (`build.py`, bpy), and the in-game shot-book checks (`check.mjs`, stills, `check-report.json`) | In game on `v2-true-form`, Dec 12 |

Workflow:
1. `node scripts/export-models.mjs out/models` exports the game's creatures as `.glb` (the supplied models).
2. Iterate live in Blender through the Blender MCP (`run_python`, `render_still(quality='draft')`).
3. Save the result as `build.py`, then rebuild headless: `scripts/blender.sh art-src/<asset>/build.py ...`
4. `node scripts/glb2js.mjs <in.glb> src/mods/<module>/models.js <NAME> --budget-kb=N`
