// Runs inside headless Chrome: builds the game's own cells for a night and exports, per cell template, what the
// Cycles bake needs (art-src/ward_bake/build.py): a .glb with the shell triangles to bake into (uv = atlas uv) and the
// rest of the cell as occluders, plus the shell charts, tube fixtures and windows as JSON. The atlas layout is decided
// here, with the same chart code the game uses at run time (src/mods/world/bake.js).
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { createWorld } from '../../src/mods/world.js';
import { charts, rectSig, chartOf, chartUV, bakeable } from '../../src/mods/world/bake.js';

const OCC_SKIP = new Set(['leaf', 'flower', 'panel', 'ink', 'glass', 'water', 'frosted', 'rainglass', 'sky', 'nightsky', 'dark', 'louvre', 'poster']);

// Collect the templates of each night (first night a template id + rect signature appears wins).
window.collect = (nights) => {
  const seen = new Map();
  for (const n of nights) {
    const scene = new THREE.Scene();
    const w = createWorld(scene, { night: n, seed: n * 31 + 7, quality: 1, runSeed: 1, probe: false });
    for (const t of w.bakeTemplates()) {
      const key = rectSig(t);                      // cells with the same rects (the gallery segments) share one bake
      if (seen.has(key)) { const c0 = seen.get(key); if (!c0.alias.includes(t.id) && c0.t.id !== t.id) c0.alias.push(t.id); continue; }
      const C = charts(t); if (!C.length) continue;
      seen.set(key, { n, t, C, built: t.built, alias: [] });
    }
    w.dispose();
  }
  window.__cells = [...seen.values()];
  return window.__cells.map(c => ({ id: c.t.id, alias: c.alias, night: c.n, sig: rectSig(c.t), area: c.C.reduce((a, q) => a + q.w * q.h, 0) }));
};

// Shelf-pack every cell's charts into pages of size x size at D texels per metre. A cell never spans two pages.
window.layout = (D, size = 1024, g = 3) => {
  const pages = [], cells = {};
  let page = -1, x = 0, y = 0, shelf = 0;
  const newPage = () => { page++; pages.push(page); x = 8; y = 0; shelf = 8; };   // the first 8x8 holds the neutral texel
  newPage(); x = 8; shelf = 8;
  for (const c of window.__cells) {
    const items = c.C.map(q => ({ q, w: Math.max(4, Math.round(q.w * D)) + 2 * g, h: Math.max(4, Math.round(q.h * D)) + 2 * g })).sort((a, b) => b.h - a.h || b.w - a.w);
    const tryPack = () => {
      const save = [x, y, shelf], out = {};
      for (const it of items) {
        if (it.w > size || it.h > size) return null;
        if (x + it.w > size) { y += shelf; x = 0; shelf = 0; }
        if (y + it.h > size) { [x, y, shelf] = save; return null; }
        out[it.q.id] = [x, y, it.w, it.h]; x += it.w; shelf = Math.max(shelf, it.h);
      }
      return out;
    };
    let px = tryPack();
    if (!px) { newPage(); px = tryPack(); }
    if (!px) return { pages: 1e9 };
    c.page = page; c.px = px;
    for (const id of [c.t.id, ...c.alias]) cells[id] = { sig: rectSig(c.t), page, charts: px };
  }
  return { pages: pages.length, cells, fill: pages.length ? (page * size * size + (y + shelf) * size) / (pages.length * size * size) : 0 };
};

// Export one cell: { b64 glb, json }.
window.exportCell = async (i, size = 1024, g = 3) => {
  const c = window.__cells[i], { t, C, built } = c;
  const tp = [], tn = [], tu = [], op = [], on = [];
  for (const [k, geo] of built.geos) {
    if (geo.index || !geo.attributes.normal) continue;
    const P = geo.attributes.position, N = geo.attributes.normal;
    for (let v = 0; v + 2 < P.count; v += 3) {
      let nx = N.getX(v) + N.getX(v + 1) + N.getX(v + 2), ny = N.getY(v) + N.getY(v + 1) + N.getY(v + 2), nz = N.getZ(v) + N.getZ(v + 1) + N.getZ(v + 2);
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const ch = bakeable(k) && k !== 'poster' ? chartOf(C, P.getX(v), P.getY(v), P.getZ(v), P.getX(v + 1), P.getY(v + 1), P.getZ(v + 1), P.getX(v + 2), P.getY(v + 2), P.getZ(v + 2), nx, ny, nz, 0.004) : -1;
      if (ch >= 0) {
        for (let j = v; j < v + 3; j++) { tp.push(P.getX(j), P.getY(j), P.getZ(j)); tn.push(N.getX(j), N.getY(j), N.getZ(j)); tu.push(...chartUV(C[ch], c.px[C[ch].id], g, size, P.getX(j), P.getY(j), P.getZ(j))); }
      } else if (!OCC_SKIP.has(k) && !k.startsWith('sign:')) {
        for (let j = v; j < v + 3; j++) { op.push(P.getX(j), P.getY(j), P.getZ(j)); on.push(N.getX(j), N.getY(j), N.getZ(j)); }
      }
    }
  }
  const root = new THREE.Group();
  const mk = (name, p, n, u) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); if (u) geo.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name })); m.name = name; root.add(m); };
  mk('target', tp, tn, tu); if (op.length) mk('occ', op, on);
  const glb = await new GLTFExporter().parseAsync(root, { binary: true });
  const bytes = new Uint8Array(glb); let s = ''; for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(k, k + 0x8000));
  const json = {
    id: t.id, alias: c.alias, night: c.n, sig: rectSig(t), page: c.page, size, gutter: g,
    charts: C.map(q => ({ ...q, px: c.px[q.id] })),
    fixtures: built.fixtures.map(f => ({ a: f.a, b: f.b, I: f.I, bad: f.bad, box: f.box })),
    windows: t.rects.flatMap(r => (r.windows || []).map(w => ({ ...w, rect: [r.x0, r.z0, r.x1, r.z1, r.y || 0] }))),
    louvres: t.rects.flatMap(r => Object.entries(r.sides || {}).filter(([, k]) => k === 'louvre' || k === 'glass' || k === 'parapet').map(([side, kind]) => ({ side, kind, rect: [r.x0, r.z0, r.x1, r.z1, r.y || 0] }))),
    tris: { target: tp.length / 9, occ: op.length / 9 },
  };
  return { b64: btoa(s), json };
};
