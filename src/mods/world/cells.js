// Lullaby Shift / world: the places. Every cell is described in its own local metres (x east, z south).
// Ward C uses the map's own coordinates (lullaby-shift-map.html, 1 map unit = 10 cm), so the ordinary
// layout is the real one; the impossible parts are only in the links.
import { rectFloor } from './build.js';
import { paperWall } from './tileables.js';   // v2: Night 3 paper wall
import * as THREE from 'three';

const PI = Math.PI;
const GROW = [0.15, 0.35, 0.6, 0.85, 1];

// ------------------------------------------------------------------------------------------ themes
function THEMES(n) {
  const i = n - 1;
  return {
    ward: { name: 'ward', zone: 'ward', floor: 'terrazzo', wall: 'wardwall', ceil: 'acoustic', skirting: [0.22, 0.3, 0.25], frame: [0.27, 0.36, 0.31], fog: [0x56644f, 0x4f5f47, 0x3f5238, 0x2c4129, 0][i], density: [0.05, 0.06, 0.075, 0.09, 0.09][i], sky: 0xbfd6c2, ground: 0x1f2a1b, amb: [0.3, 0.24, 0.13, 0.1, 0.1][i], fixI: [1.15, 1.05, 0.9, 0.8, 0.8][i], lightFar: 15, surface: 'tile', fixCol: 0xd8ffe4 },
    gallery: { name: 'gallery', zone: 'gallery', floor: 'terrazzo', wall: 'plaster', ceil: 'timberceil', header: 'plaster', wallSV: 0.5, frame: [0.3, 0.24, 0.17], fog: [0x5a6a58, 0x52644d, 0x41563b, 0x2d452b, 0][i], density: [0.055, 0.065, 0.08, 0.095, 0.1][i], sky: 0xc9dccb, ground: 0x1d2a18, amb: [0.36, 0.3, 0.18, 0.13, 0.1][i], fixI: [1.0, 0.95, 0.85, 0.75, 0.7][i], lightFar: 14, surface: 'tile', fixCol: 0xd8ffe4 },
    sluice: { name: 'sluice', zone: 'ward', floor: 'floortileDry', wall: 'wardwall', ceil: 'acoustic', skirting: [0.22, 0.3, 0.25], frame: [0.27, 0.36, 0.31], fog: 0x5b665a, density: 0.04, sky: 0xd0dccf, ground: 0x2a3326, amb: 0.3, fixI: 1.2, lightFar: 14, surface: 'tile', fixCol: 0xe6fff0 },
    dayroom: { name: 'dayroom', zone: 'ward', floor: 'carpet', wall: 'wardwall', ceil: 'acoustic', skirting: [0.22, 0.3, 0.25], frame: [0.27, 0.36, 0.31], fog: [0x5a6450, 0x515c48, 0x44523b, 0x33452c, 0][i], density: 0.05, sky: 0xd8d2b8, ground: 0x2a2a1d, amb: [0.3, 0.26, 0.18, 0.14, 0.1][i], fixI: [1.0, 0.95, 0.85, 0.75, 0.7][i], lightFar: 15, surface: 'carpet', fixCol: 0xffeed0 },
    stair: { name: 'stair', zone: 'stair', floor: 'concrete', wall: 'b1wall', ceil: 'concceil', frame: [0.3, 0.32, 0.3], fog: 0x2c3530, density: 0.085, sky: 0x9fb0a8, ground: 0x151a17, amb: 0.1, fixI: 0.9, lightFar: 12, surface: 'tile', fixCol: 0xd0f0e0 },
    b1: { name: 'b1', zone: 'basement', floor: 'concrete', wall: 'b1wall', ceil: 'concceil', frame: [0.3, 0.32, 0.3], fog: 0x223330, density: n >= 4 ? 0.1 : 0.085, sky: 0x8fa8a2, ground: 0x10181a, amb: 0.08, fixI: 0.95, lightFar: 13, surface: 'water', fixCol: 0xcfeee6 },
    pool: { name: 'pool', zone: 'pool', floor: 'pooltile', wall: 'poolwall', ceil: 'poolceil', floorScale: 1, ceilScale: 1, wallSU: 1, wallSV: 1, frame: [0.78, 0.8, 0.74], fog: 0xc8d2cd, bg: 0xc8d2cd, density: 0.035, sky: 0xf2f6f2, ground: 0x9aa8a2, amb: 1.05, fixI: 0.45, lightFar: 18, surface: 'tile', fixCol: 0xfff8ea, env: 0xb8c4be },
    poolstair: { name: 'poolstair', zone: 'stair', floor: 'pooltile', wall: 'poolwall', ceil: 'poolceil', floorScale: 1, ceilScale: 1, wallSU: 1, wallSV: 1, frame: [0.78, 0.8, 0.74], fog: 0x9aa6a0, density: 0.05, sky: 0xe6ece6, ground: 0x6f7c76, amb: 0.6, fixI: 0.5, lightFar: 14, surface: 'tile', fixCol: 0xfff3e0, env: 0x6a7670 },
    glass: { name: 'glass', zone: 'gallery', floor: 'soil', wall: 'poolwall', ceil: null, floorScale: 0.5, wallSU: 1, wallSV: 1, frame: [0.4, 0.42, 0.4], fog: 0xa9b5ae, density: 0.045, sky: 0xe0e6e2, ground: 0x55604f, amb: 0.95, fixI: 0, lightFar: 10, surface: 'wetleaves', fixCol: 0xffffff, env: 0x9aa6a0 },
    quiet: { name: 'quiet', zone: 'basement', floor: 'concrete', wall: 'b1wall', ceil: 'concceil', frame: [0.3, 0.32, 0.3], fog: 0x000000, density: 0.16, sky: 0x000000, ground: 0x000000, amb: 0.0, fixI: 0, lightFar: 6, surface: 'water', fixCol: 0xcfeee6, env: 0x020302, bounce: 0x000000 },
  };
}

// ------------------------------------------------------------------------------------------ props
const C = (hex, k = 1) => [((hex >> 16) & 255) / 255 * k, ((hex >> 8) & 255) / 255 * k, (hex & 255) / 255 * k];
function bed(B, x, z, ry, o = {}) {           // hospital bed, head at local -z when ry = 0
  const c = Math.cos(ry), s = Math.sin(ry), at = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
  const fr = C(0xb8bcb0, o.rust ? 0.8 : 1);
  if (o.hide !== false && B.hide) B.hide('bed', x, z, ry);
  B.box('metal', x, 0.42, z, 0.95, 0.08, 2.05, fr, { ry, solid: true });
  for (const [dx, dz] of [[-0.42, -0.95], [0.42, -0.95], [-0.42, 0.95], [0.42, 0.95]]) { const [a, b] = at(dx, dz); B.cyl('metal', a, 0.21, b, 0.025, 0.42, fr); B.cyl('metal', a, 0.05, b, 0.05, 0.05, C(0x222222), { rx: PI / 2 }); }
  const [hx, hz] = at(0, -1.02); B.box('metal', hx, 0.75, hz, 0.95, 0.65, 0.05, fr, { ry });
  const [fx, fz] = at(0, 1.02); B.box('metal', fx, 0.62, fz, 0.95, 0.4, 0.05, fr, { ry });
  const [mx, mz] = at(0, 0.05); B.box('sheet', mx, 0.53, mz, 0.88, o.soaked ? 0.12 : 0.16, 1.9, o.soaked ? C(0x8d8f78) : [1, 1, 1], { ry });
  const [px, pz] = at(0, -0.78); B.box('sheet', px, 0.65, pz, 0.6, 0.1, 0.32, [1, 1, 0.97], { ry });
  if (o.rails) for (const sd of [-1, 1]) { const [a, b] = at(sd * 0.5, 0); B.box('metal', a, 0.78, b, 0.03, 0.03, 1.4, fr, { ry }); }
}
function chair(B, x, z, ry, col = 0x5f7f86, sc = 1) {
  B.box('paint', x, 0.42 * sc, z, 0.42 * sc, 0.05, 0.42 * sc, C(col), { ry, solid: true });
  const c = Math.cos(ry), s = Math.sin(ry); B.box('paint', x + 0.19 * s * sc, 0.68 * sc, z + 0.19 * c * sc, 0.42 * sc, 0.48 * sc, 0.04, C(col), { ry });
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.cyl('metal', x + (dx * c + dz * s) * 0.18 * sc, 0.2 * sc, z + (-dx * s + dz * c) * 0.18 * sc, 0.015, 0.4 * sc, C(0x666a66));
}
function table(B, x, z, w, d, h = 0.75, col = 0x8a7a5e) { B.box('wood', x, h, z, w, 0.04, d, C(col), { solid: true }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box('metal', x + sx * (w / 2 - 0.05), h / 2, z + sz * (d / 2 - 0.05), 0.04, h, 0.04, C(0x777a74)); }
function sink(B, x, z, ry) { const c = Math.cos(ry), s = Math.sin(ry); B.box('paint', x, 0.82, z, 0.55, 0.16, 0.42, C(0xe8e8e0), { ry, solid: true }); B.cyl('metal', x - 0.12 * s, 0.98, z - 0.12 * c, 0.015, 0.18, C(0xaaaaaa)); B.box('paint', x, 0.45, z, 0.1, 0.6, 0.1, C(0xcfcfc6), { ry }); }
function locker(B, x, z, ry, h = 1.8) { if (B.hide) B.hide('locker', x, z, ry); B.box('locker', x, h / 2, z, 0.5, h, 0.5, [0.9, 0.95, 0.95], { ry, solid: true, uvm: 0.8 }); }
function clock(B, x, y, z, ry, sc = 1) { B.cyl('paint', x, y, z, 0.17 * sc, 0.05, C(0xefeee2), { rx: PI / 2, rz: 0, ry, seg: 16 }); B.cyl('paint', x, y, z, 0.185 * sc, 0.04, C(0x2a2a2a), { rx: PI / 2, ry, seg: 16 }); const c = Math.cos(ry), s = Math.sin(ry); B.box('paint', x + 0.03 * s, y + 0.06 * sc, z + 0.03 * c, 0.012, 0.12 * sc, 0.012, C(0x111111), { ry, rz: 0.1 }); B.box('paint', x + 0.035 * s, y - 0.04 * sc, z + 0.035 * c, 0.01, 0.15 * sc, 0.01, C(0x111111), { ry, rz: 2.6 }); }
// Wall vines: leaves hugging a wall from (ax,az) to (bx,bz), normal (nx,nz), up to height h.
function vines(B, ax, az, bx, bz, nx, nz, n, h = 2.6, y0 = 0) {
  const ry = Math.atan2(nx, nz);
  B.leaves(n, r => { const t = r(), y = y0 + Math.pow(r(), 0.7) * h; return { x: ax + (bx - ax) * t + nx * (0.04 + r() * 0.12), y, z: az + (bz - az) * t + nz * (0.04 + r() * 0.12), s: 0.25 + r() * 0.35, ry: ry + (r() - 0.5) * 0.8, rx: -0.4 + r() * 0.5, tile: r() < 0.6 ? 3 : Math.floor(r() * 3) }; });
}
function clump(B, x, z, rad, n, hmax = 1.2, big = 1) {
  B.leaves(n, r => { const a = r() * 6.28, d = Math.sqrt(r()) * rad; return { x: x + Math.cos(a) * d, y: 0.08 + r() * hmax * (1 - d / rad * 0.6), z: z + Math.sin(a) * d, s: (0.35 + r() * 0.5) * big, rx: -1.2 + r() * 0.9, tile: Math.floor(r() * 3) }; });
}
function hanging(B, x0, z0, x1, z1, y, n, len = 1.2) {
  // strands: a thin dark stem from the ceiling with leaves along it, longer and denser on later nights
  const strands = Math.max(0, Math.round(n / 7));
  for (let k = 0; k < strands; k++) {
    const x = x0 + B.r() * (x1 - x0), z = z0 + B.r() * (z1 - z0), l = len * (0.4 + B.r() * 0.8);
    B.box('paint', x, y - l / 2, z, 0.006, l, 0.006, C(0x2f4a22));
    B.leaves(7, r => ({ x: x + (r() - 0.5) * 0.12, y: y - r() * l, z: z + (r() - 0.5) * 0.12, s: 0.14 + r() * 0.16, rx: 0.2 + r() * 0.5, tile: 3 }));
  }
}
function drawing(B, x, y, z, ry, col) { B.box('paint', x, y, z, 0.32, 0.42, 0.01, C(0xefe9d8), { ry }); const c = Math.cos(ry), s = Math.sin(ry); B.box('paint', x + 0.008 * s, y + 0.02, z + 0.008 * c, 0.18, 0.18, 0.004, C(col), { ry }); }
// a deterministic shuffle: every run (seed) draws the loop changes in a different order
function shuffled(arr, seed) { const a = arr.slice(); let x = (seed * 2654435761) >>> 0; for (let i = a.length - 1; i > 0; i--) { x = (Math.imul(x ^ (x >>> 15), 2246822519) + 3266489917) >>> 0; const j = x % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// a lit space behind glass that no door leads to
function diorama(B, x0, z0, x1, z1, y0, h, o = {}) {
  const fl = o.floor || 'pooltile', wl = o.wall || 'poolwall';
  B.flat(fl, x0, z0, x1, z1, () => y0, true, { s: 1 }); B.flat(wl, x0, z0, x1, z1, () => y0 + h, false, { s: 1 });
  B.wall(wl, x0, z0, x1, z0, y0, y0 + h, 0, 1, { su: 1, sv: o.sv ?? 1, floorY: y0, ceilY: y0 + h, vBase: y0 });
  B.wall(wl, x1, z1, x0, z1, y0, y0 + h, 0, -1, { su: 1, sv: o.sv ?? 1, floorY: y0, ceilY: y0 + h, vBase: y0 });
  B.wall(wl, x0, z1, x0, z0, y0, y0 + h, 1, 0, { su: 1, sv: o.sv ?? 1, floorY: y0, ceilY: y0 + h, vBase: y0 });
  B.wall(wl, x1, z0, x1, z1, y0, y0 + h, -1, 0, { su: 1, sv: o.sv ?? 1, floorY: y0, ceilY: y0 + h, vBase: y0 });
  const ax = (x1 - x0) > (z1 - z0) ? 'x' : 'z', box = [x0, z0, x1, z1];
  for (let t = 0.2; t < 1; t += 0.3) B.fixture(ax === 'x' ? x0 + (x1 - x0) * t : (x0 + x1) / 2, y0 + h - 0.06, ax === 'z' ? z0 + (z1 - z0) * t : (z0 + z1) / 2, ax === 'x' ? 'z' : 'x', 1.0, { box, I: 1.3, bad: 0.05 });
  if (o.build) o.build(B);
}
// a root: a bent chain of short tapering segments, crawling from (x,y,z) in a direction, drooping
function root(B, x, y, z, ang, len, r0 = 0.06, droop = 0.35, col = 0x2e2618) {
  let px = x, py = y, pz = z, a = ang, pitch = -0.1, r = r0; const n = Math.max(3, Math.round(len / 0.35));
  for (let i = 0; i < n; i++) {
    const L = len / n; a += (B.r() - 0.5) * 0.7; pitch = Math.max(-1.4, pitch - droop * (0.5 + B.r()) * 0.5);
    const dx = Math.cos(a) * Math.cos(pitch) * L, dz = Math.sin(a) * Math.cos(pitch) * L, dy = Math.sin(pitch) * L;
    const mx = px + dx / 2, my = py + dy / 2, mz = pz + dz / 2;
    const yaw = Math.atan2(dx, dz), tilt = Math.acos(Math.max(-1, Math.min(1, dy / L)));
    B.cyl('wood', mx, my, mz, r, L * 1.08, C(col), { r2: r * 0.85, seg: 5, rx: tilt, ry: yaw, eo: 'YXZ' });
    px += dx; py += dy; pz += dz; r *= 0.88;
  }
}
function pipe(B, x0, z0, x1, z1, y, r = 0.06, col = 0x5a4a38) { const L = Math.hypot(x1 - x0, z1 - z0); B.cyl('metal', (x0 + x1) / 2, y, (z0 + z1) / 2, r, L, C(col), { rz: PI / 2, ry: -Math.atan2(z1 - z0, x1 - x0) }); }

// tube rows: along x or z through a rect, every 'step' metres
function tubes(B, x0, z0, x1, z1, y, axis, step, S, o = {}) {
  const night = S.night, bad = o.bad ?? [0.06, 0.18, 0.45, 0.6, 0.2][night - 1], deadP = o.dead ?? [0.04, 0.12, 0.55, 0.75, 0][night - 1];
  if (axis === 'x') { const n = Math.max(1, Math.floor((z1 - z0) / step)); for (let i = 0; i < n; i++) { const z = z0 + (i + 0.5) * (z1 - z0) / n; const r = B.r(); B.fixture((x0 + x1) / 2, y, z, 'x', o.len ?? 1.2, { bad: r < deadP ? 0 : bad * (0.5 + B.r()), dead: r < deadP, I: o.I, hidden: o.hidden }); } }
  else { const n = Math.max(1, Math.floor((x1 - x0) / step)); for (let i = 0; i < n; i++) { const x = x0 + (i + 0.5) * (x1 - x0) / n; const r = B.r(); B.fixture(x, y, (z0 + z1) / 2, 'z', o.len ?? 1.2, { bad: r < deadP ? 0 : bad * (0.5 + B.r()), dead: r < deadP, I: o.I, hidden: o.hidden }); } }
}

// ------------------------------------------------------------------------------------------ Ward C (Nights 1-4)
function wardC(n, S) {
  const TH = THEMES(n), G = GROW[n - 1], L = [];
  const def = (t) => { L.push(t); return t; };

  def({ id: 'station', theme: TH.ward, area: 'station', h: 3.0, rects: [{ x0: 2, z0: 11, x1: 12, z1: 21, windows: [{ side: 'W', at: 16.3, w: 1.0, y0: 1.3, y1: 2.05 }] }],
    portals: [{ id: 'e', side: 'E', x: 12, z: 16.5, w: 2.4, h: 2.4, door: 'arch' }, { id: 'n', side: 'N', x: 4, z: 11, w: 1.1, door: 'door', lock: S => !S.stairOpen, chain: true, reach: 1.3 }],
    place: { station: { x: 8.6, z: 16.5, r: 2.2 } },
    build(B, S) {
      // the counter faces the gallery: an L of desk, raised ledge, two chairs, monitor with the sticky note
      B.box('wood', 9.6, 0.5, 16.5, 0.7, 1.0, 5.6, C(0x6d5a44), { solid: true, uvm: 1 }); B.box('wood', 9.95, 1.12, 16.5, 0.3, 0.06, 5.8, C(0x8a7458));
      B.box('wood', 8.3, 0.5, 13.95, 3.3, 1.0, 0.7, C(0x6d5a44), { solid: true, uvm: 1 });
      B.box('paint', 9.4, 1.25, 17.6, 0.45, 0.33, 0.06, C(0x23272a), { ry: -PI / 2 }); B.box('paint', 9.42, 1.25, 17.6, 0.38, 0.27, 0.01, C(0x0c1612), { ry: -PI / 2 });
      B.box('paint', 9.36, 1.36, 17.4, 0.08, 0.08, 0.005, C(0xf3e36a), { ry: -PI / 2 }); // sticky note
      B.box('paint', 9.4, 1.03, 15.2, 0.32, 0.04, 0.45, C(0xd8d8cc)); // the drawer, slightly out
      chair(B, 8.6, 17.6, PI / 2, 0x3f5a5e); chair(B, 8.4, 15.1, PI / 2 + 0.4, 0x3f5a5e);
      for (let i = 0; i < 3; i++) B.box('paint', 2.35, 0.65, 12.2 + i * 0.6, 0.6, 1.3, 0.55, C(0x7b8478), { solid: true });
      B.box('paint', 2.05, 1.6, 18, 0.04, 0.9, 1.6, C(0x6e5a3a)); for (let i = 0; i < 6; i++) B.box('paint', 2.08, 1.4 + (i % 3) * 0.25, 17.4 + (i % 4) * 0.35, 0.01, 0.2, 0.15, C([0xe8e0c8, 0xf3e36a, 0xd9c6e8, 0xc8e0e8][i % 4]));
      sink(B, 2.3, 20.2, PI / 2); clock(B, 2.05, 2.3, 14.4, PI / 2);
      // an impossible sightline: the wired window behind the station looks into a lit, tiled corridor. There is nothing west of the ward but forest.
      B.box('glass', 2.0, 1.67, 16.3, 0.02, 0.75, 1.0, [1, 1, 1]);
      diorama(B, -14, 15.55, 1.98, 17.05, 0, 2.6, { build: (B) => { B.box('paint', -13.9, 1.05, 16.3, 0.05, 2.1, 0.9, C(0x9cc9c0)); if (S.night >= 3) B.box('paint', -6, 0.006, 16.3, 0.4, 0.004, 0.25, C(0x0c0c0c)); } });
      B.sign('WARD C', 6.5, 2.55, 11.02, 0, 1.2, 0.3);
      tubes(B, 3, 11, 11.5, 21, 2.95, 'x', 3.3, S);
      vines(B, 2.02, 11, 2.02, 21, 1, 0, 120 * G, 2.8); vines(B, 2, 20.98, 12, 20.98, 0, -1, 80 * G, 2.6); clump(B, 3.2, 20, 1.2, 60 * G);
      hanging(B, 3, 11.5, 11.5, 20.5, 3.0, 50 * G, 1.4 * G + 0.2);
    } });

  def({ id: 'sluice', theme: TH.sluice, area: 'sluice', h: 3.0, rects: [{ x0: 2, z0: 21, x1: 12, z1: 28.5 }],
    portals: [{ id: 'e', side: 'E', x: 12, z: 25, w: 1.1, door: 'door', window: true }],
    place: { sluice: { x: 7, z: 24.7, r: 2.5 } },
    build(B, S) {
      for (let i = 0; i < 3; i++) sink(B, 2.35, 22.2 + i * 1.1, PI / 2);
      B.box('metal', 6, 0.5, 21.35, 2.2, 1.0, 0.6, C(0xb9bdb8), { solid: true }); B.box('metal', 9.5, 0.9, 21.35, 1, 1.8, 0.6, C(0xa6aaa4), { solid: true }); // bedpan washer
      for (let k = 0; k < 4; k++) B.box('metal', 6, 1.4 + k * 0.4, 28.2, 3.5, 0.03, 0.45, C(0xb0b4ae));
      for (let k = 0; k < 9; k++) B.box('paint', 4.6 + k * 0.35, 1.48 + (k % 3) * 0.4, 28.15, 0.22, 0.12, 0.3, C([0xdad8c8, 0x9fb7c9, 0xe4d7a8][k % 3]));
      B.box('paint', 3.5, 0.45, 27.7, 0.6, 0.9, 0.5, C(0x51715f), { solid: true }); // laundry skip
      B.box('paint', 2.02, 1.7, 26.5, 0.01, 0.9, 1.4, C(0x7f8f7a)); // mirror (dull)
      tubes(B, 3, 21, 11.5, 28.5, 2.95, 'x', 3.0, S, { bad: 0.02, dead: 0 });   // the only room where the light holds
    } });

  def({ id: 'dayroom', theme: TH.dayroom, area: 'dayroom', h: 3.0, rects: [{ x0: 2, z0: 28.5, x1: 12, z1: 42, sides: { W: 'louvre', S: 'louvre' }, skylights: [{ x0: 5, z0: 37, x1: 8, z1: 40 }] }],
    portals: [{ id: 'e', side: 'E', x: 12, z: 33, w: 1.8, door: 'door', double: true, lock: S => S.shrink && S.night >= 4, chain: S => S.shrink && S.night >= 4 }],
    place: { dayroom: { x: 6, z: 35, r: 3 }, tv: { x: 3.0, z: 35, y: 1.2, r: 1 } },
    build(B, S) {
      B.box('wood', 2.6, 0.45, 35, 0.6, 0.9, 1.4, C(0x5a4632), { solid: true });                        // TV stand
      B.box('paint', 2.75, 1.17, 35, 0.6, 0.55, 0.7, C(0x2b2d2a), { solid: false });                    // CRT
      B.box('panel', 3.06, 1.18, 35, 0.01, 0.42, 0.55, [1, 1, 1]);                                       // screen glow (flickers with time)
      for (let i = 0; i < 6; i++) chair(B, 5.2 + (i % 3) * 0.9, 33.6 + Math.floor(i / 3) * 2.2, -PI / 2 + (i * 0.37 % 0.5), [0xd47a4a, 0x6aa0c8, 0xe2c64a, 0x7cb86a][i % 4], 0.75);
      table(B, 8.6, 38.8, 1.6, 1.0, 0.55, 0x9a8a68); table(B, 8.6, 30.6, 1.6, 1.0, 0.55, 0x9a8a68);
      B.box('wood', 11.7, 0.9, 39.5, 0.5, 1.8, 2.4, C(0x6a5440), { solid: true });                       // bookcase
      for (let k = 0; k < 14; k++) B.box('paint', 11.45, 0.35 + Math.floor(k / 5) * 0.55, 38.5 + (k % 5) * 0.45, 0.06, 0.3, 0.32, C([0xc8463a, 0x3a6ec8, 0xe2c64a, 0x4ab86a, 0xefe9d8][k % 5]));
      B.box('paint', 4, 0.3, 41.5, 1.0, 0.6, 0.6, C(0x3f7fb0), { solid: true });                          // toy box
      for (let i = 0; i < 12; i++) drawing(B, 3.2 + i * 0.68, 1.75 + (i % 2) * 0.3, 28.52, 0, [0xc83a3a, 0x3a3ac8, 0x0c0c0c, 0xe2a63a, 0x3ac85a][i % 5]); // the wall of drawings
      tubes(B, 3, 28.5, 11.5, 42, 2.95, 'x', 3.4, S);
      vines(B, 2.02, 28.5, 2.02, 42, 1, 0, 160 * G, 2.8); vines(B, 2, 41.98, 12, 41.98, 0, -1, 140 * G, 2.6);
      clump(B, 2.8, 41, 1.4, 90 * G); clump(B, 11, 29.2, 0.9, 40 * G);
      B.rainBox(0.6, 28.5, 1.95, 42, -0.3, 120); B.rainBox(2, 42.05, 12, 43.4, -0.3, 120);
      B.box('sky', 0.4, 1.6, 35.25, 0.02, 3.4, 13.5, [1, 1, 1]); B.box('sky', 7, 1.6, 43.6, 10, 3.4, 0.02, [1, 1, 1]);
    } });

  // the gallery: a ring around the courtyard, timber ceiling, parapet on the courtyard side, rain and jungle beyond
  const court = (B, side, a0, a1, fixed, S) => {
    // side: which side of the gallery faces the courtyard. Leaves and rain in a 2.4 m strip, then a black wall of jungle.
    const into = { E: [1, 0], W: [-1, 0], N: [0, -1], S: [0, 1] }[side], along = side === 'N' || side === 'S';
    const P = (a, d) => along ? [a, fixed + into[1] * d] : [fixed + into[0] * d, a];
    for (let k = 0; k < 3; k++) {
      const [x0, z0] = P(a0, 0.1), [x1, z1] = P(a1, 2.6);
      B.leaves(260 * (0.5 + G), r => { const a = a0 + r() * (a1 - a0), d = 0.25 + r() * 2.4, [x, z] = P(a, d); return { x, y: r() * 2.6 * (0.6 + d / 3), z, s: 0.4 + r() * 0.7, rx: -1.1 + r() * 1.6, tile: Math.floor(r() * 3) }; });
      void x0; void z0; void x1; void z1;
    }
    const nG = S.night >= 4 ? 14 : S.night >= 3 ? 4 : 0;   // peenie wallies, brighter and more of them as he comes closer
    for (let k = 0; k < nG * Math.abs(a1 - a0) / 6; k++) { const [x, z] = P(a0 + B.r() * (a1 - a0), 0.4 + B.r() * 2.2); B.glow(x, 0.4 + B.r() * 2.2, z, 0.03 + B.r() * 0.03); }
    const [rx0, rz0] = P(a0, 0.15), [rx1, rz1] = P(a1, 2.6); B.rainBox(Math.min(rx0, rx1), Math.min(rz0, rz1), Math.max(rx0, rx1), Math.max(rz0, rz1), -0.2, Math.round(Math.abs(a1 - a0) * 26));
    B.leafFall(Math.min(rx0, rx1), Math.min(rz0, rz1), Math.max(rx0, rx1), Math.max(rz0, rz1), 0, 3.4, Math.round(Math.abs(a1 - a0) * (1.6 + S.night * 0.5)));
    const [bx, bz] = P((a0 + a1) / 2, 2.9);
    B.box('dark', bx, 3, bz, along ? a1 - a0 : 0.05, 7, along ? 0.05 : a1 - a0, [1, 1, 1]);
    // ground of the courtyard strip (mud), slightly lower
    const [gx, gz] = P((a0 + a1) / 2, 1.45); B.box('concrete', gx, -0.25, gz, along ? a1 - a0 : 2.9, 0.1, along ? 2.9 : a1 - a0, C(0x2c3322));
    // posts
    for (let a = a0 + 1.5; a < a1 - 0.5; a += 3) { const [x, z] = P(a, -0.08); B.box('wood', x, 1.5, z, 0.18, 3, 0.18, C(0x5a4632)); }
  };
  const galFix = (B, x0, z0, x1, z1, axis, S) => tubes(B, x0, z0, x1, z1, 2.95, axis, 3.6, S, { len: 1.2 });
  def({ id: 'galW', theme: TH.gallery, area: 'gallery', h: 3.0, rects: [{ x0: 12, z0: 14, x1: 15, z1: 39, sides: { E: 'parapet' } }],
    portals: [{ id: 'n', side: 'N', x: 13.5, z: 14, w: 3, h: 2.7, frame: false }, { id: 's', side: 'S', x: 13.5, z: 39, w: 3, h: 2.7, frame: false },
      { id: 'st', side: 'W', x: 12, z: 16.5, w: 2.4, h: 2.4, frame: false }, { id: 'sl', side: 'W', x: 12, z: 25, w: 1.1, door: 'door', window: true }, { id: 'dr', side: 'W', x: 12, z: 33, w: 1.8, door: 'door', double: true, lock: S => S.shrink && S.night >= 4, chain: S => S.shrink && S.night >= 4 }],
    place: { gallery: { x: 13.5, z: 26, r: 3 }, hale1: { x: 13.5, z: 21, r: 1.5 } },
    surface: (x, z) => x > 14.3 ? 'wetleaves' : 'tile',
    build(B, S) {
      if (S.night === 1) { B.box('metal', 14.2, 0.45, 19.6, 0.55, 0.06, 0.9, C(0x9a9e98), { solid: true }); B.box('metal', 14.2, 0.85, 19.6, 0.55, 0.04, 0.9, C(0x9a9e98)); for (const [dx, dz] of [[-0.24, -0.4], [0.24, -0.4], [0.24, 0.4], [-0.24, 0.4]]) B.cyl('metal', 14.2 + dx, 0.45, 19.6 + dz, 0.015, 0.9, C(0x777a74)); B.cyl('paint', 14.1, 0.92, 19.4, 0.045, 0.1, C(0xefe8d6)); B.cyl('paint', 14.3, 0.92, 19.75, 0.045, 0.1, C(0xefe8d6)); B.cyl('water', 14.1, 0.97, 19.4, 0.04, 0.004, [1, 1, 1]); }  // Hale's tea trolley, two cups, pond water skin
      if (S.night >= 3) for (let k = 0; k < 14; k++) B.box('paint', 12.4 + k * 0.19, 0.006, 25.1 + (k % 2 ? 0.12 : -0.12) + k * 0.25, 0.08, 0.003, 0.15, C(0x101410), { ry: -0.9 }); // small wet footprints from the sluice, into the courtyard
      if (S.night >= 4) for (let z = 27; z < 37; z += 1.4) { B.cyl('metal', 12.4, 0.95, z, 0.015, 1.9, C(0x9a9e98)); B.cyl('metal', 12.4, 0.03, z, 0.18, 0.03, C(0x555555), { seg: 5 }); B.box('glass', 12.48, 1.75, z, 0.08, 0.2, 0.12, [1, 1, 1]); } // a row of drip stands
      court(B, 'E', 14, 39, 15, S); galFix(B, 12, 14, 15, 39, 'z', S); B.sign('SLUICE', 12.03, 2.35, 25, PI / 2, 0.7, 0.2); B.sign('DAY ROOM', 12.03, 2.35, 33, PI / 2, 0.9, 0.2); vines(B, 12.02, 14, 12.02, 39, 1, 0, 200 * G, 2.6); } });
  def({ id: 'gNW', theme: TH.gallery, area: 'gallery', h: 3.0, rects: [{ x0: 12, z0: 11, x1: 15, z1: 14, sides: { N: 'louvre' } }],
    portals: [{ id: 's', side: 'S', x: 13.5, z: 14, w: 3, h: 2.7, frame: false }, { id: 'e', side: 'E', x: 15, z: 12.5, w: 3, h: 2.7, frame: false }],
    surface: () => 'tile',
    build(B, S) { B.fixture(13.5, 2.95, 12.5, 'x', 1.2, { bad: 0.2 * n }); B.rainBox(12, 9.6, 15, 10.9, -0.3, 60); B.box('sky', 13.5, 1.6, 9.4, 3, 3.2, 0.02, [1, 1, 1]); clump(B, 12.6, 13.4, 0.6, 30 * G); } });
  def({ id: 'galN', theme: TH.gallery, area: 'gallery', h: 3.0, rects: [{ x0: 15, z0: 11, x1: 26, z1: 14, sides: { N: 'louvre', S: 'parapet' }, skylights: [{ x0: 19.5, z0: 11.7, x1: 22.5, z1: 13.3 }] }],
    portals: [{ id: 'w', side: 'W', x: 15, z: 12.5, w: 3, h: 2.7, frame: false }, { id: 'e', side: 'E', x: 26, z: 12.5, w: 3, h: 2.7, frame: false }],
    surface: (x, z) => z > 13.3 ? 'wetleaves' : 'tile',
    build(B, S) { court(B, 'S', 15, 26, 14, S); galFix(B, 15, 11, 26, 14, 'x', S);
      // someone has been walking on the glass over the gallery (night 3), and on night 4 something was dragged across it
      if (S.night >= 3) for (let i = 0; i < 4; i++) B.decal(5, 19.9 + i * 0.7, 3.633, 12.2 + (i % 2) * 0.35, 'floor', PI / 2, 0.45, 0.45, 0, 0.5);
      if (S.night >= 4) B.decal(7, 21.2, 3.634, 12.6, 'floor', 0.3, 1.4, 0.7, 0, 0.6); B.rainBox(15, 9.6, 26, 10.9, -0.3, 160); B.box('sky', 20.5, 1.6, 9.4, 11, 3.2, 0.02, [1, 1, 1]); } });
  def({ id: 'gNE', theme: TH.gallery, area: 'gallery', h: 3.0, rects: [{ x0: 26, z0: 11, x1: 29, z1: 14 }],
    portals: [{ id: 'w', side: 'W', x: 26, z: 12.5, w: 3, h: 2.7, frame: false }, { id: 's', side: 'S', x: 27.5, z: 14, w: 3, h: 2.7, frame: false },
      { id: 'wardc', side: 'N', x: 27.5, z: 11, w: 2.0, door: 'door', double: true, window: true, lock: S => !S.lobbyOpen, chain: S => !S.lobbyOpen }],
    place: { doors: { x: 27.5, z: 11.8, r: 1.5 } },
    build(B, S) { if (S.night >= 4) { for (let i = 0; i < 6; i++) chair(B, 26.8 + (i % 3) * 0.6, 11.5 + (i > 2 ? 0.1 : 0), (i * 1.7) % 6.28, 0x5f7f86); for (let i = 0; i < 3; i++) B.box('paint', 27 + i * 0.5, 1.0 + i * 0.12, 11.4, 0.45, 0.06, 0.45, C(0x5f7f86), { rz: 0.4 * i, ry: i }); } B.sign('WARD C', 27.5, 2.55, 11.03, 0, 1.1, 0.3); B.sign('NO EXIT', 27.5, 2.3, 11.03, 0, 0.7, 0.14, { bg: '#b8312a', fg: '#f2eee0' }); B.fixture(27.5, 2.95, 12.5, 'z', 1.2, { bad: 0.15 * n }); vines(B, 28.98, 11, 28.98, 14, -1, 0, 60 * G); } });
  // east side: four segments with the room doors, and identical spare segments that get spliced in
  const eastSeg = (id, z0, z1, room, doorZ, label, extra) => def({ id, theme: TH.gallery, area: 'gallery', h: 3.0, rects: [{ x0: 26, z0, x1: 29, z1, sides: { W: 'parapet' } }],
    portals: [{ id: 'n', side: 'N', x: 27.5, z: z0, w: 3, h: 2.7, frame: false }, { id: 's', side: 'S', x: 27.5, z: z1, w: 3, h: 2.7, frame: false },
      ...(room ? [{ id: room, side: 'E', x: 29, z: doorZ, w: 1.1, door: extra ? 'locked' : 'door', window: true }] : [])],
    surface: (x) => x < 26.7 ? 'wetleaves' : 'tile',
    build(B, S) {
      if (id === 'galE1' && S.night >= 3) bed(B, 28.35, 18.2, 0.15, { soaked: true, rails: true });       // a bed left in the gallery, nobody in it
      court(B, 'W', z0, z1, 26, S); galFix(B, 26, z0, 29, z1, 'z', S); vines(B, 28.98, z0, 28.98, z1, -1, 0, 120 * G, 2.6);
      if (room) {
        B.sign(label, 28.97, 2.4, doorZ, -PI / 2, 0.36, 0.22);
        // call-bell light above the door: dark red glass, lit by the core when a bell rings
        B.box('paint', 28.93, 2.72, doorZ, 0.1, 0.12, 0.26, C(extra ? 0x3a1210 : 0x6a1a16));
      }
    } });
  eastSeg('galE1', 14, 20, 'r9', 16, '9'); eastSeg('galE2', 20, 27, 'r10', 23, '10'); eastSeg('galE3', 27, 33, 'r11', 30, '11'); eastSeg('galE4', 33, 39, 'r12', 36.5, '12');
  for (let k = 1; k <= 4; k++) eastSeg('galX' + k, 0, 6, 'x', 3, ' ', true);
  def({ id: 'gSE', theme: TH.gallery, area: 'gallery', h: 3.0, rects: [{ x0: 26, z0: 39, x1: 29, z1: 42, sides: { S: 'louvre' } }],
    portals: [{ id: 'n', side: 'N', x: 27.5, z: 39, w: 3, h: 2.7, frame: false }, { id: 'w', side: 'W', x: 26, z: 40.5, w: 3, h: 2.7, frame: false }],
    build(B, S) { B.fixture(27.5, 2.95, 40.5, 'x', 1.2, { bad: 0.25 * n }); B.rainBox(26, 43.1, 29, 44.4, -0.3, 60); B.box('sky', 27.5, 1.6, 44.6, 3, 3.2, 0.02, [1, 1, 1]); clump(B, 28.4, 41.4, 0.6, 30 * G); } });
  def({ id: 'galS', theme: TH.gallery, area: 'gallery', h: 3.0, rects: [{ x0: 15, z0: 39, x1: 26, z1: 42, sides: { S: 'louvre', N: 'parapet' } }],
    portals: [{ id: 'e', side: 'E', x: 26, z: 40.5, w: 3, h: 2.7, frame: false }, { id: 'w', side: 'W', x: 15, z: 40.5, w: 3, h: 2.7, frame: false }],
    surface: (x, z) => z < 39.7 ? 'wetleaves' : 'tile',
    place: { verandah: { x: 20.5, z: 41.5, r: 3 } },
    build(B, S) {
      if (S.night >= 2) { B.box('fabric', 25.3, 0.5, 41.4, 0.5, 0.06, 0.5, C(0x2a2e2a), { ry: PI / 2 }); B.box('fabric', 25.55, 0.8, 41.4, 0.06, 0.55, 0.5, C(0x2a2e2a)); for (const dz of [-0.3, 0.3]) B.cyl('metal', 25.3, 0.32, 41.4 + dz, 0.3, 0.03, C(0x777a74), { rx: PI / 2, ry: PI / 2, seg: 12, open: true }); B.solidBox(25.3, 41.4, 0.7, 0.7); } // a wheelchair facing the wall
      court(B, 'N', 15, 26, 39, S); galFix(B, 15, 39, 26, 42, 'x', S); B.rainBox(15, 43.1, 26, 44.4, -0.3, 160); B.box('sky', 20.5, 1.6, 44.6, 11, 3.2, 0.02, [1, 1, 1]); } });
  def({ id: 'gSW', theme: TH.gallery, area: 'gallery', h: 3.0, rects: [{ x0: 12, z0: 39, x1: 15, z1: 42, sides: { S: 'louvre' } }],
    portals: [{ id: 'e', side: 'E', x: 15, z: 40.5, w: 3, h: 2.7, frame: false }, { id: 'n', side: 'N', x: 13.5, z: 39, w: 3, h: 2.7, frame: false }],
    build(B, S) { B.fixture(13.5, 2.95, 40.5, 'x', 1.2, { bad: 0.3 * n }); B.rainBox(12, 43.1, 15, 44.4, -0.3, 60); B.box('sky', 13.5, 1.6, 44.6, 3, 3.2, 0.02, [1, 1, 1]); clump(B, 12.6, 41.4, 0.7, 40 * G); } });

  // the side rooms. Same size, so a door can open onto any of them.
  const room = (id, z0, z1, doorZ, num, o = {}) => def({ id, theme: TH.ward, area: id, h: 3.0, rects: [{ x0: 29, z0, x1: 37, z1, sides: { E: 'louvre' } }],
    portals: [{ id: 'door', side: 'W', x: 29, z: doorZ, w: 1.1, door: 'door', window: true }],
    place: { [id.replace('r', 'room')]: { x: 33, z: (z0 + z1) / 2, r: 2.6 } },
    surface: (x, z) => (S.night >= 3 && (x > 35.5 || z > z1 - 1)) ? 'leaves' : 'tile',
    build(B, S) {
      const g = Math.min(1, G * (o.grow ?? 1));
      bed(B, 34.2, (z0 + z1) / 2, PI / 2, { soaked: S.night >= 2, rails: true });
      B.box('paint', 34.2, 0.45, z0 + 0.5, 0.5, 0.9, 0.45, C(0xc9c6b4), { solid: true }); // bedside locker
      chair(B, 31.5, z1 - 0.8, PI * 0.8, 0x5f7f86); sink(B, 29.4, z1 - 0.6, -PI / 2);
      B.box('metal', 34.2, 2.6, (z0 + z1) / 2, 0.03, 0.03, 2.6, C(0x999999)); for (let f = 0; f < 6; f++) B.box('fabric', 34.2 + (f % 2 ? 0.07 : -0.07), 1.5, z0 + 0.35 + f * 0.16, 0.02, 2.1, 0.19, C(0x8fb0b4), { ry: f % 2 ? 0.6 : -0.6 }); // curtain pulled back to the wall
      B.box('paint', 29.08, 2.0, doorZ + 1.0, 0.04, 0.3, 0.2, C(0xe0ddd0)); B.box('paint', 29.1, 2.0, doorZ + 1.0, 0.05, 0.08, 0.08, C(0x8a1a16)); // call bell button
      tubes(B, 30, z0, 36, z1, 2.95, 'x', 3.5, S);
      vines(B, 36.98, z0, 36.98, z1, -1, 0, 220 * g, 2.9); vines(B, 29, z0 + 0.02, 37, z0 + 0.02, 0, 1, 90 * g); clump(B, 36.2, z1 - 0.8, 1.0, 70 * g);
      hanging(B, 33, z0 + 0.5, 36.8, z1 - 0.5, 3.0, 60 * g, 1.6 * g + 0.2);
      B.rainBox(37.05, z0, 38.4, z1, -0.3, 80); B.box('sky', 38.6, 1.6, (z0 + z1) / 2, 0.02, 3.2, z1 - z0, [1, 1, 1]);
      if (o.extra) o.extra(B, S);
    } });
  room('r9', 12, 19.5, 16, '9', { extra: (B) => B.box('paint', 35.2, 0.92, 15.4, 0.08, 0.1, 0.08, C(0xefeee6)) });            // paper cup with the drawing
  room('r10', 19.5, 26.5, 23, '10', { grow: 1.4 });
  room('r11', 26.5, 33.5, 30, '11');
  // Room 12: a small door, a smaller vestibule, and a room far too big for the building. The two vestibule doors never open together.
  def({ id: 'r12', theme: TH.ward, area: 'room12', h: 2.6, rects: [{ x0: 29, z0: 35.3, x1: 31.6, z1: 37.7 }],
    portals: [{ id: 'door', side: 'W', x: 29, z: 36.5, w: 1.1, door: 'door', window: true, airlock: 'a', reach: 1.25 }, { id: 'in', side: 'E', x: 31.6, z: 36.5, w: 1.1, door: 'door', airlock: 'a', reach: 1.25, doorColor: [0.55, 0.6, 0.58] }],
    build(B, S) { B.fixture(30.3, 2.55, 36.5, 'x', 0.6, { bad: 0.6 }); sink(B, 30.3, 35.6, 0); B.box('paint', 30.3, 1.6, 35.32, 0.5, 0.6, 0.01, C(0x6f7a6e)); vines(B, 29, 37.68, 31.6, 37.68, 0, -1, 40 * G); } });
  def({ id: 'r12big', theme: TH.ward, area: 'room12', h: 3.4, rects: [{ x0: 31.6, z0: 30, x1: 47.6, z1: 43, sides: { E: 'louvre', S: 'louvre' } }],
    portals: [{ id: 'v', side: 'W', x: 31.6, z: 36.5, w: 1.1, door: 'door', airlock: 'b', reach: 1.25, doorColor: [0.55, 0.6, 0.58] }],
    place: { room12: { x: 44.2, z: 36.5, r: 2.4 } },
    surface: (x, z) => (x > 40 || S.night >= 2) ? 'wetleaves' : 'tile',
    build(B, S) {
      const g = Math.min(1, G * 1.8 + 0.2);
      for (let i = 0; i < 5; i++) { bed(B, 34.5 + i * 2.4, 31.6, 0, { soaked: true, rust: true }); bed(B, 34.5 + i * 2.4, 41.4, PI, { soaked: true, rust: true }); }
      bed(B, 44.2, 36.5, PI / 2, { soaked: true, rails: true });                                                            // hers, alone at the far end
      B.box('paint', 43.4, 0.66, 36.5, 0.05, 0.02, 0.18, C(0xeeeeee));                                                       // the wristband on the pillow
      if (S.night >= 2) { B.cyl('fabric', 44.6, 0.72, 36.3, 0.13, 0.2, C(0x5a3f66), { seg: 10 }); for (let a = 0; a < 6; a++) B.cyl('fabric', 44.6 + Math.cos(a) * 0.2, 0.62, 36.3 + Math.sin(a) * 0.2, 0.03, 0.22, C(0x5a3f66), { rz: PI / 2, ry: -a }); B.box('paint', 44.6, 0.86, 36.3, 0.28, 0.05, 0.12, C(0x2a2018)); } // the octopus plushie, soaked, in his deerstalker
      tubes(B, 32.5, 30, 47, 43, 3.35, 'z', 3.2, S, { dead: 0.5 + 0.1 * S.night, bad: 0.6 });
      vines(B, 47.58, 30, 47.58, 43, -1, 0, 520 * g, 3.3); vines(B, 31.6, 42.98, 47.6, 42.98, 0, -1, 420 * g, 3.2); vines(B, 31.6, 30.02, 47.6, 30.02, 0, 1, 300 * g, 3.2);
      clump(B, 46.5, 42, 2.2, 260 * g, 1.6); clump(B, 46.6, 31, 1.6, 160 * g, 1.4); clump(B, 39.5, 36.5, 1.0, 60 * g, 0.4);
      hanging(B, 32, 30.5, 47.4, 42.5, 3.4, 420 * g, 2.0);
      B.rainBox(47.65, 30, 49, 43, -0.3, 260); B.rainBox(31.6, 43.05, 47.6, 44.4, -0.3, 260); B.leafFall(33, 31, 46, 42, 0, 3.3, 14);
      B.box('sky', 49.2, 1.7, 36.5, 0.02, 3.4, 13, [1, 1, 1]); B.box('sky', 39.6, 1.7, 44.6, 16, 3.4, 0.02, [1, 1, 1]);
      B.sign('12', 31.63, 2.2, 36.5, PI / 2, 0.36, 0.22);
    } });

  // the stairwell: a landing behind the station's chained door, and a switchback down to B1
  L.push(...stairs('w', 1, TH.stair, S, { topDoorTo: 'station', bottomName: 'b1', topExtra: n === 4 ? LURE_STAIR_WINDOW : undefined }));
  // ---------------------------------------------------------------- the main lobby, beyond the Ward C doors
  // Built from reference of mid-century public hospital entrance halls: terrazzo with brass strips, two-tone gloss
  // paint with a bumper rail, a suspended acoustic ceiling with missing and stained tiles, an enquiries counter behind
  // a glass screen with a speaking grille, rows of linked beam seating facing it, a take-a-number dispenser,
  // hanging direction signs, a hooded pay phone, a dead vending machine, a glazed entrance screen onto a wet canopy.
  def({ id: 'lobby', theme: TH.ward, area: 'lobby', h: 3.4, dressItems: false,
    rects: [{ x0: 0, z0: 0, x1: 16, z1: 12, windows: [{ side: 'N', at: 8, w: 5.2, y0: 0.06, y1: 2.6 }], skylights: [{ x0: 6, z0: 4, x1: 10, z1: 8 }] }],
    portals: [{ id: 'ward', side: 'S', x: 8, z: 12, w: 2.0, door: 'door', double: true, window: true }],
    place: { lobby: { x: 8, z: 7, r: 4 }, enquiries: { x: 2.6, z: 5, r: 1.5 }, entrance: { x: 8, z: 0.8, r: 1.5 }, pharmacy: { x: 13.6, z: 0.9, r: 1.2 } },
    build(B, S) {
      const brass = C(0x8a7a48), green = C(0x2f5a46), cream = C(0xd8d4b8);
      // floor: brass divider strips every 1.5 m
      for (let x = 1.5; x < 16; x += 1.5) B.box('metal', x, 0.002, 6, 0.012, 0.004, 12, brass);
      for (let z = 1.5; z < 12; z += 1.5) B.box('metal', 8, 0.002, z, 16, 0.004, 0.012, brass);
      // two-tone walls: gloss green dado to 1.2 m, a timber bumper rail at 0.9 m
      const dado = (x0, z0, x1, z1, nx, nz) => { const L = Math.hypot(x1 - x0, z1 - z0), cx = (x0 + x1) / 2 + nx * 0.006, cz = (z0 + z1) / 2 + nz * 0.006, ry = Math.atan2(x1 - x0, z1 - z0) + PI / 2;
        B.box('paint', cx, 0.6, cz, L, 1.2, 0.01, green, { ry }); B.box('paint', cx + nx * 0.006, 1.205, cz + nz * 0.006, L, 0.03, 0.02, C(0x1f3a2e), { ry }); B.box('wood', cx + nx * 0.03, 0.9, cz + nz * 0.03, L, 0.12, 0.05, C(0x5a4632), { ry }); };
      dado(0, 0.2, 0, 11.8, 1, 0); dado(16, 0.2, 16, 11.8, -1, 0);
      dado(0.2, 12, 6.9, 12, 0, -1); dado(9.1, 12, 15.8, 12, 0, -1);
      dado(0.2, 0, 5.3, 0, 0, 1); dado(10.7, 0, 15.8, 0, 0, 1);
      // the enquiries counter on the west side, facing the seats: L-shaped, raised transaction ledge, glass screen
      B.box('wood', 2.2, 0.55, 5.5, 0.6, 1.1, 6.0, C(0x6b5038), { solid: true });
      B.box('wood', 2.35, 1.13, 5.5, 0.42, 0.04, 6.1, C(0x4a3626));
      B.box('wood', 1.1, 0.55, 8.75, 2.2, 1.1, 0.5, C(0x6b5038), { solid: true });
      B.box('paint', 2.52, 0.55, 5.5, 0.01, 1.0, 5.9, C(0x2f5a46));                                   // kick panel
      for (let z = 2.75; z <= 8.3; z += 1.1) B.box('metal', 2.2, 1.65, z, 0.04, 1.0, 0.04, C(0x8a8e88));  // screen mullions
      B.box('glass', 2.2, 1.65, 5.5, 0.012, 1.0, 5.5, [1, 1, 1]);
      for (const z of [3.3, 5.5, 7.7]) { B.cyl('metal', 2.21, 1.42, z, 0.07, 0.014, C(0x9a9e98), { rz: PI / 2, seg: 12 }); B.box('metal', 2.25, 1.18, z, 0.18, 0.012, 0.32, C(0x9a9e98)); } // speaking grilles, cash trays
      B.box('paint', 2.2, 2.45, 5.5, 0.06, 0.34, 6.0, C(0x2a2e2a));                                   // fascia
      B.sign('ENQUIRIES', 2.24, 2.45, 4.0, PI / 2, 1.5, 0.26, { bg: '#1f2a24', fg: '#e8e2c0', font: 'bold 50px sans-serif' });
      B.sign('RECEPTION', 2.24, 2.45, 7.0, PI / 2, 1.5, 0.26, { bg: '#1f2a24', fg: '#e8e2c0', font: 'bold 50px sans-serif' });
      B.box('paint', 2.45, 1.25, 2.9, 0.16, 0.22, 0.12, C(0xb02a22));                                  // take-a-number dispenser
      B.box('paint', 2.45, 1.16, 2.7, 0.1, 0.004, 0.06, C(0xe8e0c8)); B.box('paint', 2.6, 0.002 + 0.0, 3.0, 0.05, 0.002, 0.03, C(0xe8e0c8)); // tickets
      B.sign('NOW SERVING  47', 2.24, 2.05, 2.9, PI / 2, 0.7, 0.2, { bg: '#111', fg: '#e04030', font: 'bold 46px monospace' });
      B.cyl('metal', 2.4, 1.17, 6.4, 0.04, 0.03, C(0xb8a860), { seg: 10 });                         // a service bell
      B.box('paint', 1.6, 1.13, 4.6, 0.4, 0.03, 0.3, C(0x6a3a2a)); B.box('paint', 1.6, 1.16, 6.1, 0.22, 0.1, 0.18, C(0x1a1a1a)); // ledger, phone
      chair(B, 1.2, 4.6, -PI / 2, 0x4a5a5a); chair(B, 1.2, 6.6, -PI / 2 + 0.4, 0x4a5a5a);
      for (let i = 0; i < 16; i++) B.box('wood', 0.2, 1.2 + Math.floor(i / 8) * 0.32, 2.8 + (i % 8) * 0.42, 0.36, 0.02, 0.4, C(0x6a5440)); // pigeonholes
      B.box('paint', 0.03, 2.0, 5.5, 0.02, 0.6, 0.9, C(0xc8b890));                                    // a faded rota
      clock(B, 0.04, 2.75, 7.6, PI / 2, 1.3);
      // waiting: four rows of linked beam seating facing the counter (one seat missing, one row skewed)
      const beam = (x, z, n, ry, col, gap = -1) => { const c = Math.cos(ry), s = Math.sin(ry);
        B.box('metal', x, 0.36, z, 0.06, 0.05, n * 0.55, C(0x55585a), { ry });
        for (const e of [-1, 1]) { const ox = s * e * n * 0.25, oz = c * e * n * 0.25; B.box('metal', x + ox, 0.18, z + oz, 0.5, 0.36, 0.05, C(0x55585a), { ry, solid: false }); }
        for (let i = 0; i < n; i++) { if (i === gap) continue; const o = (i - (n - 1) / 2) * 0.55, sx = x + s * o, sz = z + c * o;
          B.box('paint', sx, 0.44, sz, 0.46, 0.05, 0.46, col, { ry }); B.box('paint', sx + Math.cos(ry) * 0.22, 0.72, sz - Math.sin(ry) * 0.22, 0.05, 0.5, 0.46, col, { ry: ry, rz: 0.12 }); }
        B.solidBox(x, z, 0.6, n * 0.55, ry); };
      beam(5.2, 5.5, 6, 0, C(0xb0602a), 4); beam(6.8, 5.5, 6, 0, C(0x2f7f86)); beam(8.4, 5.6, 6, 0.06, C(0xb0602a)); beam(10.0, 5.5, 6, 0, C(0x2f7f86), 1);
      B.box('paint', 9.1, 0.01, 7.4, 0.3, 0.004, 0.22, C(0xe8e4d0), { ry: 0.5 }); B.box('paint', 6.1, 0.01, 3.2, 0.3, 0.004, 0.22, C(0xe8e4d0), { ry: -0.3 }); // dropped leaflets
      B.box('paint', 7.6, 0.47, 4.2, 0.22, 0.01, 0.3, C(0xd0c8a8), { ry: 0.2 });                    // a magazine left on a seat
      // east wall: hooded pay phone, a dead vending machine, a water cooler, a notice board
      B.box('paint', 15.75, 1.6, 2.6, 0.5, 0.7, 0.7, C(0x9a9e98)); B.box('paint', 15.94, 1.4, 2.6, 0.1, 0.32, 0.2, C(0x222222)); B.box('paint', 15.82, 1.5, 2.45, 0.08, 0.2, 0.06, C(0x111111));
      B.box('paint', 15.55, 0.95, 5.2, 0.85, 1.9, 1.0, C(0x7a1e1a), { solid: true }); B.box('frosted', 15.12, 1.15, 5.05, 0.01, 1.2, 0.6, [1, 1, 1]); B.sign('DRINKS', 15.11, 1.95, 5.2, -PI / 2, 0.8, 0.2, { bg: '#7a1e1a', fg: '#f0e8d0' });
      B.cyl('paint', 15.7, 0.55, 7.0, 0.2, 1.1, C(0xd8d8d0), { seg: 12 }); B.cyl('glass', 15.7, 1.3, 7.0, 0.16, 0.4, [1, 1, 1], { seg: 12 }); B.solidBox(15.7, 7.0, 0.4, 0.4);
      B.box('wood', 15.97, 1.6, 9.6, 0.03, 1.0, 1.6, C(0x8a6a48)); for (let i = 0; i < 7; i++) B.box('paint', 15.95, 1.3 + B.r() * 0.6, 8.95 + B.r() * 1.3, 0.005, 0.25, 0.18, C([0xe8e0c8, 0xf0e8a0, 0xd8e0e8][i % 3]), { rx: (B.r() - 0.5) * 0.2 });
      B.sign('NO SMOKING', 15.97, 2.4, 9.6, -PI / 2, 0.7, 0.2, { bg: '#e8e0c8', fg: '#a02020' });
      // a wheelchair parked by the counter, a wet floor sign by a mop bucket, a dead palm, a trolley
      B.box('fabric', 3.3, 0.5, 10.2, 0.45, 0.04, 0.45, C(0x2a2e2a)); B.box('fabric', 3.3, 0.78, 10.42, 0.45, 0.5, 0.04, C(0x2a2e2a));
      for (const e of [-1, 1]) { B.cyl('metal', 3.3 + e * 0.27, 0.3, 10.25, 0.29, 0.02, C(0x8a8e88), { rz: PI / 2, seg: 14, open: true }); }
      B.solidBox(3.3, 10.2, 0.7, 0.7);
      B.box('paint', 12.2, 0.32, 3.2, 0.32, 0.62, 0.02, C(0xe8c020), { rx: 0.25 }); B.box('paint', 12.2, 0.32, 3.36, 0.32, 0.62, 0.02, C(0xe8c020), { rx: -0.25 });
      B.sign('CAUTION WET FLOOR', 12.2, 0.4, 3.14, 0, 0.3, 0.16, { bg: '#e8c020', fg: '#111', font: 'bold 30px sans-serif' });
      B.cyl('paint', 12.9, 0.18, 3.0, 0.2, 0.36, C(0x3a6aa0), { seg: 12 }); B.cyl('wood', 12.95, 0.75, 3.0, 0.015, 1.3, C(0x8a7a5e), { rz: 0.15 });
      B.cyl('paint', 11.0, 0.25, 0.7, 0.25, 0.5, C(0x6a4a32), { seg: 12, r2: 0.3 }); for (let i = 0; i < 6; i++) B.cyl('wood', 11.0 + Math.cos(i) * 0.15, 0.9, 0.7 + Math.sin(i) * 0.15, 0.01, 0.9, C(0x6a5a3a), { rz: Math.cos(i) * 0.5, rx: Math.sin(i) * 0.5 });
      B.solidBox(11.0, 0.7, 0.6, 0.6);
      // hanging direction signs
      const hang = (text, x, z, ry, w = 1.6) => { B.box('metal', x - Math.cos(ry) * w * 0.4, 3.1, z + Math.sin(ry) * w * 0.4, 0.01, 0.6, 0.01, C(0x666a64)); B.box('metal', x + Math.cos(ry) * w * 0.4, 3.1, z - Math.sin(ry) * w * 0.4, 0.01, 0.6, 0.01, C(0x666a64));
        B.sign(text, x, 2.65, z, ry, w, 0.3, { bg: '#20406a', fg: '#f0f0e8', font: 'bold 44px sans-serif' }); B.sign(text, x, 2.65, z, ry + PI, w, 0.3, { bg: '#20406a', fg: '#f0f0e8', font: 'bold 44px sans-serif' }); };
      hang('← WARDS A–D', 8, 10.4, 0); hang('OUT-PATIENTS →', 8, 2.4, 0, 1.8); hang('X-RAY · PHARMACY ↑', 12.5, 6.5, PI / 2, 2.0);
      // the ceiling: missing tiles show the dark void above; one hangs open
      for (const [x, z] of [[5.4, 2.4], [11.4, 8.4], [12.0, 8.4], [3.6, 10.2]]) B.box('dark', x, 3.395, z, 0.58, 0.004, 0.58, [1, 1, 1]);
      B.box('acoustic', 12.0, 3.1, 9.0, 0.6, 0.012, 0.6, [0.9, 0.85, 0.7], { rx: 0.9 });
      tubes(B, 1, 1, 15, 11, 3.37, 'z', 3.5, S, { len: 1.2, I: 0.75, dead: 0.3 + S.night * 0.08 });
      tubes(B, 5, 2, 11, 10, 3.37, 'x', 4, S, { len: 1.2, I: 0.75, dead: 0.3 + S.night * 0.08 });
      // inside the entrance screen: double doors with push bars, mullions, a mat, a wet trail coming in
      for (const x of [5.45, 6.75, 8, 9.25, 10.55]) B.box('metal', x, 1.33, 0, 0.08, 2.6, 0.1, C(0x6a6e68));
      B.box('glass', 8, 1.33, 0, 5.2, 2.55, 0.01, [1, 1, 1]);
      for (const x of [7.35, 8.65]) B.box('metal', x, 1.0, 0.08, 1.0, 0.04, 0.04, C(0xa8aca4));
      B.sign("ST. WREN'S HOSPITAL", 8, 2.95, 0.03, 0, 3.0, 0.4, { bg: '#e6e2cf', fg: '#1d2a22', font: 'bold 52px serif' });
      B.box('carpet', 8, 0.008, 1.0, 2.6, 0.012, 1.4, C(0x3a3a30));
      for (let i = 0; i < 9; i++) B.box('paint', 7.6 + Math.sin(i * 1.7) * 0.2, 0.011, 1.8 + i * 0.75, 0.1, 0.003, 0.22, C(0x0c0c0c), { ry: 0.1 * Math.sin(i) });  // small wet footprints, going in
      // outside, through the glass: a canopy over a wet forecourt, rain, an amber lamp, the dark
      B.flat('concrete', 4.5, -6, 11.5, -0.05, () => -0.12, true, { s: 1 }); B.box('concrete', 8, 2.9, -2.2, 7, 0.12, 4.4, C(0x8a8a84));
      for (const x of [5, 11]) B.box('concrete', x, 1.45, -4.2, 0.25, 2.9, 0.25, C(0x9a9a94));
      B.box('sky', 8, 1.6, -6.05, 7.2, 3.6, 0.02, [1, 1, 1]); B.box('dark', 4.4, 1.6, -3, 0.02, 3.6, 6.1, [1, 1, 1]); B.box('dark', 11.6, 1.6, -3, 0.02, 3.6, 6.1, [1, 1, 1]);
      B.rainBox(4.6, -6, 11.4, -4.5, -0.3, 160);
      B.cyl('metal', 10.4, 1.9, -5.4, 0.04, 3.8, C(0x444844)); B.glow(10.4, 3.75, -5.3, 0.12, 0, 2);
      B.sign('AMBULANCES ONLY', 6.2, 1.9, -5.9, 0, 1.4, 0.3, { bg: '#e8e0c8', fg: '#a02020' });
      // ---- more from the reference: what the ceiling, the walls and the floor of a real public lobby carry
      // lit EXIT signs over both doors (the one over the ward doors flickers green on the wet floor)
      for (const [x, z, ry] of [[8, 11.97, PI], [8, 0.03, 0]]) { B.box('paint', x, 2.95, z, 0.62, 0.24, 0.05, C(0xe8e8e0)); B.sign('EXIT', x, 2.95, z + (ry ? -0.03 : 0.03), ry, 0.5, 0.18, { bg: '#1d8a3a', fg: '#f2fff2', font: 'bold 64px sans-serif', age: 0.2, lit: 1.3 }); B.glow(x, 2.95, z + (ry ? -0.12 : 0.12), 0.16, 0.3, 3); }   // v2 look pass: lightbox face + green haze (was an amber blob)
      // ceiling: supply-air diffusers, sprinkler heads, smoke detectors, a bundle of cable hanging out of the missing tile
      for (const [x, z] of [[4.8, 6], [11.2, 3.6], [11.2, 9.6], [8, 6]]) { B.box('metal', x, 3.385, z, 0.58, 0.02, 0.58, C(0xc8c8c0)); for (let k = -2; k <= 2; k++) B.box('metal', x + k * 0.1, 3.37, z, 0.02, 0.012, 0.5, C(0x8a8a84)); B.decal(0, x, 3.39, z, 'ceil', 0, 0.9, 0.9, 0, 0.8); }
      for (let x = 2.2; x < 16; x += 3) for (let z = 1.8; z < 12; z += 3) { B.cyl('metal', x, 3.37, z, 0.015, 0.05, C(0xb8a860), { seg: 6 }); }
      for (const [x, z] of [[6.5, 4.5], [10, 8]]) B.cyl('paint', x, 3.38, z, 0.07, 0.03, C(0xe8e8e0), { seg: 12 });
      { let px = 5.4, py = 3.39, pz = 2.4; for (let k = 0; k < 6; k++) { const nx_ = px + (B.r() - 0.5) * 0.1, ny = py - 0.13, nz_ = pz + 0.04; const mx = (px + nx_) / 2, my = (py + ny) / 2, mz = (pz + nz_) / 2; B.cyl('paint', mx, my, mz, 0.012, 0.14, C(0x1a1a1a), { rx: 0.25, rz: (nx_ - px) * 3, seg: 5 }); px = nx_; py = ny; pz = nz_; } }
      // the drip: a bucket under the stained tile, water in it, splashes round it
      B.decal(0, 11.7, 3.39, 8.4, 'ceil', 0.4, 1.6, 1.6); B.decal(2, 11.42, 2.4, 8.4, 'wall', 0, 0.1, 0.1);
      B.cyl('paint', 11.7, 0.16, 8.4, 0.17, 0.32, C(0x3a6aa0), { seg: 14, r2: 0.2, open: true }); B.flat('water', 11.55, 8.25, 11.85, 8.55, () => 0.26, true, { ao: false, s: 0.3 });
      B.decal(6, 11.7, 0.007, 8.4, 'floor', 0, 0.9, 0.9);
      // the pharmacy hatch on the north wall, east of the doors: roller shutter down, a bell push, a handwritten note
      B.box('wood', 13.6, 1.5, 0.06, 2.0, 1.5, 0.12, C(0x5a4632)); for (let k = 0; k < 14; k++) B.box('metal', 13.6, 0.85 + k * 0.09, 0.13, 1.8, 0.07, 0.02, C(0x8a8e88, 0.9 + (k % 2) * 0.08));
      B.box('wood', 13.6, 0.82, 0.22, 2.0, 0.05, 0.3, C(0x4a3626));
      B.sign('PHARMACY', 13.6, 2.45, 0.04, 0, 1.4, 0.28, { bg: '#20406a', fg: '#f0f0e8', font: 'bold 52px sans-serif' });
      B.poster(2, 14.4, 1.25, 0.145, 0, 0.26, 0.08);
      B.cyl('paint', 12.5, 1.25, 0.04, 0.03, 0.02, C(0xb02a22), { rx: PI / 2, seg: 10 });
      // a leaflet rack by the counter, a donation box, a wall TV on a bracket (dark), a broken chair on its side
      B.box('wood', 2.75, 1.0, 9.5, 0.08, 0.9, 0.6, C(0x6a5440)); for (let k = 0; k < 3; k++) for (let j = 0; j < 2; j++) B.box('paint', 2.82, 0.75 + k * 0.28, 9.32 + j * 0.34, 0.03, 0.2, 0.14, C([0xe8c020, 0x3a8ae0, 0xe8e0c8, 0xd04a3a, 0x7ac070, 0xe8e0c8][k * 2 + j]), { rz: -0.15 });
      B.box('paint', 2.7, 1.33, 3.7, 0.18, 0.2, 0.18, C(0x2a5a8a)); B.box('paint', 2.79, 1.4, 3.7, 0.003, 0.08, 0.1, C(0xe8e0c8));
      B.box('metal', 15.85, 2.85, 11.4, 0.3, 0.06, 0.06, C(0x555850)); B.box('paint', 15.55, 2.7, 11.25, 0.55, 0.42, 0.45, C(0x1e201e), { ry: 0.6 }); B.box('dark', 15.3, 2.7, 11.08, 0.4, 0.3, 0.01, [1, 1, 1], { ry: 0.6 });
      B.box('paint', 13.8, 0.25, 10.6, 0.46, 0.05, 0.46, C(0x2f7f86), { rx: 1.4, ry: 0.5 }); B.box('metal', 14.0, 0.12, 10.9, 0.04, 0.4, 0.04, C(0x55585a), { rz: 1.4 });
      // a worn path from the ward doors to the entrance: the terrazzo dulled and smeared where everyone walked
      for (let z = 1.4; z < 11.5; z += 1.1) B.decal(7, 8 + (B.r() - 0.5) * 0.5, 0.0065, z, 'floor', PI / 2, 1.3, 1.2, (B.r() - 0.5) * 0.2, 0.9);
      for (let k = 0; k < 8; k++) B.decal(3, 4.6 + (k % 4) * 1.6, 0.0068, 5.5 + (k < 4 ? -1.95 : 1.95), 'floor', 0, 1.2, 0.5, (B.r() - 0.5) * 0.4);   // shoe scuffs in front of the seats
      for (const x of [0.012, 15.988]) for (let z = 1; z < 11; z += 2.2) B.decal(3, x, 0.7 + B.r() * 0.3, z, 'wall', x < 1 ? PI / 2 : -PI / 2, 1.4, 0.5);   // trolley scrapes on the dado
      if (S.night >= 3) B.box('paint', 9.2, 0.005, 6.4, 0.3, 0.003, 0.24, C(0x0c0c0c));            // a footprint where no one walked
    } });
  return L;
}

// ------------------------------------------------------------------------------------------ v2 / The Lure, Night 4
// A window in the top stair landing onto the east wing. The pane's material ('eastwing', registered by mods/lure) draws
// the facade with parallax and puts its windows out, cluster by cluster, until one is left, and it blinks.
const LURE_STAIR_WINDOW = {
  place: { stairwin: { x: 2.4, z: 0.9, r: 1.6 }, stairpane: { x: 2.985, z: 0.9, r: 0.3 } },
  build(B) {
    B.box('eastwing', 2.985, 1.6, 0.9, 0.01, 0.95, 0.95, [1, 1, 1]);
    for (const [y, h] of [[1.1, 0.06], [2.1, 0.06]]) B.box('paint', 2.97, y, 0.9, 0.05, h, 1.07, C(0x3a3d38));
    for (const z of [0.4, 1.4]) B.box('paint', 2.97, 1.6, z, 0.05, 1.06, 0.06, C(0x3a3d38));
    B.box('paint', 2.9, 1.06, 0.9, 0.2, 0.04, 1.1, C(0x4a4c46));   // sill
  },
};

// ------------------------------------------------------------------------------------------ stairs (shared)
// A switchback unit drops 3 m: flight A down to the north, a half landing, flight B back down to the south.
function stairs(prefix, units, theme, S, o = {}) {
  const L = [];
  const landing = (id, up, down, door, extra) => ({ id, theme, area: 'stair', stack: true, h: 3.0, rects: [{ x0: 0, z0: 0, x1: 3, z1: 1.8 }],
    portals: [...(up ? [{ id: 'up', side: 'N', x: 2.25, z: 0, w: 1.5, h: 3, frame: false }] : []), ...(down ? [{ id: 'down', side: 'N', x: 0.75, z: 0, w: 1.5, h: 3, frame: false }] : []),
      ...(door ? [{ id: 'door', side: 'S', x: 1.5, z: 1.8, w: 1.1, door: door === 'locked' ? 'locked' : 'door', window: true, chain: door === 'locked' }] : [])],
    seal: [],
    place: extra?.place,
    build(B, S) {
      B.fixture(1.5, 2.95, 0.9, 'x', 1.2, { bad: 0.3 });
      if (extra?.sign) B.sign(extra.sign, 1.5, 2.45, 1.77, PI, 0.5, 0.26, extra.signO);
      if (!up) { /* top landing: a rail across the stair well opening */ }
      B.box('metal', 1.5, 1.0, 0.03, 0.06, 0.06, 0.06, [0.5, 0.5, 0.5]);
      if (extra?.build) extra.build(B, S);
    } });
  const unit = (id) => ({ id, theme, area: 'stair', stack: true, h: 3.0,
    rects: [{ x0: 0, z0: -4, x1: 1.5, z1: 0, ramp: ['z', -1.5, 0], h: 3.0 }, { x0: 0, z0: -5.8, x1: 3, z1: -4, y: -1.5, h: 3.0 }, { x0: 1.5, z0: -4, x1: 3, z1: 0, ramp: ['z', -1.5, -3], h: 3.0 }],
    portals: [{ id: 'top', side: 'S', x: 0.75, z: 0, w: 1.5, h: 3.0, frame: false }, { id: 'bot', side: 'S', x: 2.25, z: 0, w: 1.5, h: 3.0, frame: false }],
    build(B, S) {
      B.fixture(1.5, -1.5 + 2.95, -4.9, 'x', 1.2, { bad: 0.35, dead: S.night >= 4 && B.r() < 0.5 });
      // handrails
      B.box('metal', 0.08, -0.75 + 0.95, -2, 0.04, 0.04, 4.1, [0.45, 0.42, 0.35], { rx: Math.atan2(1.5, 4) });
      B.box('metal', 2.92, -2.25 + 0.95, -2, 0.04, 0.04, 4.1, [0.45, 0.42, 0.35], { rx: -Math.atan2(1.5, 4) });
      if (o.unitBuild) o.unitBuild(B, S, id);
    } });
  const ids = [];
  ids.push(prefix + 'L0'); L.push(landing(prefix + 'L0', false, true, o.topDoor ?? 'door', o.topExtra));
  for (let i = 1; i <= units; i++) {
    L.push(unit(prefix + 'U' + i));
    const last = i === units;
    L.push(landing(prefix + 'L' + i, true, !last || o.endless, last ? 'door' : (o.midDoor ?? 'locked'), last ? o.bottomExtra : { sign: o.midSign ? o.midSign(i) : 'B' + i, signO: { bg: '#d9d6c6' } }));
  }
  return L;
}
function stairLinks(prefix, units, top, bottom) {
  return (t, p) => {
    if (!t.startsWith(prefix)) return undefined;
    const m = /^(.*?)(L|U)(\d+)$/.exec(t); if (!m) return undefined; const kind = m[2], i = +m[3];
    if (kind === 'L') {
      if (p === 'down') return i < units ? [prefix + 'U' + (i + 1), 'top'] : null;
      if (p === 'up') return i > 0 ? [prefix + 'U' + i, 'bot'] : null;
      if (p === 'door') return i === 0 ? top : i === units ? bottom : null;
    } else {
      if (p === 'top') return [prefix + 'L' + (i - 1), 'down'];
      if (p === 'bot') return [prefix + 'L' + i, 'up'];
    }
    return null;
  };
}

// ------------------------------------------------------------------------------------------ B1 (Nights 3-4)
function basement(n, S) {
  const TH = THEMES(n), L = [], water = n >= 4 ? 0.22 : 0.12;
  const W = (B, x0, z0, x1, z1, y = water) => B.flat('water', x0, z0, x1, z1, () => y, true, { ao: false, s: 0.3 });
  L.push({ id: 'b1land', theme: TH.b1, area: 'b1', h: 2.8, rects: [{ x0: 0, z0: 0, x1: 7, z1: 6, windows: [{ side: 'S', at: 3.6, w: 1.2, y0: 1.25, y1: 2.0 }] }],
    portals: [{ id: 'stair', side: 'N', x: 1.5, z: 0, w: 1.1, door: 'door', window: true }, { id: 'e', side: 'E', x: 7, z: 3, w: 1.6, door: 'fire', window: true }],
    place: { b1: { x: 3.5, z: 3, r: 2.5 } },
    surface: () => 'water', waterAt: () => water,
    build(B, S) {
      W(B, 0, 0, 7, 6);
      // a window in a basement wall, onto a lit gallery: the ward upstairs, at your own level, dry
      B.box('glass', 3.6, 1.62, 5.99, 1.2, 0.75, 0.02, [1, 1, 1]);
      diorama(B, 2.2, 6.02, 5.2, 16, 0, 2.9, { floor: 'terrazzo', wall: 'wardwall', sv: 1 / 3, build: (B) => { B.box('wood', 2.35, 1.5, 11, 0.18, 3, 0.18, C(0x5a4632)); B.box('wood', 2.35, 1.5, 14, 0.18, 3, 0.18, C(0x5a4632)); B.box('metal', 4.3, 0.5, 13.2, 0.5, 0.9, 0.7, C(0x8a8e88)); B.cyl('paint', 4.2, 0.98, 13.1, 0.04, 0.08, C(0xefe8d6)); } });
      B.sign('B1', 1.5, 2.45, 0.03, 0, 0.4, 0.3); B.sign('STAFF LOCKERS  >', 6.97, 2.4, 3, -PI / 2, 1.1, 0.18);
      pipe(B, 0, 0.4, 7, 0.4, 2.55, 0.08); pipe(B, 0, 0.7, 7, 0.7, 2.6, 0.05, 0x6b3c1c);
      B.box('metal', 5.6, 0.55, 5.3, 0.7, 1.1, 0.5, C(0x4a4f4a), { solid: true });          // abandoned wheelchair-ish trolley
      B.cyl('paint', 1.0, 0.25, 5.2, 0.25, 0.5, C(0xd6b33a), { solid: true });              // mop bucket
      tubes(B, 1, 0, 6, 6, 2.75, 'x', 3, S, { dead: 0.4 });
    } });
  const lockerBuild = (B, S, loops) => {
    W(B, 7, 1.5, 31, 4.5);
    // v2, Night 3 "The walls are paper" (FISH-TRUE-FORM.md): on the third pass, a run of north lockers is gone and the wall
    // behind them is overlapping damp ruled pages, faintly lifting (tileables.js). Gentle Mode keeps it: no gore.
    const paper = n === 3 && loops >= 2, inPaper = x => paper && x > 17.3 && x < 20.9;
    for (let x = 7.6; x < 30.6; x += 0.5) { if (!inPaper(x)) locker(B, x, 1.78, 0, 1.85); locker(B, x, 4.22, PI, 1.85); }
    if (paper) paperWall(B, 17.35, 1.515, 20.85, 1.515, 0, 2.6, 0, 1);
    for (let x = 10; x < 30; x += 5) { B.box('wood', x, 0.42, 2.38, 1.8, 0.06, 0.32, C(0x6a5440), { solid: true }); for (const s of [-0.7, 0.7]) B.box('metal', x + s, 0.2, 2.38, 0.05, 0.4, 0.28, C(0x555555)); }
    pipe(B, 7, 1.7, 31, 1.7, 2.45, 0.07); pipe(B, 7, 4.3, 31, 4.3, 2.4, 0.05, 0x6b3c1c);
    tubes(B, 7, 1.5, 31, 4.5, 2.55, 'z', 3.4, S, { dead: Math.min(0.9, 0.3 + loops * 0.18), bad: 0.6 });
    // one wrong thing per loop, drawn from a shuffled pool, appearing only on the far side of a closed door
    for (const f of shuffled(LOCKER_POOL, S.runSeed).slice(0, loops)) f(B);
  };
  const LOCKER_POOL = [
    (B) => B.box('locker', 16.1, 0.95, 2.3, 0.48, 1.8, 0.04, [0.8, 0.85, 0.85], { ry: -1.2 }),                                   // a locker door hanging open
    (B) => { B.cyl('paint', 20.4, water + 0.06, 3.1, 0.05, 0.1, C(0xefe8d6)); B.box('paint', 20.4, water + 0.06, 3.15, 0.02, 0.05, 0.02, C(0x111111)); }, // a mug with an M, floating
    (B) => { for (let k = 0; k < 18; k++) B.box('paint', 9 + k * 1.2, water + 0.005, 3.4 + (k % 2 ? 0.14 : -0.14), 0.09, 0.003, 0.16, C(0x0f1210)); }, // small footprints, going the other way
    (B) => B.box('paint', 30.4, 1.0, 3, 0.05, 2.0, 1.4, C(0x1a1d1b)),                                                           // the far door is dark now
    (B) => bed(B, 19, 3.55, PI / 2, { soaked: true, rust: true }),                                                               // a bed parked in the corridor
    (B) => { B.box('fabric', 12.3, 1.3, 4.0, 0.5, 1.0, 0.08, C(0x2c3a5a)); B.box('paint', 12.3, 1.82, 4.0, 0.08, 0.06, 0.06, C(0x999999)); },     // a porter's coat on a locker
    (B) => { for (let x = 8; x < 30; x += 0.5) B.box('paint', x, 1.62, 1.99, 0.18, 0.05, 0.01, C(0xe3dfc8)); },                  // every locker label now says the same name
    (B) => chair(B, 24.5, 3.9, PI, 0x4a5a5a),                                                                                   // a chair facing the lockers
    (B) => { B.box('paint', 15, 0.48, 2.38, 0.3, 0.12, 0.2, C(0x5a3a22)); B.box('metal', 15.1, 0.62, 2.38, 0.01, 0.2, 0.01, C(0x999999)); }, // Hale's radio on the bench
    (B) => { for (let x = 21; x < 25; x += 0.5) B.box('paint', x, 0.95, 1.7, 0.48, 1.85, 0.32, C(0x0c0e0d)); },                 // a run of lockers gone: just dark
  ];
  L.push({ id: 'lockers', theme: TH.b1, area: 'b1', h: 2.6, rects: [{ x0: 7, z0: 1.5, x1: 31, z1: 4.5 }],
    portals: [{ id: 'w', side: 'W', x: 7, z: 3, w: 1.6, door: 'fire', window: true }, { id: 'e', side: 'E', x: 31, z: 3, w: 1.6, door: 'fire', window: true }],
    variant: S => String(Math.min(S.lockerLoops, 6)),
    place: { lockers: { x: 19, z: 3, r: 4 } },
    surface: () => 'water', waterAt: () => water,
    build(B, S) { lockerBuild(B, S, Math.min(S.lockerLoops, 6)); B.sign('PORTERS', 30.97, 2.25, 3, -PI / 2, 0.8, 0.2); } });
  L.push({ id: 'lodge', theme: TH.b1, area: 'lodge', h: 2.6, rects: [{ x0: 31, z0: 0, x1: 38, z1: 6 }],
    portals: [{ id: 'w', side: 'W', x: 31, z: 3, w: 1.6, door: 'fire', window: true }, { id: 'quiet', side: 'E', x: 38, z: 4.4, w: 0.95, door: 'door', window: true, doorColor: [0.5, 0.5, 0.44] }],
    place: { lodge: { x: 35, z: 3, r: 2.4 }, qchart: { x: 37.5, z: 3.55, r: 1.0 } },
    surface: () => 'water', waterAt: () => water,
    build(B, S) {
      W(B, 31, 0, 38, 6);
      table(B, 36.5, 1.2, 1.8, 0.8, 0.9, 0x6a5440);
      B.box('metal', 36.0, 1.05, 1.1, 0.18, 0.22, 0.18, C(0xb8b8b0)); // kettle
      B.cyl('paint', 36.6, 1.0, 1.2, 0.045, 0.1, C(0xefe8d6)); B.cyl('paint', 36.8, 1.0, 1.1, 0.045, 0.1, C(0xefe8d6)); B.box('paint', 36.6, 1.0, 1.25, 0.03, 0.04, 0.002, C(0x111111)); // two mugs, one with an M
      B.box('paint', 37.2, 1.05, 1.0, 0.34, 0.2, 0.12, C(0x5a3a22)); // radio
      B.box('paint', 37.97, 1.6, 2.5, 0.01, 0.45, 0.32, C(0xe8e0c8)); // calendar
      B.box('paint', 36.9, 0.93, 1.45, 0.24, 0.005, 0.12, C(0xf0ecdc)); // the unopened letter
      chair(B, 36.3, 2.1, PI, 0x4a5a5a);
      for (let i = 0; i < 12; i++) B.box('wood', 31.35, 1.3 + Math.floor(i / 4) * 0.3, 1.2 + (i % 4) * 0.3, 0.3, 0.02, 0.28, C(0x6a5440)); // pigeonholes
      B.box('fabric', 33.5, 0.35, 5.4, 1.9, 0.3, 0.8, C(0x5f6f5a), { solid: true }); // the cot
      tubes(B, 32, 0, 37, 6, 2.55, 'x', 3, S, { dead: 0.3, bad: 0.5 });
      quietDoorSide(B);
    } });
  L.push(quietRoom(TH, water, W));
  return L;
}

// ------------------------------------------------------------------------------------------ the quiet room (B1, behind the lodge)
// An old seclusion room from when Ward B (adolescents) was down here. When Ward B moved out, nobody checked it.
// Pitch black: no tubes, no ambient. Only the torch shows the bundle in the far corner. Grim, never gory: bone, wet cloth, a stain.
function quietDoorSide(B) {   // in the lodge, on the east wall: the door sign and the observation chart
  B.sign('QUIET ROOM', 37.97, 1.86, 3.55, -PI / 2, 0.5, 0.1);
  B.box('wood', 37.96, 1.45, 3.55, 0.02, 0.42, 0.3, C(0x5a4632));                       // clipboard
  B.box('paint', 37.945, 1.42, 3.55, 0.005, 0.34, 0.24, C(0xe3dcc6));                    // the chart
  B.box('paint', 37.94, 1.47, 3.55, 0.003, 0.045, 0.21, C(0x8a2a22, 0.8), { rx: 0.25 });  // red stamp across it
  B.box('metal', 37.95, 1.68, 3.55, 0.02, 0.03, 0.1, C(0x9a9a92));                       // clip
}
const BONE = C(0x9c8f6e), BONE_D = C(0x7a7056), HOLE = C(0x0a0908);
function bones(B, root, parts) {   // parts: [mat, geometry, [x,y,z], [rx,ry,rz], [sx,sy,sz], colour] in the root's local frame
  root.updateMatrixWorld(true);
  for (const [mat, g, p, r = [0, 0, 0], sc = [1, 1, 1], col = BONE] of parts) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...sc));
    B.geo(mat, g, root.matrixWorld.clone().multiply(m), col); g.dispose();
  }
}
const sph = (r, a = 10, b = 8) => new THREE.SphereGeometry(r, a, b);
const rod = (r, h, r2) => new THREE.CylinderGeometry(r2 ?? r, r, h, 6);
const frame3 = (x, y, z, rx, ry, rz) => { const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.set(rx, ry, rz, 'YXZ'); return o; };
function quietRoom(TH, water, W) {
  const X0 = 38, Z0 = 2.4, X1 = 41.4, Z1 = 5.8, H = 2.5;
  const cx = 40.95, cz = 2.85;   // the bundle, wedged into the north-east corner, facing the door
  const face = Math.atan2(38 - 40.95, 4.4 - 2.85);
  return { id: 'quiet', theme: TH.quiet, area: 'quiet', h: H, noDress: true, sound: 'dead', rects: [{ x0: X0, z0: Z0, x1: X1, z1: Z1 }],
    portals: [{ id: 'w', side: 'W', x: X0, z: 4.4, w: 0.95, door: 'door', window: true, doorColor: [0.5, 0.5, 0.44] }],
    place: { quiet: { x: 39.7, z: 4.1, r: 1.7 }, qbones: { x: 40.55, z: 3.2, r: 1.5 }, qdrip: { x: 40.84, z: 2.92, r: 1 }, qhem: { x: 40.5, z: 3.1, r: 1 } },
    surface: () => 'water', waterAt: () => water,
    build(B) {
      W(B, X0, Z0, X1, Z1);
      // padded walls: stained canvas panels to shoulder height, seams between, darker and wetter near the corner
      const pad = (ax, az, bx, bz, nx, nz, skip) => { const L = Math.hypot(bx - ax, bz - az), n = Math.round(L / 0.8), ry = Math.atan2(nx, nz);
        for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = ax + (bx - ax) * t + nx * 0.04, z = az + (bz - az) * t + nz * 0.04; if (skip && skip(x, z)) continue;
          const wet = Math.max(0, 1 - Math.hypot(x - X1, z - Z0) / 2.2); B.box('fabric', x, 0.95, z, L / n - 0.03, 1.75, 0.07, C(0xb3a98c, 0.85 - wet * 0.35), { ry }); } };
      pad(X0, Z0, X1, Z0, 0, 1); pad(X1, Z0, X1, Z1, -1, 0); pad(X1, Z1, X0, Z1, 0, -1); pad(X0, Z1, X0, Z0, 1, 0, (x, z) => Math.abs(z - 4.4) < 0.75);
      // a caged light with no tube in it, and a floor drain nobody unblocked
      B.box('metal', 39.7, H - 0.06, 4.1, 0.5, 0.1, 0.24, C(0x3a3d3a)); for (let k = -2; k <= 2; k++) B.box('metal', 39.7 + k * 0.1, H - 0.12, 4.1, 0.008, 0.008, 0.24, C(0x5a5d58));
      B.cyl('metal', 39.7, water + 0.004, 4.1, 0.09, 0.006, C(0x1c1e1b), { seg: 12 });
      // the corner: a dark wet run down from a ceiling stain, onto the head
      B.box('paint', X1 - 0.01, H / 2 + 0.3, Z0 + 0.22, 0.004, H - 0.6, 0.12, C(0x22241c)); B.box('paint', 40.95, H - 0.005, 2.85, 0.6, 0.004, 0.5, C(0x2c2a1e));
      // tally marks scratched into the paint at sitting height: fives, then a few, then nothing
      for (let k = 0; k < 13; k++) { const g = Math.floor(k / 5), j = k % 5, z = 3.15 + g * 0.22 + j * 0.035;
        if (j === 4) B.box('paint', X1 - 0.075, 0.72, z - 0.07, 0.004, 0.17, 0.006, C(0xd6cfb6), { rx: 0.9 });
        else B.box('paint', X1 - 0.075, 0.72, z, 0.004, 0.13, 0.006, C(0xd6cfb6)); }
      // ---- the bundle: someone sitting in the corner with their knees drawn up, a grey hospital blanket knotted round them like a hood.
      // Everything is built in the body's own frame: +z points at the door.
      const body = frame3(cx, 0, cz, 0, face, 0);
      const blank = C(0x3e423a), blankW = C(0x2a2d27);
      const cloth = (p, sc, r, col, seed, amp = 0.09, flat = -0.85) => {     // a lumpy, folded sphere of wet cloth, flattened where it meets the floor
        const g = sph(1, 20, 14), P = g.attributes.position;
        for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
          const k = 1 + amp * (Math.sin(x * 7.1 + seed) * Math.cos(z * 5.3 + seed * 2) + 0.6 * Math.sin(y * 11 + x * 3 + seed * 3)) - (y < -0.2 ? 0.1 * (-0.2 - y) : 0);
          P.setXYZ(i, x * k, Math.max(flat, y * k), z * k); }
        g.computeVertexNormals(); return ['fabric', g, p, r, sc, col]; };
      bones(B, body, [
        cloth([0, water + 0.03, 0.05], [0.55, 0.09, 0.5], [0, 0.3, 0], blankW, 1, 0.12),         // the hem, soaked flat in the water
        cloth([0, 0.42, -0.08], [0.25, 0.4, 0.2], [-0.18, 0, 0.06], blank, 2),                  // back and shoulders, against the walls
        cloth([0, 0.34, 0.2], [0.24, 0.2, 0.2], [0.35, 0, 0], blank, 3, 0.12),                  // knees drawn up under it
        cloth([0, 0.86, -0.06], [0.16, 0.15, 0.15], [0.3, 0, 0.25], blank, 4, 0.07, -0.3),      // the hood, over the back of the head
        cloth([0.02, 0.66, 0.12], [0.07, 0.06, 0.08], [0, 0, 0.6], blankW, 5, 0.15),            // the knot under the chin
        cloth([0, 0.62, 0.09], [0.08, 0.05, 0.03], [0, 0, 0], C(0x5d5a2c, 0.9), 6, 0.2),        // a dried sour stain down the front
        // ribs where the blanket has slipped open at the side
        ...[0, 1, 2].map(k => ['paint', new THREE.TorusGeometry(0.085 - k * 0.004, 0.006, 4, 12, PI * 0.45), [0.13, 0.6 - k * 0.05, 0.03], [PI / 2 - 0.25, 0.2, -0.25 + k * 0.05], [1, 1, 1], BONE_D]),
      ]);
      B.solidBox(cx, cz, 0.8, 0.8, 0);
      // bile: a sour yellow-green slick floating on the water by the hem. Nothing red anywhere.
      B.geo('paint', new THREE.CircleGeometry(1, 16), new THREE.Matrix4().compose(new THREE.Vector3(cx - 0.42, water + 0.006, cz + 0.36), new THREE.Quaternion().setFromEuler(new THREE.Euler(-PI / 2, 0, 0.4)), new THREE.Vector3(0.24, 0.13, 1)), C(0x6f6c26, 0.6));
      B.geo('paint', new THREE.CircleGeometry(1, 12), new THREE.Matrix4().compose(new THREE.Vector3(cx - 0.63, water + 0.007, cz + 0.48), new THREE.Quaternion().setFromEuler(new THREE.Euler(-PI / 2, 0, 0)), new THREE.Vector3(0.08, 0.06, 1)), C(0x7a7428, 0.6));
      // ---- the skull, out of the hood, slumped onto one shoulder, the sockets on the door
      const sk = new THREE.Object3D(); body.add(sk); sk.position.set(0.02, 0.82, 0.07); sk.rotation.set(0.28, 0, 0.38, 'YXZ');
      bones(B, sk, [
        ['paint', sph(0.1, 16, 12), [0, 0.03, -0.01], [0, 0, 0], [0.86, 0.95, 1.12]],          // cranium
        ['paint', sph(0.1, 12, 8), [0, -0.045, 0.06], [0, 0, 0], [0.56, 0.44, 0.5], BONE_D],   // face and upper jaw
        ['paint', sph(0.026, 8, 6), [0.052, -0.022, 0.07]], ['paint', sph(0.026, 8, 6), [-0.052, -0.022, 0.07]], // cheekbones
        ['paint', sph(0.027, 10, 8), [0.035, 0.002, 0.084], [0, 0, 0], [1, 0.95, 0.7], HOLE], ['paint', sph(0.027, 10, 8), [-0.035, 0.002, 0.084], [0, 0, 0], [1, 0.95, 0.7], HOLE], // sockets
        ['paint', new THREE.BoxGeometry(0.02, 0.032, 0.014), [0, -0.04, 0.104], [0.2, 0, 0], [1, 1, 1], HOLE],               // nose
        ['paint', new THREE.BoxGeometry(0.086, 0.022, 0.062), [0, -0.122, 0.058], [0.36, 0, 0], [1, 1, 1], BONE_D],           // mandible, hanging open
        ['paint', new THREE.BoxGeometry(0.016, 0.06, 0.03), [0.044, -0.088, 0.018], [0.25, 0, 0], [1, 1, 1], BONE_D], ['paint', new THREE.BoxGeometry(0.016, 0.06, 0.03), [-0.044, -0.088, 0.018], [0.25, 0, 0], [1, 1, 1], BONE_D],
        ['paint', new THREE.BoxGeometry(0.07, 0.014, 0.03), [0, -0.068, 0.082], [0, 0, 0], [1, 1, 1], HOLE],                  // the dark between the teeth
        ...[-3, -2, -1, 0, 1, 2, 3].map(k => ['paint', new THREE.BoxGeometry(0.009, 0.013, 0.006), [k * 0.0105, -0.072, 0.094 - Math.abs(k) * 0.006], [0, k * 0.15, 0], [1, 1, 1], C(0xd2c7a2)]),   // upper teeth
        ...[-2, -1, 0, 1, 2].map(k => ['paint', new THREE.BoxGeometry(0.009, 0.011, 0.006), [k * 0.0105, -0.103, 0.083 - Math.abs(k) * 0.006], [0.36, k * 0.15, 0], [1, 1, 1], C(0xc4b994)]),   // lower teeth
      ]);
      // ---- one hand over the knees, hanging off them, a hospital wristband loose on the wrist
      const arm = new THREE.Object3D(); body.add(arm); arm.position.set(-0.1, 0.5, 0.3); arm.rotation.set(0, 0.2, 0);
      bones(B, arm, [
        ['paint', rod(0.011, 0.24), [0.012, 0, 0.0], [PI / 2 - 0.1, 0, 0]], ['paint', rod(0.009, 0.24), [-0.012, 0, 0.004], [PI / 2 - 0.1, 0, 0]],   // radius, ulna, across the knees
        ['sheet', new THREE.TorusGeometry(0.024, 0.006, 4, 12), [0, -0.01, 0.1], [0.1, 0, 0], [1, 1, 1], C(0xc9cdc4, 0.8)],                  // wristband
        ['paint', new THREE.BoxGeometry(0.05, 0.02, 0.035), [0, -0.02, 0.14], [0.6, 0, 0], [1, 1, 1], BONE_D],                               // wrist, bending down
        ...[-2, -1, 0, 1].map(k => ['paint', rod(0.005, 0.075), [k * 0.014 + 0.007, -0.06, 0.165], [0.5, 0, k * 0.08]]),                       // metacarpals, hanging
        ...[-2, -1, 0, 1].map(k => ['paint', rod(0.004, 0.06), [k * 0.015 + 0.007, -0.12, 0.17], [-0.2, 0, k * 0.1]]),                          // fingers
        ['paint', rod(0.005, 0.06), [0.042, -0.05, 0.13], [0.4, 0, -0.8]],                                                                     // thumb
      ]);
      // ---- the other hand still holding the blanket shut at the chest
      const h2 = new THREE.Object3D(); body.add(h2); h2.position.set(0.1, 0.6, 0.19); h2.rotation.set(0, -0.3, 0);
      bones(B, h2, [...[-1, 0, 1, 2].map(k => ['paint', rod(0.0045, 0.07), [k * 0.016, 0, 0], [0.3, 0, PI / 2 + k * 0.05]]), ['paint', rod(0.005, 0.05), [-0.035, -0.03, 0.005], [0, 0, 0.5]]]);
      // ---- a foot showing under the hem
      const ft = new THREE.Object3D(); body.add(ft); ft.position.set(0.11, water + 0.035, 0.44); ft.rotation.set(0, 0.25, 0);
      bones(B, ft, [
        ['paint', new THREE.BoxGeometry(0.05, 0.035, 0.07), [0, 0.0, -0.02], [0, 0, 0], [1, 1, 1], BONE_D],
        ...[-2, -1, 0, 1, 2].map(k => ['paint', rod(0.0055, 0.08), [k * 0.012, -0.005, 0.05], [PI / 2 - 0.08, k * 0.06, 0]]),
        ...[-2, -1, 0, 1, 2].map(k => ['paint', rod(0.004, 0.03), [k * 0.014, -0.012, 0.105], [PI / 2, k * 0.08, 0]]),
      ]);
    } };
}

// ------------------------------------------------------------------------------------------ Night 5: the pool rooms
function poolRooms(n, S) {
  const TH = THEMES(5), L = [];
  // stairs that are on no plan: four switchbacks, concrete turning to tile as you go down
  L.push(...stairs('p', 4, TH.poolstair, S, { topDoor: 'locked', midSign: i => ['B2', 'B3', 'B', ''][i - 1], bottomExtra: { sign: 'HYDROTHERAPY', signO: { bg: '#cfe7e1', fg: '#24433c', font: 'bold 34px sans-serif' } } }));
  L.forEach(t => { if (/U[12]$|L[01]$/.test(t.id)) t.theme = THEMES(4).stair; });
  const anteBuild = (B, S) => {
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {           // child-size cubicles, every door shut but one
      const x = s < 0 ? 0.8 : 7.2, z = 1.5 + i * 1.5;
      B.box('poolwall', x, 0.7, z - 0.72, 1.6, 1.4, 0.05, [0.95, 0.97, 0.95], { uvm: 1 });
      const open = (i === (S.cubOpen ?? 2) && s > 0);
      B.box('paint', s < 0 ? 1.6 : 6.4, 0.72, z, 0.05, 1.3, 1.35, C(0x9cc9c0), { ry: open ? s * 0.9 : 0, solid: !open });
    }
    B.box('poolwall', 0.8, 0.7, 8.28, 1.6, 1.4, 0.05, [1, 1, 1], { uvm: 1 }); B.box('poolwall', 7.2, 0.7, 8.28, 1.6, 1.4, 0.05, [1, 1, 1], { uvm: 1 });
    // an indoor streetlight, amber, the only warm colour
    B.cyl('metal', 4, 2.0, 5.5, 0.06, 4.0, C(0x3d4038), { solid: true }); B.box('metal', 4.35, 3.9, 5.5, 0.8, 0.08, 0.2, C(0x3d4038));
    B.box('panel', 4.7, 3.82, 5.5, 0.3, 0.06, 0.18, [1, 1, 1]);
    B.fixture(4.7, 3.75, 5.5, 'x', 0.3, { hidden: true, I: 0.9, bad: 0.05 });
    B.box('wood', 7.9, 1.2, 9.5, 0.2, 0.03, 0.8, C(0x8a7458)); B.box('paint', 7.88, 1.225, 9.4, 0.08, 0.012, 0.15, C(0x111418)); // a phone on the shelf, the pocket dial
    B.inkFloor(4, 1.6, 0, 0.9);
  };
  L.push({ id: 'ante', theme: TH.pool, area: 'antechamber', h: 3.6, rects: [{ x0: 0, z0: 0, x1: 8, z1: 10 }],
    portals: [{ id: 's', side: 'S', x: 4, z: 10, w: 1.1, door: 'door', window: true }, { id: 'n', side: 'N', x: 4, z: 0, w: 1.2, h: 2.4, door: 'arch' }],
    variant: S => String(S.cubOpen ?? 2),
    place: { antechamber: { x: 4, z: 5, r: 3 } },
    build(B, S) { anteBuild(B, S); tubes(B, 0, 0, 8, 10, 3.55, 'x', 3.3, S, { hidden: true, dead: 0, bad: 0 }); } });

  // six tiled rooms; the exits zigzag so you never see more than one room ahead
  const DIFF = [
    (B) => clock(B, 3, 2.4, 0.03, 0, 1.6),                                                                                // station clock at 03:40
    (B) => { B.box('wood', 4.6, 0.45, 4.8, 1.6, 0.9, 0.6, C(0x5a3a22), { solid: true }); B.box('wood', 4.6, 1.05, 5.15, 1.6, 0.9, 0.12, C(0x4a2e1c)); B.cyl('glass', 4.3, 0.98, 4.7, 0.04, 0.16, [1, 1, 1]); B.cyl('glass', 4.9, 0.98, 4.7, 0.04, 0.16, [1, 1, 1]); }, // tavern booth, two pints
    (B) => B.box('fabric', 0.2, 1.1, 3.5, 0.06, 0.9, 0.5, C(0xd8dccd)),                                                    // a wet towel
    (B) => { for (const [dx, dz] of [[-0.3, -0.3], [0.3, -0.3], [0.3, 0.3], [-0.3, 0.3]]) B.cyl('metal', 5.2 + dx, 0.9, 3 + dz, 0.03, 1.8, C(0xe8e8e0), { solid: dx > 0 && dz > 0 }); B.box('paint', 5.2, 1.85, 3, 0.7, 0.06, 0.7, C(0xe8e8e0)); B.box('paint', 5.5, 2.15, 3, 0.06, 0.6, 0.7, C(0xe8e8e0)); }, // lifeguard chair facing the wall
    () => {}, () => {},
  ];
  const WRONG = [                                         // one more wrong thing on every loop
    (B) => { for (let y = 0.2; y < 1.8; y += 0.3) B.box('metal', 5.95, y, 2.0, 0.08, 0.04, 0.5, C(0xb8bcb4)); },        // a pool ladder going into the wall
    (B) => { for (let x = 0.3; x < 6; x += 0.9) B.box('metal', x, 0.55, 5.93, 0.85, 0.04, 0.04, C(0xb8bcb4)); },        // a handrail at child height
    (B) => B.box('paint', 3, 0.004, 3, 6, 0.004, 6, C(0x9fd0c8), {}),                                                       // the tile grid shifts half a tile (a lighter skin)
    (B) => { for (let k = 0; k < 9; k++) B.box('paint', 3.6 - k * 0.28, 0.008, 5.6 - k * 0.55, 0.07, 0.003, 0.13, C(0x56746c)); }, // small wet footprints that go under the tiles
    (B) => clock(B, 5.97, 2.4, 3, -PI / 2, 1.2),                                                                            // a second clock, a minute later
    (B) => { B.box('metal', 3, 3.25, 3, 1.3, 0.05, 0.25, C(0x9a9e98)); B.box('panel', 3, 3.22, 3, 1.2, 0.01, 0.18, [1, 1, 1]); }, // a light fitting, where there are none
    (B) => { B.box('grate', 4.4, 0.006, 1.6, 0.4, 0.004, 0.4, [1, 1, 1]); B.box('dark', 4.4, 0.004, 1.6, 0.3, 0.004, 0.3, [1, 1, 1]); }, // a drain with no grate
    (B) => { B.cyl('glass', 1.2, 0.08, 4.8, 0.04, 0.16, [1, 1, 1]); B.cyl('glass', 1.45, 0.08, 4.9, 0.04, 0.16, [1, 1, 1]); },   // two pint glasses, empty, on the floor
    (B) => B.box('paint', 3, 0.003, 0.6, 6, 0.004, 0.1, C(0xf2d22a)),                                                       // a yellow platform line
    (B) => { for (let x = 0.6; x < 5.5; x += 0.7) chair(B, x, 5.5, 0, 0xe2c64a, 0.6); },                                  // small chairs facing the wall
    (B) => B.box('fabric', 4.8, 0.02, 2.2, 0.6, 0.03, 1.0, C(0xd8dccd), { ry: 0.4 }),                                      // a towel on the floor, wet
  ];
  for (let k = 1; k <= 6; k++) {
    const sx = k % 2 ? 1.5 : 4.5, nx = k % 2 ? 4.5 : 1.5;
    const portals = [{ id: 's', side: 'S', x: sx, z: 6, w: 1.2, h: 2.3, door: 'arch' }, { id: 'n', side: 'N', x: k === 6 ? 3 : nx, z: 0, w: 1.2, h: 2.3, door: 'arch' }];
    if (k === 3) portals.push({ id: 'e', side: 'E', x: 6, z: 3, w: 1.0, h: 2.1, door: 'arch' });
    if (k === 6) portals.push({ id: 'e', side: 'E', x: 6, z: 3, w: 1.2, h: 2.3, door: 'arch' }, { id: 'w', side: 'W', x: 0, z: 3, w: 1.2, h: 2.3, door: 'arch', when: S => S.tileLoops >= 2 || S.inkOpen });
    L.push({ id: 't' + k, theme: TH.pool, area: 'corridor', h: 3.3, rects: [{ x0: 0, z0: 0, x1: 6, z1: 6, windows: k === 4 ? [{ side: 'W', at: 3, w: 1.4, y0: 1.1, y1: 2.0 }] : undefined }], portals,
      variant: S => String(Math.min(S.tileLoops, 8)),
      place: k === 1 ? { corridor: { x: 3, z: 3, r: 2.5 } } : k === 6 ? { loopend: { x: 3, z: 1.2, r: 1.5 }, inkdoor: { x: 0.6, z: 3, r: 1.5 } } : undefined,
      build(B, S) {
        DIFF[k - 1](B);
        // each loop adds one wrong thing, drawn from a shuffled pool, in a room picked by the run's seed
        const loops = Math.min(S.tileLoops, 8), order = shuffled(WRONG, S.runSeed);
        for (let w = 0; w < loops; w++) if (((S.runSeed >>> 3) + w * 7) % 5 + 1 === k || (w === loops - 1 && k === 1)) order[w](B);
        // an impossible sightline: a high window in room 4 looks down into the Long Pool, two floors below where it should be
        if (k === 4) diorama(B, -9, 0.6, -0.02, 5.4, -4.5, 7.5, { build: (B) => { B.flat('water', -8.5, 1, -0.5, 5, () => -4.1, true, { ao: false, s: 0.3 }); for (const fz of [1.6, 3, 4.4]) B.fixture(-5.5, -1.2, fz, 'x', 1.2, { box: [-9, 0.6, -0.02, 5.4], I: 1.6, bad: 0.04 }); B.box('paint', -4.5, -4.45, 3, 6, 0.004, 0.12, C(0xf2d22a)); } });
        // Inkwell's ink: an arrow on the floor toward the right exit, and on the wall beside it
        if (k < 6) { B.inkFloor(nx, 1.4, nx > sx ? -0.6 : 0.6, 0.8, nx < sx); B.ink(nx + (nx > 3 ? -1.1 : 1.1), 1.2, 0.03, 0, 0.7, nx < sx); }
        else if (S.tileLoops >= 2 || S.inkOpen) { B.inkFloor(1.2, 3, PI / 2 + 0.1, 0.9); B.ink(0.03, 1.1, 4.3, PI / 2, 0.8); B.ink(0.03, 1.6, 1.8, PI / 2, 0.5, true); }
        tubes(B, 0, 0, 6, 6, 3.25, 'x', 3, S, { hidden: true, dead: 0, bad: 0 });
      } });
  }
  // the learner pool, off room 3: knee-deep, with small chairs set out as if for a class. Nothing happens here.
  L.push({ id: 'learner', theme: TH.pool, area: 'learner', h: 3.0, rects: [{ x0: 0, z0: 0, x1: 6, z1: 5 }],
    portals: [{ id: 'w', side: 'W', x: 0, z: 2.5, w: 1.0, h: 2.1, door: 'arch' }],
    surface: (x, z) => (x > 1.5 && x < 4.5 && z > 1.2 && z < 3.8) ? 'water' : 'tile',
    waterAt: (x, z) => (x > 1.5 && x < 4.5 && z > 1.2 && z < 3.8) ? 0.24 : null,
    build(B, S) {
      B.box('poolwall', 3, 0.15, 1.12, 3.16, 0.3, 0.16, [1, 1, 1], { uvm: 1 }); B.box('poolwall', 3, 0.15, 3.88, 3.16, 0.3, 0.16, [1, 1, 1], { uvm: 1 });
      B.box('poolwall', 1.42, 0.15, 2.5, 0.16, 0.3, 2.6, [1, 1, 1], { uvm: 1 }); B.box('poolwall', 4.58, 0.15, 2.5, 0.16, 0.3, 2.6, [1, 1, 1], { uvm: 1 });
      B.flat('water', 1.5, 1.2, 4.5, 3.8, () => 0.24, true, { ao: false });
      for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; chair(B, 3 + Math.cos(a) * 2.35, 2.5 + Math.sin(a) * 1.9, -a - PI / 2, [0xd47a4a, 0x6aa0c8, 0xe2c64a, 0x7cb86a][i % 4], 0.6); }
      tubes(B, 0, 0, 6, 5, 2.95, 'x', 2.5, S, { hidden: true, dead: 0, bad: 0 });
    } });
  // the Long Pool: a deck around a drained pool, half full of rain and roots. Grey light from nowhere.
  L.push({ id: 'hall', theme: TH.pool, area: 'pool', h: 6.0,
    skyPanes: [[3.5, 6], [10.5, 6], [3.5, 13], [10.5, 13], [3.5, 20], [10.5, 20]].map(([x, z]) => ({ x0: x - 1.1, z0: z - 1.1, x1: x + 1.1, z1: z + 1.1 })),
    rects: [{ x0: 0, z0: 0, x1: 14, z1: 3, sides: { S: 'none' } }, { x0: 0, z0: 23, x1: 14, z1: 26, sides: { N: 'none' } }, { x0: 0, z0: 3, x1: 3, z1: 23, sides: { E: 'none' } }, { x0: 11, z0: 3, x1: 14, z1: 23, sides: { W: 'none' } }],
    portals: [{ id: 'n', side: 'N', x: 7, z: 0, w: 1.2, h: 2.3, door: 'arch' }, { id: 'e', side: 'E', x: 14, z: 13, w: 1.8, h: 2.6, door: 'arch' }, { id: 'steps', side: 'S', x: 4, z: 3, w: 2, h: 3, frame: false }],
    place: { pool: { x: 7, z: 2, r: 3 }, bench: { x: 10, z: 1.0, r: 1.2 } },
    build(B, S) {
      // the railway bench and the yellow platform line at the shallow end
      B.box('wood', 10, 0.45, 0.7, 1.8, 0.06, 0.45, C(0x6a5440), { solid: true }); B.box('wood', 10, 0.75, 0.45, 1.8, 0.5, 0.05, C(0x6a5440));
      for (const s of [-0.8, 0.8]) B.box('metal', 10 + s, 0.22, 0.7, 0.06, 0.45, 0.4, C(0x2a2d2a));
      B.box('paint', 7, 0.004, 2.65, 8.2, 0.004, 0.12, C(0xf2d22a));
      // a ticket barrier on the deep-end deck
      B.box('metal', 6.4, 0.5, 24.5, 0.25, 1.0, 1.2, C(0x7a7f7a), { solid: true }); B.box('metal', 7.6, 0.5, 24.5, 0.25, 1.0, 1.2, C(0x7a7f7a), { solid: true }); B.box('paint', 7.0, 0.85, 24.5, 1.0, 0.06, 0.05, C(0xc83a2a));
      // skylights: grey cloud, no lamps anywhere
      for (const [x, z] of [[3.5, 6], [10.5, 6], [3.5, 13], [10.5, 13], [3.5, 20], [10.5, 20]]) {
        B.box('sky', x, 5.98, z, 2.2, 0.02, 2.2, [1.3, 1.3, 1.3]); B.flat('rainglass', x - 1.1, z - 1.1, x + 1.1, z + 1.1, () => 5.95, false, { ao: false, s: 1 });
        B.leaves(5, r => ({ x: x - 0.9 + r() * 1.8, y: 5.962, z: z - 0.9 + r() * 1.8, s: 0.2 + r() * 0.2, rx: -PI / 2, ry: r() * 6.28, dark: 0.15, flex: 0 }));
      }
      for (let i = 0; i < 6; i++) B.fixture(3.5 + (i % 2) * 7, 5.9, 6 + Math.floor(i / 2) * 7, 'x', 2, { hidden: true, I: 0.9, bad: 0 });
      B.fixture(7, 3.5, 1.5, 'x', 6, { hidden: true, I: 0.6, bad: 0, box: [0, 0, 14, 3] }); B.fixture(7, 3.5, 24.5, 'x', 6, { hidden: true, I: 0.6, bad: 0, box: [0, 23, 14, 26] });
      // roots over the pool edge
      for (let i = 0; i < 14; i++) { const side = i % 4, t = 3.5 + B.r() * 19; const [x, z, ang] = side === 0 ? [3, t, 0] : side === 1 ? [11, t, PI] : side === 2 ? [3 + B.r() * 8, 3, PI / 2] : [3 + B.r() * 8, 23, -PI / 2]; root(B, x, 0.02, z, ang + (B.r() - 0.5) * 0.6, 1.6 + B.r() * 2.2, 0.05 + B.r() * 0.04, 0.6); }
      B.flat('poolceil', 3, 3, 11, 23, () => 6, false, { s: 1 });
      B.sign('NO DIVING', 0.03, 1.8, 13, PI / 2, 0.8, 0.22, { bg: '#e8e4d4', fg: '#9a2a22', font: 'bold 40px sans-serif' });
    } });
  L.push({ id: 'basin', theme: TH.pool, area: 'pool', h: 3, stack: false,
    rects: [{ x0: 3, z0: 3, x1: 5, z1: 6, ramp: ['z', 0, -1.2], top: 0.0, noCeil: true }, { x0: 5, z0: 3, x1: 11, z1: 23, ramp: ['z', -1.0, -2.4], steps: false, top: 0.0, noCeil: true }, { x0: 3, z0: 6, x1: 5, z1: 23, ramp: ['z', -1.21, -2.4], steps: false, top: 0.0, noCeil: true }],
    portals: [{ id: 'steps', side: 'N', x: 4, z: 3, w: 2, h: 3, frame: false }],
    place: { crawlspace: { x: 7, z: 22.3, y: -2.4, r: 1.3 }, hatch: { x: 7, z: 22.4, y: -2.0, r: 1.2 } },
    waterAt: () => -1.65,
    surface: (x, z, S, r) => (r && rectFloor(r, x, z) < -1.62) ? 'water' : 'tile',
    build(B, S) {
      B.flat('water', 3, 3, 11, 23, () => -1.65, true, { ao: false, s: 0.25 });
      // the hatch, at the deep end, half under water
      B.box('metal', 7, -1.95, 22.97, 0.9, 0.9, 0.05, C(0x5a5f58)); B.box('metal', 7.32, -1.95, 22.93, 0.06, 0.25, 0.04, C(0x2a2a2a));
      // a hospital bed floating
      B.box('sheet', 8.8, -1.55, 16, 0.9, 0.16, 1.9, C(0xb8baa8), { ry: 0.5 }); B.box('metal', 8.8, -1.64, 16, 0.95, 0.06, 2.0, C(0x8a8e88), { ry: 0.5 });
      // roots and a drain choked with them
      for (let i = 0; i < 12; i++) { const x = 3.3 + B.r() * 7.4, z = 6 + B.r() * 16; root(B, x, -1.55, z, B.r() * 6.28, 1.5 + B.r() * 2.5, 0.04 + B.r() * 0.04, 0.05); }
      B.box('grate', 7, -1.0 * 0 - 1.25, 9, 0.5, 0.01, 0.5, [1, 1, 1]);
      // steps handrail
      B.box('metal', 4.0, 0.5, 4.5, 0.04, 0.04, 3.0, C(0xc8ccc4), { rx: Math.atan2(1.2, 3) });
    } });
  // the glasshouse: rain through broken glass, white flowers, a plane tree in a drain. Warm. The loading door.
  L.push({ id: 'glass', theme: TH.glass, area: 'glasshouse', h: 7.0, rects: [{ x0: 0, z0: 0, x1: 10, z1: 14, noCeil: true, sides: { N: 'glass', E: 'glass', S: 'glass' } }],
    portals: [{ id: 'w', side: 'W', x: 0, z: 7, w: 1.8, h: 2.6, door: 'arch' }, { id: 'load', side: 'E', x: 10, z: 7, w: 1.4, h: 2.3, door: 'locked', window: true, doorColor: [0.3, 0.32, 0.3] }],
    outdoor: true,
    place: { glasshouse: { x: 5, z: 7, r: 3.5 }, loading: { x: 9.3, z: 7, r: 1.3 }, door: { x: 9.3, z: 8.6, r: 1.3 }, plants: { x: 3, z: 10.5, r: 2.5 } },
    build(B, S) {
      B.box('sky', 5, 9, 7, 30, 0.02, 30, [1.1, 1.1, 1.1]);
      for (let x = 0; x <= 10; x += 2.5) B.box('metal', x, 6.8, 7, 0.08, 0.08, 14, C(0x3d4038)); for (let z = 0; z <= 14; z += 3.5) B.box('metal', 5, 6.8, z, 10, 0.08, 0.08, C(0x3d4038));
      for (let i = 0; i < 8; i++) B.box('glass', 1.25 + (i % 4) * 2.5, 6.78, 1.75 + Math.floor(i / 4) * 7 + (i % 3) * 1.2, 2.3, 0.01, 1.6, [1, 1, 1], { rz: (B.r() - 0.5) * 0.2 });
      B.rainBox(0.2, 0.2, 9.8, 13.8, -0.1, 1400); B.leafFall(0.5, 0.5, 9.5, 13.5, 0, 6.5, 40);
      // the plane tree, growing from a drain
      B.cyl('wood', 6.5, 3, 4, 0.32, 6, C(0x6f6a58), { r2: 0.22, solid: true }); B.leaves(420, r => ({ x: 6.5 + (r() - 0.5) * 6, y: 4 + r() * 3.2, z: 4 + (r() - 0.5) * 6, s: 0.4 + r() * 0.4, tile: 3, dark: 1.1 + r() * 0.5 }));
      // white flowers, everywhere, at all heights; the plants are warm
      B.leaves(800, r => { const x = 0.3 + r() * 9.4, z = 0.3 + r() * 13.4; if (Math.abs(z - 7) < 1.2 && x < 3) return null; return { x, y: 0.05 + r() * 1.3, z, s: 0.3 + r() * 0.5, rx: -1.3 + r() * 1.0, tile: Math.floor(r() * 3), dark: 1.1 + r() * 0.5 }; });
      B.leaves(700, r => { const x = 0.3 + r() * 9.4, z = 0.3 + r() * 13.4; if (Math.abs(z - 7) < 1.2 && x < 3) return null; return { x, y: 0.3 + r() * 1.5, z, s: 0.2 + r() * 0.25, rx: -1.5 + r() * 0.9, dark: 1.3 }; }, 'flower');
      for (const [x, z] of [[1.5, 2], [8.5, 12], [8.5, 2.5], [2, 12]]) clump(B, x, z, 1.4, 160, 1.8, 1.4);
      B.flat('water', 0.5, 9, 4, 13, () => 0.03, true, { ao: false, s: 0.3 });
    } });
  return L;
}

// ------------------------------------------------------------------------------------------ the nights

// ---------------------------------------------------------------------------------------- set dressing
// Runs after every template's own build. Walks each rect's solid walls, skipping doorways, windows and openings into
// neighbouring rects, and hangs what a tired 1970s Caribbean public hospital has on its walls: health posters, fire
// extinguishers and hose-reel boxes, wall fans, switches and sockets, conduit, a child's drawing; pipes and junction
// boxes in the basement; pool notices and depth markers by the water. Plus floor litter. All merged, no new draw calls
// except one for the poster atlas.
const DRESS_SKIP = /^(wL|pL|lockers$|r12$|glass$|basin$|crawl|t\d$)/;   // the tiled rooms stay bare: each has exactly one difference
function dress(B, T, S) {
  if (DRESS_SKIP.test(T.id) || T.noDress) return;
  const area = T.area, kind = /gallery/.test(area) ? 'corr' : /^(b1|lodge)$/.test(area) ? 'b1' : /^(corridor|pool|learner|antechamber)$/.test(area) ? 'pool' : 'room';
  const r = B.r, white = C(0xd8d4c4), red = C(0xb0261e), steel = C(0x8a8e88);
  for (const R of T.rects) {
    if (R.ramp || R.stairs) continue;
    const y0 = R.y ?? 0, h = R.top ?? T.h ?? 3;
    for (const side of T.dressItems === false ? [] : ['N', 'E', 'S', 'W']) {
      if (((R.sides && R.sides[side]) || 'wall') !== 'wall') continue;
      const along = side === 'N' || side === 'S', a0 = along ? R.x0 : R.z0, a1 = along ? R.x1 : R.z1, c = side === 'N' ? R.z0 : side === 'S' ? R.z1 : side === 'W' ? R.x0 : R.x1;
      const nx = side === 'W' ? 1 : side === 'E' ? -1 : 0, nz = side === 'N' ? 1 : side === 'S' ? -1 : 0, ry = Math.atan2(nx, nz);
      // blocked intervals: portals and windows on this side, and edges shared with another rect (internal openings)
      const block = [];
      for (const p of T.portals || []) if (p.side === side && Math.abs((along ? p.z : p.x) - c) < 0.05) { const m = along ? p.x : p.z; block.push([m - p.w / 2 - 0.7, m + p.w / 2 + 0.7]); }
      for (const w of R.windows || []) if (w.side === side) block.push([w.at - w.w / 2 - 0.4, w.at + w.w / 2 + 0.4]);
      for (const Q of T.rects) if (Q !== R) {
        const touch = side === 'N' ? Math.abs(Q.z1 - R.z0) < 0.05 : side === 'S' ? Math.abs(Q.z0 - R.z1) < 0.05 : side === 'W' ? Math.abs(Q.x1 - R.x0) < 0.05 : Math.abs(Q.x0 - R.x1) < 0.05;
        if (touch) block.push(along ? [Q.x0 - 0.3, Q.x1 + 0.3] : [Q.z0 - 0.3, Q.z1 + 0.3]);
      }
      const free = (m, half) => m - half > a0 + 0.3 && m + half < a1 - 0.3 && !block.some(([u, v]) => m + half > u && m - half < v);
      const P = (m, off) => along ? [m, c + nz * off] : [c + nx * off, m];
      const L = a1 - a0; if (L < 1.5) continue;
      // conduit along the top of the wall, with a drop to a switch beside a doorway
      if (kind !== 'pool' && r() < 0.7) { const [cx, cz] = P((a0 + a1) / 2, 0.03); B.box('metal', cx, y0 + h - 0.25, cz, along ? L - 0.1 : 0.03, 0.03, along ? 0.03 : L - 0.1, C(0x9a9a8a)); }
      if (kind === 'b1') for (const [py, pr, col] of [[h - 0.45, 0.06, 0x5a4a3a], [h - 0.62, 0.045, 0x6a7a6a]]) if (r() < 0.8) { const [cx, cz] = P((a0 + a1) / 2, 0.12 + pr); B.cyl('metal', cx, y0 + py, cz, pr, L - 0.05, C(col), { rz: along ? PI / 2 : 0, rx: along ? 0 : PI / 2, seg: 8 }); }
      for (let m = a0 + 0.8 + r() * 1.5; m < a1 - 0.6; m += 1.6 + r() * 2.6) {
        const k = r();
        if (kind === 'corr' || kind === 'room') {
          if (k < 0.34 && free(m, 0.3)) { const tiles = kind === 'corr' ? [0, 1, 2, 3, 4, 6] : [0, 1, 2, 4, 7]; const t = tiles[Math.floor(r() * tiles.length)]; const [x, z] = P(m, 0.012 + r() * 0.004); B.poster(t, x, y0 + 1.45 + r() * 0.3, z, ry, 0.42 + r() * 0.12, (r() - 0.5) * 0.12, r() < 0.3 ? 0.05 : 0); if (r() < 0.25 && free(m + 0.5, 0.25)) { const [x2, z2] = P(m + 0.5, 0.014); B.poster(tiles[Math.floor(r() * tiles.length)], x2, y0 + 1.5, z2, ry, 0.36, (r() - 0.5) * 0.2); } }
          else if (k < 0.46 && free(m, 0.25)) { const [x, z] = P(m, 0.1); B.cyl('paint', x, y0 + 0.62, z, 0.08, 0.5, red, { seg: 10 }); B.cyl('paint', x, y0 + 0.92, z, 0.03, 0.1, C(0x222222), { seg: 6 }); const [bx, bz] = P(m, 0.02); B.box('metal', bx, y0 + 0.75, bz, along ? 0.08 : 0.03, 0.06, along ? 0.03 : 0.08, steel, { ry }); { const [fx, fz] = P(m, 0.008); B.box('paint', fx, y0 + 1.15, fz, along ? 0.24 : 0.006, 0.1, along ? 0.006 : 0.24, red); B.box('paint', ...P(m, 0.012).flatMap((v, i) => i === 0 ? [v, y0 + 1.15] : [v]), along ? 0.16 : 0.004, 0.025, along ? 0.004 : 0.16, white); } }
          else if (k < 0.54 && kind === 'corr' && free(m, 0.4)) { const [x, z] = P(m, 0.12); B.box('paint', x, y0 + 1.2, z, along ? 0.7 : 0.22, 0.7, along ? 0.22 : 0.7, red); B.box('glass', ...P(m, 0.235).flatMap((v, i) => i === 0 ? [v, y0 + 1.2] : [v]), along ? 0.5 : 0.01, 0.5, along ? 0.01 : 0.5, [1, 1, 1]); }
          else if (k < 0.64 && free(m, 0.3)) { const [x, z] = P(m, 0.18); B.box('metal', ...P(m, 0.04).flatMap((v, i) => i === 0 ? [v, y0 + h - 0.6] : [v]), 0.12, 0.16, 0.12, steel); B.cyl('paint', x, y0 + h - 0.72, z, 0.2, 0.06, C(0x4a4e48), { rx: PI / 2 + 0.3, ry, seg: 14 }); B.cyl('metal', x, y0 + h - 0.72, z, 0.21, 0.03, C(0x6a6e68), { rx: PI / 2 + 0.3, ry, seg: 14, open: true }); }
          else if (k < 0.76 && free(m, 0.15)) { const [x, z] = P(m, 0.012); B.box('paint', x, y0 + 1.25, z, along ? 0.09 : 0.02, 0.12, along ? 0.02 : 0.09, white, { ry: 0 }); const [sx, sz] = P(m + 0.25, 0.012); B.box('paint', sx, y0 + 0.32, sz, along ? 0.09 : 0.02, 0.09, along ? 0.02 : 0.09, white); }
        } else if (kind === 'b1') {
          if (k < 0.3 && free(m, 0.2)) { const [x, z] = P(m, 0.06); B.box('metal', x, y0 + 1.6, z, along ? 0.3 : 0.1, 0.38, along ? 0.1 : 0.3, C(0x6a6e5a)); B.box('paint', ...P(m, 0.115).flatMap((v, i) => i === 0 ? [v, y0 + 1.7] : [v]), along ? 0.08 : 0.005, 0.06, along ? 0.005 : 0.08, C(0xe8c020)); }
          else if (k < 0.45 && free(m, 0.3)) { const [x, z] = P(m, 0.012); B.poster(r() < 0.5 ? 3 : 6, x, y0 + 1.5, z, ry, 0.4, (r() - 0.5) * 0.2, 0.06); }
        } else {
          if (k < 0.35 && free(m, 0.3)) { const [x, z] = P(m, 0.012); B.poster(5, x, y0 + 1.5, z, ry, 0.45, (r() - 0.5) * 0.06); }
          else if (k < 0.5 && free(m, 0.25)) { const [x, z] = P(m, 0.012); B.sign(['1.0 m', '1.2 m', '0.9 m', '2.0 m'][T.id.length % 4], x, y0 + 0.5, z, ry, 0.36, 0.14, { bg: '#e8e8e0', fg: '#1a3a7a', font: 'bold 64px sans-serif' }); }
          else if (k < 0.6 && free(m, 0.3)) { const [x, z] = P(m, 0.15); B.box('paint', x, y0 + 1.1, z, along ? 0.5 : 0.25, 0.5, along ? 0.25 : 0.5, red); B.cyl('paint', ...P(m, 0.29).flatMap((v, i) => i === 0 ? [v, y0 + 1.1] : [v]), 0.17, 0.06, C(0x2a2a2a), { rx: along ? PI / 2 : 0, rz: along ? 0 : PI / 2, seg: 12 }); }
        }
      }
    }
    // grime decals: more of them each night
    const dens = (0.55 + S.night * 0.15) * (B.q >= 0.6 ? 1 : 0.6);
    for (const side of ['N', 'E', 'S', 'W']) {
      if (((R.sides && R.sides[side]) || 'wall') !== 'wall') continue;
      const along = side === 'N' || side === 'S', a0 = along ? R.x0 : R.z0, a1 = along ? R.x1 : R.z1, c = side === 'N' ? R.z0 : side === 'S' ? R.z1 : side === 'W' ? R.x0 : R.x1;
      const nx = side === 'W' ? 1 : side === 'E' ? -1 : 0, nz = side === 'N' ? 1 : side === 'S' ? -1 : 0, ry = Math.atan2(nx, nz);
      const doorAt = (m) => (T.portals || []).some(p => p.side === side && Math.abs((along ? p.z : p.x) - c) < 0.05 && Math.abs((along ? p.x : p.z) - m) < p.w / 2 + 0.25) || (R.windows || []).some(w => w.side === side && Math.abs(w.at - m) < w.w / 2 + 0.1);
      const n = Math.round((a1 - a0) / 1.4 * dens);
      for (let i = 0; i < n; i++) {
        const m = a0 + 0.4 + r() * (a1 - a0 - 0.8); if (doorAt(m)) continue;
        const k = r(), off = 0.006 + r() * 0.004, X = along ? m : c + nx * off, Z = along ? c + nz * off : m;
        if (k < 0.25) B.decal(1, X, y0 + 0.25 + r() * 0.2, Z, 'wall', ry, 0.8 + r() * 0.9, 0.5 + r() * 0.4, 0, 1);                       // mould along the skirting
        else if (k < 0.4) B.decal(1, X, y0 + h - 0.3, Z, 'wall', ry, 0.9 + r(), 0.5, PI, 1);                                             // and under the ceiling
        else if (k < 0.58) B.decal(2, X, y0 + h - 0.85 - r() * 0.3, Z, 'wall', ry, 0.35 + r() * 0.3, 1.1 + r() * 0.6);                 // rust run from the conduit
        else if (k < 0.75 && kind !== 'pool') B.decal(3, X, y0 + 0.45 + r() * 0.5, Z, 'wall', ry, 0.9 + r() * 0.8, 0.5);             // trolley and shoe scuffs
        else if (k < 0.88) B.decal(4, X, y0 + 0.8 + r() * 1.6, Z, 'wall', ry, 0.6 + r() * 0.8, 0.6 + r() * 0.8, (r() - 0.5) * 1.2);      // cracks
        else if (S.night >= 3 && k < 0.94) B.decal(6, X, y0 + 0.6 + r() * 1.2, Z, 'wall', ry, 0.4 + r() * 0.3, 0.4 + r() * 0.3, r() * 6); // dried splatter
        else B.decal(0, X, y0 + 1.6 + r() * 0.8, Z, 'wall', ry, 0.7 + r() * 0.5, 0.7 + r() * 0.5, r() * 6);                           // water stain
      }
    }
    { const area_ = (R.x1 - R.x0) * (R.z1 - R.z0), n = Math.round(area_ / 3 * dens), longX = (R.x1 - R.x0) > (R.z1 - R.z0);
      for (let i = 0; i < n; i++) {
        const x = R.x0 + 0.5 + r() * (R.x1 - R.x0 - 1), z = R.z0 + 0.5 + r() * (R.z1 - R.z0 - 1), fy = rectFloor(R, x, z) + 0.006 + r() * 0.003, k = r();
        if (k < 0.3) B.decal(0, x, fy, z, 'floor', r() * 6, 0.8 + r() * 1.0, 0.8 + r() * 1.0);
        else if (k < 0.55) B.decal(7, x, fy, z, 'floor', longX ? 0 : PI / 2, 1.4 + r(), 0.6, (r() - 0.5) * 0.3);
        else if (k < 0.8) { const cx = longX ? x : (R.x0 + R.x1) / 2 + (r() - 0.5) * 0.6, cz = longX ? (R.z0 + R.z1) / 2 + (r() - 0.5) * 0.6 : z; B.decal(5, cx, fy, cz, 'floor', longX ? -PI / 2 : 0, 0.42, 0.42, (r() - 0.5) * 0.3, 0.9); }
        else if (S.night >= 3) B.decal(6, x, fy, z, 'floor', r() * 6, 0.5 + r() * 0.4, 0.5 + r() * 0.4);
      }
      if (!R.noCeil) { const nc = Math.round(area_ / 6 * dens); for (let i = 0; i < nc; i++) { const x = R.x0 + 0.6 + r() * (R.x1 - R.x0 - 1.2), z = R.z0 + 0.6 + r() * (R.z1 - R.z0 - 1.2); B.decal(0, x, y0 + h - 0.008, z, 'ceil', r() * 6, 0.9 + r() * 1.2, 0.9 + r() * 1.2); } }
    }
    // floor litter: paper, a crushed cup, dead leaves near the courtyard; flat, no collision
    const n = Math.round(((R.x1 - R.x0) * (R.z1 - R.z0)) / 18 * B.q);
    for (let i = 0; i < n; i++) {
      const x = R.x0 + 0.4 + r() * (R.x1 - R.x0 - 0.8), z = R.z0 + 0.4 + r() * (R.z1 - R.z0 - 0.8), fy = rectFloor(R, x, z);
      const k = r();
      if (k < 0.45) B.box('paint', x, fy + 0.004, z, 0.21, 0.003, 0.29, C(0xe2dccb, 0.8 + r() * 0.2), { ry: r() * 6.28 });
      else if (k < 0.6) B.cyl('paint', x, fy + 0.04, z, 0.035, 0.08, C(0xe8e4d8), { rx: PI / 2, ry: r() * 6.28, seg: 8, r2: 0.045 });
      else if (kind === 'corr' || area === 'lobby') { B.leaves(1, () => ({ x, y: fy + 0.01, z, s: 0.18 + r() * 0.12, rx: -PI / 2 + (r() - 0.5) * 0.3, ry: r() * 6.28, dark: 0.3 + r() * 0.3, flex: 0 })); }
    }
  }
}

export function NIGHTS(n, seed = 1, runSeed) {
  const S0 = { runSeed: runSeed != null ? runSeed >>> 0 : (Math.floor(Math.random() * 1e6) ^ (seed * 7919)) >>> 0, stairOpen: n >= 4, inkOpen: false, night: n, laps: 0, stretch: [0, 1, 2, 3, 0][n - 1], lockerLoops: 0, lockerNeed: n >= 4 ? 1 : 2, tileLoops: 0, redirect: null, lastRoom: null, redirectsUsed: 0, cubOpen: 2 };
  let templates;
  if (n <= 4) { templates = wardC(n, S0); if (n >= 3) templates.push(...basement(n, S0)); }
  else templates = poolRooms(n, S0);
  const TH = THEMES(n);
  for (const t of templates) { const b0 = t.build; t.build = (B, S) => { if (b0) b0(B, S); dress(B, t, S); }; }
  const placeNames = [...new Set(templates.flatMap(t => Object.keys(t.place || {})))];
  for (const k of ['station', 'room9', 'room10', 'room11', 'room12', 'dayroom', 'sluice', 'stair', 'b1', 'lodge', 'pool', 'crawlspace']) if (!placeNames.includes(k)) placeNames.push(k);
  // stairs place
  for (const t of templates) {
    if (t.id === 'wL0' || t.id === 'pL0') t.place = { ...(t.place || {}), stair: { x: 1.5, z: 1.0, r: 1.5 } };
    if (t.id === 'pL0') t.place.poolstair = { x: 1.5, z: 1.0, r: 1.5 };
    if (t.id === 'wL1') t.place = { ...(t.place || {}), b1stair: { x: 1.5, z: 1.0, r: 1.5 } };
  }
  for (const k of ['b1stair', 'poolstair', 'hale1']) if (templates.some(t => t.place && t.place[k]) && !placeNames.includes(k)) placeNames.push(k);

  const eastChain = S => { const extra = []; for (let k = 1; k <= Math.min(4, S.stretch + Math.floor(S.laps / 2)); k++) extra.push('galX' + k); return ['galE1', 'galE2', ...extra, 'galE3', 'galE4']; };
  const ROOMS = { r9: 'galE1', r10: 'galE2', r11: 'galE3', r12: 'galE4' };
  const wardStairs = stairLinks('w', 1, ['station', 'n'], ['b1land', 'stair']);
  const poolStairs = stairLinks('p', 4, null, ['ante', 's']);

  const link = (t, p, S) => {
    if (n <= 4) {
      const ws = wardStairs(t, p); if (ws !== undefined) return ws;
      if (t === 'station') return p === 'e' ? ['galW', 'st'] : p === 'n' ? ['wL0', 'door'] : null;
      if (t === 'sluice') return ['galW', 'sl'];
      if (t === 'dayroom') return ['galW', 'dr'];
      if (t === 'galW') return { n: ['gNW', 's'], s: ['gSW', 'n'], st: ['station', 'e'], sl: ['sluice', 'e'], dr: ['dayroom', 'e'] }[p] || null;
      if (t === 'gNW') return { s: ['galW', 'n'], e: ['galN', 'w'] }[p] || null;
      if (t === 'galN') return { w: ['gNW', 'e'], e: ['gNE', 'w'] }[p] || null;
      if (t === 'lobby') return ['gNE', 'wardc'];
      if (t === 'gNE') { if (p === 'wardc') return ['lobby', 'ward']; if (p === 'w') return ['galN', 'e']; if (p === 's') return [eastChain(S)[0], 'n']; return null; }
      if (t === 'gSE') { if (p === 'w') return ['galS', 'e']; if (p === 'n') { const c = eastChain(S); return [c[c.length - 1], 's']; } return null; }
      if (t === 'galS') return { e: ['gSE', 'w'], w: ['gSW', 'e'] }[p] || null;
      if (t === 'gSW') return { e: ['galS', 'w'], n: ['galW', 's'] }[p] || null;
      if (/^gal[EX]/.test(t)) {
        const c = eastChain(S), i = c.indexOf(t);
        if (p === 'n') return i <= 0 ? ['gNE', 's'] : [c[i - 1], 's'];
        if (p === 's') return i < 0 || i === c.length - 1 ? ['gSE', 'n'] : [c[i + 1], 'n'];
        if (S.redirect && S.redirect.from === t + '.' + p) return [S.redirect.to, 'door'];
        if (p in ROOMS) return [p, 'door'];
        return null;
      }
      if (t in ROOMS && p === 'door') return [ROOMS[t], t];
      if (t === 'r12' && p === 'in') return ['r12big', 'v'];
      if (t === 'r12big') return ['r12', 'in'];
      if (t === 'b1land') return p === 'stair' ? ['wL1', 'door'] : ['lockers', 'w'];
      if (t === 'lockers') { if (p === 'w') return ['b1land', 'e']; return S.lockerLoops >= S.lockerNeed ? ['lodge', 'w'] : ['lockers', 'w']; }
      if (t === 'lodge') return p === 'quiet' ? ['quiet', 'w'] : ['lockers', 'e'];
      if (t === 'quiet') return ['lodge', 'quiet'];
      return null;
    }
    const ps = poolStairs(t, p); if (ps !== undefined) return ps;
    if (t === 'ante') return p === 's' ? ['pL4', 'door'] : ['t1', 's'];
    const m = /^t(\d)$/.exec(t);
    if (m) {
      const k = +m[1];
      if (p === 's') return k === 1 ? ['ante', 'n'] : ['t' + (k - 1), 'n'];
      if (p === 'e' && k === 3) return ['learner', 'w'];
      if (k < 6) return ['t' + (k + 1), 's'];
      if (p === 'w') return ['hall', 'n'];
      return ['t1', 's'];                                                   // without the ink, room 6 opens back into room 1
    }
    if (t === 'learner') return ['t3', 'e'];
    if (t === 'hall') return { n: ['t6', 'w'], e: ['glass', 'w'], steps: ['basin', 'steps'] }[p] || null;
    if (t === 'basin') return ['hall', 'steps'];
    if (t === 'glass') return p === 'w' ? ['hall', 'e'] : null;
    return null;
  };

  const lapOrder = ['gNW', 'gNE', 'gSE', 'gSW'];
  const onEnter = (S, id, prev) => {
    if (id in ROOMS || id === 'r12big') S.inRoom = id;
    if (prev in ROOMS && /^gal/.test(id)) { S.lastRoom = prev; }
    if (S.redirect && /^gal/.test(id) && prev in ROOMS && S.redirectEntered) { S.redirect = null; S.redirectEntered = false; }
    if (S.redirect && id === S.redirect.to) S.redirectEntered = true;
    if (lapOrder.includes(id)) {
      S._lap = S._lap || []; const last = S._lap[S._lap.length - 1];
      if (last !== id) { S._lap.push(id); if (S._lap.length > 5) S._lap.shift(); const seq = S._lap.slice(-5).join(); for (const dir of [lapOrder, [...lapOrder].reverse()]) { for (let s = 0; s < 4; s++) { const want = [0, 1, 2, 3, 4].map(i => dir[(s + i) % 4]).join(); if (seq === want) { S.laps++; S._lap = [id]; } } } }
    }
    if (id === 'lockers' && prev === 'lockers') S.lockerLoops++;
    if (id === 't1' && prev === 't6') S.tileLoops++;
    if (id === 'ante') S.cubOpen = (S.cubOpen + 1 + Math.floor(S.t * 7) % 3) % 5;   // the open cubicle moves whenever you leave and come back
  };
  const onDoor = (S, tid, pid) => {
    // the door that opens onto the room you just left (from Night 2): first time for certain, then sometimes
    if (n >= 2 && /^gal[E]/.test(tid) && ['r9', 'r10', 'r11'].includes(pid) && S.lastRoom && S.lastRoom !== pid && ['r9', 'r10', 'r11'].includes(S.lastRoom) && !S.redirect) {
      const chance = S.redirectsUsed === 0 ? 1 : 0.35;
      if (((S.t * 9301 + 49297) % 233280) / 233280 < chance) { S.redirect = { from: tid + '.' + pid, to: S.lastRoom }; S.redirectsUsed++; }
    }
  };
  const theme = (t) => (t && t.theme) || TH.ward;
  const spawn = n <= 4 ? { cell: 'station', x: 5.6, z: 19.6, yaw: -PI / 2 } : { cell: 'pL0', x: 1.5, z: 1.1, yaw: 0 };
  const loops = S => n >= 5 ? S.tileLoops : S.lockerLoops;
  return { templates, link, onEnter, onDoor, theme, spawn, placeNames, state: S0, loops };
}
