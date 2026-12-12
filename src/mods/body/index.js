// Lullaby Shift: first-person body presence.
// Mara's hands holding the phone (screen glow lights her fingers), her nurse's dress
// (cloth skirt that swings with her steps, sweat stains that spread and leave salt rims),
// and wet leaf litter underfoot (glossy, clumped, beaded with water, pressed and kicked by her feet).
// Everything is procedural: no textures or models are fetched.
import * as THREE from 'three';
import { U as WU, MAXFIX } from '../world/materials.js';   // the ward's tube lights: the leaves must see them too

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt));

function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function h2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); return lerp(lerp(h2(xi, yi), h2(xi + 1, yi), u), lerp(h2(xi, yi + 1), h2(xi + 1, yi + 1), u), v); }
function fbm(x, y, o = 4) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); n += a; f *= 2.03; a *= 0.5; } return s / n; }

// ------------------------------------------------------------------ palette
// Mara Okafor: 38, Jamaican night nurse, dark brown skin. Palms and nail beds lighter.
const C = {
  skin: new THREE.Color(0x4a2c1e), palm: new THREE.Color(0x80553f), nail: new THREE.Color(0x6e4a3e),
  dress: new THREE.Color(0xb3cfc1),      // faded ward mint
  belt: new THREE.Color(0x1b2233), buckle: new THREE.Color(0xb9b8ae), watch: new THREE.Color(0xc9c7bd),
  shoe: new THREE.Color(0xc9c6ba), mud: new THREE.Color(0x3b2e22), tie: new THREE.Color(0x111111),
};

// ------------------------------------------------------------------ geometry helpers
function taperCapsule(r0, r1, len, radial = 10, cap = 4) {
  const pts = [];
  for (let i = 0; i <= cap; i++) { const a = -Math.PI / 2 + (i / cap) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(1e-4, Math.cos(a) * r0), Math.sin(a) * r0)); }
  for (let i = 0; i <= cap; i++) { const a = (i / cap) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(1e-4, Math.cos(a) * r1), len + Math.sin(a) * r1)); }
  return new THREE.LatheGeometry(pts, radial);
}
function roundedBox(w, h, d, r, seg = 4) {
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
  const p = g.attributes.position, n = g.attributes.normal, hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); c.set(clamp(v.x, -hw, hw), clamp(v.y, -hh, hh), clamp(v.z, -hd, hd)); v.sub(c);
    const L = v.length() || 1; v.multiplyScalar(1 / L); n.setXYZ(i, v.x, v.y, v.z); p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r);
  }
  return g;
}
function ellipsoid(rx, ry, rz, w = 10, h = 8) { const g = new THREE.SphereGeometry(1, w, h); g.scale(rx, ry, rz); g.computeVertexNormals(); return g; }

// A set of rigid parts merged into one draw call; each part follows its own matrix every frame.
class Merge {
  constructor(parts, material) {
    let nv = 0, ni = 0;
    for (const p of parts) { nv += p.geo.attributes.position.count; ni += p.geo.index ? p.geo.index.count : p.geo.attributes.position.count; }
    this.pos = new Float32Array(nv * 3); this.nor = new Float32Array(nv * 3);
    const col = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let vo = 0, io = 0; const n = new THREE.Vector3(), q = new THREE.Vector3(), c = new THREE.Color();
    this.parts = parts.map(p => {
      const g = p.geo, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, cnt = P.count;
      for (let i = 0; i < cnt; i++) {
        n.fromBufferAttribute(N, i); q.fromBufferAttribute(P, i);
        if (p.color instanceof THREE.Color) c.copy(p.color); else if (p.color) p.color(n, q, c); else c.setRGB(1, 1, 1);
        col.set([c.r, c.g, c.b], (vo + i) * 3);
        const r = p.uvRect || [0, 0, 1, 1]; const u0 = U ? U.getX(i) : 0, v0 = U ? U.getY(i) : 0;
        uv[(vo + i) * 2] = r[0] + u0 * (r[2] - r[0]); uv[(vo + i) * 2 + 1] = r[1] + v0 * (r[3] - r[1]);
      }
      const gi = g.index ? g.index.array : null, m = gi ? gi.length : cnt;
      for (let i = 0; i < m; i += 3) {
        const a = gi ? gi[i] : i, b = gi ? gi[i + 1] : i + 1, d = gi ? gi[i + 2] : i + 2;
        if (p.flip) { idx[io++] = vo + a; idx[io++] = vo + d; idx[io++] = vo + b; } else { idx[io++] = vo + a; idx[io++] = vo + b; idx[io++] = vo + d; }
      }
      const part = { src: g, off: vo, cnt, matrix: new THREE.Matrix4(), visible: true };
      vo += cnt; return part;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo = geo; this.mesh = new THREE.Mesh(geo, material); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
    this._nm = new THREE.Matrix3();
  }
  update() {
    const pos = this.pos, nor = this.nor, nm = this._nm;
    for (const p of this.parts) {
      const P = p.src.attributes.position.array, N = p.src.attributes.normal.array, e = p.matrix.elements, o = p.off * 3, n3 = p.cnt * 3;
      if (!p.visible) { pos.fill(0, o, o + n3); continue; }
      nm.getNormalMatrix(p.matrix); const f = nm.elements;
      for (let i = 0; i < n3; i += 3) {
        const x = P[i], y = P[i + 1], z = P[i + 2];
        pos[o + i] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[o + i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[o + i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        const a = N[i], b = N[i + 1], c = N[i + 2];
        let nx = f[0] * a + f[3] * b + f[6] * c, ny = f[1] * a + f[4] * b + f[7] * c, nz = f[2] * a + f[5] * b + f[8] * c; const l = Math.hypot(nx, ny, nz) || 1;
        nor[o + i] = nx / l; nor[o + i + 1] = ny / l; nor[o + i + 2] = nz / l;
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ procedural textures
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// Fabric atlas. v 0-0.45 skirt (v=0 hem), v 0.5-0.95 bodice (v=0.5 waist), v 0.95-1 sleeves.
// u runs around the body: 0 = centre back, 0.25 = her right side, 0.5 = centre front, 0.75 = her left side.
function fabricMaps() {
  const S = 256, fab = canvas(S, S), stain = canvas(S, S), fx = fab.getContext('2d'), sx = stain.getContext('2d');
  const fd = fx.createImageData(S, S), sd = sx.createImageData(S, S);
  const regions = [ // [u, v, ru, rv, strength] in atlas space; sweat appears where value > 1 - sweat01
    [0.25, 0.87, 0.085, 0.07, 1.0], [0.75, 0.87, 0.085, 0.07, 1.0],      // underarms
    [0.5, 0.86, 0.06, 0.08, 0.85], [0.5, 0.74, 0.11, 0.035, 0.6],         // chest V, under the bust
    [0.0, 0.93, 0.09, 0.05, 0.9], [1.0, 0.93, 0.09, 0.05, 0.9],          // back of collar
    [0.0, 0.62, 0.12, 0.1, 0.8], [1.0, 0.62, 0.12, 0.1, 0.8],            // spine / small of back
    [0.25, 0.985, 0.2, 0.02, 0.75], [0.75, 0.985, 0.2, 0.02, 0.75],      // sleeve tops (armpit side)
    [0.5, 0.5, 0.25, 0.04, 0.45], [0.0, 0.5, 0.25, 0.04, 0.55], [1, 0.5, 0.25, 0.04, 0.55], // waistband
    [0.5, 0.42, 0.18, 0.06, 0.35], [0.0, 0.42, 0.2, 0.08, 0.5], [1, 0.42, 0.2, 0.08, 0.5],  // skirt top: belly, seat
  ];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = 1 - y / S, i = (y * S + x) * 4;
    // fabric: fine twill + a little wear; seams and hem band
    let f = 0.9 + 0.06 * Math.sin((x + y) * 1.7) * Math.sin(x * 0.9) + 0.08 * (fbm(u * 18, v * 18, 3) - 0.5);
    if (v < 0.025) f *= 0.86; if (v > 0.023 && v < 0.03) f *= 0.8;                      // hem band + stitch
    if (v > 0.5 && v < 0.95 && Math.abs(u - 0.5) < 0.006) f *= 0.82;                      // front placket
    if (v > 0.5 && v < 0.95 && Math.abs(u - 0.5) < 0.012 && Math.abs(((v - 0.5) * 30) % 1 - 0.5) < 0.12) f = 1.05; // buttons
    if (v > 0.93 && v < 0.95) f *= 1.08;                                                   // collar piping
    if (v > 0.5 && v < 0.95 && (Math.abs(u - 0.39) < 0.004 || Math.abs(u - 0.61) < 0.004)) f *= 0.88; // princess seams
    if (v > 0.95 && (v - 0.95) < 0.012) f *= 0.85;                                         // rolled cuff fold
    fd.data[i] = fd.data[i + 1] = fd.data[i + 2] = clamp(f, 0, 1) * 255; fd.data[i + 3] = 255;
    // sweat spread threshold (R), rain wetness threshold (G)
    let val = 0;
    const wu = (fbm(u * 9, v * 9, 3) - 0.5) * 0.06, wv = (fbm(u * 9 + 5, v * 9 + 3, 3) - 0.5) * 0.05;
    for (const [cu, cv, ru, rv, s] of regions) { const du = (u + wu - cu) / ru, dv = (v + wv - cv) / rv, d = Math.sqrt(du * du + dv * dv); val = Math.max(val, s * (1 - d * 0.75)); }
    val = val > 0 ? clamp(val + (fbm(u * 30, v * 30, 2) - 0.5) * 0.12, 0, 1) : 0;
    let wet = 0.35 * fbm(u * 14 + 9, v * 14, 4);
    if (v < 0.45) wet += 0.65 * (1 - v / 0.2) + 0.1;           // skirt soaks from the hem up
    if (v > 0.88 && v < 0.95) wet += 0.4;                       // shoulders take the rain
    if (v > 0.95) wet += 0.3;
    wet += (h2(x, y) > 0.985 ? 0.4 : 0);                          // fresh drops
    sd.data[i] = val * 255; sd.data[i + 1] = clamp(wet, 0, 1) * 255; sd.data[i + 2] = 0; sd.data[i + 3] = 255;
  }
  fx.putImageData(fd, 0, 0); sx.putImageData(sd, 0, 0);
  const fabT = new THREE.CanvasTexture(fab); fabT.colorSpace = THREE.SRGBColorSpace; fabT.wrapS = THREE.RepeatWrapping;
  const stT = new THREE.CanvasTexture(stain); stT.wrapS = THREE.RepeatWrapping;
  return { fabT, stT };
}

function crackTexture() {
  const c = canvas(256, 512), x = c.getContext('2d'), r = mulberry(40);
  x.strokeStyle = 'rgba(235,245,255,0.75)'; x.lineWidth = 1.4;
  const ox = 200, oy = 38;
  for (let k = 0; k < 9; k++) {
    let a = r() * Math.PI * 0.9 + Math.PI * 0.05, px = ox, py = oy; x.beginPath(); x.moveTo(px, py);
    const len = 40 + r() * 160;
    for (let s = 0; s < len; s += 8) { a += (r() - 0.5) * 0.5; px += Math.cos(a) * 8; py += Math.sin(a) * 8; x.lineTo(px, py); }
    x.stroke();
  }
  x.lineWidth = 0.7; x.strokeStyle = 'rgba(235,245,255,0.45)';
  for (let k = 0; k < 14; k++) { const a = r() * TAU, d = 6 + r() * 16; x.beginPath(); x.moveTo(ox + Math.cos(a) * d, oy + Math.sin(a) * d); x.lineTo(ox + Math.cos(a + 0.6) * (d + 6), oy + Math.sin(a + 0.6) * (d + 6)); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ------------------------------------------------------------------ materials
function skinMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0 });
  m.defines = { USE_UV: '' };
  m.onBeforeCompile = s => {
    s.uniforms.uSkinSweat = U.uSkinSweat; s.uniforms.uSkinWet = U.uWet; s.uniforms.uBig = { value: 1e4 };   // uBig was used below but never declared: the hands' shader failed to compile
    s.fragmentShader = `uniform float uSkinSweat; uniform float uSkinWet; uniform float uBig;
      float sh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float sn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sh(i), sh(i + vec2(1, 0)), f.x), mix(sh(i + vec2(0, 1)), sh(i + vec2(1, 1)), f.x), f.y); }
      ` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        // fingers live in u < 0.5 (u around, v along each phalanx); everything else in u > 0.5
        float fing = step(vUv.x, 0.5);
        vec2 suv = vec2(fract(vUv.x * 2.0), vUv.y);
        float mot = sn(vUv * vec2(14.0, 9.0)) * 0.6 + sn(vUv * vec2(41.0, 33.0)) * 0.4;
        diffuseColor.rgb *= 0.9 + 0.2 * mot;
        // joint creases near both ends of each phalanx, darker on the knuckle side
        float jb = (1.0 - smoothstep(0.02, 0.2, suv.y)) + smoothstep(0.8, 0.98, suv.y);
        float wr = smoothstep(0.55, 1.0, sin(suv.y * 260.0 + sn(suv * 30.0) * 4.0));
        float crease = fing * jb * wr;
        diffuseColor.rgb *= 1.0 - 0.35 * crease;
        // knuckle skin a touch darker and ashier
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 0.76, 0.74), fing * jb * 0.35);
        // rain beads on the skin
        vec2 dl = suv * vec2(9.0, 5.0); vec2 dc0 = floor(dl), df = fract(dl) - 0.5;
        float dr = sh(dc0 + floor(vUv.x * 2.0) * 7.0);
        vec2 dd = df - (vec2(sh(dc0 + 1.7), sh(dc0 + 4.3)) - 0.5) * 0.4;
        float drop = dr > 1.0 - 0.35 * uSkinWet ? 1.0 - smoothstep(0.12, 0.22, length(dd)) : 0.0;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.42, clamp(uSkinSweat * 0.8 + uSkinWet * 0.5, 0.0, 1.0));
        roughnessFactor = mix(roughnessFactor, roughnessFactor + 0.12, crease);
        roughnessFactor = mix(roughnessFactor, 0.06, drop);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vUv), s1 = dFdy(vUv);
          vec3 Nn = normal, q1p = cross(q1, Nn), q0p = cross(Nn, q0);
          vec3 Tt = q1p * s0.x + q0p * s1.x, Bb = q1p * s0.y + q0p * s1.y; float det = max(dot(Tt, Tt), dot(Bb, Bb)); float sc = det < 1e-14 ? 0.0 : inversesqrt(det);
          vec2 g = vec2(sn(vUv * 180.0) - 0.5, sn(vUv * 180.0 + 9.0) - 0.5) * 0.25;   // pores
          g.y += fing * jb * cos(suv.y * 260.0) * 0.35;                                   // crease ridges
          g += dd * drop * 3.0;                                                            // beads
          vec3 mapN = normalize(vec3(-g, 1.0));
          vec3 nP = Tt * (mapN.x * sc) + Bb * (mapN.y * sc) + Nn * mapN.z; float nl = dot(nP, nP);
          normal = (nl > 1e-12 && nl < uBig) ? nP * inversesqrt(nl) : Nn;
          float nn = dot(normal, normal); if (!(nn > 1e-6 && nn < uBig)) normal = vec3(0.0, 0.0, 1.0);
        }`)
      .replace('#include <opaque_fragment>', `
        float vdn = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        float rimS = pow(1.0 - vdn, 3.0);
        outgoingLight += diffuseColor.rgb * vec3(0.55, 0.18, 0.1) * rimS * (totalDiffuse.r + totalDiffuse.g + 0.05) * 0.6;   // warm subsurface at the edges
        outgoingLight += vec3(0.12, 0.14, 0.16) * (pow(1.0 - vdn, 5.0) * uSkinWet * 0.5 + drop * uSkinWet * 0.25);           // wet sheen
        // x == x and isnan() get folded away by some drivers; comparing against a uniform cannot be
        if (!(abs(outgoingLight.r) + abs(outgoingLight.g) + abs(outgoingLight.b) < uBig)) outgoingLight = vec3(0.05, 0.04, 0.03);
        outgoingLight = clamp(outgoingLight, vec3(0.0), vec3(64.0));
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'ls-skin2';
  return m;
}
function fabricMaterial(U, maps) {
  const m = new THREE.MeshStandardMaterial({ color: C.dress, map: maps.fabT, roughness: 0.86, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uStain: { value: maps.stT }, uSweat: U.uSweat, uWet: U.uWet, uSalt: U.uSalt });
    s.fragmentShader = 'uniform sampler2D uStain; uniform float uSweat; uniform float uWet; uniform float uSalt;\n' + s.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 st = texture2D(uStain, vMapUv).rgb;
        float th = 1.0 - uSweat;
        float swm = uSweat > 0.002 ? smoothstep(th, th + 0.1, st.r) : 0.0;
        // salt tide line: where sweat has been and dried back (uSalt = peak sweat reached)
        float ths = 1.0 - uSalt;
        float tide = uSalt > 0.05 ? (smoothstep(ths - 0.02, ths + 0.01, st.r) - smoothstep(ths + 0.02, ths + 0.06, st.r)) : 0.0;
        float rainm = smoothstep(1.0 - uWet, 1.0 - uWet + 0.12, st.g) * step(0.01, uWet);
        float wetm = max(swm, rainm);
        diffuseColor.rgb *= mix(1.0, 0.5, wetm);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.93, 0.84, 0.64), tide * (1.0 - swm) * 0.9);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.48, wetm);')
      .replace('#include <opaque_fragment>', 'outgoingLight += vec3(0.07, 0.08, 0.09) * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0) * rainm;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'ls-fabric';
  return m;
}

// ------------------------------------------------------------------ hand
// Hand frame: wrist at origin, fingers along +Y, palm faces +Z, thumb on +X (right hand).
const FINGERS = [ // base x, base y, splay, lengths, radii
  { x: 0.028, y: 0.093, s: -0.07, L: [0.043, 0.025, 0.02], R: [0.0094, 0.0084, 0.0075, 0.0064] },
  { x: 0.009, y: 0.097, s: -0.015, L: [0.047, 0.029, 0.022], R: [0.0097, 0.0087, 0.0077, 0.0066] },
  { x: -0.01, y: 0.094, s: 0.04, L: [0.044, 0.027, 0.021], R: [0.0092, 0.0082, 0.0073, 0.0063] },
  { x: -0.028, y: 0.086, s: 0.11, L: [0.034, 0.02, 0.018], R: [0.0082, 0.0073, 0.0066, 0.0057] },
];
const THUMB = { base: new THREE.Vector3(0.026, 0.016, 0.006), L: [0.036, 0.03, 0.026], R: [0.0125, 0.0112, 0.0101, 0.0088] };
// Poses: f = [mcp, pip, dip] per finger, extra splay; t = thumb segment directions + nail-facing hint.
const POSES = {
  grip: { f: [[1.15, 0.95, 0.3], [1.22, 0.95, 0.3], [1.28, 0.95, 0.32], [1.3, 1.0, 0.35]], spread: 0,
          t: [[0.25, 0.45, 0.86], [0.35, 0.92, 0.12], [0.3, 0.95, -0.12]], tn: [0, -0.25, 1] },
  read: { f: [[0.06, 1.5, 0.0], [0.05, 1.5, 0.0], [0.06, 1.45, 0.0], [0.1, 0.1, 0.05]], spread: 0,
          t: [[0.4, -0.15, 0.9], [0.97, 0.12, 0.2], [0.99, 0.05, 0.08]], tn: [0, -0.3, 1] },
  relax: { f: [[0.3, 0.45, 0.25], [0.35, 0.55, 0.3], [0.42, 0.62, 0.3], [0.5, 0.7, 0.35]], spread: 0.02,
           t: [[0.55, 0.55, 0.62], [0.35, 0.85, 0.4], [0.25, 0.9, 0.35]], tn: [0.6, -0.2, -0.75] },
  reach: { f: [[0.12, 0.25, 0.15], [0.1, 0.22, 0.12], [0.16, 0.3, 0.15], [0.24, 0.36, 0.2]], spread: 0.09,
           t: [[0.75, 0.45, 0.45], [0.6, 0.75, 0.25], [0.45, 0.88, 0.15]], tn: [0.5, -0.3, -0.8] },
};
function blendPose(a, b, t) {
  const L = (x, y) => x.map((v, i) => Array.isArray(v) ? L(v, y[i]) : lerp(v, y[i], t));
  return { f: L(a.f, b.f), spread: lerp(a.spread, b.spread, t), t: L(a.t, b.t), tn: L(a.tn, b.tn) };
}

function buildHand(mirror) {
  // returns { parts: [{geo,color,flip}], pose(p, out[]) -> fills matrices relative to wrist }
  const parts = [], slots = {};
  const skinCol = (n, q, c) => c.copy(C.skin).lerp(C.palm, sstep(0.05, 0.75, n.z));
  const add = (name, geo, color, fing) => { slots[name] = parts.length; parts.push({ geo, color, flip: mirror, uvRect: fing ? [0, 0, 0.5, 1] : [0.5, 0, 1, 1] }); };
  // palm: tapered rounded slab, heel thicker
  const palm = roundedBox(0.082, 0.098, 0.03, 0.0135, 6); palm.translate(0, 0.049, 0);
  { const p = palm.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), t = y / 0.098; p.setX(i, p.getX(i) * lerp(0.8, 1, t)); p.setZ(i, p.getZ(i) * lerp(1.2, 0.85, t) + (p.getZ(i) > 0 ? 0.002 * Math.sin(Math.PI * t) : 0)); } }
  add('palm', palm, skinCol);
  add('thenar', ellipsoid(0.019, 0.032, 0.015), skinCol);
  add('hypo', ellipsoid(0.016, 0.036, 0.012), skinCol);
  add('wrist', ellipsoid(0.031, 0.022, 0.02), skinCol);
  FINGERS.forEach((f, fi) => {
    for (let s = 0; s < 3; s++) add(`f${fi}${s}`, taperCapsule(f.R[s] * 0.92, f.R[s + 1] * 0.92, f.L[s], 10, 3).scale(1.04, 1, 0.84), skinCol, true);
    add(`k${fi}`, ellipsoid(f.R[0] * 0.95, f.R[0] * 0.8, f.R[0] * 0.55, 8, 6), skinCol);
    add(`n${fi}`, ellipsoid(f.R[3] * 0.82, f.L[2] * 0.42, f.R[3] * 0.28, 8, 6), C.nail);
  });
  for (let s = 0; s < 3; s++) add(`t${s}`, taperCapsule(THUMB.R[s] * 0.95, THUMB.R[s + 1] * 0.95, THUMB.L[s], 10, 3).scale(1.05, 1, 0.86), skinCol, true);
  add('tn', ellipsoid(THUMB.R[3] * 0.85, THUMB.L[2] * 0.4, THUMB.R[3] * 0.3, 8, 6), C.nail);

  const M = () => new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion(), qx = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  const p = new THREE.Vector3(), dir = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3(), basis = new THREE.Matrix4();
  const fixed = {
    palm: M(), thenar: M().compose(new THREE.Vector3(0.024, 0.03, 0.012), new THREE.Quaternion().setFromAxisAngle(Z, -0.45), one),
    hypo: M().compose(new THREE.Vector3(-0.027, 0.034, 0.009), new THREE.Quaternion().setFromAxisAngle(Z, 0.12), one),
    wrist: M().makeTranslation(0, 0.004, 0),
  };
  const local = parts.map(() => M());
  function pose(P) {
    for (const k in fixed) local[slots[k]].copy(fixed[k]);
    FINGERS.forEach((f, fi) => {
      p.set(f.x, f.y, 0); tmpQ.setFromAxisAngle(Z, f.s + (fi - 1.5) * P.spread);
      qx.setFromAxisAngle(X, P.f[fi][0] * 0.5); dir.set(0, -0.002, -f.R[0] * 0.55).applyQuaternion(qx).applyQuaternion(tmpQ).add(p); local[slots[`k${fi}`]].compose(dir, tmpQ, one);
      for (let s = 0; s < 3; s++) {
        qx.setFromAxisAngle(X, P.f[fi][s]); tmpQ.multiply(qx);
        local[slots[`f${fi}${s}`]].compose(p, tmpQ, one);
        if (s === 2) { // nail on the back (-Z) of the last joint
          dir.set(0, f.L[2] * 0.58, -f.R[3] * 0.78).applyQuaternion(tmpQ).add(p);
          local[slots[`n${fi}`]].compose(dir, tmpQ, one);
        }
        dir.copy(Y).applyQuaternion(tmpQ).multiplyScalar(f.L[s]); p.add(dir);
      }
    });
    p.copy(THUMB.base);
    for (let s = 0; s < 3; s++) {
      by.fromArray(P.t[s]).normalize(); bz.fromArray(P.tn).multiplyScalar(-1); bz.addScaledVector(by, -bz.dot(by)).normalize(); bx.crossVectors(by, bz);
      basis.makeBasis(bx, by, bz); tmpQ.setFromRotationMatrix(basis);
      local[slots[`t${s}`]].compose(p, tmpQ, one);
      if (s === 2) { dir.set(0, THUMB.L[2] * 0.6, -THUMB.R[3] * 0.8).applyQuaternion(tmpQ).add(p); local[slots.tn].compose(dir, tmpQ, one); }
      p.addScaledVector(by, THUMB.L[s]);
    }
    return local;
  }
  return { parts, pose, slots };
}

// ------------------------------------------------------------------ skirt cloth
function createSkirt(material, quality) {
  const R = quality >= 1 ? 10 : 7, Cn = quality >= 1 ? 26 : 18, N = R * Cn;
  const rest = [], pos = new Float32Array(N * 3), prev = new Float32Array(N * 3), cons = [];
  for (let r = 0; r < R; r++) { const t = r / (R - 1); for (let c = 0; c < Cn; c++) { const a = (c / Cn) * TAU; rest.push(new THREE.Vector3(Math.sin(a) * (0.148 + t * 0.105), 0.972 - t * 0.47, 0.012 + Math.cos(a) * (0.12 + t * 0.09))); } }
  const id = (r, c) => r * Cn + ((c + Cn) % Cn);
  const link = (a, b, k) => cons.push([a, b, rest[a].distanceTo(rest[b]), k]);
  for (let r = 0; r < R; r++) for (let c = 0; c < Cn; c++) {
    link(id(r, c), id(r, c + 1), 1);
    if (r + 1 < R) { link(id(r, c), id(r + 1, c), 1); link(id(r, c), id(r + 1, c + 1), 0.5); link(id(r, c + 1), id(r + 1, c), 0.5); }
    if (r + 2 < R) link(id(r, c), id(r + 2, c), 0.25);
  }
  // render mesh: (Cn+1) columns so the seam gets its own uv
  const V = R * (Cn + 1), gp = new Float32Array(V * 3), guv = new Float32Array(V * 2), gi = [];
  for (let r = 0; r < R; r++) for (let c = 0; c <= Cn; c++) { const k = r * (Cn + 1) + c; guv[k * 2] = c / Cn; guv[k * 2 + 1] = 0.45 * (1 - r / (R - 1)); }
  for (let r = 0; r < R - 1; r++) for (let c = 0; c < Cn; c++) { const a = r * (Cn + 1) + c, b = a + 1, d = a + Cn + 1, e = d + 1; gi.push(a, d, b, b, d, e); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(gp, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('uv', new THREE.BufferAttribute(guv, 2)); geo.setIndex(gi);
  const mesh = new THREE.Mesh(geo, material); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
  let inited = false; const w = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), cp = new THREE.Vector3(), acc = { t: 0 };
  function collideCapsule(i, A, B, rad) {
    const o = i * 3; w.set(pos[o], pos[o + 1], pos[o + 2]); a.subVectors(B, A); const t = clamp(b.subVectors(w, A).dot(a) / a.lengthSq(), 0, 1);
    cp.copy(A).addScaledVector(a, t); w.sub(cp); const d = w.length();
    if (d < rad && d > 1e-6) { w.multiplyScalar(rad / d).add(cp); pos[o] = w.x; pos[o + 1] = w.y; pos[o + 2] = w.z; }
  }
  function step(bodyM, caps, wet, dt) {
    if (!inited) { for (let i = 0; i < N; i++) { w.copy(rest[i]).applyMatrix4(bodyM); pos.set([w.x, w.y, w.z], i * 3); prev.set([w.x, w.y, w.z], i * 3); } inited = true; }
    acc.t = Math.min(acc.t + dt, 0.05); const h = 1 / 90;
    const dampK = lerp(0.982, 0.955, wet), shapeK = lerp(0.012, 0.03, wet), g = 9.8 * h * h * (1 + wet * 0.4);
    while (acc.t >= h) {
      acc.t -= h;
      for (let i = 0; i < N; i++) {
        const o = i * 3; w.copy(rest[i]).applyMatrix4(bodyM);
        if (i < Cn) { prev[o] = pos[o]; prev[o + 1] = pos[o + 1]; prev[o + 2] = pos[o + 2]; pos[o] = w.x; pos[o + 1] = w.y; pos[o + 2] = w.z; continue; }
        const vx = (pos[o] - prev[o]) * dampK, vy = (pos[o + 1] - prev[o + 1]) * dampK, vz = (pos[o + 2] - prev[o + 2]) * dampK;
        prev[o] = pos[o]; prev[o + 1] = pos[o + 1]; prev[o + 2] = pos[o + 2];
        pos[o] += vx + (w.x - pos[o]) * shapeK; pos[o + 1] += vy - g + (w.y - pos[o + 1]) * shapeK; pos[o + 2] += vz + (w.z - pos[o + 2]) * shapeK;
      }
      for (let it = 0; it < 3; it++) {
        for (const [i, j, L, k] of cons) {
          const oi = i * 3, oj = j * 3, dx = pos[oj] - pos[oi], dy = pos[oj + 1] - pos[oi + 1], dz = pos[oj + 2] - pos[oi + 2], d = Math.hypot(dx, dy, dz) || 1e-6;
          let diff = (d - L) / d * 0.5 * k; if (d < L) diff *= 0.35; // fabric resists stretch more than squash
          const pi = i < Cn ? 0 : 1, pj = j < Cn ? 0 : 1, s = pi + pj; if (!s) continue; const f = diff * 2 / s;
          if (pi) { pos[oi] += dx * f; pos[oi + 1] += dy * f; pos[oi + 2] += dz * f; } if (pj) { pos[oj] -= dx * f; pos[oj + 1] -= dy * f; pos[oj + 2] -= dz * f; }
        }
        for (let i = Cn; i < N; i++) for (const c of caps) collideCapsule(i, c[0], c[1], c[2]);
      }
    }
    for (let r = 0; r < R; r++) for (let c = 0; c <= Cn; c++) { const s = id(r, c % Cn) * 3, k = (r * (Cn + 1) + c) * 3; gp[k] = pos[s]; gp[k + 1] = pos[s + 1]; gp[k + 2] = pos[s + 2]; }
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
  }
  return { mesh, step, reset() { inited = false; } };
}

// ------------------------------------------------------------------ leaves
function createLeaves(scene, quality) {
  const T = quality >= 1 ? 11 : 9, count = Math.round((quality >= 1 ? 3200 : 1700) * Math.min(1, quality + 0.2));
  // base grid: x in [-1,1] across, y in [0,1] along; the shape is built in the vertex shader per instance
  const NX = 5, NY = 7, gp = [], gi = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) gp.push(-1 + 2 * i / (NX - 1), j / (NY - 1), 0);
  for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) { const a = j * NX + i; gi.push(a, a + 1, a + NX, a + 1, a + NX + 1, a + NX); }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(gp.length).fill(0).map((_, k) => k % 3 === 1 ? 1 : 0), 3)); geo.setIndex(gi);
  const aLeaf = new Float32Array(count * 4), aLeaf2 = new Float32Array(count * 4);
  const r = mulberry(7);
  const PAL = [0x2e1c10, 0x3d1d0f, 0x4a3215, 0x24160d, 0x2f3514, 0x1f3317, 0x150f0a, 0x50301a, 0x37271a, 0x2a2016].map(h => new THREE.Color(h));
  const base = []; // local tile positions
  const clusters = Array.from({ length: Math.round(T * T / 5) }, () => [r() * T, r() * T, 0.25 + r() * 0.5]);
  for (let k = 0; k < count; k++) {
    let x, z; if (r() < 0.72) { const c = clusters[Math.floor(r() * clusters.length)], a = r() * TAU, d = Math.sqrt(-2 * Math.log(r() + 1e-6)) * c[2] * 0.6; x = c[0] + Math.cos(a) * d; z = c[1] + Math.sin(a) * d; } else { x = r() * T; z = r() * T; }
    x = ((x % T) + T) % T; z = ((z % T) + T) % T;
    const kind = r(); // 0..0.5 lanceolate, 0.5..0.85 ovate, else broad
    const L = 1.35 * (kind < 0.5 ? 0.09 + r() * 0.09 : kind < 0.85 ? 0.07 + r() * 0.07 : 0.14 + r() * 0.1);
    const wr = kind < 0.5 ? 0.28 + r() * 0.1 : kind < 0.85 ? 0.55 + r() * 0.15 : 0.7 + r() * 0.2;
    aLeaf.set([L, wr, 0.05 + r() * 0.2, r() * 0.35], k * 4);
    aLeaf2.set([r() * 100, 0.6 + r() * 0.4, r() < 0.4 ? 1 : 0, 0], k * 4);
    base.push({ x, z, rot: r() * TAU, tilt: (r() - 0.5) * 0.15, roll: (r() - 0.5) * 0.15, layer: r(), keep: r(), kx: 1e9, kz: 1e9, col: PAL[Math.floor(r() * PAL.length)].clone().multiplyScalar(1.9 + r() * 0.9) });   // linear albedo ~0.06-0.15: dead leaves, not soot
  }
  geo.setAttribute('aLeaf', new THREE.InstancedBufferAttribute(aLeaf, 4)); geo.setAttribute('aLeaf2', new THREE.InstancedBufferAttribute(aLeaf2, 4));
  const U = { uSteps: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uWet: { value: 1 }, uSky: { value: new THREE.Color(0x46525e) }, uBig: { value: 1e4 } };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0, side: THREE.DoubleSide });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { uFixA: WU.uFixA, uFixB: WU.uFixB, uFixBox: WU.uFixBox, uFixCol: WU.uFixCol, uEnvCol: WU.uEnvCol });
    s.vertexShader = `attribute vec4 aLeaf; attribute vec4 aLeaf2; uniform vec4 uSteps[8]; uniform float uBig; varying vec3 vLW;
      varying vec2 vLeafUV; varying vec2 vDim; varying float vSeed; varying float vPress; varying float vWet; varying float vTear;
      float gPress;
      vec3 leafPos(vec2 g) {
        float L = aLeaf.x, W = aLeaf.y * L, v = g.y;
        float wv = max(pow(max(sin(3.14159 * pow(max(v, 1e-5), 0.8)), 1e-5), 0.7) * W * 0.5 * (1.0 - 0.2 * v), 0.0015);
        if (aLeaf2.z > 0.5) wv *= 1.0 - 0.35 * smoothstep(0.2, 0.0, abs(fract(v * 3.0 + aLeaf2.x) - 0.5)) * step(0.0, g.x); // a bite out of one side
        float x = g.x * wv;
        float flat1 = 1.0 - gPress;
        float y = abs(g.x) * wv * aLeaf.z * flat1 + aLeaf.w * (v * v * v * 0.8 + abs(g.x * g.x * g.x) * 0.4) * L * 0.25 * flat1;
        y += sin(v * 19.0 + aLeaf2.x) * 0.0016 * flat1 * (1.0 - abs(g.x) * 0.5);
        return vec3(x, y, -(v - 0.12) * L);
      }
      ` + s.vertexShader
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        // hidden leaves (scale 0) and any bad value: push the vertex outside the clip volume so software rasterisers
        // (llvmpipe in desktop builds) never see a collapsed or NaN triangle, which they filled as black tiles
        float ls = dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
        if (!(ls > 1e-8) || !(abs(gl_Position.x) + abs(gl_Position.y) + abs(gl_Position.z) + abs(gl_Position.w) < uBig * uBig)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`)
      .replace('#include <beginnormal_vertex>', `
        vec4 lo = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        gPress = 0.0;
        for (int i = 0; i < 8; i++) { vec4 st = uSteps[i]; gPress = max(gPress, st.z * smoothstep(0.24, 0.05, distance(lo.xz, st.xy))); }
        vec3 leafP = leafPos(position.xy);
        vec3 lpx = leafPos(position.xy + vec2(0.04, 0.0)), lpy = leafPos(position.xy + vec2(0.0, 0.03));
        vec3 cnL = cross(lpx - leafP, lpy - leafP); vec3 objectNormal = dot(cnL, cnL) > 1e-24 ? cnL * inversesqrt(dot(cnL, cnL)) : vec3(0.0, 1.0, 0.0);
        vLeafUV = position.xy; vDim = vec2(aLeaf.y * aLeaf.x * 0.5, aLeaf.x); vSeed = aLeaf2.x; vPress = gPress; vWet = aLeaf2.y; vTear = aLeaf2.z;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = leafP; transformed.y -= gPress * 0.004; vLW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = `#define MAXFIX ${MAXFIX}
      uniform vec4 uFixA[MAXFIX]; uniform vec4 uFixB[MAXFIX]; uniform vec4 uFixBox[MAXFIX]; uniform vec3 uFixCol, uEnvCol; varying vec3 vLW;
      uniform float uWet, uBig; uniform vec3 uSky; varying vec2 vLeafUV; varying vec2 vDim; varying float vSeed; varying float vPress; varying float vWet; varying float vTear;
      float lh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float ln(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(lh(i), lh(i + vec2(1, 0)), f.x), mix(lh(i + vec2(0, 1)), lh(i + vec2(1, 1)), f.x), f.y); }
      ` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float lu = vLeafUV.x, lv = vLeafUV.y, alu = abs(lu);
        float wetA = clamp(uWet * vWet + vPress * 0.6, 0.0, 1.0);
        float rib = 1.0 - smoothstep(0.0, 0.07, alu);
        float vl = cos((lv * 7.0 - alu * 1.1 + vSeed) * 6.2832);
        float vein = smoothstep(0.86, 1.0, vl) * (1.0 - smoothstep(0.8, 1.0, alu));
        float mott = ln(vLeafUV * vec2(3.0, 7.0) + vSeed) * 0.6 + ln(vLeafUV * vec2(9.0, 21.0) + vSeed * 1.7) * 0.4;
        vec3 leafCol = diffuseColor.rgb * (0.85 + 0.3 * mott);
        leafCol = mix(leafCol, vec3(0.045, 0.028, 0.018), smoothstep(0.62, 0.78, mott) * 0.8);          // rot spots
        leafCol = mix(leafCol, leafCol * vec3(0.7, 0.5, 0.35), smoothstep(0.55, 1.0, alu) * 0.7);        // decayed rim
        leafCol = mix(leafCol, leafCol * 1.45 + 0.02, rib * 0.6);                                          // midrib
        leafCol *= 1.0 - vein * 0.25;
        leafCol *= mix(1.0, 0.68, wetA);                                                                  // water darkens
        leafCol *= 1.0 - vPress * 0.25;
        diffuseColor.rgb = leafCol;
        // beads of water: 7mm cells in leaf-space metres
        vec2 lm = vec2(lu * vDim.x, lv * vDim.y) / 0.007;
        vec2 cell = floor(lm), fc = fract(lm) - 0.5;
        float rr = lh(cell + vSeed);
        vec2 dc = fc - (vec2(lh(cell + 3.1), lh(cell + 7.7)) - 0.5) * 0.4;
        float drad = 0.18 + 0.2 * lh(cell + 1.3);
        float drop = rr > 1.0 - 0.32 * wetA ? 1.0 - smoothstep(drad * 0.6, drad, length(dc)) : 0.0;
        drop *= 1.0 - smoothstep(0.7, 0.95, alu);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.62, 0.16, wetA) + 0.06 * mott; roughnessFactor = mix(roughnessFactor, 0.05, drop);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec2 st = vec2(lu * vDim.x, lv * vDim.y);
          vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(st), s1 = dFdy(st);
          vec3 Nn = normal, q1p = cross(q1, Nn), q0p = cross(Nn, q0);
          vec3 Tt = q1p * s0.x + q0p * s1.x, Bb = q1p * s0.y + q0p * s1.y; float det = max(dot(Tt, Tt), dot(Bb, Bb)); float sc = det < 1e-14 ? 0.0 : inversesqrt(det);
          vec2 g = vec2(0.0);
          g.x += sign(lu) * (1.0 - smoothstep(0.0, 0.08, alu)) * -0.6;              // midrib groove
          g.y += -sin((lv * 7.0 - alu * 1.1 + vSeed) * 6.2832) * 0.25 * (1.0 - alu);
          g += dc * drop * 5.0;                                                        // bead bulge
          vec3 mapN = normalize(vec3(-g, 1.0));
          vec3 nP = Tt * (mapN.x * sc) + Bb * (mapN.y * sc) + Nn * mapN.z; float nl = dot(nP, nP);
          normal = (nl > 1e-12 && nl < uBig) ? nP * inversesqrt(nl) : Nn;
          float nn = dot(normal, normal); if (!(nn > 1e-6 && nn < uBig)) normal = vec3(0.0, 0.0, 1.0);
        }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // the ward is lit by its tubes in the world shader, not by three.js lights: without this the leaves were near-black
        // patches on a lit floor. Same falloff and room mask as the floor (materials.js GLSL_F), normal taken as up.
        { vec3 fixD = vec3(0.0);
          for (int i = 0; i < MAXFIX; i++) {
            float I = uFixA[i].w; if (I <= 0.001) continue; vec4 bx = uFixBox[i];
            float out_ = max(max(bx.x - vLW.x, vLW.x - bx.z), max(bx.y - vLW.z, vLW.z - bx.w)); float room = 1.0 - smoothstep(-0.05, 0.7, out_); if (room <= 0.0) continue;
            vec3 A = uFixA[i].xyz, AB = uFixB[i].xyz - A; float t = clamp(dot(vLW - A, AB) / max(dot(AB, AB), 1e-4), 0.0, 1.0);
            vec3 L = A + AB * t - vLW; float d2 = max(dot(L, L), 1e-4);
            fixD += vec3(clamp((L.y * inversesqrt(d2) + 0.2) / 1.2, 0.0, 1.0) * I / (1.0 + 0.55 * d2) * room);
          }
          reflectedLight.directDiffuse += diffuseColor.rgb * uFixCol * fixD;
          reflectedLight.indirectDiffuse += diffuseColor.rgb * uEnvCol * 1.5; }`)
      .replace('#include <opaque_fragment>', `
        float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 5.0);
        outgoingLight += uSky * (fres * 0.9 * wetA + drop * 0.25 * wetA);
        // x == x and isnan() get folded away by some drivers; comparing against a uniform cannot be
        if (!(abs(outgoingLight.r) + abs(outgoingLight.g) + abs(outgoingLight.b) < uBig)) outgoingLight = vec3(0.05, 0.04, 0.03);
        outgoingLight = clamp(outgoingLight, vec3(0.0), vec3(64.0));
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'ls-leaves';
  const mesh = new THREE.InstancedMesh(geo, mat, count); mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let k = 0; k < count; k++) mesh.setColorAt(k, base[k].col);
  scene.add(mesh);
  // v2 triangle budget: only leaves that are shown get drawn. Shown leaves are packed into the first mesh.count slots
  // (hidden ones used to be drawn at scale 0: up to 150k triangles of nothing). slot[k] is leaf k's slot, -1 if hidden.
  const slot = new Int32Array(count).fill(-1), mats = new Float32Array(count * 16), leafA = aLeaf.slice(), leafB = aLeaf2.slice();
  const aA = geo.attributes.aLeaf, aB = geo.attributes.aLeaf2; let reslot = true;
  function repack() {
    let n = 0; const im = mesh.instanceMatrix.array;
    for (let k = 0; k < count; k++) {
      if (base[k].hidden) { slot[k] = -1; continue; }
      slot[k] = n; im.set(mats.subarray(k * 16, k * 16 + 16), n * 16); aA.array.set(leafA.subarray(k * 4, k * 4 + 4), n * 4); aB.array.set(leafB.subarray(k * 4, k * 4 + 4), n * 4);
      mesh.setColorAt(n, base[k].col); n++;
    }
    mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = aA.needsUpdate = aB.needsUpdate = true; mesh.instanceColor.needsUpdate = true; reslot = false;
  }
  let world = null, floorY = 0; const kicks = []; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), pp = new THREE.Vector3();
  const steps = U.uSteps.value; let stepI = 0;
  function place(k, x, y, z, b, extraRot = 0, lift = 0) {
    e.set(b.tilt, b.rot + extraRot, b.roll, 'YXZ'); q.setFromEuler(e); pp.set(x, y + 0.0035 + b.layer * 0.004 + lift, z);
    sc.setScalar(b.hidden ? 0 : 1); m.compose(pp, q, sc); m.toArray(mats, k * 16); if (slot[k] >= 0) mesh.setMatrixAt(slot[k], m);
  }
  function visibleAt(b, x, z) {
    if (!world || !world.surfaceAt) return true;
    const s = world.surfaceAt(x, z);
    if (s === 'wetleaves') return true;
    if (s === 'leaves') { // drift into edges: keep more near walls
      let near = false; if (world.collide) { const o = world.collide(x, z, 0.45); near = Math.abs(o.x - x) + Math.abs(o.z - z) > 1e-4; }
      return b.keep < (near ? 0.95 : 0.45);
    }
    return false;
  }
  const api = {
    mesh, uniforms: U,
    attach(w) { world = w; for (const b of base) b.kx = 1e9; },
    setSky(c) { U.uSky.value.set(c); },
    setWet(w) { U.uWet.value = w; },
    footstep(x, z, strength, kickDir, speed01) {
      const s = steps[stepI++ % 8]; s.set(x, z, Math.min(1, strength), 0);
      // kick a few leaves near the toe when moving briskly
      if (speed01 < 0.25) return;
      for (let k = 0; k < count && kicks.length < 14; k++) {
        const b = base[k]; if (b.hidden) continue; const wx = b.x + b.kx * T, wz = b.z + b.kz * T;
        const dx = wx - (x + kickDir.x * 0.12), dz = wz - (z + kickDir.z * 0.12);
        if (dx * dx + dz * dz < 0.03 && Math.random() < 0.25 + speed01 * 0.6 && !b.kick) {
          const pw = 0.6 + speed01 * 1.8; b.kick = { vx: kickDir.x * pw + (Math.random() - 0.5) * 0.5, vz: kickDir.z * pw + (Math.random() - 0.5) * 0.5, vy: 0.5 + speed01 * 1.3 * Math.random(), y: 0, spin: (Math.random() - 0.5) * 12, rot: 0, k };
          kicks.push(b);
        }
      }
    },
    update(dt, player = {}) {
      floorY = player.floorY ?? 0;
      for (const s of steps) s.z = Math.max(0, s.z - dt / 9);
      const px = player.x ?? 0, pz = player.z ?? 0; let dirty = false;
      for (let k = 0; k < count; k++) {
        const b = base[k]; if (b.kick) continue;
        const kx = Math.round((px - b.x) / T), kz = Math.round((pz - b.z) / T);
        if (kx !== b.kx || kz !== b.kz) { b.kx = kx; b.kz = kz; const wx = b.x + kx * T, wz = b.z + kz * T; const hid = !visibleAt(b, wx, wz); if (hid !== !!b.hidden || slot[k] < 0 !== hid) reslot = true; b.hidden = hid; place(k, wx, world && world.floorAt ? world.floorAt(wx, wz) : floorY, wz, b); dirty = true; }
      }
      for (let i = kicks.length - 1; i >= 0; i--) {
        const b = kicks[i], K = b.kick; K.vy -= 4.5 * dt; K.vx *= Math.exp(-2.5 * dt); K.vz *= Math.exp(-2.5 * dt); // wet leaves are heavy and draggy
        b.x += K.vx * dt; b.z += K.vz * dt; K.y = Math.max(0, K.y + K.vy * dt); K.rot += K.spin * dt; K.spin *= Math.exp(-3 * dt);
        const wx = b.x + b.kx * T, wz = b.z + b.kz * T;
        e.set(b.tilt + (K.y > 0 ? K.rot * 0.6 : 0), b.rot + K.rot, b.roll, 'YXZ');
        if (K.y <= 0 && K.vy < 0) { b.rot += K.rot; b.kick = null; kicks.splice(i, 1); place(K.k, wx, floorY, wz, b); }
        else place(K.k, wx, floorY, wz, b, K.rot, K.y);
        dirty = true;
      }
      if (reslot) repack();
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); },
  };
  return api;
}

// ------------------------------------------------------------------ phone
// v2 look pass: torch beam haze, a cheap view-space cone. One closed cone mesh (48 triangles) drawn back faces only, so
// each pixel the beam covers runs one fragment; that fragment marches its own view ray through the cone in 8 steps and
// adds up the light in the air analytically (bright on the axis, soft at the edge, fading with distance). No depth
// texture and no extra pass, so it works on phones. The core passes a wall test (setBeamClip) so the haze stops at the
// wall the torch points at.
const BEAM = { len: 5.0, r: 1.1 };   // ~12 degree half-angle: the hot core of the spot (0.46 rad, penumbra 0.65)
function beamGeometry(len, r) { const g = new THREE.ConeGeometry(r, len, 16, 1, false); g.rotateX(Math.PI / 2); g.translate(0, 0, -len / 2); return g; }
function beamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uI: { value: 0 }, uGain: { value: 0.45 }, uFloor: { value: -1e3 }, uStop: { value: BEAM.len }, uCol: { value: new THREE.Color(0xfff1dc) }, uLen: { value: BEAM.len }, uTan: { value: BEAM.r / BEAM.len } },
    vertexShader: /* glsl */`
      varying vec3 vW; varying vec3 vA; varying vec3 vX;
      #include <common>
      #include <fog_pars_vertex>
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz;
        vA = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vX = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, -1.0));
        vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float uI, uGain, uLen, uTan, uFloor, uStop; uniform vec3 uCol; varying vec3 vW; varying vec3 vA; varying vec3 vX;
      #include <common>
      #include <fog_pars_fragment>
      void main(){
        vec3 X = normalize(vX); vec3 D = vW - cameraPosition; float sMax = length(D); D /= sMax;
        float ds = sMax / 8.0, sum = 0.0;
        for (int i = 0; i < 8; i++) {
          vec3 q = cameraPosition + D * ((float(i) + 0.5) * ds) - vA;
          float u = dot(q, X); if (u <= 0.0 || u > uStop || q.y + vA.y < uFloor) continue;   // clipped at the floor and at the wall ahead
          float rr = length(q - X * u) / (u * uTan + 0.03);
          float t = u / uLen;
          sum += (exp(-rr * rr * 3.0) * 0.7 + smoothstep(1.0, 0.7, rr) * 0.45) * pow(max(1.0 - t, 0.0), 1.7) * smoothstep(0.15, 0.7, u);   // hot axis + a defined edge
        }
        float dust = 0.85 + 0.15 * sin(vW.x * 3.1 + vW.y * 2.3) * sin(vW.z * 2.7 - vW.y * 1.7);   // a little texture in the air
        gl_FragColor = vec4(uCol * sum * ds * dust * uI * uGain, 1.0);
        #ifdef USE_FOG
        #ifdef FOG_EXP2
          float ffog = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
        #else
          float ffog = smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        gl_FragColor.rgb *= 1.0 - ffog * 0.6;   // additive: fades in fog, never to the fog colour
        #endif
      }`,
    // no depth test: the floor and the wall ahead are clipped in the shader instead, so the cone never shows the hard
    // line where a mesh would cut it
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, fog: true,
  });
}
function createPhone(quality) {
  const g = new THREE.Group();
  const W = 0.0725, H = 0.152, D = 0.0086;
  const shell = new THREE.Mesh(roundedBox(W, H, D, 0.0042, 5), new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: 0.38, metalness: 0.35 }));
  g.add(shell);
  const cv = canvas(540, 1080); const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const screenMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0xffffff });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.0055, H - 0.0062), screenMat); screen.position.z = D / 2 + 0.0002; g.add(screen);
  const crack = new THREE.Mesh(screen.geometry, new THREE.MeshBasicMaterial({ map: crackTexture(), transparent: true, depthWrite: false, toneMapped: false, opacity: 0.85 }));
  crack.position.z = D / 2 + 0.0004; crack.visible = false; g.add(crack);
  const bump = new THREE.Mesh(roundedBox(0.026, 0.026, 0.0018, 0.0008, 2), shell.material); bump.position.set(-0.017, 0.055, -D / 2 - 0.0008); g.add(bump);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0045, 16), new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.1, metalness: 0.6 }));
  lens.rotation.y = Math.PI; lens.position.set(-0.012, 0.06, -D / 2 - 0.0018); g.add(lens);
  const led = new THREE.Mesh(new THREE.CircleGeometry(0.0022, 12), new THREE.MeshBasicMaterial({ color: 0x333333 }));
  led.rotation.y = Math.PI; led.position.set(-0.024, 0.048, -D / 2 - 0.0018); g.add(led);
  // lights stay in the scene permanently (intensity 0 when off) so toggling never recompiles shaders
  const glow = new THREE.PointLight(0x9fc4ff, 0, 1.6, 2); glow.position.set(0, -0.01, 0.05); g.add(glow);
  const torch = new THREE.SpotLight(0xfff1dc, 0, 22, 0.46, 0.65, 1.4); torch.position.copy(led.position); g.add(torch);
  const tgt = new THREE.Object3D(); tgt.position.set(-0.024, 0.048 + 0.2, -4); g.add(tgt); torch.target = tgt;
  // v2 look pass: the beam in the air. One soft additive cone along the torch (open, 16 sides, 32 triangles), so the
  // light reads as a cone in a dark corridor without a volumetric pass. Bright near the phone and fading out by the far
  // end, soft at its silhouette, never in your face. Hidden (no draw call) while the torch is off.
  const beam = new THREE.Mesh(beamGeometry(BEAM.len, BEAM.r), beamMaterial());
  beam.position.copy(led.position); beam.rotation.x = Math.atan2(0.2, 4); beam.visible = false; beam.frustumCulled = false; beam.renderOrder = 4; g.add(beam);
  // default screen: dim lock screen until the core draws
  { const x = cv.getContext('2d'); const gr = x.createLinearGradient(0, 0, 0, 1080); gr.addColorStop(0, '#0d1a1f'); gr.addColorStop(1, '#040607'); x.fillStyle = gr; x.fillRect(0, 0, 540, 1080); x.fillStyle = '#cfe6ea'; x.font = '200 150px system-ui, sans-serif'; x.textAlign = 'center'; x.fillText('03:40', 270, 330); x.font = '28px system-ui, sans-serif'; x.fillStyle = '#7d9aa0'; x.fillText('St. Wren’s Rota · Ward C, Nights', 270, 390); }
  const sample = canvas(4, 8), sx = sample.getContext('2d', { willReadFrequently: true });
  const avg = new THREE.Color(0.6, 0.75, 1); let lum = 0.25;
  function resample() { try { sx.drawImage(cv, 0, 0, 4, 8); const d = sx.getImageData(0, 0, 4, 8).data; let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; } const n = d.length / 4 * 255; avg.setRGB(r / n, gg / n, b / n, THREE.SRGBColorSpace); lum = 0.2126 * avg.r + 0.7152 * avg.g + 0.0722 * avg.b; } catch (e) { /* tainted canvas: keep last */ } }
  resample();
  return { group: g, shell, screen, screenMat, crack, glow, torch, beam, led, canvas: cv, tex, avg, get lum() { return lum; }, resample, W, H, D };
}

// ------------------------------------------------------------------ body
export function createBody(scene, camera, { quality = 1 } = {}) {
  const U = { uSweat: { value: 0 }, uSalt: { value: 0 }, uWet: { value: 0 }, uSkinSweat: { value: 0 } };
  const maps = fabricMaps();
  const skinMat = skinMaterial(U), fabMat = fabricMaterial(U, maps);
  const miscMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 });
  const root = new THREE.Group(); root.name = 'lullaby-body'; scene.add(root);

  // --- skin: both hands, forearms, legs (one draw call)
  const RH = buildHand(false), LH = buildHand(true);
  const foreGeo = taperCapsule(0.034, 0.025, 0.25, 12, 3), thighGeo = taperCapsule(0.07, 0.052, 0.43, 12, 3), shinGeo = taperCapsule(0.05, 0.034, 0.42, 12, 3);
  thighGeo.rotateX(Math.PI); shinGeo.rotateX(Math.PI);
  const innerArm = (n, q, c) => c.copy(C.skin).lerp(C.palm, 0.25 * sstep(0.3, 1, n.z));
  const skinParts = [...RH.parts, ...LH.parts,
    { geo: foreGeo, color: innerArm }, { geo: foreGeo, color: innerArm },
    { geo: thighGeo, color: C.skin }, { geo: thighGeo, color: C.skin }, { geo: shinGeo, color: C.skin }, { geo: shinGeo, color: C.skin }];
  const skin = new Merge(skinParts, skinMat); root.add(skin.mesh);
  const nR = RH.parts.length, iL = nR, iFA = nR * 2, iThigh = iFA + 2, iShin = iThigh + 2;

  // --- fabric: bodice, sleeves, rolled cuffs (one draw call) + skirt cloth
  const torsoPts = [[0.136, 0.965], [0.139, 1.02], [0.146, 1.1], [0.158, 1.19], [0.166, 1.25], [0.163, 1.31], [0.158, 1.36], [0.142, 1.41], [0.1, 1.445], [0.06, 1.465], [0.001, 1.472]].map(([r, y]) => new THREE.Vector2(r, y));
  const torsoGeo = new THREE.LatheGeometry(torsoPts, quality >= 1 ? 28 : 20);
  { const p = torsoGeo.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i) * 0.72; x *= 1 + 0.14 * sstep(1.26, 1.4, y); if (z < 0) z -= 0.01 * Math.exp(-(((y - 1.245) / 0.065) ** 2)) * (Math.exp(-(((x - 0.072) / 0.055) ** 2)) + Math.exp(-(((x + 0.072) / 0.055) ** 2))); p.setXYZ(i, x, y, z + 0.012); } torsoGeo.computeVertexNormals(); }
  const waistCap = new THREE.CircleGeometry(1, 28); waistCap.rotateX(-Math.PI / 2); { const p = waistCap.attributes.position; for (let i = 0; i < p.count; i++) { const r2 = p.getX(i) ** 2 + p.getZ(i) ** 2; p.setY(i, 0.22 * (1 - r2)); } waistCap.computeVertexNormals(); } waistCap.scale(0.141, 1, 0.116); waistCap.translate(0, 0.975, 0.012);
  const sleeveGeo = taperCapsule(0.047, 0.04, 0.25, 12, 3), cuffGeo = new THREE.TorusGeometry(0.043, 0.011, 8, 16); cuffGeo.rotateX(Math.PI / 2);
  const fabric = new Merge([
    { geo: torsoGeo, uvRect: [0, 0.5, 1, 0.95] },
    { geo: sleeveGeo, uvRect: [0, 0.95, 0.5, 1] }, { geo: sleeveGeo, uvRect: [0.5, 0.95, 1, 1] },
    { geo: cuffGeo, uvRect: [0, 0.95, 0.5, 0.96] }, { geo: cuffGeo, uvRect: [0.5, 0.95, 1, 0.96] },
    { geo: waistCap, uvRect: [0.3, 0.36, 0.7, 0.45] },
  ], fabMat); root.add(fabric.mesh);
  const skirt = createSkirt(fabMat, quality); root.add(skirt.mesh);

  // --- misc: belt + buckle, fob watch, shoes, hair tie
  const beltGeo = new THREE.TorusGeometry(1, 0.012, 6, 32); beltGeo.rotateX(Math.PI / 2); beltGeo.scale(0.142, 1, 0.115); beltGeo.translate(0, 0.972, 0.012);
  const buckleGeo = roundedBox(0.052, 0.036, 0.012, 0.004, 2); buckleGeo.translate(0, 0.972, -0.106);
  const watchGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.006, 16); watchGeo.rotateX(Math.PI / 2); watchGeo.translate(-0.085, 1.3, -0.128);
  const shoeGeo = roundedBox(0.088, 0.07, 0.25, 0.032, 4); shoeGeo.translate(0, -0.02, -0.06);
  const shoeCol = (n, q, c) => c.copy(C.shoe).lerp(C.mud, sstep(-0.01, -0.045, q.y) * 0.85 + sstep(-0.1, -0.17, q.z) * 0.4);
  const tieGeo = new THREE.TorusGeometry(0.0255, 0.0035, 6, 18); tieGeo.rotateX(Math.PI / 2);
  const misc = new Merge([{ geo: beltGeo, color: C.belt }, { geo: buckleGeo, color: C.buckle }, { geo: watchGeo, color: C.watch },
    { geo: shoeGeo, color: shoeCol }, { geo: shoeGeo, color: shoeCol }, { geo: tieGeo, color: C.tie }], miscMat);
  root.add(misc.mesh);

  // --- phone
  const ph = createPhone(quality); root.add(ph.group);
  // phone frame expressed in the right hand's frame: phone X = hand -Y, phone Y = hand +X, phone Z (screen) = hand +Z
  const PHONE_IN_HAND = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1));
  PHONE_IN_HAND.premultiply(new THREE.Matrix4().makeRotationZ(-0.12)).setPosition(0.035, 0.05, 0.0205);
  const HAND_FROM_PHONE = PHONE_IN_HAND.clone().invert();
  // reading grip: hand slides right so the knuckles sit behind the phone and the fingers hook the left edge from the side, never over the glass
  const READ_IN_HAND = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)).setPosition(0.035, 0.093, 0.0205);
  const HAND_FROM_PHONE_READ = READ_IN_HAND.clone().invert();

  const leaves = createLeaves(scene, quality);

  // --- state
  const st = {
    raise: 0, raiseT: 0, torch: false, screenOn: true, buzz: 0, phase: 0, lastK: null, yaw: null, sweat: 0, salt: 0, wet: 0,
    lagYaw: 0, lagYawV: 0, lagPitch: 0, lagPitchV: 0, prevYaw: null, prevPitch: null, breath: 0, reach: 0, time: 0, w: 1, h: 1, dirtyAt: 0, pendingSample: false,
  };
  const V = () => new THREE.Vector3(), M4 = () => new THREE.Matrix4(), Q = () => new THREE.Quaternion();
  const camPos = V(), camQ = Q(), right = V(), fwd = V(), bodyM = M4(), tmpM = M4(), tmpM2 = M4(), tq = Q(), tq2 = Q(), tv = V(), tv2 = V(), tv3 = V(), one = new THREE.Vector3(1, 1, 1);
  const chestM = M4(), torsoM = M4(), phoneM = M4(), rHandM = M4(), lHandM = M4(), mirror = M4().makeScale(-1, 1, 1);
  const rawLow = { p: V(), q: Q() }, rawHigh = { p: V(), q: Q() };
  const sh = { R: V(), L: V() }, el = V(), caps = [[V(), V(), 0.085], [V(), V(), 0.085], [V(), V(), 0.064], [V(), V(), 0.064]];
  const feet = [V(), V()];

  function frameFromAxes(zAxis, upHint, out) { // quaternion with +Z = zAxis, +Y close to upHint
    const z = tv.copy(zAxis).normalize(), x = tv2.crossVectors(upHint, z).normalize(), y = tv3.crossVectors(z, x);
    tmpM.makeBasis(x, y, z); return out.setFromRotationMatrix(tmpM);
  }
  function ik(S, W, L1, L2, pole, outE) {
    const d = clamp(S.distanceTo(W), Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-3), n = tv.subVectors(W, S).normalize();
    const ca = (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), pr = L1 * ca, hh = Math.sqrt(Math.max(0, L1 * L1 - pr * pr));
    const pv = tv2.subVectors(pole, S); pv.addScaledVector(n, -pv.dot(n)).normalize();
    return outE.copy(S).addScaledVector(n, pr).addScaledVector(pv, hh);
  }
  function segment(m, A, B, baseLen) { // place a +Y geometry from A to B, stretching along Y
    const d = tv.subVectors(B, A), L = d.length(); d.multiplyScalar(1 / (L || 1));
    tq.setFromUnitVectors(tv2.set(0, 1, 0), d); m.compose(A, tq, tv3.set(1, L / baseLen, 1));
  }

  const body = {
    root, leaves,
    phone: {
      canvas: ph.canvas,
      markDirty() { ph.tex.needsUpdate = true; st.pendingSample = true; },
      setRaised(t) { st.raiseT = clamp(t, 0, 1); },
      setTorch(on) { st.torch = !!on; },
      setBeamClip(fn) { st.beamClip = fn; },               // v2 look pass: fn(x, z) -> true inside a wall
      setBeamHaze(k) { st.beamHaze = k; },                 // v2 look pass: 0..1, how much the beam shows in the air (the dark)
      buzz() { st.buzz = 1; },
      setScreenOn(on) { st.screenOn = !!on; },          // extra: dead battery
      setCracked(on) { ph.crack.visible = !!on; },       // extra: Night 4 crack
      get group() { return ph.group; },
      screenRect() {
        if (st.raise < 0.88) return null;
        const hw = (ph.W - 0.0055) / 2, hh = (ph.H - 0.0062) / 2; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          tv.set(sx * hw, sy * hh, ph.D / 2).applyMatrix4(ph.group.matrixWorld).project(camera);
          const W = st.w > 1 ? st.w : innerWidth, H = st.h > 1 ? st.h : innerHeight, px = (tv.x * 0.5 + 0.5) * W, py = (0.5 - tv.y * 0.5) * H; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
        }
        return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      },
    },
    get sweat() { return st.sweat; },
    resize(w, h) { st.w = w; st.h = h; },
    update(dt, s = {}) {
      dt = Math.min(dt, 0.1); st.time += dt;
      const speed = clamp(s.speed01 ?? 0, 0, 1), ex = clamp(s.exertion01 ?? speed, 0, 1), fear = clamp(s.fear01 ?? 0, 0, 1);
      camera.updateMatrixWorld(); camera.matrixWorld.decompose(camPos, camQ, tv);
      right.set(1, 0, 0).applyQuaternion(camQ); fwd.set(0, 0, -1).applyQuaternion(camQ);
      const headYaw = Math.atan2(-right.z, right.x), pitch = Math.asin(clamp(fwd.y, -1, 1));
      if (st.yaw === null) { st.yaw = headYaw; st.prevYaw = headYaw; st.prevPitch = pitch; }
      let dy = headYaw - st.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); st.yaw += dy * (1 - Math.exp(-(6 + speed * 10) * dt));
      if (Math.abs(dy) > 0.9) st.yaw = headYaw - Math.sign(dy) * 0.9;
      // body frame: feet under and a little behind the eyes
      if (st.floor === undefined) st.floor = camPos.y - 1.6; st.floor = s.floorY ?? damp(st.floor, camPos.y - 1.6, 1.5, dt); const floorY = st.floor;
      // looking down: the hips move ahead of the eyes and the chest tips back out of the way, so the skirt and hem fill the lower view
      const LD = sstep(-0.3, -0.8, pitch); st.ld = damp(st.ld ?? LD, LD, 6, dt);
      const back = 0.07 - 0.24 * st.ld, lean = 0.1;
      bodyM.makeRotationY(st.yaw).setPosition(camPos.x + Math.sin(st.yaw) * back, floorY, camPos.z + Math.cos(st.yaw) * back);
      chestM.makeRotationY(st.yaw).setPosition(camPos.x + Math.sin(st.yaw) * 0.07, floorY, camPos.z + Math.cos(st.yaw) * 0.07); // shoulders stay under the head

      // sweat: rises quickly, dries slowly, salt rims remember the peak
      const target = s.sweat01 ?? clamp(st.sweat + (ex * 0.06 + fear * 0.02 - 0.004) * dt, 0, 1);
      st.sweat = target > st.sweat ? damp(st.sweat, target, 1.2, dt) : damp(st.sweat, target, 0.02, dt);
      st.salt = Math.max(st.salt, st.sweat * 0.9); st.wet = damp(st.wet, clamp(s.wet01 ?? 0, 0, 1), 0.6, dt);
      U.uSweat.value = st.sweat; U.uSalt.value = st.salt; U.uWet.value = st.wet; U.uSkinSweat.value = clamp(st.sweat * 1.2 + ex * 0.3, 0, 1);
      leaves.setWet(Math.max(0.75, st.wet));

      // gait from the core's head-bob phase (footfall every PI; even = left)
      st.phase = s.bobPhase ?? (st.phase + dt * Math.PI * (speed < 0.03 ? 0 : 1.4 + speed * 2.4));
      const k = Math.floor(st.phase / Math.PI);
      const A = 0.5 * Math.pow(speed, 0.75), kneeA = 0.15 + 1.0 * speed, gph = st.phase;
      const legs = [[-0.088, gph], [0.088, gph + Math.PI]];
      legs.forEach(([x, p], i) => {
        const hip = A * Math.cos(p) + 0.02, knee = 0.06 + kneeA * Math.max(0, -Math.sin(p)) * sstep(0.02, 0.2, speed) + 0.05 * Math.max(0, Math.cos(p)) * speed;
        tmpM.makeTranslation(x, 0.9, 0.012).premultiply(bodyM).multiply(tmpM2.makeRotationX(hip)); skin.parts[iThigh + i].matrix.copy(tmpM);
        caps[i][0].set(0, 0.06, 0).applyMatrix4(tmpM); caps[i][1].set(0, -0.43, 0).applyMatrix4(tmpM);
        tmpM.multiply(tmpM2.makeTranslation(0, -0.43, 0)).multiply(tmpM2.makeRotationX(-knee)); skin.parts[iShin + i].matrix.copy(tmpM);
        caps[2 + i][0].set(0, 0, 0).applyMatrix4(tmpM); caps[2 + i][1].set(0, -0.25, 0).applyMatrix4(tmpM);
        tmpM.multiply(tmpM2.makeTranslation(0, -0.42, 0)).multiply(tmpM2.makeRotationX(knee - hip + 0.25 * speed * Math.max(0, Math.sin(p))));
        misc.parts[3 + i].matrix.copy(tmpM); feet[i].set(0, -0.05, -0.08).applyMatrix4(tmpM);
      });
      if (st.lastK !== null && k !== st.lastK && speed > 0.02) {
        const f = feet[((k % 2) + 2) % 2 === 0 ? 0 : 1];
        leaves.footstep(f.x, f.z, 0.55 + speed * 0.6, tv.set(-Math.sin(st.yaw), 0, -Math.cos(st.yaw)), speed);
        if (body.onStep) body.onStep({ foot: k % 2 === 0 ? 'L' : 'R', x: f.x, z: f.z, speed01: speed });
      }
      st.lastK = k;

      // breathing: faster and deeper with exertion and fear
      st.breath += dt * TAU * (0.22 + ex * 0.45 + fear * 0.2);
      const br = Math.sin(st.breath) * (0.4 + ex * 0.8 + fear * 0.3);
      tmpM.makeTranslation(0, 0.97, 0).multiply(tmpM2.makeRotationX(lean)); tmpM.multiply(tmpM2.makeTranslation(0, -0.97, 0)); torsoM.multiplyMatrices(chestM, tmpM); // arms hang from the full torso
      // looking down, the bodice is swapped for a flat waist panel so it stops hiding the skirt (the eye sits over the chest anyway)
      const showChest = st.ld < 0.5; fabric.parts[0].visible = showChest; fabric.parts[5].visible = !showChest; fabric.parts[5].matrix.copy(bodyM);
      tmpM2.makeScale(1 + br * 0.012, 1, 1 + br * 0.03); fabric.parts[0].matrix.multiplyMatrices(torsoM, tmpM2);
      for (let i = 0; i < 3; i++) misc.parts[i].matrix.copy(i === 2 ? torsoM : bodyM); misc.parts[2].visible = st.ld < 0.5;

      skirt.step(bodyM, caps, st.wet, dt);

      // camera-motion lag (hands trail the head) as a critically damped spring
      let yawV = headYaw - st.prevYaw; yawV = Math.atan2(Math.sin(yawV), Math.cos(yawV)) / Math.max(dt, 1e-3); const pitchV = (pitch - st.prevPitch) / Math.max(dt, 1e-3);
      st.prevYaw = headYaw; st.prevPitch = pitch;
      const spring = (x, v, tgt, w) => { const a = w * w * (tgt - x) - 2 * w * v; v += a * dt; return [x + v * dt, v]; };
      [st.lagYaw, st.lagYawV] = spring(st.lagYaw, st.lagYawV, clamp(-yawV * 0.045, -0.3, 0.3), 11);
      [st.lagPitch, st.lagPitchV] = spring(st.lagPitch, st.lagPitchV, clamp(-pitchV * 0.04, -0.25, 0.25), 11);
      st.raise = damp(st.raise, st.raiseT, 5, dt);
      const R = sstep(0, 1, st.raise);

      // --- phone pose: low (held at the belly, screen toward her, torch forward) and raised (in front of the eyes)
      // landscape has little vertical view: hold the lowered phone higher and centred so the hand and glow sit at the bottom centre
      const LS = sstep(1.0, 1.3, camera.aspect || 0.56);
      const lsAng = clamp(THREE.MathUtils.degToRad((camera.fov || 60) / 2 - 13) - pitch, 0.15, 0.9); const lsY = (camPos.y - floorY) - 0.45 * Math.tan(lsAng);
      // low: at the right hip, torch ahead. Looking down: in front of the belly, centred, screen up so its glow falls on the skirt
      tv.set(lerp(lerp(0.15, 0.03, LS), 0.08, st.ld), lerp(lerp(1.06, lsY, LS), 1.04, st.ld), lerp(lerp(-0.25, -0.38, LS), -0.13, st.ld)).applyMatrix4(bodyM); rawLow.p.copy(tv);
      tq2.setFromRotationMatrix(tmpM.extractRotation(bodyM));
      frameFromAxes(tv2.set(lerp(0.15, 0.05, st.ld), lerp(0.55, 2.2, st.ld), 1), new THREE.Vector3(0, lerp(1, 0.3, st.ld), lerp(-0.55, -1, st.ld)), rawLow.q); rawLow.q.premultiply(tq2);
      // raised: phone glass fills ~50% of view height in portrait, ~85% in landscape (the core draws large type)
      const asp = camera.aspect || 0.56, frac = asp > 1 ? 0.85 : 0.5, dist = ph.H / (frac * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov || 72) / 2));
      const hp = new THREE.Vector3(asp > 1 ? 0.004 : 0.006, -dist * 0.03, -dist);
      frameFromAxes(tv2.copy(hp).negate(), new THREE.Vector3(0, 1, 0), rawHigh.q); rawHigh.q.premultiply(camQ);
      rawHigh.p.copy(hp).applyQuaternion(camQ).add(camPos);
      const pp = tv.copy(rawLow.p).lerp(rawHigh.p, R); pp.y += Math.sin(Math.PI * R) * 0.03;
      const pq = tq.copy(rawLow.q).slerp(rawHigh.q, R);
      // walking sway, breathing, tremor, buzz, lag (in camera axes)
      const steady = 1 - 0.85 * sstep(0.85, 1, R); // reading: hold it still and upright so taps land
      const amp = speed * lerp(1.4, 0.55, R);
      const tr = (fear * 0.8 + ex * 0.4) * 0.0012, t = st.time;
      const off = tv2.set(
        Math.sin(gph) * 0.011 * amp + st.lagYaw * 0.06 + (Math.sin(t * 53) + Math.sin(t * 37.3)) * tr + Math.sin(t * 2.1) * 0.0015,
        -Math.abs(Math.cos(gph)) * 0.014 * amp + br * 0.003 + st.lagPitch * 0.05 + (Math.sin(t * 47.7) + Math.sin(t * 31.1)) * tr + Math.sin(t * 1.3) * 0.0012,
        Math.cos(gph * 2) * 0.004 * amp);
      st.buzz = Math.max(0, st.buzz - dt * 2.6);
      if (st.buzz > 0) { off.x += Math.sin(t * 260) * 0.0016 * st.buzz; off.y += Math.sin(t * 233) * 0.0011 * st.buzz; }
      off.multiplyScalar(steady); off.applyQuaternion(camQ); pp.add(off);
      tq2.setFromEuler(new THREE.Euler((st.lagPitch * 0.8 + Math.sin(gph * 2) * 0.03 * amp) * steady, st.lagYaw * 0.9 * steady, (-st.lagYaw * 0.4 + Math.sin(gph) * 0.05 * amp) * steady, 'YXZ'));
      tq2.premultiply(camQ); tq2.multiply(tmpQinv.copy(camQ).invert()); pq.premultiply(tq2);
      phoneM.compose(pp, pq, one); ph.group.matrixAutoUpdate = false; ph.group.matrix.copy(phoneM); ph.group.matrixWorld.copy(phoneM);
      ph.group.updateMatrixWorld(true);

      // --- right hand: grips the phone; thumb lifts and taps a little when reading
      const rd = sstep(0.6, 1, R); rHandM.multiplyMatrices(phoneM, rd > 0.5 ? HAND_FROM_PHONE_READ : HAND_FROM_PHONE);
      if (rd > 0 && rd < 1) { tmpM.multiplyMatrices(phoneM, HAND_FROM_PHONE).decompose(tv, tq, tv3); tmpM2.multiplyMatrices(phoneM, HAND_FROM_PHONE_READ).decompose(tv2, tq2, tv3); tv.lerp(tv2, rd); tq.slerp(tq2, rd); rHandM.compose(tv, tq, one); }
      const tap = 0;
      const gp = blendPose(POSES.grip, POSES.read, sstep(0.6, 1, R)); gp.t[1][2] += tap * 0.25; gp.t[2][2] += tap * 0.35;
      const rl = RH.pose(gp); for (let i = 0; i < nR; i++) skin.parts[i].matrix.multiplyMatrices(rHandM, rl[i]);
      misc.parts[5].matrix.copy(rHandM).multiply(tmpM.makeTranslation(0, -0.018, 0)).multiply(tmpM2.makeScale(1.12, 1, 0.8));

      // --- left hand: swings at her side; reaches out ahead in the dark when afraid
      st.reach = damp(st.reach, clamp(s.reach01 ?? (fear > 0.6 ? (fear - 0.6) * 2.5 : 0), 0, 1) * (1 - R * 0.7), 3, dt);
      const swing = Math.cos(gph) * Math.min(1, speed * 1.6);
      const lowP = tv.set(-0.215, 0.88 + Math.abs(swing) * 0.02, 0.0 - swing * 0.16).applyMatrix4(bodyM).clone();
      const lowQ = frameFromAxes(tv2.set(1, 0, 0.1 + swing * 0.2), new THREE.Vector3(0, -1, -0.15 - swing * 0.6), Q());
      lowQ.premultiply(tq2.setFromRotationMatrix(tmpM.extractRotation(bodyM)));
      // frameFromAxes builds a right-handed frame: Z=palm, Y=fingers. Mirror X afterwards for the left hand.
      const rp = tv.set(-0.105 + Math.sin(t * 0.8) * 0.01, -0.13 + Math.sin(t * 0.6) * 0.008, -0.33).applyQuaternion(camQ).add(camPos).clone();
      const rq = frameFromAxes(tv2.set(0.15, -0.25, -1), new THREE.Vector3(0.2, 1, -0.4), Q()); rq.premultiply(camQ);
      const lr = sstep(0, 1, st.reach);
      const lp = lowP.lerp(rp, lr), lq = lowQ.slerp(rq, lr);
      const tre = fear * 0.004 * lr; lp.x += Math.sin(t * 41) * tre; lp.y += Math.sin(t * 29) * tre;
      lHandM.compose(lp, lq, one).multiply(mirror);
      const ll = LH.pose(blendPose(POSES.relax, POSES.reach, lr)); for (let i = 0; i < nR; i++) skin.parts[iL + i].matrix.multiplyMatrices(lHandM, ll[i]);

      // --- arms: shoulder -> IK elbow -> wrist; sleeves rolled to just below the elbow
      sh.R.set(0.19, 1.385, 0.03).applyMatrix4(torsoM); sh.L.set(-0.19, 1.385, 0.03).applyMatrix4(torsoM);
      [[sh.R, rHandM, 0.34, 1], [sh.L, lHandM, -0.34, 2]].forEach(([S, HM, px, si]) => {
        const W = V().setFromMatrixPosition(HM); const pole = V().set(px, 0.85, 0.35).applyMatrix4(bodyM);
        ik(S, W, 0.285, 0.255, pole, el);
        segment(fabric.parts[si].matrix, S, el, 0.25);
        const E2 = V().copy(el).lerp(W, 0.12); segment(fabric.parts[si + 2].matrix, E2, W, 1); fabric.parts[si + 2].matrix.scale(tv3.set(1, 1 / Math.max(1e-3, E2.distanceTo(W)), 1));
        segment(skin.parts[iFA + si - 1].matrix, V().copy(el).lerp(S, 0.05), W, 0.25);
      });

      // --- phone light: screen glow tints her fingers, torch from the back
      if (st.pendingSample && st.time - st.dirtyAt > 0.2) { ph.resample(); st.dirtyAt = st.time; st.pendingSample = false; }
      const scr = st.screenOn ? 1 : 0;
      ph.screenMat.color.setScalar(scr ? 1 : 0.015);
      ph.glow.color.copy(ph.avg).lerp(new THREE.Color(0.55, 0.7, 1), 0.35);
      ph.glow.intensity = scr * (0.04 + ph.lum * 0.32) * (1 + 2.5 * st.ld * (1 - R)) * (1 + 0.04 * Math.sin(t * 9));
      ph.torch.intensity = st.torch ? 14 * (1 - 0.06 * Math.max(0, Math.sin(t * 13.7) * Math.sin(t * 3.1))) : 0;
      ph.led.material.color.setHex(st.torch ? 0xffffff : 0x2a2a2a);
      // v2 look pass: the beam haze follows the torch; stop it at the floor and at the first wall along its axis
      ph.beam.visible = st.torch;
      if (st.torch) {
        const bu = ph.beam.material.uniforms; bu.uI.value = ph.torch.intensity / 14 * (st.beamHaze ?? 1); bu.uFloor.value = floorY + 0.01;
        let stop = BEAM.len;
        if (st.beamClip) { ph.beam.updateWorldMatrix(true, false); const e = ph.beam.matrixWorld.elements, ax = e[12], az = e[14]; let dx = -e[8], dz = -e[10]; const hl = Math.hypot(dx, dz);
          if (hl > 0.2) { dx /= hl; dz /= hl;
            // fine steps first: the wall test only sees points within 5 cm of a wall line, and pressed against a wall the
            // plaster is under 20 cm from the lens (the old first test at 30 cm let the haze draw through it, over the phone)
            for (let d = 0.02; d < BEAM.len; d += d < 0.8 ? 0.04 : 0.35) if (st.beamClip(ax + dx * d, az + dz * d)) { stop = d / hl; break; } } }
        bu.uStop.value = stop;
      }

      skin.update(); fabric.update(); misc.update();
      leaves.update(dt, { x: camPos.x, z: camPos.z, floorY });
    },
    dispose() {
      scene.remove(root); leaves.dispose();
      root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
      maps.fabT.dispose(); maps.stT.dispose();
    },
  };
  const tmpQinv = new THREE.Quaternion();
  body._dbg = { skin, nR, RH, phoneM };
  return body;
}
