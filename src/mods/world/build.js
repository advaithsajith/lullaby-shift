// Lullaby Shift / world: turns a cell template (rects, portals, props) into merged geometry,
// collision segments and light fixtures, all in the cell's own local coordinates.
import * as THREE from 'three';
import { rnd } from './materials.js';

const SIDES = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };   // outward directions
export const SIDE_Q = { N: 0, E: 1, S: 2, W: 3 };

export function rectFloor(r, x, z) {
  if (!r.ramp) return r.y || 0;
  const [ax, a, b] = r.ramp;
  const t = ax === 'z' ? (z - r.z0) / (r.z1 - r.z0) : (x - r.x0) / (r.x1 - r.x0);
  return a + (b - a) * Math.min(1, Math.max(0, t));
}
const rectH = (r, T) => r.h ?? T.h ?? 3;

class Acc {           // per-material vertex accumulator
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.f = []; }
}

export class Builder {
  constructor(T, seed = 1, q = 1) {
    this.q = q; this.glows = []; this.shafts = []; this.blobs = []; this.falls = []; this.skylights = [];
    this.T = T; this.acc = new Map(); this.segs = []; this.fixtures = []; this.rain = []; this.doors = []; this.extras = [];
    this.r = rnd(seed * 9973 + 17); this.signs = new Map(); this.hides = [];
  }
  A(mat) { if (!this.acc.has(mat)) this.acc.set(mat, new Acc()); return this.acc.get(mat); }
  // One triangle-pair quad. p0..p3 counter-clockwise seen from the front. uv per corner, colour per corner.
  quad(mat, P, N, UV, C, F, flex) {
    const a = this.A(mat);
    for (const i of [0, 1, 2, 0, 2, 3]) {
      a.p.push(P[i][0], P[i][1], P[i][2]); a.n.push(N[0], N[1], N[2]); a.uv.push(UV[i][0], UV[i][1]);
      const c = C ? (Array.isArray(C[0]) ? C[i] : C) : [1, 1, 1]; a.c.push(c[0], c[1], c[2]);
      if (flex) a.f.push(flex[i], 0);
      else if (F || mat === 'panel') a.f.push(F ? F[0] : 0.5, F ? F[1] : 0);
    }
  }
  // A vertical wall from (ax,az) to (bx,bz), facing normal (nx,nz), y0..y1. Grid-split for baked AO bands.
  wall(mat, ax, az, bx, bz, y0, y1, nx, nz, o = {}) {
    const L = Math.hypot(bx - ax, bz - az); if (L < 0.01 || y1 - y0 < 0.01) return;
    const ux = (bx - ax) / L, uz = (bz - az) / L, su = o.su ?? 1, sv = o.sv ?? 1, u0 = o.u0 ?? 0;
    const us = [0, Math.min(0.45, L / 2), Math.max(L - 0.45, L / 2), L].filter((v, i, a) => i === 0 || v > a[i - 1] + 1e-4);
    const yf = o.floorY ?? y0, yc = o.ceilY ?? y1;
    const ys = [y0, Math.max(y0, Math.min(yf + 0.35, y1)), Math.min(y1, Math.max(yc - 0.4, y0)), y1].filter((v, i, a) => i === 0 || v > a[i - 1] + 1e-4);
    const ao = (u, y) => {
      let k = 1;
      if (o.aoEnds !== false) k *= 0.62 + 0.38 * Math.min(1, Math.min(u, L - u) / 0.45);
      k *= 0.55 + 0.45 * Math.min(1, (y - yf) / 0.35);
      k *= 0.7 + 0.3 * Math.min(1, (yc - y) / 0.4);
      const t = o.tint || [1, 1, 1]; return [k * t[0], k * t[1], k * t[2]];
    };
    for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
      const ua = us[i], ub = us[i + 1], ya = ys[j], yb = ys[j + 1];
      const P = [[ax + ux * ua, ya, az + uz * ua], [ax + ux * ub, ya, az + uz * ub], [ax + ux * ub, yb, az + uz * ub], [ax + ux * ua, yb, az + uz * ua]];
      const vb = y => (y - (o.vBase ?? yf)) * sv;
      const UV = [[(u0 + ua) * su, vb(ya)], [(u0 + ub) * su, vb(ya)], [(u0 + ub) * su, vb(yb)], [(u0 + ua) * su, vb(yb)]];
      const C = [ao(ua, ya), ao(ub, ya), ao(ub, yb), ao(ua, yb)];
      // make sure winding faces the normal
      const cross = (-uz) * nx * 0 + (ux * nz - uz * nx);   // sign of (u x up) . n
      if (cross > 0) this.quad(mat, P, [nx, 0, nz], UV, C); else this.quad(mat, [P[1], P[0], P[3], P[2]], [nx, 0, nz], [UV[1], UV[0], UV[3], UV[2]], [C[1], C[0], C[3], C[2]]);
    }
  }
  // Horizontal (or ramped) rect surface. up=true faces +y (floor).
  flat(mat, x0, z0, x1, z1, yAt, up, o = {}) {
    const s = o.s ?? 1, n = o.ao === false ? 1 : 3;
    const xs = n === 1 ? [x0, x1] : [x0, Math.min(x0 + 0.5, (x0 + x1) / 2), Math.max(x1 - 0.5, (x0 + x1) / 2), x1];
    const zs = n === 1 ? [z0, z1] : [z0, Math.min(z0 + 0.5, (z0 + z1) / 2), Math.max(z1 - 0.5, (z0 + z1) / 2), z1];
    const ao = (x, z) => { if (o.ao === false) return [1, 1, 1]; const d = Math.min(x - x0, x1 - x, z - z0, z1 - z); const k = (up ? 0.62 : 0.72) + (up ? 0.38 : 0.28) * Math.min(1, d / 0.5); const t = o.tint || [1, 1, 1]; return [k * t[0], k * t[1], k * t[2]]; };
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
      const a = xs[i], b = xs[i + 1], c = zs[j], d = zs[j + 1]; if (b - a < 1e-4 || d - c < 1e-4) continue;
      const P = [[a, yAt(a, d), d], [b, yAt(b, d), d], [b, yAt(b, c), c], [a, yAt(a, c), c]];
      const UV = P.map(p => [p[0] * s, -p[2] * s]); const C = P.map(p => ao(p[0], p[2]));
      if (up) this.quad(mat, P, [0, 1, 0], UV, C); else this.quad(mat, [P[3], P[2], P[1], P[0]], [0, -1, 0], [UV[3], UV[2], UV[1], UV[0]], [C[3], C[2], C[1], C[0]]);
    }
  }
  // Any THREE geometry, baked in with a matrix and a flat colour.
  geo(mat, g, m, color = [1, 1, 1], F) {
    const gg = g.index ? g.toNonIndexed() : g.clone(); if (m) gg.applyMatrix4(m);
    const a = this.A(mat), P = gg.attributes.position, N = gg.attributes.normal, UV = gg.attributes.uv;
    for (let i = 0; i < P.count; i++) {
      a.p.push(P.getX(i), P.getY(i), P.getZ(i)); a.n.push(N.getX(i), N.getY(i), N.getZ(i));
      a.uv.push(UV ? UV.getX(i) : 0, UV ? UV.getY(i) : 0); a.c.push(color[0], color[1], color[2]); if (F || mat === 'panel') a.f.push(F ? F[0] : 0.5, F ? F[1] : 0);
    }
    gg.dispose();
  }
  // A place to hide (movement module): kind 'bed' | 'locker', centre (x, z), ry as passed to bed()/locker().
  hide(kind, x, z, ry = 0) { this.hides.push({ kind, x, z, ry }); }
  // Box with metric UVs. ry rotates about its own centre. solid adds a collision footprint.
  box(mat, x, y, z, w, h, d, color = [1, 1, 1], o = {}) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (o.uvm) { const uv = g.attributes.uv, P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < uv.count; i++) { const ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)); const u = ay > 0.5 ? P.getX(i) : (ax > 0.5 ? P.getZ(i) : P.getX(i)); const v = ay > 0.5 ? P.getZ(i) : P.getY(i) + h / 2; uv.setXY(i, u * o.uvm, v * o.uvm); } }
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0)), new THREE.Vector3(1, 1, 1));
    this.geo(mat, g, m, color); g.dispose();
    if (o.solid) this.solidBox(x, z, w, d, o.ry || 0);
  }
  cyl(mat, x, y, z, r, h, color, o = {}) {
    const g = new THREE.CylinderGeometry(o.r2 ?? r, r, h, o.seg ?? 8, 1, !!o.open);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0, o.eo || 'XYZ')), new THREE.Vector3(1, 1, 1));
    this.geo(mat, g, m, color); g.dispose();
    if (o.solid) this.solidBox(x, z, r * 2, r * 2, 0);
  }
  solidBox(x, z, w, d, ry = 0) {
    const c = Math.cos(ry), s = Math.sin(ry), hw = w / 2, hd = d / 2;
    const pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a, b]) => [x + a * c + b * s, z - a * s + b * c]);
    for (let i = 0; i < 4; i++) this.segs.push([...pts[i], ...pts[(i + 1) % 4]]);
    if (w * d < 6 && this.contact !== false) {   // a soft contact shadow on the floor under anything that stands there
      const r = this.T.rects.find(q => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1);
      if (r && !r.ramp) this.blobs.push([x, rectFloor(r, x, z) + 0.008, z, w + 0.35, d + 0.35, ry]);
    }
  }
  seg(x0, z0, x1, z1) { this.segs.push([x0, z0, x1, z1]); }
  // Fluorescent tube: panel geometry + a line light. bad 0..1 = flicker chance, dead = off.
  fixture(x, y, z, axis, len = 1.2, o = {}) {
    const seed = o.seed ?? (this.r() * 100), bad = o.dead ? 2 : (o.bad ?? 0), I = o.I ?? 1.0;
    if (this.T.rects.some(R => (R.skylights || []).some(H => x > H.x0 - 0.4 && x < H.x1 + 0.4 && z > H.z0 - 0.4 && z < H.z1 + 0.4))) o = { ...o, hidden: true, shaft: false };   // no tube in mid-air under the glass
    const hx = axis === 'x' ? len / 2 : 0, hz = axis === 'z' ? len / 2 : 0;
    if (!o.hidden) {
      const g = new THREE.BoxGeometry(axis === 'x' ? len : 0.2, 0.05, axis === 'z' ? len : 0.2);
      // uv.y across the short side, for the bright core / dim edge
      const uv = g.attributes.uv, P = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0, ((axis === 'x' ? P.getZ(i) : P.getX(i)) / 0.2) + 0.5);
      this.geo('panel', g, new THREE.Matrix4().makeTranslation(x, y, z), [1, 1, 1], [seed, bad]); g.dispose();
      this.box('metal', x, y + 0.04, z, axis === 'x' ? len + 0.1 : 0.28, 0.04, axis === 'z' ? len + 0.1 : 0.28, [0.55, 0.57, 0.52]);
    }
    const rect = o.box || this.T.rects.find(r => x >= r.x0 - 0.01 && x <= r.x1 + 0.01 && z >= r.z0 - 0.01 && z <= r.z1 + 0.01) || this.T.rects[0];
    const bx = o.box ? o.box : [rect.x0, rect.z0, rect.x1, rect.z1];
    this.fixtures.push({ a: [x - hx, y - 0.06, z - hz], b: [x + hx, y - 0.06, z + hz], seed, bad, I, box: bx });
    if (!o.hidden && bad < 2 && o.shaft !== false && (this.q >= 0.6 || this.fixtures.length % 2)) this.shafts.push([x, y - 0.05, z, axis, len, seed, bad, o.shaftLen ?? 2.3]);
  }
  // Leaf cards. pick(r) -> {x,y,z,s,ry,rx,rz,tile,dark}
  leaves(n, pick, mat = 'leaf') {
    const r = this.r; n = Math.round(n * this.q);
    for (let i = 0; i < n; i++) {
      const L = pick(r, i); if (!L) continue; const s = L.s ?? 0.5, t = L.tile ?? Math.floor(r() * 4), full = mat === 'flower', tu = full ? 0 : (t % 2) * 0.5, tv = full ? 0 : (t < 2 ? 0.5 : 0), tw = full ? 1 : 0.5;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(L.x, L.y, L.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(L.rx ?? (-0.3 + r() * 0.6), L.ry ?? r() * 6.28, L.rz ?? 0, 'YXZ')), new THREE.Vector3(s, s, s));
      const dk = L.dark ?? (0.55 + r() * 0.5), col = [dk * (0.8 + r() * 0.2), dk, dk * (0.75 + r() * 0.25)];
      // a frond, not a flat card: three rows bending forward and down from the stem (droop), each vertex carrying how
      // far it is from the stem (flex) so the wind and your body move the tip and never the base
      const flex = L.flex ?? 1, droop = (L.droop ?? (0.18 + r() * 0.22)) * (flex > 0 ? 1 : 0), rows = flex > 0 ? 3 : 1;
      const at = (u, t) => { const y = -0.5 + t, z = droop * t * t; return new THREE.Vector3(u, y - droop * t * t * 0.5, z).applyMatrix4(m); };
      for (let k = 0; k < rows; k++) {
        const t0 = k / rows, t1 = (k + 1) / rows;
        const P = [at(-0.5, t0), at(0.5, t0), at(0.5, t1), at(-0.5, t1)];
        const e1 = P[1].clone().sub(P[0]), e2 = P[3].clone().sub(P[0]), nrm = e1.cross(e2).normalize();
        const v0 = tv + tw * t0, v1 = tv + tw * t1;
        const fl = (t) => flex * t * t;
        this.quad(mat, P.map(v => [v.x, v.y, v.z]), [nrm.x, nrm.y, nrm.z], [[tu, v0], [tu + tw, v0], [tu + tw, v1], [tu, v1]], col, null, [fl(t0), fl(t0), fl(t1), fl(t1)]);
      }
    }
  }
  sign(text, x, y, z, ry, w = 0.6, h = 0.22, o) { const k = 'sign:' + text + JSON.stringify(o || {}); if (!this.signs.has(k)) this.signs.set(k, { text, o }); const g = new THREE.PlaneGeometry(w, h); this.geo(k, g, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1))); g.dispose(); }
  ink(x, y, z, ry, s = 1, flip = false) { const g = new THREE.PlaneGeometry(1.2 * s, 0.6 * s); if (flip) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); } this.geo('ink', g, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1))); g.dispose(); }
  inkFloor(x, z, ry, s = 1, flip = false) { const g = new THREE.PlaneGeometry(1.2 * s, 0.6 * s); if (flip) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); } this.geo('ink', g, new THREE.Matrix4().compose(new THREE.Vector3(x, 0.012, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, ry, 0, 'YXZ')), new THREE.Vector3(1, 1, 1))); g.dispose(); }
  // A poster from the atlas (tile 0..7) flat on a wall, facing ry, slightly crooked; peel lifts the bottom corner.
  poster(tile, x, y, z, ry, s = 0.5, tilt = 0, peel = 0) {
    const tu = (tile % 4) * 0.25, tv = tile < 4 ? 0.75 : 0.5, g = new THREE.PlaneGeometry(s * 0.8, s, 1, 2), uv = g.attributes.uv, P = g.attributes.position;
    for (let i = 0; i < uv.count; i++) { uv.setXY(i, tu + uv.getX(i) * 0.25, tv + uv.getY(i) * 0.25); if (peel && P.getY(i) < -s * 0.4 && P.getX(i) > 0) P.setZ(i, peel); }
    this.geo('poster', g, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, tilt, 'YXZ')), new THREE.Vector3(1, 1, 1)), [1, 1, 1]); g.dispose();
  }
  // A grime decal from the atlas (0 water stain, 1 mould, 2 rust run, 3 scuffs, 4 crack, 5 footprints, 6 splatter, 7 drag smear).
  // face: 'wall' (facing ry), 'floor' or 'ceil'. Rotation rz spins it in its own plane.
  decal(d, x, y, z, face, ry, w, h, rz = 0, dark = 1) {
    const tu = (d % 4) * 0.25, tv = d < 4 ? 0.25 : 0, g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, tu + 0.002 + uv.getX(i) * 0.246, tv + 0.002 + uv.getY(i) * 0.246);
    const e = face === 'floor' ? new THREE.Euler(-Math.PI / 2, ry, rz, 'YXZ') : face === 'ceil' ? new THREE.Euler(Math.PI / 2, ry, rz, 'YXZ') : new THREE.Euler(0, ry, rz, 'YXZ');
    this.geo('poster', g, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(1, 1, 1)), [dark, dark, dark]); g.dispose();
  }
  // Loose leaves drifting down and spiralling in the wind, looping inside a volume (animated in the vertex shader).
  leafFall(x0, z0, x1, z1, yBase, h, n) { n = Math.round(n * this.q); if (n > 0) this.falls.push({ x0, z0, x1, z1, yBase, h, n }); }
  // Falling rain inside a volume (outside a louvre, through a broken roof).
  rainBox(x0, z0, x1, z1, yBase, n) { this.rain.push({ x0, z0, x1, z1, yBase, n: Math.round(n * this.q) }); }
  // small blinking lights (peenie wallies, a call-bell lamp): [x,y,z,size,phase,colourIndex]
  glow(x, y, z, size = 0.04, phase = this.r(), col = 0) { this.glows.push([x, y, z, size, phase, col]); }
}

// ------------------------------------------------------------------------------------- shell
// A skylight: a 0.8 m light well up to a pane of rain-beaten glass, steel glazing bars under it, the night sky above,
// a few dead leaves lying on the glass, and (night scripts) whatever else is up there.
function skylight(B, H, y, wallMat) {
  const yt = y + 0.8, yg = y + 0.62;
  B.wall(wallMat, H.x0, H.z0, H.x1, H.z0, y, yt, 0, 1, { su: 1, sv: 1, floorY: y, ceilY: yt, vBase: y });
  B.wall(wallMat, H.x1, H.z1, H.x0, H.z1, y, yt, 0, -1, { su: 1, sv: 1, floorY: y, ceilY: yt, vBase: y });
  B.wall(wallMat, H.x0, H.z1, H.x0, H.z0, y, yt, 1, 0, { su: 1, sv: 1, floorY: y, ceilY: yt, vBase: y });
  B.wall(wallMat, H.x1, H.z0, H.x1, H.z1, y, yt, -1, 0, { su: 1, sv: 1, floorY: y, ceilY: yt, vBase: y });
  B.flat('nightsky', H.x0, H.z0, H.x1, H.z1, () => yt - 0.01, false, { ao: false, s: 0.25 });
  B.flat('rainglass', H.x0, H.z0, H.x1, H.z1, () => yg, false, { ao: false, s: 1 });
  const lx = H.x1 - H.x0, lz = H.z1 - H.z0, alongX = lx >= lz;
  for (let t = 0; t <= 1.0001; t += 1 / Math.max(1, Math.round((alongX ? lx : lz) / 0.9))) {
    if (alongX) B.box('metal', H.x0 + lx * t, yg - 0.04, (H.z0 + H.z1) / 2, 0.05, 0.07, lz, [0.35, 0.37, 0.34]);
    else B.box('metal', (H.x0 + H.x1) / 2, yg - 0.04, H.z0 + lz * t, lx, 0.07, 0.05, [0.35, 0.37, 0.34]);
  }
  const n = Math.round(lx * lz * 1.5);
  B.leaves(n, (r) => ({ x: H.x0 + 0.2 + r() * (lx - 0.4), y: yg + 0.012, z: H.z0 + 0.2 + r() * (lz - 0.4), s: 0.2 + r() * 0.25, rx: -Math.PI / 2, ry: r() * 6.28, dark: 0.12 + r() * 0.1, flex: 0 }));
  B.skylights.push({ ...H, y: yg });
}

// Floors, ceilings, walls (with door gaps, lintels and internal openings) and wall collision.
export function buildShell(B, T) {
  const rects = T.rects, PH = 2.2;
  const thm = T.theme;
  for (const r of rects) {
    const f = (x, z) => rectFloor(r, x, z), h = rectH(r, T);
    const fm = r.floor ?? thm.floor, cm = r.ceil ?? thm.ceil, wm = r.wall ?? thm.wall;
    if (!r.noFloor) {
      if (r.ramp && r.steps !== false) stairs(B, r, fm);
      else B.flat(fm, r.x0, r.z0, r.x1, r.z1, f, true, { s: thm.floorScale ?? 0.5, tint: r.floorTint });
    }
    if (!r.noCeil && cm) {
      const H = r.skylights && r.skylights[0];
      if (!H) B.flat(cm, r.x0, r.z0, r.x1, r.z1, (x, z) => f(x, z) + h, false, { s: thm.ceilScale ?? 0.83 });
      else {
        // the ceiling around a skylight, then the light well, the frame and the rain-beaten glass
        for (const [a, b, c, d] of [[r.x0, r.z0, r.x1, H.z0], [r.x0, H.z1, r.x1, r.z1], [r.x0, H.z0, H.x0, H.z1], [H.x1, H.z0, r.x1, H.z1]]) if (c - a > 0.01 && d - b > 0.01) B.flat(cm, a, b, c, d, (x, z) => f(x, z) + h, false, { s: thm.ceilScale ?? 0.83 });
        skylight(B, H, f((H.x0 + H.x1) / 2, (H.z0 + H.z1) / 2) + h, cm);
      }
    }
    for (const side of ['N', 'E', 'S', 'W']) {
      const along = side === 'N' || side === 'S';
      const fixed = side === 'N' ? r.z0 : side === 'S' ? r.z1 : side === 'W' ? r.x0 : r.x1;
      const a0 = along ? r.x0 : r.z0, a1 = along ? r.x1 : r.z1;
      const kind = (r.sides && r.sides[side]) || 'wall';
      const gaps = [];
      // portals on this side
      for (const p of T.portals) {
        if (p.side !== side) continue; const pc = along ? p.x : p.z, pf = along ? p.z : p.x;
        if (Math.abs(pf - fixed) > 0.02 || pc < a0 - 0.01 || pc > a1 + 0.01) continue;
        const py = f(p.x, p.z); gaps.push([pc - p.w / 2, pc + p.w / 2, py + (p.h ?? PH), true]);
      }
      // windows: a hole in the wall between y0 and y1 (still solid to walk into)
      for (const wdw of (r.windows || [])) if (wdw.side === side) gaps.push([wdw.at - wdw.w / 2, wdw.at + wdw.w / 2, f(r.x0, r.z0) + wdw.y1, 'win', f(r.x0, r.z0) + wdw.y0]);
      // internal openings to touching rects with matching floors
      for (const n of rects) {
        if (n === r) continue; let touch = false;
        if (side === 'N') touch = Math.abs(n.z1 - r.z0) < 1e-3; if (side === 'S') touch = Math.abs(n.z0 - r.z1) < 1e-3;
        if (side === 'W') touch = Math.abs(n.x1 - r.x0) < 1e-3; if (side === 'E') touch = Math.abs(n.x0 - r.x1) < 1e-3;
        if (!touch) continue;
        const lo = Math.max(a0, along ? n.x0 : n.z0), hi = Math.min(a1, along ? n.x1 : n.z1); if (hi - lo < 0.05) continue;
        const mid = (lo + hi) / 2, px = along ? mid : fixed, pz = along ? fixed : mid;
        if (Math.abs(f(px, pz) - rectFloor(n, px, pz)) > 0.25) continue;
        if (T.seal && T.seal.some(([i, j]) => (rects[i] === r && rects[j] === n) || (rects[j] === r && rects[i] === n))) continue;
        gaps.push([lo, hi, Math.min(f(px, pz) + h, rectFloor(n, px, pz) + rectH(n, T)), false]);
      }
      gaps.sort((p, q) => p[0] - q[0]);
      // normal points into the room
      const nx = side === 'W' ? 1 : side === 'E' ? -1 : 0, nz = side === 'N' ? 1 : side === 'S' ? -1 : 0;
      const yMin = Math.min(f(along ? a0 : fixed, along ? fixed : a0), f(along ? a1 : fixed, along ? fixed : a1));
      const yMax = r.top != null ? r.top : Math.max(f(along ? a0 : fixed, along ? fixed : a0), f(along ? a1 : fixed, along ? fixed : a1)) + h;
      const piece = (s, e, y0, y1, collide) => {
        if (e - s < 0.01) return;
        const ax = along ? s : fixed, az = along ? fixed : s, bx = along ? e : fixed, bz = along ? fixed : e;
        if (kind === 'parapet') {
          B.wall(wm, ax, az, bx, bz, y0, Math.min(y1, yMin + 0.95), nx, nz, { su: 1, sv: 1 / 3, floorY: yMin, ceilY: yMin + 0.95, vBase: yMin });
          B.box('wood', (ax + bx) / 2 + nx * -0.02, yMin + 1.0, (az + bz) / 2 + nz * -0.02, along ? e - s : 0.14, 0.08, along ? 0.14 : e - s, [0.6, 0.5, 0.4]);
          if (y1 > yMin + 2.6) B.wall(thm.header ?? wm, ax, az, bx, bz, yMin + 2.6, y1, nx, nz, { su: 1, sv: 1 / 3, floorY: yMin + 2.6, ceilY: y1, vBase: yMin });
        } else if (kind === 'louvre') {
          B.wall(wm, ax, az, bx, bz, y0, Math.min(y1, yMin + 0.9), nx, nz, { su: 1, sv: 1 / 3, floorY: yMin, ceilY: yMax, vBase: yMin });
          B.wall('louvre', ax, az, bx, bz, Math.max(y0, yMin + 0.9), Math.min(y1, yMin + 2.4), nx, nz, { su: 1, sv: 1 / 1.5, floorY: yMin + 0.9, ceilY: yMin + 2.4, vBase: yMin + 0.9, aoEnds: false });
          if (y1 > yMin + 2.4) B.wall(wm, ax, az, bx, bz, Math.max(y0, yMin + 2.4), y1, nx, nz, { su: 1, sv: 1 / 3, floorY: yMin, ceilY: yMax, vBase: yMin });
        } else if (kind === 'glass') {
          B.wall(wm, ax, az, bx, bz, y0, Math.min(y1, yMin + 0.9), nx, nz, { su: 1, sv: 1, floorY: yMin, ceilY: yMin + 0.9, vBase: yMin });
          B.wall('frosted', ax, az, bx, bz, Math.max(y0, yMin + 0.9), y1, nx, nz, { su: 1, sv: 1, floorY: yMin + 0.9, ceilY: y1, aoEnds: false });
          for (let a = s; a <= e + 1e-3; a += 1.25) { const mx = along ? a : fixed + nx * 0.03, mz = along ? fixed + nz * 0.03 : a; B.box('metal', mx, (yMin + 0.9 + y1) / 2, mz, 0.06, y1 - yMin - 0.9, 0.06, [0.25, 0.27, 0.25]); }
          for (let y = yMin + 0.9; y < y1; y += 1.6) { const mx = along ? (s + e) / 2 : fixed + nx * 0.03, mz = along ? fixed + nz * 0.03 : (s + e) / 2; B.box('metal', mx, y, mz, along ? e - s : 0.06, 0.06, along ? 0.06 : e - s, [0.25, 0.27, 0.25]); }
        } else if (kind !== 'none') {
          B.wall(wm, ax, az, bx, bz, y0, y1, nx, nz, { su: thm.wallSU ?? 1, sv: thm.wallSV ?? 1 / 3, floorY: yMin, ceilY: yMax, vBase: yMin, tint: r.wallTint });
        }
        if (collide) B.seg(ax, az, bx, bz);
      };
      let cur = a0;
      for (const [s, e, top, kindG, bot] of gaps) { piece(cur, s, yMin, yMax, true); if (kindG === 'win') { piece(s, e, yMin, bot, true); B.box('paint', along ? (s + e) / 2 : fixed + nx * 0.02, bot - 0.03, along ? fixed + nz * 0.02 : (s + e) / 2, along ? e - s + 0.1 : 0.12, 0.06, along ? 0.12 : e - s + 0.1, [0.5, 0.5, 0.46]); } piece(s, e, top, yMax, false); cur = Math.max(cur, e); }
      piece(cur, a1, yMin, yMax, true);
      // skirting board along solid wall bits
      if (kind === 'wall' && thm.skirting) {
        let c2 = a0; const sk = (s, e) => { if (e - s < 0.05) return; const mx = along ? (s + e) / 2 : fixed + nx * 0.01, mz = along ? fixed + nz * 0.01 : (s + e) / 2; B.box('paint', mx, yMin + 0.06, mz, along ? e - s : 0.03, 0.12, along ? 0.03 : e - s, thm.skirting); };
        for (const [s, e] of gaps) { sk(c2, s); c2 = Math.max(c2, e); } sk(c2, a1);
      }
    }
  }
  // door frames for every portal
  for (const p of T.portals) {
    if (p.frame === false) continue;
    const r = rects.find(r => p.x >= r.x0 - 0.02 && p.x <= r.x1 + 0.02 && p.z >= r.z0 - 0.02 && p.z <= r.z1 + 0.02);
    const y = r ? rectFloor(r, p.x, p.z) : 0, ph = p.h ?? PH, along = p.side === 'N' || p.side === 'S';
    const fc = thm.frame ?? [0.42, 0.36, 0.28];
    for (const s of [-1, 1]) B.box('paint', p.x + (along ? s * (p.w / 2 + 0.04) : 0), y + ph / 2, p.z + (along ? 0 : s * (p.w / 2 + 0.04)), along ? 0.08 : 0.22, ph, along ? 0.22 : 0.08, fc);
    B.box('paint', p.x, y + ph + 0.04, p.z, along ? p.w + 0.16 : 0.22, 0.08, along ? 0.22 : p.w + 0.16, fc);
  }
}

function stairs(B, r, mat) {
  const [ax, a, b] = r.ramp, len = ax === 'z' ? r.z1 - r.z0 : r.x1 - r.x0, n = Math.max(2, Math.round(Math.abs(b - a) / 0.17));
  const run = len / n, rise = (b - a) / n;
  for (let i = 0; i < n; i++) {
    const yTop = a + rise * (i + 0.5) + (rise < 0 ? -rise / 2 : rise / 2) - Math.abs(rise) / 2;   // tread height at step centre
    const y = Math.max(a, b) === a ? a + rise * (i + 1) : a + rise * (i + 1);
    const top = rise < 0 ? a + rise * i : a + rise * (i + 1), bottom = Math.min(a, b) - 0.3;
    void yTop; void y;
    const c = (i + 0.5) * run;
    if (ax === 'z') B.box(mat, (r.x0 + r.x1) / 2, (top + bottom) / 2, r.z0 + c, r.x1 - r.x0, top - bottom, run, [0.85, 0.85, 0.82], { uvm: 0.5 });
    else B.box(mat, r.x0 + c, (top + bottom) / 2, (r.z0 + r.z1) / 2, run, top - bottom, r.z1 - r.z0, [0.85, 0.85, 0.82], { uvm: 0.5 });
    // nosing strip
    if (ax === 'z') B.box('metal', (r.x0 + r.x1) / 2, top + 0.005, r.z0 + c + (rise < 0 ? run / 2 - 0.03 : -run / 2 + 0.03), r.x1 - r.x0, 0.012, 0.05, [0.45, 0.42, 0.3]);
    else B.box('metal', r.x0 + c + (rise < 0 ? run / 2 - 0.03 : -run / 2 + 0.03), top + 0.005, (r.z0 + r.z1) / 2, 0.05, 0.012, r.z1 - r.z0, [0.45, 0.42, 0.3]);
  }
}

// Finish: BufferGeometries per material key.
export function finish(B) {
  const out = new Map();
  for (const [k, a] of B.acc) {
    if (!a.p.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(a.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(a.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(a.c, 3));
    if (a.f.length && a.f.length / 2 === a.p.length / 3) g.setAttribute('aFix', new THREE.Float32BufferAttribute(a.f, 2));
    else if (a.f.length) console.warn('aFix length mismatch on', k);
    g.computeBoundingSphere(); g.computeBoundingBox();
    out.set(k, g);
  }
  // rain
  const rains = [];
  for (const R of B.rain) {
    const pos = [], ph = [], en = [];
    for (let i = 0; i < R.n; i++) { const x = R.x0 + B.r() * (R.x1 - R.x0), z = R.z0 + B.r() * (R.z1 - R.z0), p = B.r(); for (const e of [0, 1]) { pos.push(x, R.yBase, z); ph.push(p); en.push(e); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aPhase', new THREE.Float32BufferAttribute(ph, 1)); g.setAttribute('aEnd', new THREE.Float32BufferAttribute(en, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3((R.x0 + R.x1) / 2, R.yBase + 2, (R.z0 + R.z1) / 2), Math.hypot(R.x1 - R.x0, R.z1 - R.z0, 4) / 2 + 1);
    rains.push(g);
  }
  let glow = null;
  if (B.glows.length) {
    const pos = [], ph = [];
    for (const [x, y, z, sz, p, c] of B.glows) { pos.push(x, y, z); ph.push(p, sz, c); }
    glow = new THREE.BufferGeometry(); glow.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); glow.setAttribute('aG', new THREE.Float32BufferAttribute(ph, 3)); glow.computeBoundingSphere();
  }
  // light shafts: an open frustum under each tube, drawn additive; faces seen edge-on fade, so it reads as a soft volume
  let shaft = null;
  if (B.shafts.length) {
    const pos = [], att = [], idx = [];
    for (const [x, y, z, axis, len, seed, bad, L] of B.shafts) {
      const al = len / 2, aw = 0.09, bl = al + 0.35, bw = 0.6, yb = y - L;
      // corners in (along, across) space, top then bottom
      const T = [[-al, -aw], [al, -aw], [al, aw], [-al, aw]], Bt = [[-bl, -bw], [bl, -bw], [bl, bw], [-bl, bw]];
      const P = (a, c, yy) => axis === 'x' ? [x + a, yy, z + c] : [x + c, yy, z + a];
      for (let f = 0; f < 4; f++) {
        const i0 = f, i1 = (f + 1) % 4, base = pos.length / 3;
        for (const [pt, yy, u, v] of [[T[i0], y, -1, 0], [T[i1], y, 1, 0], [Bt[i1], yb, 1, 1], [Bt[i0], yb, -1, 1]]) { pos.push(...P(pt[0], pt[1], yy)); att.push(u, v, seed, bad); }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    shaft = new THREE.BufferGeometry(); shaft.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); shaft.setAttribute('aS', new THREE.Float32BufferAttribute(att, 4)); shaft.setIndex(idx); shaft.computeVertexNormals(); shaft.computeBoundingSphere();
  }
  let blob = null;
  if (B.blobs.length) {
    const pos = [], uv = [], idx = [];
    for (const [x, y, z, w, d, ry] of B.blobs) {
      const c = Math.cos(ry), s = Math.sin(ry), base = pos.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const u = a * w / 2, v = b * d / 2; pos.push(x + u * c + v * s, y, z - u * s + v * c); uv.push((a + 1) / 2, (b + 1) / 2); }
      idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
    blob = new THREE.BufferGeometry(); blob.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); blob.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); blob.setIndex(idx); blob.computeBoundingSphere();
  }
  let fall = null;
  if (B.falls.length) {
    const pos = [], cor = [], ph = [], idx = [];
    for (const F of B.falls) for (let i = 0; i < F.n; i++) {
      const x = F.x0 + B.r() * (F.x1 - F.x0), z = F.z0 + B.r() * (F.z1 - F.z0), base = pos.length / 3, p = B.r(), t = Math.floor(B.r() * 4);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, F.yBase, z); cor.push(a, b); ph.push(p, F.h, t); }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    fall = new THREE.BufferGeometry(); fall.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fall.setAttribute('aC', new THREE.Float32BufferAttribute(cor, 2)); fall.setAttribute('aP', new THREE.Float32BufferAttribute(ph, 3)); fall.setIndex(idx);
    fall.computeBoundingBox(); fall.boundingBox.max.y += 6; fall.boundingSphere = fall.boundingBox.getBoundingSphere(new THREE.Sphere());
  }
  return { geos: out, rains, glow, shaft, blob, fall };
}
export { SIDES };
