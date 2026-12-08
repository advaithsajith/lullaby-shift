// Lullaby Shift: the Fish dreams as short playable first-person scenes.
// playDream(n) takes over the screen with its own canvas, renderer, input and sound, and resolves when the dream ends.
// Every dream is a trap: the platform loops, the man can't be reached, the desert leads back to the hole,
// the street leads back into the tavern. Only the coast (5) lets you walk away.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (c, t, r, dt) => lerp(c, t, 1 - Math.exp(-r * dt));
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// ------------------------------------------------------------------ sound (all synthesised)
function createSound(ctx) {
  const out = ctx.createGain(); out.gain.value = 0.9; out.connect(ctx.destination);
  const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); { const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const live = [];
  const now = () => ctx.currentTime;
  function bed(type, freq, q, gain) { // looping filtered noise
    const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0; s.connect(f).connect(g).connect(out); s.start(); const o = { s, f, g, set(v, t = 0.5) { g.gain.setTargetAtTime(v, now(), t / 3); } }; o.set(gain); live.push(o); return o;
  }
  function osc(type, freq, gain) {
    const s = ctx.createOscillator(); s.type = type; s.frequency.value = freq; const g = ctx.createGain(); g.gain.value = 0; s.connect(g).connect(out); s.start();
    const o = { s, g, set(v, t = 0.5) { g.gain.setTargetAtTime(v, now(), t / 3); }, freq(v, t = 0.5) { s.frequency.setTargetAtTime(v, now(), t / 3); } }; o.set(gain); live.push(o); return o;
  }
  function burst(type, freq, q, gain, len, delay = 0) {
    const t = now() + delay, s = ctx.createBufferSource(); s.buffer = nb; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + len + 0.05);
  }
  function blip(type, f0, f1, gain, len, delay = 0) {
    const t = now() + delay, s = ctx.createOscillator(); s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + len); const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(g).connect(out); s.start(t); s.stop(t + len + 0.05);
  }
  return {
    bed, osc, burst, blip,
    drip() { blip('sine', 1400 + Math.random() * 500, 300, 0.12, 0.18); },
    thump() { blip('sine', 90, 30, 0.6, 0.5); burst('lowpass', 300, 0.7, 0.4, 0.25); },
    slam() { burst('lowpass', 900, 0.5, 0.9, 0.35); blip('square', 70, 40, 0.25, 0.3); },
    pop() { blip('sine', 900, 120, 0.5, 0.08); burst('highpass', 3000, 0.5, 0.2, 0.06); },
    heart() { blip('sine', 62, 40, 0.5, 0.18); blip('sine', 58, 38, 0.35, 0.16, 0.24); },
    // a broken piece of the "Night Owl" lullaby, smeared and detuned
    sting(level = 1) {
      [0, 0.03, 0.07].forEach((d, i) => { blip('sawtooth', [392, 370, 311][i], [196, 185, 155][i], 0.18 * level, 2.4, d); });
      burst('bandpass', 2400, 2, 0.5 * level, 1.6); blip('sine', 50, 25, 0.9 * level, 1.8);
    },
    gasp() { const t = now(), s = ctx.createBufferSource(); s.buffer = nb; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.45); const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + 0.06); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6); s.connect(f).connect(g).connect(ctx.destination); s.start(t); s.stop(t + 0.7); blip('sine', 70, 30, 0.8, 0.4); },
    laugh() { [0, 0.16, 0.3].forEach(d => burst('bandpass', 700, 3, 0.25, 0.12, d)); },
    stopAll(t = 0.3) { for (const o of live) { o.set(0, t); setTimeout(() => { try { o.s.stop(); } catch (e) {} }, t * 1000 + 400); } live.length = 0; },
    silence() { out.gain.setValueAtTime(0, now()); },
    out,
  };
}

// ------------------------------------------------------------------ helpers: people, textures, the Fish
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData.canvas = c; return t; }
function personGeo() { // faceless standing figure, 1.7 m, feet at 0
  const body = new THREE.CapsuleGeometry(0.2, 1.0, 4, 10); body.translate(0, 0.72, 0); body.scale(1, 1, 0.7);
  const head = new THREE.SphereGeometry(0.12, 12, 10); head.translate(0, 1.58, 0);
  return mergeGeos([body, head]);
}
function mergeGeos(list) {
  let n = 0, ni = 0; for (const g of list) { n += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = new Uint32Array(ni); let o = 0, io = 0;
  for (const g of list) { const c = g.attributes.position.count; pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2); const gi = g.index ? g.index.array : [...Array(c).keys()]; for (let i = 0; i < gi.length; i++) idx[io++] = gi[i] + o; o += c; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}
function robed(faceTex, color = 0x3d3630) { // the man in ragged robes: hooded, stooped, a face you can only half see
  const g = new THREE.Group();
  const geo = figureGeo(2); { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < 0.3) p.setY(i, y - Math.abs(Math.sin(i * 7.3)) * 0.1); } } // ragged hem
  const body = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 1 })); g.add(body);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.22), new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.8, emissive: 0xffffff, emissiveMap: faceTex, emissiveIntensity: 0.3 })); face.position.set(0, 1.63, 0.35); face.rotation.x = 0.2; g.add(face);
  g.userData.face = face; return g;
}
// faces are drawn, not photographed: soft light from above, eyes heavy under hooded lids
function drawFace(c, w, h, who) {
  c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
  const skin = who === 'mara' ? '#5b3a2a' : who === 'hale' ? '#8f8a7a' : '#7a6656';
  const gr = c.createRadialGradient(w / 2, h * 0.38, 4, w / 2, h * 0.5, w * 0.55); gr.addColorStop(0, skin); gr.addColorStop(1, '#000'); c.fillStyle = gr;
  c.beginPath(); c.ellipse(w / 2, h * 0.52, w * 0.36, h * 0.44, 0, 0, TAU); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.75)'; for (const x of [0.36, 0.64]) { c.beginPath(); c.ellipse(w * x, h * 0.46, w * 0.09, h * 0.035, 0, 0, TAU); c.fill(); }
  c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 3; for (const x of [0.36, 0.64]) { c.beginPath(); c.arc(w * x, h * 0.43, w * 0.1, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke(); } // sagging lids
  c.fillStyle = 'rgba(255,240,220,0.5)'; for (const x of [0.37, 0.65]) { c.beginPath(); c.arc(w * x, h * 0.465, 1.6, 0, TAU); c.fill(); }
  c.strokeStyle = 'rgba(0,0,0,0.5)'; c.beginPath(); c.moveTo(w * 0.4, h * 0.72); c.quadraticCurveTo(w / 2, h * 0.7, w * 0.6, h * 0.72); c.stroke();
  if (who === 'hale') { c.strokeStyle = 'rgba(40,70,60,0.8)'; c.lineWidth = 2; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(w * 0.16, h * (0.62 + i * 0.05)); c.lineTo(w * 0.27, h * (0.6 + i * 0.05)); c.stroke(); } } // gills
}
function createFish({ scale = 1, empty = false } = {}) {
  // a vast carp-like thing: lathe body with a scale pattern, weeping eyes, pink lips; swims by bending its vertices
  const pts = []; const L = 34;
  for (let i = 0; i <= 28; i++) { const t = i / 28; const r = Math.max(Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.8) * 5.2 * (1 - 0.55 * t), 2.2 * (1 - t / 0.12)) + (t > 0.93 ? (t - 0.93) * 40 : 0); pts.push(new THREE.Vector2(Math.max(0.05, r), t * L)); }
  const geo = new THREE.LatheGeometry(pts, 32); geo.rotateX(Math.PI / 2); geo.translate(0, 0, -L * 0.15); // head toward -z... mouth at z = -L*0.15
  const U = { uT: { value: 0 }, uSwim: { value: 1 } };
  const mat = new THREE.MeshStandardMaterial({ color: 0x6f6a5c, roughness: 0.45, metalness: 0.25 });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'uniform float uT; uniform float uSwim; varying vec3 vFP;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float tz = max(0.0, transformed.z + 5.0) / 30.0;
      transformed.x += sin(uT * 0.9 - tz * 3.0) * tz * tz * 3.0 * uSwim;
      vFP = position;`);
    s.fragmentShader = 'uniform float uT; varying vec3 vFP;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 sc = vec2(atan(vFP.x, vFP.y) * 6.0, vFP.z * 1.1);
      vec2 cell = fract(sc + vec2(0.0, floor(sc.x) * 0.5)) - 0.5;
      float edge = smoothstep(0.32, 0.5, length(cell * vec2(1.0, 1.3)));
      diffuseColor.rgb *= 0.75 + 0.35 * (1.0 - edge);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.74, 0.62), smoothstep(-1.0, -4.0, vFP.y) * 0.5); // pale belly`);
  };
  mat.customProgramCacheKey = () => 'dream-fish';
  const g = new THREE.Group(); const body = new THREE.Mesh(geo, mat); g.add(body);
  // fins: translucent fans with ribs, ragged at the edge
  const finT = canvasTex(128, 128, (c, w, h) => { c.clearRect(0, 0, w, h); c.save(); c.translate(4, h / 2); const r = rng(77);
    c.beginPath(); c.moveTo(0, 0); for (let i = 0; i <= 24; i++) { const a = -0.9 + i / 24 * 1.8, rr = 118 * (0.75 + 0.25 * Math.cos(a * 1.6)) * (0.9 + r() * 0.12); c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } c.closePath();
    c.fillStyle = 'rgba(90,84,70,0.55)'; c.fill(); c.strokeStyle = 'rgba(40,36,30,0.9)'; c.lineWidth = 2; for (let i = 0; i <= 16; i++) { const a = -0.85 + i / 16 * 1.7; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 112, Math.sin(a) * 112); c.stroke(); } c.restore(); });
  const finM = new THREE.MeshStandardMaterial({ map: finT, roughness: 0.7, side: THREE.DoubleSide, transparent: true, alphaTest: 0.05, depthWrite: false });
  const fin = (w, h, x, y, z, rx, ry, rz) => { const geo = new THREE.PlaneGeometry(w, h, 4, 2); geo.translate(w / 2, 0, 0); const m = new THREE.Mesh(geo, finM); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
  fin(12, 12, 0, 0, L * 0.8, 0, -Math.PI / 2, 0); // tail
  fin(9, 5, 0, 3.6, 4, 0, -Math.PI / 2, Math.PI / 2 - 0.25); // dorsal, leaning back
  const pf1 = fin(5, 3.2, 3.2, -1.8, 1.5, 0, -0.5, -0.5), pf2 = fin(5, 3.2, -3.2, -1.8, 1.5, 0, Math.PI + 0.5, 0.5);
  const eyeM = new THREE.MeshStandardMaterial({ color: empty ? 0x050505 : 0xa88c4a, roughness: 0.1, metalness: 0.2, emissive: empty ? 0x000000 : 0x1a1206 });
  const pupM = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const eyes = [1, -1].map(sx => {
    const e = new THREE.Group(); e.position.set(sx * 2.55, 1.1, -1.9); e.rotation.y = sx * 0.9; g.add(e);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.95, 18, 14), eyeM); e.add(ball);
    if (!empty) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 10), pupM); p.position.z = -0.5; p.scale.set(1, 1, 0.6); e.add(p); }
    else ball.scale.setScalar(0.9);
    // weeping: dark wine streaks down the hide
    const tear = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 6), new THREE.MeshBasicMaterial({ color: 0x2a0508, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    tear.position.set(0, -3.4, 0.3); e.add(tear);
    return e;
  });
  const lipM = new THREE.MeshStandardMaterial({ color: 0xc07a82, roughness: 0.35 });
  const lipU = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.7, 10, 24, Math.PI), lipM), lipL = lipU.clone();
  lipU.position.set(0, 0.2, -L * 0.15 - 0.6); lipL.position.copy(lipU.position); lipL.rotation.z = Math.PI; g.add(lipU, lipL);
  const throatT = canvasTex(128, 128, (c, w) => { const gr = c.createRadialGradient(64, 64, 2, 64, 64, 64); gr.addColorStop(0, '#000'); gr.addColorStop(0.55, '#0c0203'); gr.addColorStop(0.85, '#3a0c10'); gr.addColorStop(1, '#6a2a2e'); c.fillStyle = gr; c.fillRect(0, 0, w, w); });
  const throat = new THREE.Mesh(new THREE.CircleGeometry(2.3, 24), new THREE.MeshBasicMaterial({ map: throatT, side: THREE.DoubleSide, fog: false })); throat.position.set(0, 0.2, -L * 0.15 + 0.6); g.add(throat);
  g.scale.setScalar(scale);
  return {
    group: g, eyes,
    update(t, { mouth = 0.3, look = null } = {}) {
      U.uT.value = t; pf1.rotation.z = -0.6 + Math.sin(t * 1.3) * 0.25; pf2.rotation.z = pf1.rotation.z;
      lipU.position.y = 0.2 + mouth * 1.6; lipL.position.y = 0.2 - mouth * 1.6; throat.scale.set(1, 0.25 + mouth * 1.3, 1);
      if (look) { g.updateMatrixWorld(); for (const e of eyes) { const d = g.worldToLocal(look.clone()).sub(e.position).normalize(); e.rotation.y = damp(e.rotation.y, clamp(Math.atan2(-d.x, -d.z), -1.1, 1.1), 3, 0.016); e.rotation.x = damp(e.rotation.x, clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.8, 0.8), 3, 0.016); } }
    },
  };
}

// a person in a long coat: shoulders, arms, legs, a head. kind 0 bare-headed, 1 hat, 2 hooded and stooped
function figureGeo(kind = 0) {
  const prof = kind === 2 ? [[0.001, 0.12], [0.27, 0.12], [0.26, 0.5], [0.22, 0.95], [0.21, 1.15], [0.25, 1.32], [0.22, 1.42], [0.1, 1.47], [0.06, 1.5]]
    : [[0.001, 0.52], [0.21, 0.52], [0.23, 0.7], [0.2, 0.98], [0.19, 1.1], [0.23, 1.3], [0.235, 1.4], [0.18, 1.47], [0.07, 1.5], [0.05, 1.53]];
  const coat = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 12); coat.scale(1, 1, 0.62);
  const parts = [coat];
  const leg = x => { const g = new THREE.CylinderGeometry(0.06, 0.055, 0.56, 6); g.translate(x, 0.28, 0); return g; };
  if (kind !== 2) parts.push(leg(0.085), leg(-0.085));
  for (const sx of [1, -1]) { const a = new THREE.CapsuleGeometry(0.055, 0.55, 3, 6); a.translate(0, -0.3, 0); a.rotateZ(sx * 0.08); a.translate(sx * 0.235, 1.4, 0); parts.push(a); }
  const neck = new THREE.CylinderGeometry(0.045, 0.05, 0.1, 6); neck.translate(0, 1.55, 0); parts.push(neck);
  const head = new THREE.SphereGeometry(0.1, 10, 8); head.scale(0.88, 1.12, 0.98); head.translate(0, 1.66, kind === 2 ? 0.05 : 0); parts.push(head);
  if (kind === 1) { const brim = new THREE.CylinderGeometry(0.17, 0.17, 0.015, 14); brim.translate(0, 1.74, 0); const crown = new THREE.CylinderGeometry(0.09, 0.1, 0.11, 12); crown.translate(0, 1.8, 0); parts.push(brim, crown); }
  if (kind === 2) { const hood = new THREE.SphereGeometry(0.15, 10, 8, 0, TAU, 0, Math.PI * 0.6); hood.scale(1, 1.2, 1.1); hood.translate(0, 1.66, -0.01); parts.push(hood); }
  const g = mergeGeos(parts); if (kind === 2) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 1.0) p.setZ(i, p.getZ(i) + (y - 1.0) * 0.28); } g.computeVertexNormals(); }
  return g;
}
let _glowTex = null;
function glowTex() { return _glowTex || (_glowTex = canvasTex(64, 64, (c, w) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,0.45)'); g.addColorStop(0.55, 'rgba(255,255,255,0.08)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, w); })); }
function glow(color, size, opacity = 1) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(size); return s; }
// rain as streaks that stay put in the world while you walk through them; drawn only where mask says the sky is open
function rainField({ count = 1400, area = 18, height = 9, speed = 11, len = 0.55, color = 0xb8bcc0, opacity = 0.3, mask = [-1e3, 1e3] } = {}) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(count * 6), aR = new Float32Array(count * 8), aE = new Float32Array(count * 2), r = rng(9);
  for (let i = 0; i < count; i++) { const a = r(), b = r(), c = r(), d = r(); for (let k = 0; k < 2; k++) { aR.set([a, b, c, d], (i * 2 + k) * 4); aE[i * 2 + k] = k; } }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aR', new THREE.BufferAttribute(aR, 4)); g.setAttribute('aE', new THREE.BufferAttribute(aE, 1));
  const U = { uC: { value: new THREE.Vector3() }, uT: { value: 0 }, uCol: { value: new THREE.Color(color) }, uOp: { value: opacity }, uMask: { value: new THREE.Vector2(...mask) } };
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `uniform vec3 uC; uniform float uT; uniform vec2 uMask; attribute vec4 aR; attribute float aE; varying float vA;
      void main(){ float A = ${area.toFixed(1)}, H = ${height.toFixed(1)};
        vec3 p; p.x = uC.x + (fract(aR.x - uC.x / A) - 0.5) * A; p.z = uC.z + (fract(aR.y - uC.z / A) - 0.5) * A;
        p.y = -0.5 + fract(aR.z - uT * ${speed.toFixed(1)} * (0.85 + aR.w * 0.3) / H) * H + aE * ${len.toFixed(2)};
        p.x += aE * 0.04;
        vA = step(uMask.x, p.x) * step(p.x, uMask.y) * (0.35 + 0.65 * aR.w) * (1.0 - aE * 0.7);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: 'uniform vec3 uCol; uniform float uOp; varying float vA; void main(){ if (vA < 0.01) discard; gl_FragColor = vec4(uCol, uOp * vA); }' });
  const ls = new THREE.LineSegments(g, m); ls.frustumCulled = false;
  ls.userData.update = (t, cam) => { U.uT.value = t; U.uC.value.copy(cam.position); };
  return ls;
}
function noiseCanvas(c, w, h, base, amt, n = 4000, r = rng(3)) { c.fillStyle = base; c.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { const v = r(); c.fillStyle = v > 0.5 ? `rgba(255,255,255,${amt * r()})` : `rgba(0,0,0,${amt * r()})`; const s = 1 + r() * 3; c.fillRect(r() * w, r() * h, s, s); } }

// ------------------------------------------------------------------ the dreams
// Each returns { dur, setup(K) }. K = the runtime toolkit below. Lines are the story bible's text, verbatim.
const DREAMS = {
  // FISH 1 "The Platform": crowded dusk platform that never ends; faces turn when you look away; the push.
  1: { dur: 62, enter: [0.5, 0.2], wake: [1, 1, 1], setup: K => platform(K, { day: false }) }, // the phone's glow becomes the lamps and the rain
  // FISH 2 "The Second Day": the man near the edge recedes as you walk to him; you can't reach him.
  2: { dur: 60, enter: [0.5, 0.82], wake: [0.95, 0.3, 0.22], setup: K => platform(K, { day: true }) }, // the ward's ceiling light becomes the day
  3: { dur: 64, enter: [0.5, 0.55], wake: [0.86, 0.8, 0.68], setup: K => desolate(K) }, // the torch beam opens into the sun
  4: { dur: 74, enter: [0.62, 0.66], wake: [1, 0.92, 0.8], setup: K => tavern(K) }, // a lamp becomes the tavern's lamp
  5: { dur: 62, enter: [0.5, 0.5], wake: [1, 1, 1], soft: true, setup: K => coast(K) },
};

function platform(K, { day }) {
  const { scene, P, at, say, snd, cam } = K;
  const bg = day ? 0x9c9d98 : 0x3b3e43;
  scene.background = new THREE.Color(bg); scene.fog = new THREE.FogExp2(bg, day ? 0.045 : 0.055);
  scene.add(new THREE.HemisphereLight(day ? 0xdcdcd4 : 0x9aa3b0, 0x3a3630, day ? 1.3 : 1.0));
  const sun = new THREE.DirectionalLight(day ? 0xfff2e0 : 0x9aa6b8, day ? 0.8 : 0.25); sun.position.set(-4, 8, 3); scene.add(sun);
  K.grade({ mono: 0.92, grain: 0.05, vig: 0.8, aberr: 0.01, tint: day ? [1.0, 0.99, 0.95] : [0.96, 0.98, 1.04] });
  const PER = 60, LEN = PER * 3; // the platform repeats every 60 m; walking past ±30 moves you back by one period, seamlessly
  const tileZ = 6;
  // floor: worn concrete, puddles, tactile strip and the yellow line; light pools under every lamp (night)
  const fr = rng(4);
  const floorMap = canvasTex(256, 256, (c, w, h) => {
    noiseCanvas(c, w, h, '#77746d', 0.12, 5000, fr);
    for (let i = 0; i < 5; i++) { const x = 20 + fr() * 180, y = fr() * h, rx = 14 + fr() * 40, ry = 8 + fr() * 30; const g = c.createRadialGradient(x, y, 1, x, y, rx); g.addColorStop(0, 'rgba(30,30,32,0.5)'); g.addColorStop(0.7, 'rgba(40,40,42,0.3)'); g.addColorStop(1, 'rgba(40,40,42,0)'); c.fillStyle = g; c.beginPath(); c.ellipse(x, y, rx, ry, fr() * 3, 0, TAU); c.fill(); }
    c.fillStyle = '#a19c8c'; for (let y = 2; y < h; y += 8) for (let x = 0; x < 4; x++) { c.beginPath(); c.arc(w * 0.88 + x * 7, y, 2, 0, TAU); c.fill(); }
    c.fillStyle = '#c9b443'; c.fillRect(w * 0.945, 0, w * 0.03, h);
    c.fillStyle = '#4a4844'; c.fillRect(w * 0.985, 0, w * 0.015, h);
    c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, h - 1); c.lineTo(w, h - 1); c.stroke();
  });
  floorMap.wrapS = floorMap.wrapT = THREE.RepeatWrapping; floorMap.repeat.set(1, LEN / tileZ);
  const poolMap = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
    const g = c.createRadialGradient(w * 0.5, h * 0.5, 2, w * 0.5, h * 0.5, w * 0.48); g.addColorStop(0, 'rgba(255,190,120,0.55)'); g.addColorStop(0.5, 'rgba(200,140,80,0.2)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,200,140,0.35)'; for (const x of [0.46, 0.5, 0.54]) c.fillRect(w * x, h * 0.2, 1.5, h * 0.6); // smeared reflection of the tube in the wet
  });
  poolMap.wrapS = poolMap.wrapT = THREE.RepeatWrapping; poolMap.repeat.set(1, LEN / tileZ);
  const floorM = new THREE.MeshStandardMaterial({ map: floorMap, roughness: 0.5, metalness: 0.1, emissive: day ? 0x000000 : 0xffffff, emissiveMap: poolMap, emissiveIntensity: day ? 0 : 1.3 });
  const conc = new THREE.MeshStandardMaterial({ color: 0x6f6d68, roughness: 0.95 }), dark = new THREE.MeshStandardMaterial({ color: 0x2f2d2a, roughness: 1 });
  const mk = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); scene.add(m); return m; };
  for (const px of [0, 10]) {
    const flip = px ? -1 : 1;
    mk(new THREE.BoxGeometry(6, 1.2, LEN), conc, px, -0.61, 0);
    const top = mk(new THREE.PlaneGeometry(6, LEN), floorM, px, 0.001, 0); top.rotation.x = -Math.PI / 2; if (px) top.rotation.z = Math.PI;
    mk(new THREE.BoxGeometry(6.6, 0.18, LEN), dark, px, 3.5, 0); // canopy
  }
  // back wall: tiles, posters
  const tileT = canvasTex(256, 128, (c, w, h) => { noiseCanvas(c, w, h, '#5e5c55', 0.06, 1500, fr); c.strokeStyle = 'rgba(40,38,34,0.5)'; c.lineWidth = 2; for (let x = 0; x <= w; x += 32) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } for (let y = 0; y <= h; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); } const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(30,26,20,0.35)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
  tileT.wrapS = tileT.wrapT = THREE.RepeatWrapping; tileT.repeat.set(LEN / 4, 1);
  const wall = mk(new THREE.PlaneGeometry(LEN, 3.5), new THREE.MeshStandardMaterial({ map: tileT, roughness: 0.6 }), -3.0, 1.75, 0); wall.rotation.y = Math.PI / 2;
  const posterT = [0, 1, 2].map(k => canvasTex(128, 180, (c, w, h) => {
    noiseCanvas(c, w, h, ['#b9b2a2', '#9da3a6', '#c2b7a4'][k], 0.1, 800, rng(k + 20));
    c.fillStyle = 'rgba(20,20,20,0.7)'; for (let i = 0; i < 7; i++) c.fillRect(14, 112 + i * 9, 30 + ((i * 37) % 70), 4); // text you can't read
    if (k === 0) { c.fillStyle = '#222'; c.beginPath(); c.ellipse(64, 60, 40, 26, 0, 0, TAU); c.fill(); c.fillStyle = '#d8cfa8'; c.beginPath(); c.arc(64, 60, 19, 0, TAU); c.fill(); c.fillStyle = '#000'; c.beginPath(); c.ellipse(64, 60, 9, 14, 0, 0, TAU); c.fill(); c.fillStyle = 'rgba(60,8,10,0.8)'; c.fillRect(60, 84, 5, 60); } // an eye, weeping
    if (k === 1) { c.fillStyle = '#2a2a2a'; c.font = 'bold 26px Georgia'; c.fillText('PRAESCIA', 8, 50); c.font = '15px Georgia'; c.fillText('the line ends here', 14, 76); }
    if (k === 2) { c.fillStyle = 'rgba(30,28,26,0.85)'; c.beginPath(); c.ellipse(64, 60, 26, 34, 0, 0, TAU); c.fill(); c.fillRect(30, 90, 68, 20); } // a face, rubbed out
  }));
  const posterG = new THREE.PlaneGeometry(1.2, 1.7);
  for (let z = -LEN / 2 + 6; z < LEN / 2; z += 12) { const k = ((z / 12) % 3 + 3) % 3 | 0; const m = mk(posterG, new THREE.MeshStandardMaterial({ map: posterT[k], roughness: 0.4 }), -2.98, 1.7, z); m.rotation.y = Math.PI / 2; }
  // canopy posts, lamps
  const m4 = new THREE.Matrix4(), postG = new THREE.BoxGeometry(0.18, 3.5, 0.18), posts = new THREE.InstancedMesh(postG, dark, 140); let pi = 0;
  for (let z = -LEN / 2; z < LEN / 2; z += tileZ) for (const x of [-2.4, 2.1, 7.9, 12.4]) { m4.makeTranslation(x, 1.75, z + 3); posts.setMatrixAt(pi++, m4); }
  posts.count = pi; scene.add(posts);
  const lampG = new THREE.BoxGeometry(0.14, 0.06, 1.3), lampM = new THREE.MeshBasicMaterial({ color: day ? 0x8a8a84 : 0xffd8a8 }), lamps = new THREE.InstancedMesh(lampG, lampM, 70); let li = 0;
  const glowPos = [];
  for (let z = -LEN / 2; z < LEN / 2; z += tileZ) for (const x of [0, 10]) { m4.makeTranslation(x, 3.38, z + 3); lamps.setMatrixAt(li++, m4); glowPos.push(x, 3.3, z + 3); }
  lamps.count = li; scene.add(lamps);
  const glows = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(glowPos, 3)), new THREE.PointsMaterial({ map: glowTex(), color: 0xffb070, size: 2.6, transparent: true, opacity: day ? 0 : 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(glows);
  // tracks: ballast, sleepers, rails
  mk(new THREE.BoxGeometry(4, 0.1, LEN), new THREE.MeshStandardMaterial({ color: 0x34322e, roughness: 1 }), 5, -1.25, 0);
  const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.1, 0.22), new THREE.MeshStandardMaterial({ color: 0x4a443c, roughness: 1 }), 260); let si = 0;
  for (let z = -LEN / 2; z < LEN / 2 && si < 260; z += 0.7) { m4.makeTranslation(5, -1.17, z); sl.setMatrixAt(si++, m4); } sl.count = si; scene.add(sl);
  const railM = new THREE.MeshStandardMaterial({ color: 0x77736c, metalness: 0.8, roughness: 0.3 });
  for (const x of [4.3, 5.7]) mk(new THREE.BoxGeometry(0.07, 0.12, LEN), railM, x, -1.06, 0);
  // rain between the canopies, over the tracks (night)
  const rain = day ? null : rainField({ count: 1300, area: 16, height: 8, mask: [3.35, 6.7], opacity: 0.32 }); if (rain) scene.add(rain);
  // the crowd: faceless coats, hats, hoods. Unseen, they turn to you and edge closer.
  const r = rng(day ? 22 : 11), N = 150, kinds = [0, 1, 2].map(k => new THREE.InstancedMesh(figureGeo(k), new THREE.MeshStandardMaterial({ color: [0x2f2d2b, 0x262523, 0x34302c][k], roughness: 0.95 }), N));
  const people = [];
  for (let i = 0; i < N; i++) { const z = (r() - 0.5) * PER, x = -1.9 + r() * 3.9; if (Math.abs(x) < 0.9 && Math.abs(z) < 3) continue; const k = r() < 0.45 ? 0 : r() < 0.7 ? 1 : 2; people.push({ x, z, yaw: Math.PI / 2 + (r() - 0.5) * 0.8, s: 0.9 + r() * 0.18, k, idx: 0 }); }
  const counts = [0, 0, 0]; for (const p of people) p.idx = counts[p.k]++; kinds.forEach((m, k) => { m.count = counts[k]; scene.add(m); });
  // the train
  const train = new THREE.Group(); { const winT = canvasTex(256, 32, (c, w, h) => { c.fillStyle = '#1a1a1a'; c.fillRect(0, 0, w, h); for (let x = 4; x < w; x += 22) { c.fillStyle = day ? '#55524c' : '#e8d8b0'; c.fillRect(x, 8, 16, 16); } }); winT.wrapS = THREE.RepeatWrapping; winT.repeat.set(8, 1);
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3.0, 60));
    body.material = [0, 1, 2, 3, 4, 5].map(i => i < 2 ? new THREE.MeshStandardMaterial({ color: 0x5a5a5a, roughness: 0.5, metalness: 0.4, emissive: 0xffffff, emissiveMap: winT, emissiveIntensity: day ? 0.1 : 0.9 }) : new THREE.MeshStandardMaterial({ color: 0x2e2e30, roughness: 0.6, metalness: 0.3 }));
    body.position.set(0, 0.45, -30); train.add(body);
    for (const x of [-0.85, 0.85]) { const h = glow(day ? 0xff6050 : 0xfff2d8, 3.5, 1); h.position.set(x, -0.3, 0.3); train.add(h); }
    const beam = glow(0xfff0e0, 14, day ? 0 : 0.5); beam.position.set(0, 0.2, 1.2); train.add(beam); }
  train.position.set(5, 0, -500); scene.add(train);
  // the robed man on the other platform, always across from you
  const faceT = canvasTex(128, 160, (c, w, h) => drawFace(c, w, h, 'robed'));
  const man = robed(faceT); man.position.set(9, 0, -6); man.rotation.y = -Math.PI / 2; scene.add(man);
  const faceLight = new THREE.SpotLight(0xfff2e0, 40, 7, 0.45, 0.5, 1.5); faceLight.position.set(8.0, 3.2, -6); faceLight.target = man.userData.face; scene.add(faceLight);
  // day 2: the man at the edge, the woman behind him, the older figure beside you
  let victim, woman, elder;
  if (day) {
    victim = new THREE.Mesh(figureGeo(0), new THREE.MeshStandardMaterial({ color: 0x23221f, roughness: 1 })); victim.position.set(2.4, 0, -9); victim.rotation.y = -Math.PI / 2; scene.add(victim);
    woman = new THREE.Mesh(figureGeo(1), new THREE.MeshStandardMaterial({ color: 0x45413d, roughness: 1 })); woman.position.set(1.6, 0, -8.4); woman.rotation.y = -Math.PI / 2; scene.add(woman);
    elder = new THREE.Mesh(figureGeo(2), new THREE.MeshStandardMaterial({ color: 0x1d1c19, roughness: 1 })); elder.visible = false; scene.add(elder);
    man.visible = false; faceLight.intensity = 0;
  }
  const trainS = snd.bed('lowpass', 90, 0.8, 0), rainS = snd.bed('highpass', 2500, 0.3, day ? 0 : 0.22), crowdHum = snd.bed('bandpass', 420, 0.6, 0.05);
  const rumble = snd.osc('sine', 38, 0);
  P.x = 0; P.z = 0; P.yaw = day ? 0 : -1.1; P.pitch = -0.05;
  const lines = day ? [
    [10, 'I had time. That was the cruelty of it.', 5],
    [30, 'I could have moved. I could have reached him. But I had already seen this ending.', 7],
    [38, 'Not this man. Not this station. But the pattern: the way consequence settles into silence before impact, the way choice disguises itself as inevitability.', 9],
  ] : [
    [16, 'Praescient Realism was a philosophy I had meant to be entirely my own.', 5],
    [21.5, 'I did not yet realise that it had been written a hundred times before, by me, and would be written again until I got it right.', 7],
    [30, 'The foreknowledge of life was the central principle of my thesis: that the future can be read, and that the only thing a person can hold to against it is principle.', 8.5],
    [40, 'Praescia vita.', 4, 'big'],
  ];
  for (const [t, s, d, cls] of lines) at(t, () => say(s, d, cls || 'narr'));
  if (!day) {
    at(0.5, () => { rainS.set(0.3, 1); }); at(5, () => { rainS.set(0.08, 6); trainS.set(0.25, 6); });
    at(44, () => { trainS.set(0.7, 9); rumble.set(0.5, 9); K.vib([200, 200, 200, 150, 300]); });
  } else at(1, () => { trainS.set(0.15, 4); });
  let spoke = false, fallT = -1, elderT = -1, ending = false, trainT0 = day ? 50 : 51, trainT1 = day ? 58.4 : 57.3, heartT = 0;
  if (!day) {
    at(53, () => { ending = true; K.control(false); K.steer({ yaw: -Math.PI / 2 + 0.55, pitch: -0.22 }, 2.0); });
    at(56, () => { K.nudge(); snd.thump(); P.vx = 1.6; K.vib(200); });
    at(57.2, () => { K.flash([1, 1, 1], 1, 0.12); snd.sting(1); K.vib([400]); });
    at(57.5, () => K.wake());
  } else {
    at(26, () => { fallT = 0; snd.thump(); K.vib(120); });
    at(48, () => { ending = true; K.control(false); K.steer({ yaw: -Math.PI / 2 + 0.5, pitch: -0.3 }, 2.5); trainS.set(0.8, 6); rumble.set(0.5, 6); K.vib([300, 100, 300, 100, 600]); });
    at(55, () => { snd.sting(1); });
    at(58.5, () => K.wake());
  }
  const cdir = new THREE.Vector3(), tmp = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), wpos = new THREE.Vector3();
  return {
    update(dt, t) {
      P.x = clamp(P.x, -2.1, ending ? 3.6 : 2.6);
      if (P.z > PER / 2) P.z -= PER; if (P.z < -PER / 2) P.z += PER;
      cam.getWorldDirection(cdir);
      if (rain) rain.userData.update(t, cam);
      // crowd: when you are not looking they turn to face you and edge closer; when you look back, they are still
      let close = 0;
      for (const p of people) {
        let dz = p.z - P.z; dz -= Math.round(dz / PER) * PER; const wz = P.z + dz;
        tmp.set(p.x - P.x, 0, wz - P.z); const d = tmp.length(); tmp.normalize();
        const seen = cdir.x * tmp.x + cdir.z * tmp.z > 0.5;
        if (!seen && d < 16 && t > 3) { p.yaw = Math.atan2(-tmp.x, -tmp.z); if (d > 1.3) { const k = dt * (day ? 0.04 : 0.1 + 0.25 * sstep(20, 50, t)); p.x -= tmp.x * k; p.z -= tmp.z * k; } }
        if (d < 2.2) close++;
        e.set(0, p.yaw, 0); q.setFromEuler(e); m4.compose(wpos.set(p.x, 0, wz), q, one.setScalar(p.s)); kinds[p.k].setMatrixAt(p.idx, m4);
      }
      kinds.forEach(m => m.instanceMatrix.needsUpdate = true);
      heartT -= dt; if (close > 2 && heartT <= 0) { snd.heart(); heartT = lerp(1.1, 0.55, clamp((close - 2) / 6, 0, 1)); }
      crowdHum.set(0.04 + close * 0.01, 1);
      // the train comes out of the dark down the line
      if (t > trainT0) { const k = clamp((t - trainT0) / (trainT1 - trainT0), 0, 1); train.position.z = P.z - 140 * Math.pow(1 - k, 1.6) + 2; }
      // the robed man follows you along the other platform, a little late
      man.position.z = damp(man.position.z, P.z - 3, 0.6, dt);
      if (!day && !spoke) { tmp.subVectors(man.position, cam.position).normalize(); if (cdir.dot(tmp) > 0.93 && t > 4) { spoke = true; say('“You shouldn’t murmur like that. I am sorry for what happens. You are too good for this world, and for the world to come.”', 7, 'quote'); } }
      if (day) {
        if (fallT < 0) { const dzv = victim.position.z - P.z; if (dzv > -8.5) { victim.position.z = P.z - 8.5; woman.position.z = victim.position.z + 0.6; } } // he stays the same distance away however far you walk
        if (fallT >= 0) { fallT += dt; woman.rotation.x = Math.min(0.3, fallT); const f = clamp((fallT - 0.4) / 1.1, 0, 1); victim.position.x = 2.4 + f * 2.6; victim.position.y = -f * f * 1.6; victim.rotation.z = -f * 1.4; }
        if (fallT > 2 && fallT < 2.1) snd.thump();
        if (fallT > 4 && elderT < 0 && Math.abs(angDiff(P.yaw, 0)) > 1.6) { elderT = 0; elder.position.set(P.x + Math.sin(P.yaw) * 0.9 + Math.cos(P.yaw) * 0.6, 0, P.z + Math.cos(P.yaw) * 0.9 - Math.sin(P.yaw) * 0.6); elder.visible = true; say('“You shouldn’t interfere. This one doesn’t lead anywhere useful. I’ve followed it before.”', 6.5, 'quote'); snd.sting(0.35); }
        if (elderT >= 0) { elderT += dt; elder.lookAt(cam.position.x, 0, cam.position.z); if (elderT > 9) elder.visible = false; }
        if (ending) { victim.rotation.x = -Math.min(0.9, (t - 48) * 0.3); const k = sstep(52, 58.4, t); K.flash([0.91, 0.25, 0.18], k * k * k * k * 0.9, 0); }
      }
    },
  };
}

function desolate(K) {
  const { scene, P, at, say, snd, cam } = K;
  scene.background = new THREE.Color(0xc9c090); scene.fog = new THREE.FogExp2(0xc2b88a, 0.026);
  K.grade({ mono: 0.5, grain: 0.05, vig: 0.75, aberr: 0.008, tint: [1.05, 1.0, 0.82] });
  scene.add(new THREE.HemisphereLight(0xf2e6b0, 0x5a5240, 1.1));
  const s1 = new THREE.DirectionalLight(0xffe8a0, 1.0); s1.position.set(-30, 6, -40); scene.add(s1); const s2 = new THREE.DirectionalLight(0xffd090, 0.6); s2.position.set(35, 5, -38); scene.add(s2);
  // sky: pale sulphurous cloud dome with two low suns
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uT: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uT; varying vec3 vP; float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){ vec2 q = vP.xz / (vP.y + 0.35) * 2.0; float c = n(q + uT*0.03)*0.5 + n(q*2.3 - uT*0.02)*0.3 + n(q*5.1 + uT*0.05)*0.2;
        vec3 col = mix(vec3(0.86,0.82,0.6), vec3(0.5,0.47,0.36), smoothstep(0.35, 0.8, c)); col = mix(col, vec3(0.9,0.86,0.62), smoothstep(0.2,-0.1,vP.y));
        for (int i=0;i<2;i++){ vec3 sd = normalize(i==0? vec3(-0.6,0.09,-0.8) : vec3(0.68,0.07,-0.74)); float d = dot(vP, sd); col += vec3(1.0,0.9,0.6) * (smoothstep(0.9993,0.9997,d)*1.2 + pow(max(d,0.0),60.0)*0.35); }
        gl_FragColor = vec4(col,1.0); }` }));
  scene.add(sky);
  // ground: low dunes, wind ripples
  const sr = rng(8);
  const sandT = canvasTex(256, 256, (c, w, h) => { noiseCanvas(c, w, h, '#a89a74', 0.09, 6000, sr); for (let y = 0; y < h; y += 6) { c.strokeStyle = `rgba(70,60,40,${0.12 + sr() * 0.12})`; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= w; x += 8) c.lineTo(x, y + Math.sin(x * 0.049 + y * 0.3) * 2.5); c.stroke(); } });
  sandT.wrapS = sandT.wrapT = THREE.RepeatWrapping; sandT.repeat.set(40, 40);
  const H = new THREE.Vector3(0, 0, -14); // the hole
  const gg = new THREE.PlaneGeometry(160, 160, 90, 90); gg.rotateX(-Math.PI / 2);
  const hgt = (x, z) => { const dh = Math.hypot(x - H.x, z - H.z); return Math.sin(x * 0.11) * 0.6 + Math.sin(z * 0.07 + x * 0.04) * 0.9 + Math.sin(x * 0.5 + z * 0.3) * 0.08 - 1.2 * Math.exp(-dh * dh / 30); };
  { const p = gg.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, hgt(p.getX(i), p.getZ(i))); gg.computeVertexNormals(); }
  const ground = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ map: sandT, roughness: 1 })); scene.add(ground);
  const hy = hgt(H.x, H.z);
  // the hole: a shaft going down further than it should
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.6, 12, 24, 6, true), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: {},
    vertexShader: 'varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying float vY; void main(){ float k = smoothstep(6.0, 3.0, vY); gl_FragColor = vec4(mix(vec3(0.33,0.29,0.21), vec3(0.0), k), 1.0); }' }));
  shaft.position.set(H.x, hy - 5.9, H.z); scene.add(shaft);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.3, 8, 28), new THREE.MeshStandardMaterial({ map: sandT, roughness: 1 })); rim.rotation.x = Math.PI / 2; rim.position.set(H.x, hy + 0.05, H.z); scene.add(rim);
  // the man in the porter's jacket, back to you, sitting on the lip of the hole
  const porter = new THREE.Group(); const jacket = new THREE.MeshStandardMaterial({ color: 0x2b3d52, roughness: 0.9 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.42, 4, 10), jacket); torso.position.y = 0.55; torso.rotation.x = 0.4; porter.add(torso);
  for (const sx of [1, -1]) { const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.45, 3, 6), jacket); a.position.set(sx * 0.24, 0.55, -0.15); a.rotation.x = 0.9; porter.add(a); }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), new THREE.MeshStandardMaterial({ color: 0x8f8a7a, roughness: 0.8 })); head.position.set(0, 0.98, -0.22); porter.add(head);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 12), jacket); cap.position.set(0, 1.07, -0.22); porter.add(cap);
  porter.position.set(H.x, hy + 0.1, H.z + 1.6); scene.add(porter); // facing -z, away from you, over the hole
  // the dead at his feet, under sheets
  const sheetM = new THREE.MeshStandardMaterial({ color: 0xd8d2c0, roughness: 0.95 });
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.4; const s = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.25, 4, 8), sheetM); s.rotation.z = Math.PI / 2; s.rotation.y = a; s.scale.set(1, 0.7, 0.55); const x = H.x + Math.cos(a) * 3.4, z = H.z + Math.sin(a) * 3.4; s.position.set(x, hgt(x, z) + 0.15, z); scene.add(s); }
  // everyone else, walking in from the haze toward the hole. They do not look at you.
  const NW = 46, walkers = [0, 2].map(k => new THREE.InstancedMesh(figureGeo(k), new THREE.MeshStandardMaterial({ color: k ? 0x4a4236 : 0x3a352e, roughness: 1 }), NW)), W = [], wr = rng(31);
  const spawn = (w, far) => { const a = wr() * TAU, rad = far ? 30 + wr() * 25 : 6 + wr() * 45; w.x = H.x + Math.cos(a) * rad; w.z = H.z + Math.sin(a) * rad; w.sink = 0; w.sp = 0.5 + wr() * 0.4; };
  for (let i = 0; i < NW * 2; i++) { const w = { k: i % 2, idx: i >> 1, s: 0.9 + wr() * 0.2 }; spawn(w, false); W.push(w); }
  walkers.forEach(m => scene.add(m));
  const fish = createFish({ scale: 1 }); fish.group.position.set(0, 70, -60); fish.group.rotation.x = 0.3; scene.add(fish.group);
  // the wine from its eyes: drops that fall around you
  const NDr = 40, dropG = new THREE.BufferGeometry(), dropP = new Float32Array(NDr * 3); dropG.setAttribute('position', new THREE.BufferAttribute(dropP, 3));
  const drops = new THREE.Points(dropG, new THREE.PointsMaterial({ map: glowTex(), color: 0x6a0a12, size: 0.16, transparent: true, opacity: 1, depthWrite: false })); drops.frustumCulled = false; drops.visible = false; scene.add(drops);
  const dv = new Float32Array(NDr); for (let i = 0; i < NDr; i++) { dropP[i * 3 + 1] = -50; }
  const stain = new THREE.Mesh(new THREE.CircleGeometry(0.6, 16), new THREE.MeshBasicMaterial({ color: 0x3a0508, transparent: true, opacity: 0, depthWrite: false })); stain.rotation.x = -Math.PI / 2; scene.add(stain);
  const wind = snd.bed('bandpass', 380, 0.4, 0.28), sub = snd.osc('sine', 33, 0), choir = snd.osc('triangle', 110, 0);
  P.x = 0; P.z = 3; P.yaw = 0; P.pitch = 0.02;
  [[18, 'My lungs fill and choke as the big fish descends to ease me of my suffering. Its pink lips close over my head until I am no longer bound, my threads unravelling like wool.', 9],
   [29, 'All the people come at its call and pour down its throat, and so must I.', 6],
   [37, 'From its weeping eyes a dark wine drips onto its scaled hide, and onto my broken hands.', 7],
   [46, 'The big fish shall wipe us all away.', 5, 'big']].forEach(([t, s, d, c]) => at(t, () => say(s, d, c || 'narr')));
  at(16, () => { desc = 1; sub.set(0.45, 8); snd.sting(0.4); K.vib([200, 100, 200]); });
  at(29, () => { choir.set(0.05, 6); choir.freq(55, 20); });
  at(37, () => { drops.visible = true; });
  at(53, () => { K.control(false); K.steer({ pitch: 1.25 }, 1.6); wind.set(0.05, 2); });
  at(54.5, () => { take = 1; snd.sting(1); K.vib([500, 100, 800]); sub.set(0.8, 3); });
  at(60.2, () => { snd.slam(); K.black(1, 0.05); K.warp(1, 0.5); snd.stopAll(0.05); }); at(61.4, () => K.wake());
  let dripT = 0, vibT = 0, desc = 0, take = 0;
  const look = new THREE.Vector3(), tmp = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), m4 = new THREE.Matrix4();
  return {
    update(dt, t) {
      sky.material.uniforms.uT.value = t;
      // the desert folds back on itself: walk away and the hole is ahead of you again
      const dx = P.x - H.x, dz = P.z - H.z, d = Math.hypot(dx, dz);
      if (d > 19) { P.x = H.x - dx / d * 18.5; P.z = H.z - dz / d * 18.5; K.flash([0.9, 0.85, 0.6], 0.35, 0.5); snd.pop(); }
      if (d < 2.4) { P.x = H.x + dx / d * 2.4; P.z = H.z + dz / d * 2.4; } // the lip holds you back
      K.camY = hgt(P.x, P.z);
      dripT -= dt; if (dripT <= 0) { snd.drip(); dripT = lerp(1.6, 0.45, sstep(20, 55, t)); }
      vibT -= dt; if (vibT <= 0 && t > 6) { K.vib(60); vibT = lerp(4, 0.8, sstep(10, 60, t)); }
      // the walkers: in from every side, faster once it calls, down into the hole
      const call = 1 + 2 * sstep(29, 40, t);
      for (const w of W) {
        tmp.set(H.x - w.x, 0, H.z - w.z); const wd = tmp.length(); tmp.normalize();
        if (wd > 1.4) { w.x += tmp.x * w.sp * call * dt; w.z += tmp.z * w.sp * call * dt; } else { w.sink += dt * 1.5 * call; if (w.sink > 3) spawn(w, true); }
        e.set(0, Math.atan2(tmp.x, tmp.z), 0); q.setFromEuler(e); m4.compose(look.set(w.x, hgt(w.x, w.z) - w.sink, w.z), q, sc.setScalar(w.s)); walkers[w.k].setMatrixAt(w.idx, m4);
      }
      walkers.forEach(m => m.instanceMatrix.needsUpdate = true);
      // the Fish comes down out of the cloud and hangs over the hole; eye on him, then on you; then it comes for you
      if (!take) {
        const tgtY = desc ? 14 : 70;
        fish.group.position.y = damp(fish.group.position.y, tgtY, 0.3, dt); fish.group.position.z = damp(fish.group.position.z, desc ? H.z - 24 : -60, 0.25, dt); fish.group.position.x = damp(fish.group.position.x, desc ? 4 : 0, 0.25, dt);
        fish.group.rotation.y = Math.sin(t * 0.13) * 0.4 - 0.5; fish.group.rotation.x = damp(fish.group.rotation.x, 0.25, 0.5, dt);
      } else {
        const k = sstep(54.5, 60, t);
        fish.group.position.x = damp(fish.group.position.x, P.x, 1.5, dt); fish.group.position.z = damp(fish.group.position.z, P.z, 1.5, dt);
        fish.group.position.y = hgt(P.x, P.z) + lerp(34, 1.55 + 5.6 + 1.1, k); fish.group.rotation.set(-Math.PI / 2, 0, 0);
      }
      look.copy(t < 33 ? porter.position : cam.position); fish.update(t, { mouth: take ? 1 - sstep(59.2, 60.1, t) : 0.2 + 0.12 * Math.sin(t * 0.8), look });
      if (drops.visible) {
        fish.eyes[0].getWorldPosition(tmp);
        for (let i = 0; i < NDr; i++) { let y = dropP[i * 3 + 1]; if (y < hgt(P.x, P.z)) { dropP[i * 3] = P.x + (Math.random() - 0.5) * 5; dropP[i * 3 + 2] = P.z + (Math.random() - 0.5) * 5 - 1.5; dropP[i * 3 + 1] = 8 + Math.random() * 10; dv[i] = 0; } else { dv[i] += 9.8 * dt; dropP[i * 3 + 1] -= dv[i] * dt; } }
        dropG.attributes.position.needsUpdate = true;
        stain.position.set(P.x, hgt(P.x, P.z) + 0.02, P.z - 0.6); stain.material.opacity = Math.min(0.7, (t - 37) * 0.05);
      }
      if (t > 60) porter.visible = false;
    },
  };
}

function tavern(K) {
  const { scene, P, at, say, snd, cam } = K;
  scene.background = new THREE.Color(0x0a0806); scene.fog = new THREE.FogExp2(0x120d09, 0.07);
  K.grade({ mono: 0.75, grain: 0.05, vig: 0.85, aberr: 0.01, tint: [1.0, 0.96, 0.9] });
  const tr = rng(12);
  const woodT = canvasTex(256, 256, (c, w, h) => { noiseCanvas(c, w, h, '#5a4330', 0.08, 2500, tr); for (let y = 0; y < h; y += 32) { c.fillStyle = `rgba(0,0,0,${0.1 + tr() * 0.2})`; c.fillRect(0, y, w, 32); c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(0, y, w, 2); } c.strokeStyle = 'rgba(30,18,10,0.25)'; for (let i = 0; i < 80; i++) { const y = tr() * h; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(w * 0.3, y + 3, w * 0.6, y - 3, w, y + tr() * 4); c.stroke(); } });
  woodT.wrapS = woodT.wrapT = THREE.RepeatWrapping; woodT.repeat.set(2, 2);
  const paperT = canvasTex(128, 256, (c, w, h) => { noiseCanvas(c, w, h, '#4a4236', 0.07, 1500, tr); c.fillStyle = 'rgba(20,16,10,0.35)'; for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 10, h); for (let y = 20; y < h; y += 48) for (let x = 21; x < w; x += 32) { c.beginPath(); c.ellipse(x, y, 5, 9, 0, 0, TAU); c.fill(); } const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(10,6,2,0.5)'); g.addColorStop(0.6, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(30,20,8,0.45)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
  paperT.wrapS = paperT.wrapT = THREE.RepeatWrapping; paperT.repeat.set(4, 1);
  const wood = new THREE.MeshStandardMaterial({ map: woodT, roughness: 0.55 }), wall = new THREE.MeshStandardMaterial({ map: paperT, roughness: 0.95 });
  const room = new THREE.Group(); scene.add(room);
  const box = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); room.add(b); return b; };
  box(9, 0.1, 8, 0, -0.05, 0, wood); box(9, 0.1, 8, 0, 3, 0, wall); box(0.2, 3, 8, -4.5, 1.5, 0, wall); box(0.2, 3, 8, 4.5, 1.5, 0, wall); box(9, 3, 0.2, 0, 1.5, 4, wall);
  const back = box(9, 3, 0.2, 0, 1.5, -4, wall);
  const door = box(1.1, 2.1, 0.05, 0, 1.05, -3.88, new THREE.MeshBasicMaterial({ color: 0x8a6a40 })); // a warm crack of light around the street door
  box(5, 1.05, 0.7, -1, 0.52, -1.8, wood); // bar
  // shutters that slam
  const shutters = []; for (const x of [-4.38, 4.38]) for (const z of [-1.5, 1.5]) { const s = box(0.05, 1.2, 1.0, x, 1.6, z, wood); shutters.push(s); s.rotation.y = x < 0 ? -1 : 1; }
  // lamps: the only warm colour left
  const lamps = []; for (const [x, z] of [[-2.5, -1.8], [2.6, 1.6], [0.3, 2.6]]) { const l = new THREE.PointLight(0xffa860, 9, 7, 1.6); const gl = glow(0xffa050, 1.4, 0.8); gl.position.set(x, 2.3, z); room.add(gl); l.position.set(x, 2.3, z); room.add(l); lamps.push(l); const b = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb060 })); b.position.copy(l.position); room.add(b); }
  room.add(new THREE.AmbientLight(0x2a2620, 0.8));
  { const bt = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.05, 0.3, 8), new THREE.MeshStandardMaterial({ color: 0x2a3a26, roughness: 0.05, metalness: 0.5, emissive: 0x1a1006 }), 40); const m = new THREE.Matrix4(); let i = 0;
    for (const y of [1.35, 1.85]) for (let x = -3.2; x < 1.2; x += 0.24) { if (i >= 40) break; m.makeTranslation(x + tr() * 0.06, y + 0.15, -3.75); bt.setMatrixAt(i++, m); } bt.count = i; room.add(bt);
    for (const y of [1.33, 1.83]) box(4.6, 0.04, 0.3, -1, y, -3.75, wood); }
  // drunks and the bartender, wiping the same glass forever
  const pm = new THREE.MeshStandardMaterial({ color: 0x24201c, roughness: 1 }); const fgA = figureGeo(1), fgB = figureGeo(0);
  for (const [x, z, r] of [[-3.2, -1, 0.4], [-0.4, -1.1, -0.2], [3.2, -0.5, -0.9]]) { const d = new THREE.Mesh(fgA, pm); d.position.set(x, -0.42, z); d.rotation.set(0.35, r, 0); room.add(d); }
  const bart = new THREE.Mesh(fgB, pm); bart.position.set(-1, 0, -2.6); room.add(bart);
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.4, 3, 6), pm); arm.position.set(-0.8, 1.25, -2.3); room.add(arm);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.14, 10), new THREE.MeshStandardMaterial({ color: 0xbfc8c0, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.6 })); room.add(glass);
  // the booth opposite you, and the man in it: Hale, then Mara, then Hale
  box(1.6, 0.75, 0.9, 0, 0.37, 1.8, wood); box(1.6, 1.3, 0.2, 0, 0.65, 2.5, wood); box(1.6, 1.3, 0.2, 0, 0.65, 0.7, wood);
  const table = box(1.4, 0.06, 0.7, 0, 0.78, 1.6, wood); table.position.z = 1.6;
  const faces = { hale: canvasTex(128, 160, (c, w, h) => drawFace(c, w, h, 'hale')), mara: canvasTex(128, 160, (c, w, h) => drawFace(c, w, h, 'mara')) };
  const man = robed(faces.hale); man.position.set(0, -0.35, 2.25); man.rotation.y = Math.PI; room.add(man);
  const dialT = canvasTex(256, 256, () => {}); const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.025, 28), [new THREE.MeshStandardMaterial({ color: 0xb8b0a0, metalness: 0.7, roughness: 0.3 }), new THREE.MeshBasicMaterial({ map: dialT }), new THREE.MeshStandardMaterial({ color: 0xb8b0a0 })]);
  dial.position.set(0.1, 0.82, 1.45); dial.visible = false; room.add(dial);
  // the street (same scene, far away): flickering lamp, plane tree, a woman
  const street = new THREE.Group(); street.position.set(0, 0, -80); scene.add(street);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(10, 60), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.25, metalness: 0.3 })); road.rotation.x = -Math.PI / 2; road.position.z = -20; street.add(road);
  const sl = new THREE.PointLight(0xe8e0c8, 30, 14, 1.4); sl.position.set(2, 4, -6); street.add(sl); const slg = glow(0xf0e6cc, 3, 0.9); slg.position.copy(sl.position); street.add(slg); const srain = rainField({ count: 900, area: 14, height: 7, opacity: 0.25 }); srain.visible = false; scene.add(srain);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4, 8), new THREE.MeshStandardMaterial({ color: 0x222222 })); pole.position.set(2.3, 2, -6); street.add(pole);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 5, 10), new THREE.MeshStandardMaterial({ color: 0x4a4638, roughness: 1 })); trunk.position.set(-2.5, 2.5, -9); street.add(trunk);
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6, 1), new THREE.MeshStandardMaterial({ color: 0x2b2e22, roughness: 1, flatShading: true })); crown.position.set(-2.5, 5.6, -9); street.add(crown);
  { const fT = canvasTex(256, 128, (c, w, h) => { noiseCanvas(c, w, h, '#2a2622', 0.08, 1200, rng(41)); for (let x = 10; x < w; x += 42) for (let y = 14; y < h; y += 56) { const lit = (x * 7 + y) % 5 === 0; c.fillStyle = lit ? '#d8b070' : '#0c0a08'; c.fillRect(x, y, 20, 30); } });
    fT.wrapS = THREE.RepeatWrapping; fT.repeat.set(5, 1);
    for (const sx of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(1, 9, 60), new THREE.MeshStandardMaterial({ map: fT, emissive: 0xffffff, emissiveMap: fT, emissiveIntensity: 0.35, roughness: 0.9 })); f.position.set(sx * 5.5, 4.5, -20); street.add(f); } }
  const woman = new THREE.Mesh(figureGeo(0), new THREE.MeshStandardMaterial({ color: 0x3a3532, roughness: 1 })); woman.position.set(0.6, 0, -7); street.add(woman);
  const hum = snd.bed('bandpass', 220, 0.6, 0.06), clink = { t: 0 };
  P.x = 0; P.z = 0.2; P.yaw = Math.PI; P.pitch = -0.1; // seated at the bar end, facing the booth
  let inStreet = false, spoke = false, faceT = 0, faceWho = 'hale', endT = -1;
  at(5, () => { snd.slam(); shutters.forEach(s => s.rotation.y = 0); K.vib(150); lamps.forEach(l => l.intensity = 6); });
  const toStreet = () => { if (inStreet) return; inStreet = true; K.camY = 0; snd.pop(); K.flash([0, 0, 0], 1, 0.25); P.x = 0; P.z = -80; P.yaw = 0; hum.set(0.02); say('A cup has one hole, so to a mathematician it is the same shape as a ring. Everything that passes through the hole is the same thing, seen from a different side.', 9, 'narr'); at(K.t() + 10, () => say('We share the same hole, and one of us has to die for the rest of us to go on.', 7, 'narr')); };
  const toBooth = () => { inStreet = false; snd.pop(); K.flash([0, 0, 0], 1, 0.3); P.x = 0; P.z = 0.95; K.camY = -0.32; P.yaw = Math.PI; P.pitch = -0.6; man.visible = false; dial.visible = true; hum.set(0.06); srain.visible = false; };
  at(36, toStreet); at(58, () => { if (!inStreet) toStreet(); });
  at(60, () => { toBooth(); endT = 0; K.control(false); K.steer({ target: dial.position.clone(), pitch: null }, 1.5); });
  at(66.5, () => { snd.sting(1); K.vib([600, 80, 600]); });
  at(71.5, () => K.wake());
  const tmp = new THREE.Vector3(), cdir = new THREE.Vector3();
  function drawDial(t) {
    const c = dialT.userData.canvas.getContext('2d'), w = 256; c.fillStyle = '#d9d2c0'; c.beginPath(); c.arc(128, 128, 126, 0, TAU); c.fill();
    c.fillStyle = '#222'; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; c.fillRect(128 + Math.sin(a) * 104 - 2, 128 - Math.cos(a) * 104 - 6, 4, 12); }
    // the Fish surfacing in the glass, mouth open
    const k = sstep(62, 67, t); if (k > 0) { c.save(); c.globalAlpha = k; const g = c.createRadialGradient(128, 140, 4, 128, 140, 110 * k + 10); g.addColorStop(0, '#120a08'); g.addColorStop(0.5, '#3b3630'); g.addColorStop(1, 'rgba(60,55,48,0)'); c.fillStyle = g; c.beginPath(); c.arc(128, 140, 120, 0, TAU); c.fill();
      c.fillStyle = '#c07a82'; c.beginPath(); c.ellipse(128, 150, 40 * k + 6, 30 * k + 4, 0, 0, TAU); c.fill(); c.fillStyle = '#050303'; c.beginPath(); c.ellipse(128, 150, 30 * k + 3, 22 * k + 2, 0, 0, TAU); c.fill();
      c.fillStyle = '#d8cfa8'; for (const x of [70, 186]) { c.beginPath(); c.arc(x, 92, 16 * k, 0, TAU); c.fill(); } c.restore(); }
    c.strokeStyle = '#111'; c.lineCap = 'round'; // 03:40
    c.lineWidth = 7; c.beginPath(); c.moveTo(128, 128); c.lineTo(128 + Math.sin(3.67 / 12 * TAU) * 60, 128 - Math.cos(3.67 / 12 * TAU) * 60); c.stroke();
    c.lineWidth = 4; c.beginPath(); c.moveTo(128, 128); c.lineTo(128 + Math.sin(40 / 60 * TAU) * 92, 128 - Math.cos(40 / 60 * TAU) * 92); c.stroke();
    dialT.needsUpdate = true;
  }
  return {
    update(dt, t) {
      // bartender: the same wipe, over and over
      const w = Math.sin(t * 3.2); arm.position.set(-0.8 + w * 0.05, 1.2, -2.25); arm.rotation.z = 1.2 + w * 0.2; glass.position.set(-0.75 + w * 0.06, 1.18, -2.15); glass.rotation.y = t * 2;
      clink.t -= dt; if (clink.t <= 0 && !inStreet) { snd.burst('bandpass', 3800, 8, 0.04, 0.08); clink.t = 1.4 + Math.random(); }
      lamps.forEach((l, i) => l.intensity = (t < 5 ? 9 : 6) * (0.85 + 0.15 * Math.sin(t * 7 + i * 3) * Math.sin(t * 2.3 + i)));
      if (!inStreet) {
        P.x = clamp(P.x, -4.1, 4.1); P.z = clamp(P.z, -3.6, 3.6);
        if (Math.abs(P.x) < 0.6 && P.z < -3.3) toStreet(); // walk out of the door
        faceT -= dt; if (faceT <= 0 && man.visible) { faceWho = faceWho === 'hale' ? 'mara' : 'hale'; man.userData.face.material.map = faces[faceWho]; faceT = faceWho === 'mara' ? 0.35 : 1.4 + Math.random(); } // the face keeps changing
        cam.getWorldDirection(cdir); tmp.subVectors(man.position, cam.position).setY(0).normalize();
        if (!spoke && man.visible && cdir.x * tmp.x + cdir.z * tmp.z > 0.9 && t > 7) { spoke = true; say('“I am you. The oldest story there is.”', 5, 'quote'); snd.sting(0.3); }
      } else {
        P.x = clamp(P.x, -4, 4);
        const off = Math.random() < 0.06; sl.intensity = off ? 2 : 30; slg.visible = !off; srain.visible = true; srain.userData.update(t, cam); // the streetlight flickers
        woman.lookAt(cam.position.x, 0, cam.position.z);
        // the street is a ring: walk on and you come through the tavern door, back into the booth
        if (P.z < -80 - 24 || P.z > -80 + 6) toBooth();
      }
      if (dial.visible) drawDial(t);
    },
  };
}

function coast(K) {
  const { scene, P, at, say, snd, cam } = K;
  scene.background = new THREE.Color(0xa7acaa); scene.fog = new THREE.FogExp2(0xa9aeac, 0.0075);
  K.grade({ mono: 0.35, grain: 0.04, vig: 0.5, aberr: 0.004, tint: [0.98, 1.0, 1.02], red: 0.9 }); // her eyes stained red, clearing
  scene.add(new THREE.HemisphereLight(0xe8eef0, 0x5a5a50, 1.6));
  const sand = new THREE.PlaneGeometry(200, 200, 60, 60); sand.rotateX(-Math.PI / 2); { const p = sand.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setY(i, Math.max(-1.5, z * 0.022) + Math.sin(p.getX(i) * 0.3) * 0.03); } sand.computeVertexNormals(); }
  const salt = canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#8f8a7c'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 9) { c.strokeStyle = `rgba(235,232,220,${0.25 + Math.random() * 0.3})`; c.lineWidth = 1 + Math.random() * 2; c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= w; x += 16) c.lineTo(x, y + Math.sin(x * 0.05 + y) * 3); c.stroke(); } });
  salt.wrapS = salt.wrapT = THREE.RepeatWrapping; salt.repeat.set(30, 30);
  scene.add(new THREE.Mesh(sand, new THREE.MeshStandardMaterial({ map: salt, roughness: 0.9 })));
  const seaU = { uT: { value: 0 } }, seaM = new THREE.MeshStandardMaterial({ color: 0x6f7a79, roughness: 0.3, metalness: 0.0, emissive: 0x3a4040 });
  seaM.onBeforeCompile = sh => { Object.assign(sh.uniforms, seaU); sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n float w1 = sin(position.x * 0.08 + uT * 0.7) * 0.5 + sin(position.y * 0.13 - uT * 0.9 + position.x * 0.03) * 0.4; transformed.z += w1;')
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal = normalize(vec3(-cos(position.x * 0.08 + uT * 0.7) * 0.04, -cos(position.y * 0.13 - uT * 0.9 + position.x * 0.03) * 0.052, 1.0));'); };
  seaM.customProgramCacheKey = () => 'dream-sea';
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 300, 80, 60), seaM); sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.9, -185); scene.add(sea);
  // plants with swollen stems: thin stalks with a bulge, leaning in the wind off the sea
  const r = rng(5), stemG = new THREE.LatheGeometry([...Array(17).keys()].map(i => i / 16).map(y => new THREE.Vector2(0.02 + Math.exp(-Math.pow((y - 0.4) / 0.12, 2)) * 0.09 + (y > 0.97 ? 0.03 : 0), y)), 10);
  const stems = new THREE.InstancedMesh(stemG, new THREE.MeshStandardMaterial({ color: 0x5e6650, roughness: 0.6 }), 220), m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), ee = new THREE.Euler();
  for (let i = 0; i < 220; i++) { const cl = (i / 6 | 0), cx = Math.sin(cl * 12.9) * 22, cz = 2 - ((cl * 7.31) % 1 + 1) % 1 * 40 - (cl % 5) * 3; const x = cx + (r() - 0.5) * 2.5, z = cz + (r() - 0.5) * 2.5; ee.set(-0.15 + (r() - 0.5) * 0.3, r() * TAU, (r() - 0.5) * 0.3); qq.setFromEuler(ee); const h = 0.6 + r() * 1.3; m4.compose(new THREE.Vector3(x, Math.max(-1.5, z * 0.022) - 0.05, z), qq, new THREE.Vector3(0.8 + r() * 0.5, h, 0.8 + r() * 0.5)); stems.setMatrixAt(i, m4); }
  scene.add(stems);
  const fish = createFish({ scale: 2.4, empty: true }); fish.group.position.set(-26, -3.2, -105); fish.group.rotation.y = 0.9; scene.add(fish.group);
  const rain = snd.bed('highpass', 3000, 0.3, 0.12), surf = snd.bed('lowpass', 500, 0.5, 0.1);
  P.x = 0; P.z = 2; P.yaw = 0.1; P.pitch = 0.02;
  [[5, 'I understood then that foresight was not knowledge.', 5], [11, 'It was permission.', 4, 'big'],
   [16.5, 'The Fish had never commanded me. It had only shown me the end and allowed me to decide whether that made my actions necessary.', 8],
   [26, 'For the first time, the world refused to tell me how it ended.', 6], [33, 'I laughed.', 3.5, 'big'],
   [38, 'Not because I was free.', 4], [43, 'But because I was finally responsible.', 6]].forEach(([t, s, d, c]) => at(t, () => say(s, d, c || 'narr')));
  at(14, () => { rain.set(0, 8); }); at(24, () => { surf.set(0, 6); }); // the first silence in the game
  at(33.3, () => snd.laugh());
  at(52, () => K.white(1, 5)); at(58, () => K.wake());
  return {
    update(dt, t) {
      seaU.uT.value = t; fish.update(t, { mouth: 0.1 }); K.grade({ red: Math.max(0, 0.9 - t * 0.03) });
      P.z = Math.max(P.z, -40); K.camY = Math.max(-1.5, P.z * 0.022); // the water's edge
    },
  };
}

// ------------------------------------------------------------------ runtime
const CSS = `
.dz{position:fixed;inset:0;z-index:9999;background:#000;touch-action:none;user-select:none;-webkit-user-select:none;overflow:hidden}
.dz canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.dz .sub{position:absolute;left:5%;right:5%;bottom:calc(14% + env(safe-area-inset-bottom));margin:0 auto;max-width:34em;padding:14px 16px;border-radius:40px;background:radial-gradient(closest-side,rgba(0,0,0,.5),rgba(0,0,0,.28) 70%,transparent);text-align:center;color:#f1ebdf;font:400 clamp(17px,2.3vw,24px)/1.45 Georgia,'Times New Roman',serif;text-shadow:0 1px 6px #000,0 0 2px #000;opacity:0;transition:opacity .9s;pointer-events:none;text-wrap:balance}
.dz .sub.on{opacity:1}.dz .sub.quote{font-style:italic;color:#f2eee6}.dz .sub.big{font-size:clamp(24px,4vw,40px);letter-spacing:.02em;bottom:42%}
.dz .skip{position:absolute;top:max(12px,env(safe-area-inset-top));right:14px;background:none;border:0;color:#ffffff70;font:13px system-ui,sans-serif;padding:10px}
.dz .hint{position:absolute;left:0;right:0;top:12%;text-align:center;color:#ffffff60;font:13px system-ui,sans-serif;transition:opacity 2s;pointer-events:none}
.dz .joy{position:absolute;width:110px;height:110px;margin:-55px 0 0 -55px;border-radius:50%;border:1px solid #ffffff22;display:none;pointer-events:none}
.dz .joy i{position:absolute;left:35px;top:35px;width:40px;height:40px;border-radius:50%;background:#ffffff28}`;

export async function playDream(n, opts = {}) {
  const def = DREAMS[n]; if (!def) return;
  const speed = opts.speed || 1, quality = opts.quality ?? 1;
  if (!document.getElementById('dz-css')) { const s = document.createElement('style'); s.id = 'dz-css'; s.textContent = CSS; document.head.appendChild(s); }
  const root = document.createElement('div'); root.className = 'dz';
  root.innerHTML = '<canvas></canvas><div class="sub"></div><div class="hint">Drag to look · left thumb to walk</div><div class="joy"><i></i></div><button class="skip">skip ›</button>';
  (opts.container || document.body).appendChild(root);
  const cv = root.querySelector('canvas'), sub = root.querySelector('.sub'), joyEl = root.querySelector('.joy'), knob = joyEl.firstElementChild, hint = root.querySelector('.hint');
  setTimeout(() => hint.style.opacity = 0, 4000);
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(72, 1, 0.05, 400); cam.rotation.order = 'YXZ';
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true });
  const G = { tFrom: { value: null }, morph: { value: 0 }, mC: { value: new THREE.Vector2(0.5, 0.5) }, aspect: { value: 1 }, shake: { value: 0 }, mono: { value: 1 }, grain: { value: 0.1 }, vig: { value: 0.7 }, aberr: { value: 0.01 }, tint: { value: new THREE.Vector3(1, 1, 1) }, red: { value: 0 },
    flashC: { value: new THREE.Vector3() }, flash: { value: 0 }, white: { value: 0 }, black: { value: 1 }, warp: { value: 0 }, uT: { value: 0 }, tD: { value: rt.texture } };
  const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: G, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tD, tFrom; uniform float morph, aspect, shake; uniform vec2 mC; uniform float mono, grain, vig, aberr, flash, white, black, warp, uT, red; uniform vec3 tint, flashC; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        vec2 uv = vUv + shake * (vec2(h(vec2(uT, 1.7)), h(vec2(2.3, uT))) - 0.5) * 0.06; vec2 c = uv - 0.5;
        uv += warp * vec2(sin(uv.y * 9.0 + uT * 1.3), cos(uv.x * 7.0 + uT)) * 0.02 * (0.3 + dot(c, c) * 3.0);
        float r2 = dot(c, c);
        vec3 col = vec3(texture2D(tD, uv - c * aberr * (1.0 + r2 * 4.0)).r, texture2D(tD, uv).g, texture2D(tD, uv + c * aberr * (1.0 + r2 * 4.0)).b);
        float l = dot(col, vec3(0.299, 0.587, 0.114));
        float warm = smoothstep(0.06, 0.25, col.r - col.b) * smoothstep(0.02, 0.15, col.r - col.g * 0.9);
        col = mix(col, vec3(l) * tint, mono * (1.0 - warm));
        col *= 1.0 - vig * r2 * 2.4;
        col = mix(col, col * vec3(1.0, 0.35, 0.3) + vec3(0.12, 0.0, 0.0), red * smoothstep(0.08, 0.35, r2));
        if (morph > 0.001) { // the last frame of the ward, melting into the dream from one real detail
          float o = 1.0 - morph; vec2 p = vUv - mC; p.x *= aspect; float d = length(p);
          float n = vn(vUv * vec2(5.0, 7.0) + vec2(0.0, uT * 0.4)) * 0.7 + vn(vUv * 19.0 - uT * 0.3) * 0.3;
          float r = o * o * 1.9, dd = d + (n - 0.5) * 0.24 * (0.4 + o);
          float m = smoothstep(r - 0.12, r + 0.05, dd);
          vec2 fu = vUv - (vUv - mC) * o * 0.22; fu.y += o * 0.18 * n * n; // pulled toward the detail, dripping
          vec3 real = pow(texture2D(tFrom, fu).rgb, vec3(2.2));
          real = mix(real, vec3(dot(real, vec3(0.299, 0.587, 0.114))) * tint, o * 0.7) * (1.0 - o * 0.35);
          real += vec3(1.0, 0.86, 0.62) * exp(-d * d * 30.0) * sin(o * 3.1416) * 1.4; // the detail glows as it opens
          col = mix(col, real, m) + vec3(1.0, 0.82, 0.6) * (1.0 - smoothstep(0.0, 0.09, abs(dd - r))) * sin(o * 3.1416) * 0.3;
        }
        col += (h(vUv * vec2(913.1, 577.3) + fract(uT * 7.13)) - 0.5) * grain * (0.35 + 0.9 * sqrt(max(l, 0.0)));
        col = mix(col, flashC, flash);
        col = mix(col, vec3(1.0), white); col *= 1.0 - black;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }` }));
  const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); postScene.add(post); post.frustumCulled = false;
  function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5) * 0.8 * quality); renderer.setSize(w, h, false); const pr = renderer.getPixelRatio(); rt.setSize(Math.round(w * pr), Math.round(h * pr)); cam.aspect = w / h; G.aspect.value = w / h; cam.fov = w < h ? 76 : 62; cam.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();

  // sound
  let ctx = opts.audioContext; if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } }
  try { ctx && ctx.state === 'suspended' && ctx.resume(); } catch (e) { }
  const snd = ctx ? createSound(ctx) : new Proxy({}, { get: () => () => ({ set() {}, freq() {} }) });

  // input: left side walks, right side looks; mouse drag; WASD
  const P = { x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, ctl: true, bob: 0 }, joy = { id: null, x: 0, y: 0, ox: 0, oy: 0 }, look = { id: null, x: 0, y: 0 }, keys = {};
  root.addEventListener('pointerdown', e => {
    if (e.target.classList.contains('skip')) return; try { ctx && ctx.state === 'suspended' && ctx.resume(); } catch (_) {}
    if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45 && joy.id === null) { joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joyEl.style.cssText = `display:block;left:${e.clientX}px;top:${e.clientY}px`; }
    else if (look.id === null) { look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; }
    root.setPointerCapture(e.pointerId);
  });
  root.addEventListener('pointermove', e => {
    if (e.pointerId === joy.id) { let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy; const d = Math.hypot(dx, dy); if (d > 55) { dx *= 55 / d; dy *= 55 / d; } joy.x = dx / 55; joy.y = dy / 55; knob.style.transform = `translate(${dx}px,${dy}px)`; }
    else if (e.pointerId === look.id && P.ctl) { const k = e.pointerType === 'mouse' ? 0.0035 : 0.005; P.yaw -= (e.clientX - look.x) * k; P.pitch = clamp(P.pitch - (e.clientY - look.y) * k, -1.2, 1.1); look.x = e.clientX; look.y = e.clientY; }
  });
  const up = e => { if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.y = 0; joyEl.style.display = 'none'; knob.style.transform = ''; } if (e.pointerId === look.id) look.id = null; };
  root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
  const kd = e => { keys[e.code] = e.type === 'keydown'; }; addEventListener('keydown', kd); addEventListener('keyup', kd);

  // timeline + toolkit
  let t = 0; const events = []; let steer = null, done = false, subTimer = 0;
  const K = {
    scene, cam, P, snd, t: () => t,
    at(time, fn) { events.push({ time, fn }); events.sort((a, b) => a.time - b.time); },
    say(text, d = 5, cls = 'narr') { sub.className = 'sub ' + cls; sub.textContent = text; void sub.offsetWidth; sub.classList.add('on'); subTimer = d; },
    grade(o) { for (const k in o) { if (k === 'tint') G.tint.value.fromArray(o.tint); else if (G[k]) G[k].value = o[k]; } },
    flash(c, a, decay = 0.3) { G.flashC.value.fromArray(c); G.flash.value = a; K._fd = decay; },
    black(a, dur = 0.5) { K._black = { to: a, rate: 1 / Math.max(dur, 0.01) }; },
    white(a, dur = 1) { K._white = { to: a, rate: 1 / Math.max(dur, 0.01) }; },
    warp(a, dur = 2) { K._warp = { to: a, rate: 1 / dur }; },
    control(on) { P.ctl = on; },
    steer(s, dur) { steer = { ...s, rate: 1 / dur }; },
    nudge() { P.nudge = 0.35; opts.onNudge && opts.onNudge(); },
    vib(p) { if (opts.vibrate !== false) try { navigator.vibrate && navigator.vibrate(p); } catch (e) { } },
    wake() { if (!K._wake) K._wake = { t: 0 }; },
  };
  const S = def.setup(K);
  // the way in: the game's last frame (opts.from: a canvas, image, or a function that renders and returns one) melts into the dream
  let src = opts.from; try { if (typeof src === 'function') src = src(); } catch (e) { src = null; }
  if (src && (src.width || src.videoWidth)) {
    const sw = src.width || src.videoWidth, sh = src.height || src.videoHeight, k = Math.min(1, 640 / Math.max(sw, sh));
    const fc = document.createElement('canvas'); fc.width = Math.max(2, Math.round(sw * k)); fc.height = Math.max(2, Math.round(sh * k));
    try { fc.getContext('2d').drawImage(src, 0, 0, fc.width, fc.height); G.tFrom.value = new THREE.CanvasTexture(fc); G.morph.value = 1; G.black.value = 0; } catch (e) { G.tFrom.value = null; }
  }
  if (!G.tFrom.value) K.black(0, 2.5);
  const ENTER = opts.enterDur || 4.5; G.mC.value.fromArray(def.enter || [0.5, 0.5]);

  return new Promise(resolve => {
    let last = performance.now(), raf = 0, skipped = false;
    root.querySelector('.skip').onclick = e => { e.stopPropagation(); K.wake(); };
    const end = () => {
      done = true; cancelAnimationFrame(raf); snd.stopAll && snd.stopAll(0.2);
      removeEventListener('resize', resize); removeEventListener('keydown', kd); removeEventListener('keyup', kd);
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); });
      if (G.tFrom.value) G.tFrom.value.dispose();
      rt.dispose(); renderer.dispose(); try { renderer.forceContextLoss(); } catch (e) { }
      root.remove(); resolve();
    };
    // the way out: a jolt awake. Flash, gasp, shake; the game is set up for what comes next behind the flash, which then burns off
    let waking = false;
    const wakeUp = async () => {
      if (waking) return; waking = true;
      const [r, g, b] = def.wake || [1, 1, 1], after = document.createElement('div');
      after.style.cssText = `position:fixed;inset:0;z-index:10000;pointer-events:none;background:rgb(${r * 255 | 0},${g * 255 | 0},${b * 255 | 0});opacity:1`;
      (opts.container || document.body).appendChild(after);
      try { opts.onWake && await opts.onWake(); } catch (e) { console.error(e); }
      end();
      requestAnimationFrame(() => requestAnimationFrame(() => { after.style.transition = `opacity ${def.soft ? 2.2 : 1.1}s cubic-bezier(.2,.7,.3,1)`; after.style.opacity = 0; }));
      setTimeout(() => after.remove(), 2600);
    };
    const fwd = new THREE.Vector3();
    let frames = 0;
    const frame = now => {
      if (done) return; raf = requestAnimationFrame(frame);
      const rdt = Math.min(0.05, (now - last) / 1000); last = now;
      step(rdt * speed, rdt); render(); frames++;
      if (opts.debug) { window.__frames = frames; window.__dzT = t; window.__dzInfo = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; }
      if (K._wake && K._wake.t >= (def.soft ? 0.6 : 0.32)) wakeUp(); else if (t >= def.dur) K.wake();
    };
    if (opts.debug) window.__dzP = P;
    if (opts.debug) window.__dzSeek = T => { while (t < T && t < def.dur - 0.1) step(1 / 30, 1 / 30); };
    renderer.info.autoReset = false;
    const render = () => { renderer.info.reset(); renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null); renderer.render(postScene, postCam); };
    const step = (dt, rdt) => {
      t += dt;
      while (events.length && events[0].time <= t) { const ev = events.shift(); try { ev.fn(); } catch (e) { console.error(e); } }
      // movement: slow, heavy dream walk
      let mx = joy.x + ((keys.KeyD || keys.ArrowRight) ? 1 : 0) - ((keys.KeyA || keys.ArrowLeft) ? 1 : 0), my = joy.y + ((keys.KeyS || keys.ArrowDown) ? 1 : 0) - ((keys.KeyW || keys.ArrowUp) ? 1 : 0);
      if (!P.ctl) { mx = 0; my = 0; }
      const m = Math.min(1, Math.hypot(mx, my)), sp = 1.15 * m;
      if (m > 0.05) { const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw); P.x += (rx * mx - fx * my) / Math.max(m, 1) * sp * dt; P.z += (rz * mx - fz * my) / Math.max(m, 1) * sp * dt; P.bob += dt * sp * 5.2; }
      if (P.vx) { P.x += Math.cos(P.yaw + Math.PI / 2) * 0 + P.vx * dt * 0.9; P.vx = damp(P.vx, 0, 2, dt); }
      if (steer) { // the dream takes the camera
        let ty = steer.yaw, tp = steer.pitch;
        if (steer.target) { fwd.set(steer.target.x - P.x, steer.target.y - 1.55, steer.target.z - P.z); ty = Math.atan2(-fwd.x, -fwd.z); tp = Math.atan2(fwd.y, Math.hypot(fwd.x, fwd.z)); }
        if (ty !== undefined && ty !== null) P.yaw += angDiff(ty, P.yaw) * (1 - Math.exp(-steer.rate * 2 * dt));
        if (tp !== undefined && tp !== null) P.pitch += (tp - P.pitch) * (1 - Math.exp(-steer.rate * 2 * dt));
      }
      if (P.nudge) { P.nudge = Math.max(0, P.nudge - dt * 0.8); }
      S.update(dt, t);
      cam.position.set(P.x, (K.camY || 0) + 1.55 + Math.sin(P.bob) * 0.025, P.z);
      cam.rotation.set(P.pitch - (P.nudge || 0) * 0.8, P.yaw, Math.sin(P.bob * 0.5) * 0.01 + Math.sin(t * 0.37) * 0.006);
      // fades
      if (K._fd) G.flash.value = Math.max(0, G.flash.value - dt / K._fd * (K._fd > 0 ? 1 : 0));
      for (const [k, u] of [['_black', G.black], ['_white', G.white], ['_warp', G.warp]]) { const f = K[k]; if (f) { u.value += clamp(f.to - u.value, -f.rate * dt, f.rate * dt); } }
      if (subTimer > 0) { subTimer -= rdt; if (subTimer <= 0) sub.classList.remove('on'); }
      G.uT.value = t;
      if (G.morph.value > 0) { G.morph.value = Math.max(0, 1 - t / ENTER); if (G.morph.value === 0 && G.tFrom.value) { G.tFrom.value.dispose(); } }
      if (K._wake) {
        const w = K._wake; if (w.t === 0) { sub.style.transition = 'none'; sub.classList.remove('on'); snd.stopAll(0.03); if (!def.soft) { snd.gasp && snd.gasp(); K.vib([90, 40, 220]); } G.flashC.value.fromArray(def.wake || [1, 1, 1]); K._fd = 0; }
        w.t += rdt; const k = clamp(w.t / (def.soft ? 0.6 : 0.3), 0, 1);
        G.flash.value = Math.max(G.flash.value, def.soft ? k : k * k); G.shake.value = def.soft ? 0 : (1 - k * 0.5) * 1.2; P.pitch += def.soft ? 0 : rdt * 2.2; // the head snaps up
        G.black.value = def.soft ? G.black.value : G.black.value * (1 - k);
      }
    };
    raf = requestAnimationFrame(frame);
  });
}
export const DREAM_COUNT = 5;
