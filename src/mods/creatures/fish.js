// The Fish: vast, pale, patient. Scales like overlapping pages of ruled paper (the notes nobody read), soft pink human lips,
// an open mouth whose throat goes on forever with tiny ward lights far down it, huge wet human eyes that weep dark wine,
// drip tubing hanging from its chin, and what is left of Mr. Hale's face set into its brow between the eyes.
// One body mesh (shader-animated swim, breathing gills, jaw, tattered fins) + two eye meshes (canvas textures, so the
// game can paint the futures into them) + two lids.
import * as THREE from 'three';
import { TAU, clamp, lerp, sstep, damp, gauss, mulberry, vnoise3, partFrom, smoothSeams, mergeParts, ringSurface, limbGeo, GLSL_NOISE } from './common.js';
import { attachLod } from './lod.js';

// body meridian: z, half-width, half-height, centre y. Runs tail -> snout -> over the lips -> back down the throat.
const PROF = [
  [-4.1, 0.02, 0.05, 0.1], [-3.75, 0.09, 0.24, 0.12], [-3.3, 0.18, 0.42, 0.15], [-2.5, 0.46, 0.92, 0.25], [-1.5, 0.76, 1.36, 0.3],
  [-0.4, 0.96, 1.6, 0.3], [0.7, 1.03, 1.62, 0.2], [1.7, 1.0, 1.46, 0.06], [2.6, 0.93, 1.18, -0.08], [3.15, 0.84, 0.98, -0.22], [3.5, 0.7, 0.76, -0.38],
  [3.72, 0.5, 0.5, -0.52], [3.88, 0.46, 0.42, -0.58],  // lips swell
  [3.95, 0.4, 0.34, -0.6], [3.88, 0.32, 0.27, -0.6],  // over the lip
  [3.6, 0.3, 0.26, -0.58], [2.6, 0.38, 0.36, -0.45], [1.2, 0.45, 0.45, -0.3], [-0.2, 0.3, 0.3, -0.2], [-0.7, 0.05, 0.05, -0.2]];
const S_LIP0 = 11 / (PROF.length - 1), S_LIP1 = 15 / (PROF.length - 1);
function outerAt(z) { let lo = 0, hi = S_LIP0; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (profAt(m)[0] < z) lo = m; else hi = m; } return profAt(lo); }
function profAt(s) { const f = s * (PROF.length - 1), i = Math.min(PROF.length - 2, Math.floor(f)), t = f - i, a = PROF[i], b = PROF[i + 1], u = t * t * (3 - 2 * t); return [lerp(a[0], b[0], t), lerp(a[1], b[1], u), lerp(a[2], b[2], u), lerp(a[3], b[3], u)]; }

const EYE = { x: 0.44, y: 0.12, z: 3.33, r: 0.22 };

function haleFace(scale) { // a smaller, smoothed version of Hale's head-front, eyes shut, for the brow
  const g = new THREE.SphereGeometry(1, 36, 28, 0, TAU, 0, Math.PI);
  const p = g.attributes.position, n = new THREE.Vector3(), shade = [];
  for (let i = 0; i < p.count; i++) {
    n.fromBufferAttribute(p, i).normalize(); const ax = Math.abs(n.x), { x, y, z } = n; let r = 1;
    r += 0.07 * gauss((y - 0.33) ** 2, 0.11) * sstep(0.35, 0.85, z);
    r -= 0.13 * gauss((ax - 0.36) ** 2 + (y - 0.14) ** 2, 0.14) * sstep(0.4, 0.9, z);
    { const t = clamp((0.24 - y) / 0.52, 0, 1), on = sstep(0.26, 0.2, y) * sstep(-0.36, -0.26, y); r += on * (0.06 + 0.24 * t * t) * gauss(x * x, 0.05 + 0.07 * t) * sstep(0.6, 0.95, z); }
    r -= 0.1 * gauss((ax - 0.5) ** 2 + (y + 0.38) ** 2, 0.17) * sstep(0.1, 0.7, z);
    r -= 0.04 * gauss((y + 0.5) ** 2, 0.03) * gauss(x * x, 0.3) * sstep(0.6, 0.92, z);
    r += 0.06 * gauss(x * x + (y + 0.8) ** 2, 0.17) * sstep(0.3, 0.8, z);
    let X = x * r * 0.8, Y = y * r * 1.2, Z = z * r * 0.75; if (Y < 0) X *= 1 - 0.24 * -y;
    // closed lids: a crease across each socket
    Z -= 0.03 * gauss((ax - 0.36) ** 2 * 4 + (y - 0.12) ** 2 * 60, 1) * sstep(0.4, 0.9, z);
    p.setXYZ(i, X * scale, Y * scale, Z * scale);
    const sock = gauss((ax - 0.36) ** 2 + (y - 0.13) ** 2, 0.15) * sstep(0.4, 0.9, z), crease = gauss((ax - 0.36) ** 2 * 3 + (y - 0.1) ** 2 * 80, 1) * sstep(0.5, 0.9, z), mouth = gauss((y + 0.5) ** 2, 0.02) * gauss(x * x, 0.12) * sstep(0.7, 0.95, z);
    shade.push(Math.max(sock * 0.55, crease * 0.9, mouth * 0.95));
  }
  g.computeVertexNormals(); smoothSeams(g); g.userData.shade = shade; return g;
}

function fishMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aMask; attribute vec4 aMask2; varying vec4 vMask; varying vec4 vMask2; varying vec3 vLocal; varying vec2 vUv2;
        uniform float uTime, uSwim, uMouth, uBreath, uJacket, uTalk;
        vec3 swim(vec3 p){ float k = clamp((3.2 - p.z) / 7.2, 0.0, 1.0); p.x += sin(p.z * 0.75 - uTime * 0.9) * k * k * 0.55 * uSwim; return p; }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        if (aMask.y > 0.0) { float a0 = uMouth * 0.42 * aMask.y; float c0 = cos(a0), s0 = sin(a0); objectNormal = vec3(objectNormal.x, objectNormal.y * c0 - objectNormal.z * s0, objectNormal.y * s0 + objectNormal.z * c0); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vMask = aMask; vMask2 = aMask2; vLocal = position; vUv2 = uv;
        float part = aMask.x;   // 0 body, 1 lip, 2 throat, 3 fin, 4 tube, 5 face, 6 socket, 7 jacket
        // jaw: the lower half of the mouth hinges down around a point behind the lips
        float jw = aMask.y;
        if (jw > 0.0) { vec3 h = vec3(0.0, -0.32, 2.7); vec3 d = transformed - h; float a = uMouth * 0.42 * jw; float c = cos(a), s = sin(a);
          transformed = h + vec3(d.x, d.y * c - d.z * s, d.y * s + d.z * c); }
        // gills breathe
        transformed += objectNormal * aMask.z * (0.02 + 0.05 * (0.5 + 0.5 * sin(uTime * 0.9))) * uBreath;
        // fins ripple, tubes sway
        if (part > 2.5 && part < 3.5) transformed += aMask2.xyz * aMask.w * sin(uTime * 1.3 - aMask.w * 3.0 + position.z * 1.4) * 0.16;
        if (part > 3.5 && part < 4.5) { transformed.x += sin(uTime * 0.8 + position.x * 3.0) * aMask.w * aMask.w * 0.35; transformed.z += cos(uTime * 0.6 + position.x * 2.0) * aMask.w * aMask.w * 0.25; }
        if (part > 4.5 && part < 5.5) transformed += objectNormal * uTalk * 0.02 * smoothstep(0.0, -0.4, position.y - 0.62) * (0.5 + 0.5 * sin(uTime * 13.0));
        if (part > 6.5 && part < 7.5 && uJacket < 0.5) transformed = vec3(0.0, -9999.0, 0.0);
        transformed = swim(transformed);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vMask; varying vec4 vMask2; varying vec3 vLocal; varying vec2 vUv2;
        uniform float uTime, uMurk, uLights, uWine, uEyesCut;
        uniform vec3 uMurkCol;
        ${GLSL_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float part = vMask.x; float gloss = 0.0; float emit = 0.0;
        if (part < 0.5) {
          // scales: overlapping pages. Each is a rounded scallop with ruled lines, a margin, sometimes faded writing.
          vec2 g = vec2(vUv2.x * 64.0, vUv2.y * 34.0);
          float best = -1e9, bd = 1.0, rnd = 0.0; vec2 bc = vec2(0.0);
          for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
            vec2 cell = floor(g) + vec2(float(dx), float(dy));
            vec2 c = cell + vec2(0.5 + mod(cell.y, 2.0) * 0.5, 0.5) + (vec2(cr_h3(vec3(cell, 1.0)), cr_h3(vec3(cell, 2.0))) - 0.5) * 0.25;
            float d = length((g - c) * vec2(1.0, 0.9));
            if (d < 0.8 && c.x > best) { best = c.x; bd = d; rnd = cr_h3(vec3(cell, 3.0)); bc = c; }
          }
          vec2 f = g - bc;
          float rim = smoothstep(0.6, 0.8, bd) * step(f.x, 0.0);
          float lift = smoothstep(0.5, 0.75, bd) * step(f.x, 0.0) * step(0.75, rnd);
          float ruled = smoothstep(0.1, 0.0, abs(fract(f.y * 4.0) - 0.5) - 0.42) * step(bd, 0.6) * 0.6;
          float margin = smoothstep(0.03, 0.0, abs(f.x + 0.35)) * step(0.6, rnd) * step(bd, 0.75);
          float writing = step(0.9, rnd) * smoothstep(0.55, 0.8, cr_n3(vec3(g * vec2(18.0, 34.0), 1.0))) * step(fract(f.y * 4.0), 0.4) * step(bd, 0.55) * step(f.x, 0.1);
          vec3 paper = mix(vec3(0.8, 0.78, 0.71), vec3(0.64, 0.64, 0.58), rnd);
          paper *= 0.9 + 0.1 * smoothstep(0.8, 0.0, bd);
          paper = mix(paper, vec3(0.44, 0.5, 0.56), ruled * 0.18);
          paper = mix(paper, vec3(0.6, 0.25, 0.22), margin * 0.5);
          paper = mix(paper, vec3(0.22, 0.24, 0.3), writing * 0.35);
          paper *= 1.0 - rim * 0.35; paper += lift * 0.1;
          // dark back, pale belly; water stains
          float back = smoothstep(-0.2, 1.0, vLocal.y);
          paper = mix(paper, paper * vec3(0.34, 0.36, 0.38), back * 0.85);
          paper *= 0.82 + 0.3 * cr_fbm(vLocal * 1.7);
          diffuseColor.rgb = paper; gloss = 0.45;
          // gill slits
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.05, 0.06), vMask.z * smoothstep(0.55, 0.75, fract(vLocal.z * 7.0)));
          // dark wine weeping from the eyes, running down and back
          float side = sign(vLocal.x); float ax = abs(vLocal.x);
          float front = smoothstep(2.7, 3.1, vLocal.z);
          for (int k = 0; k < 4; k++) {
            float fk = float(k);
            float dn = ${(EYE.y - EYE.r * 0.75).toFixed(3)} - vLocal.y;
            float cx = ${EYE.x.toFixed(2)} + (fk - 1.5) * 0.055 + dn * (0.05 + fk * 0.04) + sin(dn * 6.0 + fk * 2.0) * 0.025;
            float w = smoothstep(0.022 + 0.006 * fk, 0.0, abs(ax - cx)) * smoothstep(-0.02, 0.05, dn) * smoothstep(1.3 - fk * 0.2, 0.1, dn) * front;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.015, 0.03), w * uWine * 0.9);
          }
        } else if (part < 1.5) {           // lips: soft, pink, human
          float ang = atan(vLocal.y + 0.56, vLocal.x); diffuseColor.rgb *= (0.8 + 0.25 * cr_fbm(vLocal * 30.0)) * (0.82 + 0.18 * smoothstep(-0.3, 0.6, sin(ang * 70.0 + cr_n3(vLocal * 20.0) * 4.0))); gloss = 0.55;
        } else if (part < 2.5) {           // throat: wet dark red, going on forever, with ward lights far down it
          float depth = clamp((3.9 - vLocal.z) / 4.0, 0.0, 1.0);
          diffuseColor.rgb *= (1.0 - depth * 0.92) * (0.8 + 0.4 * cr_fbm(vLocal * 6.0));
          vec2 g = vec2(vUv2.x * 90.0, vUv2.y * 40.0); vec2 f = fract(g) - 0.5; float r = cr_h3(vec3(floor(g), 7.0));
          float lamp = step(0.93, r) * smoothstep(0.18, 0.0, length(f)) * smoothstep(0.25, 0.7, depth);
          emit = lamp * uLights; gloss = 0.8;
        } else if (part < 3.5) {           // fins: torn, wet paper with rays
          float ray = smoothstep(0.08, 0.0, abs(fract(vMask.w * 0.0 + vUv2.x * 22.0) - 0.5) - 0.4);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45, ray);
          float hole = cr_fbm(vec3(vUv2 * vec2(9.0, 5.0), 2.0));
          if (hole < 0.33 * smoothstep(0.2, 1.0, vMask.w) + 0.08 * vMask.w || vMask.w > 0.8 + 0.25 * cr_n3(vec3(vUv2.x * 30.0, 0.0, 1.0))) discard;
          gloss = 0.35;
        } else if (part < 4.5) { gloss = 0.85; }  // drip tubing
        else if (part < 5.5) {           // Hale's face, grown into the brow
          diffuseColor.rgb *= 0.85 + 0.3 * cr_fbm(vLocal * 9.0); gloss = 0.5;
        } else if (part < 6.5) {           // empty socket
          float cut = uEyesCut; diffuseColor.rgb = mix(vec3(0.03, 0.01, 0.01), vec3(0.28, 0.02, 0.03), cr_fbm(vLocal * 12.0) * 0.6); gloss = 0.9;
        }
        float murk = uMurk;
        diffuseColor.rgb = mix(diffuseColor.rgb, uMurkCol, murk * 0.85);
        diffuseColor.a *= 1.0 - murk * 0.55;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.12, gloss);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.82, 0.55) * emit * 2.0;`);
  };
  m.customProgramCacheKey = () => 'lullaby-fish-v1';
  return m;
}

// the eye: a painted canvas (sclera, veins, a human iris, a big pupil). Foresight images get painted into the pupil.
export function paintEye(ctx, S, seed, { cloud = 0, futures = null, flash = 0 } = {}) {
  const r = mulberry(seed); ctx.save(); ctx.clearRect(0, 0, S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.1, S / 2, S / 2, S * 0.5); g.addColorStop(0, '#d9ceb0'); g.addColorStop(0.6, '#bfa685'); g.addColorStop(1, '#7a3a34');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = 'rgba(140,30,30,0.55)'; ctx.lineCap = 'round';
  for (let k = 0; k < 70; k++) { let a = r() * TAU, rad = S * 0.5; ctx.lineWidth = 0.5 + r() * 2.2; ctx.beginPath(); ctx.moveTo(S / 2 + Math.cos(a) * rad, S / 2 + Math.sin(a) * rad);
    for (let j = 0; j < 8; j++) { rad -= S * 0.025 + r() * S * 0.01; a += (r() - 0.5) * 0.3; ctx.lineTo(S / 2 + Math.cos(a) * rad, S / 2 + Math.sin(a) * rad); if (rad < S * 0.24) break; } ctx.stroke(); }
  const IR = S * 0.21; const ig = ctx.createRadialGradient(S / 2, S / 2, IR * 0.3, S / 2, S / 2, IR);
  ig.addColorStop(0, '#5b5a3a'); ig.addColorStop(0.55, '#6f7556'); ig.addColorStop(0.9, '#3c3d2a'); ig.addColorStop(1, '#141410');
  ctx.fillStyle = ig; ctx.beginPath(); ctx.arc(S / 2, S / 2, IR, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(20,18,10,0.45)'; for (let k = 0; k < 90; k++) { const a = r() * TAU; ctx.lineWidth = 0.6 + r(); ctx.beginPath(); ctx.moveTo(S / 2 + Math.cos(a) * IR * 0.45, S / 2 + Math.sin(a) * IR * 0.45); ctx.lineTo(S / 2 + Math.cos(a + 0.05) * IR * 0.98, S / 2 + Math.sin(a + 0.05) * IR * 0.98); ctx.stroke(); }
  const PR = IR * 0.52; ctx.fillStyle = '#030303'; ctx.beginPath(); ctx.arc(S / 2, S / 2, PR, 0, TAU); ctx.fill();
  if (futures) { ctx.save(); ctx.beginPath(); ctx.arc(S / 2, S / 2, IR * 0.95, 0, TAU); ctx.clip(); ctx.globalAlpha = flash; futures(ctx, S / 2 - IR, S / 2 - IR, IR * 2); ctx.restore(); }
  if (cloud > 0) { const c = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.5); c.addColorStop(0, `rgba(235,235,228,${0.95 * cloud})`); c.addColorStop(1, `rgba(200,200,190,${0.7 * cloud})`); ctx.fillStyle = c; ctx.fillRect(0, 0, S, S); }
  // wet highlight
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.ellipse(S * 0.42, S * 0.4, S * 0.045, S * 0.03, -0.5, 0, TAU); ctx.fill();
  ctx.restore();
}

// four futures (story bible, FOUND ending): the inquiry room, her name in the paper, struck off, the courtroom
export const FUTURES = [
  (c, x, y, s) => { c.fillStyle = '#d9cfb4'; c.fillRect(x, y, s, s); c.fillStyle = '#2a2620'; c.fillRect(x, y + s * 0.62, s, s * 0.08); for (let k = 0; k < 5; k++) { const px = x + s * (0.12 + k * 0.18); c.beginPath(); c.arc(px, y + s * 0.42, s * 0.055, 0, TAU); c.fill(); c.fillRect(px - s * 0.06, y + s * 0.47, s * 0.12, s * 0.16); } c.fillStyle = 'rgba(255,240,200,0.6)'; c.beginPath(); c.arc(x + s * 0.5, y + s * 0.12, s * 0.06, 0, TAU); c.fill(); },
  (c, x, y, s) => { c.fillStyle = '#e4ded0'; c.fillRect(x, y, s, s); c.fillStyle = '#1b1b1b'; c.font = `bold ${s * 0.11}px Georgia, serif`; c.textAlign = 'center'; c.fillText('NIGHT NURSE', x + s / 2, y + s * 0.34); c.fillText('NAMED', x + s / 2, y + s * 0.47); for (let k = 0; k < 6; k++) c.fillRect(x + s * 0.1, y + s * (0.58 + k * 0.06), s * (0.8 - (k % 3) * 0.12), s * 0.02); },
  (c, x, y, s) => { c.fillStyle = '#efeadf'; c.fillRect(x, y, s, s); c.fillStyle = '#333'; for (let k = 0; k < 9; k++) c.fillRect(x + s * 0.12, y + s * (0.18 + k * 0.07), s * 0.76, s * 0.015); c.save(); c.translate(x + s / 2, y + s / 2); c.rotate(-0.35); c.strokeStyle = '#b01e1e'; c.lineWidth = s * 0.03; c.strokeRect(-s * 0.36, -s * 0.11, s * 0.72, s * 0.22); c.fillStyle = '#b01e1e'; c.font = `bold ${s * 0.1}px sans-serif`; c.textAlign = 'center'; c.fillText('STRUCK OFF', 0, s * 0.035); c.restore(); },
  (c, x, y, s) => { c.fillStyle = '#8b7a5c'; c.fillRect(x, y, s, s); c.fillStyle = '#1a140e'; c.fillRect(x + s * 0.3, y + s * 0.25, s * 0.16, s * 0.6); c.beginPath(); c.arc(x + s * 0.38, y + s * 0.2, s * 0.07, 0, TAU); c.fill(); c.lineWidth = s * 0.05; c.strokeStyle = '#1a140e'; c.beginPath(); c.moveTo(x + s * 0.44, y + s * 0.35); c.lineTo(x + s * 0.85, y + s * 0.3); c.stroke(); c.fillRect(x, y + s * 0.8, s, s * 0.2); },
];

export function createFish(scene, { quality = 1, forward = '+z', length = 8.1 } = {}) {
  const q = quality >= 0.8 ? 1 : 0.65, R = n => Math.max(8, Math.round(n * q));
  const U = { uTime: { value: 0 }, uSwim: { value: 1 }, uMouth: { value: 0.6 }, uBreath: { value: 1 }, uJacket: { value: 0 }, uTalk: { value: 0 }, uMurk: { value: 0 }, uLights: { value: 1 }, uWine: { value: 1 }, uEyesCut: { value: 0 },
    uMurkCol: { value: new THREE.Color(0x0b1714) } };
  const parts = [], rnd = mulberry(3);
  const add = (geo, o) => { parts.push(partFrom(geo, o)); };
  const lipCol = new THREE.Color(0xa87c78), throatCol = new THREE.Color(0x4a1216), skinCol = new THREE.Color(0xcfc9b8);

  // ---------------- body: one surface, tail -> lips -> throat
  {
    const g = ringSurface(R(150), R(64), (s, v) => {
      const [z, w, h, cy] = profAt(s), a = v * TAU - Math.PI / 2; let x = Math.cos(a) * w, y = Math.sin(a) * h;
      // flat belly, keel on the back
      if (y < 0) y *= 0.88; y += cy;
      // ragged, lumpy: old and waterlogged
      const bump = 1 + 0.035 * (vnoise3(x * 2.2, y * 2.2, z * 1.4) - 0.5) * (s < S_LIP0 ? 1 : 0);
      // eye sockets: deep hollows where the eyes sit
      let X = x * bump, Y = y * bump, Z = z;
      for (const sx of [1, -1]) { const d2 = (X - sx * EYE.x) ** 2 + (Y - EYE.y) ** 2 + (Z - EYE.z) ** 2; const k = gauss(d2, 0.07) * (s < S_LIP0 ? 1 : 0); Z -= k * 0.16; }
      // brow ridge over the eyes and Hale's face
      if (s < S_LIP0) { Z += 0.08 * gauss((Y - 0.32) ** 2, 0.02) * gauss(X * X, 0.5) * sstep(2.8, 3.3, z); }
      // the lower lip sags open
      if (s >= S_LIP0 - 0.02) { const low = sstep(0.0, -0.8, Math.sin(a)); Y -= 0.1 * low * sstep(S_LIP0 - 0.02, S_LIP0 + 0.06, s); Z += 0.06 * low * sstep(S_LIP0, S_LIP0 + 0.08, s) * (s < S_LIP1 + 0.02 ? 1 : 0); }
      return [X, Y, Z];
    });
    const uv = g.attributes.uv;
    add(g, {
      color: 0xffffff,
      colorFn: (v, c, n, i) => { const s = uv.getX(i); if (s >= S_LIP0 - 0.01 && s <= S_LIP1) c.copy(lipCol); else if (s > S_LIP1) c.copy(throatCol); else c.copy(skinCol); },
      maskFn: (v, n, i) => {
        const s = uv.getX(i), vv = uv.getY(i);
        const part = s >= S_LIP0 - 0.01 && s <= S_LIP1 + 0.01 ? 1 : s > S_LIP1 ? 2 : 0;
        // jaw: lower half, front of the head (and the lower throat near the mouth)
        const lower = sstep(-0.05, -0.2, Math.sin(vv * TAU - Math.PI / 2));
        const jaw = lower * sstep(2.2, 3.0, v.z) * (part === 2 ? sstep(2.0, 3.0, v.z) : 1);
        const gill = part === 0 ? sstep(0.4, 0.7, Math.abs(v.x)) * gauss((v.z - 2.35) ** 2, 0.2) * sstep(-0.7, -0.2, v.y) * sstep(0.7, 0.3, v.y) : 0;
        return [part, jaw, gill, 0];
      },
    });
  }
  // ---------------- fins (aMask2.xyz = ripple direction, aMask.w = distance from the base)
  const fin = (base0, base1, dir, len, { n = 24, m = 10, profile = t => Math.sin(Math.PI * t), wave = [1, 0, 0] } = {}) => {
    const pos = [], uv = [], idx = [], dirs = [], dist = [];
    const A = new THREE.Vector3(...base0), Bb = new THREE.Vector3(...base1), D = new THREE.Vector3(...dir).normalize();
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const t = i / n, u = j / m; const p = A.clone().lerp(Bb, t).addScaledVector(D, u * len * profile(t)); p.y += (rnd() - 0.5) * 0.02; pos.push(p.x, p.y, p.z); uv.push(t, u); dirs.push(...wave); dist.push(u); }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    add(g, { color: 0xb9b6a8, colorFn: (v, c) => c.multiplyScalar(0.85 + 0.2 * rnd()), maskFn: (v, nn, i) => [3, 0, 0, dist[i]], mask2Fn: (v, nn, i) => [dirs[i * 3], dirs[i * 3 + 1], dirs[i * 3 + 2], 0] });
  };
  fin([0, 1.38, -0.6], [0, 0.9, -2.7], [0, 1, -0.35], 1.3, { profile: t => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.7)), 0.8) });            // dorsal
  fin([0, 0.15, -3.55], [0, -0.05, -3.55], [0, 0, -1], 1.8, { n: 30, m: 14, profile: () => 1, wave: [1, 0, 0] });                            // caudal: replaced below
  parts.pop();
  { // caudal fin: a big torn fan
    const pos = [], uv = [], idx = [], dist = [], n = 30, m = 14;
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const t = i / n, u = j / m, a = (t - 0.5) * 1.9; const L = 1.9 * (0.75 + 0.35 * Math.abs(t - 0.5) * 2); pos.push(0, 0.04 + Math.sin(a) * L * u, -3.6 - Math.cos(a) * L * u * 0.85); uv.push(t, u); dist.push(u); }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    add(g, { color: 0xa9a698, maskFn: (v, nn, i) => [3, 0, 0, dist[i]], mask2Fn: () => [1, 0, 0, 0] });
  }
  for (const s of [1, -1]) {
    fin([s * 0.92, -0.45, 2.1], [s * 0.88, -0.65, 1.55], [s * 0.5, -1, -0.5], 1.6, { wave: [s * 0.3, 0, 1] });                                  // pectorals hang like ward curtains
    fin([s * 0.45, -1.15, -0.4], [s * 0.35, -1.0, -1.0], [s * 0.3, -1, -0.4], 0.9, { wave: [s, 0, 0] });                                       // pelvic
  }
  fin([0, -0.95, -1.8], [0, -0.6, -2.8], [0, -1, -0.3], 0.9, { wave: [1, 0, 0] });                                                             // anal
  // ---------------- drip tubing from the chin (aMask.w = distance down the tube)
  for (let k = 0; k < 7; k++) {
    const x0 = (k - 3) * 0.13, y0 = -1.02 + Math.abs(k - 3) * 0.03, z0 = 3.55 - Math.abs(k - 3) * 0.1, L = 2.2 + rnd() * 1.8;
    const pts = []; for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(new THREE.Vector3(x0 + Math.sin(t * 3 + k) * 0.08, y0 - t * L, z0 - t * t * 0.6)); }
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), R(30), 0.008, 5, false);
    add(g, { color: 0xd6dcd8, maskFn: (v) => [4, 0, 0, clamp((y0 - v.y) / L, 0, 1)] });
    // a drip chamber partway down, with a dark wine fluid
    if (k % 3 !== 1) continue; const ch = new THREE.CylinderGeometry(0.03, 0.026, 0.13, 8); const cp = pts[7]; ch.translate(cp.x, cp.y, cp.z);
    add(ch, { color: 0xe6ece9, colorFn: (v, c) => { if (v.y < cp.y - 0.02) c.set(0x3a0610); }, maskFn: (v) => [4, 0, 0, clamp((y0 - v.y) / L, 0, 1)] });
  }
  // ---------------- lids around the eyes (fleshy rings), and the sockets behind them
  for (const s of [1, -1]) {
    const lid = new THREE.TorusGeometry(EYE.r * 1.0, 0.05, 10, R(28)); { const p = lid.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0) { p.setY(i, y * 0.72 + 0.02); p.setZ(i, p.getZ(i) + 0.03); } else p.setY(i, y * 1.08 - 0.01); } lid.computeVertexNormals(); }
    lid.rotateY(s * 0.3); lid.translate(s * EYE.x, EYE.y, EYE.z + 0.02);
    add(lid, { color: 0xb3a596, colorFn: (v, c) => { if (v.y < EYE.y - EYE.r * 0.6) c.set(0x8a3a3a); else c.lerp(new THREE.Color(0x7a6a5a), 0.3); }, maskFn: () => [1, 0, 0, 0] });
    const heavy = new THREE.SphereGeometry(EYE.r * 1.07, 20, 10, 0, TAU, 0, Math.PI * 0.3); heavy.rotateX(0.18); heavy.rotateY(s * 0.3); heavy.translate(s * EYE.x, EYE.y + 0.01, EYE.z - 0.01);
    add(heavy, { color: 0x8f8b7e, maskFn: () => [5, 0, 0, 0] });
    const so = new THREE.SphereGeometry(EYE.r * 0.97, 20, 14); so.translate(s * EYE.x, EYE.y, EYE.z - 0.06);
    add(so, { color: 0x150404, maskFn: () => [6, 0, 0, 0] });
  }
  // ---------------- Hale's face in the brow, between the eyes
  { const g = haleFace(0.34); g.rotateX(-0.42); g.translate(0, 0.46, 3.3); const sh = g.userData.shade; add(g, { color: 0x9f9a8a, colorFn: (v, c, n, i) => { c.lerp(new THREE.Color(0x6a5548), 0.25); c.lerp(new THREE.Color(0x1c1410), sh[i]); }, maskFn: () => [5, 0, 0, 0] }); }
  // ---------------- the porter's jacket (only in the 'dead' mode)
  {
    const g = ringSurface(R(24), R(30), (t, v) => { const z = lerp(-0.9, 1.9, t), [, w, h, cy] = outerAt(z), a = lerp(-Math.PI / 2 - 0.35, Math.PI / 2 + 0.35, v); return [Math.cos(a) * (w + 0.06), Math.sin(a) * (h + 0.06) * 0.95 + cy, z + Math.sin(v * 9 + t * 5) * 0.03]; });
    add(g, { color: 0x27303b, colorFn: (v, c) => { if (Math.abs(v.z - 1.2) < 0.1 && v.x > 0.7 && v.y > 0.25 && v.y < 0.42) c.set(0xd9d4c4); if (Math.abs(v.z - 1.2) < 0.07 && v.x > 0.7 && v.y > 0.31 && v.y < 0.36) c.set(0x1c1c1c); if (v.z > 1.7) c.set(0x1d252f); }, maskFn: () => [7, 0, 0, 0] });
  }
  const geo = mergeParts(parts, { uv: true });
  const mat = fishMaterial(U);
  const group = new THREE.Group(); group.name = 'Fish';
  const body = new THREE.Mesh(geo, mat); body.frustumCulled = false; group.add(body);

  // ---------------- eyes (canvas textured so the core can paint futures into them)
  const ES = quality >= 0.8 ? 256 : 160; const eyes = [];
  for (const s of [1, -1]) {
    const cv = document.createElement('canvas'); cv.width = cv.height = ES; const ctx = cv.getContext('2d'); paintEye(ctx, ES, s > 0 ? 11 : 12);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const g = new THREE.SphereGeometry(EYE.r, R(32), R(24)); const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const f = z > 0 ? 1 : 0; uv.setXY(i, 0.5 + (x / EYE.r) * 0.5 * (f ? 1 : 0.02), 0.5 + (y / EYE.r) * 0.5 * (f ? 1 : 0.02)); }
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.08, metalness: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.0 });
    const e = new THREE.Mesh(g, m); const pivot = new THREE.Group(); pivot.position.set(s * EYE.x, EYE.y, EYE.z); pivot.add(e); group.add(pivot);
    // gentle-mode lid: a skin cap that slides down over the eye
    const lg = new THREE.SphereGeometry(EYE.r * 1.04, 24, 12, 0, TAU, 0, Math.PI * 0.5); const lid = new THREE.Mesh(lg, new THREE.MeshStandardMaterial({ color: 0xb3a596, roughness: 0.5 }));
    lid.rotation.x = -Math.PI / 2 - 1.4; lid.visible = false; pivot.add(lid);
    pivot.rotation.y = s * 0.3;
    eyes.push({ s, cv, ctx, tex, mesh: e, pivot, lid, cut: false, cloud: 0, closed: 0, base: s * 0.3, yaw: s * 0.3, pitch: 0 });
  }
  // optional wrapper: some hosts want the model facing -z and a different length (poolrooms: -z, about 5 m)
  let root = group;
  if (forward === '-z' || length !== 8.1) { root = new THREE.Group(); root.name = 'FishRoot'; group.rotation.y = forward === '-z' ? Math.PI : 0; group.scale.setScalar(length / 8.1); root.add(group); }
  scene.add(root);
  // v2 (GRAPHICS item 2): body LODs (the eyes stay as they are). LOD 1 past 2.2 body lengths; LOD 2 loses the lips and
  // eyes' surround, so it is only the Night 5 shadow under the water (past 0.6 lengths, murk hides the rest).
  const lod = attachLod(body, quality >= 0.8 ? 'fish_q1' : 'fish_q05', d => mode === 'shadow' ? (d > length * 0.6 ? 2 : 1) : d > length * 2.2 ? 1 : 0);

  let mode = 'rise', t = 0, future = -1, flash = 0, flashT = 0;
  const tv = new THREE.Vector3(), tq = new THREE.Quaternion();
  const api = {
    group: root, model: group, body, eyes, uniforms: U, FUTURES, lod,
    get mode() { return mode; },
    // 'rise' (seen whole, FOUND), 'shadow' (under the water, Night 5), 'dead' (on the tarmac, in the jacket), 'horizon' (eyeless, still)
    setMode(m) {
      mode = m;
      const dead = m === 'dead', shadow = m === 'shadow';
      U.uSwim.value = dead || m === 'horizon' ? 0 : shadow ? 1.4 : 0.55; U.uJacket.value = dead ? 1 : 0; U.uBreath.value = dead ? 0 : 1; U.uMurk.value = shadow ? 1 : 0;
      U.uLights.value = dead ? 0 : 1; U.uMouth.value = dead ? 1 : 0.55;
      mat.transparent = shadow; mat.depthWrite = !shadow; mat.needsUpdate = true;
      if (dead || m === 'horizon') { api.cutEye(0, false, true); api.cutEye(1, false, true); }
      for (const e of eyes) { e.mesh.material.transparent = shadow; e.mesh.material.opacity = shadow ? 0.25 : 1; }
      body.rotation.z = dead ? Math.PI / 2 - 0.12 : 0;
      for (const e of eyes) e.pivot.parent === group && (e.pivot.visible = true);
      group.userData.mode = m;
    },
    setMouth(v) { U.uMouth.value = clamp(v, 0, 1); },
    talk(v) { U.uTalk.value = clamp(v, 0, 1); },
    // The Foresight: flash future k (0..3) in both pupils. Or paint your own: fish.paintFutures((ctx,x,y,size)=>{...})
    showFuture(k, hold = 0.9) { future = k; flashT = hold; },
    paintFutures(fn, alpha = 1) { for (const e of eyes) if (!e.cut) { paintEye(e.ctx, ES, e.s > 0 ? 11 : 12, { cloud: e.cloud, futures: fn, flash: alpha }); e.tex.needsUpdate = true; } },
    // The Cut: remove an eye (0 = its left, 1 = its right). gentle: the eye clouds white and the lid closes instead.
    cutEye(i, gentle = false, instant = false) {
      const e = eyes[i]; if (!e || e.cut) return;
      if (gentle) { e.cloudTarget = 1; e.closeTarget = 1; e.lid.visible = true; if (instant) { e.cloud = 1; e.closed = 1; } }
      else { e.cut = true; e.mesh.visible = false; e.lid.visible = false; }
      U.uEyesCut.value = eyes.filter(x => x.cut || x.closeTarget).length / 2;
      if (eyes.every(x => x.cut || x.closeTarget)) U.uWine.value = 0.6;
    },
    update(dt, { look } = {}) {
      dt = Math.min(dt, 0.05); t += dt; U.uTime.value = t;
      // eyes: they never blink. They follow you, slowly, then flick.
      if (look) {
        group.updateMatrixWorld(true);
        for (const e of eyes) {
          tv.copy(look); e.pivot.parent.worldToLocal(tv); tv.sub(e.pivot.position);
          const yaw = clamp(Math.atan2(tv.x, tv.z), e.base - 0.7, e.base + 0.7), pitch = clamp(Math.atan2(-tv.y, Math.hypot(tv.x, tv.z)), -0.6, 0.6);
          const flick = (Math.sin(t * 0.7 + e.s) > 0.97) ? 30 : 1.2;
          e.yaw = damp(e.yaw, yaw, flick, dt); e.pitch = damp(e.pitch, pitch, flick, dt); e.pivot.rotation.set(e.pitch, e.yaw, 0, 'YXZ');
        }
      }
      // foresight flashes
      if (flashT > 0) { flashT -= dt; flash = 1; } else flash = damp(flash, 0, 6, dt);
      for (const e of eyes) {
        if (e.cut) continue;
        let dirty = false;
        if (e.cloudTarget) { const c = damp(e.cloud, 1, 1.2, dt); if (Math.abs(c - e.cloud) > 0.004) { e.cloud = c; dirty = true; } }
        if (e.closeTarget) { e.closed = damp(e.closed, 1, 1.0, dt); e.lid.rotation.x = -Math.PI / 2 - 1.4 * (1 - e.closed); }
        if (future >= 0 && (flash > 0.01 || dirty)) { paintEye(e.ctx, ES, e.s > 0 ? 11 : 12, { cloud: e.cloud, futures: FUTURES[future % FUTURES.length], flash: flash * (0.75 + 0.25 * Math.sin(t * 40)) }); e.tex.needsUpdate = true; e.mesh.material.emissiveIntensity = flash * 0.6; }
        else if (dirty) { paintEye(e.ctx, ES, e.s > 0 ? 11 : 12, { cloud: e.cloud }); e.tex.needsUpdate = true; }
        if (flash <= 0.01 && future >= 0) { future = -1; paintEye(e.ctx, ES, e.s > 0 ? 11 : 12, { cloud: e.cloud }); e.tex.needsUpdate = true; e.mesh.material.emissiveIntensity = 0; }
      }
    },
    dispose() { root.removeFromParent(); lod.dispose(); geo.dispose(); mat.dispose(); for (const e of eyes) { e.tex.dispose(); e.mesh.geometry.dispose(); e.mesh.material.dispose(); e.lid.geometry.dispose(); e.lid.material.dispose(); } },
  };
  api.setMode('rise');
  return api;
}
