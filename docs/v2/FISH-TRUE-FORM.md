# The Fish's true form (v2 proposal)

Players asked for more Lovecraftian horror. v1 already planted the seeds: the Fish's throat "goes on and on and darkens,
with tiny warm ward lights far down it", it shows futures (*Praescia vita*), seeing them makes your own eyes bleed, and
the plants at the end are "nurtured not by water but by what lay beneath them". v2 pays that off.

**Status: Direction A, "The Lure", chosen by Sajith on Dec 8.** B and C are kept below for the record. Nothing here is in
the game yet; next step is the three reference frames (How it's built, step 1).

## Direction A (recommended): "The Lure"

**The Fish is not the creature. It is the lure.** Like the glowing bait an anglerfish dangles, the pale Fish with Hale's
face is a small thing on the end of a stalk, let down through the hatch into the hydrotherapy pool. The true form is
what holds the stalk: something under St. Wren's so large that the hospital sits in its open mouth.

- **The ward lights in the Fish's throat are Ward C.** The corridors that are longer than they should be (the world
  module's non-Euclidean loops) are its gullet. The rain on the zinc roof is its breathing. Mara has been inside it
  for five nights.
- **Its scales are every page ever written in St. Wren's**: charts, rotas, incident reports, the notes nobody read. The
  Fish's ruled-paper scales were a sample.
- **It has eyes the way a building has windows**: hundreds along a flank that reads, from far enough away, as the east
  wing at night. Each one belonged to someone who worked the night shift. Most are shut. One is Hale's. One is open and
  waiting for Mara.
- **Many eyes, and the lure lights** (Sajith, Dec 8): the throat walls are crowded with human eyes of every size, most
  turned up toward you, a few still looking down the throat. Hanging in the throat are warm white-gold orbs drifting in a
  slow spiral: the bait. They are hypnotic: stare at one and the Foresight starts. (A mood reference was named; the design
  takes only the feeling of hypnotic floating lights, nothing from that character.) Reference frames:
  `art-src/lure_reveal/`.
- **It never attacks.** It shows. Cosmic horror is indifference and knowledge, not claws: looking at it too long hurts,
  as the Foresight already does.

### Where it appears

The rule is **never seen whole** (Lovecraft, and the cinema skill's "hide the gap" treatment). Each appearance shows a
little more and a little bigger.

| Night | Beat | What the player sees | How it's built |
|---|---|---|---|
| 1–2 | Wrongness | Ceiling tiles at the dark end of the loop corridor rise and fall a few millimetres, like gills. Only at the far end, only when the torch is off. | Vertex shader on the existing world mesh, no new geometry |
| 3 | The walls are paper | On the third pass of a loop, the plaster in one stretch is overlapping ruled pages, damp, faintly lifting. | Blender-baked paper-scale texture + normal map (GRAPHICS item 4). **Built (Dec 12):** in the B1 locker corridor, on the third pass (`lockerLoops >= 2`, Night 3 only) seven north lockers are gone and the wall behind is pages (`paperWall` in `tileables.js`): each page lifts on its own slow breath (normal tilt toward the free edge plus a shadow under it), the stretch billows ~1 cm. Same in Gentle Mode. Still: `art-src/tileables/check-paper-night3.jpg` |
| 4 | The window | From the stairwell window: the east wing's windows go dark in clusters until one is left lit, then it blinks. (Shot book 44, "Blue hour", turned into an eye.) | In-engine; window emissive mask animated |
| 5, pool rooms | The shadow | Under the long pool's grate: a pale curve too big for the room, and one eye the width of the pool, which closes when the torch finds it. | New `art-src/fish_true/` mesh, LOD 2, in haze |
| FOUND ending | **The pull-back** | After the Cut, the lure goes slack. The camera pulls back through the hatch, up the stalk, out past the hydrotherapy wing, until the whole of St. Wren's is a small cluster of warm lights inside a throat. (Shot book 48, "One room, two sizes": the reveal comes when the camera clears the opening.) Rain. Cut to the loading bay as v1. | In-engine cinematic camera + `fish_true` LOD 0 + baked hospital miniature |
| OVERGROWN ending | What lay beneath | The plants' roots, seen through the drained pool floor, grow into pale flesh with page-scales. One shot, held. | Same mesh, close detail patch |
| Dream, new: "Fish 6, The Chart" | Optional | A desk lamp over a patient chart; the chart is a scale; the camera pulls back over a field of scales to an eye opening on the horizon (shot library L3.1 into L7.1 scale). | Prerendered plate via cinema skill |

**Gentle Mode:** the eye beats stay; the FOUND pull-back is the same; nothing bleeds on screen in either mode (v1 rule).

### Match cuts (the shot book's strongest idea for this)

- **Fish eye → ward window → moon** over the Jamaican hills: one circle, three worlds (shot book 51). Used in the trailer,
  and in-engine at the start of Night 5. *Check:* overlay frames at each cut; the circles line up with no jump.
- **Throat lights → Ward C corridor**: the Night 5 intro opens on the Fish's throat in the dark, pushes in on the tiny
  lights, and cuts on a dark frame to the corridor's fluorescent tubes at the same screen positions (shot book 42,
  "From receipt to skyline"). *Check:* each throat light sits on a tube in the overlaid cut frames.

## Direction B: "The Shoal"

The Fish is one of many. Under the hospital is a shoal of them, each wearing the face of a porter from another decade.
The true form is the shoal moving as one body. More creatures, less cosmic: closer to a monster reveal than to
indifference, and heavier on asset work (many faces, and the "never model a person from scratch" rule).

## Direction C: "Low Tide"

The true form is at sea. The Fish dreams already end at the coast at low tide; in C the tide goes out too far, and the
seabed is the creature's back, miles long, with St. Wren's on the hill as a growth on its spine. The most epic image,
but it lives almost entirely in cutscenes and dreams, not in play.

## How it's built (Direction A)

Per the cinema skill: agree a picture first, build to it, prove it with one frame.

1. **Reference stills.** Three frames to approve: the pool-grate eye (Night 5), the pull-back's last frame (hospital
   in the throat), and one ward-window wall from the outside. Written as frame prompts in the shot library's form
   (L8.5 for scale, L1.2 for the translucent see-through throat).
2. **Supplied model, not a sculpt from scratch.** The Fish's head and Hale's face come from the existing procedural
   model, exported from the game with `GLTFExporter`. The true form's body is built from things that are fine to build:
   page-scale sheets (instanced), a ribbed throat (architecture: the hospital's own corridor modules), eye spheres in
   window frames, tubing. Its outline is never shown, so it never needs a full anatomy.
3. **`art-src/fish_true/build.py`**: bpy script, three LODs:
   - LOD 0 (FOUND pull-back, in-engine): ≤ 45k triangles, one 1024² baked atlas (albedo + AO), eyes instanced.
   - LOD 1 (pool-grate eye and flank): ≤ 12k triangles.
   - LOD 2 (Night 5 shadow): ≤ 3k triangles, no texture.
   - Budget: **≤ 700 KB** for all three after `glb2js`. Rebuild: `scripts/blender.sh art-src/fish_true/build.py out.glb`.
4. **In engine**: `createFishTrue(scene, { lod, quality })` in `src/mods/creatures/fish_true.js`, matching `createFish`'s
   API (`group`, `update(dt, { look })`, `setMode`, `dispose`). The eyes reuse `paintEye` so the Foresight can play in them.
5. **Checks** (shot-book style, run on real frames in headless Chrome at 390x844 and 844x390):
   - Pool-grate beat: the eye is wider than the pool opening in frame, and closes within 0.5 s of the torch landing on it.
   - Pull-back: the outline of the creature never fully enters frame; the hospital lights read as a cluster at phone size.
   - Frame time: the pull-back holds 30 fps on the mid-phone profile (`?pr=1`, 4x CPU throttle).

## Story touch-points to edit (when a direction is chosen)

- `src/story.js`: Night 1–4 beats above, the Night 5 intro match cut.
- `src/cutscenes.js`: the FOUND card sequence gains the pull-back before "The hatch opens on its own"; a line for it, e.g.
  *"Below the pool there is no floor. There is a throat, and all of St. Wren's is in it, lit, like something swallowed
  that has not finished going down."*
- Store page and trailer: one new beat (see SHOTS.md T6).
