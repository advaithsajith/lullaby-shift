# Lullaby Shift v2 / The Lure: Night 5 pool-grate eye (G4 in-game beat, K1 key art).
# One eye, wider than the drain opening, looking up at you through the bars. Phone torch in thin haze.
#   python art-src/lure_reveal/ref_grate.py <out.png> [width] [samples]
import bpy, bmesh, math, random, sys
from mathutils import Vector, Euler

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
OUT = argv[0] if argv else '/tmp/grate.png'
W = int(argv[1]) if len(argv) > 1 else 1280
SAMPLES = int(argv[2]) if len(argv) > 2 else 48
rng = random.Random(11)

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
col = scn.collection

def node_mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; return m, nt, nt.nodes['Principled BSDF']


def link(nt, a, b):
    nt.links.new(a, b)


def eye_material(i):
    m, nt, b = node_mat(f'eye{i}')
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); link(nt, tc.outputs['Object'], sep.inputs[0])
    sq = lambda s: (lambda n: (setattr(n, 'operation', 'POWER'), n.inputs.__getitem__(1).__setattr__('default_value', 2), link(nt, s, n.inputs[0]), n)[-1])(nt.nodes.new('ShaderNodeMath'))
    add = nt.nodes.new('ShaderNodeMath'); add.operation = 'ADD'; link(nt, sq(sep.outputs['X']).outputs[0], add.inputs[0]); link(nt, sq(sep.outputs['Y']).outputs[0], add.inputs[1])
    r = nt.nodes.new('ShaderNodeMath'); r.operation = 'SQRT'; link(nt, add.outputs[0], r.inputs[0])
    ramp = nt.nodes.new('ShaderNodeValToRGB'); cr = ramp.color_ramp; cr.interpolation = 'EASE'
    iris = [(0.32, 0.42, 0.3), (0.45, 0.3, 0.14), (0.36, 0.48, 0.55), (0.3, 0.24, 0.17)][i % 4]
    pupil = 0.09 + 0.05 * rng.random()
    stops = [(0.0, (0.0, 0.0, 0.0)), (pupil, (0.0, 0.0, 0.0)), (pupil + 0.03, tuple(c * 0.6 for c in iris)), (0.36, iris),
             (0.4, (0.06, 0.05, 0.05)), (0.44, (0.86, 0.82, 0.76)), (0.9, (0.74, 0.6, 0.55))]
    cr.elements[0].position, cr.elements[0].color = stops[0][0], (*stops[0][1], 1)
    cr.elements[1].position, cr.elements[1].color = stops[1][0], (*stops[1][1], 1)
    for pos, c in stops[2:]:
        e = cr.elements.new(pos); e.color = (*c, 1)
    link(nt, r.outputs[0], ramp.inputs['Fac'])
    # bloodshot veins toward the rim
    veins = nt.nodes.new('ShaderNodeTexNoise'); veins.inputs['Scale'].default_value = 9; veins.inputs['Detail'].default_value = 12
    link(nt, tc.outputs['Object'], veins.inputs['Vector'])
    vr = nt.nodes.new('ShaderNodeValToRGB'); vr.color_ramp.elements[0].position = 0.48; vr.color_ramp.elements[1].position = 0.52
    link(nt, veins.outputs['Fac'], vr.inputs['Fac'])
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    link(nt, ramp.outputs['Color'], mix.inputs['A']); mix.inputs['B'].default_value = (0.45, 0.06, 0.06, 1)
    gate = nt.nodes.new('ShaderNodeMapRange'); gate.inputs['From Min'].default_value = 0.46; gate.inputs['From Max'].default_value = 0.9
    gate.inputs['To Max'].default_value = 0.28; link(nt, r.outputs[0], gate.inputs['Value'])
    vm = nt.nodes.new('ShaderNodeMath'); vm.operation = 'MULTIPLY'; link(nt, gate.outputs[0], vm.inputs[0]); link(nt, vr.outputs['Color'], vm.inputs[1])
    link(nt, vm.outputs[0], mix.inputs['Factor'])
    link(nt, mix.outputs['Result'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.04
    b.inputs['Coat Weight'].default_value = 1.0; b.inputs['Coat Roughness'].default_value = 0.02
    b.inputs['Subsurface Weight'].default_value = 0.1
    return m



# ---------------------------------------------------------------- the pool room: drained long pool, a floor drain grate
def tiles():
    m, nt, b = node_mat('tiles')
    geo = nt.nodes.new('ShaderNodeNewGeometry')     # world space, so tiles stay 15 cm on every slab
    br = nt.nodes.new('ShaderNodeTexBrick'); br.offset = 0.0; br.inputs['Scale'].default_value = 3.4
    br.inputs['Color1'].default_value = (0.62, 0.72, 0.7, 1); br.inputs['Color2'].default_value = (0.55, 0.66, 0.64, 1)
    br.inputs['Mortar'].default_value = (0.12, 0.13, 0.11, 1); br.inputs['Mortar Size'].default_value = 0.012
    br.inputs['Row Height'].default_value = 0.5; br.inputs['Brick Width'].default_value = 0.5
    link(nt, geo.outputs['Position'], br.inputs['Vector'])
    grime = nt.nodes.new('ShaderNodeTexNoise'); grime.inputs['Scale'].default_value = 1.2; grime.inputs['Detail'].default_value = 10
    link(nt, geo.outputs['Position'], grime.inputs['Vector'])
    gr = nt.nodes.new('ShaderNodeValToRGB'); gr.color_ramp.elements[0].position = 0.4; gr.color_ramp.elements[0].color = (0.25, 0.27, 0.2, 1)
    gr.color_ramp.elements[1].position = 0.7; link(nt, grime.outputs['Fac'], gr.inputs['Fac'])
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1
    link(nt, br.outputs['Color'], mx.inputs['A']); link(nt, gr.outputs['Color'], mx.inputs['B']); link(nt, mx.outputs['Result'], b.inputs['Base Color'])
    # wet: glossy in the puddles, duller where it has dried
    wr = nt.nodes.new('ShaderNodeMapRange'); wr.inputs['To Min'].default_value = 0.06; wr.inputs['To Max'].default_value = 0.45
    link(nt, grime.outputs['Fac'], wr.inputs['Value']); link(nt, wr.outputs[0], b.inputs['Roughness'])
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.3; bump.invert = True
    link(nt, br.outputs['Fac'], bump.inputs['Height']); link(nt, bump.outputs['Normal'], b.inputs['Normal'])
    return m


GX, GY = 1.5, 0.95          # half size of the grate opening (m)


def room():
    tm = tiles()
    # floor with a hole for the grate: four slabs
    for (x0, x1, y0, y1) in ((-8, 8, GY, 9), (-8, 8, -6, -GY), (-8, -GX, -GY, GY), (GX, 8, -GY, GY)):
        bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, -0.05))
        o = bpy.context.object; o.scale = (x1 - x0, y1 - y0, 0.1); o.data.materials.append(tm)
    # pool walls going down into the dark beyond, and the wall behind
    for (loc, sc) in (((0, 9, 1.5), (16, 0.2, 3.2)), ((-8, 1.5, 1.5), (0.2, 15, 3.2)), ((8, 1.5, 1.5), (0.2, 15, 3.2))):
        bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o = bpy.context.object; o.scale = sc; o.data.materials.append(tm)
    # the grate: cast iron bars, rust at the edges
    m, nt, b = node_mat('iron'); b.inputs['Base Color'].default_value = (0.09, 0.07, 0.06, 1); b.inputs['Metallic'].default_value = 0.8
    b.inputs['Roughness'].default_value = 0.55
    rust = nt.nodes.new('ShaderNodeTexNoise'); rust.inputs['Scale'].default_value = 14
    rr = nt.nodes.new('ShaderNodeValToRGB'); rr.color_ramp.elements[0].position = 0.55; rr.color_ramp.elements[1].position = 0.8; rr.color_ramp.elements[0].color = (0.09, 0.07, 0.06, 1); rr.color_ramp.elements[1].color = (0.32, 0.14, 0.06, 1)
    link(nt, rust.outputs['Fac'], rr.inputs['Fac']); link(nt, rr.outputs['Color'], b.inputs['Base Color'])
    n = 17
    for i in range(n):
        x = -GX + (i + 0.5) * (2 * GX / n)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, 0, -0.03)); o = bpy.context.object; o.scale = (0.035, 2 * GY + 0.12, 0.06); o.data.materials.append(m)
    for y in (-GY, 0, GY):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, y, -0.03)); o = bpy.context.object; o.scale = (2 * GX + 0.12, 0.05, 0.07); o.data.materials.append(m)
    # black water just under the grate
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, -0.45)); w = bpy.context.object; w.scale = (2 * GX + 1, 2 * GY + 1, 1)
    wm, nt, b = node_mat('water'); b.inputs['Base Color'].default_value = (0.8, 0.95, 0.92, 1); b.inputs['Roughness'].default_value = 0.03
    b.inputs['Transmission Weight'].default_value = 1.0; b.inputs['IOR'].default_value = 1.33
    rip = nt.nodes.new('ShaderNodeTexNoise'); rip.inputs['Scale'].default_value = 3; bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.08
    link(nt, rip.outputs['Fac'], bump.inputs['Height']); link(nt, bump.outputs['Normal'], b.inputs['Normal'])
    w.data.materials.append(wm)
    # murk: the water body, absorbing with depth so only what is close to the surface reads
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -3)); v = bpy.context.object; v.scale = (2 * GX + 1, 2 * GY + 1, 5)
    vm = bpy.data.materials.new('murk'); vm.use_nodes = True; nt = vm.node_tree; nt.nodes.remove(nt.nodes['Principled BSDF'])
    va = nt.nodes.new('ShaderNodeVolumeAbsorption'); va.inputs['Color'].default_value = (0.35, 0.62, 0.55, 1); va.inputs['Density'].default_value = 0.12
    link(nt, va.outputs[0], nt.nodes['Material Output'].inputs['Volume']); v.data.materials.append(vm)


def the_eye(cam_loc):
    # one eye, wider than the opening, looking straight up at you through the bars
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=64, radius=1, location=(0.1, 0.35, -2.62)); e = bpy.context.object; e.scale = (2.3,) * 3
    bpy.ops.object.shade_smooth(); e.data.materials.append(eye_material(1))
    pr = e.data.materials[0].node_tree.nodes['Color Ramp'].color_ramp; pr.elements[1].position = 0.17; pr.elements[2].position = 0.19
    # iris fibres: noise sampled in (angle, radius), so the streaks run outward from the pupil
    nt = e.data.materials[0].node_tree; b = nt.nodes['Principled BSDF']; base_link = b.inputs['Base Color'].links[0].from_socket
    tc = nt.nodes.new('ShaderNodeTexCoord'); sp = nt.nodes.new('ShaderNodeSeparateXYZ'); link(nt, tc.outputs['Object'], sp.inputs[0])
    at = nt.nodes.new('ShaderNodeMath'); at.operation = 'ARCTAN2'; link(nt, sp.outputs['Y'], at.inputs[0]); link(nt, sp.outputs['X'], at.inputs[1])
    cm = nt.nodes.new('ShaderNodeCombineXYZ'); am = nt.nodes.new('ShaderNodeMath'); am.operation = 'MULTIPLY'; am.inputs[1].default_value = 9
    link(nt, at.outputs[0], am.inputs[0]); link(nt, am.outputs[0], cm.inputs['X']); link(nt, sp.outputs['Z'], cm.inputs['Y'])
    fib = nt.nodes.new('ShaderNodeTexNoise'); fib.inputs['Scale'].default_value = 2.5; fib.inputs['Detail'].default_value = 8
    link(nt, cm.outputs[0], fib.inputs['Vector'])
    fr = nt.nodes.new('ShaderNodeMapRange'); fr.inputs['To Min'].default_value = 0.45; fr.inputs['To Max'].default_value = 1.35; link(nt, fib.outputs['Fac'], fr.inputs['Value'])
    fm = nt.nodes.new('ShaderNodeMix'); fm.data_type = 'RGBA'; fm.blend_type = 'MULTIPLY'; fm.inputs['Factor'].default_value = 1
    link(nt, base_link, fm.inputs['A']); link(nt, fr.outputs[0], fm.inputs['B']); link(nt, fm.outputs['Result'], b.inputs['Base Color'])
    for el in pr.elements[-2:]: el.color = (el.color[0] * 0.62, el.color[1] * 0.6, el.color[2] * 0.58, 1)   # torch-lit sclera must not clip
    # it looks up through the bars, tilted only a little toward you: the iris has to sit under the opening
    look_at = Vector((cam_loc.x * 0.25, 0.35 + (cam_loc.y - 0.35) * 0.22, 6.0))
    q = (look_at - e.location).to_track_quat('Z', 'Y'); e.rotation_mode = 'QUATERNION'; e.rotation_quaternion = q
    # the pale paper-scale skin around it, and a heavy lid
    bpy.ops.mesh.primitive_torus_add(major_radius=2.35, minor_radius=0.9, major_segments=96, minor_segments=32, location=e.location + q @ Vector((0, 0, 0.55)))
    lid = bpy.context.object; lid.rotation_mode = 'QUATERNION'; lid.rotation_quaternion = q; lid.scale = (1.0, 0.72, 1.0); bpy.ops.object.shade_smooth()
    m, nt, b = node_mat('skin'); b.inputs['Base Color'].default_value = (0.6, 0.57, 0.52, 1); b.inputs['Roughness'].default_value = 0.3
    b.inputs['Subsurface Weight'].default_value = 0.3; b.inputs['Coat Weight'].default_value = 0.5
    tc = nt.nodes.new('ShaderNodeTexCoord'); vor = nt.nodes.new('ShaderNodeTexVoronoi'); vor.feature = 'DISTANCE_TO_EDGE'; vor.inputs['Scale'].default_value = 3
    link(nt, tc.outputs['Object'], vor.inputs['Vector']); bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.4
    link(nt, vor.outputs['Distance'], bump.inputs['Height']); link(nt, bump.outputs['Normal'], b.inputs['Normal'])
    lid.data.materials.append(m)
    bpy.ops.mesh.primitive_plane_add(size=14, location=(0, 0, -3.6)); f = bpy.context.object; f.data.materials.append(m)
    # two lure lights drifting under the water, off to the side
    for k, p in enumerate(((-0.95, 0.55, -0.9), (0.85, -0.45, -1.15), (0.2, 0.75, -1.6))):
        Lp = bpy.data.lights.new(f'lure{k}', 'POINT'); Lp.energy = 60; Lp.color = (1.0, 0.62, 0.3); Lp.shadow_soft_size = 0.1
        lo = bpy.data.objects.new(f'lure{k}', Lp); col.objects.link(lo); lo.location = p
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.07, location=p); s = bpy.context.object
        em = bpy.data.materials.new(f'lurecore{k}'); em.use_nodes = True; t = em.node_tree; t.nodes.remove(t.nodes['Principled BSDF'])
        en = t.nodes.new('ShaderNodeEmission'); en.inputs['Color'].default_value = (1.0, 0.62, 0.3, 1); en.inputs['Strength'].default_value = 60
        link(t, en.outputs[0], t.nodes['Material Output'].inputs['Surface']); s.data.materials.append(em)


def lights_and_camera():
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); col.objects.link(cam); scn.camera = cam
    cam.location = Vector((-0.35, -2.7, 1.62)); target = Vector((0.05, 0.15, -0.6))
    cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 24
    cam.data.dof.use_dof = True; cam.data.dof.focus_distance = (target - cam.location).length; cam.data.dof.aperture_fstop = 2.8
    # the phone torch: a cool, hard cone from just below and right of the eye line; haze shows it as a beam
    t = bpy.data.lights.new('torch', 'SPOT'); t.energy = 300; t.spot_size = math.radians(40); t.spot_blend = 0.6; t.color = (0.86, 0.93, 1.0)
    t.shadow_soft_size = 0.02
    to = bpy.data.objects.new('torch', t); col.objects.link(to); to.location = cam.location + Vector((0.18, 0.12, -0.32))
    to.rotation_euler = (Vector((0.1, 0.25, -0.5)) - to.location).to_track_quat('-Z', 'Y').to_euler()
    # the room: one sick fluorescent far back, mostly dead
    f = bpy.data.lights.new('tube', 'AREA'); f.shape = 'RECTANGLE'; f.size = 2.4; f.size_y = 0.15; f.energy = 70; f.color = (0.7, 0.95, 0.8)
    fo = bpy.data.objects.new('tube', f); col.objects.link(fo); fo.location = (1.5, 7.5, 3.0)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 2, 1.4)); h = bpy.context.object; h.scale = (16, 16, 3.2)
    hm = bpy.data.materials.new('haze'); hm.use_nodes = True; nt = hm.node_tree; nt.nodes.remove(nt.nodes['Principled BSDF'])
    v = nt.nodes.new('ShaderNodeVolumePrincipled'); v.inputs['Density'].default_value = 0.09; v.inputs['Anisotropy'].default_value = 0.55
    link(nt, v.outputs[0], nt.nodes['Material Output'].inputs['Volume']); h.data.materials.append(hm)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.002, 0.004, 0.004, 1); scn.world = w
    return cam.location.copy()


cam_loc = lights_and_camera(); room(); the_eye(cam_loc)
scn.render.engine = 'CYCLES'; scn.cycles.device = 'CPU'
scn.cycles.samples = SAMPLES; scn.cycles.use_denoising = True; scn.cycles.use_adaptive_sampling = True
scn.cycles.max_bounces = 8; scn.cycles.transmission_bounces = 8; scn.cycles.volume_bounces = 1; scn.cycles.sample_clamp_indirect = 6
scn.render.resolution_x, scn.render.resolution_y = W, W * 9 // 16
scn.view_settings.view_transform = 'AgX'; scn.view_settings.look = 'AgX - Medium High Contrast'
scn.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print('wrote', OUT)


def finish(path):
    import numpy as np
    img = bpy.data.images.load(path); w, h = img.size
    a = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[..., :3]
    lum = a @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    bright = a * np.clip((lum - 0.55) / 0.45, 0, 1)[..., None]

    def blur(x, r):
        for axis in (0, 1):
            c = np.cumsum(np.pad(x, [(r + 1, r) if i == axis else (0, 0) for i in range(3)], mode='edge'), axis=axis)
            x = (np.take(c, range(2 * r + 1, c.shape[axis]), axis=axis) - np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis=axis)) / (2 * r + 1)
        return x
    bloom = sum(blur(blur(bright, int(w * f)), int(w * f)) * g for f, g in ((0.004, 0.8), (0.012, 0.7), (0.035, 0.5)))
    out = a + bloom
    # split grade: cool the shadows toward teal, leave highlights warm
    l2 = (out @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32))[..., None]
    shadow = np.clip(1 - l2 / 0.35, 0, 1)
    out = out * (1 - 0.35 * shadow) + shadow * 0.35 * out * np.array([0.72, 1.0, 1.08], dtype=np.float32)
    yy, xx = np.mgrid[0:h, 0:w]; d = np.sqrt(((xx - w / 2) / (w / 2)) ** 2 + ((yy - h / 2) / (h / 2)) ** 2)
    out *= (1 - 0.28 * np.clip(d - 0.45, 0, 1) ** 1.6)[..., None]
    out += (np.random.default_rng(3).standard_normal(out.shape[:2]).astype(np.float32) * 0.006)[..., None]
    px = np.concatenate([np.clip(out, 0, 1), np.ones((h, w, 1), np.float32)], axis=2).ravel()
    img.pixels.foreach_set(px); img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    print('finished', path)


finish(OUT)
