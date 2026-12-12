# Lullaby Shift v2 / GRAPHICS item 1: baked light and AO for Ward C and the basement (Cycles, CPU).
#
# Input: out/ward_bake from `node scripts/export-ward.mjs out/ward_bake` (the game's own cells, exported per template:
# <cell>.glb with the shell triangles to bake into + every other opaque triangle as an occluder, <cell>.json with the
# shell charts, tube fixtures and openings, layout.json with the atlas layout the game reads).
# Output: <dir>/page<N>.jpg (1024² grey JPEG atlases) + <dir>/bake.npz (raw terms, for checks).
#
#   /tmp/bvenv/bin/python art-src/ward_bake/build.py out/ward_bake [--samples 48] [--only cell,cell]
#   scripts/blender.sh art-src/ward_bake/build.py out/ward_bake
#
# What one texel stores (RGB JPEG, R = tube light, G = B = ambient):
#   R = V * (0.6 + 0.4 AO)   V: how much of each live tube a texel really sees. Cycles direct diffuse from the tubes (soft
#       shadows from beds, desks, door frames) divided by the same tubes' unshadowed irradiance, integrated here.
#   G = (0.35 + 0.65 AO) * GI  AO: Cycles ambient occlusion (0.8 m); GI: Cycles bounce light (tubes' indirect + the
#       night through windows, louvres and the open gallery side), relative to the cell's median, 0.5..1.3.
# In the game R scales the tubes' diffuse light and G the ambient and bounce light (src/mods/world/bake.js). Flicker,
# dead tubes and blackouts stay live.
import bpy, sys, os, json, math, glob
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
DIR = argv[0]
SAMPLES = int(argv[argv.index('--samples') + 1]) if '--samples' in argv else 64
ONLY = set(argv[argv.index('--only') + 1].split(',')) if '--only' in argv else None
LAY = json.load(open(os.path.join(DIR, 'layout.json')))
SIZE, GUT, NPAGES = LAY['size'], LAY['gutter'], LAY['pages']


def b(p):                      # three (y up) -> Blender (z up)
    return (p[0], -p[2], p[1])


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = False
    sc.render.threads_mode = 'FIXED'; sc.render.threads = 2      # the machine is shared
    sc.cycles.max_bounces = 3; sc.cycles.diffuse_bounces = 3; sc.cycles.glossy_bounces = 0; sc.cycles.transmission_bounces = 0
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.0
    w.light_settings.distance = 0.8                              # AO reach
    return sc


def grey_mat(name, alb):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (alb, alb, alb, 1); p.inputs['Roughness'].default_value = 1.0
    return m


def area(name, pos, sx, sy, power, rot=(0, 0, 0)):
    L = bpy.data.lights.new(name, 'AREA'); L.shape = 'RECTANGLE'; L.size = sx; L.size_y = sy; L.energy = power
    o = bpy.data.objects.new(name, L); o.location = pos; o.rotation_euler = rot
    bpy.context.scene.collection.objects.link(o)
    return o


def openings(J):
    """Dim sky light at windows, louvres, glass and parapet sides: emits into the room (night sky, ~moonlight)."""
    out, objs = [], []
    for w in J['windows']:
        x0, z0, x1, z1, y = w['rect']; s = w['side']; ww = w['w']; yc = y + (w['y0'] + w['y1']) / 2; hh = w['y1'] - w['y0']
        out.append((s, w['at'], ww, yc, hh, (x0, z0, x1, z1)))
    for l in J['louvres']:
        x0, z0, x1, z1, y = l['rect']; s = l['side']
        along = (x1 - x0) if s in 'NS' else (z1 - z0)
        mid = (x0 + x1) / 2 if s in 'NS' else (z0 + z1) / 2
        lo, hi = (0.9, 2.4) if l['kind'] == 'louvre' else (0.95, 2.6) if l['kind'] == 'parapet' else (0.9, 2.8)
        out.append((s, mid, along, y + (lo + hi) / 2, hi - lo, (x0, z0, x1, z1)))
    for i, (s, at, ww, yc, hh, (x0, z0, x1, z1)) in enumerate(out):
        # position on the wall plane, 5 cm inside, facing into the room
        if s == 'N': p, n = (at, yc, z0 + 0.05), (0, 0, 1)
        elif s == 'S': p, n = (at, yc, z1 - 0.05), (0, 0, -1)
        elif s == 'W': p, n = (x0 + 0.05, yc, at), (1, 0, 0)
        else: p, n = (x1 - 0.05, yc, at), (-1, 0, 0)
        # area lights face -Z local: aim along the inward normal (Blender coords)
        nb = b(n); rot = (math.pi / 2, 0, math.atan2(-nb[0], nb[1]))
        objs.append(area('open%d' % i, b(p), ww, hh, 4.0 * ww * hh, rot))
    return objs


def tubes(J):
    out = []
    for i, f in enumerate(J['fixtures']):
        if f['bad'] >= 1.5 or f['I'] <= 0: continue
        a, c = f['a'], f['b']; mid = [(a[k] + c[k]) / 2 for k in range(3)]
        L = max(0.3, math.dist(a, c)); along_x = abs(c[0] - a[0]) > abs(c[2] - a[2])
        out.append(area('tube%d' % i, b(mid), L if along_x else 0.12, 0.12 if along_x else L, 30.0 * f['I']))
    return out


def bake(sc, obj, img, kind, passes=None):
    for o in bpy.context.scene.objects: o.select_set(False)
    obj.select_set(True); bpy.context.view_layer.objects.active = obj
    nt = obj.active_material.node_tree
    node = nt.nodes.get('bake_img') or nt.nodes.new('ShaderNodeTexImage'); node.name = 'bake_img'; node.image = img
    nt.nodes.active = node
    px = np.full(SIZE * SIZE * 4, -1.0, np.float32); img.pixels.foreach_set(px)
    kw = dict(type=kind, margin=0, use_clear=False)
    if passes: kw['pass_filter'] = passes
    bpy.ops.object.bake(**kw)
    a = np.empty(SIZE * SIZE * 4, np.float32); img.pixels.foreach_get(a)
    return a.reshape(SIZE, SIZE, 4)[:, :, 0]


def texel_geom(J):
    """Per chart: pixel indices of its inner rect and the 3D position + normal at each texel centre (three coords)."""
    out = []
    for c in J['charts']:
        x, y, w, h = c['px']; iw, ih = w - 2 * GUT, h - 2 * GUT
        cols = np.arange(x + GUT, x + GUT + iw); rows = np.arange(y + GUT, y + GUT + ih)
        S = (cols + 0.5 - (x + GUT)) / iw * c['w']; Q = (rows + 0.5 - (y + GUT)) / ih * c['h']
        SS, QQ = np.meshgrid(S, Q)
        o, u, v = (np.array(c[k], np.float64) for k in ('o', 'u', 'v'))
        P = o + SS[..., None] * u + QQ[..., None] * v
        out.append((rows, cols, P, np.array(c['n'], np.float64)))
    return out


def tube_E(P, N, fixtures, power=30.0, n=24):
    """Unshadowed irradiance from the tube area lights (Lambertian emitters facing down), integrated along each tube.
    Same lights as tubes(): a Cycles area light of power W gives radiance W / (pi A)."""
    E = np.zeros(P.shape[:-1])
    for f in fixtures:
        if f['bad'] >= 1.5 or f['I'] <= 0: continue
        A, B = np.array(f['a'], np.float64), np.array(f['b'], np.float64)
        W = power * f['I']
        for t in (np.arange(n) + 0.5) / n:
            S = A + (B - A) * t
            D = S - P; d2 = (D * D).sum(-1) + 1e-6; d = np.sqrt(d2)
            cr = np.clip((D @ N) / d, 0, 1)                    # at the receiver
            ce = np.clip(D[..., 1] / d, 0, 1)                  # at the emitter (faces -y, so it sees points below it)
            E += W / (math.pi * n) * cr * ce / d2
    return E


def bake_cell(path):
    J = json.load(open(path)); cid = J['id']
    sc = reset()
    bpy.ops.import_scene.gltf(filepath=path[:-5] + '.glb')
    tgt = occ = None
    for o in list(sc.objects):
        if o.type != 'MESH': continue
        if o.name.startswith('target'): tgt = o
        elif o.name.startswith('occ'): occ = o
    # glTF flips v; put the atlas uv back the way the game uses it (v up from the bottom of the page)
    for d in tgt.data.uv_layers[0].data: d.uv = (d.uv[0], 1.0 - d.uv[1])
    tgt.data.materials.clear(); tgt.data.materials.append(grey_mat('shell', 0.45))
    if occ: occ.data.materials.clear(); occ.data.materials.append(grey_mat('props', 0.4))
    T = tubes(J); O = openings(J)
    img = bpy.data.images.new('bake', SIZE, SIZE, float_buffer=True, alpha=False); img.colorspace_settings.name = 'Non-Color'
    ao = bake(sc, tgt, img, 'AO')
    Ed = np.zeros_like(ao); Eall = np.zeros_like(ao)
    if T:
        for o in O: o.hide_render = True
        Ed = bake(sc, tgt, img, 'DIFFUSE', {'DIRECT'})
        for o in O: o.hide_render = False
    if T or O:
        Eall = bake(sc, tgt, img, 'DIFFUSE', {'DIRECT', 'INDIRECT'})
    Ea = np.zeros((SIZE, SIZE), np.float32)
    for rows, cols, P, N in texel_geom(J):
        Ea[np.ix_(rows, cols)] = tube_E(P, N, J['fixtures'])
    return J, ao, Ed, Eall, Ea


def shift(a, dy, dx):
    """a shifted by (dy, dx) with zeros coming in (no wrap-around)."""
    o = np.zeros_like(a); H, W = a.shape
    o[max(dy, 0):H + min(dy, 0), max(dx, 0):W + min(dx, 0)] = a[max(-dy, 0):H + min(-dy, 0), max(-dx, 0):W + min(-dx, 0)]
    return o


def blur_masked(a, m, r=1):
    """Box blur of a over mask m: the denoise (bakes have no denoiser), never bleeding across chart edges."""
    acc = np.zeros_like(a); wsum = np.zeros_like(a); am = np.where(m, a, 0); mf = m.astype(np.float32)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            acc += shift(am, dy, dx); wsum += shift(mf, dy, dx)
    return np.where(m, acc / np.maximum(wsum, 1e-6), a)


def dilate(a, m, steps=8):
    """Grow valid texels outward (doorway holes, gutters) so filtering never reads an unbaked texel."""
    a = a.copy(); m = m.copy()
    for _ in range(steps):
        acc = np.zeros_like(a); cnt = np.zeros_like(a); am = np.where(m, a, 0); mf = m.astype(np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            acc += shift(am, dy, dx); cnt += shift(mf, dy, dx)
        grow = (~m) & (cnt > 0); a[grow] = acc[grow] / cnt[grow]; m = m | grow
    return a, m


def save_jpeg(rgb, path, quality=85):
    img = bpy.data.images.new(os.path.basename(path), SIZE, SIZE, float_buffer=False, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    px = np.ones((SIZE, SIZE, 4), np.float32); px[..., :3] = np.clip(rgb, 0, 1)
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw = path; img.file_format = 'JPEG'
    img.save(filepath=path, quality=quality)


def main():
    cache = os.path.join(DIR, 'cells'); os.makedirs(cache, exist_ok=True)
    files = sorted(p for p in glob.glob(os.path.join(DIR, '*.json')) if not p.endswith('layout.json'))
    for p in files:
        cid = os.path.basename(p)[:-5]
        if ONLY and cid not in ONLY: continue
        if ONLY is None and os.path.exists(os.path.join(cache, cid + '.npz')): continue
        J, ao, Ed, Eall, Ea = bake_cell(p)
        m = ao > -0.5
        np.savez_compressed(os.path.join(cache, cid + '.npz'), page=J['page'], ao=np.where(m, ao, -1).astype(np.float32), Ed=np.where(m, Ed, 0).astype(np.float32), Eall=np.where(m, Eall, 0).astype(np.float32), Ea=Ea)
        print('baked', cid, 'texels', int(m.sum()), 'AO mean %.3f' % ao[m].mean(), flush=True)
    # ---- assemble pages
    R = np.ones((NPAGES, SIZE, SIZE, 3), np.float32)
    stats = []
    for p in sorted(glob.glob(os.path.join(cache, '*.npz'))):
        d = np.load(p); k = int(d['page']); m = d['ao'] > -0.5
        ao = blur_masked(np.clip(d['ao'], 0, 1), m, 2)
        Ed = blur_masked(d['Ed'] * math.pi, m, 3); Ea = d['Ea']          # Cycles' diffuse pass is E / pi
        Ei = blur_masked(np.maximum(d['Eall'] - d['Ed'], 0), m, 3)
        lit = m & (Ea > 1e-3)
        V = np.where(lit, np.clip(Ed / np.maximum(Ea, 1e-6), 0, 1), 1.0)
        # where the tubes barely reach, their shadow doesn't matter: fade V to 1
        w = np.clip(Ea / (np.percentile(Ea[lit], 30) if lit.any() else 1), 0, 1)
        V = 1 - w * (1 - V)
        med = np.median(Ei[m]) if (m.any() and Ei[m].max() > 0) else 0
        GI = np.clip(Ei / med, 0.5, 1.3) if med > 0 else np.ones_like(Ei)
        r = np.clip(V * (0.6 + 0.4 * ao), 0.08, 1)
        g = np.clip((0.35 + 0.65 * ao) * GI, 0, 1)
        page = R[k]
        for c, v in ((0, r), (1, g)):
            ch = page[..., c]; ch[m] = v[m]
        stats.append((os.path.basename(p)[:-4], k, float(np.median(V[lit])) if lit.any() else 1, float(r[m].mean()), float(g[m].mean())))
        if 'M' not in dir(): pass
        R[k][..., 2] = np.where(m, -2, R[k][..., 2])          # mark baked texels for the dilation below
    for s_ in stats: print('%-8s page %d  median V %.2f  R mean %.2f  G mean %.2f' % s_)
    for i in range(NPAGES):
        m = R[i][..., 2] == -2
        for c in (0, 1):
            R[i][..., c], _ = dilate(np.where(m, R[i][..., c], 0), m, 10)
            R[i][..., c][~_] = 1.0
        R[i][..., 2] = R[i][..., 1]
        R[i][0:8, 0:8] = 1.0                                   # neutral texel block for props
        save_jpeg(R[i], os.path.join(DIR, 'page%d.jpg' % i))
        print('page %d: %d KB' % (i, os.path.getsize(os.path.join(DIR, 'page%d.jpg' % i)) // 1024))


main()
