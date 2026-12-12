# v2 graphics upgrade

Goal: look closer to the trailer's Blender cards, and run **better** on a mid phone, not worse. The trick that does both is
moving work from the phone's GPU every frame to Blender once, at build time: baked light, baked detail, decimated meshes.

## Baseline (v1.0.0, measured Dec 8 on `main` + this branch's docs, headless Chrome, after 4 s of play)

| Scene | Viewport | Draw calls | Triangles |
|---|---|---|---|
| Night 1, Ward C | 390x844 (phone portrait) | 73 | 175.7k |
| Night 3, Ward C | 390x844 | 68 | 181.1k |
| Night 5, pool rooms | 390x844 | 33 | 167.1k |
| Night 1, Ward C | 1280x720 | 98 | 176.2k |
| Night 5, pool rooms | 1280x720 | 33 | 167.1k |

No page errors in any run. Build size 1,848 KB. (SwiftShader can't give real GPU times; frame time is measured on the
Mac and an Android phone before and after each item, with `window.__perf`.)

**Targets for v2:** ≤ 60 draw calls and ≤ 120k triangles on the phone profile in every scene, 30+ fps on the mid-phone
profile, build ≤ 4 MB.

## The upgrade, in order of value

Each item: what changes, which tool does it, budget, and its check (shot-book "Check the result" style).

### 1. Baked light and AO for Ward C and the basement (Blender bake)
- Today every surface is lit live and ambient occlusion is a screen-space pass (desktop only). v2 bakes Cycles
  global illumination + AO from the fluorescent tubes and windows into a lightmap per cell type, so phones get soft
  bounce light and contact shadows for the cost of one texture read, and desktop can drop the SSAO pass.
- How: the world is generated in JS from a seed (`createWorld({ night, seed: n*31+7 })`), so export each night's geometry
  from the running game with `GLTFExporter` (headless Chrome, the trailer harness already drives the game), import it
  through the Blender MCP, bake (`art-src/ward_bake/build.py`), and write `uv2` lightmaps back as JPEG atlases.
- Budget: 4 atlases × 1024² JPEG ≈ 600 KB. Lights in the scene: unchanged or fewer.
- Check: a corner where wall meets floor is darker than the open wall in the baked frame; frame time on the mid phone
  is not higher than v1.
- **Done (Dec 12), Ward C and the basement, Nights 1-4.** Pipeline, all reproducible:
  1. `node scripts/export-ward.mjs out/ward_bake`: builds Night 1 (Ward C) and Night 3 (basement) in headless Chrome and
     exports every cell template: a `.glb` with the shell triangles to bake into plus every other opaque triangle as an
     occluder, and JSON with the shell charts, tubes and openings. 27 bakes cover 31 cell ids (cells with the same rects,
     like the gallery segments `galX1-4` and the stair landings, share one), 4,854 m² of shell at 19 texels/m (5.3 cm).
  2. `/tmp/bvenv/bin/python art-src/ward_bake/build.py out/ward_bake` (or `scripts/blender.sh`): Cycles CPU, 64 samples,
     three bakes per cell (AO 0.8 m; tube direct; tubes + openings direct and indirect), a masked blur as the denoise
     (bakes have none), about 20 s a cell, 9 min in all on 2 shared cores. Writes four 1024² RGB JPEG pages.
  3. `node scripts/bake-pack.mjs out/ward_bake`: bundles them into `src/mods/world/bake_data.js` (fails over 600 KB).
- **Why charts, not mesh UVs:** cells are generated from the seed, quality, night and run, so their meshes change.
  The bake is laid out on each template's *shell* instead (floor, ceiling and four walls of every rect: static in
  `cells.js`). At run time `src/mods/world/bake.js` gives every triangle on (or within 15 cm of) a shell plane an atlas
  uv from its position (`aBake`), so skirting, decals, castors and litter share the contact shadow of the surface they
  touch, and props read a neutral texel. A cell whose rects no longer match its bake signature simply isn't baked.
- **What a texel holds:** R = how much of the tubes' light really arrives (Cycles direct light divided by the same tubes'
  unshadowed irradiance, so soft shadows under beds and desks) x (0.6 + 0.4 AO); G = AO x Cycles bounce light (tubes +
  the night through windows, louvres and the open gallery side). In the surface shader R scales the tubes' live diffuse
  light and G the ambient and bounce. They are ratios, so flicker, dead tubes and blackouts stay live. No new lights,
  no new draw calls, one extra texture read; one extra shader variant (`lsw-surface-bake`).
- Desktop SSAO drops from 0.85 to 0.5 strength when the night is baked (`main.js`, one line); phones never had it.
- `?bake=0` gives the v1 look for comparisons.
- **Size: +466 KB** in the build (pages 69 + 85 + 105 + 86 KB JPEG, base64). Build 2,318 KB.
- **Check** (`node scripts/check-ward-bake.mjs`, Night 1 Ward C, 390x844, 4 s of play then the phone lowered and the eye
  tipped at the station wall; stills `art-src/ward_bake/check-*.jpg`). Brightness is read off the still itself at pixels
  whose camera ray hits a wall within 15 cm of the floor ("corner") or 1.0-1.8 m up ("open wall"):

  | Profile | | Draw calls | Triangles | Baked meshes | Corner | Open wall | Corner / open |
  |---|---|---|---|---|---|---|---|
  | desktop | before | 73 | 175,652 | 0 / 149 | 21.9 | 66.7 | 0.33 |
  | desktop | after | 73 | 175,652 | 72 / 149 | 12.3 | 65.5 | **0.19** |
  | phone (touch) | before | 68 | 99,470 | 0 / 148 | 36.7 | 72.2 | 0.51 |
  | phone (touch) | after | 68 | 99,470 | 71 / 148 | 17.2 | 69.6 | **0.25** |

  Wall meets floor is darker than open wall in the after frames: the ratio falls from 0.33 to 0.19 (desktop) and 0.51 to
  0.25 (phone), while the open wall keeps its level. Draw calls and
  triangles are unchanged in every scene measured (also Night 3 and 4 at 390x844: 68 / 181.1k and 69 / 185.8k; Night 1
  at 1280x720: 98 / 176.2k, same with `?bake=0`). No page errors. Frame time on the Mac and a mid Android phone still
  to measure (SwiftShader can't).
- **Left / known limits:** the bake is from Night 1 (Ward C) and Night 3 (basement) props and tubes; later nights move
  some props and kill more tubes, so a shadow can sit where a prop no longer is (small: beds and desks don't move).
  Stairs (ramp rects) and props themselves (beds, lockers) are not baked; they keep v1's vertex AO. The basement cells
  are baked and load without errors, but the check stills are Ward C only. Pool rooms (Night 5, `createPoolrooms`)
  are a different module and not baked. GPU memory: four 1024² pages with mipmaps, about 22 MB.

### 2. Triangle budget (Blender decimate + LOD)
- 175k triangles is heavy for a phone. Hale (23k) and the Fish (31k) are full detail at any distance. Export both from the
  game, make LOD 1 and LOD 2 in Blender (Decimate, keeping the silhouette, eyes and face), and switch by distance.
  Same for repeated props (beds, lockers, fronds): instance them (`InstancedMesh`), which also cuts draw calls.
- Budget: phone profile ≤ 120k triangles, ≤ 60 calls.
- Check: Hale at 8 m in torchlight looks the same at LOD 1 as at LOD 0 in a side-by-side still.
- **Started (Dec 8):** `scripts/export-models.mjs` exports the game's own Fish and Hale to `.glb`, and
  `art-src/creature_lods/build.py` builds LOD 1 and LOD 2 in Blender 5.3 and renders a side-by-side check still
  (`art-src/creature_lods/check-*.jpg`).

  | Model | LOD 0 | LOD 1 (45%) | LOD 2 (12%) |
  |---|---|---|---|
  | Fish | 34,332 | 15,448 | 4,117 |
  | Fish, dead | 31,388 | 14,124 | 3,765 |
  | Hale, any night | 22,968 | 10,334 | 2,754 |

  What the check stills caught, both to fix before wiring LODs in:
  1. **Fish LOD 2 loses the lips and eyes.** Fine for its job (the Night 5 shadow under water), wrong anywhere the face
     shows. Use LOD 2 only in `shadow` mode.
  2. **Hale's re-exported LODs show his cap and a different head** from Night 3 on, where LOD 0 shows him bareheaded.
     The stage look is partly bone state, which the re-export doesn't carry. Fix: apply the stage pose to the mesh before
     decimating (one static LOD per stage), or decimate in the game from the stage's live geometry.
- Also true for every Blender use of these models: the game's surface look (ruled-paper scales, wet rot, skin detail)
  is drawn in shaders, so it does not travel in the `.glb`. Shots that show the creatures close (T2, K1) rebuild it as
  Blender materials, or bake it from the game first.

### 3. Hale's face: sculpt detail baked to a normal map
- The creatures README lists the limit: Hale's face is procedural, not a sculpt. v2 keeps his mesh and animation and adds
  a 512² normal + cavity map baked in Blender from a high-detail version. **Needs a base head model from Sajith**
  (or an agreed CC0 base): the cinema skill's rule is never to model a person from scratch.
- Budget: ≤ 150 KB.
- Check: at the jumpscare distance (25–40 cm), pores, lid edges and lip lines read in good light, and nothing swims
  when he turns his head.

### 4. Material detail: baked tileables (paper scales, wet plaster, terrazzo, zinc)
- Today textures are drawn on canvases at load. Blender's procedural shaders make richer versions (paper fibre, water
  stains, grout grime, rust), baked to small tiling albedo + normal pairs. The cinema skill's look rule: texture and light
  over clean surfaces. This also feeds the true form's paper-scale walls (FISH-TRUE-FORM.md, Night 3).
- Budget: 6 pairs × 256² ≈ 300 KB.
- Check: raking torchlight on a wall shows bump that moves with the light, not painted shading.

### 5. The Fish's true form
- New mesh with three LODs, built in `art-src/fish_true/`. See FISH-TRUE-FORM.md. Budget ≤ 700 KB, LOD 2 ≤ 3k triangles.

### 6. Look pass on post-processing (cinema skill house rules)
- Grain: v1 runs `uGrain 0.035` plus up to 0.04 with fear. The skill's first-learned lesson is "very little grain": drop
  the base to about 0.02 and keep the fear ramp.
- Glow: the skill bans the flat uniform halo; use a thin bright rim with haze falloff. Audit emissive props (exit signs,
  call lights, the phone) for halos, and keep bloom on bright things only.
- Haze: torch beams should read as cones (the skill's "invisible beams" fix). Try a cheap view-space cone on the phone
  torch in the dark corridors before any volumetric.
- Budget: no extra passes.
- Check: a dark corridor still frame: grain not visible at arm's length on a phone; the torch beam shows as a cone.

### 7. Prerendered dream plates
- The eight dream backdrops in `art/` are 20–30 KB JPEGs. Remake them as Blender renders through the cinema skill
  (reference frame, brief, test still), at 1920x1080 and JPEG ≈ 120 KB each, keeping the 2D canvas animation on top.
- Budget: 8 × 120 KB ≈ 1 MB, the largest single item. Fallback: 1280x720.

## Size budget

| Item | KB |
|---|---|
| v1 build | 1,848 |
| 1 Lightmaps | 466 (done) |
| 3 Hale normal map | 150 |
| 4 Tileables | 300 |
| 5 Fish true form | 700 |
| 7 Dream plates | +800 (net of the old ones) |
| **Total** | **≈ 4,400**: over the 4 MB target, so item 7 drops to 1280x720 or items ship in two updates |

## Order of work

1 and 2 first: they are where the frame time is won, and they prove the Blender → game pipeline. Then 6 (an afternoon,
no assets). Then 5 with the story work, 4 alongside it, and 3 when a base head model exists. 7 last.
