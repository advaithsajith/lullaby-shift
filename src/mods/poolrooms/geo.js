// A tiny geometry builder: quads and merged primitives with per-vertex colour (used as baked AO and tint).
import * as THREE from 'three';

export class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
  get count() { return this.p.length / 3; }
  v(x, y, z, nx, ny, nz, c) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c[0], c[1], c[2]); return this.count - 1; }
  // quad from 4 corners (any winding), normal n, per-corner colours (array of 4 [r,g,b] or one)
  quad(a, b, c, d, n, cols) {
    const C = Array.isArray(cols[0]) ? cols : [cols, cols, cols, cols];
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const flip = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0;
    const i0 = this.v(...a, ...n, C[0]), i1 = this.v(...b, ...n, C[1]), i2 = this.v(...c, ...n, C[2]), i3 = this.v(...d, ...n, C[3]);
    if (flip) this.i.push(i0, i2, i1, i0, i3, i2); else this.i.push(i0, i1, i2, i0, i2, i3);
  }
  // append a THREE geometry transformed by matrix m, flat colour col
  add(geo, m, col) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const P = g.attributes.position, N = g.attributes.normal;
    const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m), nv = new THREE.Vector3();
    const base = this.count;
    for (let k = 0; k < P.count; k++) {
      v.fromBufferAttribute(P, k).applyMatrix4(m); nv.fromBufferAttribute(N, k).applyMatrix3(nm).normalize();
      this.v(v.x, v.y, v.z, nv.x, nv.y, nv.z, col);
      this.i.push(base + k);
    }
    if (g !== geo) g.dispose();
  }
  box(x0, x1, y0, y1, z0, z1, col, faces = 'xXyYzZ') {
    const c = col;
    if (faces.includes('X')) this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], c);
    if (faces.includes('x')) this.quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0], c);
    if (faces.includes('Y')) this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], c);
    if (faces.includes('y')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], c);
    if (faces.includes('Z')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], c);
    if (faces.includes('z')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], c);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
  mesh(mat) { const m = new THREE.Mesh(this.build(), mat); m.matrixAutoUpdate = false; m.updateMatrix(); return m; }
}

// AO-banded colours for a vertical wall running from y0 to y1
const AO = (y, y0, y1) => { const b = Math.min(1, (y - y0) / .45), t = Math.min(1, (y1 - y) / .6); const k = .64 + .3 * Math.min(b, 1) - .12 * (1 - Math.min(t, 1)); return [k, k, k]; };

// wall at constant x, facing nx (+1/-1), from z0..z1, y0..y1, with holes [{a,b,bot,top}] along z
export function wallX(g, x, z0, z1, y0, y1, nx, holes = [], tint = [1, 1, 1], aoR = null) {
  const [A0, A1] = aoR || [y0, y1];
  const za = Math.min(z0, z1), zb = Math.max(z0, z1);
  const hs = holes.map(h => ({ a: Math.min(h.a, h.b), b: Math.max(h.a, h.b), bot: h.bot ?? y0, top: h.top })).sort((p, q) => p.a - q.a);
  const piece = (a, b, ya, yb) => { if (b - a < 1e-4 || yb - ya < 1e-4) return; bands(ya, yb, (u, v) => g.quad([x, u, a], [x, v, a], [x, v, b], [x, u, b], [nx, 0, 0], [tm(AO(u, A0, A1), tint), tm(AO(v, A0, A1), tint), tm(AO(v, A0, A1), tint), tm(AO(u, A0, A1), tint)])); };
  let cur = za;
  for (const h of hs) { piece(cur, h.a, y0, y1); piece(h.a, h.b, h.top, y1); piece(h.a, h.b, y0, h.bot); cur = h.b; }
  piece(cur, zb, y0, y1);
}
export function wallZ(g, z, x0, x1, y0, y1, nz, holes = [], tint = [1, 1, 1], aoR = null) {
  const [A0, A1] = aoR || [y0, y1];
  const xa = Math.min(x0, x1), xb = Math.max(x0, x1);
  const hs = holes.map(h => ({ a: Math.min(h.a, h.b), b: Math.max(h.a, h.b), bot: h.bot ?? y0, top: h.top })).sort((p, q) => p.a - q.a);
  const piece = (a, b, ya, yb) => { if (b - a < 1e-4 || yb - ya < 1e-4) return; bands(ya, yb, (u, v) => g.quad([a, u, z], [a, v, z], [b, v, z], [b, u, z], [0, 0, nz], [tm(AO(u, A0, A1), tint), tm(AO(v, A0, A1), tint), tm(AO(v, A0, A1), tint), tm(AO(u, A0, A1), tint)])); };
  let cur = xa;
  for (const h of hs) { piece(cur, h.a, y0, y1); piece(h.a, h.b, h.top, y1); piece(h.a, h.b, y0, h.bot); cur = h.b; }
  piece(cur, xb, y0, y1);
}
const tm = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
function bands(ya, yb, f) {
  const cuts = [ya]; for (const c of [ya + .45, yb - .6]) if (c > cuts[cuts.length - 1] + .05 && c < yb - .05) cuts.push(c); cuts.push(yb);
  for (let k = 0; k < cuts.length - 1; k++) f(cuts[k], cuts[k + 1]);
}
// floor (up) or ceiling (down) rectangle with darker edges (nine-patch AO)
export function flat(g, x0, x1, z0, z1, y, up, edge = .6, tint = [1, 1, 1], ao = [1, 1, 1, 1]) {
  const xa = Math.min(x0, x1), xb = Math.max(x0, x1), za = Math.min(z0, z1), zb = Math.max(z0, z1);
  const xs = [xa], zs = [za];
  if (xb - xa > 2 * edge + .1) xs.push(xa + edge, xb - edge); xs.push(xb);
  if (zb - za > 2 * edge + .1) zs.push(za + edge, zb - edge); zs.push(zb);
  const n = up ? [0, 1, 0] : [0, -1, 0];
  // ao = [left(x0), right(x1), near(z0), far(z1)] darkening flags 0..1
  const col = (x, z) => { let k = up ? 1 : .88; const d = up ? .26 : .2; if (x === xa) k -= d * ao[0]; if (x === xb) k -= d * ao[1]; if (z === za) k -= d * ao[2]; if (z === zb) k -= d * ao[3]; return tm([k, k, k], tint); };
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
    const a = xs[i], b = xs[i + 1], c = zs[j], d = zs[j + 1];
    g.quad([a, y, c], [b, y, c], [b, y, d], [a, y, d], n, [col(a, c), col(b, c), col(b, d), col(a, d)]);
  }
}
