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
