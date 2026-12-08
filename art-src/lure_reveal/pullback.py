# Lullaby Shift v2 / The Lure: the pull-back (T6 trailer insert, G2 in-game reference). 8 s, 240 frames, 30 fps.
# Builds the approved hero-frame scene (ref_frame.py) and animates it:
#   f1-200   the camera rises from just above St. Wren's, up beside the stalk, past the eyes and the lure lights,
#            and clears the lips, easing into the approved hero frame
#   f200-240 hold on the hero frame (the edit needs somewhere to cut)
#   always   every eye follows the camera, each a few frames late; the lure lights turn in a slow spiral
#   f206-216 the biggest eye, by the lip, which has been looking into the wall, rolls round to you
#
#   python art-src/lure_reveal/pullback.py <out_dir> [width=480] [samples=8] [start=1] [end=240] [--blend-only]
# Writes <out_dir>/lure_pullback.blend (open it in Blender and render at 4K with the Blender MCP's render_animation),
# frames to <out_dir>/frames/, and the finished frames (bloom, grade, vignette) to <out_dir>/final/.
import bpy, math, os, random, sys
from mathutils import Vector, Quaternion

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
flags = [a for a in argv if a.startswith('--')]; argv = [a for a in argv if not a.startswith('--')]
OUTDIR = os.path.abspath(argv[0] if argv else 'out/lure_pullback')
W = int(argv[1]) if len(argv) > 1 else 480
SAMPLES = int(argv[2]) if len(argv) > 2 else 8
F0 = int(argv[3]) if len(argv) > 3 else 1
F1 = int(argv[4]) if len(argv) > 4 else 240
os.makedirs(OUTDIR, exist_ok=True)

# ---- build the approved scene: everything in ref_frame.py up to its render call
here = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(here, 'ref_frame.py')).read()
build_src = src[:src.index("\nscn.render.engine = 'CYCLES'")]
finish_src = src[src.index('def finish(path):'):src.index('\nfinish(OUT)')]
g = {'__name__': 'lure_scene'}
sys.argv = ['ref_frame.py', '--', os.path.join(OUTDIR, 'unused.png'), str(W), str(SAMPLES)]
exec(compile(build_src, 'ref_frame.py', 'exec'), g)
exec(compile(finish_src, 'ref_frame.py', 'exec'), g)
scn = bpy.context.scene; cam = scn.camera
rng = random.Random(21)

FPS, END, HOLD = 30, 240, 200
scn.render.fps = FPS; scn.frame_start, scn.frame_end = 1, END

# ---- camera: a look-at target that travels with it, both eased (Bezier), keys at the beats
target = bpy.data.objects.new('cam_target', None); scn.collection.objects.link(target)
cam.constraints.clear(); c = cam.constraints.new('TRACK_TO'); c.target = target; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'
HERO_CAM, HERO_TGT = cam.location.copy(), Vector((0, 4, -110))
D = g['DEPTH']
beats = [  # frame, camera, target
    (1,   Vector((5.0, 1.5, -D + 26)),  Vector((0.5, 1.0, -D))),          # just above the hospital: it fills the frame
    (60,  Vector((-1.5, -3.0, -D + 62)), Vector((0.5, 1.5, -D))),         # rising beside the stalk, the first lure lights pass
    (120, Vector((-3.0, -14.0, -48)),   Vector((0.0, 3.0, -D + 10))),     # the eyes everywhere now
    (170, Vector((-4.0, -31.0, 8)),     Vector((0.0, 4.0, -125))),        # through the mouth
    (HOLD, HERO_CAM,                    HERO_TGT),                        # the approved hero frame
    (END, HERO_CAM + Vector((0, -0.6, 0.5)), HERO_TGT),                   # a breath of drift in the hold, never fully still
]
for f, p, t in beats:
    cam.location = p; cam.keyframe_insert('location', frame=f)
    target.location = t; target.keyframe_insert('location', frame=f)


def fcurves_of(ob):     # Blender 4.x and 5.x (cinema skill: craft-and-techniques, "Blender version traps")
    ad = ob.animation_data
    if not ad or not ad.action:
        return []
    if hasattr(ad.action, 'fcurves'):
        return list(ad.action.fcurves)
    from bpy_extras import anim_utils
    bag = anim_utils.action_get_channelbag_for_slot(ad.action, ad.action_slot)
    return list(bag.fcurves) if bag else []


for ob in (cam, target):
    for fc in fcurves_of(ob):
        for k in fc.keyframe_points:
            k.interpolation = 'BEZIER'; k.easing = 'AUTO'
            k.handle_left_type = k.handle_right_type = 'AUTO_CLAMPED'


def cam_at(f):
    scn.frame_set(max(1, min(END, int(round(f)))))
    return cam.matrix_world.translation.copy()


# camera path sampled once (eyes look where the camera *was*, a few frames ago)
path = {f: cam_at(f) for f in range(1, END + 1)}

# ---- the lure lights turn in a slow spiral: parent them to a pivot
pivot = bpy.data.objects.new('lure_pivot', None); scn.collection.objects.link(pivot)
for ob in list(scn.objects):
    if ob.name.startswith(('orb', 'orbglow', 'orblight')):
        ob.parent = pivot
pivot.rotation_euler = (0, 0, 0); pivot.keyframe_insert('rotation_euler', frame=1)
pivot.rotation_euler = (0, 0, math.radians(-38)); pivot.keyframe_insert('rotation_euler', frame=END)
for fc in fcurves_of(pivot):
    for k in fc.keyframe_points:
        k.interpolation = 'LINEAR'
# and they breathe: each orb bobs a little, out of step with the others
for ob in scn.objects:
    if ob.name.startswith('orb') and not ob.name.startswith(('orbglow', 'orblight')):
        z0, ph, amp = ob.location.z, rng.random() * math.tau, rng.uniform(0.4, 1.2)
        for f in range(1, END + 1, 20):
            ob.location.z = z0 + amp * math.sin(ph + f / END * math.tau * 1.5); ob.keyframe_insert('location', index=2, frame=f)

# ---- every eye follows the camera, late. The biggest one, by the lip, turns last.
eyes = sorted([o for o in scn.objects if o.name.startswith('eye') and o.name != 'eye_proto'], key=lambda o: -o.scale.x)
# "the biggest eye" means the biggest one the hero frame can see (the first pass picked one outside the frame)
from bpy_extras.object_utils import world_to_camera_view
scn.frame_set(HOLD)
def on_screen(o):
    x, y, z = world_to_camera_view(scn, cam, o.location)
    return 0.1 < x < 0.9 and 0.15 < y < 0.85 and z > 0
big = next(e for e in eyes if on_screen(e))
print('big eye', big.name, round(big.scale.x, 2))
for e in eyes:
    lag = rng.randint(4, 16)
    asleep = rng.random() < 0.12 and e is not big          # some never notice you
    if asleep:
        continue
    step = 6 if e.scale.x > 2 else 10
    for f in range(1, END + 1, step):
        if e is big and f < 206:
            # looking into the wall, away from everything
            q = (Vector((e.location.x, e.location.y, 0)).normalized() * 1 + Vector((0, 0, -0.4))).to_track_quat('Z', 'Y')
        else:
            p = path[max(1, f - lag)]
            q = (p - e.location).to_track_quat('Z', 'Y')
        e.rotation_quaternion = q; e.keyframe_insert('rotation_quaternion', frame=f)
# the big eye's turn: a quick roll with a small overshoot, then it holds on you
q_away = (Vector((big.location.x, big.location.y, 0)).normalized() + Vector((0, 0, -0.4))).to_track_quat('Z', 'Y')
q_you = (path[END] - big.location).to_track_quat('Z', 'Y')
for f, t in ((205, 0.0), (209, 0.6), (212, 0.93), (215, 1.0), (END, 1.0)):     # quick, eased, then it holds on you
    big.rotation_quaternion = q_away.slerp(q_you, t); big.keyframe_insert('rotation_quaternion', frame=f)

# ---- the camera starts 26 m above the hospital, so its glow is far too strong up close: ramp it up as we pull away,
# reaching the approved hero-frame values at the hold (the hero frame itself is unchanged)
L = bpy.data.lights['wardglow']; win = bpy.data.materials['wards'].node_tree.nodes['Principled BSDF'].inputs['Emission Strength']
for f, e, w in ((1, 260, 7), (90, 700, 16), (170, 2200, 40), (HOLD, 3500, 60)):
    L.energy = e; L.keyframe_insert('energy', frame=f); win.default_value = w; win.keyframe_insert('default_value', frame=f)
# rising through the lure lights, the walls beside the camera catch far more light than in the hero frame: ride the
# exposure down through the middle of the move (as a camera operator would) and back to the approved value for the hold
vs = scn.view_settings
for f, ev in ((1, 0.0), (40, -1.1), (120, -1.0), (175, -0.35), (HOLD, 0.0)):
    vs.exposure = ev; vs.keyframe_insert('exposure', frame=f)
# the throat has a floor: wet pages, the hospital stands on it
bpy.ops.mesh.primitive_circle_add(vertices=64, radius=g['R_DEEP'] + 3, fill_type='NGON', location=(0, 0, -D + 0.6))
fl = bpy.context.object; fl.name = 'throat_floor'; fl.data.materials.append(bpy.data.materials['pages'])

# ---- render settings: preview by default; the saved .blend is ready for 4K on a real GPU
scn.render.engine = 'CYCLES'; scn.cycles.device = 'CPU'
scn.cycles.samples = SAMPLES; scn.cycles.use_denoising = True; scn.cycles.use_adaptive_sampling = True
scn.cycles.max_bounces = 6; scn.cycles.volume_bounces = 1; scn.cycles.sample_clamp_indirect = 8; scn.cycles.volume_step_rate = 4
scn.render.use_persistent_data = True
scn.render.resolution_x, scn.render.resolution_y = W, W * 9 // 16
if '--final' in flags:      # the file the user renders on their NVIDIA GPU: 4K, GPU, OIDN denoise, 2-hour budget
    scn.cycles.device = 'GPU'; scn.cycles.samples = 32; scn.cycles.adaptive_threshold = 0.03
    scn.cycles.denoiser = 'OPENIMAGEDENOISE'; scn.cycles.use_denoising = True   # OIDN runs on NVIDIA GPUs too; switch to OptiX in the render panel if you prefer
    scn.render.resolution_x, scn.render.resolution_y, scn.render.resolution_percentage = 3840, 2160, 100
scn.view_settings.view_transform = 'AgX'; scn.view_settings.look = 'AgX - Medium High Contrast'
scn.render.image_settings.file_format = 'PNG'
scn.render.filepath = os.path.join(OUTDIR, 'frames', 'frame_####')
scn.render.filepath = '//frames/frame_####'      # relative to the .blend, so it works on any machine
scn.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUTDIR, 'lure_pullback.blend'))
print('saved', os.path.join(OUTDIR, 'lure_pullback.blend'))
if '--blend-only' in flags:
    sys.exit(0)

os.makedirs(os.path.join(OUTDIR, 'final'), exist_ok=True)
import shutil, time
for f in range(F0, F1 + 1):
    t0 = time.time()
    scn.frame_set(f)
    out = os.path.join(OUTDIR, 'frames', f'frame_{f:04d}.png')
    scn.render.filepath = out
    bpy.ops.render.render(write_still=True)
    fin = os.path.join(OUTDIR, 'final', f'frame_{f:04d}.png'); shutil.copy(out, fin); g['finish'](fin)
    print(f'frame {f} {time.time() - t0:.1f}s', flush=True)
