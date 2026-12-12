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
| 1 Lightmaps | 600 |
| 3 Hale normal map | 150 |
| 4 Tileables | 300 |
| 5 Fish true form | 700 |
| 7 Dream plates | +800 (net of the old ones) |
| **Total** | **≈ 4,400**: over the 4 MB target, so item 7 drops to 1280x720 or items ship in two updates |

## Order of work

1 and 2 first: they are where the frame time is won, and they prove the Blender → game pipeline. Then 6 (an afternoon,
no assets). Then 5 with the story work, 4 alongside it, and 3 when a base head model exists. 7 last.
