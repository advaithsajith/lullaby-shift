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

### 2. Triangle budget (Blender decimate + LOD) — **done (Dec 12, branch `v2-lods`)**
- 175k triangles was heavy for a phone. Hale (23k) and the Fish (31k) were full detail at any distance; repeated props
  were drawn once per cell per material.
- Budget: phone profile ≤ 120k triangles, ≤ 60 calls. **Bundle: +234 KB** (`src/mods/creatures/lods_data.js`, limit
  `--budget-kb=250`); build 1,848 → 2,088 KB.
- Check: Hale at 8 m in torchlight looks the same at LOD 1 as at LOD 0 in a side-by-side still. **Passed** (below).

**Result, measured like the baseline** (`node scripts/perf.mjs`, headless Chrome, `window.__perf` after 4 s; `TOUCH=1`
emulates a touch phone, which also switches the game to its phone quality):

| Scene | Viewport | Calls before → after | Triangles before → after |
|---|---|---|---|
| Night 1, Ward C | 390x844 | 73 → **50** | 175.7k → **22.1k** |
| Night 3, Ward C | 390x844 | 68 → **45** | 181.1k → **27.5k** |
| Night 5, pool rooms | 390x844 | 33 → **32** | 167.1k → **13.5k** |
| Night 1, Ward C | 1280x720 | 98 → **59** | 176.2k → **22.6k** |
| Night 3, Ward C | 1280x720 | 100 → **60** | 182.1k → **28.5k** |
| Night 1 / 3 / 5, touch phone | 390x844 | 68 / 64 / 30 → **45 / 41 / 29** | 99.5k / 102.0k / 94.7k → **17.9k / 20.4k / 13.1k** |
| Night 1 / 3 / 5, touch phone | 844x390 (landscape) | → **56 / 54 / 29** | → **18.3k / 21.3k / 13.1k** |
| Night 1, Hale at 3 m / 9 m / 20 m | 390x844 | 56 | 45.1k / 32.7k (LOD 1) / 25.4k (LOD 2) |

No page or console errors in any run. Where it came from:

1. **The floor leaves (most of it).** `body/index.js` drew all 3,200 leaf instances (153.6k triangles) every frame and
   hid the ones off a leafy floor by scaling them to 0. Shown leaves are now packed into the first `mesh.count` slots,
   so only they are drawn (in the gallery: 247 leaves; on a tiled ward floor: none, and no draw call).
2. **Creature LODs** (`art-src/creature_lods/build.py`, `src/mods/creatures/lod.js`). Hale: LOD 1 from 7 m, LOD 2 from
   16 m. The Fish's body: LOD 1 past 2.2 body lengths; **LOD 2 only in `shadow` mode** (fix 1 from Dec 8), where its
   eyes, murk and distance hide the lips. The Fish's eyes (the Foresight canvases) are separate meshes and never change.

   | Model (tier) | LOD 0 | LOD 1 | LOD 2 |
   |---|---|---|---|
   | Hale, desktop (q1) | 22,888 | 10,480 (46%) | 3,177 (14%) |
   | Hale, phone (q0.5) | 11,968 | 5,473 (46%) | 1,679 (14%) |
   | Fish body, desktop | 31,388 | 13,188 (42%) | 3,968 (13%) |
   | Fish body, phone | 18,520 | 7,783 (42%) | 2,393 (13%) |

   **Fix 2 from Dec 8 (Hale's cap and head from Night 3):** neither of the two suggested fixes. The LODs are made from
   the game's *own unposed* vertex buffers (`scripts/export-models.mjs … hale_src_q1 hale_src_q05 fish_src_q1
   fish_src_q05`) and every LOD vertex is snapped back to a LOD 0 vertex, so a LOD is only an **index list** over LOD 0's
   vertex buffer. It shares LOD 0's skin weights, masks, skeleton and shader material, so the stage look (cap bone,
   stage scale, jaw split, rot, gills, moss), every pose, blink, twitch and the eye-shine are the live ones at every LOD,
   with one LOD set for all five stages, and the file holds no positions (index lists, delta + varint coded: 175 KB).
   Blender's Collapse decimate runs per connected island, with face, lips and eye-socket vertices weighted to collapse
   last, X symmetry, and Hale's eyeballs kept whole (decimating the pupil pole lost his eye-shine at 8 m in the Night 4
   still). Each set stores its vertex count; if `hale.js`/`fish.js` geometry changes, the game warns and draws LOD 0
   until `build.py` is re-run.

   Rebuild: `node scripts/export-models.mjs out/lodsrc hale_src_q1 hale_src_q05 fish_src_q1 fish_src_q05`, then
   `scripts/blender.sh art-src/creature_lods/build.py out/lodsrc out/creature_lods.glb`, then
   `node scripts/glb2js.mjs out/creature_lods.glb src/mods/creatures/lods_data.js CREATURE_LODS_GLB --budget-kb=250`.
   (About 6 s on 4 CPU cores.)
3. **Repeated props, batched.** Ward C's props (beds, lockers, fronds, chairs…) are already merged into each cell per
   material, and in practice the cells in view are all different templates, so a per-template `InstancedMesh` saved
   nothing (measured). What repeats is the *material*: every cell draws its paint, wood, metal, terrazzo… separately.
   `world/index.js` now draws each palette material's cells through one `THREE.BatchedMesh` (one multi-draw, still
   frustum-culled per cell, cell visibility followed every frame), and the door leaves, windows and chains join the
   same batches as moving instances. Transparent and `ShaderMaterial` meshes (tubes, water, glass, rain) are left alone.
   `materials.js` gained `USE_BATCHING` in its vertex chunk and sway (fronds bend the same batched or not), and `vLPos`
   is the cell's own space in both cases. Without `WEBGL_multi_draw` three.js loops the draws itself (same picture,
   counted as separate calls).

**Check results (real frames, the game's renderer: `node scripts/lod-check.mjs`):** stills in `art-src/creature_lods/`.

| Still | LOD 0 → LOD 1 | Pixels that differ, mean difference (0-255) |
|---|---|---|
| `check-hale-night1-8m.jpg` (phone) | 11,974 → 5,479 tris | 838 px, 0.8 |
| `check-hale-night3-8m.jpg` (phone, bareheaded, gills) | 11,974 → 5,479 | 915 px, 1.0 |
| `check-hale-night4-8m.jpg` (stalking, jaw split) | 11,974 → 5,479 | 1,111 px, 1.5 (max 19) |
| `check-hale-night1-8m-zoom.jpg`, `-night3-8m-zoom.jpg` (same 8 m, 6x lens: the face) | | cap on Night 1, off Night 3 at both LODs; eye-shine on |
| `check-hale-night1/3-8m-desktop.jpg` | 22,894 → 10,486 | 657 / 762 px, 0.9 / 1.0 |
| `check-fish-rise-14m.jpg` (LOD 0 → 1) / `check-fish-shadow-8m.jpg` (LOD 1 → 2) | 19,786 → 9,049 / 16,832 → 6,052 | 1,355 px, 2.1 / 1,384 px, 1.7 |

The Dec 8 stills (`check-fish.jpg`, `check-hale3.jpg`) stay as the record of the two bugs. Also found while measuring:
the hands' skin shader used `uBig` without declaring it, so it failed to compile and the hands did not draw (on every
profile); fixed in `body/index.js`.
- Also true for every Blender use of these models: the game's surface look (ruled-paper scales, wet rot, skin detail)
  is drawn in shaders, so it does not travel in the `.glb`. Shots that show the creatures close (T2, K1) rebuild it as
  Blender materials, or bake it from the game first. (The in-game LODs avoid this: they use the game's own materials.)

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
- **Done (Dec 12, branch `v2-tileables`):** `art-src/tileables/build.py` builds six Blender node shaders (Noise, Voronoi,
  White Noise and math nodes; every noise sampled on a 4D torus and every lattice at whole-number frequencies, so they
  tile exactly), bakes albedo + height with Cycles at 512, filters to 256 and derives the normal map from the height
  with wrap-around differences. It writes `src/mods/world/tileables-data.js` (data URIs, no network).

  | Pair | Replaces | Used on |
  |---|---|---|
  | paper scales (overlapping damp ruled pages, 0.8 m tile) | new | Night 3 paper wall; ready for the Fish / true form |
  | wet plaster (cracks, pitting, blisters, runs, tide marks) | canvas `plaster` | gallery walls; normal only on `wardwall` (keeps its dado art) |
  | terrazzo (chips, 50 cm strips, grout grime) | canvas `terrazzo` | ward and gallery floors |
  | concrete (board marks, pores, efflorescence) | canvas `concrete` | B1 floors and ceilings; normal only on `b1wall` |
  | pool tile (12.5 cm glazed, crazing, grout) | canvas `pooltile` | pool rooms floor, walls, ceiling |
  | zinc (corrugated, spangle, rust) | canvas `zinc` | `zinc` material (no world geometry uses it yet) |

  Size: +182 KB in `dist/index.html` (1,848 → 2,030 KB), under the 300 KB budget. Cost: one extra texture read (the
  normal map) on the materials above, no new passes; draw calls and triangles unchanged (73 / 175.7k Night 1 at 390x844).
  The canvas textures stay as the fallback: a material keeps its canvas map until the JPEG decodes, and for good if it
  fails. `materials.js` now feeds the mapped normal to the tube line-lights too (`#ifdef USE_NORMALMAP`, one line), so the
  relief reads under the tubes as well as the torch.
  Check (`node art-src/tileables/check.mjs`, real cells built with the game's own Builder and shaders, 390x844):
  `check-torch-left.jpg` / `check-torch-right.jpg` are the gallery plaster wall with the torch raking from each side:
  every crack and pit lights on the side facing the torch and shadows on the other, so the relief flips with the light.
  Passed.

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
- **Done (Dec 12, branch `v2-look-pass`).** What changed:
  - **Grain** (`world/post.js`): base `uGrain` 0.035 → **0.02**; the fear ramp (`+ uFear * 0.04`) is unchanged.
  - **Bloom** (`world/post.js`): the composite weights the tight bloom level over the wide one (`tB1 * 1.2 + tB2 * 0.6`,
    was `tB1 + tB2 * 1.3`), so bright things get a hot edge with haze falling off, not a broad flat halo. Same passes,
    same threshold (luminance > 1.0), so only bright things bloom.
  - **Glow points** (`world/materials.js` `glowMaterial`): a small hot core plus haze that falls off to zero at the sprite
    edge, instead of a filled disc with a linear ramp. New colour 3: EXIT-sign haze (green, no core, a rare dip).
  - **EXIT signs** (`cells.js` lobby, `signMaterial` `lit` option): the face is a lightbox (emissive through its own
    texture, so only the pale letters reach the bloom threshold); the amber blob that sat over the word is now a faint
    green haze.
  - **Call-bell lamp** (`main.js` `bellLamp`): red glass with a thin fresnel rim and a lit core over a dim body, blinking
    with its light, instead of a flat red disc.
  - **Phone**: the screen stays at ≤ 1.0 (no bloom, no halo), checked raised in the dark. No lure lights exist in `src/`
    yet (they come with item 5); use `glowMaterial` or the lamp's rim shader for them.
  - **Torch beam** (`body/index.js` `beamMaterial`, `main.js` two lines): one closed cone (48 triangles) on the phone
    torch, back faces only, no depth test. Each covered pixel marches its view ray through the cone in 8 steps and sums
    the light in the air (bright axis, defined soft edge, fading over 5 m), clipped in the shader at the floor and at the
    first wall along the torch (a 2D `world.collide` march on the CPU, ≤ 14 calls a frame). Scaled by `world.darkAt`, so
    it shows in the dark and barely in lit rooms. Hidden while the torch is off.
- **Numbers** (headless Chrome, harness in `docs/v2/look-pass/harness/`). Rows matching the baseline table (desktop
  quality, as the baseline was measured) are identical before and after:

  | Scene | Viewport | Before calls / tris | After calls / tris |
  |---|---|---|---|
  | Night 1 | 390x844 | 73 / 175.7k | 73 / 175.7k |
  | Night 3 | 390x844 | 68 / 181.1k | 68 / 181.1k |
  | Night 1 | 1280x720 | 98 / 176.2k | 98 / 176.2k |
  | Night 5 | 1280x720 | 33 / 167.1k | 33 / 167.1k |
  | Night 1, phone emulated (touch), torch off | 390x844 | 68 / 99.5k | 68 / 99.5k |
  | Night 1, phone emulated, torch on | 390x844 | 63 / 99.1k | 64 / 99.1k |
  | Night 3, phone emulated, torch on | 390x844 | 64 / 102.0k | 65 / 102.1k |
  | Night 5, phone emulated, torch on | 390x844 | 24 / 94.3k | 25 / 94.3k |

  Passes: unchanged (scene, bright, 2 × blur pair, copy, composite; SSAO on desktop only). The beam costs **+1 draw call
  and +48 triangles while the torch is on**, and its fragments (8-step loop) cover only the beam. SwiftShader frame times
  are CPU noise (35–95 ms either way), so **frame time on the mid phone still needs the Mac/Android `window.__perf`
  check**, torch on, in a dark corridor. No page errors in any run.
- **Check results** (stills in `docs/v2/look-pass/`, before and after from identical poses):
  - Dark corridor, 390x844, tubes at the game's lights-out level, torch on (`corridor-dark-before.png`,
    `corridor-dark-after.png`): the beam shows as a soft cone from the phone to where it meets the floor; before, only
    the spot on the floor. Grain, measured as high-pass noise in the black ceiling: 1.01 → 0.65 levels of 255 (in a dark
    lobby: 1.23 → 0.86), under one level, so not visible at arm's length.
  - EXIT sign (`exit-sign-*.jpg`, `exit-sign-dark-*.jpg`) and call lamp (`call-light-*.jpg`), close crops in
    `zoom-rim-not-halo.jpg`: before, a flat cream disc over the word EXIT and a flat red disc; after, a lit face with the
    letters' edge blooming and a little green haze, and a lamp with a bright rim and lit core.
  - Phone raised in the dark (`phone-raised-*.jpg`): no halo before or after.
  - Gentle Mode with post off (`gentle-nopost-corridor-after.jpg`) and desktop 1280x720 (`corridor-dark-1280-after.jpg`):
    run without errors; the beam is fainter without the post tone mapping, as intended.

### 7. Prerendered dream plates
- The eight dream backdrops in `art/` are 20–30 KB JPEGs. Remake them as Blender renders through the cinema skill
  (reference frame, brief, test still), at 1920x1080 and JPEG ≈ 120 KB each, keeping the 2D canvas animation on top.
- Budget: 8 × 120 KB ≈ 1 MB, the largest single item. Fallback: 1280x720.

## Size budget

| Item | KB |
|---|---|
| v1 build | 1,848 |
| 1 Lightmaps | 466 (done) |
| 2 Creature LODs (done) | 234 |
| 3 Hale normal map | 150 |
| 4 Tileables | 182 (done) |
| 5 Fish true form | 683 (done) |
| 7 Dream plates | +800 (net of the old ones) |
| **Total** | **≈ 4,380** planned. Built now (items 1, 2, 4, 5, 6 merged, Dec 12): **3,428 KB**, leaving about 570 KB for items 3 and 7, so item 7 ships at 1280x720 |

## Merged result (Dec 12, all five branches in v2)

`node scripts/perf.mjs` on the merged build, no page or console errors anywhere:

| Scene | Desktop 390x844 | Touch phone 390x844 | Touch phone 844x390 | 1280x720 |
|---|---|---|---|---|
| Night 1 | 55 / 22.1k | 50 / 17.9k | 62 / 18.3k | 65 / 22.6k |
| Night 3 | 50 / 27.5k | 46 / 20.4k | 60 / 21.3k | 66 / 28.5k |
| Night 5 | 32 / 13.5k | 29 / 13.1k | 29 / 13.1k | 32 / 13.5k |

Merge fix: the bake's `aBake` attribute had to join the batching attribute list (`world/index.js` ATTRS), or every baked cell fell out of
the batches (66 calls on Night 1 phone). Baked materials are cloned per atlas page, so they add about 5 calls; phone landscape is 0–2 over
the 60 target. The bake check still passes merged (corner/open 0.25 phone, 0.19 desktop). Frame time on a real mid phone is still to measure.

## Order of work

1 and 2 first: they are where the frame time is won, and they prove the Blender → game pipeline. Then 6 (an afternoon,
no assets). Then 5 with the story work, 4 alongside it, and 3 when a base head model exists. 7 last.
