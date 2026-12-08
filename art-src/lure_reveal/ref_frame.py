# Lullaby Shift v2 / The Lure: the reveal's hero frame (see brief.md beside this file).
# Built from parts only (pages, ribs, eyes, orbs, boxes): the creature's outline is never modelled or shown.
#
#   python art-src/lure_reveal/ref_frame.py <out.png> [width] [samples]        (Blender as a Python module)
#   scripts/blender.sh art-src/lure_reveal/ref_frame.py <out.png> [width] [samples]
import bpy, bmesh, math, random, sys
from mathutils import Vector, Euler

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
OUT = argv[0] if argv else '/tmp/lure.png'
W = int(argv[1]) if len(argv) > 1 else 1280
SAMPLES = int(argv[2]) if len(argv) > 2 else 48
rng = random.Random(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
col = scn.collection

DEPTH, R_LIP, R_DEEP = 150.0, 52.0, 9.0


def r_at(t):           # throat radius at depth fraction t (0 = lips, 1 = the hospital)
    return R_DEEP + (R_LIP - R_DEEP) * (1 - t) ** 1.7 + 1.1 * math.sin(t * 70) * (1 - t * 0.6)


def node_mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; return m, nt, nt.nodes['Principled BSDF']


def link(nt, a, b):
    nt.links.new(a, b)


# ---------------------------------------------------------------- throat: ribbed, lined with overlapping ruled pages
def throat():
    me = bpy.data.meshes.new('throat'); bm = bmesh.new()
    NS, NR = 96, 140
    rings = []
    for j in range(NR + 1):
        t = j / NR; z = -t * DEPTH; r = r_at(t)
        ring = []
        for i in range(NS):
            a = i / NS * math.tau
            wob = 1 + 0.03 * math.sin(a * 5 + t * 9) + 0.02 * math.sin(a * 13 - t * 21)
            ring.append(bm.verts.new((math.cos(a) * r * wob, math.sin(a) * r * wob, z)))
        rings.append(ring)
    for j in range(NR):
        for i in range(NS):
            bm.faces.new((rings[j][i], rings[j][(i + 1) % NS], rings[j + 1][(i + 1) % NS], rings[j + 1][i]))
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new('throat', me); col.objects.link(ob)
    for p in me.polygons: p.use_smooth = True
    m, nt, b = node_mat('pages')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    # scales: voronoi cells read as overlapping page edges
    vor = nt.nodes.new('ShaderNodeTexVoronoi'); vor.feature = 'DISTANCE_TO_EDGE'; vor.inputs['Scale'].default_value = 0.22
    link(nt, tc.outputs['Object'], vor.inputs['Vector'])
    # faint blue rules and the odd red margin
    wave = nt.nodes.new('ShaderNodeTexWave'); wave.wave_type = 'BANDS'; wave.bands_direction = 'Z'
    wave.inputs['Scale'].default_value = 2.4; wave.inputs['Distortion'].default_value = 0.25
    link(nt, tc.outputs['Object'], wave.inputs['Vector'])
    rules = nt.nodes.new('ShaderNodeValToRGB'); rules.color_ramp.elements[0].position = 0.9; rules.color_ramp.elements[1].position = 0.97
    link(nt, wave.outputs['Fac'], rules.inputs['Fac'])
    noise = nt.nodes.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 0.25; noise.inputs['Detail'].default_value = 8
    link(nt, tc.outputs['Object'], noise.inputs['Vector'])
    base = nt.nodes.new('ShaderNodeMix'); base.data_type = 'RGBA'; base.blend_type = 'MULTIPLY'
    base.inputs['A'].default_value = (0.5, 0.49, 0.46, 1); link(nt, noise.outputs['Color'], base.inputs['B']); base.inputs['Factor'].default_value = 0.35
    ink = nt.nodes.new('ShaderNodeMix'); ink.data_type = 'RGBA'
    link(nt, base.outputs['Result'], ink.inputs['A']); ink.inputs['B'].default_value = (0.25, 0.33, 0.48, 1)
    fac = nt.nodes.new('ShaderNodeMath'); fac.operation = 'MULTIPLY'; fac.inputs[1].default_value = 0.7
    link(nt, rules.outputs['Color'], fac.inputs[0]); link(nt, fac.outputs[0], ink.inputs['Factor'])
    # page edges darken (wet, the shadow under each overlapping page)
    edge = nt.nodes.new('ShaderNodeValToRGB'); edge.color_ramp.elements[0].position = 0.0; edge.color_ramp.elements[0].color = (0.62, 0.58, 0.55, 1)
    edge.color_ramp.elements[1].position = 0.08; link(nt, vor.outputs['Distance'], edge.inputs['Fac'])
    fin = nt.nodes.new('ShaderNodeMix'); fin.data_type = 'RGBA'; fin.blend_type = 'MULTIPLY'; fin.inputs['Factor'].default_value = 1
    link(nt, ink.outputs['Result'], fin.inputs['A']); link(nt, edge.outputs['Color'], fin.inputs['B'])
    vcol = nt.nodes.new('ShaderNodeTexVoronoi'); vcol.inputs['Scale'].default_value = 0.22
    link(nt, tc.outputs['Object'], vcol.inputs['Vector'])
    tint = nt.nodes.new('ShaderNodeValToRGB'); tint.color_ramp.elements[0].color = (0.78, 0.72, 0.6, 1); tint.color_ramp.elements[1].color = (1.0, 0.98, 0.95, 1)
    bw = nt.nodes.new('ShaderNodeRGBToBW'); link(nt, vcol.outputs['Color'], bw.inputs[0]); link(nt, bw.outputs[0], tint.inputs['Fac'])
    tm = nt.nodes.new('ShaderNodeMix'); tm.data_type = 'RGBA'; tm.blend_type = 'MULTIPLY'; tm.inputs['Factor'].default_value = 1
    link(nt, fin.outputs['Result'], tm.inputs['A']); link(nt, tint.outputs['Color'], tm.inputs['B'])
    link(nt, tm.outputs['Result'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.32
    b.inputs['Subsurface Weight'].default_value = 0.15
    b.inputs['Subsurface Radius'].default_value = (1.0, 0.6, 0.5)
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.35; bump.inputs['Distance'].default_value = 0.4
    link(nt, vor.outputs['Distance'], bump.inputs['Height']); link(nt, bump.outputs['Normal'], b.inputs['Normal'])
    ob.data.materials.append(m)
    return ob


# ---------------------------------------------------------------- lips: slack, pale pink, cropped by the frame
def lips():
    bpy.ops.mesh.primitive_torus_add(major_radius=R_LIP + 2, minor_radius=8.5, major_segments=160, minor_segments=40, location=(0, 0, 3))
    ob = bpy.context.object; ob.name = 'lips'; ob.scale = (1.0, 0.92, 0.62)
    bpy.ops.object.shade_smooth()
    d = ob.modifiers.new('sag', 'DISPLACE'); tex = bpy.data.textures.new('sag', 'CLOUDS'); tex.noise_scale = 9; d.texture = tex; d.strength = 3.5
    m, nt, b = node_mat('lip')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    wave = nt.nodes.new('ShaderNodeTexWave'); wave.wave_type = 'RINGS'; wave.inputs['Scale'].default_value = 0.9; wave.inputs['Distortion'].default_value = 6
    link(nt, tc.outputs['Object'], wave.inputs['Vector'])
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.45
    link(nt, wave.outputs['Fac'], bump.inputs['Height']); link(nt, bump.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Base Color'].default_value = (0.36, 0.19, 0.19, 1)
    b.inputs['Roughness'].default_value = 0.38
    b.inputs['Subsurface Weight'].default_value = 0.35
    b.inputs['Subsurface Radius'].default_value = (1.2, 0.5, 0.4)
    b.inputs['Coat Weight'].default_value = 0.35
    ob.data.materials.append(m)


# ---------------------------------------------------------------- eyes: human, wet, many sizes, set into the walls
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


def lid_material():
    m, nt, b = node_mat('lid')
    b.inputs['Base Color'].default_value = (0.5, 0.44, 0.4, 1); b.inputs['Roughness'].default_value = 0.4
    b.inputs['Subsurface Weight'].default_value = 0.3; b.inputs['Subsurface Radius'].default_value = (1.0, 0.5, 0.4)
    b.inputs['Coat Weight'].default_value = 0.3
    return m


def eyes(cam_loc, n=72):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=32, radius=1); proto = bpy.context.object; proto.name = 'eye_proto'
    bpy.ops.object.shade_smooth()
    bpy.ops.mesh.primitive_torus_add(major_radius=1.0, minor_radius=0.22, major_segments=48, minor_segments=16); lidp = bpy.context.object
    lidp.name = 'lid_proto'; bpy.ops.object.shade_smooth()
    mats = [eye_material(i) for i in range(8)]; lm = lid_material()
    proto.data.materials.append(mats[0]); lidp.data.materials.append(bpy.data.materials['pages'])
    placed = []
    tries = 0
    while len(placed) < n and tries < 5000:
        tries += 1
        t = 0.02 + 0.8 * rng.random() ** 1.6
        a = rng.random() * math.tau
        size = max(0.5, (5.5 - 6.5 * t) * (0.55 + 0.6 * rng.random()))
        if len(placed) < 3:       # three huge ones just inside the lip, where the camera will see them first
            t = 0.03 + 0.03 * len(placed); size = 6.5 - len(placed)
            a = [math.radians(250), math.radians(300), math.radians(65)][len(placed)]
        r = r_at(t) - size * 0.4
        p = Vector((math.cos(a) * r, math.sin(a) * r, -t * DEPTH))
        if any((p - q).length < (s + size) * 1.15 for q, s in placed):
            continue
        placed.append((p, size))
        e = bpy.data.objects.new(f'eye{len(placed)}', proto.data); col.objects.link(e)
        e.location = p; e.scale = (size,) * 3
        look = (cam_loc + Vector((rng.uniform(-8, 8), rng.uniform(-8, 8), 0)) - p)
        # a few look away, down the throat: the ones that have not noticed you yet
        if rng.random() < 0.12:
            look = Vector((0, 0, -1)) * 10 + Vector((rng.uniform(-3, 3), rng.uniform(-3, 3), 0))
        q = look.to_track_quat('Z', 'Y'); e.rotation_mode = 'QUATERNION'; e.rotation_quaternion = q
        e.material_slots[0].link = 'OBJECT'; e.material_slots[0].material = mats[len(placed) % len(mats)]
        lid = bpy.data.objects.new(f'lid{len(placed)}', lidp.data); col.objects.link(lid)
        lid.location = p + (q @ Vector((0, 0, 0.18 * size))); lid.rotation_mode = 'QUATERNION'; lid.rotation_quaternion = q
        lid.scale = (size * 1.02, size * rng.uniform(0.62, 0.9), size)     # almond, heavy-lidded
    for o in (proto, lidp):
        o.hide_render = True; o.hide_viewport = True
    return placed


# ---------------------------------------------------------------- the lure lights: warm orbs hanging in the throat
def orbs(n=30):
    out = []
    for k in range(n):
        t = 0.06 + 0.78 * (k / n) + rng.uniform(-0.02, 0.02)
        a = k * 2.399 + rng.uniform(-0.3, 0.3)       # golden-angle spiral, so they read as a slow turning drift
        rr = r_at(t) * rng.uniform(0.2, 0.62)
        p = Vector((math.cos(a) * rr, math.sin(a) * rr, -t * DEPTH))
        size = max(0.35, (2.4 - 2.2 * t) * rng.uniform(0.6, 1.2))
        warm = (1.0, 0.58 + 0.12 * rng.random(), 0.26, 1)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=size * 0.3, location=p)
        core = bpy.context.object; core.name = f'orb{k}'; bpy.ops.object.shade_smooth()
        m = bpy.data.materials.new(f'orbcore{k}'); m.use_nodes = True; nt = m.node_tree; nt.nodes.remove(nt.nodes['Principled BSDF'])
        em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = warm; em.inputs['Strength'].default_value = rng.uniform(40, 90)
        link(nt, em.outputs[0], nt.nodes['Material Output'].inputs['Surface']); core.data.materials.append(m)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=size, location=p)
        shell = bpy.context.object; shell.name = f'orbglow{k}'
        m = bpy.data.materials.new(f'orbglow{k}'); m.use_nodes = True; nt = m.node_tree; nt.nodes.remove(nt.nodes['Principled BSDF'])
        v = nt.nodes.new('ShaderNodeVolumePrincipled'); v.inputs['Density'].default_value = 0.0
        v.inputs['Emission Color'].default_value = warm
        # emission falls off from the core: spherical gradient in object space
        tc = nt.nodes.new('ShaderNodeTexCoord'); gr = nt.nodes.new('ShaderNodeTexGradient'); gr.gradient_type = 'SPHERICAL'
        link(nt, tc.outputs['Object'], gr.inputs['Vector'])
        pw = nt.nodes.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 2.0; link(nt, gr.outputs['Fac'], pw.inputs[0])
        mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = 22.0 / size; link(nt, pw.outputs[0], mul.inputs[0])
        link(nt, mul.outputs[0], v.inputs['Emission Strength'])
        link(nt, v.outputs[0], nt.nodes['Material Output'].inputs['Volume']); shell.data.materials.append(m)
        # a real light in each: the haze scatters it into the soft layered glow (house rule: no flat halo)
        Lp = bpy.data.lights.new(f'orblight{k}', 'POINT'); Lp.energy = 900 * size; Lp.color = warm[:3]; Lp.shadow_soft_size = size * 0.3
        lo = bpy.data.objects.new(f'orblight{k}', Lp); col.objects.link(lo); lo.location = p
        shell.hide_render = True    # the shell only shows in the viewport; the light + haze does the glow
        out.append(p)
    return out


# ---------------------------------------------------------------- St. Wren's, far down: a small cluster of lit windows
def hospital():
    m, nt, b = node_mat('wards')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    brick = nt.nodes.new('ShaderNodeTexBrick'); brick.inputs['Scale'].default_value = 1.4
    brick.inputs['Color1'].default_value = (1.0, 0.72, 0.38, 1); brick.inputs['Color2'].default_value = (0.0, 0.0, 0.0, 1)
    brick.inputs['Mortar'].default_value = (0, 0, 0, 1); brick.inputs['Mortar Size'].default_value = 0.08; brick.inputs['Bias'].default_value = -0.25
    link(nt, tc.outputs['Object'], brick.inputs['Vector'])
    link(nt, brick.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 60
    b.inputs['Base Color'].default_value = (0.05, 0.05, 0.05, 1)
    blocks = [(0, 0, 3.2, 1.4, 1.6), (2.6, 1.0, 1.6, 1.2, 2.4), (-2.4, 0.8, 1.4, 1.6, 1.2), (0.6, -1.9, 2.2, 0.9, 1.0), (-1.2, 2.2, 1.1, 0.9, 2.9)]
    for k, (x, y, sx, sy, sz) in enumerate(blocks):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, -DEPTH + 1 + sz / 2))
        o = bpy.context.object; o.name = f'ward{k}'; o.scale = (sx * 1.5, sy * 1.5, sz * 1.5); o.data.materials.append(m)
    # a roof light, and the warm pool of the building on the throat floor
    L = bpy.data.lights.new('wardglow', 'POINT'); L.energy = 3500; L.color = (1.0, 0.7, 0.4); L.shadow_soft_size = 3
    o = bpy.data.objects.new('wardglow', L); col.objects.link(o); o.location = (0, 0, -DEPTH + 6)


# ---------------------------------------------------------------- the stalk: the line the Fish hangs from
def stalk(cam_loc):
    cu = bpy.data.curves.new('stalk', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.55; cu.bevel_resolution = 6
    sp = cu.splines.new('BEZIER'); pts = [Vector((1.5, 2.0, -DEPTH + 10)), Vector((-4, 6, -95)), Vector((3, -4, -45)), Vector((7, -12, -5)),
                                          cam_loc + Vector((9, 6, 8))]
    sp.bezier_points.add(len(pts) - 1)
    for bp, p in zip(sp.bezier_points, pts):
        bp.co = p; bp.handle_left_type = bp.handle_right_type = 'AUTO'
    o = bpy.data.objects.new('stalk', cu); col.objects.link(o)
    m, nt, b = node_mat('stalk'); b.inputs['Base Color'].default_value = (0.7, 0.62, 0.58, 1); b.inputs['Roughness'].default_value = 0.22
    b.inputs['Subsurface Weight'].default_value = 0.4; b.inputs['Coat Weight'].default_value = 0.6
    cu.materials.append(m)


# ---------------------------------------------------------------- haze, key, world, camera, finish
def atmosphere():
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -DEPTH / 2 + 8)); o = bpy.context.object; o.name = 'haze'
    o.scale = (2 * R_LIP + 30, 2 * R_LIP + 30, DEPTH + 30)
    m = bpy.data.materials.new('haze'); m.use_nodes = True; nt = m.node_tree; nt.nodes.remove(nt.nodes['Principled BSDF'])
    v = nt.nodes.new('ShaderNodeVolumePrincipled'); v.inputs['Density'].default_value = 0.012; v.inputs['Anisotropy'].default_value = 0.45
    v.inputs['Color'].default_value = (0.62, 0.86, 0.92, 1)
    link(nt, v.outputs[0], nt.nodes['Material Output'].inputs['Volume']); o.data.materials.append(m)
    sun = bpy.data.lights.new('key', 'SUN'); sun.energy = 0.35; sun.color = (0.5, 0.75, 0.95); sun.angle = math.radians(8)
    so = bpy.data.objects.new('key', sun); col.objects.link(so); so.rotation_euler = Euler((math.radians(18), math.radians(-12), 0))
    rim = bpy.data.lights.new('rim', 'AREA'); rim.energy = 6e4; rim.size = 30; rim.color = (0.62, 0.8, 0.95)
    ro = bpy.data.objects.new('rim', rim); col.objects.link(ro); ro.location = (0, 95, 40)
    ro.rotation_euler = (Vector((0, -10, 0)) - ro.location).to_track_quat('-Z', 'Y').to_euler()
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.004, 0.009, 0.011, 1)
    scn.world = w


def camera():
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); col.objects.link(cam); scn.camera = cam
    cam.location = Vector((-4, -40, 30))
    target = Vector((0, 4, -110))
    cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = 24; cam.data.clip_end = 1000
    return cam.location.copy()


cam_loc = camera()
throat(); lips(); eyes(cam_loc); orbs(); hospital(); stalk(cam_loc); atmosphere()

scn.render.engine = 'CYCLES'; scn.cycles.device = 'CPU'
scn.cycles.samples = SAMPLES; scn.cycles.use_denoising = True; scn.cycles.use_adaptive_sampling = True
scn.cycles.max_bounces = 6; scn.cycles.volume_bounces = 1; scn.cycles.sample_clamp_indirect = 8
scn.cycles.volume_step_rate = 4
scn.render.resolution_x, scn.render.resolution_y = W, W * 9 // 16
scn.view_settings.view_transform = 'AgX'; scn.view_settings.look = 'AgX - Medium High Contrast'
scn.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print('wrote', OUT)


# ---------------------------------------------------------------- finish (cinema skill: soft bloom on bright things
# only, gentle vignette, teal-black grade with the warm lights kept warm, almost no grain). Done on the saved frame with
# numpy so it works the same in Blender 4.2 and 5.x, whose compositor APIs differ.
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
