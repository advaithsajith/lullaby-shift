// Lullaby Shift / world: baked light and AO (v2 GRAPHICS item 1).
//
// Cells are generated from a seed, so a baked lightmap can't hang off fixed mesh UVs. Instead every cell template is
// parametrised by its own *shell*: the floor, ceiling and four walls of each of its rects (all static in cells.js).
// Each of those planes is a chart in a 1024² atlas page. Any triangle lying on a chart plane (walls, floors,
// ceilings, skirting faces, decals) reads the bake through its position; everything else (props) reads a neutral texel.
// That keeps the bake valid whatever the seed, quality, night or run put in the room, and it costs one texture read.
//
// The bake (art-src/ward_bake/build.py, Cycles) stores two terms per texel. R: how much of the tubes' light really
// arrives (soft shadows from beds, desks and frames, plus contact AO), which scales the tubes' live diffuse light.
// G: ambient occlusion times Cycles bounce light (tubes + the night through windows), which scales the ambient and
// bounce term. Both are ratios, so flicker, dead tubes and scripted blackouts still work live.
//
//   charts(t)              the shell charts of a template (shared with the exporter, scripts/export/ward-entry.js)
//   rectSig(t)             a short signature of a template's rects: a bake is only used if the rects still match
//   bakeTemplate(t, built) called after a template is built: adds the aBake attribute and returns the page, or -1
//   bakeMaterial(m, page)  the baked variant of a world surface material (same uniforms, one extra texture read)
import * as THREE from 'three';
import { BAKE } from './bake_data.js';

const SKIP = new Set(['leaf', 'flower', 'panel', 'ink', 'glass', 'water', 'frosted', 'rainglass', 'sky', 'nightsky', 'dark', 'louvre', 'fabric']);
export const bakeable = (k) => !SKIP.has(k) && !k.startsWith('sign:');

// Shell charts of a template, in its local metres. A chart is a rectangle on a plane: origin o, unit axes u and v,
// size w x h (metres), facing n (into the room).
export function charts(t) {
  const out = [];
  t.rects.forEach((r, ri) => {
    if (r.ramp) return;                                   // stairs: not baked
    const y = r.y || 0, h = r.h ?? t.h ?? 3, top = r.top ?? (y + h), W = r.x1 - r.x0, D = r.z1 - r.z0;
    const thm = t.theme || {};
    if (!r.noFloor) out.push({ id: ri + 'f', o: [r.x0, y, r.z0], u: [1, 0, 0], v: [0, 0, 1], n: [0, 1, 0], w: W, h: D });
    if (!r.noCeil && (r.ceil ?? thm.ceil)) out.push({ id: ri + 'c', o: [r.x0, y + h, r.z0], u: [1, 0, 0], v: [0, 0, 1], n: [0, -1, 0], w: W, h: D });
    const sides = { N: [[r.x0, y, r.z0], [1, 0, 0], [0, 0, 1], W], S: [[r.x0, y, r.z1], [1, 0, 0], [0, 0, -1], W], W: [[r.x0, y, r.z0], [0, 0, 1], [1, 0, 0], D], E: [[r.x1, y, r.z0], [0, 0, 1], [-1, 0, 0], D] };
    for (const [s, [o, u, n, w]] of Object.entries(sides)) {
      if (((r.sides && r.sides[s]) || 'wall') === 'none') continue;
      out.push({ id: ri + s, o, u, v: [0, 1, 0], n, w, h: top - y });
    }
  });
  return out;
}

export function rectSig(t) {
  const s = JSON.stringify(t.rects.map(r => [r.x0, r.z0, r.x1, r.z1, r.y || 0, r.h ?? t.h ?? 3, r.top ?? null, !!r.ramp, !!r.noFloor, !!r.noCeil, r.sides || null]));
  let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h.toString(36);
}

// Which chart does a triangle lie on? tol: distance from the plane (m). Returns the chart index or -1.
// near > 0: a triangle on no chart but within `near` of one, on the room side (a skirting top, a bed's castor, litter),
// takes the nearest chart whatever way it faces, so it shares the contact shadow of the surface it sits against.
export function chartOf(C, ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, tol, near = 0) {
  const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3, mz = (az + bz + cz) / 3;
  let best = -1, bd = tol;
  for (let i = 0; i < C.length; i++) {
    const c = C[i];
    if (nx * c.n[0] + ny * c.n[1] + nz * c.n[2] < 0.9) continue;
    const dx = mx - c.o[0], dy = my - c.o[1], dz = mz - c.o[2];
    const d = Math.abs(dx * c.n[0] + dy * c.n[1] + dz * c.n[2]); if (d > bd) continue;
    const s = dx * c.u[0] + dy * c.u[1] + dz * c.u[2], q = dx * c.v[0] + dy * c.v[1] + dz * c.v[2];
    if (s < -0.02 || s > c.w + 0.02 || q < -0.02 || q > c.h + 0.02) continue;
    best = i; bd = d;
  }
  if (best >= 0 || !near) return best;
  bd = near;
  for (let i = 0; i < C.length; i++) {
    const c = C[i], dx = mx - c.o[0], dy = my - c.o[1], dz = mz - c.o[2];
    if (nx * c.n[0] + ny * c.n[1] + nz * c.n[2] > 0.7) continue;      // a face covering the chart (a noticeboard) would read the shadow behind it
    const d = dx * c.n[0] + dy * c.n[1] + dz * c.n[2]; if (d < -0.01 || d > bd) continue;
    const s = dx * c.u[0] + dy * c.u[1] + dz * c.u[2], q = dx * c.v[0] + dy * c.v[1] + dz * c.v[2];
    if (s < -0.02 || s > c.w + 0.02 || q < -0.02 || q > c.h + 0.02) continue;
    best = i; bd = d;
  }
  return best;
}

// Atlas uv of a point on chart c, placed at pixel rect px = [x, y, w, h] (y from the bottom of the page) with gutter g.
export function chartUV(c, px, g, size, x, y, z) {
  const dx = x - c.o[0], dy = y - c.o[1], dz = z - c.o[2];
  const s = Math.min(c.w, Math.max(0, dx * c.u[0] + dy * c.u[1] + dz * c.u[2])), q = Math.min(c.h, Math.max(0, dx * c.v[0] + dy * c.v[1] + dz * c.v[2]));
  return [(px[0] + g + s / c.w * (px[2] - 2 * g)) / size, (px[1] + g + q / c.h * (px[3] - 2 * g)) / size];
}

// Fill aBake on every bakeable geometry of a built template (tol: plane distance, metres). `entry` is the template's
// manifest entry ({ page, charts: { id: [x, y, w, h] } }). Triangles off the shell get the page's neutral texel.
export function writeBakeUV(geo, C, entry, tol = 0.05) {
  const P = geo.attributes.position, N = geo.attributes.normal, n = P.count, uv = new Float32Array(n * 2);
  const size = BAKE.size, g = BAKE.gutter, nu = (BAKE.neutral[0] + 0.5) / size, nv = (BAKE.neutral[1] + 0.5) / size;
  for (let i = 0; i + 2 < n; i += 3) {
    let nx = N.getX(i) + N.getX(i + 1) + N.getX(i + 2), ny = N.getY(i) + N.getY(i + 1) + N.getY(i + 2), nz = N.getZ(i) + N.getZ(i + 1) + N.getZ(i + 2);
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const k = chartOf(C, P.getX(i), P.getY(i), P.getZ(i), P.getX(i + 1), P.getY(i + 1), P.getZ(i + 1), P.getX(i + 2), P.getY(i + 2), P.getZ(i + 2), nx, ny, nz, tol, 0.15);
    const px = k >= 0 && entry.charts[C[k].id];
    for (let j = i; j < i + 3; j++) {
      if (px) { const [a, b] = chartUV(C[k], px, g, size, P.getX(j), P.getY(j), P.getZ(j)); uv[j * 2] = a; uv[j * 2 + 1] = b; }
      else { uv[j * 2] = nu; uv[j * 2 + 1] = nv; }
    }
  }
  geo.setAttribute('aBake', new THREE.BufferAttribute(uv, 2));
}

export function bakeEntry(t) {
  const e = BAKE.cells[t.id];
  return e && e.sig === rectSig(t) ? e : null;
}

export function bakeTemplate(t, built) {
  if (!BAKE.pages.length || !bakeOn) return -1;
  const e = bakeEntry(t); if (!e) return -1;
  const C = charts(t);
  for (const [k, geo] of built.geos) if (bakeable(k) && geo.attributes.normal && !geo.index) writeBakeUV(geo, C, e);
  return e.page;
}

// ------------------------------------------------------------------------------------- textures and materials
let bakeOn = !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('bake') === '0');   // ?bake=0: the v1 look, for before/after checks
export function setBakeEnabled(v) { bakeOn = !!v; }      // ?bake=0 to compare (before a world is created)
const UB = { uBakeOn: { value: 0 }, uBakeK: { value: 1 } };
export const bakeUniforms = UB;
let TEXS = null;
function pageTex(i) {
  if (!TEXS) {
    TEXS = BAKE.pages.map(() => null); let left = BAKE.pages.length;
    BAKE.pages.forEach((src, j) => {
      const img = new Image(), t = new THREE.Texture(img);
      t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      img.onload = () => { t.needsUpdate = true; if (--left === 0) UB.uBakeOn.value = 1; };
      img.src = src; TEXS[j] = t;
    });
  }
  return TEXS[i];
}

const GLSL_PARS_V = '\nattribute vec2 aBake; varying vec2 vBake;\n';
const GLSL_V = '\nvBake = aBake;\n';
const GLSL_PARS_F = `\nuniform sampler2D uBakeMap; uniform float uBakeOn; uniform float uBakeK; varying vec2 vBake;\n`;
// The bake terms, read once; 1.0 until the page has loaded (and with uBakeK = 0).
const GLSL_READ = `\nvec2 bakeL = mix(vec2(1.0), texture2D(uBakeMap, vBake).rg, uBakeOn * uBakeK);\n`;
const TUBE_LINE = 'reflectedLight.directDiffuse += diffuseColor.rgb * uFixCol * diff;';
const CACHE = new Map();
export function bakeMaterial(m, page) {
  if (page < 0 || !m || !m.isMeshPhongMaterial || !m.onBeforeCompile) return m;
  const key = m.uuid + ':' + page;
  if (CACHE.has(key)) return CACHE.get(key);
  const b = m.clone(), base = m.onBeforeCompile, tex = pageTex(page);
  b.onBeforeCompile = (sh, r) => {
    base.call(m, sh, r);
    Object.assign(sh.uniforms, UB, { uBakeMap: { value: tex } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + GLSL_PARS_V).replace('#include <uv_vertex>', '#include <uv_vertex>' + GLSL_V);
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>' + GLSL_PARS_F)
      .replace('#include <lights_fragment_begin>', GLSL_READ + '#include <lights_fragment_begin>');
    // R on the tubes' diffuse light only (the torch keeps its own light); G on ambient + bounce
    if (f.includes(TUBE_LINE)) f = f.replace(TUBE_LINE, TUBE_LINE.replace('* diff;', '* diff * bakeL.r;'));
    else f = f.replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse *= mix(1.0, bakeL.r, 0.7);\n#include <aomap_fragment>');
    f = f.replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= bakeL.g;\n#include <aomap_fragment>');
    sh.fragmentShader = f;
  };
  b.customProgramCacheKey = () => 'lsw-surface-bake';
  b.userData.local = m.userData.local;
  CACHE.set(key, b);
  return b;
}
