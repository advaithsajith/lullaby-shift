# v2 shot list

Every v2 shot names the recipe it borrows from: **L#.#** is the 4K shot recipe library (40 recipes), **SB##** is the
Blender shot book (51 prompts). Every shot has a **Check** line in the shot book's style, verified on rendered frames
before anything is shown. Rendered shots follow the cinema skill: reference frame, brief, build, one 4K still, render.

The v1 trailer method stays for gameplay (the game recorded frame by frame at 4K in headless Chrome,
`trailers/source/rec.mjs`). v2 adds Blender inserts between gameplay cuts, and in-game beats that borrow the shot book's
camera ideas.

## A. In-game camera beats (real time, three.js)

| # | Beat | Borrows | Check |
|---|---|---|---|
| G1 | Night 5 intro: throat lights match-cut to the corridor tubes | SB42 receipt-to-skyline | Overlay the two cut frames: each throat light sits on a tube |
| G2 | FOUND ending pull-back: from the hatch to the hospital inside the throat | SB48 one room, two sizes | The creature's outline never fully enters frame; the hospital first reads as a miniature only after the camera clears the hatch |
| G3 | Night 4 stairwell window: east-wing windows go dark until one is left, then it blinks | SB44 blue hour | After the last switch-off only one window is lit, and it is the one that blinks |
| G4 | Night 5 pool grate: the eye the width of the pool | L8.5 tiny figures in a huge set (scale rule) | In frame the eye is wider than the pool opening; it closes within 0.5 s of the torch |
| G5 | Night 1–2 gill ceiling at the dark end of the loop | SB03 foam memory (slow release) | Visible only with the torch off and at > 12 m; never at the near end |
| G6 | Fish eye → ward window → moon (Night 5 start) | SB51 one circle, three worlds | Overlay frames at both cuts: circles share centre and diameter, no jump |

## B. Cutscenes and dream plates (prerendered stills, cinema skill)

All: 1920x1080 (budget, see GRAPHICS.md item 7), Cycles, key + rim + fill, thin haze, very low grain, original text only.

| # | Plate | Borrows | Check |
|---|---|---|---|
| D1–D8 | Remake the eight v1 dream backdrops (platform ×2, desolate, tavern ×2, booth, dial, coast) at the same framing | L2.1 photo parallax (layers so the existing 2D zoom gets depth) | Each new plate lines up with the old one's horizon and subject within 2% of frame width, so the 2D animation still fits |
| D9 | New dream "Fish 6, The Chart" (only if Direction A is chosen) | L3.1 dossier on a desk → L7.1 scale pull-back | The handwritten note on the chart looks handwritten, never typed |

## C. Trailer and shorts inserts (4K, 30 fps, Cycles)

Length and frames as the library gives them. Every one starts from an approved reference frame.

| # | Insert | Recipe | Length | Check |
|---|---|---|---|---|
| T1 | Cold open: "Room 12 is ringing." on a ward call panel, the bulb flickering on | L6.5 counter, built as a lit set not an overlay | 3 s (90 f) | Text inside the safe frame at the first, middle and last frame (`check_in_frame`) |
| T2 | The Fish as an x-ray: the paper-scale body turns to glass, the throat's ward lights glow inside | **L1.2 X-ray cutaway**, using the game's own Fish model (exported) as the shell | 6 s (180 f) | No black patches inside the shell (bounces raised, shadow-ray fix on the glass) |
| T3 | Mara searching a huge ward: tiny torch figure in a corridor maze seen from above, beams in haze | **L8.5 tiny figures / Maze Searchers** | 4–6 s | Beams show as cones; the figure looks around, never walks |
| T4 | Room 12 footage on a period ward TV | L2.3 period TV with footage | 6 s (180 f) | Footage plays from frame 1 (auto-refresh on) and is readable through the glass |
| T5 | Title card: a ward window pane cracks outward, "LULLABY SHIFT" in light serif over a bold sans line | L3.5 shattered-glass title card | 4 s (120 f) | The title is fully readable and unblocked at the hero frame |
| T6 | **The true form reveal**: the camera rises out of the pool and keeps rising; St. Wren's is a cluster of lights inside a throat | L8.5 scale + SB48 pull-back | 6–8 s | At phone size the hospital lights read as one small cluster; the creature's edge never appears |
| T7 | End card: phone on the wet floor, moonlight through blinds (v1's `card.py`), re-lit to the house rules | v1 card + L5.1 light sweep | 4 s | Every named light visible in the test still |
| T8 | Menu background loop: slow folds of dark, wet ruled paper | Worlds "Abstract Loop Background" | 6 s, seamless | Frame 1 and frame 181 match; the join is not rendered twice |
| S1–S4 | 9:16 shorts | Each recomposed at 2160x3840, never cropped | as v1 | Text stays in the middle band of the frame |

## D. Store and press art (4K stills)

| # | Still | Recipe |
|---|---|---|
| K1 | Key art: the Fish's eye in the pool grate, Mara's torch on it | L8.5 + T2 lighting |
| K2 | Capsule: the ward at night as a miniature inside a throat | L8.4 miniature room (tilt-shift) |
| K3 | "Five nights" strip: Hale's decay, one card per night | L8.2 collectible card (both sides designed) |

## Brief template (cinema skill, Step 3)

Fill this in for every rendered shot and save it as `art-src/<shot>/brief.md` before any Blender call.

```
Shot: <id> <name>, <seconds> s (<frames> frames), 3840x2160, 30 fps, Cycles
Recipe: <L#.# / SB##>, traps from the recipe: <list>
Design: what is in frame, where, all on-screen text in quotes
Animation: each move as a bullet, with frame numbers
Lighting: key, rim, fill, practicals, haze
Finish: grade, bloom, grain (very low), vignette
Assets: which game models are exported and used (never a hero modelled from scratch)
Check: <the line from this file>
Output: ~/Downloads/<shot>/ (frames/, stills/, <shot>_4K.mp4)
```

### Worked example: T2, the Fish as an x-ray

```
Shot: T2 Fish X-Ray, 6 s (180 frames), 3840x2160, 30 fps, Cycles
Recipe: L1.2 X-ray cutaway. Traps: black patches inside the shell (raise transparent + transmission bounces);
  never model the animal from scratch (use the game's Fish); internals clipping through the shell.
Design: the Fish three-quarter view in deep green-black pool water, lips toward camera-left. Its ruled-paper scales,
  then a translucent pale-cyan glass shell. Inside: the throat as a long ribbed tunnel with tiny warm ward lights
  receding to a point; Hale's face in the brow, eyes shut. Two labels on thin white leader lines:
  "THROAT" / "it goes on" and "WARD C" / "three floors down". Light serif labels, bold sans sub-lines.
Animation: 0–30 f opaque; 30–60 f scales fade to glass; 45–75 f ward lights brighten one by one from the far end;
  scan line 60–120 f; labels pop 100 f and 120 f; slow drift + 15° orbit throughout; hold 150–180 f.
Lighting: low cool key from above through the water, strong cool rim, ward lights warm (emission 2–6) as practicals.
  add_haze(0.012).
Finish: teal-green grade, finish_look(0.35, 0.3), grain almost none.
Assets: Fish exported from the game (createFish, quality 1) via GLTFExporter, imported with import_model.
Check: no black patches inside the shell; labels inside frame at f1/f90/f180.
Output: ~/Downloads/t2-fish-xray/
```
