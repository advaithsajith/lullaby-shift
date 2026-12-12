# Lullaby Shift v2 / GRAPHICS item 2: distance LODs for the game's own Hale and Fish.
#
#   node scripts/export-models.mjs out/lodsrc hale_src_q1 hale_src_q05 fish_src_q1 fish_src_q05
#   scripts/blender.sh art-src/creature_lods/build.py out/lodsrc out/creature_lods.glb
#   node scripts/glb2js.mjs out/creature_lods.glb src/mods/creatures/lods.js CREATURE_LODS_GLB --budget-kb=360
#   (or with Blender as a Python module:  python art-src/creature_lods/build.py out/lodsrc out/creature_lods.glb)
#
# Input: the exact vertex buffers the game builds (export-models.mjs, *_src_*.glb): Hale in his bind pose, the Fish's body
# before its shader swims it, one file per quality tier.
# Output: one .glb holding, per model and tier, an index buffer for LOD 1 and LOD 2 over the game's *own* vertices.
#
# Why index-only. The Dec 8 try re-exported posed models and decimated those, and the Night 3+ check still showed Hale
# with his cap and a different head: the stage look is bone state (cap bone scaled to 0, mesh scale, jaw split) plus
# shader uniforms (rot, gills, moss), and none of it survives a re-export. Here every LOD triangle is made of LOD 0
# vertices, so the LODs share LOD 0's vertex buffer, skin weights, masks, skeleton and material: every stage, pose,
# blink, twitch and eye-shine is the live one, and the file only carries indices (no positions, no attributes).
#
# How. Blender's Collapse decimate per connected island (eyes, lids, fingers... each its own), with face/lip/eye vertices
# weighted to survive, X symmetry where the island is symmetric; then each decimated vertex snaps back to the nearest
# original vertex of its island (seam duplicates resolved by which side the triangle is on), and degenerate triangles
# are dropped. A vertex count per tier is stored so the game can refuse a LOD set built for different geometry.
import bpy, bmesh, sys, os, json, struct, math
import numpy as np
from mathutils import kdtree

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
IN, OUT = argv[0], argv[1]

# triangles kept, by LOD. Hale: LOD 1 from 7 m, LOD 2 from 16 m. Fish: LOD 1 when far, LOD 2 only as the Night 5 shadow.
PLAN = {
    'hale': {1: 0.45, 2: 0.13},
    'fish': {1: 0.42, 2: 0.12},
}
SMALL = 48            # islands under this many triangles are kept whole at LOD 1 (teeth, buttons, keys)
PROTECT = 8.0         # how much harder a protected edge is to collapse


# ---------------------------------------------------------------- glb in
def read_glb(path):
    b = open(path, 'rb').read()
    jl = struct.unpack_from('<I', b, 12)[0]; js = json.loads(b[20:20 + jl]); off = 20 + jl
    bl = struct.unpack_from('<I', b, off)[0]; bin_ = b[off + 8: off + 8 + bl]
    CT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
    NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    def acc(i):
        a = js['accessors'][i]; v = js['bufferViews'][a['bufferView']]
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0); n = NC[a['type']]; dt = CT[a['componentType']]
        arr = np.frombuffer(bin_, dtype=dt, count=a['count'] * n, offset=o)
        return arr.reshape(-1, n) if n > 1 else arr
    prim = js['meshes'][0]['primitives'][0]; at = prim['attributes']
    pos = acc(at['POSITION']).astype(np.float64); idx = acc(prim['indices']).astype(np.int64).reshape(-1, 3)
    mask = acc(at['_AMASK']).astype(np.float64) if '_AMASK' in at else np.zeros((len(pos), 4))
    mask2 = acc(at['_AMASK2']).astype(np.float64) if '_AMASK2' in at else np.zeros((len(pos), 4))
    return pos, idx, mask, mask2


def islands(nv, tris):
    parent = np.arange(nv)
    def find(x):
        r = x
        while parent[r] != r: r = parent[r]
        while parent[x] != r: parent[x], x = r, parent[x]
        return r
    for a, b, c in tris:
        ra, rb, rc = find(a), find(b), find(c)
        parent[rb] = ra; parent[find(rc)] = ra
    roots = np.array([find(i) for i in range(nv)])
    tri_root = roots[tris[:, 0]]
    out = {}
    for t, r in enumerate(tri_root): out.setdefault(r, []).append(t)
    return [np.array(v) for v in out.values()]


# ---------------------------------------------------------------- importance (vertices whose look must survive)
def importance(kind, pos, mask):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    if kind == 'hale':
        # the face: the front of the head (bind pose, head centre about (0, 1.755, 0.055)), with lips, nose and sockets
        face = (y > 1.6) & (y < 1.9) & (z > 0.07) & (np.abs(x) < 0.09)
        hands = (y < 0.9) & (y > 0.6) & (np.abs(x) > 0.17)
        return np.where(face, 1.0, np.where(hands, 0.5, 0.0))
    # the Fish: lips (aMask.x == 1), around the eye sockets, Hale's face in the brow
    part = np.rint(mask[:, 0])
    eye = np.minimum(np.hypot(np.hypot(x - 0.44, y - 0.12), z - 3.33), np.hypot(np.hypot(x + 0.44, y - 0.12), z - 3.33))
    return np.where((part == 1) | (part == 5) | (part == 6) | (eye < 0.45) | ((np.abs(x) < 0.3) & (y > 0.2) & (z > 3.0) & (part == 0)), 1.0, 0.0)


# ---------------------------------------------------------------- one island through Blender's decimate
def decimate_island(verts, faces, weights, ratio, sym):
    me = bpy.data.meshes.new('isl'); me.from_pydata(verts.tolist(), [], faces.tolist()); me.update()
    ob = bpy.data.objects.new('isl', me); bpy.context.scene.collection.objects.link(ob)
    vg = ob.vertex_groups.new(name='keep')        # 1 = decimate freely; lower = collapse later (0 would lock the vertex)
    for i, w in enumerate(weights): vg.add([i], float(1.0 - 0.9 * w), 'REPLACE')
    # weld seams (UV seam duplicates) so the surface decimates as one piece, not two with a crack
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bm.to_mesh(me); bm.free()
    m = ob.modifiers.new('lod', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = ratio; m.use_collapse_triangulate = True
    m.vertex_group = 'keep'; m.vertex_group_factor = PROTECT
    if sym: m.use_symmetry = True; m.symmetry_axis = 'X'
    dg = bpy.context.evaluated_depsgraph_get(); ev = ob.evaluated_get(dg); out = ev.to_mesh(); out.calc_loop_triangles()
    P = np.array([v.co[:] for v in out.vertices]); T = np.array([t.vertices[:] for t in out.loop_triangles], dtype=np.int64).reshape(-1, 3)
    ev.to_mesh_clear(); bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    return P, T


def side_centroids(pos, tris, nv):   # per vertex: the mean centroid of its triangles (tells seam duplicates apart)
    c = pos[tris].mean(axis=1); acc = np.zeros((nv, 3)); cnt = np.zeros(nv)
    for k in range(3): np.add.at(acc, tris[:, k], c); np.add.at(cnt, tris[:, k], 1)
    return acc / np.maximum(cnt, 1)[:, None]


def lod_for(kind, pos, tris, mask, mask2, ratio):
    imp = importance(kind, pos, mask); sc = side_centroids(pos, tris, len(pos)); out = []
    for isl in islands(len(pos), tris):
        T0 = tris[isl]; vids = np.unique(T0); nt = len(T0)
        r = ratio
        # Hale's eyeballs (aMask2.x marks the pupils that give the torch back cyan) stay whole at every LOD: at 8 m and
        # beyond the eye-shine is one or two pixels, and decimating the pupil pole was enough to lose it (check still, Night 4)
        if kind == 'hale' and mask2[vids, 0].max() > 0.5: out.append(T0); continue
        if nt < SMALL: r = 1.0 if ratio > 0.2 else max(ratio * 3, 0.5)
        elif nt < 1000 and imp[vids].mean() > 0.5: r = min(1.0, ratio * 1.6)   # eyes, lids, folds: keep their shape
        if r >= 0.999: out.append(T0); continue
        loc = {v: i for i, v in enumerate(vids)}; F = np.vectorize(loc.get)(T0)
        V = pos[vids]; sym = abs(V[:, 0].min() + V[:, 0].max()) < 1e-3 * max(1e-6, V[:, 0].max() - V[:, 0].min()) + 1e-4
        P, T = decimate_island(V, F, imp[vids], r, sym)
        if len(T) == 0: continue
        # snap each decimated vertex to the nearest original vertex of this island
        kd = kdtree.KDTree(len(V))
        for i, v in enumerate(V): kd.insert(v, i)
        kd.balance()
        near = [kd.find(p) for p in P]
        cand = [[vids[j] for (_, j, d) in kd.find_range(co, 1e-6)] for (co, j0, d0) in near]
        res = []
        for t in T:
            cen = P[t].mean(axis=0)
            tri = [min(cand[k], key=lambda o: np.sum((sc[o] - cen) ** 2)) if len(cand[k]) > 1 else cand[k][0] for k in t]
            if len(set(tri)) == 3: res.append(tri)
        out.append(np.array(res, dtype=np.int64).reshape(-1, 3))
        if os.environ.get('LOD_DEBUG'): print(f'  island {nt:5d} tris, ratio {r:.2f}, decimated {len(T):5d}, snapped {len(out[-1]):5d}, y {V[:,1].min():.2f}..{V[:,1].max():.2f}')
    res = np.concatenate(out)
    # drop exact duplicate triangles
    key = np.sort(res, axis=1); _, keep = np.unique(key, axis=0, return_index=True)
    return res[np.sort(keep)]


# ---------------------------------------------------------------- glb out: index buffers only, described in extras
# Each index list is stored delta + zigzag + varint coded (about 1.2 bytes an index instead of 2: 38% smaller, decoded
# in a few lines by src/mods/creatures/lod.js). So the bufferViews carry bytes, not glTF accessors; extras.lullabyLods
# says which view is which: { <model>_<tier>: { vertexCount, lods: { 1: {view, count}, 2: {...} } } }.
def varint_delta(a):
    out = bytearray(); prev = 0
    for x in a.tolist():
        d = x - prev; prev = x; z = (d << 1) if d >= 0 else ((-d << 1) - 1)
        while z >= 0x80: out.append((z & 0x7F) | 0x80); z >>= 7
        out.append(z)
    return bytes(out)


def write_glb(path, sets):
    bin_ = bytearray(); views = []; meta = {}
    for name, (nv, lods) in sets.items():
        meta[name] = {'vertexCount': int(nv), 'lods': {}}
        for lod, tri in lods.items():
            a = tri.reshape(-1); enc = varint_delta(a)
            views.append({'buffer': 0, 'byteOffset': len(bin_), 'byteLength': len(enc), 'name': f'{name}_lod{lod}'})
            bin_ += enc
            meta[name]['lods'][str(lod)] = {'view': len(views) - 1, 'count': int(a.size)}
    while len(bin_) % 4: bin_ += b'\0'
    js = {'asset': {'version': '2.0', 'generator': 'Lullaby Shift art-src/creature_lods/build.py (Blender %s)' % bpy.app.version_string},
          'buffers': [{'byteLength': len(bin_)}], 'bufferViews': views,
          'extras': {'lullabyLods': meta, 'encoding': 'index lists, delta + zigzag + LEB128 varint'}}
    j = json.dumps(js, separators=(',', ':')).encode()
    while len(j) % 4: j += b' '
    total = 12 + 8 + len(j) + 8 + len(bin_)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total)); f.write(struct.pack('<II', len(j), 0x4E4F534A)); f.write(j)
        f.write(struct.pack('<II', len(bin_), 0x004E4942)); f.write(bin_)


bpy.ops.wm.read_factory_settings(use_empty=True)
sets = {}
for f in sorted(os.listdir(IN)):
    if not f.endswith('.glb') or '_src_' not in f: continue
    name = f[:-4].replace('_src', '')            # hale_q1, hale_q05, fish_q1, fish_q05
    kind = name.split('_')[0]
    pos, tris, mask, mask2 = read_glb(os.path.join(IN, f))
    lods = {}
    for lod, target in PLAN[kind].items():
        r = target                                  # small islands stay whole, faces decimate less: aim the rest so the total hits the target
        for _ in range(3):
            L = lod_for(kind, pos, tris, mask, mask2, min(r, 1.0)); got = len(L) / len(tris)
            if abs(got - target) < 0.015: break
            r *= target / got
        lods[lod] = L
    sets[name] = (len(pos), lods)
    print(f"{name}: {len(pos)} vertices, LOD0 {len(tris)} / " + ' / '.join(f"LOD{k} {len(v)} ({len(v) / len(tris):.0%})" for k, v in lods.items()) + ' triangles', flush=True)
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
write_glb(OUT, sets)
print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')
