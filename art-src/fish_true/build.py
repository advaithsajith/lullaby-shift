# Lullaby Shift v2 / The Lure: the Fish's true form as an in-game asset (FISH-TRUE-FORM.md, "How it's built" step 3).
# Built from the approved reference scenes (art-src/lure_reveal/ref_frame.py, ref_grate.py): the same throat profile,
# lips, eye placement and lure-light spiral, rebuilt at game budgets. Parts only (page-scales, ribbed throat, lips,
# eye sockets, stalk); the creature's outline is never modelled, and a flank skirt runs on past the lips into the haze
# so no edge can be framed. The eyes themselves are drawn by the game (they reuse the Fish's paintEye, so the
# Foresight plays in them): the .glb carries only where each eye sits and how big it is.
#
#   /tmp/bvenv/bin/python art-src/fish_true/build.py <out.glb> [check_dir]          (Blender 5.3 as a Python module)
#   scripts/blender.sh art-src/fish_true/build.py <out.glb> [check_dir]
#   node scripts/glb2js.mjs <out.glb> src/mods/creatures/fish_true_model.js FISH_TRUE_GLB --budget-kb=700
#
# Output, in one .glb:
#   LOD0  (FOUND pull-back)   throat + lips + flank + stalk, one mesh, 1024^2 atlas (albedo x AO); eye/orb placements
#   LOD1  (OVERGROWN, close)  the same at about a quarter of the triangles, fewer eyes
#   LOD2  (Night 5 grate)     coarse throat + lips, vertex colour only (no texture), no eyes
# Atlas (glTF uv space, each region 0.5 x 0.5, tiled by the game's shader with fract()):
#   page (0,0)  ruled-paper scales      skin (0.5,0)  pale page-scale skin
#   lip  (0,0.5) wrinkled lip           flesh (0.5,0.5) wet dark throat flesh
# Mesh UVs are *tile coordinates* (they run past 1); vertex attribute _REGION isn't needed: each part is its own
# primitive, and its material name says the region.
import bpy, bmesh, math, os, random, sys, json, struct
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
OUT = os.path.abspath(argv[0] if argv else 'out/fish_true.glb')
CHECK = os.path.abspath(argv[1]) if len(argv) > 1 else None
TMP = os.path.join(os.path.dirname(OUT), 'fish_true_tmp'); os.makedirs(TMP, exist_ok=True)
TILE, SAMPLES = 512, 24

DEPTH, R_LIP, R_DEEP = 150.0, 52.0, 9.0          # metres, as the approved hero frame


def r_at(t):           # throat radius at depth fraction t (0 = lips, 1 = St. Wren's). Same profile as ref_frame.py
    return R_DEEP + (R_LIP - R_DEEP) * (1 - t) ** 1.7 + 1.1 * math.sin(t * 70) * (1 - t * 0.6)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def node_mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    return m, m.node_tree, m.node_tree.nodes['Principled BSDF']


def link(nt, a, b): nt.links.new(a, b)


# ================================================================ 1. the atlas: four tileable patches, rendered top-down
def ortho_render(path, samples=SAMPLES, sun=(0.5, 0.35), sun_e=2.0, sky=0.55):
    scn = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = 1.0; cam.location = (0.5, 0.5, 5); cam.rotation_euler = (0, 0, 0)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = sky; scn.world = w
    L = bpy.data.lights.new('sun', 'SUN'); L.energy = sun_e; L.angle = math.radians(12)
    lo = bpy.data.objects.new('sun', L); scn.collection.objects.link(lo); lo.rotation_euler = (sun[0], sun[1], 0.6)
    scn.render.engine = 'CYCLES'; scn.cycles.device = 'CPU'; scn.cycles.samples = samples; scn.cycles.use_denoising = True
    scn.cycles.max_bounces = 3
    scn.render.resolution_x = scn.render.resolution_y = TILE
    scn.view_settings.view_transform = 'Standard'; scn.view_settings.look = 'None'
    scn.render.image_settings.file_format = 'PNG'; scn.render.filepath = path
    bpy.ops.render.render(write_still=True)


def scale_cards(path, kind, seed):
    """Overlapping page-scales on a 1 x 1 tile, wrapped at every edge so the render tiles. kind: 'page' | 'skin'."""
    reset(); rng = random.Random(seed)
    m, nt, b = node_mat(kind)
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); link(nt, tc.outputs['UV'], sep.inputs[0])
    att = nt.nodes.new('ShaderNodeAttribute'); att.attribute_name = 'tint'
    if kind == 'page':
        # ruled lines across each page, a red margin on some, faded handwriting on a few
        rule = nt.nodes.new('ShaderNodeMath'); rule.operation = 'MULTIPLY'; rule.inputs[1].default_value = 11.0; link(nt, sep.outputs['Y'], rule.inputs[0])
        fr = nt.nodes.new('ShaderNodeMath'); fr.operation = 'FRACT'; link(nt, rule.outputs[0], fr.inputs[0])
        ln = nt.nodes.new('ShaderNodeMath'); ln.operation = 'LESS_THAN'; ln.inputs[1].default_value = 0.07; link(nt, fr.outputs[0], ln.inputs[0])
        mg = nt.nodes.new('ShaderNodeMath'); mg.operation = 'COMPARE'; mg.inputs[1].default_value = 0.2; mg.inputs[2].default_value = 0.012; link(nt, sep.outputs['X'], mg.inputs[0])
        wr = nt.nodes.new('ShaderNodeTexNoise'); wr.inputs['Scale'].default_value = 38; wr.inputs['Detail'].default_value = 4
        link(nt, tc.outputs['UV'], wr.inputs['Vector'])
        wrr = nt.nodes.new('ShaderNodeMath'); wrr.operation = 'GREATER_THAN'; wrr.inputs[1].default_value = 0.62; link(nt, wr.outputs['Fac'], wrr.inputs[0])
        wline = nt.nodes.new('ShaderNodeMath'); wline.operation = 'LESS_THAN'; wline.inputs[1].default_value = 0.45; link(nt, fr.outputs[0], wline.inputs[0])
        wm = nt.nodes.new('ShaderNodeMath'); wm.operation = 'MULTIPLY'; link(nt, wrr.outputs[0], wm.inputs[0]); link(nt, wline.outputs[0], wm.inputs[1])
        ink = nt.nodes.new('ShaderNodeAttribute'); ink.attribute_name = 'ink'
        wsel = nt.nodes.new('ShaderNodeSeparateColor'); link(nt, ink.outputs['Color'], wsel.inputs[0])   # tint.b > 0.5 = a written page
        wm2 = nt.nodes.new('ShaderNodeMath'); wm2.operation = 'MULTIPLY'; link(nt, wm.outputs[0], wm2.inputs[0]); link(nt, wsel.outputs['Blue'], wm2.inputs[1])
        base = nt.nodes.new('ShaderNodeMix'); base.data_type = 'RGBA'; base.inputs['Factor'].default_value = 0.0
        base.inputs['A'].default_value = (0.78, 0.75, 0.66, 1)
        tintm = nt.nodes.new('ShaderNodeMix'); tintm.data_type = 'RGBA'; tintm.blend_type = 'MULTIPLY'; tintm.inputs['Factor'].default_value = 1
        link(nt, base.outputs['Result'], tintm.inputs['A']); link(nt, att.outputs['Color'], tintm.inputs['B'])
        c1 = nt.nodes.new('ShaderNodeMix'); c1.data_type = 'RGBA'; link(nt, tintm.outputs['Result'], c1.inputs['A']); c1.inputs['B'].default_value = (0.3, 0.38, 0.52, 1)
        f1 = nt.nodes.new('ShaderNodeMath'); f1.operation = 'MULTIPLY'; f1.inputs[1].default_value = 0.55; link(nt, ln.outputs[0], f1.inputs[0]); link(nt, f1.outputs[0], c1.inputs['Factor'])
        c2 = nt.nodes.new('ShaderNodeMix'); c2.data_type = 'RGBA'; link(nt, c1.outputs['Result'], c2.inputs['A']); c2.inputs['B'].default_value = (0.62, 0.22, 0.18, 1)
        f2 = nt.nodes.new('ShaderNodeMath'); f2.operation = 'MULTIPLY'; f2.inputs[1].default_value = 0.5; link(nt, mg.outputs[0], f2.inputs[0]); link(nt, f2.outputs[0], c2.inputs['Factor'])
        c3 = nt.nodes.new('ShaderNodeMix'); c3.data_type = 'RGBA'; link(nt, c2.outputs['Result'], c3.inputs['A']); c3.inputs['B'].default_value = (0.16, 0.17, 0.24, 1)
        f3 = nt.nodes.new('ShaderNodeMath'); f3.operation = 'MULTIPLY'; f3.inputs[1].default_value = 0.4; link(nt, wm2.outputs[0], f3.inputs[0]); link(nt, f3.outputs[0], c3.inputs['Factor'])
        out = c3
        b.inputs['Roughness'].default_value = 0.45
    else:
        st = nt.nodes.new('ShaderNodeTexNoise'); st.inputs['Scale'].default_value = 9; st.inputs['Detail'].default_value = 6; link(nt, tc.outputs['UV'], st.inputs['Vector'])
        out = nt.nodes.new('ShaderNodeMix'); out.data_type = 'RGBA'; out.blend_type = 'MULTIPLY'; out.inputs['Factor'].default_value = 0.35
        tintm = nt.nodes.new('ShaderNodeMix'); tintm.data_type = 'RGBA'; tintm.blend_type = 'MULTIPLY'; tintm.inputs['Factor'].default_value = 1
        tintm.inputs['A'].default_value = (0.74, 0.68, 0.62, 1); link(nt, att.outputs['Color'], tintm.inputs['B'])
        link(nt, tintm.outputs['Result'], out.inputs['A']); link(nt, st.outputs['Color'], out.inputs['B'])
        b.inputs['Roughness'].default_value = 0.35
    # the free edge of each scale is darker: the wet shadow of the one above
    ed = nt.nodes.new('ShaderNodeMapRange'); ed.inputs['From Min'].default_value = 0.0; ed.inputs['From Max'].default_value = 0.22
    ed.inputs['To Min'].default_value = 0.55; ed.inputs['To Max'].default_value = 1.0; link(nt, sep.outputs['Y'], ed.inputs['Value'])
    em = nt.nodes.new('ShaderNodeMix'); em.data_type = 'RGBA'; em.blend_type = 'MULTIPLY'; em.inputs['Factor'].default_value = 1
    link(nt, out.outputs['Result'], em.inputs['A']); link(nt, ed.outputs['Result'], em.inputs['B'])
    link(nt, em.outputs['Result'], b.inputs['Base Color'])

    rows, cols = (7, 5) if kind == 'page' else (10, 8)
    w, h = 1.0 / cols * 1.75, 1.0 / rows * 2.3
    me = bpy.data.meshes.new('card'); bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UV'); NX, NY = 8, 10
    vs = [[bm.verts.new(((i / NX - 0.5) * w, (j / NY - 0.5) * h, 0)) for i in range(NX + 1)] for j in range(NY + 1)]
    for j in range(NY):
        for i in range(NX):
            f = bm.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]))
            for lp, (a, c) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))): lp[uvl].uv = (a / NX, c / NY)
    # round the free (lower) end: pull its corners in, and curl the page a little
    for row in vs:
        for v in row:
            u, t = v.co.x / w + 0.5, v.co.y / h + 0.5
            if t < 0.42: v.co.x *= max(0.05, math.sqrt(max(0.0, 1 - ((0.42 - t) / 0.42) ** 2)))   # a round free end
            v.co.z = 0.012 * math.sin(u * math.pi) + 0.02 * (1 - t) ** 2
    bm.to_mesh(me); bm.free(); me.materials.append(m)
    me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT'); me.color_attributes.new('ink', 'FLOAT_COLOR', 'POINT')
    k = 0
    for r in range(rows):
        for c in range(cols):
            x = (c + 0.5 * (r % 2) + rng.uniform(-0.12, 0.12)) / cols; y = (r + rng.uniform(-0.1, 0.1)) / rows
            ang = rng.uniform(-0.12, 0.12)
            if kind == 'page': s = rng.uniform(0.78, 1.0); col = (s, s * rng.uniform(0.95, 0.99), 1.0 if rng.random() < 0.22 else 0.0)
            else: s = rng.uniform(0.82, 1.0); col = (s, s * rng.uniform(0.93, 1.0), s * rng.uniform(0.9, 1.0))
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    if not (-0.25 < x + dx < 1.25 and -0.3 < y + dy < 1.3): continue
                    mm = me.copy()
                    for d in mm.color_attributes['tint'].data: d.color = (col[0], col[1], col[1] * 0.94 if kind == 'page' else col[2], 1)
                    for d in mm.color_attributes['ink'].data: d.color = (0, 0, col[2] if kind == 'page' else 0, 1)
                    o = bpy.data.objects.new(f'c{k}', mm); bpy.context.scene.collection.objects.link(o); k += 1
                    # later rows lie on top; a copy wrapped one tile up lies on top of everything in that tile
                    o.location = (x + dx, y + dy, 0.006 * (rows - r) + dy * -0.006 * rows); o.rotation_euler = (0, 0, ang)
    # backing so no gap ever shows white
    bpy.ops.mesh.primitive_plane_add(size=3, location=(0.5, 0.5, -0.06)); bk = bpy.context.object
    bm2, _, bb = node_mat('back'); bb.inputs['Base Color'].default_value = (0.25, 0.23, 0.2, 1); bk.data.materials.append(bm2)
    ortho_render(path, sun=(0.35, -0.3), sun_e=2.4, sky=0.5)


def height_tile(path, kind, seed, N=160):
    """A periodic height field (integer frequencies, so it tiles), rendered top-down under a raking light."""
    reset(); rng = random.Random(seed)
    waves = []
    if kind == 'lip':      # vertical wrinkles, a few soft folds
        for _ in range(26): waves.append((rng.randint(6, 26), rng.randint(-2, 2), rng.uniform(0.004, 0.012), rng.random() * math.tau))
        for _ in range(6): waves.append((rng.randint(1, 3), rng.randint(1, 3), rng.uniform(0.01, 0.03), rng.random() * math.tau))
        lo, hi = (0.32, 0.12, 0.12), (0.72, 0.45, 0.44)
    else:                  # flesh: ridged, wet, darker in the folds
        for _ in range(22): waves.append((rng.randint(-8, 8), rng.randint(2, 14), rng.uniform(0.004, 0.016), rng.random() * math.tau))
        lo, hi = (0.05, 0.012, 0.015), (0.3, 0.1, 0.09)
    me = bpy.data.meshes.new('h'); bm = bmesh.new()
    H = lambda u, v: sum(a * math.sin(math.tau * (n * u + m * v) + p) for n, m, a, p in waves)
    vs = [[bm.verts.new((i / N, j / N, H(i / N, j / N))) for i in range(N + 1)] for j in range(N + 1)]
    for j in range(N):
        for i in range(N): bm.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]))
    bm.to_mesh(me); bm.free()
    hs = [v.co.z for v in me.vertices]; h0, h1 = min(hs), max(hs)
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for v, d in zip(me.vertices, ca.data):
        t = ((v.co.z - h0) / (h1 - h0)) ** 0.8; d.color = (*[a + (b - a) * t for a, b in zip(lo, hi)], 1)
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new('h', me); bpy.context.scene.collection.objects.link(o)
    m, nt, b = node_mat(kind); a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'Col'; link(nt, a.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.3; me.materials.append(m)
    ortho_render(path, sun=(0.95, 0.2), sun_e=2.2, sky=0.6)


def make_atlas(path):
    import numpy as np
    parts = {}
    for name, fn, seed in (('page', lambda p: scale_cards(p, 'page', 3), 3), ('skin', lambda p: scale_cards(p, 'skin', 5), 5),
                           ('lip', lambda p: height_tile(p, 'lip', 7), 7), ('flesh', lambda p: height_tile(p, 'flesh', 9), 9)):
        p = os.path.join(TMP, f'tile_{name}.png')
        if not os.path.exists(p): fn(p)
        img = bpy.data.images.load(p); a = np.array(img.pixels[:], dtype=np.float32).reshape(TILE, TILE, 4); parts[name] = a
    # Blender image rows run bottom-up; glTF uv (0,0) is the top-left of the image. Place so that the glTF regions are
    # page (0,0) skin (0.5,0) lip (0,0.5) flesh (0.5,0.5).
    A = np.zeros((TILE * 2, TILE * 2, 4), np.float32)
    A[TILE:, :TILE] = parts['page']; A[TILE:, TILE:] = parts['skin']; A[:TILE, :TILE] = parts['lip']; A[:TILE, TILE:] = parts['flesh']
    A[..., 3] = 1
    img = bpy.data.images.new('fish_true_atlas', TILE * 2, TILE * 2); img.pixels.foreach_set(A.ravel())
    img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    return path


# ================================================================ 2. the geometry, per LOD
LODS = {  # throat sides x rings, lips, flank, stalk, eyes, orbs
    0: dict(ns=56, nr=80, lip=(72, 14), flank=(56, 8), stalk=(10, 64), eyes=64, orbs=30),
    1: dict(ns=32, nr=44, lip=(44, 9), flank=(32, 5), stalk=(7, 32), eyes=22, orbs=12),
    2: dict(ns=20, nr=22, lip=(28, 6), flank=(20, 3), stalk=(5, 14), eyes=0, orbs=3),
}
TINT = {'page': (0.74, 0.71, 0.63), 'skin': (0.66, 0.6, 0.55), 'lip': (0.55, 0.32, 0.31), 'flesh': (0.3, 0.1, 0.1)}


def grid_mesh(name, nu, nv, fn, region, closed_u=True):
    """fn(u, v) -> (pos, (tu, tv)) with u, v in [0,1]; u wraps (a seam column is duplicated for the uv)."""
    me = bpy.data.meshes.new(name); bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap')
    vs, uvs = [], []
    for j in range(nv + 1):
        row, urow = [], []
        for i in range(nu + 1):
            p, uv = fn(i / nu, j / nv); row.append(bm.verts.new(p)); urow.append(uv)
        vs.append(row); uvs.append(urow)
    if closed_u:   # weld the seam positions (uv stays split by the face loops)
        for j in range(nv + 1): vs[j][nu].co = vs[j][0].co.copy()
    for j in range(nv):
        for i in range(nu):
            f = bm.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]))
            for lp, (a, c) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))): lp[uvl].uv = uvs[c][a]
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    ob['region'] = region
    return ob


def build_lod(k, root, mats, rng):
    P = LODS[k]; objs = []
    # ---- throat: ribbed like corridor modules, lined with pages; deeper = flesh shows between the pages
    def throat(u, v):
        t = v; z = -t * DEPTH; r = r_at(t); a = u * math.tau
        rib = 1 + 0.035 * max(0, math.sin(t * DEPTH / 6.0 * math.tau)) ** 6
        wob = 1 + 0.03 * math.sin(a * 5 + t * 9) + 0.02 * math.sin(a * 13 - t * 21)
        return Vector((math.cos(a) * r * wob * rib, math.sin(a) * r * wob * rib, z)), (u * 26, t * DEPTH / (math.tau * 30 / 26))
    objs.append(grid_mesh(f'L{k}_throat', P['ns'], P['nr'], throat, 'page'))
    # ---- lips: slack, pale, a torus squashed and sagging (ref_frame lips())
    def lip(u, v):
        a, b = u * math.tau, v * math.tau; R, rr = R_LIP + 2, 8.5
        sag = 1 + 0.08 * math.sin(a * 3 + 1) + 0.05 * math.sin(a * 7)
        x = (R + rr * math.cos(b) * sag) * math.cos(a); y = (R + rr * math.cos(b) * sag) * math.sin(a) * 0.92; z = 3 + rr * math.sin(b) * 0.62 * sag
        return Vector((x, y, z)), (u * 40, v * 3)
    objs.append(grid_mesh(f'L{k}_lips', P['lip'][0], P['lip'][1], lip, 'lip'))
    # ---- flank: skin running on outward from the lips, down and away into the haze (no edge ever framed)
    def flank(u, v):
        a = u * math.tau; rad = R_LIP + 9 + v * v * 260; z = 1 - v * v * 70
        return Vector((math.cos(a) * rad, math.sin(a) * rad * 0.94, z)), (u * 60, v * 30)
    objs.append(grid_mesh(f'L{k}_flank', P['flank'][0], P['flank'][1], flank, 'skin'))
    # ---- the throat floor (wet flesh) the hospital stands on
    def floor(u, v):
        a = u * math.tau; rad = (R_DEEP + 3) * v
        return Vector((math.cos(a) * rad, math.sin(a) * rad, -DEPTH + 0.6 - 1.5 * v * v)), (math.cos(a) * rad / 3, math.sin(a) * rad / 3)
    objs.append(grid_mesh(f'L{k}_floor', max(12, P['ns'] // 2), 3, floor, 'flesh'))
    # ---- the stalk: the line the Fish hangs from, from the hatch up past the lips (ref_frame stalk())
    pts = [Vector((1.5, 2.0, -DEPTH + 4)), Vector((-4, 6, -95)), Vector((3, -4, -45)), Vector((7, -12, -5)), Vector((5, -49, 38))]
    def bez(t):   # Catmull-Rom through pts
        n = len(pts) - 1; f = min(n - 1e-6, t * n); i = int(f); s = f - i
        p0, p1, p2, p3 = pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(n, i + 2)]
        return 0.5 * ((2 * p1) + (-p0 + p2) * s + (2 * p0 - 5 * p1 + 4 * p2 - p3) * s * s + (-p0 + 3 * p1 - 3 * p2 + p3) * s ** 3)
    def stalk(u, v):
        c = bez(v); d = (bez(min(1, v + 0.01)) - bez(max(0, v - 0.01))).normalized()
        x = d.cross(Vector((0, 0, 1))); x = x.normalized() if x.length > 1e-4 else Vector((1, 0, 0)); y = d.cross(x)
        a = u * math.tau; r = 0.55 * (1 + 0.15 * math.sin(v * 60))
        return c + (x * math.cos(a) + y * math.sin(a)) * r, (u * 2, v * 120)
    objs.append(grid_mesh(f'L{k}_stalk', P['stalk'][0], P['stalk'][1], stalk, 'skin'))
    for o in objs:
        o.parent = root; o.data.materials.append(mats[o['region']])
    # ---- eye placements (the eyes are drawn by the game): same rules as ref_frame eyes()
    placed = []; tries = 0; eng = random.Random(7)
    while len(placed) < P['eyes'] and tries < 6000:
        tries += 1
        t = 0.02 + 0.8 * eng.random() ** 1.6; a = eng.random() * math.tau
        size = max(0.5, (5.5 - 6.5 * t) * (0.55 + 0.6 * eng.random()))
        if len(placed) < 3:
            t = 0.03 + 0.03 * len(placed); size = 6.5 - len(placed); a = [math.radians(250), math.radians(300), math.radians(65)][len(placed)]
        if k == 1 and size < 1.6: continue           # the close LOD keeps the big ones only
        r = r_at(t) - size * 0.4; p = Vector((math.cos(a) * r, math.sin(a) * r, -t * DEPTH))
        if any((p - q).length < (s + size) * 1.15 for q, s in placed): continue
        placed.append((p, size))
        e = bpy.data.objects.new(f'L{k}_eye{len(placed):03d}', None); bpy.context.scene.collection.objects.link(e)
        e.location = p; e.scale = (size,) * 3; e.parent = root
        e['sleep'] = 1 if eng.random() < 0.12 and len(placed) > 3 else 0      # a few look away, down the throat
    # ---- the lure lights: a golden-angle spiral (ref_frame orbs())
    o_rng = random.Random(11)
    for i in range(P['orbs']):
        kk = i * (30 // P['orbs'])
        t = 0.06 + 0.78 * (kk / 30) + o_rng.uniform(-0.02, 0.02); a = kk * 2.399 + o_rng.uniform(-0.3, 0.3)
        rr = r_at(t) * o_rng.uniform(0.2, 0.62); size = max(0.35, (2.4 - 2.2 * t) * o_rng.uniform(0.6, 1.2))
        e = bpy.data.objects.new(f'L{k}_orb{i:02d}', None); bpy.context.scene.collection.objects.link(e)
        e.location = (math.cos(a) * rr, math.sin(a) * rr, -t * DEPTH); e.scale = (size,) * 3; e.parent = root
    h = bpy.data.objects.new(f'L{k}_hospital', None); bpy.context.scene.collection.objects.link(h); h.location = (0, 0, -DEPTH + 1); h.parent = root
    return objs


def bake_ao(objs, dist, samples=16):
    scn = bpy.context.scene; scn.render.engine = 'CYCLES'; scn.cycles.device = 'CPU'; scn.cycles.samples = samples
    scn.world = scn.world or bpy.data.worlds.new('w'); scn.world.light_settings.distance = dist
    for o in objs:
        me = o.data
        if 'AO' not in me.color_attributes: me.color_attributes.new('AO', 'BYTE_COLOR', 'POINT')
        me.color_attributes.active_color = me.color_attributes['AO']
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')


def finish_colors(objs, textured):
    # textured LODs keep AO (texture gives albedo); LOD2 gets albedo x AO in the vertex colour (no texture at all)
    for o in objs:
        ca = o.data.color_attributes['AO']; tint = TINT[o['region']]
        for d in ca.data:
            ao = d.color[0] ** 0.8
            d.color = (ao, ao, ao, 1) if textured else (tint[0] * ao, tint[1] * ao, tint[2] * ao, 1)


def main():
    atlas = os.path.join(TMP, 'atlas.png')
    make_atlas(atlas)
    scn = reset()
    img = bpy.data.images.load(atlas)
    mats = {}
    for name in ('page', 'skin', 'lip', 'flesh'):
        m, nt, b = node_mat(name)
        tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = img; link(nt, tx.outputs['Color'], b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = 0.4
        mats[name] = m
    plain = {}
    for name in ('page', 'skin', 'lip', 'flesh'):
        m, nt, b = node_mat(name + '_vc'); a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'AO'; link(nt, a.outputs['Color'], b.inputs['Base Color'])
        plain[name] = m
    rng = random.Random(1)
    report = {}
    for k in (0, 1, 2):
        root = bpy.data.objects.new(f'LOD{k}', None); scn.collection.objects.link(root); root.location = (k * 2000, 0, 0)
        objs = build_lod(k, root, mats if k < 2 else plain, rng)
        bpy.context.view_layer.update()
        bake_ao(objs, dist=8.0 if k < 2 else 14.0, samples=16 if k == 0 else 8)
        finish_colors(objs, textured=k < 2)
        if k == 2:   # no texture: drop the UVs
            for o in objs:
                while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
        tris = 0
        for o in objs:
            o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
        report[f'LOD{k}'] = {'mesh_tris': tris, 'eyes': len([c for c in root.children if 'eye' in c.name]), 'orbs': len([c for c in root.children if 'orb' in c.name])}
        root.location = (0, 0, 0)
    bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_normals=False, export_tangents=False,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_image_format='JPEG', export_jpeg_quality=78,
                              export_image_quality=78, export_extras=True, export_cameras=False, export_lights=False, export_apply=True,
                              export_animations=False, export_materials='EXPORT')
    shrink_glb(OUT)
    report['glb_kb'] = round(os.path.getsize(OUT) / 1024)
    print('REPORT', json.dumps(report))
    with open(os.path.join(os.path.dirname(OUT), 'fish_true_report.json'), 'w') as f: json.dump(report, f, indent=1)


def shrink_glb(path):
    """Store COLOR_0 (AO) as normalized unsigned bytes, as glTF core allows: a quarter of the float size."""
    import numpy as np
    buf = open(path, 'rb').read()
    jl = struct.unpack_from('<I', buf, 12)[0]; js = json.loads(buf[20:20 + jl]); b0 = 20 + jl
    bl = struct.unpack_from('<I', buf, b0)[0]; bin_ = bytearray(buf[b0 + 8:b0 + 8 + bl])
    views, accs = js['bufferViews'], js['accessors']
    out = bytearray(); newviews = []
    def add_view(data, target=None):
        while len(out) % 4: out.append(0)
        v = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data)}
        if target: v['target'] = target
        out.extend(data); newviews.append(v); return len(newviews) - 1
    remap = {}
    colors = {p['attributes']['COLOR_0'] for m in js.get('meshes', []) for p in m['primitives'] if 'COLOR_0' in p['attributes']}
    for ai, a in enumerate(accs):
        v = views[a['bufferView']]; n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        comp = {5126: 4, 5123: 2, 5125: 4, 5121: 1}[a['componentType']]
        raw = bytes(bin_[v.get('byteOffset', 0) + a.get('byteOffset', 0):][:a['count'] * n * comp])
        if ai in colors and a['componentType'] != 5121:
            arr = np.frombuffer(raw, dtype=np.float32 if a['componentType'] == 5126 else np.uint16).reshape(-1, n).astype(np.float32)
            if a['componentType'] == 5123: arr /= 65535
            arr = np.clip(arr[:, :3] * 255 + 0.5, 0, 255).astype(np.uint8)
            arr = np.concatenate([arr, np.full((len(arr), 1), 255, np.uint8)], 1)    # VEC4 so the stride is 4-aligned
            a.update(componentType=5121, normalized=True, type='VEC4'); a.pop('byteOffset', None)
            a['bufferView'] = add_view(arr.tobytes(), 34962)
        else:
            a.pop('byteOffset', None); a['bufferView'] = add_view(raw, v.get('target'))
    for im in js.get('images', []):
        v = views[im['bufferView']]; im['bufferView'] = add_view(bytes(bin_[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]))
    js['bufferViews'] = newviews
    while len(out) % 4: out.append(0)
    js['buffers'] = [{'byteLength': len(out)}]
    j = json.dumps(js, separators=(',', ':')).encode()
    while len(j) % 4: j += b' '
    total = 12 + 8 + len(j) + 8 + len(out)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total)); f.write(struct.pack('<II', len(j), 0x4E4F534A)); f.write(j)
        f.write(struct.pack('<II', len(out), 0x004E4942)); f.write(out)


main()
