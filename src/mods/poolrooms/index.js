// Lullaby Shift: the pool rooms (Night 5). A drop-in World for night 5 (same API as world/), built for
// stillness, white tile, water and the Fish. See README.md.
import * as THREE from 'three';
import { Geo, wallX, wallZ, flat } from './geo.js';
import { tileMaterial, waterMaterial, rainMaterial } from './shaders.js';

const L = 14, H = 4.6, DECK = .15, BF = -.95, DOOR_TOP = 2.6;
// Water limits. Eye height is floor + 1.6; the deepest walkable floor is -1.2 (the hatch).
// The corridor may flood its decks (to 9 cm) but the Long Pool level is held so the water never passes
// your collarbone at the hatch (eye at least 0.28 m above it), and wading never drops below MIN_SPEED.
const LEVEL = { corridorMax: .24, hallBase: .02, hallMax: .12, eyeClear: .28 }, MIN_SPEED = .5;
const HALL = { x0: -23, x1: -9, z0: -117, z1: -73, bx0: -19.5, bx1: -12.5, bz0: -113, bz1: -81, deck: -.35, split: -97, bay: 3.5, maxBays: 4 };
const GLASS = { z0: -131, z1: -117, floor: -.1 };
const LEARN = { x0: 5.4, x1: 12, z0: -39, z1: -31, px0: 7, px1: 10.4, pz0: -37.5, pz1: -32.5, pf: -.45, h: 3.4 };
const doorX = i => (i % 2 === 1 ? 3 : -3);          // door in the wall between room i and i+1 (0 = stair)
const kindOf = i => ((i - 1) % 6) + 1;               // rooms 7-9 are copies of 1-3
const rng = s => () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const C = { white: [.92, .93, .9], chrome: [.78, .8, .8], wood: [.42, .27, .16], darkwood: [.24, .15, .09], yellow: [.95, .76, .2], dark: [.1, .11, .11], amber: [.75, .45, .12], cream: [.95, .9, .78], red: [.72, .26, .2], blue: [.55, .7, .78], root: [.2, .17, .13], leaf: [.12, .22, .13], flower: [.97, .97, .93], soil: [.13, .1, .08], metal: [.4, .43, .43], purple: [.45, .3, .55], wet: [.55, .6, .58], bed: [.85, .86, .82] };

function canvasTex(w, h, draw) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d')); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; }
function mergeSimple(list) { // non-indexed merge of position/normal/uv
  const parts = list.map(g => g.index ? g.toNonIndexed() : g), out = new THREE.BufferGeometry();
  for (const a of ['position', 'normal', 'uv']) { const arrs = parts.map(g => g.attributes[a].array), n = arrs.reduce((s, x) => s + x.length, 0), buf = new Float32Array(n); let o = 0; for (const x of arrs) { buf.set(x, o); o += x.length; } out.setAttribute(a, new THREE.BufferAttribute(buf, a === 'uv' ? 2 : 3)); }
  return out;
}

export function createPoolrooms(scene, { seed = 1, runSeed = (Math.random() * 1e9) | 0, quality = 1, fishModel = null, breach = true } = {}) {
  const R = rng(runSeed);
  const S_door = {};
  const root = new THREE.Group(); root.name = 'poolrooms'; scene.add(root);
  const U = {
    uTime: { value: 0 }, uLevel: { value: 0 }, uExtra: { value: 0 }, uFlick: { value: 1 }, uGloom: { value: 0 }, uQ: { value: quality },
    uFish: { value: new THREE.Vector4(0, 0, 0, 0) }, uRoomL: { value: new Array(9).fill(1) },
  };
  const tileM = tileMaterial(U, { quality });
  const propM = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 45, specular: 0x3a3a3a });
  const panelM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.78, 1.72), fog: true });
  const glassM = new THREE.MeshBasicMaterial({ color: 0x93a19c, transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide, fog: true });
  const skyM = new THREE.MeshBasicMaterial({ color: 0x77837f, fog: true, side: THREE.DoubleSide });
  const waterM = waterMaterial(U); Object.assign(waterM.uniforms, U);
  const mats = [tileM, propM, panelM, glassM, skyM, waterM];
  const geos = [];
  const add = (mesh, parent = root) => { parent.add(mesh); if (mesh.geometry) geos.push(mesh.geometry); return mesh; };

  // ------------------------------------------------------------ collision: solid rects in xz
  const solids = [];
  const solid = (x0, x1, z0, z1, o = {}) => { const s = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), on: true, far: false, ...o }; solids.push(s); return s; };

  // ============================================================ the stair down (no floor number)
  const SX0 = -3.7, SX1 = -2.3, S_TOP = 3.15, SZ_A = 1.6, SZ_B = 9, SZ_END = 10.4;
  {
    const g = new Geo(), steps = 20, run = (SZ_B - SZ_A) / steps, rise = (S_TOP - DECK) / steps;
    flat(g, SX0, SX1, .2, SZ_A, DECK, true, .3);
    for (let k = 0; k < steps; k++) {
      const z0 = SZ_A + k * run, y0 = DECK + k * rise;
      g.quad([SX0, y0, z0], [SX1, y0, z0], [SX1, y0 + rise, z0], [SX0, y0 + rise, z0], [0, 0, -1], [.8, .8, .8]);
      flat(g, SX0, SX1, z0, z0 + run, y0 + rise, true, .15, [1, 1, 1], [1, 1, 0, 0]);
    }
    flat(g, SX0, SX1, SZ_B, SZ_END, S_TOP, true, .3);
    // side walls: sloped quads (floor line to ceiling line), split into strips along z
    const fl = z => z < SZ_A ? DECK : z > SZ_B ? S_TOP : DECK + (z - SZ_A) / (SZ_B - SZ_A) * (S_TOP - DECK);
    const cl = z => Math.max(DOOR_TOP + .35, fl(z) + 2.9);
    const zs = [.2, SZ_A, SZ_B, SZ_END];
    for (let k = 0; k < zs.length - 1; k++) {
      const a = zs[k], b = zs[k + 1];
      for (const [x, nx] of [[SX0, 1], [SX1, -1]]) {
        g.quad([x, fl(a), a], [x, fl(a) + .45, a], [x, fl(b) + .45, b], [x, fl(b), b], [nx, 0, 0], [[.64, .64, .64], [.9, .9, .9], [.9, .9, .9], [.64, .64, .64]]);
        g.quad([x, fl(a) + .45, a], [x, cl(a), a], [x, cl(b), b], [x, fl(b) + .45, b], [nx, 0, 0], [[.9, .9, .9], [.8, .8, .8], [.8, .8, .8], [.9, .9, .9]]);
      }
      g.quad([SX0, cl(a), a], [SX1, cl(a), a], [SX1, cl(b), b], [SX0, cl(b), b], [0, -1, 0], [.82, .82, .82]);
    }
    wallZ(g, SZ_END, SX0, SX1, S_TOP, cl(SZ_END), -1);
    // above the doorway, stair side
    wallZ(g, .2, SX0, SX1, DOOR_TOP, cl(.2), 1);
    // jambs through the wall into room 1
    g.quad([SX0, DECK, -.2], [SX0, DOOR_TOP, -.2], [SX0, DOOR_TOP, .2], [SX0, DECK, .2], [1, 0, 0], [.85, .85, .85]);
    g.quad([SX1, DECK, -.2], [SX1, DOOR_TOP, -.2], [SX1, DOOR_TOP, .2], [SX1, DECK, .2], [-1, 0, 0], [.85, .85, .85]);
    g.quad([SX0, DOOR_TOP, -.2], [SX1, DOOR_TOP, -.2], [SX1, DOOR_TOP, .2], [SX0, DOOR_TOP, .2], [0, -1, 0], [.8, .8, .8]);
    flat(g, SX0, SX1, -.2, .2, DECK, true, .05);
    add(g.mesh(tileM));
    // the floor sign with no number: a blank enamel plate
    const p = new Geo(); p.box(SX1 - .03, SX1 - .012, 2.0, 2.45, 5.0, 5.5, C.cream, 'x'); p.box(SX1 - .01, SX1 - .004, 1.97, 2.48, 4.97, 5.53, C.dark, 'x'); add(p.mesh(propM));
    solid(SX0 - .4, SX0, 0, SZ_END + .4); solid(SX1, SX1 + .4, 0, SZ_END + .4); solid(SX0, SX1, SZ_END, SZ_END + .4);
  }

  // ============================================================ the tiled corridor: rooms 1..9 (7-9 copy 1-3)
  const roomGroups = [], panelMeshes = [], anomalyHolders = {};
  const plugs = {};
  for (let i = 1; i <= 9; i++) {
    const zT = -(i - 1) * L, zB = zT - L, k = kindOf(i), grp = new THREE.Group(); grp.name = 'room' + i; root.add(grp); roomGroups[i] = grp;
    const g = new Geo(), ent = doorX(i - 1), ext = doorX(i);
    const wHoles = [], eHoles = [];
    if (k === 4) wHoles.push({ a: -52 + (i - 4) * 0, b: -46, bot: 1.15, top: 3.4 });
    if (k === 6) wHoles.push({ a: zT - 7.7, b: zT - 6.3, top: DOOR_TOP });
    if (k === 3) eHoles.push({ a: zT - 7.7, b: zT - 6.3, top: DOOR_TOP });
    if (k === 4 && i !== 4) wHoles.length = 0;
    wallX(g, -5, zB + .2, zT - .2, DECK, H, 1, wHoles);
    wallX(g, 5, zB + .2, zT - .2, DECK, H, -1, eHoles);
    wallZ(g, zT - .2, -5, 5, DECK, H, -1, [{ a: ent - .7, b: ent + .7, top: DOOR_TOP }]);
    wallZ(g, zB + .2, -5, 5, DECK, H, 1, [{ a: ext - .7, b: ext + .7, top: DOOR_TOP }]);
    // exit door jambs (through the 0.4 m wall)
    { const a = ext - .7, b = ext + .7; g.quad([a, DECK, zB - .2], [a, DOOR_TOP, zB - .2], [a, DOOR_TOP, zB + .2], [a, DECK, zB + .2], [1, 0, 0], [.85, .85, .85]); g.quad([b, DECK, zB - .2], [b, DOOR_TOP, zB - .2], [b, DOOR_TOP, zB + .2], [b, DECK, zB + .2], [-1, 0, 0], [.85, .85, .85]); g.quad([a, DOOR_TOP, zB - .2], [b, DOOR_TOP, zB - .2], [b, DOOR_TOP, zB + .2], [a, DOOR_TOP, zB + .2], [0, -1, 0], [.8, .8, .8]); flat(g, a, b, zB - .2, zB + .2, DECK, true, .05); }
    // deck around the basin, coping, basin, steps
    flat(g, -5, 5, zT - 2.7, zT - .2, DECK, true, .55, [1, 1, 1], [1, 1, 0, 1]);
    flat(g, -5, 5, zB + .2, zT - 11.3, DECK, true, .55, [1, 1, 1], [1, 1, 1, 0]);
    flat(g, -5, -2.8, zT - 11.3, zT - 2.7, DECK, true, .55, [1, 1, 1], [1, 0, 0, 0]);
    flat(g, 2.8, 5, zT - 11.3, zT - 2.7, DECK, true, .55, [1, 1, 1], [0, 1, 0, 0]);
    const cop = [.84, .9, .93];
    flat(g, -2.8, 2.8, zT - 3, zT - 2.7, DECK, true, 0, cop); flat(g, -2.8, 2.8, zT - 11.3, zT - 11, DECK, true, 0, cop);
    flat(g, -2.8, -2.5, zT - 11, zT - 3, DECK, true, 0, cop); flat(g, 2.5, 2.8, zT - 11, zT - 3, DECK, true, 0, cop);
    const bt = [.9, .97, 1];
    wallX(g, -2.5, zT - 11, zT - 3, BF, DECK, 1, [], bt); wallX(g, 2.5, zT - 11, zT - 3, BF, DECK, -1, [], bt);
    wallZ(g, zT - 11, -2.5, 2.5, BF, DECK, 1, [], bt); wallZ(g, zT - 3, -2.5, 2.5, -.22, DECK, -1, [], bt);
    flat(g, -2.5, 2.5, zT - 3.4, zT - 3, -.22, true, .1, bt); wallZ(g, zT - 3.4, -2.5, 2.5, -.58, -.22, -1, [], bt);
    flat(g, -2.5, 2.5, zT - 3.8, zT - 3.4, -.58, true, .1, bt); wallZ(g, zT - 3.8, -2.5, 2.5, BF, -.58, -1, [], bt);
    flat(g, -2.5, 2.5, zT - 11, zT - 3.8, BF, true, .5, bt);
    flat(g, -5, 5, zB + .2, zT - .2, H, false, .7);
    // pilasters
    for (const lz of [3.5, 7, 10.5]) {
      const zc = zT - lz;
      const hitW = wHoles.some(h => zc > Math.min(h.a, h.b) - .4 && zc < Math.max(h.a, h.b) + .4), hitE = eHoles.some(h => zc > Math.min(h.a, h.b) - .4 && zc < Math.max(h.a, h.b) + .4);
      if (!hitW) { g.box(-5, -4.72, DECK, H, zc - .25, zc + .25, [.9, .9, .9], 'XzZ'); solid(-5, -4.72, zc - .25, zc + .25); }
      if (!hitE) { g.box(4.72, 5, DECK, H, zc - .25, zc + .25, [.9, .9, .9], 'xzZ'); solid(4.72, 5, zc - .25, zc + .25); }
    }
    add(g.mesh(tileM), grp);
    // skylights
    const pg = new Geo();
    for (let q = 0; q < 4; q++) for (const x of [-2, 2]) { const z = zT - 1.75 - 3.5 * q; pg.quad([x - .6, H - .005, z - .6], [x + .6, H - .005, z - .6], [x + .6, H - .005, z + .6], [x - .6, H - .005, z + .6], [0, -1, 0], [1, 1, 1]); }
    const pm = new THREE.Mesh(pg.build(), panelM.clone()); geos.push(pm.geometry); mats.push(pm.material); grp.add(pm); panelMeshes[i] = pm;
    // walls (collision)
    solid(-5.4, -5, zB, zT, k === 6 ? { cut: [zT - 7.7, zT - 6.3] } : {}); solid(5, 5.4, zB, zT, k === 3 && i === 3 ? { cut: [zT - 7.7, zT - 6.3] } : {});
    solid(-5, ext - .7, zB - .2, zB + .2); solid(ext + .7, 5, zB - .2, zB + .2);
    if (i === 1) { solid(-5, ent - .7, -.2, .2); solid(ent + .7, 5, -.2, .2); }
    // props for this room's kind
    buildRoomProps(grp, k, zT, i);
  }
  // split side walls that have doors cut in them
  for (const s of solids.slice()) if (s.cut) { const [a, b] = s.cut; solids.splice(solids.indexOf(s), 1); solid(s.x0, s.x1, s.z0, a); solid(s.x0, s.x1, b, s.z1); if (s.x0 < 0) plugs.ink = solid(s.x0, s.x1, a, b); }
  // the doorway you came in by, tiled over (after the first loop)
  {
    const g = new Geo(); wallZ(g, -.2, -3.7, -2.3, DECK, DOOR_TOP, -1, [], [1, 1, 1], [DECK, H]); plugs.stairMesh = add(g.mesh(tileM), roomGroups[1]); plugs.stairMesh.visible = false;
    plugs.stair = solid(-3.7, -2.3, -.2, .2); plugs.stair.on = false;
    const h = new Geo(); wallX(h, -5, -77.7, -76.3, DECK, DOOR_TOP, 1, [], [1, 1, 1], [DECK, H]); plugs.inkMesh = add(h.mesh(tileM), roomGroups[6]);
  }
  // learner pool door is only real off room 3; rooms 9 shows a plain wall there
  { const g = new Geo(); wallX(g, 5, -119.7, -118.3, DECK, DOOR_TOP, -1, [], [1, 1, 1], [DECK, H]); add(g.mesh(tileM), roomGroups[9]); solid(5, 5.4, -119.7, -118.3); }
  // room 6's west wall shows ink door hole only on room 6 (not on copies)

  function buildRoomProps(grp, k, zT, i) {
    const g = new Geo(), m = new THREE.Matrix4(), cyl = (r, h, s = 12) => new THREE.CylinderGeometry(r, r, h, s);
    if (k === 1) { // station clock at 03:40, hanging from the ceiling on a bracket
      const z = zT - 6, y = 3.1, x = -3.2;
      g.add(cyl(.012, H - y - .3, 6), m.makeTranslation(x, (H + y + .3) / 2, z), C.dark);
      g.box(x - .36, x + .36, y + .3, y + .34, z - .02, z + .02, C.dark);
      for (const side of [1, -1]) {
        g.add(new THREE.CylinderGeometry(.34, .34, .05, 28).rotateX(Math.PI / 2), m.makeTranslation(x, y, z), C.dark);
        g.add(new THREE.CircleGeometry(.31, 28), new THREE.Matrix4().makeTranslation(x, y, z + side * .027).multiply(new THREE.Matrix4().makeRotationY(side > 0 ? 0 : Math.PI)), C.cream);
        const hand = (ang, len, w) => g.add(new THREE.BoxGeometry(w, len, .008), new THREE.Matrix4().makeTranslation(x, y, z + side * .033).multiply(new THREE.Matrix4().makeRotationZ(-ang * side)).multiply(new THREE.Matrix4().makeTranslation(0, len / 2 - .03, 0)), C.dark);
        hand(Math.PI * 2 * (3 + 40 / 60) / 12, .19, .025); hand(Math.PI * 2 * 40 / 60, .27, .016);
      }
    }
    if (k === 2) { // the tavern booth with two pints, against the east wall
      const z = zT - 5.25, x = 4.7;
      g.box(x - .55, x, DECK, DECK + .45, z - .9, z - .45, C.darkwood); g.box(x - .55, x, DECK + .45, DECK + 1.3, z - .98, z - .9, C.darkwood);
      g.box(x - .55, x, DECK, DECK + .45, z + .45, z + .9, C.darkwood); g.box(x - .55, x, DECK + .45, DECK + 1.3, z + .9, z + .98, C.darkwood);
      g.box(x - .9, x - .02, DECK + .72, DECK + .77, z - .38, z + .38, C.wood); g.box(x - .5, x - .4, DECK, DECK + .72, z - .05, z + .05, C.dark);
      for (const dz of [-.15, .13]) { g.add(cyl(.045, .15, 10), m.makeTranslation(x - .55 + dz * .4, DECK + .77 + .075, z + dz), C.amber); g.add(cyl(.046, .025, 10), m.makeTranslation(x - .55 + dz * .4, DECK + .77 + .16, z + dz), C.cream); }
      solid(x - .95, x, z - 1, z + 1);
    }
    if (k === 3) { // a wet towel over a rail
      const x = 3.8, z = zT - 8.6;
      g.add(cyl(.02, 1.0, 8), m.makeTranslation(x, DECK + .5, z - .7), C.chrome); g.add(cyl(.02, 1.0, 8), m.makeTranslation(x, DECK + .5, z + .7), C.chrome);
      g.add(cyl(.02, 1.4, 8).rotateX(Math.PI / 2), m.makeTranslation(x, DECK + 1.0, z), C.chrome);
      g.box(x - .04, x - .015, DECK + .45, DECK + 1.0, z - .5, z + .45, C.blue); g.box(x + .015, x + .04, DECK + .3, DECK + 1.0, z - .5, z + .45, C.blue);
      g.box(x - .3, x + .25, DECK + .002, DECK + .004, z - .6, z + .3, C.wet);
    }
    if (k === 4) { // lifeguard chair facing the wall
      const lg = new Geo(); lifeguard(lg); const mesh = add(lg.mesh(propM), grp); mesh.matrix.makeTranslation(4.0, 0, zT - 8.75).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2)); mesh.matrixAutoUpdate = false; anomalyHolders.chair = mesh;
      solid(3.4, 4.6, zT - 9.35, zT - 8.15);
    }
    if (g.count) add(g.mesh(propM), grp);
  }
  function lifeguard(g) { // local: faces -z, seat at 1.7
    const m = new THREE.Matrix4();
    for (const [x, z] of [[-.45, -.4], [.45, -.4], [-.45, .4], [.45, .4]]) g.add(new THREE.CylinderGeometry(.03, .035, 1.8, 8), m.makeTranslation(x * (z < 0 ? .8 : 1), DECK + .9, z), C.white);
    g.box(-.42, .42, DECK + 1.65, DECK + 1.72, -.35, .3, C.white); g.box(-.42, .42, DECK + 1.72, DECK + 2.4, .28, .34, C.white);
    for (let k = 1; k < 5; k++) g.box(-.4, .4, DECK + k * .33, DECK + k * .33 + .04, .36, .42, C.white);
    g.box(-.45, -.41, DECK + 1.72, DECK + 2.0, -.35, .3, C.white); g.box(.41, .45, DECK + 1.72, DECK + 2.0, -.35, .3, C.white);
  }

  // ------------------------------------------------------------ anomalies: one more per loop, in rooms 3..6
  const ANOM = ['water', 'ladder', 'rail', 'prints', 'chairFace', 'plush', 'dark', 'clock2', 'doorframe', 'childChair', 'towels', 'water', 'dark'];
  const order = ANOM.slice(); for (let k = order.length - 1; k > 0; k--) { const j = (R() * (k + 1)) | 0; [order[k], order[j]] = [order[j], order[k]]; }
  { const w = order.indexOf('water'); if (w > 1) [order[0], order[w]] = [order[w], order[0]]; } // the water always starts rising early
  const applied = [];
  function anomaly(type) {
    const i = 3 + ((R() * 4) | 0), zT = -(i - 1) * L, g = new Geo(), m = new THREE.Matrix4();
    if (type === 'water') { S.levelBase = Math.min(LEVEL.corridorMax, S.levelBase + .06); return; }
    if (type === 'dark') { U.uRoomL.value[i - 1] = .42; panelMeshes[i].material.color.setRGB(.35, .38, .36); return; }
    if (type === 'chairFace') { const c = anomalyHolders.chair; c.matrix.makeTranslation(4.0, 0, -42 - 8.75).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)); return; }
    if (type === 'ladder') { // a pool ladder whose rails go down into the wall
      for (const dz of [-.3, .3]) { const c = new THREE.CatmullRomCurve3([new THREE.Vector3(-4.3, DECK, zT - 5 + dz), new THREE.Vector3(-4.3, DECK + .9, zT - 5 + dz), new THREE.Vector3(-4.75, DECK + 1.0, zT - 5 + dz), new THREE.Vector3(-5.1, DECK + .3, zT - 5 + dz)]); g.add(new THREE.TubeGeometry(c, 20, .025, 6), m.identity(), C.chrome); }
      for (let s = 0; s < 3; s++) g.box(-5.02, -4.85, DECK + .2 + s * .22, DECK + .23 + s * .22, zT - 5.3, zT - 4.7, C.chrome);
    }
    if (type === 'rail') { g.add(new THREE.CylinderGeometry(.02, .02, L - 1, 8).rotateX(Math.PI / 2), m.makeTranslation(4.82, DECK + .55, zT - L / 2), C.chrome); for (let z = 1; z < L; z += 2) g.box(4.82, 5, DECK + .53, DECK + .57, zT - z - .02, zT - z + .02, C.chrome); }
    if (type === 'prints') { for (let s = 0; s < 9; s++) { const x = 1.8 - s * .78, z = zT - 1.6 - (s % 2) * .22 - s * .1; if (x < -4.95) break; g.box(Math.max(-5, x - .07), x + .07, DECK + .002, DECK + .004, z - .1, z + .05, C.wet); } g.box(-5, -4.94, DECK + .002, DECK + .004, zT - 2.5, zT - 2.35, C.wet); }
    if (type === 'plush') { const x = (R() - .5) * 3, z = zT - 6 - R() * 3; g.add(new THREE.SphereGeometry(.16, 12, 8), m.makeTranslation(x, .02, z), C.purple); for (let a = 0; a < 8; a++) g.add(new THREE.CylinderGeometry(.03, .015, .32, 6).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(x + Math.cos(a * .785) * .2, -.03, z + Math.sin(a * .785) * .2).multiply(new THREE.Matrix4().makeRotationY(-a * .785)), C.purple); }
    if (type === 'clock2') { const z = zT - 9.5, x = 4.6, y = 2.8; g.add(new THREE.CylinderGeometry(.3, .3, .05, 24).rotateZ(Math.PI / 2), m.makeTranslation(x, y, z), C.dark); g.add(new THREE.CircleGeometry(.27, 24).rotateY(-Math.PI / 2), m.makeTranslation(x - .03, y, z), C.cream); g.box(x - .04, x - .035, y - .01, y + .17, z - .012, z + .012, C.dark); g.add(new THREE.BoxGeometry(.006, .22, .012), new THREE.Matrix4().makeTranslation(x - .04, y, z).multiply(new THREE.Matrix4().makeRotationX(-Math.PI * 2 * 40 / 60 + Math.PI)).multiply(new THREE.Matrix4().makeTranslation(0, .1, 0)), C.dark); }
    if (type === 'doorframe') { const z = zT - 5.25, a = z - .5, b = z + .5; g.box(-5, -4.985, DECK, DOOR_TOP - .5, a - .03, a, [.6, .6, .55]); g.box(-5, -4.985, DECK, DOOR_TOP - .5, b, b + .03, [.6, .6, .55]); g.box(-5, -4.985, DOOR_TOP - .53, DOOR_TOP - .5, a - .03, b + .03, [.6, .6, .55]); g.box(-5, -4.98, 1.0, 1.25, b - .2, b - .12, C.metal); }
    if (type === 'childChair') { childChair(g, new THREE.Matrix4().makeTranslation((R() - .5) * 2.5, BF, zT - 7).multiply(new THREE.Matrix4().makeRotationY(R() * 6))); }
    if (type === 'towels') { for (let s = 0; s < 5; s++) { const z = zT - 4.4 - s * .55; g.box(-5, -4.93, DECK + 1.08, DECK + 1.1, z - .02, z + .02, C.chrome); g.box(-4.95, -4.92, DECK + .62, DECK + 1.08, z - .2, z + .2, s === 3 ? C.red : C.blue); } }
    if (g.count) add(g.mesh(propM), roomGroups[i]);
    applied.push({ type, room: i });
  }
  function childChair(g, M) {
    const m = new THREE.Matrix4(), col = C.red;
    g.add(new THREE.BoxGeometry(.32, .03, .3), M.clone().multiply(m.makeTranslation(0, .3, 0)), col);
    g.add(new THREE.BoxGeometry(.32, .28, .03), M.clone().multiply(m.makeTranslation(0, .48, .15)), col);
    for (const [x, z] of [[-.14, -.13], [.14, -.13], [-.14, .13], [.14, .13]]) g.add(new THREE.CylinderGeometry(.012, .012, .3, 5), M.clone().multiply(m.makeTranslation(x, .15, z)), C.chrome);
  }

  // ============================================================ learner pool (off room 3, east)
  {
    const g = new Geo(), Lr = LEARN, h = Lr.h;
    const dz0 = -35.7, dz1 = -34.3;
    wallX(g, Lr.x0, Lr.z0, Lr.z1, DECK, h, 1, [{ a: dz0, b: dz1, top: DOOR_TOP }]); wallX(g, Lr.x1, Lr.z0, Lr.z1, DECK, h, -1);
    wallZ(g, Lr.z0, Lr.x0, Lr.x1, DECK, h, 1); wallZ(g, Lr.z1, Lr.x0, Lr.x1, DECK, h, -1);
    // jambs through room 3's east wall
    g.quad([5, DECK, dz0], [5, DOOR_TOP, dz0], [5.4, DOOR_TOP, dz0], [5.4, DECK, dz0], [0, 0, 1], [.85, .85, .85]); g.quad([5, DECK, dz1], [5, DOOR_TOP, dz1], [5.4, DOOR_TOP, dz1], [5.4, DECK, dz1], [0, 0, -1], [.85, .85, .85]); g.quad([5, DOOR_TOP, dz0], [5.4, DOOR_TOP, dz0], [5.4, DOOR_TOP, dz1], [5, DOOR_TOP, dz1], [0, -1, 0], [.8, .8, .8]); flat(g, 5, 5.4, dz0, dz1, DECK, true, .05);
    flat(g, Lr.x0, Lr.x1, Lr.pz1 + .3, Lr.z1, DECK, true, .5, [1, 1, 1], [1, 1, 0, 1]); flat(g, Lr.x0, Lr.x1, Lr.z0, Lr.pz0 - .3, DECK, true, .5, [1, 1, 1], [1, 1, 1, 0]);
    flat(g, Lr.x0, Lr.px0 - .3, Lr.pz0 - .3, Lr.pz1 + .3, DECK, true, .5, [1, 1, 1], [1, 0, 0, 0]); flat(g, Lr.px1 + .3, Lr.x1, Lr.pz0 - .3, Lr.pz1 + .3, DECK, true, .5, [1, 1, 1], [0, 1, 0, 0]);
    const cop = [.84, .9, .93];
    flat(g, Lr.px0 - .3, Lr.px1 + .3, Lr.pz1, Lr.pz1 + .3, DECK, true, 0, cop); flat(g, Lr.px0 - .3, Lr.px1 + .3, Lr.pz0 - .3, Lr.pz0, DECK, true, 0, cop);
    flat(g, Lr.px0 - .3, Lr.px0, Lr.pz0, Lr.pz1, DECK, true, 0, cop); flat(g, Lr.px1, Lr.px1 + .3, Lr.pz0, Lr.pz1, DECK, true, 0, cop);
    wallX(g, Lr.px0, Lr.pz0, Lr.pz1, Lr.pf, DECK, 1); wallX(g, Lr.px1, Lr.pz0, Lr.pz1, Lr.pf, DECK, -1); wallZ(g, Lr.pz0, Lr.px0, Lr.px1, Lr.pf, DECK, 1); wallZ(g, Lr.pz1, Lr.px0, Lr.px1, Lr.pf, DECK, -1);
    flat(g, Lr.px0, Lr.px1, Lr.pz0, Lr.pz1, Lr.pf, true, .3);
    flat(g, Lr.x0, Lr.x1, Lr.z0, Lr.z1, h, false, .6);
    add(g.mesh(tileM), roomGroups[3]);
    const pg = new Geo(); pg.quad([8.1, h - .005, -35.6], [9.3, h - .005, -35.6], [9.3, h - .005, -34.4], [8.1, h - .005, -34.4], [0, -1, 0], [1, 1, 1]); add(new THREE.Mesh(pg.build(), panelM), roomGroups[3]);
    // child chairs arranged round the little pool, as if for a class
    const cg = new Geo(), cx = 8.7, cz = -35;
    for (let s = 0; s < 10; s++) { const a = Math.PI * 2 * s / 10 + .3; const x = cx + Math.cos(a) * 2.45, z = cz + Math.sin(a) * 3.3; if (x < 6.1) continue; childChair(cg, new THREE.Matrix4().makeTranslation(x, DECK, z).multiply(new THREE.Matrix4().makeRotationY(Math.atan2(x - cx, z - cz)))); }
    add(cg.mesh(propM), roomGroups[3]);
    solid(Lr.x0 - .4, Lr.x0, Lr.z0, dz0); solid(Lr.x0 - .4, Lr.x0, dz1, Lr.z1); solid(Lr.x1, Lr.x1 + .4, Lr.z0, Lr.z1); solid(Lr.x0, Lr.x1, Lr.z0 - .4, Lr.z0); solid(Lr.x0, Lr.x1, Lr.z1, Lr.z1 + .4);
  }

  // ============================================================ the endless hall seen through room 4's window (unreachable)
  const vista = new THREE.Group(); vista.name = 'vista'; root.add(vista);
  {
    const g = new Geo(), x0 = -80, x1 = -5.4, z0 = -68.5, z1 = -29.5, fl = -.6, top = 6;
    wallX(g, x1, z0, z1, fl, top, -1, [{ a: -52, b: -46, bot: 1.15, top: 3.4 }]);
    // window reveal through the wall
    g.quad([-5.4, 1.15, -52], [-5, 1.15, -52], [-5, 1.15, -46], [-5.4, 1.15, -46], [0, 1, 0], [.9, .9, .9]); g.quad([-5.4, 3.4, -52], [-5, 3.4, -52], [-5, 3.4, -46], [-5.4, 3.4, -46], [0, -1, 0], [.8, .8, .8]);
    g.quad([-5.4, 1.15, -52], [-5, 1.15, -52], [-5, 3.4, -52], [-5.4, 3.4, -52], [0, 0, 1], [.85, .85, .85]); g.quad([-5.4, 1.15, -46], [-5, 1.15, -46], [-5, 3.4, -46], [-5.4, 3.4, -46], [0, 0, -1], [.85, .85, .85]);
    wallX(g, x0, z0, z1, fl, top, 1); wallZ(g, z0, x0, x1, fl, top, 1); wallZ(g, z1, x0, x1, fl, top, -1);
    flat(g, x0, x1, z0, z1, fl, true, .8); flat(g, x0, x1, z0, z1, top, false, .8);
    add(g.mesh(tileM), vista);
    const col = new Geo(); col.box(-.45, .45, fl, top, -.45, .45, [.92, .92, .92], 'xXzZ');
    const cols = []; for (let x = -77.5; x < -7; x += 5) for (let z = -67.5; z < -30; z += 5) cols.push([x, z]);
    const inst = new THREE.InstancedMesh(col.build(), tileM, cols.length); geos.push(inst.geometry);
    cols.forEach(([x, z], k) => inst.setMatrixAt(k, new THREE.Matrix4().makeTranslation(x, 0, z))); inst.computeBoundingSphere(); vista.add(inst);
    const pg = new Geo(); for (let x = -75; x <= -10; x += 5) for (let z = -65; z <= -35; z += 5) pg.quad([x - .6, top - .005, z - .6], [x + .6, top - .005, z - .6], [x + .6, top - .005, z + .6], [x - .6, top - .005, z + .6], [0, -1, 0], [1, 1, 1]);
    add(new THREE.Mesh(pg.build(), panelM), vista);
    const pr = new Geo(); const lg = new Geo(); lifeguard(lg); pr.add(lg.build(), new THREE.Matrix4().makeTranslation(-21, fl - DECK + .0, -44).multiply(new THREE.Matrix4().makeRotationY(.4)), C.white);
    pr.box(-32, -30, -.02, .12, -58, -57.1, C.bed); pr.box(-32, -30, .12, .22, -58, -57.1, C.white);
    add(pr.mesh(propM), vista);
  }

  // ============================================================ passage from room 6 down to the Long Pool
  const PZ0 = -77.7, PZ1 = -76.3, PX0 = -9, PX1 = -5;
  const passFloor = x => x > -5.4 ? DECK : x < -8.4 ? HALL.deck : DECK + (x + 5.4) / (-8.4 + 5.4) * (HALL.deck - DECK);
  {
    const g = new Geo();
    flat(g, -5.4, PX1, PZ0, PZ1, DECK, true, .05);
    const nS = 4, xs = [-5.4]; for (let k = 1; k <= nS; k++) xs.push(-5.4 - k * .75);
    for (let k = 0; k < nS; k++) { const ya = DECK + (HALL.deck - DECK) * k / nS, yb = DECK + (HALL.deck - DECK) * (k + 1) / nS; g.quad([xs[k], ya, PZ0], [xs[k], yb, PZ0], [xs[k], yb, PZ1], [xs[k], ya, PZ1], [-1, 0, 0], [.8, .8, .8]); flat(g, xs[k + 1], xs[k], PZ0, PZ1, yb, true, .1); }
    flat(g, PX0, xs[nS], PZ0, PZ1, HALL.deck, true, .1);
    wallZ(g, PZ0, PX0, PX1, HALL.deck, DOOR_TOP, 1); wallZ(g, PZ1, PX0, PX1, HALL.deck, DOOR_TOP, -1);
    flat(g, PX0, PX1, PZ0, PZ1, DOOR_TOP, false, .2);
    add(g.mesh(tileM));
    solid(PX0, PX1, PZ0 - .4, PZ0); solid(PX0, PX1, PZ1, PZ1 + .4);
  }

  // ============================================================ the Long Pool hall (+ bays that appear) and the glasshouse
  const hallNear = new THREE.Group(), hallFar = new THREE.Group(); hallNear.name = 'hallNear'; hallFar.name = 'hallFar'; root.add(hallNear, hallFar);
  hallFar.matrixAutoUpdate = true;
  const bays = [];
  const HT = 7.5;
  function hallSection(g, za, zb, { basinA = null, basinB = null, eastHoles = [], deep = null } = {}) {
    // za > zb (za nearer the entrance)
    const { x0, x1, bx0, bx1, deck } = HALL;
    wallX(g, x0, zb, za, deck, HT, 1); wallX(g, x1, zb, za, deck, HT, -1, eastHoles);
    const ba = basinA ?? za, bb = basinB ?? zb; // basin extent in this section
    const hasBasin = ba > bb;
    if (hasBasin) {
      flat(g, x0, bx0 - .3, bb, ba, deck, true, .8, [1, 1, 1], [1, 0, 0, 0]); flat(g, bx1 + .3, x1, bb, ba, deck, true, .8, [1, 1, 1], [0, 1, 0, 0]);
      const cop = [.8, .86, .88];
      flat(g, bx0 - .3, bx0, bb, ba, deck, true, 0, cop); flat(g, bx1, bx1 + .3, bb, ba, deck, true, 0, cop);
      const bt = [.86, .94, .97], fy = deep ? deep.y : -1.0;
      if (deep) { // sloping floor to the deep end
        const { za: sa, zb: sb, ya, yb } = deep;
        wallX(g, bx0, bb, ba, Math.min(ya, yb), deck, 1, [], bt); wallX(g, bx1, bb, ba, Math.min(ya, yb), deck, -1, [], bt);
        g.quad([bx0, ya, sa], [bx1, ya, sa], [bx1, yb, sb], [bx0, yb, sb], [0, 1, 0], bt);
        if (sb > bb) flat(g, bx0, bx1, bb, sb, yb, true, .4, bt);
        if (sa < ba) flat(g, bx0, bx1, sa, ba, ya, true, .4, bt);
      } else { wallX(g, bx0, bb, ba, -1.0, deck, 1, [], bt); wallX(g, bx1, bb, ba, -1.0, deck, -1, [], bt); flat(g, bx0, bx1, bb, ba, fy, true, .4, bt); }
    } else flat(g, x0, x1, zb, za, deck, true, .8, [1, 1, 1], [1, 1, 0, 0]);
    // pilasters every 3.5 m
    for (let z = Math.ceil(zb / 3.5) * 3.5; z <= za - .01; z += 3.5) {
      if (z > zb + .3 && z < za - .3 && !eastHoles.some(h => z > h.a - .5 && z < h.b + .5)) g.box(x1 - .35, x1, deck, HT, z - .3, z + .3, [.9, .9, .9], 'xzZ');
      if (z > zb + .3 && z < za - .3) g.box(x0, x0 + .35, deck, HT, z - .3, z + .3, [.9, .9, .9], 'XzZ');
    }
    // a tiled cornice line where the glass roof begins
    g.box(x0, x0 + .12, HT - .25, HT, zb, za, [.75, .78, .76], 'XY'); g.box(x1 - .12, x1, HT - .25, HT, zb, za, [.75, .78, .76], 'xY');
  }
  function roof(gGlass, gBeam, x0, x1, za, zb, y, broken) {
    for (let x = x0; x < x1 - .01; x += 1.75) for (let z = zb; z < za - .01; z += 1.75) {
      const cx = x + .875, cz = z + .875;
      if (!broken(cx, cz)) gGlass.quad([x, y, z], [x + 1.75, y, z], [x + 1.75, y, z + 1.75], [x, y, z + 1.75], [0, -1, 0], [1, 1, 1]);
    }
    for (let x = x0; x <= x1 + .01; x += 1.75) gBeam.box(x - .05, x + .05, y - .14, y, zb, za, C.dark, 'xXy');
    for (let z = zb; z <= za + .01; z += 1.75) gBeam.box(x0, x1, y - .12, y, z - .04, z + .04, C.dark, 'zZy');
  }
  const brokenHall = (x, z) => (x > -21 && x < -16 && z < -88 && z > -95) || (x > -14 && x < -10 && z < -100 && z > -106);
  { // near part: entrance to the split
    const g = new Geo(), gg = new Geo(), gb = new Geo();
    hallSection(g, HALL.z1, HALL.split, { basinA: HALL.bz1, basinB: HALL.split, eastHoles: [{ a: PZ0, b: PZ1, top: DOOR_TOP }] });
    wallZ(g, HALL.z1, HALL.x0, HALL.x1, HALL.deck, HT, -1);
    // shallow-end steps
    const bt = [.86, .94, .97], { bx0, bx1, bz1, deck } = HALL;
    flat(g, bx0, bx1, bz1 - .4, bz1, -.57, true, .1, bt); wallZ(g, bz1, bx0, bx1, -.57, deck, -1, [], bt); wallZ(g, bz1 - .4, bx0, bx1, -.79, -.57, -1, [], bt);
    flat(g, bx0, bx1, bz1 - .8, bz1 - .4, -.79, true, .1, bt); wallZ(g, bz1 - .8, bx0, bx1, -1, -.79, -1, [], bt);
    const cop = [.8, .86, .88]; flat(g, bx0 - .3, bx1 + .3, bz1, bz1 + .3, deck, true, 0, cop); flat(g, HALL.x0, bx0 - .3, bz1, HALL.z1, deck, true, .8, [1, 1, 1], [1, 0, 0, 1]);
    flat(g, bx0 - .3, bx1 + .3, bz1 + .3, HALL.z1, deck, true, .8, [1, 1, 1], [0, 0, 0, 1]); flat(g, bx1 + .3, HALL.x1, bz1, HALL.z1, deck, true, .8, [1, 1, 1], [0, 1, 0, 1]);
    roof(gg, gb, HALL.x0, HALL.x1, HALL.z1, HALL.split, HT, brokenHall);
    add(g.mesh(tileM), hallNear); add(new THREE.Mesh(gg.build(), glassM), hallNear);
    // the yellow platform line and the bench at the shallow end; roots; the floating bed is separate
    const p = new Geo(), m = new THREE.Matrix4();
    p.box(-12.15, -11.9, deck + .003, deck + .006, -92, bz1 + .3, C.yellow, 'Y');
    const bx = -10.1, bz = -86.5;
    for (let s = 0; s < 4; s++) p.box(bx - .2 + s * .12, bx - .12 + s * .12, deck + .45, deck + .49, bz - .9, bz + .9, C.wood);
    for (let s = 0; s < 3; s++) p.box(bx + .25, bx + .29, deck + .55 + s * .14, deck + .65 + s * .14, bz - .9, bz + .9, C.wood);
    for (const dz of [-.75, .75]) { p.box(bx - .2, bx + .3, deck, deck + .45, bz + dz - .03, bz + dz + .03, C.dark); p.box(bx + .25, bx + .3, deck, deck + .95, bz + dz - .03, bz + dz + .03, C.dark); }
    roots(p, [[-22.9, 6.5, -75], [-21, 2, -76], [-19.8, -.2, -80], [-18, -1, -84], [-16.5, -1, -90]], .09);
    roots(p, [[-9.1, 7.2, -88], [-10, 3, -89], [-12.2, -.3, -90], [-13.5, -1, -93], [-15, -1, -96.5]], .07);
    roots(p, [[-22.9, 4, -92], [-21.6, .5, -93], [-20.3, -.3, -94.5]], .06);
    add(p.mesh(propM), hallNear); add(gb.mesh(propM), hallNear);
    solid(bx - .25, bx + .35, bz - .95, bz + .95);
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(40, 120).rotateX(Math.PI / 2), skyM); sky.position.set(-16, HT + 2.5, -110); add(sky);
  }
  function roots(g, pts, r) { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))); g.add(new THREE.TubeGeometry(c, 28, r, 6), new THREE.Matrix4(), C.root); }
  { // bays (shared geometry)
    const g = new Geo(), gg = new Geo(), gb = new Geo();
    hallSection(g, HALL.split, HALL.split - HALL.bay, { basinA: HALL.split, basinB: HALL.split - HALL.bay });
    roof(gg, gb, HALL.x0, HALL.x1, HALL.split, HALL.split - HALL.bay, HT, () => false);
    const tg = g.build(), glg = gg.build(), bg = gb.build(); geos.push(tg, glg, bg);
    for (let k = 0; k < HALL.maxBays; k++) {
      const b = new THREE.Group(); b.position.z = -HALL.bay * k; b.visible = false;
      b.add(new THREE.Mesh(tg, tileM), new THREE.Mesh(glg, glassM), new THREE.Mesh(bg, propM)); root.add(b); bays.push(b);
    }
  }
  { // far part (deep end) + glasshouse, built in base coords, moved by -extra
    const g = new Geo(), gg = new Geo(), gb = new Geo(), { bx0, bx1, bz0, deck } = HALL;
    hallSection(g, HALL.split, HALL.z0, { basinA: HALL.split, basinB: bz0, deep: { za: HALL.split, zb: -108, ya: -1.0, yb: -1.2, y: -1.2 } });
    const bt = [.86, .94, .97], cop = [.8, .86, .88];
    wallZ(g, bz0, bx0, bx1, -1.2, deck, 1, [], bt);
    flat(g, bx0 - .3, bx1 + .3, bz0 - .3, bz0, deck, true, 0, cop);
    flat(g, HALL.x0, HALL.x1, HALL.z0 + .2, bz0 - .3, deck, true, .7, [1, 1, 1], [1, 1, 1, 0]);
    flat(g, HALL.x0, bx0 - .3, bz0 - .3, bz0, deck, true, .7, [1, 1, 1], [1, 0, 0, 0]); flat(g, bx1 + .3, HALL.x1, bz0 - .3, bz0, deck, true, .7, [1, 1, 1], [0, 1, 0, 0]);
    // the partition to the glasshouse, a wide opening in it
    const OP = { a: -20, b: -12, top: 4.2 };
    wallZ(g, HALL.z0 + .2, HALL.x0, HALL.x1, deck, HT, 1, [OP]);
    wallZ(g, HALL.z0 - .2, HALL.x0, HALL.x1, GLASS.floor, HT, -1, [{ ...OP, bot: GLASS.floor }]);
    g.quad([OP.a, deck, HALL.z0 - .2], [OP.a, OP.top, HALL.z0 - .2], [OP.a, OP.top, HALL.z0 + .2], [OP.a, deck, HALL.z0 + .2], [1, 0, 0], [.85, .85, .85]);
    g.quad([OP.b, deck, HALL.z0 - .2], [OP.b, OP.top, HALL.z0 - .2], [OP.b, OP.top, HALL.z0 + .2], [OP.b, deck, HALL.z0 + .2], [-1, 0, 0], [.85, .85, .85]);
    g.quad([OP.a, OP.top, HALL.z0 - .2], [OP.b, OP.top, HALL.z0 - .2], [OP.b, OP.top, HALL.z0 + .2], [OP.a, OP.top, HALL.z0 + .2], [0, -1, 0], [.8, .8, .8]);
    // step up from the flooded deck to the glasshouse floor
    g.quad([OP.a, deck, HALL.z0 - .2], [OP.b, deck, HALL.z0 - .2], [OP.b, GLASS.floor, HALL.z0 - .2], [OP.a, GLASS.floor, HALL.z0 - .2], [0, 0, 1], [.8, .8, .8]);
    flat(g, OP.a, OP.b, HALL.z0 - .2, HALL.z0 + .2, deck, true, .05);
    roof(gg, gb, HALL.x0, HALL.x1, HALL.split, HALL.z0, HT, brokenHall);
    // glasshouse: tile to 2.6 m, then glass to the roof
    const GX0 = HALL.x0, GX1 = HALL.x1, gz0 = GLASS.z0, gz1 = HALL.z0 - .2, gf = GLASS.floor, GT = 8, TW = 2.6;
    const LD = { a: -124.8, b: -123.2, top: 2.4 };
    wallX(g, GX0, gz0, gz1, gf, TW, 1, [LD]); wallX(g, GX1, gz0, gz1, gf, TW, -1); wallZ(g, gz0, GX0, GX1, gf, TW, 1);
    flat(g, GX0, GX1, gz0, gz1, gf, true, .7);
    const glassWall = new Geo();
    glassWall.quad([GX0, TW, gz0], [GX0, GT, gz0], [GX0, GT, gz1], [GX0, TW, gz1], [1, 0, 0], [1, 1, 1]); glassWall.quad([GX1, TW, gz0], [GX1, GT, gz0], [GX1, GT, gz1], [GX1, TW, gz1], [-1, 0, 0], [1, 1, 1]); glassWall.quad([GX0, TW, gz0], [GX1, TW, gz0], [GX1, GT, gz0], [GX0, GT, gz0], [0, 0, 1], [1, 1, 1]);
    for (let z = gz0; z <= gz1 + .01; z += 1.75) { gb.box(GX0, GX0 + .08, TW, GT, z - .04, z + .04, C.dark); gb.box(GX1 - .08, GX1, TW, GT, z - .04, z + .04, C.dark); }
    for (let x = GX0; x <= GX1 + .01; x += 1.75) gb.box(x - .04, x + .04, TW, GT, gz0, gz0 + .08, C.dark);
    for (const y of [TW + .02, 5.3]) { gb.box(GX0, GX0 + .1, y, y + .08, gz0, gz1, C.dark); gb.box(GX1 - .1, GX1, y, y + .08, gz0, gz1, C.dark); gb.box(GX0, GX1, y, y + .08, gz0, gz0 + .1, C.dark); }
    const brokenGlass = (x, z) => ((Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1 + 1) % 1 < .62;
    roof(gg, gb, GX0, GX1, gz1, gz0, GT, brokenGlass);
    add(g.mesh(tileM), hallFar); add(new THREE.Mesh(gg.build(), glassM), hallFar); add(new THREE.Mesh(glassWall.build(), glassM), hallFar);
    // props in the deep end and glasshouse
    const p = new Geo(), m = new THREE.Matrix4();
    // the hatch, in the deep end wall, under the water
    p.box(-16.45, -15.55, -1.15, -.5, bz0 - .02, bz0 + .03, C.metal, 'Zxy'); p.box(-16.5, -15.5, -1.18, -.47, bz0, bz0 + .015, C.dark, 'Z');
    p.add(new THREE.TorusGeometry(.17, .025, 6, 18), m.makeTranslation(-16, -.82, bz0 + .07), C.metal); p.add(new THREE.CylinderGeometry(.03, .03, .08, 8).rotateX(Math.PI / 2), m.makeTranslation(-16, -.82, bz0 + .05), C.metal);
    // ticket barrier in the deep end
    for (const x of [-17.3, -14.7]) { p.box(x - .18, x + .18, -1.2, -.15, -109.4, -108.6, C.metal); p.box(x - .19, x + .19, -.15, -.1, -109.45, -108.55, C.dark); }
    for (const [x, d] of [[-17.12, 1], [-14.88, -1]]) p.add(new THREE.CylinderGeometry(.025, .025, .55, 6).rotateZ(Math.PI / 2), m.makeTranslation(x + d * .28, -.35, -109), C.chrome);
    // roots into the deep end
    roots(p, [[-22.9, 6.8, -100], [-21.5, 2.5, -103], [-19.8, -.3, -106], [-18, -1.2, -110], [-16.8, -1.2, -112.8]], .1);
    roots(p, [[-9.1, 6, -110], [-10.5, 1.5, -111], [-12.3, -.3, -112], [-14, -1.1, -112.9]], .08);
    roots(p, [[-13, -1.2, -100], [-14.5, -1.2, -104], [-15.8, -1.15, -108]], .05);
    // glasshouse beds: soil, dark leaves, white flowers; the plane tree from the drain
    const beds = [[-12.6, -9.2, -130.7, -119.5], [-22.7, -19.5, -130.7, -126], [-19, -13, -130.7, -129.2]];
    for (const [a, b, c, d] of beds) p.box(a, b, gf, gf + .35, c, d, C.soil, 'Y xXzZ');
    const TX = -16, TZ = -125.5;
    p.add(new THREE.CylinderGeometry(.6, .6, .02, 18), m.makeTranslation(TX, gf + .005, TZ), C.dark);
    p.add(new THREE.CylinderGeometry(.24, .4, 9, 14), m.makeTranslation(TX, gf + 4.5, TZ), [.33, .31, .25]);
    for (const [dx, dy, dz, len] of [[1, 3.2, .4, 3], [-.8, 4.6, -.6, 3.4], [.3, 6, 1, 3], [-.5, 7.2, -.2, 2.6]]) {
      const dir = new THREE.Vector3(dx, .8, dz).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      p.add(new THREE.CylinderGeometry(.07, .14, len, 7), new THREE.Matrix4().compose(new THREE.Vector3(TX + dir.x * len / 2, gf + dy + dir.y * len / 2, TZ + dir.z * len / 2), q, new THREE.Vector3(1, 1, 1)), [.36, .34, .27]);
    }
    add(p.mesh(propM), hallFar); add(gb.mesh(propM), hallFar);
    // foliage and flowers (instanced)
    const leafTex = canvasTex(128, 64, c => { const g = c.createLinearGradient(0, 0, 128, 0); g.addColorStop(0, '#1d3a22'); g.addColorStop(1, '#3f6b40'); c.fillStyle = g; c.beginPath(); c.moveTo(2, 32); c.quadraticCurveTo(50, -6, 126, 32); c.quadraticCurveTo(50, 70, 2, 32); c.fill(); c.strokeStyle = 'rgba(160,190,140,.55)'; c.lineWidth = 2; c.beginPath(); c.moveTo(4, 32); c.lineTo(122, 32); c.stroke(); for (let k = 1; k < 6; k++) { c.beginPath(); c.moveTo(k * 20, 32); c.lineTo(k * 20 + 12, 32 - 12 + (k % 2) * 24); c.stroke(); } });
    const flowerTex = canvasTex(64, 64, c => { c.fillStyle = '#f4f3ea'; for (let k = 0; k < 6; k++) { c.save(); c.translate(32, 32); c.rotate(k * Math.PI / 3); c.beginPath(); c.ellipse(0, -15, 7, 15, 0, 0, 7); c.fill(); c.restore(); } c.fillStyle = '#d9cf9a'; c.beginPath(); c.arc(32, 32, 5, 0, 7); c.fill(); });
    const leafG = new THREE.PlaneGeometry(.75, .38); leafG.translate(.34, 0, 0); geos.push(leafG);
    S_door.texs = [leafTex, flowerTex];
    const leafM = new THREE.MeshLambertMaterial({ map: leafTex, alphaTest: .5, side: THREE.DoubleSide }); mats.push(leafM);
    const flowerG = new THREE.PlaneGeometry(.22, .22); { const g2 = flowerG.clone().rotateY(Math.PI / 2); const m2 = new THREE.PlaneGeometry(.22, .22).rotateX(-Math.PI / 2); flowerG.copy(mergeSimple([flowerG, g2, m2])); g2.dispose(); m2.dispose(); } geos.push(flowerG);
    const flowerM = new THREE.MeshBasicMaterial({ map: flowerTex, alphaTest: .5, side: THREE.DoubleSide, fog: true, color: 0xe8ebe2 }); mats.push(flowerM);
    const warm = new THREE.PointLight(0xffb878, 7, 9, 1.4); warm.position.set(-11.6, 1.7, -125); hallFar.add(warm); S_door.warm = warm;
    const nL = Math.round(520 * quality), nF = Math.round(380 * quality), canopy = Math.round(160 * quality);
    const leaves = new THREE.InstancedMesh(leafG, leafM, nL + canopy), flowers = new THREE.InstancedMesh(flowerG, flowerM, nF);
    const tmp = new THREE.Object3D(); let li = 0, fi = 0;
    const pick = () => beds[(R() * beds.length) | 0];
    for (let k = 0; k < nL; k++) { const [a, b, c, d] = pick(); tmp.position.set(a + R() * (b - a), gf + .35 + R() * 1.1, c + R() * (d - c)); tmp.rotation.set(R() * 1.2 - .6, R() * 6.3, R() * 1.4 - .2); const s = .7 + R() * 1.1; tmp.scale.set(s, s, s); tmp.updateMatrix(); leaves.setMatrixAt(li++, tmp.matrix); }
    for (let k = 0; k < canopy; k++) { const a = R() * 6.3, r = .5 + R() * 3.2; tmp.position.set(TX + Math.cos(a) * r, 6.5 + R() * 4, TZ + Math.sin(a) * r); tmp.rotation.set(R() * 3, R() * 6.3, R() * 3); const s = 1.2 + R(); tmp.scale.set(s, s, s); tmp.updateMatrix(); leaves.setMatrixAt(li++, tmp.matrix); }
    for (let k = 0; k < nF; k++) { const [a, b, c, d] = pick(); tmp.position.set(a + R() * (b - a), gf + .45 + R() * 1.0, c + R() * (d - c)); tmp.rotation.set(0, R() * 6, 0); const s = .6 + R() * .9; tmp.scale.set(s, s * .7, s); tmp.updateMatrix(); flowers.setMatrixAt(fi++, tmp.matrix); }
    leaves.computeBoundingSphere(); flowers.computeBoundingSphere(); hallFar.add(leaves, flowers);
    // the loading door: frosted glass, a figure behind it
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256; const cx = cv.getContext('2d');
    const gr = cx.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#c9d0cc'); gr.addColorStop(1, '#8e9893'); cx.fillStyle = gr; cx.fillRect(0, 0, 128, 256);
    cx.filter = 'blur(7px)'; cx.fillStyle = 'rgba(20,24,22,.85)'; cx.beginPath(); cx.ellipse(64, 70, 17, 21, 0, 0, 7); cx.fill(); cx.beginPath(); cx.moveTo(30, 256); cx.lineTo(36, 110); cx.quadraticCurveTo(64, 92, 92, 110); cx.lineTo(98, 256); cx.fill(); cx.filter = 'none';
    cx.strokeStyle = '#3a403d'; cx.lineWidth = 8; cx.strokeRect(4, 4, 120, 248); cx.beginPath(); cx.moveTo(4, 128); cx.lineTo(124, 128); cx.stroke();
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const doorM = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, uSil: { value: 1 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: 'uniform sampler2D map; uniform float uSil; varying vec2 vUv; void main(){ vec4 c = texture2D(map, vUv); vec3 base = mix(vec3(.62,.67,.65), vec3(.5,.55,.53), 1. - vUv.y); vec3 col = mix(base, c.rgb, uSil); if (min(vUv.x, 1. - vUv.x) < .03 || abs(vUv.y - .5) < .015) col = vec3(.2,.23,.22); gl_FragColor = vec4(col, 1.); }' });
    mats.push(doorM); S_door.mat = doorM; S_door.tex = tex;
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.5), doorM); door.rotation.y = Math.PI / 2; door.position.set(GX0 + .02, gf + 1.25, (LD.a + LD.b) / 2); add(door, hallFar);
    // far solids (shift with extra)
    const F = { far: true };
    solid(HALL.x0, OP.a, HALL.z0 - .2, HALL.z0 + .2, F); solid(OP.b, HALL.x1, HALL.z0 - .2, HALL.z0 + .2, F);
    solid(GX0, GX1, gz0 - .4, gz0, F); solid(TX - .45, TX + .45, TZ - .45, TZ + .45, F);
    for (const x of [-17.3, -14.7]) solid(x - .2, x + .2, -109.45, -108.55, F);
  }
  // long hall side walls (cover the stretch)
  solid(HALL.x0 - .4, HALL.x0, GLASS.z0 - 20, HALL.z1); solid(HALL.x1, HALL.x1 + .4, GLASS.z0 - 20, PZ0); solid(HALL.x1, HALL.x1 + .4, PZ1, HALL.z1); solid(HALL.x0, HALL.x1, HALL.z1, HALL.z1 + .4);

  // the floating hospital bed
  const bed = new THREE.Group(); { const p = new Geo(); p.box(-.48, .48, -.06, .1, -1, 1, C.bed); p.box(-.45, .45, .1, .26, -.95, .95, C.white); p.box(-.5, .5, .1, .75, -1.02, -.98, C.chrome, 'zZxXY'); p.box(-.5, .5, .1, .55, .98, 1.02, C.chrome, 'zZxXY'); p.box(-.3, .3, .26, .36, -.85, -.5, C.white); bed.add(p.mesh(propM)); geos.push(bed.children[0].geometry); bed.position.set(-16.6, 0, -91); hallNear.add(bed); solid(-17.2, -16, -92.1, -89.9); }

  // ============================================================ water: one surface everywhere, at the one level
  const water = new THREE.Group(); root.add(water);
  {
    const g = new Geo(), q = (x0, x1, z0, z1) => g.quad([x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1], [0, 1, 0], [1, 1, 1]);
    q(-5, 5, -126, -.2); q(5.4, 12, -39, -31); q(-80, -5.4, -68.5, -29.5); q(-9, -5, PZ0, PZ1); q(HALL.x0, HALL.x1, GLASS.z0 - HALL.bay * HALL.maxBays, HALL.z1);
    const w = new THREE.Mesh(g.build(), waterM); geos.push(w.geometry); w.renderOrder = 2; water.add(w);
  }
  // ============================================================ rain (hall's broken panes + the glasshouse)
  const rains = [];
  function rain(parent, x0, x1, z0, z1, n, top) {
    const pos = new Float32Array(n * 6), end = new Float32Array(n * 2), seed = new Float32Array(n * 2);
    for (let k = 0; k < n; k++) { const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0), s = R(); pos.set([x, 0, z, x, 0, z], k * 6); end[k * 2] = 0; end[k * 2 + 1] = 1; seed[k * 2] = seed[k * 2 + 1] = s; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const m = rainMaterial(U); Object.assign(m.uniforms, { uLevel: U.uLevel, uTime: U.uTime, uExtra: U.uExtra }); m.uniforms.uTop.value = top; mats.push(m); geos.push(g);
    const ls = new THREE.LineSegments(g, m); ls.frustumCulled = false; parent.add(ls); rains.push(ls);
  }
  const shaftTex = canvasTex(32, 128, c => { const g = c.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 32, 128); const h = c.createLinearGradient(0, 0, 32, 0); h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(.5, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)'); c.globalCompositeOperation = 'destination-out'; c.fillStyle = h; c.fillRect(0, 0, 32, 128); });
  const shaftM = new THREE.MeshBasicMaterial({ map: shaftTex, color: 0xb9c9c4, transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true }); mats.push(shaftM);
  function shafts(parent, x0, x1, z0, z1) { const w = Math.hypot(x1 - x0, z1 - z0), g = new THREE.PlaneGeometry(w, HT + .3); geos.push(g); for (const r of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) { const m = new THREE.Mesh(g, shaftM); m.position.set((x0 + x1) / 2, (HT + .3) / 2 - .4, (z0 + z1) / 2); m.rotation.y = r; m.scale.x = r === 0 ? (x1 - x0) / w : r === Math.PI / 2 ? (z1 - z0) / w : .7; parent.add(m); } }
  shafts(hallNear, -21, -16, -95, -88); shafts(hallFar, -14, -10, -106, -100);
  rain(hallNear, -21, -16, -95, -88, Math.round(260 * quality), HT + 1.5);
  rain(hallFar, -14, -10, -106, -100, Math.round(200 * quality), HT + 1.5);
  rain(hallFar, HALL.x0 + .3, HALL.x1 - .3, GLASS.z0 + .3, HALL.z0 - .4, Math.round(900 * quality), 9.5);

  // ============================================================ Inkwell's ink (arrows, drawn by a child)
  const inkTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const c = cv.getContext('2d');
    c.strokeStyle = '#1b1f4a'; c.lineWidth = 9; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(18, 70); c.bezierCurveTo(70, 58, 120, 80, 200, 62); c.stroke();
    c.beginPath(); c.moveTo(172, 34); c.lineTo(212, 62); c.lineTo(170, 94); c.stroke();
    c.lineWidth = 5; c.beginPath(); c.arc(40, 30, 13, 0, 7); c.stroke(); for (let k = 0; k < 5; k++) { c.beginPath(); c.moveTo(30 + k * 5, 42); c.quadraticCurveTo(26 + k * 6, 54, 32 + k * 4, 60); c.stroke(); }
    c.fillStyle = '#1b1f4a'; c.beginPath(); c.arc(40, 29, 4, 0, 7); c.fill();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const inkM = new THREE.MeshBasicMaterial({ map: inkTex, transparent: true, opacity: .08, depthWrite: false, fog: true }); mats.push(inkM);
  const inkGroup = new THREE.Group(); inkGroup.visible = false; root.add(inkGroup);
  { // room 6: arrow on the south wall pointing west to the door; another beside the door; one in room 5
    const a = new THREE.Mesh(new THREE.PlaneGeometry(1.2, .6), inkM); a.position.set(-2.2, 1.3, -70 - L + .21); a.scale.x = -1; inkGroup.add(a);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(.9, .45), inkM); b.rotation.y = Math.PI / 2; b.position.set(-4.99, 1.1, -75.6); b.scale.x = -1; inkGroup.add(b);
    const c = new THREE.Mesh(new THREE.PlaneGeometry(1, .5), inkM); c.rotation.y = -Math.PI / 2; c.position.set(4.99, 1.2, -62); c.scale.x = -1; inkGroup.add(c);
    geos.push(a.geometry, b.geometry, c.geometry);
  }

  // ============================================================ the Fish (placeholder: a long darkness under the water)
  const fishGroup = new THREE.Group(); fishGroup.name = 'fish'; root.add(fishGroup);
  const fishM = new THREE.MeshBasicMaterial({ color: 0x050c0b, transparent: true, opacity: 0, depthWrite: false, fog: true }); mats.push(fishM);
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xc9d4c2, transparent: true, opacity: 0, depthWrite: false, fog: true }); mats.push(eyeM);
  let fishBody;
  {
    const body = new THREE.SphereGeometry(1, 18, 10); body.scale(.8, .3, 2.6);
    const tail = new THREE.ConeGeometry(.55, 1.1, 4); tail.rotateX(-Math.PI / 2); tail.scale(1, .25, 1); tail.translate(0, 0, 2.6);
    fishBody = new THREE.Group(); fishBody.add(new THREE.Mesh(body, fishM), new THREE.Mesh(tail, fishM)); geos.push(body, tail);
    const eyeG = new THREE.SphereGeometry(.07, 8, 6); geos.push(eyeG);
    for (const x of [-.42, .42]) { const e = new THREE.Mesh(eyeG, eyeM); e.position.set(x, .08, -1.55); fishBody.add(e); }
    fishGroup.add(fishBody);
  }

  // ============================================================ lights + fog
  const hemi = new THREE.HemisphereLight(0xf4fffa, 0xaac3b9, 1.55), sun = new THREE.DirectionalLight(0xffffff, .55); sun.position.set(.3, 1, .2);
  root.add(hemi, sun);
  const prevFog = scene.fog, prevBg = scene.background;
  scene.fog = new THREE.FogExp2(0xd3e2db, .042); scene.background = new THREE.Color(0xd3e2db);

  // drip droplets
  const dropM = new THREE.MeshBasicMaterial({ color: 0xdff2ec, transparent: true, opacity: .8, fog: true }); mats.push(dropM);
  const dropG = new THREE.SphereGeometry(.012, 5, 4); dropG.scale(1, 3.2, 1); geos.push(dropG);
  const drops = []; for (let k = 0; k < 4; k++) { const d = new THREE.Mesh(dropG, dropM); d.visible = false; root.add(d); drops.push({ m: d, on: false, y: 0, v: 0, x: 0, z: 0 }); }

  // ============================================================ state
  const S = { surge: 0, t: 0, loops: 0, inkOpen: false, inkUnlocked: false, stairPlugged: false, extra: 0, levelBase: 0, level: 0, flick: 0, nextDrip: 2, nextGlimpse: 25, moved: 0, lastRip: 0, region: 'stair', bays: 0 };
  const events = [];
  const rip = waterM.uniforms.uRip.value; let ripK = 0;
  function ripple(x, z, s = 1) { rip[ripK].set(x, z, S.t, s); ripK = (ripK + 1) % rip.length; }

  // ------------------------------------------------------------ queries
  function regionOf(x, z) {
    if (x > -5.05 && x < 5.05 && z < .05 && z > -126.5) return 'corridor';
    if (x > -3.75 && x < -2.25 && z >= .05 && z < 10.5) return 'stair';
    if (x >= 5.05 && x < 12.5 && z > -39.5 && z < -30.5) return 'learner';
    if (x <= -5.05 && x > -9 && z > -78.5 && z < -75.5) return 'passage';
    if (x <= -8.6 && x > -23.6 && z <= -72.6 && z > -117 - S.extra) return 'hall';
    if (x <= -8.6 && x > -23.6 && z <= -117 - S.extra && z > -132 - S.extra) return 'glass';
    if (x <= -5.05 && x > -80 && z > -68.5 && z < -29.5) return 'vista';
    return 'none';
  }
  const hallZ = z => z < HALL.split - S.extra ? z + S.extra : z < HALL.split ? HALL.split - 1 : z; // canonical hall z
  function floorAt(x, z) {
    const r = regionOf(x, z);
    if (r === 'stair') return z < SZ_A ? DECK : z > SZ_B ? S_TOP : DECK + (z - SZ_A) / (SZ_B - SZ_A) * (S_TOP - DECK);
    if (r === 'corridor') {
      const zT = Math.ceil(z / L) * L; const lz = z - zT; // (-14, 0]
      if (Math.abs(x) < 2.5 && lz < -3 && lz > -11) return lz > -3.4 ? -.22 : lz > -3.8 ? -.58 : BF;
      return DECK;
    }
    if (r === 'learner') return x > LEARN.px0 && x < LEARN.px1 && z > LEARN.pz0 && z < LEARN.pz1 ? LEARN.pf : DECK;
    if (r === 'passage') return passFloor(x);
    if (r === 'hall') {
      const zc = hallZ(z);
      if (x > HALL.bx0 && x < HALL.bx1 && zc < HALL.bz1 && zc > HALL.bz0) { if (zc > HALL.bz1 - .4) return -.57; if (zc > HALL.bz1 - .8) return -.79; if (zc > HALL.split) return -1; return zc > -108 ? -1 - (HALL.split - zc) / (HALL.split + 108) * .2 : -1.2; }
      return HALL.deck;
    }
    if (r === 'glass') return GLASS.floor;
    if (r === 'vista') return -.6;
    return DECK;
  }
  const depthAt = (x, z) => Math.max(0, S.level - floorAt(x, z));
  function collide(x, z, r) {
    for (let it = 0; it < 2; it++) for (const s of solids) {
      if (!s.on) continue;
      const dz = s.far ? -S.extra : 0, x0 = s.x0, x1 = s.x1, z0 = s.z0 + dz, z1 = s.z1 + dz;
      if (x < x0 - r || x > x1 + r || z < z0 - r || z > z1 + r) continue;
      const cx = Math.max(x0, Math.min(x, x1)), cz = Math.max(z0, Math.min(z, z1));
      let dx = x - cx, dzz = z - cz; const d = Math.hypot(dx, dzz);
      if (d >= r) continue;
      if (d > 1e-6) { x = cx + dx / d * r; z = cz + dzz / d * r; }
      else { // centre inside the rect: push out the shortest way
        const l = x - x0, rr = x1 - x, n = z - z0, f = z1 - z, m = Math.min(l, rr, n, f);
        if (m === l) x = x0 - r; else if (m === rr) x = x1 + r; else if (m === n) z = z0 - r; else z = z1 + r;
      }
    }
    return { x, z };
  }

  // ------------------------------------------------------------ places (live objects)
  const P = (x, z, o = {}) => ({ x, z, y: 0, r: 1.5, here: true, ...o });
  const places = {
    stair: P(-3, 9.6, { r: 1 }), poolstair: P(-3, 9.6, { r: 1 }), corridor: P(0, -7), antechamber: P(-3, .8),
    loopend: P(0, -77), inkdoor: P(-4.6, -77, { r: 1.2 }), learner: P(8.7, -35), window: P(-4.2, -49),
    pool: P(-12, -80, { r: 3 }), bench: P(-10.6, -86.5, { r: 1 }), hale5: P(-16, -87.5, { r: 1 }), bed: P(-16.6, -91),
    hatch: P(-16, -112.4, { r: 1.4, far: true }), crawlspace: P(-16, -113.2, { far: true }), barrier: P(-16, -109, { far: true }),
    glasshouse: P(-16, -122, { far: true, r: 4 }), plants: P(-11.4, -125, { far: true, r: 2.5 }), tree: P(-16, -125.5, { far: true }),
    loading: P(-22.4, -124, { far: true }), door: P(-22.3, -124, { far: true, r: 1.2 }),
  };
  const base = {}; for (const [k, p] of Object.entries(places)) base[k] = p.z;
  function syncPlaces() { for (const [k, p] of Object.entries(places)) { if (p.far) p.z = base[k] - S.extra; p.y = floorAt(p.x, p.z); } }
  syncPlaces();

  // ------------------------------------------------------------ the Fish controller
  const fish = {
    x: -16, z: -100, heading: 0, sink: 1.55, pitch: 0, model: null, strength: 0, vis: 0, mode: 'hunt', near01: 0, hush: 0, auto: true, _p: 0, ang: R() * 6.28, cool: 0, passes: 0, custom: null,
    glimpse: null, held: null,
    get progress() { return this._p; }, set progress(v) { this._p = Math.max(0, Math.min(1, v)); this.auto = false; },
    attach(obj) {
      if (this.custom) fishGroup.remove(this.custom);
      this.model = obj && obj.group && obj.setMode ? obj : null; if (this.model) obj = this.model.group;
      this.custom = obj; fishBody.visible = !obj; if (obj) fishGroup.add(obj);
      if (this.model) this.model.setMode('shadow');
    },
    breach() { if (!B.done && !B.on) B.force = true; },
    get breaching() { return B.on; },
    hold(x, z) { this.held = x === undefined || x === null ? null : { x, z }; },
  };
  // ------------------------------------------------------------ the breach: once, in the Long Pool, right in front of you
  const B = { on: false, done: !breach, force: false, t: 0, x: 0, z: 0, dir: 0, splashed: false };
  const sprayN = 90, sprayPos = new Float32Array(sprayN * 3), sprayVel = new Float32Array(sprayN * 3);
  const sprayG = new THREE.BufferGeometry(); sprayG.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3)); geos.push(sprayG);
  const sprayTex = canvasTex(32, 32, c => { const g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.5, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 32, 32); }); S_door.texs2 = sprayTex;
  const sprayM = new THREE.PointsMaterial({ map: sprayTex, color: 0xcfdcd6, size: .11, transparent: true, opacity: 0, depthWrite: false, fog: true }); mats.push(sprayM);
  const spray = new THREE.Points(sprayG, sprayM); spray.frustumCulled = false; root.add(spray); let sprayT = 0;
  function burst(x, z, power) {
    for (let k = 0; k < sprayN; k++) { const a = R() * 6.28, r = R() * .9; sprayPos.set([x + Math.cos(a) * r, S.level, z + Math.sin(a) * r], k * 3); sprayVel.set([Math.cos(a) * (1 + R() * 2.5), (2.5 + R() * 4) * power, Math.sin(a) * (1 + R() * 2.5)], k * 3); }
    sprayG.attributes.position.needsUpdate = true; sprayM.opacity = .85; sprayT = 2.2;
    for (let k = 0; k < 6; k++) { const a = k * 1.05; ripple(x + Math.cos(a) * .6 * (k % 2), z + Math.sin(a) * .6 * (k % 2), 2.5); }
  }
  function updateSpray(dt) {
    if (sprayT <= 0) return; sprayT -= dt;
    for (let k = 0; k < sprayN; k++) { const i = k * 3; sprayVel[i + 1] -= 9.8 * dt; sprayPos[i] += sprayVel[i] * dt; sprayPos[i + 1] = Math.max(S.level, sprayPos[i + 1] + sprayVel[i + 1] * dt); sprayPos[i + 2] += sprayVel[i + 2] * dt; }
    sprayG.attributes.position.needsUpdate = true; sprayM.opacity = Math.max(0, Math.min(.85, sprayT * .6));
  }
  function inBasin(x, z) { const zc = hallZ(z); return x > HALL.bx0 + 1 && x < HALL.bx1 - 1 && zc < HALL.bz1 - 2 && zc > HALL.bz0 + 1.5; }
  function tryBreach(pl, cam) {
    if (B.done || B.on || S.region !== 'hall') return;
    if (!B.force && fish._p < .45) return;
    const yaw = pl.yaw ?? 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    for (const d of [7, 8.5, 6, 10, 5]) {
      const x = pl.x + fx * d, z = pl.z + fz * d;
      if (!inBasin(x, z)) continue;
      if (cam && !frustum.containsPoint(v3.set(x, S.level + 1, z))) continue;
      const dir = yaw + (R() < .5 ? 1 : -1) * Math.PI / 2;  // it crosses your view; start it to one side so the peak is dead ahead
      Object.assign(B, { on: true, t: 0, x: x - Math.sin(dir) * 1.5, z: z - Math.cos(dir) * 1.5, dir, splashed: false, rose: false, force: false });
      fish.x = B.x; fish.z = B.z; fish.heading = B.dir; fish.vis = 1;
      if (fish.model) fish.model.setMode('rise');
      events.push({ type: 'breach-warn', x, z }); S.flick = Math.max(S.flick, .3);
      return;
    }
  }
  // 0-.5 s the water bulges; .5-1.4 it rises, nose up, higher than you; 1.4-2.1 it tips and falls; splash; 2.1-3.6 gone under
  const ease = t => t * t * (3 - 2 * t);
  function updateBreach(dt, pl) {
    B.t += dt; const t = B.t;
    const mv = Math.min(1, t / 3) * 3.2; fish.x = B.x + Math.sin(B.dir) * mv; fish.z = B.z + Math.cos(B.dir) * mv; fish.heading = B.dir;
    if (t < .5) { fish.sink = 1.55 - ease(t / .5) * .5; fish.pitch = 0; }
    else if (t < 1.4) { const u = ease((t - .5) / .9); fish.sink = 1.05 - u * 2.9; fish.pitch = u * 1.05; if (!B.rose) { B.rose = true; events.push({ type: 'breach', x: fish.x, z: fish.z }); burst(fish.x, fish.z, .7); } }
    else if (t < 2.1) { const u = ease((t - 1.4) / .7); fish.sink = -1.85 + u * 3.6; fish.pitch = 1.05 - u * 2.0; if (!B.splashed && t > 1.85) { B.splashed = true; burst(fish.x, fish.z, 1.25); events.push({ type: 'splash', x: fish.x, z: fish.z, shake: .9 }); S.flick = Math.max(S.flick, .7); S.surge = 2.5; } }
    else { const u = Math.min(1, (t - 2.1) / 1.5); fish.sink = 1.75 - u * .2; fish.pitch = -.95 * (1 - u); fish.vis = 1 - u * .3; }
    if (t > 3.6) { B.on = false; B.done = true; fish.sink = 1.55; fish.pitch = 0; fish.cool = 12; fish.hush = 1; events.push({ type: 'hush', s: 5, x: fish.x, z: fish.z }); if (fish.model) fish.model.setMode('shadow'); }
    fish.near01 = Math.max(fish.near01, .85);
  }
  function inHallWater(x, z) { return x > HALL.x0 + .6 && x < HALL.x1 - .6 && z < HALL.z1 - .6 && z > HALL.z0 - S.extra + .6; }
  function updateFish(dt, pl, speed) {
    const reg = S.region, U4 = U.uFish.value;
    fish.hush = Math.max(0, fish.hush - dt / 4); fish.cool -= dt;
    if (B.on) updateBreach(dt, pl);
    else if (fish.held) { fish.x += (fish.held.x - fish.x) * dt; fish.z += (fish.held.z - fish.z) * dt; fish.vis += (1 - fish.vis) * dt; }
    else if (reg === 'hall' || reg === 'glass' || reg === 'passage') {
      fish.glimpse = null;
      if (fish.auto && reg !== 'passage') fish._p = Math.min(1, fish._p + dt * (depthAt(pl.x, pl.z) > .3 ? .0016 + speed * .0022 : .0006));
      const p = fish._p, Rr = 15 * Math.pow(1 - p, .9) + (fish.hush > 0 ? 0 : 0), retreat = fish.cool > 0 ? 6 : 0;
      fish.ang += dt * (.08 + .05 * Math.sin(S.t * .13));
      let tx = pl.x + Math.sin(fish.ang) * (Rr + retreat), tz = pl.z + Math.cos(fish.ang) * (Rr + retreat);
      tx = Math.max(HALL.x0 + 1, Math.min(HALL.x1 - 1, tx)); tz = Math.max(HALL.z0 - S.extra + 1, Math.min(HALL.z1 - 1.5, tz));
      const vx = tx - fish.x, vz = tz - fish.z, d = Math.hypot(vx, vz), sp = Math.min(d, (.9 + p * 1.6) * dt);
      if (d > .01) { fish.x += vx / d * sp; fish.z += vz / d * sp; const h = Math.atan2(vx, vz); fish.heading += Math.atan2(Math.sin(h - fish.heading), Math.cos(h - fish.heading)) * Math.min(1, dt * 1.5); }
      const want = Math.min(1, p * 3.2) * (inHallWater(fish.x, fish.z) ? 1 : 0);
      fish.vis += (want - fish.vis) * Math.min(1, dt * .8);
      const dist = Math.hypot(fish.x - pl.x, fish.z - pl.z);
      fish.near01 = Math.max(0, 1 - dist / 12) * fish.vis;
      // it passes under you: everything goes quiet. Hold still.
      if (dist < 2.4 && fish.vis > .35 && fish.cool <= 0) { fish.hush = 1; fish.cool = 9; fish.passes++; events.push({ type: 'hush', s: 4, x: fish.x, z: fish.z }); }
      if (fish.hush > .05 && speed > .35) { if (fish.auto) fish._p = Math.min(1, fish._p + dt * .05); if (!fish.stirred) { fish.stirred = true; events.push({ type: 'stirred' }); } } else if (fish.hush <= .05) fish.stirred = false;
    } else if (reg === 'corridor' && S.loops >= 1) {
      // glimpses: a shadow crossing a basin you're looking at, sliding under the end wall
      if (!fish.glimpse && S.t > S.nextGlimpse) {
        const i = Math.max(1, Math.min(6, Math.ceil(-pl.z / L))), zT = -(i - 1) * L;
        const cand = [[0, zT - 7]], camDir = new THREE.Vector3(); pl.camera && pl.camera.getWorldDirection(camDir);
        const [bx, bz] = cand[0], dx = bx - pl.x, dz = bz - pl.z, dd = Math.hypot(dx, dz);
        if (dd > 3 && dd < 13 && (!pl.camera || (dx * camDir.x + dz * camDir.z) / dd > .55)) {
          const dir = R() < .5 ? 1 : -1, x = (R() - .5) * 2.4;
          fish.glimpse = { x0: x, z0: zT - 7 - dir * 7, x1: -x * .5, z1: zT - 7 + dir * 7.5, t: 0, dur: 4.5 + R() * 2 };
          events.push({ type: 'glimpse', x: bx, z: bz });
        }
        S.nextGlimpse = S.t + (fish.glimpse ? 30 + R() * 30 : 2);
      }
      if (fish.glimpse) {
        const gl = fish.glimpse; gl.t += dt; const u = Math.min(1, gl.t / gl.dur);
        fish.x = gl.x0 + (gl.x1 - gl.x0) * u; fish.z = gl.z0 + (gl.z1 - gl.z0) * u; fish.heading = Math.atan2(gl.x1 - gl.x0, gl.z1 - gl.z0);
        fish.vis = Math.sin(u * Math.PI) * .8; if (u >= 1) { fish.glimpse = null; fish.vis = 0; }
      } else fish.vis = Math.max(0, fish.vis - dt);
      fish.near01 = 0;
    } else { fish.vis = Math.max(0, fish.vis - dt); fish.near01 = 0; }
    U4.set(fish.x, fish.z, fish.heading, fish.vis);
    // the body itself, only where the water is deep enough to hold it
    const fl = floorAt(fish.x, fish.z), deep = S.level - fl;
    const target = fish.custom || fishBody;
    fishGroup.position.set(fish.x, fish.custom || B.on ? S.level - fish.sink * (fish.custom ? 1 : .55) : Math.min(S.level - .42, fl + .32), fish.z);
    fishGroup.rotation.set(fish.pitch, fish.heading + Math.PI, 0, 'YXZ'); // models face -z; pitch lifts the nose
    fishM.opacity = B.on ? (fish.sink < .3 ? 1 : .82) : fish.vis * Math.max(0, Math.min(1, (deep - .5) * 2.5)) * .82;
    fishM.transparent = !(B.on && fish.sink < .3); fishM.depthWrite = !fishM.transparent;
    eyeM.opacity = fishM.opacity * Math.max(0, fish.near01 * 1.6 - .5) * (.6 + .4 * Math.sin(S.t * .7));
    target.visible = fishM.opacity > .01 || !!fish.custom;
    if (fish.custom) fish.custom.visible = fish.vis > .02 || B.on;
    if (fish.model) fish.model.update(dt, { look: pl.camera ? pl.camera.position : undefined });
  }

  if (fishModel) fish.attach(fishModel);
  // ------------------------------------------------------------ visibility helpers
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), v3 = new THREE.Vector3();
  function seen(pts) { for (const p of pts) if (frustum.containsPoint(v3.set(p[0], p[1], p[2]))) return true; return false; }
  const doorPts = (x, z, axis = 'z') => axis === 'z' ? [[x - .7, DECK, z], [x + .7, DECK, z], [x - .7, DOOR_TOP, z], [x + .7, DOOR_TOP, z], [x, 1.4, z]] : [[x, DECK, z - .7], [x, DECK, z + .7], [x, DOOR_TOP, z - .7], [x, DOOR_TOP, z + .7], [x, 1.4, z]];

  // ------------------------------------------------------------ update
  let lastX = null, lastZ = null;
  function update(dt, pl) {
    dt = Math.min(dt, .1); S.t += dt; U.uTime.value = S.t; events.length = 0;
    const cam = pl.camera; if (cam) { cam.updateMatrixWorld(); pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(pm); }
    const speed = lastX === null ? 0 : Math.hypot(pl.x - lastX, pl.z - lastZ) / Math.max(dt, 1e-3); lastX = pl.x; lastZ = pl.z;
    S.region = regionOf(pl.x, pl.z);
    let out = null;
    // --- the loop: room 7 is room 1
    if (S.region === 'corridor') {
      const ri = Math.ceil(-pl.z / L);
      const back = doorPts(doorX(6), -6 * L);
      const far = Math.hypot(pl.x - doorX(6), pl.z + 6 * L);
      if ((ri === 7 && pl.z < -6 * L - 1.2 && far > 2.2 && (!cam || !seen(back))) || ri >= 8) {
        out = { teleport: { x: pl.x, z: pl.z + 6 * L, yaw: pl.yaw } };
        S.loops++; events.push({ type: 'loop', n: S.loops });
        const a = order[(S.loops - 1) % order.length]; anomaly(a);
        S.nextGlimpse = Math.min(S.nextGlimpse, S.t + 8);
      }
    }
    const px = out ? out.teleport.x : pl.x, pz = out ? out.teleport.z : pl.z;
    // --- the way back tiles over after the first loop (only while you can't see it)
    if (S.loops >= 1 && !S.stairPlugged) {
      const r = regionOf(px, pz); const d = Math.hypot(px + 3, pz);
      if (r !== 'stair' && d > 2 && (!cam || out || !seen(doorPts(-3, 0)))) { S.stairPlugged = true; plugs.stairMesh.visible = true; plugs.stair.on = true; }
    }
    // --- the door that wasn't there
    if (!S.inkOpen && (S.loops >= 2 || S.inkUnlocked)) {
      const d = Math.hypot(px + 5, pz + 77);
      if (d > 2 && (!cam || out || !seen(doorPts(-5, -77, 'x')))) { S.inkOpen = true; plugs.inkMesh.visible = false; plugs.ink.on = false; inkGroup.visible = true; events.push({ type: 'inkdoor' }); }
    }
    // --- the hall gets longer while you wade (only where you can't see it happen)
    if (S.region === 'hall' || S.region === 'passage') {
      const want = Math.min(HALL.maxBays, Math.floor(Math.max(0, fish._p - .1) * 6.5), S.region === 'hall' && fish._p > .8 ? S.bays : 99);
      if (want > S.bays && pz > HALL.split - S.extra + 2) {
        const edge = HALL.split - S.extra, dist = pz - edge;
        if (dist > 20 || (cam && !seen([[-16, 0, edge], [-21, 2, edge], [-11, 2, edge], [-16, 5, edge]]))) { S.bays++; S.extra = S.bays * HALL.bay; events.push({ type: 'stretch', bays: S.bays }); }
      }
    }
    U.uExtra.value = S.extra; hallFar.position.z = -S.extra; bays.forEach((b, k) => { b.visible = k < S.bays; });
    syncPlaces();
    // --- water level: rises with each loop, and with the Fish
    const hallP = (S.region === 'hall' || S.region === 'glass') ? fish._p : 0;
    const wetHall = S.region === 'hall' || S.region === 'glass' || S.region === 'passage';
    let target = wetHall ? Math.min(LEVEL.hallMax, LEVEL.hallBase + S.levelBase * .25 + hallP * .09) : S.levelBase;
    target = Math.min(target, floorAt(px, pz) + 1.6 - LEVEL.eyeClear);          // hard guarantee where you stand
    S.level += (target - S.level) * Math.min(1, dt * (wetHall ? .25 : .08)); U.uLevel.value = S.level; water.position.y = S.level;
    // --- wading ripples
    if (depthAt(px, pz) > .05 && speed > .2) { S.moved += speed * dt; if (S.moved > .55) { S.moved = 0; ripple(px, pz, Math.min(1.2, .5 + speed * .3)); } }
    // --- floating bed
    bed.position.y = S.level + .05 + Math.sin(S.t * .7) * .025; bed.rotation.y = Math.sin(S.t * .05) * .25 + .3; bed.rotation.z = Math.sin(S.t * .9) * .02;
    // --- drips: a sound first, sometimes a drop you see
    S.nextDrip -= dt;
    if (S.nextDrip <= 0) {
      S.nextDrip = 1.8 + R() * 4.5;
      const a = R() * 6.28, r = 2 + R() * 7; let x = px + Math.sin(a) * r, z = pz + Math.cos(a) * r;
      const reg = regionOf(x, z);
      if (reg !== 'none' && reg !== 'glass' && reg !== 'stair' && depthAt(x, z) > .02) {
        const d = drops.find(q => !q.on); const ceil = reg === 'hall' ? HT - .3 : reg === 'learner' ? LEARN.h : reg === 'vista' ? 6 : reg === 'passage' ? DOOR_TOP : H;
        if (d && R() < .7) { d.on = true; d.x = x; d.z = z; d.y = ceil - .05; d.v = 0; d.m.visible = true; d.m.position.set(x, d.y, z); }
        else events.push({ type: 'drip', x, z, far: true });
      } else events.push({ type: 'drip', x: px + Math.sin(a) * (8 + r), z: pz + Math.cos(a) * (8 + r), far: true });
    }
    for (const d of drops) if (d.on) { d.v += 9.8 * dt; d.y -= d.v * dt; d.m.position.y = d.y; if (d.y <= S.level) { d.on = false; d.m.visible = false; ripple(d.x, d.z, .7); events.push({ type: 'drip', x: d.x, z: d.z }); } }
    // --- the Fish
    tryBreach({ ...pl, x: px, z: pz }, cam);
    updateFish(dt, { ...pl, x: px, z: pz }, speed);
    updateSpray(dt); if (S.surge > 0) S.surge -= dt;
    // --- flicker and gloom
    if (S.flick > 0) { S.flick -= dt; U.uFlick.value = R() < .25 ? .35 + R() * .3 : 1; } else U.uFlick.value += (1 - U.uFlick.value) * Math.min(1, dt * 8);
    const gloomT = (S.region === 'hall' || S.region === 'glass') ? fish._p * .8 : Math.min(.35, S.loops * .07);
    U.uGloom.value += (gloomT - U.uGloom.value) * Math.min(1, dt * .5);
    // --- fog and light by area
    const F = {
      stair: [0xc3d2cb, .05, 1.35], corridor: [0xd3e2db, .042 + Math.min(.025, S.loops * .005), 1.55], learner: [0xd0dfd8, .05, 1.5], vista: [0xd3e2db, .045, 1.55],
      passage: [0x95a39e, .05, 1.2], hall: [0x46534f, .034 + fish._p * .05, 1.05], glass: [0x66736e, .04 + fish._p * .03, 1.15], none: [0xd3e2db, .045, 1.5],
    }[S.region];
    const k = Math.min(1, dt * 1.2), fc = new THREE.Color(F[0]).multiplyScalar(1 - U.uGloom.value * .5);
    scene.fog.color.lerp(fc, k); scene.fog.density += (F[1] - scene.fog.density) * k; if (scene.background && scene.background.isColor) scene.background.copy(scene.fog.color);
    hemi.intensity += (F[2] * U.uFlick.value * (1 - U.uGloom.value * .4) - hemi.intensity) * Math.min(1, dt * 3);
    sun.intensity = hemi.intensity * .35;
    if (S_door.warm) S_door.warm.intensity = S.region === 'glass' ? 7 * (1 - fish._p * .5) : S.region === 'hall' ? 3 : 0;
    // rooms far from you are hidden (cheap culling; doorways zigzag so you never see more than one room ahead)
    const ri = S.region === 'corridor' ? Math.ceil(-pz / L) : S.region === 'stair' ? 0 : S.region === 'learner' ? 3 : S.region === 'vista' ? 4 : S.region === 'passage' ? 6 : 99;
    for (let i = 1; i <= 9; i++) roomGroups[i].visible = Math.abs(i - ri) <= 2 || (i === 6 && ri >= 50) || (i === 3 && S.region === 'learner');
    vista.visible = ri === 4 || ri === 3 || ri === 5;
    const inHall = ri >= 6 && (S.region !== 'corridor' || ri === 6);
    hallNear.visible = inHall || S.region === 'hall' || S.region === 'glass'; hallFar.visible = hallNear.visible;
    bays.forEach((b, k) => { b.visible = b.visible && hallNear.visible; });
    return out;
  }

  const api = {
    spawn: { x: -3, z: 9.6, yaw: 0 },
    places, events, collide, floorAt,
    get loops() { return S.loops; },
    surfaceAt(x, z) { const d = depthAt(x, z); if (d > .04) return 'water'; if (regionOf(x, z) === 'glass' && x > -13 && z < -119 - S.extra) return 'wetleaves'; return 'tile'; },
    speedAt(x, z) {
      const d = depthAt(x, z), reg = regionOf(x, z);
      let k = 1 - Math.min(d, 1.3) * .4;                                        // waist-deep ~0.62, chest ~0.48
      if (reg === 'hall') k *= 1 - fish._p * .15;                                // the water thickens as it closes in
      k = Math.max(MIN_SPEED, k);
      if (fish.hush > .05) k *= .75;                                             // hold still (brief)
      if (S.surge > 0) k *= .6;                                                  // the breach wave drags at you
      return Math.max(.35, k);                                                   // never stuck
    },
    inWater(x, z) { return depthAt(x, z) > .3; },
    depthAt,
    zoneAt(x, z) { const r = regionOf(x, z); return r === 'stair' ? 'stair' : r === 'glass' ? 'gallery' : 'pool'; },
    isOutdoor(x, z) { return regionOf(x, z) === 'glass'; },
    roomSoundAt(x, z) { const r = regionOf(x, z); return r === 'corridor' ? 'shifting' : r === 'hall' ? 'huge' : r === 'glass' ? 'none' : 'dead'; },
    humAt(x, z) { return regionOf(x, z) === 'corridor' ? .12 : 0; },
    darkAt(x, z) { const r = regionOf(x, z); return r === 'hall' ? .45 + fish._p * .4 : r === 'glass' ? .35 : U.uGloom.value * .5; },
    placeAt(x, z) { const r = regionOf(x, z); if (r === 'corridor') return 'room' + (((Math.ceil(-z / L) - 1) % 6) + 1); return r; },
    region: regionOf,
    update, ripple,
    unlock(what) { if (what === 'ink') S.inkUnlocked = true; },
    setInk(v) { inkM.opacity = v; },
    setSilhouette(v) { if (S_door.mat) S_door.mat.uniforms.uSil.value = v; },
    flicker(sec = 1) { S.flick = Math.max(S.flick, sec); },
    setNight() {},
    warp(name) { const p = places[name]; return p ? { x: p.x, z: p.z, y: p.y } : null; },
    fish,
    get level() { return S.level; },
    get extra() { return S.extra; },
    setFlag() {}, state: S,
    debug() { return { region: S.region, loops: S.loops, level: S.level.toFixed(2), extra: S.extra, fish: { x: fish.x.toFixed(1), z: fish.z.toFixed(1), vis: fish.vis.toFixed(2), p: fish._p.toFixed(2), near: fish.near01.toFixed(2), hush: fish.hush.toFixed(2) }, anomalies: applied.map(a => a.type + '@' + a.room) }; },
    dispose() {
      scene.remove(root); for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); inkTex.dispose(); shaftTex.dispose(); (S_door.texs || []).forEach(t => t.dispose()); S_door.texs2 && S_door.texs2.dispose(); if (S_door.tex) S_door.tex.dispose();
      scene.fog = prevFog; scene.background = prevBg;
    },
  };
  return api;
}
