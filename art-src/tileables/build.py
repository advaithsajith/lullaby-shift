# Lullaby Shift v2 / GRAPHICS item 4: baked tileables (albedo + normal pairs, 256 x 256, seamless).
#
#   scripts/blender.sh art-src/tileables/build.py [out_dir] [js_out]
#   (or, with Blender as a Python module:  python art-src/tileables/build.py [out_dir] [js_out])
#   defaults: out_dir = art-src/tileables/out, js_out = src/mods/world/tileables-data.js
#
# Every surface is a Blender node shader (Noise, Voronoi, White Noise and math nodes only, no image inputs), baked with
# Cycles as two emission passes: albedo and a height field. Each is baked at 512 and box-filtered to 256 (anti-aliasing);
# the tangent-space normal map (OpenGL / three.js convention, +Y = up the texture) is derived from the baked height
# with wrap-around differences, so it tiles exactly. Seamless by construction: every lattice pattern uses whole-number
# frequencies over the tile, and every noise is sampled on a torus (u and v each go round a circle in 4D noise space).
#
# All designs are original: ruled lines and illegible scribble only, no words, no real documents or brands.
import bpy, sys, os, math, base64
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
OUT = argv[0] if len(argv) > 0 else os.path.join(HERE, 'out')
JS = argv[1] if len(argv) > 1 else os.path.join(ROOT, 'src', 'mods', 'world', 'tileables-data.js')
BAKE = 512          # bake size; shipped size is BAKE / 2
TAU = 2 * math.pi
os.makedirs(OUT, exist_ok=True)


# ----------------------------------------------------------------------------------------------- node helper
class G:
    """Tiny builder over a material node tree. Inputs may be sockets or plain numbers."""
    def __init__(self, nt):
        self.nt = nt
        tc = nt.nodes.new('ShaderNodeTexCoord')
        sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['UV'], sep.inputs[0])
        self.u, self.v = sep.outputs[0], sep.outputs[1]

    def _in(self, sock, val):
        if hasattr(val, 'links') or hasattr(val, 'node'):
            self.nt.links.new(val, sock)
        elif isinstance(val, (tuple, list)):
            sock.default_value = val if len(sock.default_value) == len(val) else tuple(val) + (1.0,)
        else:
            sock.default_value = val

    def m(self, op, a, b=0.0, c=0.0, clamp=False):
        n = self.nt.nodes.new('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
        self._in(n.inputs[0], a); self._in(n.inputs[1], b); self._in(n.inputs[2], c)
        return n.outputs[0]

    def add(self, *xs):
        s = xs[0]
        for x in xs[1:]: s = self.m('ADD', s, x)
        return s
    def mul(self, a, b): return self.m('MULTIPLY', a, b)
    def sub(self, a, b): return self.m('SUBTRACT', a, b)
    def mix_f(self, a, b, t): return self.add(a, self.mul(self.sub(b, a), t))
    def sstep(self, e0, e1, x):      # smoothstep
        n = self.nt.nodes.new('ShaderNodeMapRange'); n.interpolation_type = 'SMOOTHSTEP'
        self._in(n.inputs['Value'], x); self._in(n.inputs['From Min'], e0); self._in(n.inputs['From Max'], e1)
        return n.outputs[0]
    def fract(self, x): return self.m('FRACT', x)
    def floor(self, x): return self.m('FLOOR', x)
    def vec(self, x, y, z=0.0):
        n = self.nt.nodes.new('ShaderNodeCombineXYZ')
        self._in(n.inputs[0], x); self._in(n.inputs[1], y); self._in(n.inputs[2], z)
        return n.outputs[0]

    def torus(self, fu, fv, ou=0.0, ov=0.0, uu=None, vv=None):
        """4D point on a torus: whole cycles over the tile, so noise sampled there tiles. fu, fv ~ features per tile."""
        uu = self.u if uu is None else uu; vv = self.v if vv is None else vv
        ru, rv = fu / TAU, fv / TAU
        au, av = self.mul(self.add(uu, ou), TAU), self.mul(self.add(vv, ov), TAU)
        p = self.vec(self.mul(self.m('COSINE', au), ru), self.mul(self.m('SINE', au), ru), self.mul(self.m('COSINE', av), rv))
        return p, self.mul(self.m('SINE', av), rv)

    def noise(self, fu, fv, detail=3.0, rough=0.5, off=0.0, dist=0.0, uu=None, vv=None):
        p, w = self.torus(fu, fv, off, off * 1.37, uu, vv)
        n = self.nt.nodes.new('ShaderNodeTexNoise'); n.noise_dimensions = '4D'
        self._in(n.inputs['Vector'], p); self._in(n.inputs['W'], w)
        n.inputs['Scale'].default_value = 1.0; n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough; n.inputs['Distortion'].default_value = dist
        return n.outputs['Fac']

    def pnoise(self, x, y, z=0.0, detail=2.0, rough=0.5, dist=0.0):
        """Plain 3D noise for page-local patterns (no tiling needed inside a page)."""
        n = self.nt.nodes.new('ShaderNodeTexNoise'); n.noise_dimensions = '3D'
        self._in(n.inputs['Vector'], self.vec(x, y, z))
        n.inputs['Scale'].default_value = 1.0; n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough; n.inputs['Distortion'].default_value = dist
        return n.outputs['Fac']

    def voronoi(self, fu, fv, feature='F1', off=0.0, rand=1.0):
        p, w = self.torus(fu, fv, off, off * 1.71)
        n = self.nt.nodes.new('ShaderNodeTexVoronoi'); n.voronoi_dimensions = '4D'; n.feature = feature
        self._in(n.inputs['Vector'], p); self._in(n.inputs['W'], w)
        n.inputs['Scale'].default_value = 1.0; n.inputs['Randomness'].default_value = rand
        return n.outputs['Distance'], n.outputs.get('Color')

    def hash(self, a, b, salt=0.0):
        """Per-cell random 0..1 from two cell ids."""
        n = self.nt.nodes.new('ShaderNodeTexWhiteNoise'); n.noise_dimensions = '3D'
        self._in(n.inputs['Vector'], self.vec(a, b, salt))
        return n.outputs['Value']

    def rgb(self, *c):
        n = self.nt.nodes.new('ShaderNodeRGB'); n.outputs[0].default_value = tuple(c) + (1.0,)
        return n.outputs[0]
    def mixc(self, a, b, t, blend='MIX'):
        n = self.nt.nodes.new('ShaderNodeMix'); n.data_type = 'RGBA'; n.blend_type = blend; n.clamp_factor = True
        self._in(n.inputs[0], t); self._in(n.inputs[6], a); self._in(n.inputs[7], b)
        return n.outputs[2]
    def scale_c(self, c, k):
        return self.mixc(c, self.rgb(0, 0, 0), self.sub(1.0, k), 'MIX')   # c * k for k in 0..1 (MIX toward black)
    def mulc(self, c, k):
        n = self.nt.nodes.new('ShaderNodeVectorMath'); n.operation = 'SCALE'
        self._in(n.inputs[0], c); self._in(n.inputs['Scale'], k)
        return n.outputs[0]
    def tint(self, c, t):            # c * colour t (multiply blend at full strength)
        return self.mixc(c, t, 1.0, 'MULTIPLY')


# ----------------------------------------------------------------------------------------------- the surfaces
# Each returns (albedo colour socket, height socket 0..~1). STRENGTH is the normal map depth (height units per texel,
# tuned so a raking torch shows relief without turning plastic). TILE_M is how many metres one tile covers in game.

def paper(g):
    """Paper scales: overlapping damp ruled pages, shingled like a roof, free edges hanging down and lifting.
    3 columns x 4 rows per tile; each row is offset half a page. The page of a row is visible from its top (where the
    row above overlaps it) to its own free edge, which hangs a little lower on one side than the other."""
    C, R = 3.0, 4.0
    U, V = g.u, g.sub(1.0, g.v)                          # V runs down the wall
    row = g.floor(g.mul(V, R))
    off = g.mul(g.m('MODULO', row, 2.0), 0.5)
    ux = g.add(g.mul(U, C), off)
    col = g.floor(ux); lx = g.fract(ux); ly = g.fract(g.mul(V, R))
    # the page from the row above hangs down into this cell by a per-page amount and slant (its free edge)
    rowA = g.sub(row, 1.0); offA = g.mul(g.m('MODULO', g.add(rowA, 4.0), 2.0), 0.5)
    uxA = g.add(g.mul(U, C), offA); colA = g.floor(uxA); lxA = g.fract(uxA)
    hA = g.hash(g.m('MODULO', colA, C), g.m('MODULO', g.add(rowA, R), R), 1.0)
    sA = g.hash(g.m('MODULO', colA, C), g.m('MODULO', g.add(rowA, R), R), 2.0)
    ruffle = g.mul(g.noise(18, 18, 2.0, 0.5, 3.1), 0.05)
    hang = g.add(0.06, g.mul(hA, 0.12), g.mul(g.sub(lxA, 0.5), g.mul(g.sub(sA, 0.5), 0.22)), ruffle)
    above = g.m('LESS_THAN', ly, hang)                   # 1 where the upper page's free edge covers this pixel
    # page-local coords of whichever page is on top here
    py = g.mix_f(ly, g.add(ly, 1.0), above)             # 0..1 for this page's visible cell, >1 in the upper page's tail
    px = g.mix_f(lx, lxA, above)
    pid_c = g.mix_f(g.m('MODULO', col, C), g.m('MODULO', colA, C), above)
    pid_r = g.mix_f(g.m('MODULO', row, R), g.m('MODULO', g.add(rowA, R), R), above)
    r1, r2, r3 = g.hash(pid_c, pid_r, 3.0), g.hash(pid_c, pid_r, 4.0), g.hash(pid_c, pid_r, 5.0)
    # paper stock per page: cream, grey-white, a few pale green and pink carbon forms, one older and browner
    base = g.mixc(g.rgb(0.74, 0.71, 0.60), g.rgb(0.68, 0.68, 0.64), g.sstep(0.3, 0.7, r1))
    base = g.mixc(base, g.rgb(0.68, 0.75, 0.64), g.m('GREATER_THAN', r2, 0.82))
    base = g.mixc(base, g.rgb(0.80, 0.68, 0.64), g.m('GREATER_THAN', r3, 0.88))
    base = g.mixc(base, g.rgb(0.66, 0.58, 0.42), g.mul(g.m('GREATER_THAN', r1, 0.9), 0.7))
    fibre = g.noise(90, 90, 4.0, 0.7, 7.7)
    base = g.mulc(base, g.add(0.9, g.mul(fibre, 0.2)))
    # ruled lines (11 per visible page height), a margin line, and lines of illegible scribble sitting on the rules
    ry = g.mul(py, 11.0)
    rule = g.sstep(0.09, 0.0, g.m('ABSOLUTE', g.sub(g.fract(ry), 0.5)))
    rule = g.mul(rule, g.m('GREATER_THAN', px, 0.04))
    margin = g.sstep(0.012, 0.0, g.m('ABSOLUTE', g.sub(px, g.add(0.15, g.mul(r2, 0.04)))))
    lineid = g.floor(ry)
    words = g.sstep(0.48, 0.56, g.pnoise(g.mul(px, 7.0), g.add(g.mul(lineid, 3.7), g.mul(r1, 50.0)), 0.0, 1.0))
    stroke = g.sstep(0.55, 0.65, g.pnoise(g.mul(px, 40.0), g.mul(ry, 5.0), g.mul(r3, 30.0), 2.0, 0.6, 0.8))
    band = g.mul(g.sstep(0.15, 0.3, g.fract(ry)), g.sstep(0.5, 0.38, g.fract(ry)))
    written = g.mul(g.m('GREATER_THAN', r2, 0.25), g.m('GREATER_THAN', px, 0.2))
    ink = g.mul(g.mul(g.mul(words, stroke), band), written)
    col_ = g.mixc(base, g.rgb(0.36, 0.45, 0.60), g.mul(rule, 0.65))
    col_ = g.mixc(col_, g.rgb(0.70, 0.36, 0.34), g.mul(margin, 0.5))
    col_ = g.mixc(col_, g.rgb(0.10, 0.12, 0.22), g.mul(ink, 0.9))
    # damp: darker, greyer patches with brown tide-mark rims, worst near the free edges; ink bleeds there
    damp = g.noise(5, 5, 3.0, 0.55, 11.0)
    wet = g.sstep(0.58, 0.7, g.add(damp, g.mul(g.sstep(0.6, 1.0, py), 0.12)))
    tide = g.sstep(0.02, 0.0, g.m('ABSOLUTE', g.sub(damp, 0.6)))
    col_ = g.mixc(col_, g.tint(col_, g.rgb(0.62, 0.62, 0.55)), wet)
    col_ = g.mixc(col_, g.rgb(0.45, 0.36, 0.22), g.mul(tide, 0.55))
    # shadow of the upper page on this one, just below its free edge, and a dark line at every edge
    shade = g.mul(g.sub(1.0, above), g.sstep(g.add(hang, 0.16), hang, ly))
    edge = g.mul(above, g.sstep(g.sub(hang, 0.015), hang, ly))
    col_ = g.mulc(col_, g.sub(1.0, g.add(g.mul(shade, 0.55), g.mul(edge, 0.5))))
    # height: each page rises toward its free edge (lifting), cockles where damp, and steps at every edge
    lift = g.mul(g.m('POWER', g.m('MINIMUM', g.mul(py, 0.8), 1.0), 1.6), g.add(0.35, g.mul(r1, 0.3)))
    cockle = g.mul(g.noise(10, 10, 2.0, 0.5, 5.5), g.add(0.08, g.mul(wet, 0.12)))
    h = g.add(lift, cockle, g.mul(above, 0.25))
    return col_, h


def plaster(g):
    """Wet plaster: pale sage limewash over trowelled render, hairline cracks, pitting, blistered paint, water runs
    and tide-marked stains. 1 tile = 1 m."""
    trowel = g.noise(5, 5, 4.0, 0.55, 1.0)
    fine = g.noise(60, 60, 3.0, 0.6, 2.0)
    pit_d, _ = g.voronoi(55, 55, 'F1', 3.0)
    pits = g.mul(g.sstep(0.25, 0.18, pit_d), g.sstep(0.45, 0.6, g.noise(7, 7, 2.0, 0.5, 15.0)))
    cr_d, _ = g.voronoi(6, 6, 'DISTANCE_TO_EDGE', 4.0)
    crack = g.mul(g.sstep(0.025, 0.004, g.add(cr_d, g.mul(g.noise(40, 40, 2.0, 0.5, 6.0), 0.02))),
                  g.sstep(0.5, 0.62, g.noise(3, 3, 2.0, 0.5, 8.0)))
    blister = g.sstep(0.62, 0.75, g.noise(14, 14, 2.0, 0.5, 9.0))
    # water: runs straight down (high frequency across, low along), and a large stain with tide marks
    runs = g.mul(g.sstep(0.55, 0.8, g.noise(22, 1.5, 2.0, 0.5, 12.0)), g.add(0.4, g.mul(g.noise(2, 4, 2.0, 0.5, 13.0), 0.8)))
    stain = g.noise(2.5, 2.5, 3.0, 0.5, 14.0)
    wet = g.sstep(0.5, 0.65, stain)
    tide = g.add(g.sstep(0.02, 0.0, g.m('ABSOLUTE', g.sub(stain, 0.5))), g.mul(g.sstep(0.015, 0.0, g.m('ABSOLUTE', g.sub(stain, 0.58))), 0.6))
    c = g.mixc(g.rgb(0.70, 0.72, 0.60), g.rgb(0.62, 0.66, 0.52), g.sstep(0.35, 0.65, trowel))
    c = g.mulc(c, g.add(0.92, g.mul(fine, 0.16)))
    c = g.mixc(c, g.rgb(0.80, 0.80, 0.70), g.mul(blister, 0.35))
    c = g.mixc(c, g.tint(c, g.rgb(0.62, 0.64, 0.5)), g.mul(runs, 0.6))
    c = g.mixc(c, g.tint(c, g.rgb(0.66, 0.66, 0.54)), wet)
    c = g.mixc(c, g.rgb(0.42, 0.38, 0.24), g.mul(tide, 0.5))
    c = g.mixc(c, g.rgb(0.25, 0.27, 0.2), g.add(g.mul(crack, 0.8), g.mul(pits, 0.35)))
    h = g.add(g.mul(trowel, 0.6), g.mul(fine, 0.12), g.mul(blister, 0.18), g.mul(pits, -0.25), g.mul(crack, -0.35))
    return c, h


def terrazzo(g):
    """Terrazzo: sage-grey matrix with marble chips, cut into 50 cm panels by brass-coloured strips gone dark with grime.
    1 tile = 1 m (2 x 2 panels)."""
    d1, c1 = g.voronoi(46, 46, 'F1', 1.0)
    d2, c2 = g.voronoi(90, 90, 'F1', 2.0)
    n1 = g.noise(8, 8, 3.0, 0.5, 3.0)
    def chips(d, cc, r0):
        sep = g.nt.nodes.new('ShaderNodeSeparateColor'); g.nt.links.new(cc, sep.inputs[0])
        rnd, rnd2 = sep.outputs[0], sep.outputs[1]
        mask = g.mul(g.sstep(g.add(0.50, g.mul(rnd2, 0.12)), 0.42, d), g.m('GREATER_THAN', rnd, r0))   # 4D cells: slice distances run ~0.3-0.9
        pal = g.mixc(g.rgb(0.86, 0.86, 0.80), g.rgb(0.40, 0.44, 0.38), g.sstep(0.45, 0.5, rnd2))
        pal = g.mixc(pal, g.rgb(0.66, 0.54, 0.42), g.m('GREATER_THAN', rnd2, 0.8))
        pal = g.mixc(pal, g.rgb(0.30, 0.34, 0.30), g.m('LESS_THAN', rnd2, 0.12))
        return mask, pal
    m1, p1 = chips(d1, c1, 0.35)
    m2, p2 = chips(d2, c2, 0.25)
    c = g.mixc(g.rgb(0.55, 0.58, 0.51), g.rgb(0.50, 0.53, 0.46), n1)
    c = g.mixc(c, p2, m2); c = g.mixc(c, p1, m1)
    # panel strips at 0 and 0.5 in u and v, with grime spreading out from them
    du = g.m('ABSOLUTE', g.sub(g.fract(g.mul(g.u, 2.0)), 0.5)); dv = g.m('ABSOLUTE', g.sub(g.fract(g.mul(g.v, 2.0)), 0.5))
    edge = g.m('MAXIMUM', du, dv)                          # 0.5 at a strip
    strip = g.sstep(0.488, 0.494, edge)
    grime = g.mul(g.sstep(0.38, 0.5, edge), g.add(0.4, g.mul(g.noise(12, 12, 2.0, 0.5, 4.0), 0.9)))
    scuff = g.sstep(0.6, 0.75, g.noise(30, 30, 3.0, 0.5, 5.0))
    c = g.mixc(c, g.tint(c, g.rgb(0.55, 0.52, 0.4)), g.m('MINIMUM', grime, 1.0))
    c = g.mixc(c, g.rgb(0.30, 0.28, 0.2), strip)
    c = g.mixc(c, g.tint(c, g.rgb(0.8, 0.78, 0.7)), g.mul(scuff, 0.4))
    pit_d, _ = g.voronoi(70, 70, 'F1', 6.0)
    pits = g.sstep(0.3, 0.22, pit_d)
    c = g.mixc(c, g.rgb(0.2, 0.22, 0.18), g.mul(pits, 0.6))
    h = g.add(g.mul(strip, -0.5), g.mul(pits, -0.35), g.mul(m1, 0.05), g.mul(g.noise(6, 6, 2.0, 0.5, 7.0), 0.15))
    return c, h


def zinc(g):
    """Corrugated zinc: 12 ridges per metre across u, galvanised spangle, white oxide bloom, rust in the troughs and
    running down. 1 tile = 1 m."""
    ph = g.mul(g.u, TAU * 12)
    ridge = g.add(0.5, g.mul(g.m('SINE', ph), 0.5))       # 1 on the crest, 0 in the trough
    sp_d, sp_c = g.voronoi(30, 30, 'F1', 1.0)
    sep = g.nt.nodes.new('ShaderNodeSeparateColor'); g.nt.links.new(sp_c, sep.inputs[0])
    c = g.mixc(g.rgb(0.50, 0.53, 0.52), g.rgb(0.60, 0.62, 0.60), sep.outputs[0])
    c = g.mulc(c, g.add(0.85, g.mul(ridge, 0.2)))
    bloom = g.sstep(0.5, 0.7, g.noise(6, 3, 3.0, 0.55, 2.0))
    c = g.mixc(c, g.rgb(0.70, 0.71, 0.66), g.mul(bloom, 0.5))
    rustN = g.add(g.noise(4, 2, 4.0, 0.6, 3.0), g.mul(g.sub(1.0, ridge), 0.18), g.mul(g.noise(40, 6, 2.0, 0.5, 4.0), 0.12))
    rust = g.sstep(0.66, 0.78, rustN)
    deep = g.sstep(0.8, 0.92, rustN)
    run = g.mul(g.sstep(0.6, 0.85, g.noise(30, 1.5, 2.0, 0.5, 5.0)), g.sub(1.0, ridge))
    c = g.mixc(c, g.rgb(0.50, 0.30, 0.16), g.m('MINIMUM', g.add(rust, g.mul(run, 0.6)), 1.0))
    c = g.mixc(c, g.rgb(0.28, 0.15, 0.08), deep)
    flake = g.noise(50, 50, 3.0, 0.6, 6.0)
    h = g.add(ridge, g.mul(rust, g.mul(flake, 0.12)), g.mul(deep, -0.06))
    return c, h


def concrete(g):
    """Basement concrete: board-formed with faint plank lines (4 per tile), air pores, aggregate, efflorescence and
    damp. 1 tile = 1 m."""
    pl = g.m('ABSOLUTE', g.sub(g.fract(g.mul(g.v, 4.0)), 0.5))
    plank = g.sstep(0.47, 0.5, pl)
    grain = g.noise(3, 30, 3.0, 0.6, 1.0)
    big = g.noise(4, 4, 4.0, 0.55, 2.0)
    pore_d, _ = g.voronoi(48, 48, 'F1', 3.0)
    pores = g.mul(g.sstep(0.32, 0.22, pore_d), g.sstep(0.45, 0.6, g.noise(10, 10, 2.0, 0.5, 4.0)))
    agg_d, agg_c = g.voronoi(80, 80, 'F1', 5.0)
    agg = g.sstep(0.45, 0.35, agg_d)
    c = g.mixc(g.rgb(0.44, 0.46, 0.43), g.rgb(0.52, 0.54, 0.50), big)
    c = g.mulc(c, g.add(0.9, g.mul(grain, 0.18)))
    c = g.mixc(c, g.rgb(0.6, 0.6, 0.56), g.mul(agg, 0.3))
    c = g.mixc(c, g.rgb(0.68, 0.70, 0.66), g.mul(g.sstep(0.62, 0.78, g.noise(3, 6, 3.0, 0.6, 6.0)), 0.45))   # efflorescence
    c = g.mixc(c, g.tint(c, g.rgb(0.55, 0.6, 0.52)), g.sstep(0.45, 0.65, g.noise(2, 2, 3.0, 0.5, 7.0)))     # damp
    c = g.mixc(c, g.rgb(0.2, 0.21, 0.19), g.add(g.mul(pores, 0.7), g.mul(plank, 0.25)))
    h = g.add(g.mul(big, 0.4), g.mul(grain, 0.15), g.mul(agg, 0.06), g.mul(pores, -0.4), g.mul(plank, -0.12))
    return c, h


def pooltile(g):
    """Pool tile: 8 x 8 glazed 12.5 cm tiles per metre, pale aqua with a few odd ones, crazed glaze, grey grout gone
    green-black at the joints. 1 tile = 1 m."""
    tu, tv = g.mul(g.u, 8.0), g.mul(g.v, 8.0)
    iu, iv = g.floor(tu), g.floor(tv)
    fu, fv = g.fract(tu), g.fract(tv)
    e = g.m('MAXIMUM', g.m('ABSOLUTE', g.sub(fu, 0.5)), g.m('ABSOLUTE', g.sub(fv, 0.5)))
    grout = g.sstep(0.455, 0.475, e)
    bevel = g.sstep(0.47, 0.40, e)                      # 1 on the tile face, falling at the rounded edge
    r1 = g.hash(g.m('MODULO', iu, 8.0), g.m('MODULO', iv, 8.0), 1.0)
    r2 = g.hash(g.m('MODULO', iu, 8.0), g.m('MODULO', iv, 8.0), 2.0)
    face = g.mixc(g.rgb(0.70, 0.86, 0.82), g.rgb(0.64, 0.82, 0.78), r1)
    face = g.mixc(face, g.rgb(0.72, 0.80, 0.74), g.m('GREATER_THAN', r2, 0.93))
    craze_d, _ = g.voronoi(40, 40, 'DISTANCE_TO_EDGE', 2.0)
    craze = g.mul(g.sstep(0.02, 0.0, craze_d), g.sstep(0.55, 0.7, g.noise(6, 6, 2.0, 0.5, 3.0)))
    face = g.mixc(face, g.rgb(0.45, 0.52, 0.46), g.mul(craze, 0.5))
    gcol = g.mixc(g.rgb(0.55, 0.56, 0.50), g.rgb(0.22, 0.26, 0.2), g.sstep(0.4, 0.7, g.noise(10, 10, 2.0, 0.5, 4.0)))
    c = g.mixc(face, gcol, grout)
    c = g.mixc(c, g.tint(c, g.rgb(0.7, 0.72, 0.6)), g.mul(g.sstep(0.55, 0.75, g.noise(3, 3, 3.0, 0.5, 5.0)), 0.6))
    h = g.add(g.mul(bevel, 0.6), g.mul(g.sub(r1, 0.5), 0.04), g.mul(g.noise(20, 20, 2.0, 0.5, 6.0), 0.03))
    return c, h


SURFACES = [          # name, function, normal strength, JPEG quality albedo / normal
    ('paper', paper, 9.0),
    ('plaster', plaster, 2.2),
    ('terrazzo', terrazzo, 2.5),
    ('zinc', zinc, 1.6),
    ('concrete', concrete, 3.0),
    ('pooltile', pooltile, 3.5),
]


# ----------------------------------------------------------------------------------------------- bake
def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 4
    s.render.bake.margin = 0
    bpy.ops.mesh.primitive_plane_add(size=1)
    return bpy.context.active_object


def bake(ob, fn, which):
    mat = bpy.data.materials.new(fn.__name__ + which); mat.use_nodes = True
    nt = mat.node_tree; nt.nodes.clear()
    g = G(nt)
    col, h = fn(g)
    em = nt.nodes.new('ShaderNodeEmission'); out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(col if which == 'albedo' else g.vec(h, h, h), em.inputs[0]); nt.links.new(em.outputs[0], out.inputs[0])
    img = bpy.data.images.new(fn.__name__ + which, BAKE, BAKE, float_buffer=True)
    if which == 'albedo': img.colorspace_settings.name = 'sRGB'
    else: img.colorspace_settings.is_data = True
    it = nt.nodes.new('ShaderNodeTexImage'); it.image = img; nt.nodes.active = it
    ob.data.materials.clear(); ob.data.materials.append(mat)
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='EMIT')
    a = np.array(img.pixels[:], dtype=np.float32).reshape(BAKE, BAKE, 4)[:, :, :3]   # row 0 = v 0 (bottom)
    return a


def down(a):
    return a.reshape(BAKE // 2, 2, BAKE // 2, 2, -1).mean(axis=(1, 3))


def normal_from_height(h, strength):
    # central differences with wrap-around, so the normal map tiles exactly
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5      # +v is +row
    n = np.stack([-dx * strength * (h.shape[0] / 64), -dy * strength * (h.shape[0] / 64), np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def save_jpeg(rgb01, path, quality):
    n = rgb01.shape[0]
    img = bpy.data.images.new(os.path.basename(path), n, n, alpha=False)
    img.colorspace_settings.is_data = True       # write the numbers as they are
    px = np.ones((n, n, 4), np.float32); px[:, :, :3] = np.clip(rgb01, 0, 1)
    img.pixels.foreach_set(px.ravel())
    s = bpy.context.scene
    s.render.image_settings.file_format = 'JPEG'; s.render.image_settings.quality = quality
    s.render.image_settings.color_management = 'OVERRIDE'
    s.render.image_settings.view_settings.view_transform = 'Standard'
    s.render.image_settings.display_settings.display_device = 'sRGB'
    img.save_render(path, scene=s)
    return os.path.getsize(path)


def main():
    ob = setup()
    total = 0; entries = []
    for name, fn, strength in SURFACES:
        col = down(bake(ob, fn, 'albedo'))
        hraw = bake(ob, fn, 'height')[:, :, 0]
        # normal from the full-res height (sharper edges), then box-filter to 256 and renormalise
        nrm = normal_from_height(hraw, strength * 0.5)
        nrm = down(nrm * 2 - 1); nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True); nrm = nrm * 0.5 + 0.5
        pa, pn = os.path.join(OUT, name + '_albedo.jpg'), os.path.join(OUT, name + '_normal.jpg')
        ka = save_jpeg(col, pa, 78)          # node colours are authored as display (sRGB) values
        kn = save_jpeg(nrm, pn, 82)
        total += ka + kn; entries.append((name, pa, pn))
        print(f'{name}: albedo {ka/1024:.1f} KB, normal {kn/1024:.1f} KB')
    print(f'total {total/1024:.1f} KB raw JPEG, about {total*4/3/1024:.0f} KB as base64')
    lines = ['// Baked tileables (GRAPHICS item 4): albedo + normal JPEG pairs, 256 x 256, seamless. Built in Blender by',
             '// art-src/tileables/build.py. Do not edit by hand. Bundled as data URIs: no network at run time.',
             'export const TILEABLES = {']
    for name, pa, pn in entries:
        b = lambda p: base64.b64encode(open(p, 'rb').read()).decode()
        lines.append(f"  {name}: ['data:image/jpeg;base64,{b(pa)}', 'data:image/jpeg;base64,{b(pn)}'],")
    lines.append('};\n')
    os.makedirs(os.path.dirname(JS), exist_ok=True)
    open(JS, 'w').write('\n'.join(lines))
    print(JS, round(os.path.getsize(JS) / 1024), 'KB')


main()
