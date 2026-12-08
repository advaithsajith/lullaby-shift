# Lullaby Shift fauna: low-poly rigged cat, pigeon, rat and bat, with baked loops, exported as one GLB.
# Run: /tmp/bvenv/bin/python fauna.py <out.glb> [render_dir]
# Blender axes: +Y is the animal's forward (becomes three.js -Z), +Z up. Metres.
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix, Quaternion

OUT = sys.argv[-2] if len(sys.argv) > 2 and sys.argv[-2].endswith('.glb') else sys.argv[-1]
RDIR = sys.argv[-1] if not sys.argv[-1].endswith('.glb') else None
FPS = 30

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
scn.render.fps = FPS
col = scn.collection


def select_only(objs, active):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active


def mat(name, rgb, rough=0.85, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m


def srgb(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def metaball(name, elems, res=0.012, thresh=0.6):
    mb = bpy.data.metaballs.new(name)
    mb.resolution = res
    mb.render_resolution = res
    mb.threshold = thresh
    for e in elems:
        t = e.get('t', 'BALL')
        el = mb.elements.new(type=t)
        el.co = e['co']
        el.radius = e['r']
        el.stiffness = e.get('s', 2.0)
        if 'size' in e:
            el.size_x, el.size_y, el.size_z = e['size']
        if 'rot' in e:
            el.rotation = e['rot']
    ob = bpy.data.objects.new(name, mb)
    col.objects.link(ob)
    select_only([ob], ob)
    bpy.ops.object.convert(target='MESH')
    ob = bpy.context.view_layer.objects.active
    return ob


def decimate(ob, ratio):
    m = ob.modifiers.new('dec', 'DECIMATE')
    m.ratio = ratio
    select_only([ob], ob)
    bpy.ops.object.modifier_apply(modifier='dec')


def cone(name, base, tip, r0, r1=0.0, seg=6):
    """a tapered tube from base to tip"""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    base, tip = Vector(base), Vector(tip)
    d = (tip - base)
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    ring0, ring1 = [], []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        p = Vector((math.cos(a), math.sin(a), 0))
        ring0.append(bm.verts.new(base + q @ (p * r0)))
        if r1 > 0:
            ring1.append(bm.verts.new(tip + q @ (p * r1)))
    if r1 > 0:
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((ring0[i], ring0[j], ring1[j], ring1[i]))
        bm.faces.new(list(reversed(ring0)))
        bm.faces.new(ring1)
    else:
        t = bm.verts.new(tip)
        for i in range(seg):
            bm.faces.new((ring0[i], ring0[(i + 1) % seg], t))
        bm.faces.new(list(reversed(ring0)))
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return ob


def flat(name, pts, thick=0.004):
    """a thin plate from an outline (x,y,z list), both sides"""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    top = [bm.verts.new(Vector(p) + Vector((0, 0, thick / 2))) for p in pts]
    bot = [bm.verts.new(Vector(p) - Vector((0, 0, thick / 2))) for p in pts]
    bm.faces.new(top)
    bm.faces.new(list(reversed(bot)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((top[i], bot[i], bot[j], top[j]))
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return ob


def setmat(ob, m):
    ob.data.materials.clear()
    ob.data.materials.append(m)


def join(objs, name):
    select_only(objs, objs[0])
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    select_only([ob], ob)
    bpy.ops.object.shade_smooth()
    return ob


def armature(name, bones):
    """bones: list of (name, head, tail, parent or None)"""
    ad = bpy.data.armatures.new(name + '_rig')
    ob = bpy.data.objects.new(name + '_rig', ad)
    col.objects.link(ob)
    select_only([ob], ob)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for (bn, h, t, p) in bones:
        b = ad.edit_bones.new(bn)
        b.head, b.tail = Vector(h), Vector(t)
        b.roll = 0
        if p:
            b.parent = eb[p]
            b.use_connect = False
        eb[bn] = b
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in ob.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    return ob


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-12)))
    return (p - (a + ab * t)).length


def skin(mesh, rig, only=None, power=6, groups=None):
    """weights by distance to bone segments. only: {bone: predicate(v.co)} to restrict a bone to some verts.
    groups: list of (predicate, [bones]) restricting which bones a vertex may use"""
    bones = [b for b in rig.data.bones]
    vg = {b.name: mesh.vertex_groups.new(name=b.name) for b in bones}
    for v in mesh.data.vertices:
        p = mesh.matrix_world @ v.co
        allowed = None
        if groups:
            for pred, names in groups:
                if pred(p):
                    allowed = names
                    break
        ws = []
        for b in bones:
            if allowed is not None and b.name not in allowed:
                continue
            if b.name == 'root':
                continue
            d = seg_dist(p, b.head_local, b.tail_local)
            ws.append((1.0 / (d + 0.004) ** power, b.name))
        ws.sort(reverse=True)
        ws = ws[:3]
        s = sum(w for w, _ in ws)
        for w, n in ws:
            if w / s > 0.02:
                vg[n].add([v.index], w / s, 'REPLACE')
    mod = mesh.modifiers.new('rig', 'ARMATURE')
    mod.object = rig
    mesh.parent = rig


def qrot(rig, bname, axis, deg):
    """rotation about an armature-space axis (at rest), as the bone's local quaternion"""
    b = rig.data.bones[bname]
    m = b.matrix_local.to_3x3()
    R = Quaternion(Vector(axis).normalized(), math.radians(deg)).to_matrix()
    return (m.inverted() @ R @ m).to_quaternion()


def action(rig, name, frames, keys, loop=True):
    """keys(f01) -> {bone: [(axis, deg), ...], '__loc__': {bone: (x,y,z)}}; sampled each frame"""
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    if rig.animation_data is None:
        rig.animation_data_create()
    rig.animation_data.action = act
    for f in range(frames + 1):
        t = f / frames
        k = keys(t)
        for pb in rig.pose.bones:
            q = Quaternion()
            for axis, deg in k.get(pb.name, []):
                q = qrot(rig, pb.name, axis, deg) @ q
            pb.rotation_quaternion = q
            pb.keyframe_insert('rotation_quaternion', frame=f + 1)
            loc = k.get('__loc__', {}).get(pb.name)
            if loc is not None:
                b = rig.data.bones[pb.name]
                pb.location = b.matrix_local.to_3x3().inverted() @ Vector(loc)
                pb.keyframe_insert('location', frame=f + 1)
            elif pb.name == 'root':
                pb.location = (0, 0, 0)
                pb.keyframe_insert('location', frame=f + 1)
    tr = rig.animation_data.nla_tracks.new()
    tr.name = name
    tr.strips.new(name, 1, act)
    rig.animation_data.action = None
    return act



def skinmesh(name, verts, edges, radii, subsurf=1, dec=None):
    """an organic tube mesh from a vertex skeleton (skin modifier), smoothed"""
    me = bpy.data.meshes.new(name)
    me.from_pydata([Vector(v) for v in verts], edges, [])
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    m = ob.modifiers.new('skin', 'SKIN')
    m.use_smooth_shade = True
    m.branch_smoothing = 0.6
    sv = me.skin_vertices[0].data
    for i, r in enumerate(radii):
        sv[i].radius = r if isinstance(r, tuple) else (r, r)
    sv[0].use_root = True
    if subsurf:
        ss = ob.modifiers.new('ss', 'SUBSURF')
        ss.levels = subsurf
    select_only([ob], ob)
    bpy.ops.object.modifier_apply(modifier='skin')
    if subsurf:
        bpy.ops.object.modifier_apply(modifier='ss')
    if dec:
        decimate(ob, dec)
    return ob


def chain(pts, start=0):
    return [(start + i, start + i + 1) for i in range(len(pts) - 1)]


def sphere(name, co, r, scale=(1, 1, 1), seg=8, rings=6):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    for v in bm.verts:
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2])) + Vector(co)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return ob


S = math.sin
TAU = 2 * math.pi
X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)

# ====================================================================== CAT (lean, short-haired, black)
fur = mat('cat_fur', srgb(0x1a1816), 0.9)
V, E, R = [], [], []
def add(pts, rads, attach=None):
    i0 = len(V)
    V.extend(pts); R.extend(rads)
    E.extend(chain(pts, i0))
    if attach is not None:
        E.append((attach, i0))
    return i0
# spine: hips -> nose (index 0 = hips root)
add([(0, -0.15, 0.215), (0, -0.07, 0.215), (0, 0.02, 0.22), (0, 0.11, 0.225), (0, 0.17, 0.255), (0, 0.225, 0.295), (0, 0.27, 0.29), (0, 0.295, 0.283)],
    [(0.05, 0.05), (0.048, 0.052), (0.043, 0.05), (0.047, 0.056), (0.03, 0.03), (0.046, 0.044), (0.028, 0.026), (0.014, 0.013)])
for sx in (-1, 1):
    add([(sx * 0.033, 0.11, 0.17), (sx * 0.032, 0.095, 0.09), (sx * 0.031, 0.115, 0.014), (sx * 0.031, 0.135, 0.009)], [0.022, 0.015, 0.012, 0.012], 3)
    add([(sx * 0.038, -0.12, 0.17), (sx * 0.04, -0.085, 0.115), (sx * 0.036, -0.165, 0.05), (sx * 0.034, -0.15, 0.012), (sx * 0.034, -0.128, 0.009)], [0.036, 0.022, 0.013, 0.012, 0.012], 0)
add([(0, -0.19, 0.235), (0, -0.27, 0.22), (0, -0.37, 0.23), (0, -0.46, 0.285)], [0.016, 0.013, 0.011, 0.007], 0)
catb = skinmesh('catbody', V, E, R, 1)
ears = [cone('ear', (sx * 0.026, 0.225, 0.32), (sx * 0.038, 0.218, 0.37), 0.017, 0, 4) for sx in (-1, 1)]
cat = join([catb, *ears], 'cat')
setmat(cat, fur)
cat_rig = armature('cat', [
    ('root', (0, 0, 0), (0, 0, 0.06), None),
    ('hips', (0, -0.15, 0.215), (0, 0.02, 0.22), 'root'),
    ('chest', (0, 0.02, 0.22), (0, 0.13, 0.23), 'hips'),
    ('neck', (0, 0.13, 0.235), (0, 0.215, 0.29), 'chest'),
    ('head', (0, 0.215, 0.29), (0, 0.3, 0.285), 'neck'),
    ('tail1', (0, -0.17, 0.225), (0, -0.27, 0.22), 'hips'),
    ('tail2', (0, -0.27, 0.22), (0, -0.37, 0.23), 'tail1'),
    ('tail3', (0, -0.37, 0.23), (0, -0.47, 0.29), 'tail2'),
    *[b for sx, s in ((1, 'L'), (-1, 'R')) for b in (
        ('fu' + s, (sx * 0.033, 0.11, 0.19), (sx * 0.032, 0.095, 0.09), 'chest'),
        ('fl' + s, (sx * 0.032, 0.095, 0.09), (sx * 0.031, 0.115, 0.014), 'fu' + s),
        ('fp' + s, (sx * 0.031, 0.115, 0.014), (sx * 0.031, 0.145, 0.009), 'fl' + s),
        ('hu' + s, (sx * 0.038, -0.12, 0.19), (sx * 0.04, -0.085, 0.115), 'hips'),
        ('hm' + s, (sx * 0.04, -0.085, 0.115), (sx * 0.036, -0.165, 0.05), 'hu' + s),
        ('hl' + s, (sx * 0.036, -0.165, 0.05), (sx * 0.034, -0.15, 0.012), 'hm' + s),
        ('hp' + s, (sx * 0.034, -0.15, 0.012), (sx * 0.034, -0.122, 0.009), 'hl' + s))],
])
skin(cat, cat_rig, power=5, groups=[
    (lambda p: p.y > 0.2 and p.z > 0.25, ['head', 'neck']),
    (lambda p: p.y < -0.185 and p.z > 0.19 and abs(p.x) < 0.025, ['tail1', 'tail2', 'tail3']),
    (lambda p: p.z < 0.165 and p.y > 0.04 and p.x > 0, ['fuL', 'flL', 'fpL']),
    (lambda p: p.z < 0.165 and p.y > 0.04 and p.x < 0, ['fuR', 'flR', 'fpR']),
    (lambda p: p.z < 0.16 and p.y < -0.04 and p.x > 0, ['huL', 'hmL', 'hlL', 'hpL']),
    (lambda p: p.z < 0.16 and p.y < -0.04 and p.x < 0, ['huR', 'hmR', 'hlR', 'hpR']),
    (lambda p: True, ['hips', 'chest', 'neck', 'head', 'fuL', 'fuR', 'huL', 'huR', 'tail1']),
])


def cat_walk(t, amp=1.0, run=False):
    """+X rotation swings a down-pointing bone forward"""
    k = {}
    ph = TAU * t
    # walk: lateral sequence (hind L, fore L, hind R, fore R). run: a bound, fronts together then hinds.
    off = {'L': (0.25, 0.0), 'R': (0.75, 0.5)} if not run else {'L': (0.0, 0.5), 'R': (0.06, 0.56)}
    for s, (of, oh) in off.items():
        a = ph + TAU * of
        swing = S(a)                      # +1 forward, -1 back
        lift = max(0.0, math.cos(a))      # foot up while moving forward
        k['fu' + s] = [(X, 26 * amp * swing)]
        k['fl' + s] = [(X, -55 * amp * lift)]
        k['fp' + s] = [(X, 30 * amp * lift)]
        b = ph + TAU * oh
        swing = S(b)
        lift = max(0.0, math.cos(b))
        k['hu' + s] = [(X, 24 * amp * swing)]
        k['hm' + s] = [(X, -30 * amp * lift)]
        k['hl' + s] = [(X, 45 * amp * lift)]
        k['hp' + s] = [(X, -20 * amp * lift)]
    bob = 0.005 * S(2 * ph) if not run else 0.025 * max(0, S(ph))
    k['__loc__'] = {'root': (0, 0, bob - 0.006)}
    k['hips'] = [(X, (8 * S(ph) if run else 0)), (Z, 3 * S(ph))]
    k['chest'] = [(X, (-12 * S(ph + 0.6) if run else 0)), (Z, -3 * S(ph))]
    k['neck'] = [(X, -4 if not run else -12)]
    k['head'] = [(X, 3 * S(2 * ph)), (Z, 2 * S(ph))]
    k['tail1'] = [(X, 12 if not run else 4), (Z, 10 * S(ph))]
    k['tail2'] = [(Z, 12 * S(ph - 0.7)), (X, 6)]
    k['tail3'] = [(Z, 14 * S(ph - 1.4)), (X, 14)]
    return k


def cat_sit(t):
    ph = TAU * t
    k = {}
    k['__loc__'] = {'root': (0, 0.0, -0.15)}
    k['hips'] = [(X, 42)]
    k['chest'] = [(X, 6)]
    k['neck'] = [(X, -26)]
    k['head'] = [(X, -18), (Z, 7 * S(ph))]
    for s in 'LR':
        k['fu' + s] = [(X, -46)]
        k['fl' + s] = [(X, 0)]
        k['fp' + s] = [(X, 4)]
        k['hu' + s] = [(X, 48)]
        k['hm' + s] = [(X, 120)]
        k['hl' + s] = [(X, -75)]
        k['hp' + s] = [(X, -30)]
    # tail laid along the floor round the feet, the tip flicking
    k['tail1'] = [(X, -8), (Z, 60)]
    k['tail2'] = [(Z, 55)]
    k['tail3'] = [(Z, 40 + 25 * max(0, S(ph * 2)) ** 3), (X, 30)]
    return k


action(cat_rig, 'cat_walk', 24, lambda t: cat_walk(t))
action(cat_rig, 'cat_run', 12, lambda t: cat_walk(t, 1.5, True))
action(cat_rig, 'cat_sit', 90, cat_sit)

# ====================================================================== PIGEON (feral grey, perched in the conduit)
pgrey = mat('pigeon_grey', srgb(0x6e7378), 0.8)
pdark = mat('pigeon_wing', srgb(0x4a4f54), 0.85)
pbeak = mat('pigeon_beak', srgb(0x2b2622), 0.6)
pbody = skinmesh('pbody', [(0, -0.075, 0.115), (0, -0.02, 0.112), (0, 0.04, 0.125), (0, 0.075, 0.16), (0, 0.095, 0.2), (0, 0.112, 0.212), (0, 0.124, 0.208)],
                 chain(range(7)), [(0.03, 0.028), (0.05, 0.048), (0.052, 0.05), (0.03, 0.032), (0.027, 0.027), (0.022, 0.02), (0.008, 0.008)], 1)
setmat(pbody, pgrey)
ptail = flat('ptail', [(-0.022, -0.06, 0.122), (0.022, -0.06, 0.122), (0.034, -0.175, 0.1), (0, -0.182, 0.099), (-0.034, -0.175, 0.1)], 0.005)
setmat(ptail, pdark)
beak = cone('beak', (0, 0.122, 0.208), (0, 0.146, 0.2), 0.0065, 0, 5)
setmat(beak, pbeak)
legs = [cone('leg', (sx * 0.016, 0.0, 0.07), (sx * 0.018, 0.012, 0.0), 0.0045, 0.0035, 4) for sx in (-1, 1)]
for l in legs:
    setmat(l, pbeak)
# folded wings: long dark blades hugging the flanks, tips crossing over the tail
fold = []
for sx in (-1, 1):
    pts = [(0, 0.06, 0.15), (0, 0.0, 0.165), (0, -0.09, 0.14), (0, -0.15, 0.118), (0, -0.09, 0.105), (0, 0.0, 0.1), (0, 0.05, 0.12)]
    w = flat('fold', [(p[1], p[2], 0) for p in pts], 0.005)   # build in the XY plane, then stand it on the flank
    w.rotation_euler = (0, math.radians(-90 * sx), 0)
    w.location = (0, 0, 0)
    select_only([w], w)
    me = w.data
    for v in me.vertices:
        y, z, d = v.co.x, v.co.y, v.co.z
        v.co = Vector((sx * (0.042 + d) * (1.0 if y > -0.06 else max(0.25, 1 + (y + 0.06) * 6)), y, z))
    w.rotation_euler = (0, 0, 0)
    setmat(w, pdark)
    fold.append(w)
pigeon = join([pbody, ptail, beak, *legs, *fold], 'pigeon')
# spread wings for flight, a separate mesh the game shows only in the air
spread = []
for sx in (-1, 1):
    pts = [(sx * 0.02, 0.045, 0.15), (sx * 0.13, 0.06, 0.152), (sx * 0.25, 0.02, 0.15), (sx * 0.33, -0.04, 0.148),
           (sx * 0.24, -0.06, 0.15), (sx * 0.15, -0.085, 0.15), (sx * 0.06, -0.08, 0.15), (sx * 0.02, -0.05, 0.15)]
    if sx < 0:
        pts = list(reversed(pts))
    w = flat('wing', pts, 0.005)
    spread.append(w)
pwings = join(spread, 'pigeon_wings')
setmat(pwings, pdark)
pig_rig = armature('pigeon', [
    ('root', (0, 0, 0), (0, 0, 0.05), None),
    ('body', (0, -0.08, 0.115), (0, 0.05, 0.125), 'root'),
    ('neck', (0, 0.05, 0.13), (0, 0.095, 0.195), 'body'),
    ('head', (0, 0.095, 0.195), (0, 0.15, 0.205), 'neck'),
    ('tail', (0, -0.06, 0.12), (0, -0.18, 0.1), 'body'),
    *[b for sx, s in ((1, 'L'), (-1, 'R')) for b in (
        ('wi' + s, (sx * 0.02, 0.0, 0.15), (sx * 0.14, 0.0, 0.15), 'body'),
        ('wo' + s, (sx * 0.14, 0.0, 0.15), (sx * 0.33, -0.03, 0.15), 'wi' + s))],
])
skin(pigeon, pig_rig, power=5, groups=[
    (lambda p: p.z > 0.185 and p.y > 0.08, ['head']),
    (lambda p: p.y < -0.06 and abs(p.x) < 0.03 and p.z > 0.09, ['tail', 'body']),
    (lambda p: True, ['body', 'neck', 'head']),
])
pwings.parent = pig_rig
for sx, s in ((1, 'L'), (-1, 'R')):
    pwings.vertex_groups.new(name='wi' + s)
    pwings.vertex_groups.new(name='wo' + s)
pwings.vertex_groups.new(name='body')
for v in pwings.data.vertices:
    ax = abs(v.co.x)
    s = 'L' if v.co.x > 0 else 'R'
    if ax < 0.03:
        pwings.vertex_groups['body'].add([v.index], 1, 'REPLACE')
        continue
    u = min(1, max(0, (ax - 0.11) / 0.06))
    if u < 1:
        pwings.vertex_groups['wi' + s].add([v.index], 1 - u, 'REPLACE')
    if u > 0:
        pwings.vertex_groups['wo' + s].add([v.index], u, 'REPLACE')
mod = pwings.modifiers.new('rig', 'ARMATURE')
mod.object = pig_rig


def pig_perch(t):
    """idle: breathing, a look round, then the nod"""
    ph = TAU * t
    k = {}
    look = S(ph) * 40 if t < 0.5 else 0
    nod = max(0, S((t - 0.62) / 0.38 * TAU * 2)) if t > 0.62 else 0
    k['neck'] = [(X, -14 * nod)]
    k['head'] = [(Z, look), (X, 18 * nod)]
    k['tail'] = [(X, 3 * S(ph * 3))]
    k['__loc__'] = {'root': (0, 0, 0.0015 * S(ph * 6))}
    return k


def pig_coo(t):
    """the puffed, bowing coo"""
    ph = TAU * t
    k = {}
    bow = max(0, S(ph))
    k['body'] = [(X, -12 * bow)]
    k['neck'] = [(X, 24 * bow)]
    k['head'] = [(X, -12 * bow)]
    k['tail'] = [(X, -16 * bow)]
    return k


def pig_fly(t):
    """flap: +Y rotation lifts the left wing"""
    ph = TAU * t
    k = {}
    for sx, s in ((1, 'L'), (-1, 'R')):
        k['wi' + s] = [(Y, -sx * (50 * S(ph) + 8))]
        k['wo' + s] = [(Y, -sx * 30 * S(ph - 0.9))]
    k['body'] = [(X, 8)]
    k['neck'] = [(X, -12)]
    k['head'] = [(X, 4)]
    k['tail'] = [(X, -4 + 5 * S(ph))]
    k['__loc__'] = {'root': (0, 0, 0.012 * S(ph + math.pi))}
    return k


action(pig_rig, 'pigeon_perch', 120, pig_perch)
action(pig_rig, 'pigeon_coo', 36, pig_coo)
action(pig_rig, 'pigeon_fly', 8, pig_fly)

# ====================================================================== RAT (brown-black roof rat)
rfur = mat('rat_fur', srgb(0x2e2925), 0.9)
rtail = mat('rat_tail', srgb(0x4a3a36), 0.55)
rbody = skinmesh('rbody', [(0, -0.085, 0.035), (0, -0.04, 0.042), (0, 0.02, 0.04), (0, 0.06, 0.036), (0, 0.09, 0.03), (0, 0.108, 0.026)], chain(range(6)),
                 [(0.022, 0.02), (0.038, 0.034), (0.033, 0.03), (0.022, 0.021), (0.013, 0.012), (0.004, 0.004)], 1)
rears = [sphere('rear', (sx * 0.016, 0.058, 0.06), 0.011, (1, 0.4, 1)) for sx in (-1, 1)]
rbody = join([rbody, *rears], 'rbody')
setmat(rbody, rfur)
rt = [cone('rtail', (0, -0.09, 0.04), (0, -0.16, 0.025), 0.007, 0.005, 5),
      cone('rtail', (0, -0.16, 0.025), (0, -0.23, 0.015), 0.005, 0.003, 5),
      cone('rtail', (0, -0.23, 0.015), (0, -0.3, 0.012), 0.003, 0.0015, 5)]
for c in rt:
    setmat(c, rtail)
rat = join([rbody, *rt], 'rat')
rat_rig = armature('rat', [
    ('root', (0, 0, 0), (0, 0, 0.03), None),
    ('body', (0, -0.08, 0.045), (0, 0.02, 0.045), 'root'),
    ('head', (0, 0.02, 0.045), (0, 0.115, 0.032), 'body'),
    ('t1', (0, -0.09, 0.04), (0, -0.16, 0.025), 'body'),
    ('t2', (0, -0.16, 0.025), (0, -0.23, 0.015), 't1'),
    ('t3', (0, -0.23, 0.015), (0, -0.3, 0.012), 't2'),
])
skin(rat, rat_rig, groups=[(lambda p: p.y < -0.085 and p.z < 0.045 and abs(p.x) < 0.012, ['t1', 't2', 't3']),
                           (lambda p: True, ['body', 'head'])])


def rat_run(t):
    ph = TAU * t
    return {'__loc__': {'root': (0, 0, 0.008 * abs(S(ph)))},
            'body': [(X, 6 * S(ph))], 'head': [(X, -5 * S(ph + 0.8)), (Z, 3 * S(ph * 0.5))],
            't1': [(Z, 18 * S(ph * 0.5)), (X, 4)], 't2': [(Z, 22 * S(ph * 0.5 - 0.8))], 't3': [(Z, 25 * S(ph * 0.5 - 1.6))]}


def rat_sniff(t):
    ph = TAU * t
    tw = S(ph * 8) * (1 if (t * 4) % 1 < 0.5 else 0)
    return {'head': [(X, -6 + 4 * tw), (Z, 18 * S(ph))], 'body': [(X, -4)],
            't1': [(Z, 8 * S(ph))], 't2': [(Z, 10 * S(ph - 0.5))], 't3': [(Z, 14 * S(ph - 1))]}


action(rat_rig, 'rat_run', 6, rat_run)
action(rat_rig, 'rat_sniff', 60, rat_sniff)

# ====================================================================== BAT (fruit bat, courtyard only)
bfur = mat('bat', srgb(0x161312), 0.9)
bb = join([sphere('bb', (0, 0, 0), 0.025, (0.8, 1.6, 0.8)), sphere('bh', (0, 0.045, 0.004), 0.016)], 'bb')
bw = []
for sx in (-1, 1):
    pts = [(sx * 0.015, 0.02, 0), (sx * 0.09, 0.03, 0), (sx * 0.18, 0.0, 0), (sx * 0.15, -0.035, 0),
           (sx * 0.11, -0.02, 0), (sx * 0.07, -0.05, 0), (sx * 0.03, -0.04, 0)]
    if sx < 0:
        pts = list(reversed(pts))
    bw.append(flat('bwing', pts, 0.003))
bat = join([bb, *bw], 'bat')
setmat(bat, bfur)
bat_rig = armature('bat', [
    ('root', (0, 0, 0), (0, 0.04, 0), None),
    *[b for sx, s in ((1, 'L'), (-1, 'R')) for b in (
        ('wi' + s, (sx * 0.015, 0, 0), (sx * 0.09, 0, 0), 'root'),
        ('wo' + s, (sx * 0.09, 0, 0), (sx * 0.18, 0, 0), 'wi' + s))],
])
bat.parent = bat_rig
for n in ('root', 'wiL', 'woL', 'wiR', 'woR'):
    bat.vertex_groups.new(name=n)
for v in bat.data.vertices:
    ax = abs(v.co.x)
    s_ = 'L' if v.co.x > 0 else 'R'
    if ax < 0.022:
        bat.vertex_groups['root'].add([v.index], 1, 'REPLACE')
        continue
    u = min(1, max(0, (ax - 0.07) / 0.04))
    if u < 1:
        bat.vertex_groups['wi' + s_].add([v.index], 1 - u, 'REPLACE')
    if u > 0:
        bat.vertex_groups['wo' + s_].add([v.index], u, 'REPLACE')
bat.modifiers.new('rig', 'ARMATURE').object = bat_rig


def bat_flap(t):
    ph = TAU * t
    k = {}
    for sx, s in ((1, 'L'), (-1, 'R')):
        k['wi' + s] = [(Y, -sx * 55 * S(ph))]
        k['wo' + s] = [(Y, -sx * 35 * S(ph - 1.0))]
    return k


action(bat_rig, 'bat_flap', 8, bat_flap)

# ---------------------------------------------------------------- lay them out for the check render, then export
for ob, x in ((cat_rig, 0), (pig_rig, 3), (rat_rig, 6), (bat_rig, 9)):
    ob.location.y = x
if RDIR:
    os.makedirs(RDIR, exist_ok=True)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    col.objects.link(cam)
    scn.camera = cam
    cam.data.lens = 40
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3
    sun.rotation_euler = (0.7, 0.2, 0.6)
    col.objects.link(sun)
    world = bpy.data.worlds.new('w')
    scn.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.5, 0.52, 0.5, 1)
    scn.render.engine = 'CYCLES'
    scn.cycles.samples = 6
    scn.cycles.use_denoising = False
    scn.cycles.device = 'CPU'
    for m in bpy.data.materials:
        b = m.node_tree.nodes.get('Principled BSDF'); c = b.inputs['Base Color'].default_value
        b.inputs['Base Color'].default_value = (min(1, c[0] * 4 + .05), min(1, c[1] * 4 + .05), min(1, c[2] * 4 + .05), 1)
    scn.render.resolution_x, scn.render.resolution_y = 420, 300
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
    shots = [(cat_rig, 'cat_walk'), (cat_rig, 'cat_run'), (cat_rig, 'cat_sit'), (pig_rig, 'pigeon_perch'), (pig_rig, 'pigeon_coo'), (pig_rig, 'pigeon_fly'),
             (rat_rig, 'rat_run'), (bat_rig, 'bat_flap')]
    size = {cat_rig: 0.75, pig_rig: 0.55, rat_rig: 0.45, bat_rig: 0.5}
    for (rig, a) in shots:
        for r2 in (cat_rig, pig_rig, rat_rig, bat_rig):
            for tr in r2.animation_data.nla_tracks:
                tr.mute = (r2 is not rig) or tr.name != a
        for view in ('side', 'top'):
            d = size[rig] * 2.2
            if view == 'side':
                cam.location = (d, rig.location.y, 0.15 if rig is not bat_rig else 0)
                cam.rotation_euler = (math.radians(90), 0, math.radians(90))
            else:
                cam.location = (d * 0.6, rig.location.y + d * 0.6, 0.15 + d * 0.5)
                cam.rotation_euler = (math.radians(62), 0, math.radians(135))
            for fr in ((1, 4) if a != 'rest' else (1,)):
                scn.frame_set(fr)
                scn.render.filepath = os.path.join(RDIR, f'{a}-{view}-{fr}.png')
                bpy.ops.render.render(write_still=True)
for ob in (cat_rig, pig_rig, rat_rig, bat_rig):
    ob.location.y = 0
    for tr in ob.animation_data.nla_tracks:
        tr.mute = False
scn.frame_set(1)
for ob in list(bpy.data.objects):
    if ob.type in ('CAMERA', 'LIGHT'):
        bpy.data.objects.remove(ob)
select_only([o for o in bpy.data.objects], cat_rig)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animations=True, export_animation_mode='ACTIONS',
                          export_skins=True, export_morph=False, export_apply=False, export_yup=True,
                          export_texcoords=False, export_normals=True, export_materials='EXPORT', export_cameras=False,
                          export_lights=False, export_force_sampling=True, export_optimize_animation_size=True,
                          export_def_bones=True)
print('EXPORTED', OUT, os.path.getsize(OUT))
for ob in bpy.data.objects:
    if ob.type == 'MESH':
        print(ob.name, len(ob.data.polygons), 'faces')
