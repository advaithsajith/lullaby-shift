// Shared helpers for the creatures module: geometry building, merging, skinning weights, GLSL noise.
import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt));
export const gauss = (d2, s) => Math.exp(-d2 / (s * s));
export function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function h3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
export function vnoise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(h3(xi, yi, zi), h3(xi + 1, yi, zi), u), l(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), u), v),
    l(l(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), u), l(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), u), v), w);
}

// A "part" is a plain record of arrays we merge into one BufferGeometry later.
// attrs: position(3) normal(3) color(3) mask(4) mask2(4) [+ skinIndex(4), skinWeight(4)] [+ uv(2)]
export function partFrom(geo, { color = 0xffffff, mask = [0, 0, 0, 0], mask2 = [0, 0, 0, 0], colorFn = null, maskFn = null, mask2Fn = null, bones = null, weightFn = null } = {}) {
  geo = geo.index ? geo : geo; // keep indexed geometry indexed
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal, N = p.count;
  const out = { position: new Float32Array(N * 3), normal: new Float32Array(N * 3), color: new Float32Array(N * 3), mask: new Float32Array(N * 4), mask2: new Float32Array(N * 4), uv: new Float32Array(N * 2), index: null, bones, weightFn };
  out.position.set(p.array.subarray(0, N * 3)); out.normal.set(n.array.subarray(0, N * 3));
  if (geo.attributes.uv) out.uv.set(geo.attributes.uv.array.subarray(0, N * 2));
  const c = new THREE.Color(color), tmp = new THREE.Color(), v = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    v.fromBufferAttribute(p, i); nn.fromBufferAttribute(n, i);
    let cc = c; if (colorFn) { tmp.copy(c); colorFn(v, tmp, nn, i); cc = tmp; }
    out.color[i * 3] = cc.r; out.color[i * 3 + 1] = cc.g; out.color[i * 3 + 2] = cc.b;
    const m = maskFn ? maskFn(v, nn, i) : mask; out.mask.set(m, i * 4);
    const m2 = mask2Fn ? mask2Fn(v, nn, i) : mask2; out.mask2.set(m2, i * 4);
  }
  if (geo.index) out.index = Uint32Array.from(geo.index.array);
  else { out.index = new Uint32Array(N); for (let i = 0; i < N; i++) out.index[i] = i; }
  return out;
}

// average normals of vertices that share a position (hides UV seams in deformed spheres/lathes)
export function smoothSeams(geo, eps = 1e-5) {
  const p = geo.attributes.position, n = geo.attributes.normal, map = new Map(), q = 1 / eps;
  for (let i = 0; i < p.count; i++) { const k = Math.round(p.getX(i) * q) + ',' + Math.round(p.getY(i) * q) + ',' + Math.round(p.getZ(i) * q); let a = map.get(k); if (!a) map.set(k, a = []); a.push(i); }
  const v = new THREE.Vector3();
  for (const a of map.values()) { if (a.length < 2) continue; v.set(0, 0, 0); for (const i of a) v.x += n.getX(i), v.y += n.getY(i), v.z += n.getZ(i); v.normalize(); for (const i of a) n.setXYZ(i, v.x, v.y, v.z); }
  n.needsUpdate = true; return geo;
}

export function mergeParts(parts, { skin = false, uv = false } = {}) {
  let NV = 0, NI = 0; for (const p of parts) { NV += p.position.length / 3; NI += p.index.length; }
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(NV * 3), nor = new Float32Array(NV * 3), col = new Float32Array(NV * 3), m1 = new Float32Array(NV * 4), m2 = new Float32Array(NV * 4), uvs = new Float32Array(NV * 2);
  const si = skin ? new Uint16Array(NV * 4) : null, sw = skin ? new Float32Array(NV * 4) : null;
  const idx = NV > 65535 ? new Uint32Array(NI) : new Uint16Array(NI);
  let ov = 0, oi = 0;
  for (const p of parts) {
    const n = p.position.length / 3;
    pos.set(p.position, ov * 3); nor.set(p.normal, ov * 3); col.set(p.color, ov * 3); m1.set(p.mask, ov * 4); m2.set(p.mask2, ov * 4); uvs.set(p.uv, ov * 2);
    if (skin) { si.set(p.skinIndex, ov * 4); sw.set(p.skinWeight, ov * 4); }
    for (let i = 0; i < p.index.length; i++) idx[oi + i] = p.index[i] + ov;
    ov += n; oi += p.index.length;
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aMask', new THREE.BufferAttribute(m1, 4)); g.setAttribute('aMask2', new THREE.BufferAttribute(m2, 4));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (skin) { g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// Envelope skinning: weight each vertex to the nearest bone segments among the part's allowed bones.
export function envelopeWeights(part, segs, allowed, power = 4) {
  const N = part.position.length / 3; part.skinIndex = new Uint16Array(N * 4); part.skinWeight = new Float32Array(N * 4);
  const ws = [], a = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3(), ab = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    p.fromArray(part.position, i * 3);
    let custom = part.weightFn ? part.weightFn(p, i) : null;
    ws.length = 0;
    if (custom) { for (const [bi, w] of custom) ws.push([bi, w]); }
    else for (const bi of allowed) {
      const s = segs[bi]; a.copy(s.a); b.copy(s.b); ab.subVectors(b, a); const L2 = ab.lengthSq();
      const t = L2 > 0 ? clamp(p.clone().sub(a).dot(ab) / L2, 0, 1) : 0; const d = p.distanceTo(a.addScaledVector(ab, t));
      ws.push([bi, 1 / (Math.pow(d + 0.01, power))]);
    }
    ws.sort((x, y) => y[1] - x[1]); let tot = 0; for (let k = 0; k < Math.min(4, ws.length); k++) tot += ws[k][1];
    for (let k = 0; k < 4; k++) { if (k < ws.length) { part.skinIndex[i * 4 + k] = ws[k][0]; part.skinWeight[i * 4 + k] = ws[k][1] / tot; } }
  }
}

// a tapered tube from a to b with elliptical cross-section and rounded caps; local cross axes from 'up' hint
export function limbGeo(a, b, r0, r1, { seg = 10, rings = 8, sx = 1, sz = 1, cap0 = true, cap1 = true, bulge = 0, bulgeAt = 0.4, noise = 0 } = {}) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), dir = B.clone().sub(A); const L = dir.length(); dir.normalize();
  const ref = Math.abs(dir.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const ux = new THREE.Vector3().crossVectors(ref, dir).normalize(), uz = new THREE.Vector3().crossVectors(dir, ux).normalize();
  const prof = []; // [t along, radius scale]
  const cr = 3;
  if (cap0) for (let i = 0; i < cr; i++) { const th = (-Math.PI / 2) + (i / cr) * Math.PI / 2; prof.push([Math.sin(th) * r0 / L, Math.cos(th), 0]); }
  for (let i = 0; i <= rings; i++) { const t = i / rings; prof.push([t, 1, t]); }
  if (cap1) for (let i = 1; i <= cr; i++) { const th = (i / cr) * Math.PI / 2; prof.push([1 + Math.sin(th) * r1 / L, Math.cos(th), 1]); }
  const pos = [], idx = [];
  for (let j = 0; j < prof.length; j++) {
    const [t, rs, tr] = prof[j]; const r = lerp(r0, r1, tr) * rs * (1 + bulge * Math.exp(-((tr - bulgeAt) ** 2) / 0.05));
    const c = A.clone().addScaledVector(dir, t * L);
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * TAU; let rr = Math.max(r, 1e-5);
      if (noise) rr *= 1 + noise * (vnoise3(Math.cos(th) * 2 + c.x * 9, Math.sin(th) * 2 + c.y * 9, c.z * 9) - 0.5);
      const p = c.clone().addScaledVector(ux, Math.cos(th) * rr * sx).addScaledVector(uz, Math.sin(th) * rr * sz);
      pos.push(p.x, p.y, p.z);
    }
  }
  const W = seg + 1;
  for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < seg; i++) { const a0 = j * W + i, a1 = a0 + 1, b0 = a0 + W, b1 = b0 + 1; idx.push(a0, a1, b0, a1, b1, b0); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); smoothSeams(g); return g;
}

// generic "lathe around an axis" with an elliptical, per-ring shape function: ring(t) -> {c:[x,y,z], w, h, fn?}
export function ringSurface(rings, seg, ringFn, { close0 = false, close1 = false } = {}) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    for (let i = 0; i <= seg; i++) {
      const v = i / seg, p = ringFn(t, v); pos.push(p[0], p[1], p[2]); uv.push(t, v);
    }
  }
  const W = seg + 1;
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a0 = j * W + i, a1 = a0 + 1, b0 = a0 + W, b1 = b0 + 1; idx.push(a0, a1, b0, a1, b1, b0); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); smoothSeams(g); return g;
}

export const GLSL_NOISE = /* glsl */`
float cr_h3(vec3 p){ p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cr_n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cr_h3(i), cr_h3(i + vec3(1,0,0)), f.x), mix(cr_h3(i + vec3(0,1,0)), cr_h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(cr_h3(i + vec3(0,0,1)), cr_h3(i + vec3(1,0,1)), f.x), mix(cr_h3(i + vec3(0,1,1)), cr_h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float cr_fbm(vec3 p){ return cr_n3(p) * 0.55 + cr_n3(p * 2.03) * 0.28 + cr_n3(p * 4.11) * 0.17; }
`;
