// Lullaby Shift / world: baked tileables (v2 GRAPHICS item 4) and the Night 3 paper wall.
// Albedo + normal pairs baked in Blender (art-src/tileables/build.py) ship as data URIs in tileables-data.js: no network.
// They replace the canvas textures where they fit; the canvas texture stays as the fallback (it is what the material
// starts with, and what stays if an image fails to decode). Cost: one extra texture read per material (the normal map),
// no extra passes, no new draw calls except the Night 3 paper stretch.
import * as THREE from 'three';
import { TILEABLES } from './tileables-data.js';

// Decode every image once, at import time, so they are ready before the first world is built.
const IMG = {};
for (const [name, [a, n]] of Object.entries(TILEABLES)) {
  for (const [kind, uri] of [['albedo', a], ['normal', n]]) {
    const img = new Image(), rec = { img, ok: false, wait: [] };
    img.onload = () => { rec.ok = true; for (const f of rec.wait) f(img); rec.wait.length = 0; };
    img.onerror = () => { rec.wait.length = 0; console.warn('tileable failed to decode, keeping canvas fallback:', name, kind); };
    img.src = uri; IMG[name + ':' + kind] = rec;
  }
}
function whenLoaded(key, f) { const r = IMG[key]; if (!r) return; if (r.ok) f(r.img); else r.wait.push(f); }

// One Texture per (image, repeat): textures with the same Source share one GPU upload.
const SRC = {}, TEXS = {};
function bakedTex(name, kind, rx, ry, img) {
  const k = `${name}:${kind}:${rx}:${ry}`; if (TEXS[k]) return TEXS[k];
  const sk = name + ':' + kind; SRC[sk] = SRC[sk] || new THREE.TextureSource(img);
  const t = new THREE.Texture(); t.source = SRC[sk];
  t.colorSpace = kind === 'albedo' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true; TEXS[k] = t; return t;
}

// Give a material its baked albedo and/or normal. rx, ry: repeats per UV unit, so one tile lands on its true size.
function apply(m, name, rx, ry, { albedo = true, normal = true, normalName = name, normalScale = 1 } = {}) {
  if (!m) return;
  if (albedo) whenLoaded(name + ':albedo', img => { m.map = bakedTex(name, 'albedo', rx, ry, img); });
  if (normal) whenLoaded(normalName + ':normal', img => {
    const had = !!m.normalMap;
    m.normalMap = bakedTex(normalName, 'normal', rx, ry, img); m.normalScale.set(normalScale, normalScale);
    if (!had) m.needsUpdate = true;           // new define: one program variant, compiled at world load
  });
}

// Tile sizes in metres (see build.py): paper 0.8 (pages ~27 cm wide), everything else 1 m.
export const PAPER_TILE_M = 0.8;

// UV units per material (from build.js / cells.js): walls u = metres * wallSU, v = metres * wallSV (1/3 on dado walls,
// 1/2 in the gallery); floors u, v = metres * floorScale (0.5 default, 1 in the pool rooms); ceilings * ceilScale (0.83).
export function applyTileables(PAL, surface) {
  apply(PAL.plaster, 'plaster', 1, 2);
  apply(PAL.terrazzo, 'terrazzo', 2, 2, { normalScale: 0.8 });
  apply(PAL.concrete, 'concrete', 2, 2);
  apply(PAL.concceil, 'concrete', 1.2, 1.2);
  apply(PAL.pooltile, 'pooltile', 1, 1);
  apply(PAL.poolwall, 'pooltile', 1, 1);
  apply(PAL.poolceil, 'pooltile', 1, 1);
  apply(PAL.zinc, 'zinc', 1, 1);
  // painted walls keep their canvas art (the dado, the block courses) and gain relief only
  apply(PAL.wardwall, 'plaster', 1, 3, { albedo: false, normalScale: 0.8 });
  apply(PAL.b1wall, 'concrete', 1.2, 3, { albedo: false });
  PAL.paper = paperMaterial(surface);
  return PAL;
}

// ------------------------------------------------------------------------------------- Night 3: the walls are paper
// Overlapping damp ruled pages where the plaster was. Same page lattice as build.py's paper(): 3 columns x 4 rows per
// tile, rows offset half a page, each page's free edge hanging over the top of the row below. Each page lifts on its
// own slow breath (a tilt of its normal that grows toward the free edge, and a shadow under it on the page below), and
// the whole stretch billows a centimetre along its normal. uPaper scales all of it (0 = still).
const PAPER_V = /* glsl */`
  { vec3 pw = (modelMatrix * vec4(transformed, 1.0)).xyz;
    float br = 0.5 + 0.5 * sin(uTime * 0.45 + pw.x * 1.3 + pw.y * 0.8) * sin(uTime * 0.31 - pw.x * 0.7);
    transformed += objectNormal * 0.012 * br * uPaper; }
`;
const PAPER_PAGE = /* glsl */`
  // page under this pixel: (id, local y down the page 0..1+, lift 0..1)
  vec3 paperPage(vec2 uv) {
    vec2 q = vec2(uv.x, -uv.y);
    float row = floor(q.y * 4.0), ly = fract(q.y * 4.0);
    if (ly < 0.12) { row -= 1.0; ly += 1.0; }            // the upper page's free edge hangs into this row
    float col = floor(q.x * 3.0 + mod(row, 2.0) * 0.5);
    float id = h21(vec2(col, row) + 0.37);
    float lift = 0.5 + 0.5 * sin(uTime * (0.35 + 0.3 * id) + id * 40.0);
    lift = lift * lift * (3.0 - 2.0 * lift);
    return vec3(id, ly, lift);
  }
`;
const PAPER_N = /* glsl */`
  { vec3 pg = paperPage(vNormalMapUv);
    float curl = pg.y * pg.y;                             // hinged at the top, curling more toward the free edge
    mapN.y -= 0.55 * pg.z * curl * uPaper;
    mapN.x += 0.12 * (pg.x - 0.5) * pg.z * curl * uPaper; }
`;
const PAPER_C = /* glsl */`
  { vec3 pg = paperPage(vMapUv);
    // just below a free edge (top of this row, page above lifting): a soft shadow that widens as it lifts
    vec2 q = vec2(vMapUv.x, -vMapUv.y); float ly = fract(q.y * 4.0);
    float rowA = floor(q.y * 4.0) - 1.0, colA = floor(q.x * 3.0 + mod(rowA, 2.0) * 0.5);
    float idA = h21(vec2(colA, rowA) + 0.37);
    float liftA = 0.5 + 0.5 * sin(uTime * (0.35 + 0.3 * idA) + idA * 40.0);
    float sh = (1.0 - smoothstep(0.1, 0.12 + 0.2 * liftA, ly)) * step(0.12, ly);
    diffuseColor.rgb *= 1.0 - 0.35 * sh * liftA * uPaper; }
`;
function paperMaterial(surface) {
  const m = surface({ map: 'plaster', vcol: true, wet: 0.35, grime: 0.4, shininess: 24, specular: 0x2a2a24, side: THREE.FrontSide });
  m.userData.local.uPaper = { value: 1 };
  m.map = null;                                           // until the baked page art decodes (plain damp-paper tint meanwhile)
  m.color.set(0xd8d2bc);
  whenLoaded('paper:albedo', img => { m.map = bakedTex('paper', 'albedo', 1, 1, img); m.color.set(0xffffff); m.needsUpdate = true; });
  // the normal map is needed from the start (the lift lives in it): a flat 1x1 stand-in until the bake decodes
  const flat = document.createElement('canvas'); flat.width = flat.height = 1;
  const fg = flat.getContext('2d'); fg.fillStyle = 'rgb(128,128,255)'; fg.fillRect(0, 0, 1, 1);
  m.normalMap = new THREE.CanvasTexture(flat); m.normalMap.wrapS = m.normalMap.wrapT = THREE.RepeatWrapping; m.normalMap.colorSpace = THREE.NoColorSpace;
  whenLoaded('paper:normal', img => { m.normalMap = bakedTex('paper', 'normal', 1, 1, img); });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    base(sh, r);
    sh.uniforms.uPaper = m.userData.local.uPaper;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uPaper;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + PAPER_V);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uPaper;')
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale;\n' + PAPER_N))
      .replace('#include <map_fragment>', '#include <map_fragment>\n#ifdef USE_MAP\n' + PAPER_C + '\n#endif');
    // paperPage() needs h21 and uTime, declared by the surface block injected after <common>
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', PAPER_PAGE + '\nvoid main() {');
  };
  m.customProgramCacheKey = () => 'lsw-paper';
  return m;
}

// A wall of paper pages: a finely split plane (the billow needs vertices) with UVs in paper tiles, facing (nx, nz).
// Built through the cell Builder so it merges into one draw with any other paper in the cell.
export function paperWall(B, ax, az, bx, bz, y0, y1, nx, nz) {
  const L = Math.hypot(bx - ax, bz - az), H = y1 - y0;
  const g = new THREE.PlaneGeometry(L, H, Math.max(1, Math.round(L / 0.15)), Math.max(1, Math.round(H / 0.15)));
  const P = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < P.count; i++) uv.setXY(i, (P.getX(i) + L / 2) / PAPER_TILE_M, (P.getY(i) + H / 2) / PAPER_TILE_M);
  const m = new THREE.Matrix4().compose(new THREE.Vector3((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(nx, nz), 0)), new THREE.Vector3(1, 1, 1));
  B.geo('paper', g, m, [0.92, 0.92, 0.9]); g.dispose();
}
