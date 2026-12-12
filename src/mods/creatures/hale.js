// Mr. Hale: the night porter, five nights of rot. One SkinnedMesh (one draw call), plus drips (Points) and a wet trail (InstancedMesh).
// Procedural pose system with 2-bone IK: walk (dragging his right foot), stalk, freeze (when the torch is on him), peek, crawl (Night 4),
// sit, kneel, lunge (the catch), submerged (Night 5). His head follows you. From Night 3 it turns further than a neck should.
import * as THREE from 'three';
import { TAU, clamp, lerp, sstep, damp, gauss, mulberry, vnoise3, partFrom, smoothSeams, mergeParts, envelopeWeights, limbGeo, ringSurface, GLSL_NOISE } from './common.js';
import { attachLod } from './lod.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ skeleton (bind pose: arms and legs straight down, all rotations identity)
const B = { hips: 0, spine: 1, chest: 2, neck: 3, head: 4, jawL: 5, jawR: 6, clavL: 7, upperL: 8, foreL: 9, handL: 10, clavR: 11, upperR: 12, foreR: 13, handR: 14, thighL: 15, shinL: 16, footL: 17, thighR: 18, shinR: 19, footR: 20, cap: 21 };
const BIND = [ // [name, parent, worldPos, tail]
  ['hips', -1, V(0, 1.0, 0), V(0, 1.16, 0)],
  ['spine', 0, V(0, 1.16, 0), V(0, 1.36, 0)],
  ['chest', 1, V(0, 1.36, 0), V(0, 1.56, 0.01)],
  ['neck', 2, V(0, 1.56, 0.01), V(0, 1.68, 0.04)],
  ['head', 3, V(0, 1.68, 0.04), V(0, 1.9, 0.06)],
  ['jawL', 4, V(0.045, 1.735, 0.035), V(0.01, 1.66, 0.12)],
  ['jawR', 4, V(-0.045, 1.735, 0.035), V(-0.01, 1.66, 0.12)],
  ['clavL', 2, V(0.035, 1.5, 0), V(0.2, 1.5, 0)],
  ['upperL', 7, V(0.205, 1.49, 0), V(0.21, 1.17, 0)],
  ['foreL', 8, V(0.21, 1.17, 0), V(0.215, 0.87, 0)],
  ['handL', 9, V(0.215, 0.87, 0), V(0.215, 0.68, 0)],
  ['clavR', 2, V(-0.035, 1.5, 0), V(-0.2, 1.5, 0)],
  ['upperR', 11, V(-0.205, 1.49, 0), V(-0.21, 1.17, 0)],
  ['foreR', 12, V(-0.21, 1.17, 0), V(-0.215, 0.87, 0)],
  ['handR', 13, V(-0.215, 0.87, 0), V(-0.215, 0.68, 0)],
  ['thighL', 0, V(0.1, 0.96, 0), V(0.1, 0.53, 0)],
  ['shinL', 15, V(0.1, 0.53, 0), V(0.1, 0.09, 0)],
  ['footL', 16, V(0.1, 0.09, 0), V(0.1, 0.03, 0.17)],
  ['thighR', 0, V(-0.1, 0.96, 0), V(-0.1, 0.53, 0)],
  ['shinR', 18, V(-0.1, 0.53, 0), V(-0.1, 0.09, 0)],
  ['footR', 19, V(-0.1, 0.09, 0), V(-0.1, 0.03, 0.17)],
  ['cap', 4, V(0, 1.86, 0.05), V(0, 1.9, 0.08)],
];
const L_UP = 0.32, L_FORE = 0.30, L_THIGH = 0.43, L_SHIN = 0.44;
const HC = V(0, 1.755, 0.055);   // head centre
const HS = V(0.079, 0.122, 0.1); // head half-extents

// ------------------------------------------------------------------ palette
const COL = {
  coat: 0x27303b, coatDark: 0x161c24, trousers: 0x23252a, shoe: 0x121212, belt: 0x0d0d0d, brass: 0x8b7444,
  skin: 0x5b4033, lip: 0x553436, nail: 0x8d7a6c, sclera: 0xb8ab8c, iris: 0x1a1612, hair: 0x9a958c, mouth: 0x1e0b0b, teeth: 0xb5a98a,
  badge: 0xd9d4c4, ink: 0x1c1c1c, collar: 0x1d252f,
};

// head shape on the unit sphere (front = +z)
function headShape(n) {
  const ax = Math.abs(n.x), { x, y, z } = n; let r = 1;
  const front = sstep(0.35, 0.85, z);
  r += 0.09 * gauss((y - 0.33) ** 2 + 0.3 * (ax - 0.3) ** 2, 0.1) * front;                                // brow ridge
  r -= 0.21 * gauss((ax - 0.36) ** 2 + (y - 0.14) ** 2, 0.15) * sstep(0.4, 0.9, z);                         // deep sockets
  { const t = clamp((0.24 - y) / 0.52, 0, 1), on = sstep(0.26, 0.2, y) * sstep(-0.36, -0.27, y);           // long, bony nose
    r += on * (0.05 + 0.27 * t * t) * gauss(x * x, 0.045 + 0.06 * t) * sstep(0.6, 0.95, z); }
  r += 0.07 * gauss((ax - 0.13) ** 2 + (y + 0.29) ** 2, 0.07) * sstep(0.6, 0.9, z);                           // nostril wings
  r += 0.09 * gauss((ax - 0.6) ** 2 + (y + 0.02) ** 2, 0.15) * sstep(0.2, 0.7, z);                            // cheekbones
  r -= 0.12 * gauss((ax - 0.5) ** 2 + (y + 0.34) ** 2, 0.14) * sstep(0.1, 0.7, z);                            // hollow cheeks
  r += 0.07 * gauss((ax - 0.55) ** 2 + (y + 0.66) ** 2, 0.12) * sstep(0.0, 0.5, z);                           // jowls
  r -= 0.035 * gauss((y + 0.5 + 0.25 * x * x) ** 2, 0.03) * gauss(x * x, 0.3) * sstep(0.6, 0.92, z);          // mouth line, corners down
  r += 0.025 * gauss((y + 0.44) ** 2, 0.05) * gauss(x * x, 0.22) * sstep(0.7, 0.95, z);                       // thin upper lip
  r += 0.03 * gauss((y + 0.57) ** 2, 0.04) * gauss(x * x, 0.18) * sstep(0.7, 0.95, z);                        // lower lip
  r += 0.09 * gauss(x * x * 1.4 + (y + 0.82) ** 2, 0.14) * sstep(0.3, 0.8, z);                                // chin
  r *= 1 - 0.1 * sstep(0.55, 1, z) * (1 - Math.min(1, Math.abs(y) * 1.4)) * gauss(x * x, 0.35);               // flatter face
  r += 0.05 * gauss((ax - 0.72) ** 2 + (y + 0.52) ** 2, 0.12);                                                  // jaw corners
  r -= 0.07 * gauss((ax - 0.75) ** 2 + (y - 0.32) ** 2, 0.12) * sstep(-0.1, 0.5, z);                          // sunken temples
  if (z < 0) r *= 1 + 0.05 * (-z) * sstep(-0.6, 0.3, y);
  if (y < 0) r *= 1 - 0.1 * (-y) * sstep(0.2, -0.6, z);
  return r;
}
function headPoint(n, out = new THREE.Vector3()) {
  const r = headShape(n); let x = n.x * r, y = n.y * r, z = n.z * r;
  if (y < 0) x *= 1 - 0.13 * (-y);  // gaunt lower face
  if (y < -0.52) y = -0.52 + (y + 0.52) * 0.72;  // shorter chin
  return out.set(HC.x + x * HS.x, HC.y + y * HS.y, HC.z + z * HS.z);
}

// eye centres and their lid bones (22 lidL, 23 lidR)
const EYE_C = [1, -1].map(s => { const c = headPoint(new THREE.Vector3(s * 0.36, 0.15, 0.92).normalize()); c.z -= 0.0045; c.y -= 0.001; return c; });
B.lidL = 22; B.lidR = 23; B.lowL = 24; B.lowR = 25;
BIND.push(['lidL', 4, EYE_C[0].clone(), EYE_C[0].clone().add(V(0, 0.01, 0.01))], ['lidR', 4, EYE_C[1].clone(), EYE_C[1].clone().add(V(0, 0.01, 0.01))],
  ['lowL', 4, EYE_C[0].clone(), EYE_C[0].clone().add(V(0, -0.01, 0.01))], ['lowR', 4, EYE_C[1].clone(), EYE_C[1].clone().add(V(0, -0.01, 0.01))]);
const ER = 0.0136;

function buildHaleGeometry(quality) {
  const parts = [], q = quality >= 0.8 ? 1 : 0.7, S = n => Math.max(6, Math.round(n * q));
  const segs = BIND.map(b => ({ a: b[2], b: b[3] }));
  const add = (geo, opts, allowed) => { const p = partFrom(geo, opts); envelopeWeights(p, segs, allowed); parts.push(p); return p; };
  const skinMask = [1, 0.55, 0, 0];
  const rnd = mulberry(7);

  // ---------------- head (seam at the front so the jaw can split down the middle on Night 4)
  {
    const W = quality >= 0.8 ? 72 : 44, H = quality >= 0.8 ? 56 : 34, g = new THREE.SphereGeometry(1, W, H, Math.PI / 2);
    const p = g.attributes.position, n = new THREE.Vector3(), o = new THREE.Vector3();
    const jawW = new Float32Array(p.count), side = new Int8Array(p.count), dirs = [];
    for (let i = 0; i < p.count; i++) {
      n.fromBufferAttribute(p, i).normalize(); dirs.push(n.clone());
      headPoint(n, o); p.setXYZ(i, o.x, o.y, o.z);
      const ix = i % (W + 1);
      jawW[i] = sstep(-0.36, -0.5, n.y) * sstep(-0.45, 0.15, n.z);
      side[i] = ix === 0 ? 1 : ix === W ? -1 : (n.x >= 0 ? 1 : -1);
    }
    g.computeVertexNormals(); smoothSeams(g);
    const sk = new THREE.Color(COL.skin), lip = new THREE.Color(COL.lip), hair = new THREE.Color(COL.hair), dark = new THREE.Color(0x24170f);
    add(g, {
      color: COL.skin,
      colorFn: (v, c, nn, i) => {
        const d = dirs[i], ax = Math.abs(d.x);
        const sock = gauss((ax - 0.36) ** 2 + (d.y - 0.13) ** 2, 0.16) * sstep(0.4, 0.9, d.z);
        c.lerp(dark, sock * 0.75);
        const lips = gauss((d.y + 0.5) ** 2, 0.004) * gauss(d.x * d.x, 0.2) * sstep(0.75, 0.95, d.z); c.lerp(lip, lips * 0.9); c.lerp(new THREE.Color(0x0a0505), gauss((d.y + 0.505 + 0.25 * d.x * d.x) ** 2, 0.0009) * gauss(d.x * d.x, 0.09) * sstep(0.75, 0.95, d.z));
        const hairM = sstep(0.25, 0.5, d.y + (-d.z) * 0.35) * sstep(0.55, 0.3, d.z + 0.2 * d.y); // thin grey hair, combed back
        c.lerp(hair, hairM * (0.55 + 0.35 * vnoise3(d.x * 30, d.y * 30, d.z * 30)));
        const nos = gauss((ax - 0.1) ** 2 + (d.y + 0.33) ** 2, 0.0025) * sstep(0.7, 0.9, d.z); c.lerp(new THREE.Color(0x120706), nos * 0.9);
        const spot = sstep(0.72, 0.8, vnoise3(d.x * 14, d.y * 14, d.z * 14)) * sstep(0.1, 0.4, d.y); c.lerp(new THREE.Color(0x2e1c14), spot * 0.5);
        // stubble
        const stub = sstep(-0.2, -0.45, d.y) * sstep(0.1, 0.6, d.z); c.lerp(new THREE.Color(0x6b6660), stub * 0.25 * vnoise3(d.x * 60, d.y * 60, d.z * 60));
      },
      maskFn: (v, nn, i) => [1 - sstep(0.3, 0.6, dirs[i].y), 0.6, 0, 0],
      mask2Fn: (v, nn, i) => { const d = dirs[i]; const tw = (sx) => gauss((d.x - sx * 0.42) ** 2 + (d.y + 0.08) ** 2, 0.09) * sstep(0.3, 0.8, d.z); return [0, tw(1), 0, tw(-1)]; },
      weightFn: (v, i) => { const w = jawW[i]; return w > 0.001 ? [[B.head, 1 - w], [side[i] > 0 ? B.jawL : B.jawR, w]] : [[B.head, 1]]; },
    }, [B.head]);
    function sock(d) { return 0; }
    // mouth cavity, gums and teeth (seen when the jaw splits)
    const cav = new THREE.SphereGeometry(0.045, S(14), S(10)); cav.scale(0.85, 0.7, 0.9); cav.translate(HC.x, HC.y - 0.06, HC.z + 0.03);
    add(cav, { color: COL.mouth, mask: [0, 1, 0, 0] }, [B.head]);
    const tooth = (x, y, z, h, bone) => { const t = new THREE.BoxGeometry(0.0062, h, 0.005); t.translate(x, y, z); add(t, { color: COL.teeth, colorFn: (v, c) => c.offsetHSL(0, 0, (rnd() - 0.5) * 0.1), mask: [0, 1, 0, 0] }, [bone]); };
    for (let k = -4; k <= 4; k++) { const a = k * 0.13, up = headPoint(new THREE.Vector3(Math.sin(a), -0.46, Math.cos(a) * 1.0).normalize()), lo = headPoint(new THREE.Vector3(Math.sin(a), -0.55, Math.cos(a)).normalize());
      const inset = (p) => { p.sub(HC); p.multiplyScalar(0.9); return p.add(HC); }; inset(up); inset(lo);
      tooth(up.x, up.y - 0.002, up.z, 0.009 + rnd() * 0.005, B.head);
      tooth(lo.x, lo.y + 0.002, lo.z, 0.008 + rnd() * 0.006, k >= 0 ? B.jawL : B.jawR); }
    // eyes: yellowed, wet, deep in the sockets. The pupils take the torch and give it back cyan.
    for (const s of [1, -1]) {
      const c = EYE_C[s > 0 ? 0 : 1], L = s > 0;
      const e = new THREE.SphereGeometry(ER, S(20), S(16)); e.translate(c.x, c.y, c.z);
      const ic = new THREE.Color(COL.iris), ic2 = new THREE.Color(0x4a4232), sc = new THREE.Color(COL.sclera), red = new THREE.Color(0x7a2a22);
      add(e, { color: COL.sclera, colorFn: (v, col) => { const f = (v.z - c.z) / ER, rr = Math.hypot(v.x - c.x, v.y - c.y) / ER;
          col.copy(sc).lerp(red, 0.35 * sstep(0.5, -0.1, f) + 0.25 * vnoise3(v.x * 3000, v.y * 3000, 1) * sstep(0.7, 0.2, f));
          if (f > 0.7) { const ring = sstep(0.62, 0.58, rr); col.lerp(ic2.clone().lerp(ic, rr / 0.6), ring); if (rr < 0.62 && rr > 0.55) col.multiplyScalar(0.4); }
          if (rr < 0.3 && f > 0.9) col.setRGB(0.008, 0.008, 0.008); },
        maskFn: () => [0, 1, 0, 0], mask2Fn: (v) => [sstep(0.86, 0.96, (v.z - c.z) / ER), 0, 1, 0] }, [B.head]);
      // upper lid: a shell over the eye, hinged at its centre (bone), heavy and drooping. Blinks.
      const lidC = new THREE.Color(0x3b281f);
      const up = new THREE.SphereGeometry(ER * 1.12, S(20), S(10), 0, TAU, 0, Math.PI * 0.56); up.rotateX(-0.62); up.translate(c.x, c.y, c.z);
      add(up, { color: COL.skin, colorFn: (v, col) => { col.lerp(lidC, 0.5); const f = (v.z - c.z) / (ER * 1.12); if (f > 0.55 && v.y < c.y + ER * 0.45) col.lerp(new THREE.Color(0x1a0d09), 0.6); }, maskFn: () => [1, 0.8, 0, 0] }, [L ? B.lidL : B.lidR]);
      // lower lid: sagging, the rim red and wet (ectropion)
      const lo = new THREE.SphereGeometry(ER * 1.1, S(20), S(8), 0, TAU, Math.PI * 0.6, Math.PI * 0.4); lo.rotateX(0.22); lo.translate(c.x, c.y - 0.0012, c.z - 0.0008);
      add(lo, { color: COL.skin, colorFn: (v, col) => { const f = (v.z - c.z) / (ER * 1.1); col.lerp(new THREE.Color(0x4a2d26), 0.4); if (f > 0.3 && v.y > c.y - ER * 0.75) col.set(0x7d2b26); }, maskFn: (v) => [1, 1, 0, 0] }, [L ? B.lowL : B.lowR]);
      // the fold above the lid
      const fold = new THREE.TorusGeometry(ER * 1.2, 0.0022, 5, S(18), Math.PI * 0.9); fold.rotateZ(Math.PI * 0.05); fold.rotateX(-0.25); fold.translate(c.x, c.y + 0.001, c.z + 0.0015);
      add(fold, { color: 0x3a261d, mask: [1, 0.6, 0, 0] }, [B.head]);
      // ears
      const ear = new THREE.SphereGeometry(1, S(10), S(8)); ear.scale(0.008, 0.032, 0.019); ear.rotateY(s * 0.35);
      const ep = headPoint(new THREE.Vector3(s, 0.05, -0.05).normalize()); ear.translate(ep.x + s * 0.004, ep.y - 0.006, ep.z);
      add(ear, { color: COL.skin, colorFn: (v, col) => col.lerp(new THREE.Color(0x3a2219), 0.3), maskFn: () => [1, 0.6, 1, 0] }, [B.head]);
    }
    // porter's cap: crown, band, peak (own bone so it can come off)
    const crown = ringSurface(S(6), S(24), (t, v) => { const a = v * TAU, r = lerp(0.084, 0.095, t) * (1 + 0.03 * Math.sin(a * 2)), y = 1.81 + t * 0.07; return [Math.cos(a) * r, y + (Math.sin(a) > 0 ? 0 : 0.01) * t, 0.045 + Math.sin(a) * r * 1.08]; });
    add(crown, { color: COL.coat, colorFn: (v, c) => { if (v.y < 1.826) c.set(0x111418); }, mask: [0, 0.8, 0, 0] }, [B.cap]);
    const top = new THREE.CircleGeometry(0.097, S(24)); top.rotateX(-Math.PI / 2); top.scale(1, 1, 1.08); top.translate(0, 1.88, 0.045);
    add(top, { color: COL.coat, mask: [0, 0.8, 0, 0] }, [B.cap]);
    const peak = new THREE.CircleGeometry(0.088, S(16), 0, Math.PI); peak.rotateX(-Math.PI / 2 + 0.35); peak.scale(0.95, 1, 0.6); peak.translate(0, 1.815, 0.122);
    add(peak, { color: 0x0e1014, mask: [0, 0.6, 0, 0] }, [B.cap]);
    const capBadge = new THREE.BoxGeometry(0.03, 0.02, 0.004); capBadge.translate(0, 1.848, 0.15); add(capBadge, { color: COL.brass }, [B.cap]);
  }

  // ---------------- neck (gill slits open here from Night 3)
  { const g = limbGeo([0, 1.52, -0.005], [0, 1.7, 0.02], 0.042, 0.036, { seg: S(20), rings: S(16), sx: 1, sz: 0.9, bulge: 0.05, bulgeAt: 0.4 });
    { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let dz = 0; if (z > 0.01) { dz += 0.008 * gauss(x * x, 0.0002) * gauss((y - 1.6) ** 2, 0.0004); dz += 0.004 * gauss((Math.abs(x) - 0.018) ** 2, 0.00006) * sstep(1.55, 1.62, y); } p.setZ(i, z + dz); } g.computeVertexNormals(); smoothSeams(g); }
    add(g, { color: COL.skin, maskFn: (v) => { const side = sstep(0.025, 0.045, Math.abs(v.x)) * sstep(0.03, -0.02, v.z); const band = sstep(1.57, 1.59, v.y) * sstep(1.69, 1.665, v.y); return [1, 0.7, 0.2 * sstep(1.6, 1.56, v.y), side * band]; } }, [B.chest, B.neck, B.head]); }

  // ---------------- coat (porter's dust coat, soaked; the back of the hem drags on the floor)
  {
    const prof = [ // y, half-width, half-depth, z-centre
      [0.0, 0.31, 0.25, -0.05], [0.25, 0.28, 0.21, -0.03], [0.55, 0.245, 0.18, -0.01], [0.85, 0.205, 0.14, 0.0], [1.02, 0.19, 0.13, 0.0],
      [1.1, 0.195, 0.135, 0.0], [1.3, 0.215, 0.145, 0.0], [1.44, 0.235, 0.14, -0.005], [1.5, 0.215, 0.125, -0.005], [1.545, 0.14, 0.095, 0.0], [1.575, 0.075, 0.07, 0.01]];
    const at = y => { let i = 0; while (i < prof.length - 2 && prof[i + 1][0] < y) i++; const a = prof[i], b = prof[i + 1], t = sstep(0, 1, (y - a[0]) / (b[0] - a[0])); return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]; };
    const hemY = a => { const back = sstep(0.3, -0.95, Math.sin(a)); return 0.4 - back * 0.39 + (vnoise3(Math.cos(a) * 3, Math.sin(a) * 3, 1) - 0.5) * 0.06; };
    const g = ringSurface(S(40), S(40), (t, v) => {
      const a0 = Math.PI / 2 + v * TAU; // seam at the front: below the belt the coat hangs open
      const y0 = hemY(a0), y = lerp(y0, 1.575, Math.pow(t, 0.9));
      const gap = 0.42 * sstep(1.0, 0.55, y) + 0.04;
      const a = Math.PI / 2 + gap + v * (TAU - 2 * gap);
      let [w, d, zc] = at(Math.max(y, 0.0));
      const low = sstep(1.0, 0.15, y);
      const fold = 1 + low * (0.06 * Math.sin(a * 9 + vnoise3(y * 3, a, 2) * 4) + 0.03 * Math.sin(a * 17 + y * 6)) + sstep(1.12, 1.0, y) * sstep(0.92, 1.0, y) * -0.04;
      return [Math.cos(a) * w * fold, y, zc + Math.sin(a) * d * fold];
    });
    const coat = new THREE.Color(COL.coat), dk = new THREE.Color(COL.coatDark);
    add(g, {
      color: COL.coat,
      colorFn: (v, c) => {
        c.lerp(dk, sstep(0.75, 0.05, v.y) * 0.7);                                   // soaked from the hem up
        if (v.z > 0 && Math.abs(v.x) < 0.012 && v.y < 1.5 && v.y > 1.0) c.multiplyScalar(0.55);  // placket
        for (const by of [1.4, 1.27, 1.14, 0.88, 0.7]) if (v.z > 0 && Math.abs(v.x) < 0.012 && Math.abs(v.y - by) < 0.012) c.set(0x3b3a33);
        if (v.z > 0 && Math.abs(v.x - 0.12) < 0.07 && Math.abs(v.y - 0.75) < 0.004) c.multiplyScalar(0.5);  // pocket seam
      },
      maskFn: (v) => [0, 0.55 + 0.45 * sstep(0.9, 0.1, v.y), 0, 0],
      mask2Fn: () => [0, 0, 0, 0],
      weightFn: (v) => {
        if (v.y > 1.12) return null;
        const wt = sstep(1.02, 0.4, v.y), sL = clamp(0.5 + v.x / 0.16, 0, 1);
        return [[B.hips, 1 - wt * 0.75 + 1e-4], [B.thighL, wt * 0.75 * sL + 1e-4], [B.thighR, wt * 0.75 * (1 - sL) + 1e-4]];
      },
    }, [B.hips, B.spine, B.chest, B.clavL, B.clavR]);
    // turned-up sodden collar (open at the front)
    const col = ringSurface(S(5), S(26), (t, v) => { const a = Math.PI / 2 + (0.09 + v * 0.82) * TAU, r = lerp(0.085, 0.104, t), y = lerp(1.535, 1.695, t) - (Math.sin(a) > 0.5 ? 0.012 * t : 0); return [Math.cos(a) * r, y, 0.015 + Math.sin(a) * r * 0.9]; });
    add(col, { color: COL.collar, maskFn: (v) => [0, 1, 0.8 * sstep(1.58, 1.62, v.y), 0] }, [B.chest, B.neck]);
    // belt, buckle, key ring
    const belt = ringSurface(2, S(32), (t, v) => { const a = v * TAU; return [Math.cos(a) * 0.198, 1.025 + t * 0.042, Math.sin(a) * 0.137]; });
    add(belt, { color: COL.belt, mask: [0, 0.6, 0, 0] }, [B.hips, B.spine]);
    const buck = new THREE.BoxGeometry(0.05, 0.045, 0.01); buck.translate(0, 1.046, 0.14); add(buck, { color: COL.brass }, [B.hips]);
    const ring = new THREE.TorusGeometry(0.022, 0.003, 5, S(12)); ring.rotateY(Math.PI / 2 - 0.3); ring.translate(0.19, 1.0, 0.07); add(ring, { color: 0x77736a }, [B.hips]);
    for (let k = 0; k < 4; k++) { const key = new THREE.BoxGeometry(0.008, 0.05 - k * 0.005, 0.003); key.translate(0, -0.03, 0); key.rotateZ((k - 1.5) * 0.25); key.translate(0.195, 0.985, 0.075 + k * 0.004); add(key, { color: k === 1 ? COL.brass : 0x7c786e }, [B.hips]); }
    // name badge, left chest: HALE
    const badge = new THREE.BoxGeometry(0.075, 0.024, 0.004); badge.rotateX(-0.12); badge.translate(0.105, 1.355, 0.143);
    add(badge, { color: COL.badge, colorFn: (v, c) => { const lx = (v.x - 0.105) / 0.075 + 0.5, ly = (v.y - 1.355) / 0.024 + 0.5; if (ly > 0.3 && ly < 0.7 && lx > 0.15 && lx < 0.85) c.set(COL.ink); } }, [B.chest]);
  }

  // ---------------- sleeves, wrists, hands
  for (const s of [1, -1]) {
    const L = s > 0, clav = L ? B.clavL : B.clavR, up = L ? B.upperL : B.upperR, fo = L ? B.foreL : B.foreR, ha = L ? B.handL : B.handR;
    const sl = limbGeo([s * 0.185, 1.5, 0], [s * 0.215, 0.905, 0.0], 0.052, 0.054, { seg: S(14), rings: S(22), cap1: false, noise: 0.12, bulge: -0.08, bulgeAt: 0.5 });
    add(sl, { color: COL.coat, colorFn: (v, c) => { c.lerp(new THREE.Color(COL.coatDark), sstep(1.05, 0.9, v.y) * 0.7); }, maskFn: (v) => [0, 0.7 + 0.3 * sstep(1.1, 0.9, v.y), 0, 0], mask2Fn: () => [0, 0, 0, 0] }, [clav, up, fo]);
    const cuffIn = new THREE.CylinderGeometry(0.05, 0.05, 0.03, S(12), 1, true); cuffIn.translate(s * 0.215, 0.92, 0); add(cuffIn, { color: 0x0b0d10 }, [fo]);
    const wr = limbGeo([s * 0.215, 0.98, 0], [s * 0.217, 0.855, 0.0], 0.03, 0.031, { seg: S(10), rings: 6 }); add(wr, { color: COL.skin, mask: skinMask }, [fo, ha]);
    // palm: palm faces the thigh (normal -s on x)
    const palm = new THREE.SphereGeometry(1, S(12), S(10)); palm.scale(0.016, 0.052, 0.042); palm.translate(s * 0.218, 0.81, 0.0); add(palm, { color: COL.skin, mask: skinMask }, [ha]);
    // long fingers, slightly curled toward the palm
    const fz = [0.03, 0.01, -0.01, -0.029], fl = [0.1, 0.112, 0.105, 0.085];
    for (let k = 0; k < 4; k++) {
      const x0 = s * 0.217, y0 = 0.765, z0 = fz[k] * 1.05, l = fl[k];
      const k1 = [x0 - s * 0.008, y0 - l * 0.55, z0 + 0.003], k2 = [x0 - s * 0.022, y0 - l * 0.95, z0 + 0.004];
      const a = limbGeo([x0, y0 + 0.01, z0], k1, 0.0095, 0.0085, { seg: 7, rings: 3 }), b = limbGeo(k1, k2, 0.0083, 0.0068, { seg: 7, rings: 3 });
      add(a, { color: COL.skin, mask: skinMask }, [ha]);
      add(b, { color: COL.skin, colorFn: (v, c) => { const t = Math.hypot(v.x - k2[0], v.y - k2[1], v.z - k2[2]); if (t < 0.016 && (v.x - x0) * -s > 0.012) c.set(COL.nail); }, mask: skinMask }, [ha]);
    }
    const th = limbGeo([s * 0.21, 0.82, 0.038], [s * 0.2, 0.755, 0.058], 0.011, 0.008, { seg: 7, rings: 4 }); add(th, { color: COL.skin, mask: skinMask }, [ha]);
  }

  // ---------------- trousers and shoes
  for (const s of [1, -1]) {
    const L = s > 0, th = L ? B.thighL : B.thighR, sh = L ? B.shinL : B.shinR, ft = L ? B.footL : B.footR;
    const leg = limbGeo([s * 0.1, 1.0, 0], [s * 0.1, 0.075, 0.0], 0.08, 0.055, { seg: S(12), rings: S(22), cap1: false, noise: 0.08 });
    add(leg, { color: COL.trousers, colorFn: (v, c) => c.multiplyScalar(lerp(0.55, 1, sstep(0.05, 0.5, v.y))), maskFn: (v) => [0, 0.6 + 0.4 * sstep(0.5, 0.1, v.y), 0, 0] }, [B.hips, th, sh]);
    const shoe = new THREE.SphereGeometry(1, S(14), S(8)); shoe.scale(0.055, 0.045, 0.14);
    { const p = shoe.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i); if (y < -0.02) p.setY(i, -0.02 - (y + 0.02) * 0.2); } shoe.computeVertexNormals(); }
    shoe.translate(s * 0.1, 0.05, 0.05); add(shoe, { color: COL.shoe, mask: [0, 0.8, 0, 0] }, [ft]);
  }
  return mergeParts(parts, { skin: true });
}

// ------------------------------------------------------------------ material (one MeshStandardMaterial, shader patched)
function haleMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aMask; attribute vec4 aMask2; varying vec4 vMask; varying vec4 vMask2; varying vec3 vLocal;
        uniform float uTime, uGill, uMoss, uRot; uniform vec2 uTwitch;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vMask = aMask; vMask2 = aMask2; vLocal = position;
        // gill slits flutter (Night 3+)
        float gb = fract((position.y - 1.585) / 0.026);
        float lip = smoothstep(0.55, 0.75, gb) * smoothstep(1.0, 0.8, gb);
        transformed += objectNormal * aMask.w * uGill * lip * (0.0025 + 0.004 * (0.5 + 0.5 * sin(uTime * 7.0 + position.y * 90.0)));
        // moss swells in the ears and collar
        transformed += objectNormal * aMask.z * uMoss * 0.004;
        // waterlogged swelling of the skin
        transformed += objectNormal * aMask.x * uRot * 0.0025;
        // facial twitch: a tic under one eye
        float tw = aMask2.y * uTwitch.x + aMask2.w * uTwitch.y;
        transformed += objectNormal * tw * 0.0028; transformed.y += tw * 0.0018;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vMask; varying vec4 vMask2; varying vec3 vLocal;
        uniform float uTime, uWet, uGill, uMoss, uRot, uPale, uEye, uTorchEye, uFade;
        uniform vec3 uRotTint; uniform vec3 uEyeCol;
        ${GLSL_NOISE}
        vec3 cr_perturb(vec3 sp, vec3 sn, vec2 dh, float fd) {
          vec3 sx = normalize(dFdx(sp)), sy = normalize(dFdy(sp)); vec3 r1 = cross(sy, sn), r2 = cross(sn, sx);
          float det = dot(sx, r1) * fd; vec3 g = sign(det) * (dh.x * r1 + dh.y * r2); return normalize(abs(det) * sn - g); }
        float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
        const vec3 HC = vec3(${HC.x.toFixed(4)}, ${HC.y.toFixed(4)}, ${HC.z.toFixed(4)}); const vec3 HS = vec3(${HS.x.toFixed(4)}, ${HS.y.toFixed(4)}, ${HS.z.toFixed(4)});`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float sk = vMask.x;
        float mott = cr_fbm(vLocal * 55.0);
        vec3 pale = mix(diffuseColor.rgb, vec3(0.34, 0.33, 0.31), uPale);                         // waterlogged, blanched
        pale = mix(pale, pale * uRotTint * (0.75 + 0.5 * mott), uRot);                              // rot mottling
        float vein = smoothstep(0.47, 0.5, cr_n3(vLocal * 140.0)) * smoothstep(0.53, 0.5, cr_n3(vLocal * 140.0));
        pale = mix(pale, vec3(0.14, 0.18, 0.2), vein * uRot * 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, pale, sk);
        // gill slits: dark wet red lines
        float gb = fract((vLocal.y - 1.585) / 0.026);
        float slit = smoothstep(0.62, 0.7, gb) * smoothstep(0.82, 0.74, gb) * vMask.w * uGill;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.28, 0.03, 0.04), slit);
        // moss
        float ms = smoothstep(0.42, 0.62, cr_fbm(vLocal * 160.0)) * vMask.z * uMoss;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.2, 0.06) * (0.6 + 0.8 * cr_n3(vLocal * 400.0)), ms);
        // ---- skin and cloth micro-detail: a height field, turned into normals below (screen-space bump)
        float bumpH = 0.0, groove = 0.0, bead = 0.0, bumpK = 0.0;
        if (sk > 0.5) {
          bumpH = cr_n3(vLocal * 900.0) * 0.25 + cr_n3(vLocal * 260.0) * 0.35;                       // pores, unevenness
          bead = smoothstep(0.8, 0.9, cr_n3(vLocal * 380.0 + vec3(0.0, uTime * 0.02, 0.0))) * clamp(uWet * 1.2, 0.0, 1.0);
          bumpH += bead * 0.9;
          bumpK = 0.0016;
          if (vLocal.y > 1.6) {
            vec3 q = (vLocal - HC) / HS; float fr = smoothstep(0.3, 0.75, q.z / max(0.001, length(q)));
            float fore = smoothstep(0.26, 0.38, q.y) * smoothstep(0.78, 0.6, q.y) * fr;
            float ln = pow(abs(sin(q.y * 46.0 + sin(q.x * 5.0) * 1.2)), 7.0); groove += fore * ln * 0.9;
            vec2 oc = vec2(abs(q.x) - 0.64, q.y - 0.12); float ang = atan(oc.y, oc.x); float cf = pow(abs(sin(ang * 8.0)), 10.0) * exp(-dot(oc, oc) / 0.03) * step(0.0, oc.x + 0.05);
            groove += cf * 0.9 * fr;
            float bag = smoothstep(0.035, 0.0, abs(length(vec2(abs(q.x) - 0.36, (q.y + 0.02) * 1.5)) - 0.27)) * step(q.y, 0.06) * fr;
            groove += bag * (0.6 + uRot * 0.6);
            float nl = smoothstep(0.05, 0.0, seg(vec2(abs(q.x), q.y), vec2(0.2, -0.22), vec2(0.38, -0.58))) * fr; groove += nl * 0.9;
            float brow = smoothstep(0.04, 0.0, abs(q.y - 0.42 - abs(q.x) * 0.15)) * step(abs(q.x), 0.18) * fr; groove += brow * 0.5;   // the worried vertical-ish crease
            float lipl = pow(abs(sin(q.x * 90.0)), 8.0) * smoothstep(0.08, 0.0, abs(q.y + 0.49)) * step(abs(q.x), 0.3) * fr; groove += lipl * 0.6;
            // lips: thin, grey-violet, a dark wet line between them; corners turned down
            float my = q.y + 0.5 + 0.28 * q.x * q.x;
            float lipsM = smoothstep(0.07, 0.0, abs(my + 0.005)) * smoothstep(0.34, 0.24, abs(q.x)) * fr;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.12, 0.13), lipsM * 0.55);
            float mline = smoothstep(0.016, 0.0, abs(my)) * smoothstep(0.33, 0.22, abs(q.x)) * fr;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.01, 0.012), mline * 0.95); groove += mline * 0.6;
            bead = max(bead, lipsM * 0.5);
            bumpH -= groove * 1.6; bumpK = 0.0022;
            diffuseColor.rgb *= 1.0 - clamp(groove, 0.0, 1.0) * 0.35;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.07, 0.06), bag * 0.3);
            // blood under thin skin: ears, nose tip, eyelids
            float nose = exp(-(q.x * q.x + (q.y + 0.3) * (q.y + 0.3)) / 0.02) * fr;
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.25, 0.85, 0.8), nose * 0.5 * (1.0 - uRot));
          }
        } else if (vMask2.z < 0.5) {
          bumpH = (sin(vLocal.x * 1400.0 + vLocal.z * 900.0) * sin(vLocal.y * 1500.0)) * 0.12 + cr_fbm(vLocal * 22.0) * 1.2;   // weave + creases
          bumpK = 0.0018;
        }
        // wet darkening and running water streaks
        float wet = clamp(uWet * vMask.y, 0.0, 1.0);
        float col = floor(vLocal.x * 260.0 + vLocal.z * 190.0);
        float streak = smoothstep(0.7, 1.0, fract(vLocal.y * 1.3 + uTime * (0.35 + 0.3 * cr_h3(vec3(col))) + cr_h3(vec3(col, 1.0, 2.0)) * 7.0)) * step(0.7, cr_h3(vec3(col, 3.0, 5.0)));
        diffuseColor.rgb *= 1.0 - 0.28 * wet;
        float wetStreak = streak * wet;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.55, wet);
        roughnessFactor = mix(roughnessFactor, 0.25, wetStreak);
        roughnessFactor = mix(roughnessFactor, mix(0.62, 0.44, uWet), sk);
        roughnessFactor = mix(roughnessFactor, 0.06, bead);
        roughnessFactor = mix(roughnessFactor, 0.62, clamp(groove, 0.0, 1.0) * sk);
        roughnessFactor = mix(roughnessFactor, 0.03, vMask2.z);
        roughnessFactor = mix(roughnessFactor, 0.15, vMask.z * uMoss * 0.0 + slit);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (bumpK > 0.0) normal = cr_perturb(-vViewPosition, normal, vec2(dFdx(bumpH), dFdy(bumpH)) * bumpK * 150.0, faceDirection);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += uEyeCol * vMask2.x * (uEye + uTorchEye);
        `)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        gl_FragColor.rgb *= uFade;`);
  };
  m.customProgramCacheKey = () => 'lullaby-hale-v2';
  return m;
}

// ------------------------------------------------------------------ drips and the wet trail
function makeDrips(scene, N) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(N * 3), life = new Float32Array(N);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aLife', new THREE.BufferAttribute(life, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uSize: { value: 1 } },
    vertexShader: `attribute float aLife; varying float vL; varying float vD; uniform float uSize; void main(){ vL = aLife; vec4 mv = modelViewMatrix * vec4(position,1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; gl_PointSize = aLife > 0.0 ? uSize * 34.0 / max(0.3, -mv.z) : 0.0; }`,
    fragmentShader: `varying float vL; varying float vD; void main(){ vec2 c = gl_PointCoord - 0.5; float s = exp(-c.x*c.x*90.0) * smoothstep(0.5, 0.1, abs(c.y)); if (s < 0.02 || vL <= 0.0) discard; gl_FragColor = vec4(vec3(0.62, 0.72, 0.74), s * 0.55 * exp(-vD * 0.07)); }` });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 2; scene.add(pts);
  const vel = new Float32Array(N), floor = new Float32Array(N); let next = 0;
  return {
    pts, spawn(x, y, z, fy) { const i = next; next = (next + 1) % N; pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; vel[i] = -0.2 - Math.random() * 0.4; life[i] = 1; floor[i] = fy; },
    update(dt, onLand) { for (let i = 0; i < N; i++) { if (life[i] <= 0) continue; vel[i] -= 9.8 * dt; pos[i * 3 + 1] += vel[i] * dt; if (pos[i * 3 + 1] <= floor[i]) { life[i] = 0; onLand && onLand(pos[i * 3], floor[i], pos[i * 3 + 2]); } }
      g.attributes.position.needsUpdate = true; g.attributes.aLife.needsUpdate = true; },
    dispose() { scene.remove(pts); g.dispose(); m.dispose(); },
  };
}
function makeTrail(scene, N) {
  const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
  const age = new THREE.InstancedBufferAttribute(new Float32Array(N).fill(99), 1), kind = new THREE.InstancedBufferAttribute(new Float32Array(N), 1);
  geo.setAttribute('aAge', age); geo.setAttribute('aKind', kind);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { uLife: { value: 26 } },
    vertexShader: `attribute float aAge; attribute float aKind; varying float vA; varying float vK; varying vec2 vUv; varying float vD; void main(){ vA = aAge; vK = aKind; vUv = uv; vec4 mv = modelViewMatrix * instanceMatrix * vec4(position,1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uLife; varying float vA; varying float vK; varying vec2 vUv; varying float vD;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec2 c = vUv - 0.5; float r = length(c * vec2(1.0, 1.0)); float edge = 0.38 + 0.12 * n(vUv * 7.0 + vK * 3.1);
        float ring = vK > 1.5 ? smoothstep(0.05, 0.0, abs(r - vA * 0.45)) * (1.0 - vA) : 0.0;
        float a = (vK > 1.5) ? ring * 0.5 : smoothstep(edge, edge - 0.12, r) * 0.5 * (1.0 - smoothstep(uLife * 0.5, uLife, vA));
        if (a < 0.01) discard;
        gl_FragColor = vec4(vK > 1.5 ? vec3(0.5, 0.58, 0.6) : vec3(0.008, 0.012, 0.014), a * exp(-vD * 0.05)); }` });
  const mesh = new THREE.InstancedMesh(geo, m, N); mesh.frustumCulled = false; mesh.renderOrder = 1; scene.add(mesh);
  const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < N; i++) { mat.makeScale(0, 0, 0); mesh.setMatrixAt(i, mat); }
  let next = 0;
  return {
    mesh, add(x, y, z, yaw, sx, sz, k = 0) { const i = next; next = (next + 1) % N; q.setFromAxisAngle(up, yaw); mat.compose(p.set(x, y + 0.004 + i * 0.00002, z), q, s.set(sx, 1, sz)); mesh.setMatrixAt(i, mat); age.array[i] = 0; kind.array[i] = k; mesh.instanceMatrix.needsUpdate = true; age.needsUpdate = kind.needsUpdate = true; },
    update(dt) { for (let i = 0; i < N; i++) age.array[i] += kind.array[i] > 1.5 ? dt * 1.4 : dt; age.needsUpdate = true; },
    clear() { age.array.fill(99); age.needsUpdate = true; },
    dispose() { scene.remove(mesh); geo.dispose(); m.dispose(); },
  };
}

// ------------------------------------------------------------------ poses
// Every pose returns the same shape; poses blend by weight. Positions are in Hale's own space (feet on y=0, facing +z).
// hand*: offset from the shoulder, or an absolute point when handAbs* = 1.
function basePose() { return { root: [0, 0.98, 0], rootRot: [0.1, 0, 0], spine: [0.06, 0, 0], chest: [0.14, 0, 0], neck: [-0.12, 0, 0], head: [0, 0, 0],
  footL: [0.11, 0, 0], footR: [-0.11, 0, 0], fpL: 0, fpR: 0, poleL: [0.1, 0, 1], poleR: [-0.1, 0, 1],
  handL: [0.02, -0.6, 0.03], handR: [-0.02, -0.6, 0.03], handAbsL: 0, handAbsR: 0, hAbsL: [0, 0, 0], hAbsR: [0, 0, 0],
  elbL: [0.4, 0, -1], elbR: [-0.4, 0, -1], clavL: [0, 0, 0], clavR: [0, 0, 0], jaw: 0, split: 0, look: 0.8 }; }

const POSES = {
  idle(t, ph, st) { const p = basePose(); const sw = Math.sin(t * 0.6);
    p.root = [0.01 * sw, 0.975, 0]; p.rootRot = [0.12, 0, 0.015 * sw]; p.head = [0, 0, 0.22 + 0.04 * Math.sin(t * 0.37)];
    p.footL = [0.12, 0, 0.03]; p.footR = [-0.12, 0, -0.04]; p.handR = [-0.03, -0.62, 0.02]; p.clavR = [0, 0, -0.08 * (st >= 2)]; return p; },
  walk(t, ph, st) { const p = basePose(), s = Math.sin(ph), c = Math.cos(ph), A = 0.26;
    const limp = Math.max(0, Math.cos(ph)); // standing on the bad right leg
    p.root = [-0.03 * c, 0.965 + 0.016 * Math.cos(2 * ph) - 0.03 * limp, 0]; p.rootRot = [0.13, 0.07 * s, -0.05 * limp];
    p.chest = [0.16, -0.08 * s, 0.03 * limp]; p.head = [0, 0, 0.12];
    p.footL = [0.11, 0.09 * Math.max(0, c), A * s]; p.fpL = 0.35 * Math.max(0, c) - 0.15 * Math.max(0, -c) * (s > 0);
    p.footR = [-0.11, 0.012 * Math.max(0, -c), A * 0.85 * -s]; p.fpR = -0.32 * Math.max(0, -c) - 0.12; // the right toe scrapes
    p.handL = [0.03, -0.6, 0.04 - 0.11 * s]; p.handR = [-0.04, -0.63, 0.0 + 0.03 * Math.sin(ph - 0.8)]; p.clavR = [0, 0, -0.1 * (st >= 2)];
    return p; },
  stalk(t, ph, st) { const p = POSES.walk(t, ph, st), s = Math.sin(ph), c = Math.cos(ph);
    p.root[1] -= 0.11; p.rootRot[0] = 0.42; p.chest[0] = 0.22; p.neck = [-0.55, 0, 0]; p.head = [-0.15, 0, 0.3];
    p.footL[1] = 0.13 * Math.max(0, c); p.footL[2] *= 1.05; p.poleL = [0.3, 0, 1]; p.poleR = [-0.3, 0, 1];
    p.handL = [0.0, -0.36, 0.45 + 0.03 * s]; p.handR = [-0.02, -0.5, 0.3 - 0.03 * s]; p.elbL = [0.4, -1, -0.2]; p.elbR = [-0.4, -1, -0.2]; p.look = 1; return p; },
  peek(t, ph, st) { const p = POSES.idle(t, ph, st);
    p.root = [0.08, 0.95, 0]; p.rootRot = [0.12, 0.25, 0.42]; p.chest = [0.1, 0.1, 0.15]; p.head = [0, 0, -0.95];
    p.footL = [0.18, 0, 0.0]; p.footR = [-0.12, 0, -0.08]; p.handL = [0.05, 0.02, 0.3]; p.elbL = [1, -1, 0]; p.look = 1; return p; },
  crawl(t, ph, st) { const p = basePose(), s = Math.sin(ph), c = Math.cos(ph), A = 0.17;
    p.root = [0.02 * c, 0.74 + 0.02 * Math.cos(2 * ph), -0.25]; p.rootRot = [1.72, 0.08 * s, 0.05 * c]; p.spine = [0.05, 0, 0]; p.chest = [0.12, 0.06 * s, 0];
    p.neck = [-0.95, 0, 0]; p.head = [-0.5, 0, 0.35]; p.look = 1;
    p.handAbsL = p.handAbsR = 1;
    p.hAbsL = [0.36, 0.1 + 0.1 * Math.max(0, -c), 0.42 + A * -s]; p.hAbsR = [-0.36, 0.1 + 0.1 * Math.max(0, c), 0.42 + A * s];
    p.elbL = [1.2, 1.4, 0.2]; p.elbR = [-1.2, 1.4, 0.2]; p.clavL = [0, 0.0, 0.25]; p.clavR = [0, 0.0, -0.25];
    p.footL = [0.22, 0.08 * Math.max(0, c), -0.72 + A * s]; p.footR = [-0.22, 0.08 * Math.max(0, -c), -0.72 - A * s]; p.fpL = p.fpR = -0.6;
    p.poleL = [1, 0.4, 0.3]; p.poleR = [-1, 0.4, 0.3]; p.jaw = 0.25; return p; },
  sit(t, ph, st) { const p = basePose(), b = Math.sin(t * 0.9);
    p.root = [0, 0.56, -0.08]; p.rootRot = [-0.12, 0, 0.04]; p.spine = [0.1, 0, 0]; p.chest = [0.3 + 0.01 * b, 0, 0]; p.neck = [0.1, 0, 0]; p.head = [0.15, 0, 0.3];
    p.footL = [0.15, 0, 0.42]; p.footR = [-0.15, 0, 0.4]; p.poleL = [0.3, 0.5, 1]; p.poleR = [-0.3, 0.5, 1];
    p.handAbsL = p.handAbsR = 1; p.hAbsL = [0.14, 0.62, 0.3]; p.hAbsR = [-0.14, 0.62, 0.28]; p.elbL = [1, 0, -0.5]; p.elbR = [-1, 0, -0.5]; p.look = 0.75; return p; },
  kneel(t, ph, st) { const p = basePose();
    p.root = [0, 0.6, -0.1]; p.rootRot = [0.35, 0, 0]; p.chest = [0.2, 0, 0]; p.neck = [0.2, 0, 0]; p.head = [0.25, 0, 0.15];
    p.footL = [0.13, 0, 0.32]; p.footR = [-0.13, 0.02, -0.42]; p.fpR = -0.9; p.poleL = [0.2, 0.3, 1]; p.poleR = [-0.1, -1, 0.6];
    p.handAbsL = 1; p.hAbsL = [0.12, 0.35, 0.55]; p.handR = [-0.05, -0.5, 0.1]; p.look = 0.6; return p; },
  lunge(t, ph, st) { const p = basePose(), j = Math.sin(t * 31) * 0.02;
    p.root = [0, 0.9, 0.25]; p.rootRot = [0.5, 0, 0]; p.chest = [0.12, 0, 0]; p.neck = [-0.5, 0, 0]; p.head = [-0.3, 0, 0.35 + j];
    p.footL = [0.14, 0, 0.45]; p.footR = [-0.12, 0, -0.35]; p.fpR = -0.5;
    p.handAbsL = p.handAbsR = 1; p.hAbsL = [0.25, 1.55, 0.75]; p.hAbsR = [-0.22, 1.45, 0.8]; p.elbL = [1, -0.6, 0]; p.elbR = [-1, -0.6, 0];
    p.jaw = 1; p.split = st >= 4 ? 1 : 0; p.look = 1; return p; },
  submerged(t, ph, st) { const p = basePose(), b = Math.sin(t * 0.7);
    p.root = [0, -0.52 + 0.025 * b, 0]; p.rootRot = [0.42, 0, 0.05 * Math.sin(t * 0.4)]; p.chest = [0.2, 0, 0]; p.neck = [0.15, 0, 0]; p.head = [0.35, 0, 0.18];
    p.footL = [0.15, -1.5, -0.3]; p.footR = [-0.15, -1.5, -0.4];
    p.handL = [0.4, -0.2, 0.25 + 0.05 * b]; p.handR = [-0.4, -0.25, 0.2 - 0.05 * b]; p.elbL = [0.4, -1, 0]; p.elbR = [-0.4, -1, 0]; p.look = 0.5; return p; },
};
POSES.freeze = POSES.walk; // freezing = the walk held mid-step (phase stops), head snaps to you

function blendInto(out, p, w) {
  for (const k in p) { const v = p[k]; if (Array.isArray(v)) { const o = out[k] || (out[k] = [0, 0, 0]); for (let i = 0; i < 3; i++) o[i] += v[i] * w; } else out[k] = (out[k] || 0) + v * w; }
}

// ------------------------------------------------------------------ stage table (story bible: decay per night)
const STAGES = {
  1: { rot: 0.08, wet: 0.45, pale: 0.12, gill: 0, moss: 0, eye: 0.0, tint: [0.92, 0.95, 0.95], cap: 1, drip: 10, maxYaw: 1.25, speed: 1.0 },
  2: { rot: 0.3, wet: 0.85, pale: 0.55, gill: 0, moss: 0, eye: 0.05, tint: [0.9, 0.95, 0.92], cap: 1, drip: 22, maxYaw: 1.4, speed: 1.0 },
  3: { rot: 0.6, wet: 1, pale: 0.5, gill: 1, moss: 1, eye: 0.12, tint: [0.78, 0.98, 0.82], cap: 0, drip: 34, maxYaw: 2.4, speed: 1.0 },
  4: { rot: 0.85, wet: 1, pale: 0.45, gill: 1, moss: 1, eye: 0.25, tint: [0.66, 0.95, 0.74], cap: 0, drip: 45, maxYaw: 2.9, speed: 1.0 },
  5: { rot: 1, wet: 1, pale: 0.6, gill: 1, moss: 1, eye: 0.35, tint: [0.62, 0.9, 0.78], cap: 0, drip: 0, maxYaw: 1.2, speed: 1.0 },
};

export function createHale(scene, { quality = 1, stage = 1, drips = true, trail = true } = {}) {
  const group = new THREE.Group(); group.name = 'Hale';
  const U = { uTime: { value: 0 }, uWet: { value: 0.5 }, uGill: { value: 0 }, uMoss: { value: 0 }, uRot: { value: 0 }, uPale: { value: 0 }, uEye: { value: 0 }, uTorchEye: { value: 0 }, uFade: { value: 1 }, uTwitch: { value: new THREE.Vector2() },
    uRotTint: { value: new THREE.Vector3(1, 1, 1) }, uEyeCol: { value: new THREE.Color(0x3ff2e0) } };
  const geo = buildHaleGeometry(quality), mat = haleMaterial(U);
  // bones
  const bones = BIND.map(([name]) => { const b = new THREE.Bone(); b.name = name; return b; });
  BIND.forEach(([, parent, pos], i) => { if (parent < 0) bones[i].position.copy(pos); else { bones[i].position.copy(pos).sub(BIND[parent][2]); bones[parent].add(bones[i]); } });
  const mesh = new THREE.SkinnedMesh(geo, mat); mesh.add(bones[0]); mesh.bind(new THREE.Skeleton(bones)); mesh.frustumCulled = false;
  group.add(mesh); scene.add(group); group.userData.head = bones[B.head]; group.userData.hale = true;
  // v2 (GRAPHICS item 2): LOD 1 from 7 m, LOD 2 from 16 m. Same vertices, skeleton and material, so every stage looks right.
  const lod = attachLod(mesh, quality >= 0.8 ? 'hale_q1' : 'hale_q05', d => d > 16 ? 2 : d > 7 ? 1 : 0);
  const restPos = bones.map(b => b.position.clone());

  const dripSys = drips ? makeDrips(scene, quality >= 0.8 ? 160 : 90) : null;
  const trailSys = trail ? makeTrail(scene, 96) : null;
  // drip emitters: [bone, local offset]
  const emit = [];
  const off = (bi, x, y, z) => emit.push([bi, new THREE.Vector3(x, y, z).sub(BIND[bi][2])]);
  for (const s of [1, -1]) { off(s > 0 ? B.foreL : B.foreR, s * 0.22, 0.9, 0.03); off(s > 0 ? B.handL : B.handR, s * 0.2, 0.67, 0.0); off(s > 0 ? B.handL : B.handR, s * 0.21, 0.69, 0.025); }
  for (let k = 0; k < 7; k++) { const a = Math.PI * (0.15 + 0.7 * (k / 6)) + Math.PI, r = 0.27; off(B.hips, Math.cos(a) * r, 0.08, Math.sin(a) * r * 0.8 - 0.04); }
  off(B.jawL, 0.0, 1.655, 0.1); off(B.head, 0, 1.735, 0.17); off(B.chest, 0.19, 1.0, 0.07);

  let st = STAGES[stage] || STAGES[1], stageN = stage, poseName = 'auto', forced = null, phase = 0, t = 0, lastPos = null, speedEst = 0, talk = 0, dripAcc = 0, fadeT = 1, lastStepL = 0, dragAcc = 0;
  const face = { next: 1.5, t: -1, dur: 0.16, offR: 0, oneEye: -1, depth: 1, twNext: 3, twT: -1, twDur: 0.4, twSide: 0, twAmp: 0 };
  const weights = { idle: 1 }; let litT = 0, frozen = false, lookYaw = 0, lookPitch = 0, tremor = 0, splitT = 0;
  const tmp = { q: new THREE.Quaternion(), q2: new THREE.Quaternion(), m: new THREE.Matrix4(), e: new THREE.Euler(), v: new THREE.Vector3(), v2: new THREE.Vector3(), v3: new THREE.Vector3(), v4: new THREE.Vector3() };

  function applyStage(n) {
    stageN = clamp(Math.round(n), 1, 5); st = STAGES[stageN];
    U.uRot.value = st.rot; U.uWet.value = st.wet; U.uPale.value = st.pale; U.uGill.value = st.gill; U.uMoss.value = st.moss; U.uEye.value = st.eye; U.uRotTint.value.set(...st.tint);
    bones[B.cap].scale.setScalar(st.cap ? 1 : 1e-4);
    // he gets taller and thinner as he goes
    group.scale.setScalar(1);
    mesh.scale.set(1 - (stageN - 1) * 0.012, 1 + (stageN - 1) * 0.022, 1 - (stageN - 1) * 0.01);
  }
  applyStage(stage);

  // --- IK helpers (world space)
  const _A = new THREE.Vector3(), _E = new THREE.Vector3(), _T = new THREE.Vector3(), _P = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
  const _pq = new THREE.Quaternion(), _uq = new THREE.Quaternion(), _lq = new THREE.Quaternion(), _bm = new THREE.Matrix4();
  function basisQuat(dirDown, fwdHint, out) { // local -Y along dirDown, local +Z toward fwdHint
    _y.copy(dirDown).multiplyScalar(-1).normalize(); _z.copy(fwdHint).addScaledVector(_y, -fwdHint.dot(_y)); if (_z.lengthSq() < 1e-8) _z.set(0, 0, 1); _z.normalize(); _x.crossVectors(_y, _z);
    _bm.makeBasis(_x, _y, _z); return out.setFromRotationMatrix(_bm);
  }
  function ik2(upper, lower, L1, L2, target, pole, flip) {
    upper.parent.getWorldQuaternion(_pq); upper.getWorldPosition(_A);
    _d.subVectors(target, _A); let dist = _d.length(); const maxD = (L1 + L2) * 0.999; dist = clamp(dist, Math.abs(L1 - L2) + 1e-3, maxD); _d.normalize();
    const ca = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1), a = Math.acos(ca);
    _n.subVectors(pole, _A); _n.addScaledVector(_d, -_n.dot(_d)); if (_n.lengthSq() < 1e-8) _n.set(0, 0, 1); _n.normalize();
    _E.copy(_A).addScaledVector(_d, Math.cos(a) * L1).addScaledVector(_n, Math.sin(a) * L1);
    _T.copy(_A).addScaledVector(_d, dist);
    const fh = flip ? _n.clone().multiplyScalar(-1) : _n;
    basisQuat(_P.subVectors(_E, _A), fh, _uq); upper.quaternion.copy(_pq).invert().multiply(_uq);
    basisQuat(_P.subVectors(_T, _E), fh, _lq); lower.quaternion.copy(_uq).invert().multiply(_lq);
    return _lq;
  }
  const setE = (bone, e, extra) => { tmp.e.set(e[0], e[1], e[2], 'YXZ'); bone.quaternion.setFromEuler(tmp.e); if (extra) bone.quaternion.multiply(extra); };

  function pickAuto(speed, lit) {
    if (forced) return forced;
    if (stageN >= 5) return 'submerged';
    if (lit && litT > 0.05) return 'freeze';
    if (speed > 0.08) return stageN >= 3 && speed < 0.9 ? 'stalk' : 'walk';
    return 'idle';
  }

  const api = {
    group, mesh, bones, lod, get stage() { return stageN; }, get pose() { return poseName; },
    setStage: applyStage,
    setPose(name) { forced = name && name !== 'auto' ? name : null; },
    setCap(on) { bones[B.cap].scale.setScalar(on ? 1 : 1e-4); },
    talk(v) { talk = clamp(v, 0, 1); },
    setOpacity(v) { fadeT = v; },
    clearTrail() { trailSys && trailSys.clear(); },
    update(dt, o = {}) {
      dt = Math.min(dt, 0.05); t += dt; U.uTime.value = t;
      group.updateMatrixWorld(true);
      // speed from how far the core moved him (projected on his facing)
      const wp = tmp.v.setFromMatrixPosition(group.matrixWorld);
      if (lastPos && dt > 0) { const fx = Math.sin(group.rotation.y), fz = Math.cos(group.rotation.y); const dx = wp.x - lastPos.x, dz = wp.z - lastPos.z; const jump = Math.hypot(dx, dz) > 1.5; const sp = jump ? 0 : Math.hypot(dx, dz) / dt; speedEst = damp(speedEst, sp, 8, dt); if (jump) trailSys && 0; }
      lastPos = (lastPos || new THREE.Vector3()).copy(wp);
      const speed = o.speed != null ? o.speed : speedEst, lit = !!o.lit;
      litT = lit ? litT + dt : 0;
      // eye-shine when the torch is on him
      U.uTorchEye.value = damp(U.uTorchEye.value, lit ? 1.6 : (o.torchNear || 0) * 0.8, 10, dt);
      U.uFade.value = damp(U.uFade.value, fadeT, 6, dt);
      const want = pickAuto(speed, lit); poseName = want;
      frozen = want === 'freeze';
      // phase: stride-matched so feet don't slide; frozen = held mid-step
      if (!frozen) { const A = want === 'crawl' ? 0.17 : 0.26; phase += Math.max(speed, want === 'idle' ? 0 : 0.0) * dt * Math.PI / (2 * A); }
      for (const k in weights) weights[k] = damp(weights[k], k === want ? 1 : 0, frozen ? 30 : 5, dt);
      if (!(want in weights)) weights[want] = 0;
      const P = {}; let tot = 0; for (const k in weights) tot += weights[k];
      for (const k in weights) { const w = weights[k] / tot; if (w > 0.002) blendInto(P, POSES[k](t, phase, stageN), w); }
      // tremble while frozen in the light; Night 4 jaw has a life of its own
      tremor = damp(tremor, frozen ? 1 : 0, 6, dt);
      const tr = tremor * 0.012 * (stageN >= 3 ? 2 : 1);
      // --- FK
      bones[0].position.set(P.root[0], P.root[1], P.root[2]);
      setE(bones[B.hips], [P.rootRot[0], P.rootRot[1], P.rootRot[2]]);
      setE(bones[B.spine], P.spine); setE(bones[B.chest], [P.chest[0] + tr * Math.sin(t * 43), P.chest[1], P.chest[2]]);
      setE(bones[B.clavL], P.clavL); setE(bones[B.clavR], P.clavR);
      // head look-at (distributed across neck and head); from Night 3 it turns further than it should
      let lw = (P.look || 0) * (o.look ? 1 : 0); if (frozen) lw = 1;
      setE(bones[B.neck], P.neck); setE(bones[B.head], P.head);
      group.updateMatrixWorld(true);
      if (o.look && lw > 0.01) {
        bones[B.chest].getWorldQuaternion(tmp.q); bones[B.neck].getWorldPosition(tmp.v2);
        tmp.v3.copy(o.look).sub(tmp.v2).applyQuaternion(tmp.q.invert());
        const yaw = Math.atan2(tmp.v3.x, tmp.v3.z), pit = Math.atan2(-tmp.v3.y, Math.hypot(tmp.v3.x, tmp.v3.z)) - P.neck[0] - P.chest[0] * 0.5;
        const my = st.maxYaw, ty = clamp(yaw, -my, my), tp = clamp(pit, -1.0, 0.9);
        const rate = frozen ? (stageN >= 3 ? 40 : 18) : 3.5;   // the snap
        lookYaw = damp(lookYaw, ty * lw, rate, dt); lookPitch = damp(lookPitch, tp * lw, rate, dt);
      } else { lookYaw = damp(lookYaw, 0, 3, dt); lookPitch = damp(lookPitch, 0, 3, dt); }
      setE(bones[B.neck], [P.neck[0] + lookPitch * 0.35, lookYaw * 0.4, P.neck[2]]);
      setE(bones[B.head], [P.head[0] + lookPitch * 0.65 + tr * Math.sin(t * 37), lookYaw * 0.6, P.head[2] + tr * Math.sin(t * 29)]);
      // jaw: talking, and from Night 4 the halves come apart and move on their own
      splitT = damp(splitT, Math.max(P.split || 0, stageN >= 4 ? 0.35 + 0.25 * (frozen ? 1 : 0) : 0), 4, dt);
      const open = clamp((P.jaw || 0) + talk * (0.18 + 0.12 * Math.abs(Math.sin(t * 11)) + 0.08 * Math.sin(t * 17)), 0, 1);
      const sp = splitT, jl = sp * (0.55 + 0.3 * Math.sin(t * 1.7)), jr = sp * (0.6 + 0.3 * Math.sin(t * 2.3 + 1.1));
      setE(bones[B.jawL], [open * 0.35 + jl * 0.3, -jl * 0.7, -jl * 0.55]);
      setE(bones[B.jawR], [open * 0.35 + jr * 0.45, jr * 0.75, jr * 0.6]);
      // --- eyelids: blinks get slower and wronger each night. He never blinks while you hold the light on him.
      const stare = frozen || lit;
      face.next -= dt * (talk > 0.1 ? 1.6 : 1);
      if (face.t < 0 && face.next <= 0 && !stare) {
        const n = stageN; face.t = 0;
        face.dur = [0, 0.16, 0.38, 0.55, 0.7, 0.9][n]; face.offR = n >= 3 ? 0.18 + Math.random() * 0.25 : 0;
        face.oneEye = n >= 4 ? (Math.random() < 0.5 ? 0 : 1) : -1; face.depth = n >= 4 ? 0.6 + Math.random() * 0.3 : 1;
        face.next = [0, 3, 5, 6.5, 8, 10][n] * (0.6 + Math.random() * 0.8);
      }
      let bl = 0, br = 0;
      if (face.t >= 0) { face.t += dt; const k = (x) => { const u = x / face.dur; return u < 0 || u > 1 ? 0 : Math.sin(Math.PI * u) ** (stageN >= 3 ? 0.6 : 1.4); };
        bl = k(face.t) * face.depth; br = k(face.t - face.offR) * face.depth; if (face.oneEye === 0) br = 0; if (face.oneEye === 1) bl = 0;
        if (face.t > face.dur + face.offR + 0.05) face.t = -1; }
      if (stare) { bl = br = 0; }
      const rest = stare ? -0.18 : -0.04 + stageN * 0.06, CLOSED = 1.15;
      const jit = stageN >= 3 ? Math.sin(t * 47) * 0.04 * (bl + br) : 0;
      bones[B.lidL].rotation.set(rest + (CLOSED - rest) * bl + jit, 0, 0); bones[B.lidR].rotation.set(rest + (CLOSED - rest) * br - jit, 0, 0);
      bones[B.lowL].rotation.set(-0.22 * bl, 0, 0); bones[B.lowR].rotation.set(-0.22 * br, 0, 0);
      // --- facial twitch: a tic under one eye, worse later, worse when frozen
      face.twNext -= dt * (frozen ? 2.5 : 1);
      if (face.twT < 0 && face.twNext <= 0) { face.twT = 0; face.twDur = 0.2 + Math.random() * 0.5; face.twSide = Math.random() < 0.65 ? 0 : 1; face.twAmp = 0.5 + 0.15 * stageN; face.twNext = (7 - stageN) * (0.5 + Math.random()); }
      let twv = 0; if (face.twT >= 0) { face.twT += dt; const u = face.twT / face.twDur; twv = u > 1 ? 0 : face.twAmp * Math.max(0, Math.sin(face.twT * 60) * 0.6 + 0.6) * Math.sin(Math.PI * u); if (u > 1) face.twT = -1; }
      U.uTwitch.value.set(face.twSide === 0 ? twv : 0, face.twSide === 1 ? twv : 0);
      if (twv > 0.3) { (face.twSide === 0 ? bones[B.lidL] : bones[B.lidR]).rotation.x += twv * 0.25; }
      group.updateMatrixWorld(true);
      // --- IK legs
      const G = group.matrixWorld, gq = group.getWorldQuaternion(tmp.q2);
      for (const s of [1, -1]) {
        const L = s > 0, th = bones[L ? B.thighL : B.thighR], sh = bones[L ? B.shinL : B.shinR], ft = bones[L ? B.footL : B.footR];
        const f = L ? P.footL : P.footR, pl = L ? P.poleL : P.poleR;
        const tgt = tmp.v.set(f[0], f[1] + 0.09, f[2]).applyMatrix4(G);
        th.getWorldPosition(tmp.v4); const pole = tmp.v3.set(pl[0], pl[1], pl[2]).transformDirection(G).add(tmp.v4);
        const lq = ik2(th, sh, L_THIGH, L_SHIN, tgt.clone(), pole.clone(), false);
        tmp.e.set(L ? P.fpL : P.fpR, 0, 0); tmp.q.copy(gq).multiply(new THREE.Quaternion().setFromEuler(tmp.e));
        ft.quaternion.copy(lq).invert().multiply(tmp.q);
      }
      // --- IK arms
      group.updateMatrixWorld(true);
      for (const s of [1, -1]) {
        const L = s > 0, up = bones[L ? B.upperL : B.upperR], fo = bones[L ? B.foreL : B.foreR], ha = bones[L ? B.handL : B.handR];
        up.getWorldPosition(tmp.v4);
        const off = L ? P.handL : P.handR, abs = L ? P.hAbsL : P.hAbsR, wa = L ? P.handAbsL : P.handAbsR, el = L ? P.elbL : P.elbR;
        const rel = tmp.v.set(off[0], off[1], off[2]).transformDirection(G).multiplyScalar(Math.hypot(off[0], off[1], off[2])).add(tmp.v4);
        const ab = tmp.v2.set(abs[0], abs[1], abs[2]).applyMatrix4(G);
        const tgt = rel.lerp(ab, wa);
        if (tr) tgt.x += tr * Math.sin(t * 41 + s), tgt.y += tr * Math.sin(t * 33 + s);
        const pole = tmp.v3.set(el[0], el[1], el[2]).transformDirection(G).add(tmp.v4);
        ik2(up, fo, L_UP, L_FORE, tgt.clone(), pole.clone(), true);
        ha.quaternion.identity();
      }
      group.updateMatrixWorld(true);
      // --- drips, footprints, drag streak
      const fy = group.position.y + (o.floorY || 0);
      if (dripSys) {
        dripAcc += dt * st.drip * (quality >= 0.8 ? 1 : 0.6) * (o.inWater ? 0 : 1);
        while (dripAcc > 1) { dripAcc -= 1; const [bi, lo] = emit[(Math.random() * emit.length) | 0]; const p = lo.clone().applyMatrix4(bones[bi].matrixWorld); if (p.y > fy + 0.02) dripSys.spawn(p.x + (Math.random() - 0.5) * 0.01, p.y, p.z + (Math.random() - 0.5) * 0.01, fy); }
        dripSys.update(dt, trailSys && !o.inWater ? (x, y, z) => { if (Math.random() < 0.35) trailSys.add(x, y, z, 0, 0.12, 0.12, 2); } : null);
      }
      if (trailSys && !o.inWater && stageN < 5) {
        trailSys.update(dt);
        const footL = bones[B.footL].getWorldPosition(tmp.v), liftL = P.footL[1];
        if (lastStepL > 0.02 && liftL <= 0.02 && speed > 0.1) trailSys.add(footL.x, fy, footL.z + 0.0, group.rotation.y, 0.22 + Math.random() * 0.1, 0.34, 0);
        lastStepL = liftL;
        dragAcc += speed * dt; if (dragAcc > 0.12 && (want === 'walk' || want === 'stalk')) { dragAcc = 0; const fr = bones[B.footR].getWorldPosition(tmp.v2); trailSys.add(fr.x, fy, fr.z, group.rotation.y, 0.17, 0.3, 1); }
      }
    },
    dispose() { group.removeFromParent(); lod.dispose(); geo.dispose(); mat.dispose(); dripSys && dripSys.dispose(); trailSys && trailSys.dispose(); },
  };
  return api;
}
