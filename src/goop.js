// Fish goop (poison status) + megalophobia (the Fish seen only as scale). One module, created with a ctx from main.js:
//   ctx = { scene, camera, G, P, A, api, world: () => world, sub, realWait, teleport(x,z,yaw), floorAt }
// main.js calls goop.tick(dt) after world.update, goop.onNight(n) after a night is built, multiplies walking by goop.moveMul(),
// adds goop.fov() to the camera fov, calls goop.camFx(camera) after mv.applyCamera, and goop.smearPhone(ctx2d,W,H) at the end of drawPhone.
//
// 1. GOOP: oily black-green slime decals (instanced, one draw call) on the ward (nights 3-4: a few; night 5: many, plus a trail
//    that follows the Fish's shadow). Standing in them builds `poison` (0..1). It is never shown as a bar: sticky wet steps, slower
//    walking, veins creeping in from the screen edges, pulsing vision and sway, muffled hearing, black coughs, a smeared phone,
//    a stamina hit. It decays slowly. Torch and running water do not cure it. At 1 you collapse and lose time.
// 2. MEGALO (night 5 poolrooms): the deep end of the Long Pool becomes a shaft (a parallax void quad that reads as a hole in the
//    floor) with something far wider than the room passing through it, and a blind white eye that opens a long way down. Passes
//    come with sub-bass, a dropping then surging water level, and a dolly-zoom when you look down into it.
import * as THREE from 'three';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------------------------------------- shaders
const GOOP_V = `
attribute float aSeed; varying vec2 vUv; varying float vSeed; varying vec3 vW; varying float vFogDepth;
void main(){ vUv = uv; vSeed = aSeed; vec4 wp = modelMatrix * instanceMatrix * vec4(position,1.); vW = wp.xyz;
  vec4 mvPosition = viewMatrix * wp; vFogDepth = -mvPosition.z; gl_Position = projectionMatrix * mvPosition; }`;
const GOOP_F = `
uniform float uTime; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; uniform float uTone;
varying vec2 vUv; varying float vSeed; varying vec3 vW; varying float vFogDepth;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
void main(){
  vec2 p = vUv*2.-vec2(1.); float r = length(p), a = atan(p.y, p.x + 1e-5);   // atan(0,0) is undefined: NaN on some GPUs
  float edge = .62 + .22*n(vec2(a*1.3+vSeed*9., vSeed*3.)) + .13*n(vec2(a*4.+vSeed*5., 2.)) + .05*n(p*9.+vSeed);
  float m = 1. - smoothstep(edge-.07, edge, r);
  if(m < .01) discard;
  vec3 V = normalize(cameraPosition - vW);
  float fres = 1. - clamp(V.y,0.,1.);
  float flow = n(p*3.+vec2(uTime*.05, vSeed*7.)) + .5*n(p*8.-uTime*.04);
  float t = flow*1.6 + fres*1.8 + vSeed;
  vec3 irid = .5 + .5*cos(6.2831*(t + vec3(.0,.33,.67)));
  irid = mix(vec3(.02,.09,.05), irid*vec3(.3,.7,.5), .4);       // green-black with oily petrol sheen
  float rim = smoothstep(edge-.22, edge-.02, r);
  vec3 col = mix(vec3(.004,.012,.008), irid*.3, rim*.8 + fres*.22*flow);
  col += vec3(.02,.07,.03) * pow(1.-r, 3.) * n(p*5.+uTime*.08);
  float al = m * (.93 - .1*rim) * uTone;
  float f = clamp((vFogDepth - fogNear)/(fogFar - fogNear), 0., 1.);
  gl_FragColor = vec4(mix(col, fogColor, f), al);
}`;
const ABY_V = `varying vec3 vW; varying vec2 vUv; void main(){ vUv=uv; vec4 w = modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;
const ABY_F = `
uniform float uOpen, uTime, uPass, uEye, uPassX, uTone; uniform vec2 uC; uniform vec2 uHalf; varying vec3 vW; varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fishMask(vec2 q, float L, float W){      // q: along (x) / across (y) the body; 1 inside the silhouette
  float u = q.x / L;                           // -0.5 tail .. +0.5 head
  float body = step(-.28, u) * step(u, .5) * (1. - smoothstep(0., 1., abs(q.y)/(W*.5*pow(clamp(sin(3.14159*(u+.28)/.78),0.,1.),.55)+1e-3)));
  float stalk = step(-.4, u) * step(u, -.26) * step(abs(q.y), W*.1);
  float tu = (-.26 - u)/.34;                   // tail fin flares out behind the stalk
  float fin = step(-.62, u) * step(u, -.34) * step(abs(q.y), W*(.12 + .42*clamp((-.34-u)/.28,0.,1.)) * (1. - .35*smoothstep(.8,1.,(-.34-u)/.28)));
  float dors = step(-.1, u) * step(u, .12) * step(0., q.y) * step(q.y, W*.5 + W*.35*sin(3.14159*(u+.1)/.22));
  return clamp(body + stalk + fin + dors, 0., 1.);
}
void main(){
  vec3 d = normalize(vW - cameraPosition);
  float dn = max(.08, -d.y);
  // layer 1: the thing passing, a long way down
  float D1 = 28.; vec2 hit1 = vW.xz + d.xz * (D1 / dn);
  float L = 150., W = 64.;
  vec2 c = vec2(uC.x + mix(-170., 170., uPassX), uC.y - 6.*sin(uPassX*3.1)); vec2 q = hit1 - c; q = vec2(q.x, q.y + .12*q.x*sin(uTime*.4+q.x*.01));
  float fm = 0.; for (int i=0;i<4;i++){ vec2 o = vec2(i<2?-1.:1., (i==0||i==3)?-1.:1.) * 3.5; fm += fishMask(vec2(-(q.x+o.x), q.y+o.y), L, W); } fm = smoothstep(.2,.9,fm*.25) * uPass;
  // layer 2: murk and slow caustics, and the eye
  float D2 = 60.; vec2 hit2 = vW.xz + d.xz * (D2 / dn);
  float cs = n(hit1*.035 + uTime*.03) * n(hit1*.07 - uTime*.025);
  vec3 col = mix(vec3(.01,.05,.05), vec3(.16,.36,.31), clamp(cs*2.2,0.,1.)) * (.35 + .65*dn);
  float hh = max(.8, cameraPosition.y - vW.y); vec2 ec = uC + (uC - cameraPosition.xz) * (D2 / hh); vec2 e = (hit2 - ec) / vec2(105., 105.*max(.02,uEye)); float er = length(e);
  float inEye = (1. - smoothstep(.9, 1., er)) * step(.03, uEye);
  vec3 sc = mix(vec3(.62,.7,.62), vec3(.2,.26,.22), smoothstep(.2,.95,er));
  sc *= .6 + .5*n(e*7.+3.);  sc -= vec3(.3,.25,.25)*smoothstep(.7,.95, n(vec2(atan(e.y,e.x)*6., er*3.)));
  sc = mix(sc, vec3(.03,.05,.04), smoothstep(.85,1.,er));
  col += vec3(.1,.2,.16) * exp(-er*er*.6) * step(.03,uEye) * uEye;
  col = mix(col, sc * (.9 + .3*sin(uTime*.7)), inEye * .97);
  col = mix(col, vec3(0.), fm * (1. - inEye*.0));
  col += vec3(.03,.07,.06) * smoothstep(.0,.2, fm*(1.-fm) ) * 0.;
  // the hole: soft rounded edge so the tile floor seems to fall away
  vec2 lp = (vW.xz - uC) / uHalf; float ed = max(abs(lp.x), abs(lp.y));
  float ring = smoothstep(1., .8, ed);
  float rim = smoothstep(.9, .55, ed);
  col = mix(vec3(.0,.004,.003), col, rim);                          // dark throat before the void proper
  gl_FragColor = vec4(col * uTone, ring * uOpen);
}`;

// ---------------------------------------------------------------------------------------------- module
export function createGoop(ctx) {
  const { scene, camera, G, P, A, api } = ctx;
  const world = () => ctx.world();
  const $ = id => document.getElementById(id);
  const gentle = () => !!G.gentle;
  const S = { poison: 0, shown: 0, inGoop: 0, t: 0, cough: 8, foot: 0, safe: null, safeT: 0, collapsing: false, lines: 0, lowK: 1, night: 0,
    pass: { on: false, t: 0, next: 22, dur: 18, off: 0, snd: null, told: 0 }, eye: 0, abyss: 0, dolly: 0, lastFish: null };
  const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);

  // ------------------------------------------------------------------ goop decals (one InstancedMesh)
  const MAXB = 170;
  const gGeo = new THREE.PlaneGeometry(1, 1); gGeo.rotateX(-Math.PI / 2);
  const seedA = new THREE.InstancedBufferAttribute(new Float32Array(MAXB), 1); gGeo.setAttribute('aSeed', seedA);
  const gMat = new THREE.ShaderMaterial({
    vertexShader: GOOP_V, fragmentShader: GOOP_F, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { uTime: { value: 0 }, uTone: { value: 1 }, fogColor: { value: new THREE.Color(0) }, fogNear: { value: 1 }, fogFar: { value: 60 } } });
  const goop = new THREE.InstancedMesh(gGeo, gMat, MAXB); goop.count = 0; goop.frustumCulled = false; goop.renderOrder = 4; scene.add(goop);
  let blobs = [];                                   // { x, z, sx, sz, rot, y, on }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  function surfaceY(x, z) {
    const w = world(); let y = ctx.floorAt(x, z);
    if (G.night >= 5 && w.level !== undefined && w.depthAt && w.depthAt(x, z) > 0.02) y = w.level;   // it floats on the water
    return y + .025;
  }
  function writeBlob(i) {
    const b = blobs[i]; b.y = surfaceY(b.x, b.z);
    _q.setFromAxisAngle(_up, b.rot); _s.set(b.on ? b.sx : 0.0001, 1, b.on ? b.sz : 0.0001); _p.set(b.x, b.y, b.z);
    _m.compose(_p, _q, _s); goop.setMatrixAt(i, _m);
  }
  function addBlob(x, z, sx, sz = sx, rot = rnd(0, 6.28)) {
    if (blobs.length >= MAXB) blobs.shift();         // ring: oldest goes (dynamic Fish trail)
    const w = world(); if (w.collide) { const c = w.collide(x, z, .2); if (Math.hypot(c.x - x, c.z - z) > .12) return false; }
    blobs.push({ x, z, sx, sz, rot, y: 0, on: true }); return true;
  }
  function rebuild() {
    goop.count = blobs.length;
    for (let i = 0; i < blobs.length; i++) { writeBlob(i); seedA.array[i] = (blobs[i].x * 13.7 + blobs[i].z * 7.3) % 1 + i * .37; }
    goop.instanceMatrix.needsUpdate = true; seedA.needsUpdate = true;
  }
  function pool(x, z, r, n = 5) { addBlob(x, z, r * 2.2, r * 1.9); for (let k = 0; k < n; k++) { const a = rnd(0, 6.28), d = r * rnd(.5, 1.2); addBlob(x + Math.cos(a) * d, z + Math.sin(a) * d, r * rnd(.7, 1.3), r * rnd(.6, 1.1)); } }
  function trail(x0, z0, x1, z1, r = .45, step = .9) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.floor(L / step)), ang = Math.atan2(x1 - x0, z1 - z0);
    for (let k = 0; k <= n; k++) { const u = k / n, jx = rnd(-.25, .25), jz = rnd(-.25, .25); addBlob(x0 + (x1 - x0) * u + jx, z0 + (z1 - z0) * u + jz, r * rnd(.7, 1.5), r * rnd(1.2, 2.4), ang + rnd(-.3, .3)); }
  }
  // streaks leaking out beneath a door
  function underDoor(x, z, alongX) { for (let k = 0; k < 3; k++) addBlob(x + (alongX ? rnd(-.5, .5) : rnd(.3, 1.2)), z + (alongX ? rnd(.3, 1.2) : rnd(-.5, .5)), rnd(.5, 1.0), rnd(.4, .8)); }

  function populate(n) {
    blobs = []; const w = world(), pl = w.places || {}, ok = p => p && Math.abs(p.x) < 5e4;
    if (n === 3 || n === 4) {
      const sl = pl.sluice; if (ok(sl)) { pool(sl.x, sl.z, .9, 4); }
      const tgt = [pl.station, pl.dayroom, pl.gallery, pl.hale1].filter(ok);
      const nt = n === 3 ? 1 : 3;
      for (let i = 0; i < nt && i < tgt.length; i++) { const s = ok(sl) ? sl : tgt[0]; trail(s.x, s.z, tgt[i].x, tgt[i].z, .4); if (n === 4) pool(tgt[i].x + rnd(-1, 1), tgt[i].z + rnd(-1, 1), .5, 3); }
      if (ok(pl.room12) && n === 4) underDoor(pl.room12.x - 1.5, pl.room12.z, false);
    } else if (n === 5) {
      // corridor: a pool every ~14 m near the drains; a long smear down the middle
      for (let z = -6; z > -122; z -= 14) { pool(rnd(-1.8, 1.8), z - rnd(0, 6), rnd(.6, 1.1), 3); }
      trail(0, -76, -7, -77, .5); trail(-7, -77, -14, -80, .6);
      // the pool hall: wide slicks over the water, thickest toward the deep end
      for (let i = 0; i < 12; i++) pool(rnd(-21, -11), rnd(-114, -80), rnd(.7, 1.4), 3);
      for (let z = -78; z > -112; z -= 3) addBlob(-16 + rnd(-3, 3), z, rnd(1.5, 3), rnd(1.5, 4));
      if (pl.window) underDoor(pl.window.x + 1, pl.window.z, false);
      if (pl.inkdoor) underDoor(pl.inkdoor.x + 1, pl.inkdoor.z, true);
      if (pl.glasshouse) pool(pl.glasshouse.x, pl.glasshouse.z, 1.2, 4);
    }
    rebuild();
  }
  // where the Fish's shadow has passed it leaves a slick
  function fishTrail() {
    const f = world().fish; if (!f || G.night < 5) return;
    if (f.vis > .25) { const l = S.lastFish; if (!l || Math.hypot(f.x - l.x, f.z - l.z) > 2.6) { S.lastFish = { x: f.x, z: f.z }; if (addBlob(f.x, f.z, rnd(1.4, 2.4), rnd(1.0, 1.8), f.heading || 0)) rebuild(); } }
  }

  // ------------------------------------------------------------------ poison state
  function overGoop() {
    let m = 0;
    for (const b of blobs) { if (!b.on) continue; const r = Math.min(b.sx, b.sz) * .36, d = Math.hypot(P.x - b.x, P.z - b.z); if (d < r + .15) m = Math.max(m, 1 - d / (r + .15) * .5); }
    return m;
  }

  // ------------------------------------------------------------------ audio
  const au = { low: null, lp: null, bass: null };
  function ac() { const c = A.context; return c && c.state === 'running' ? c : null; }
  function setupLowpass() {
    if (au.lp) return; const c = ac(); if (!c || !A._debug) return;
    try { const d = A._debug(); if (!d.comp) return; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 20000; lp.Q.value = .5;
      d.comp.disconnect(); d.comp.connect(lp); lp.connect(c.destination); au.lp = lp; } catch (_) { au.lp = null; }
  }
  let nbuf = null;
  const noise = c => { if (!nbuf) { nbuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } const s = c.createBufferSource(); s.buffer = nbuf; s.loop = true; return s; };
  function squelch(v) {
    const c = ac(); if (!c) return; const t = c.currentTime, o = noise(c), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.Q.value = 3.5; f.frequency.setValueAtTime(900 + rnd(0, 300), t); f.frequency.exponentialRampToValueAtTime(110, t + .22);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.2 * v, t + .015); g.gain.exponentialRampToValueAtTime(.001, t + .3);
    o.connect(f); f.connect(g); g.connect(c.destination); o.start(t, Math.random()); o.stop(t + .35);
    const o2 = c.createOscillator(), g2 = c.createGain(); o2.type = 'sine'; o2.frequency.setValueAtTime(240, t + .12); o2.frequency.exponentialRampToValueAtTime(70, t + .3);   // the pull as the foot lifts
    g2.gain.setValueAtTime(0, t + .1); g2.gain.linearRampToValueAtTime(.09 * v, t + .13); g2.gain.exponentialRampToValueAtTime(.001, t + .32); o2.connect(g2); g2.connect(c.destination); o2.start(t + .1); o2.stop(t + .35);
  }
  function coughSnd() {
    const c = ac(); if (!c) return; const t = c.currentTime;
    for (let k = 0; k < 3; k++) { const o = noise(c), f = c.createBiquadFilter(), g = c.createGain(), t0 = t + k * .17;
      f.type = 'bandpass'; f.frequency.value = 650 - k * 120; f.Q.value = 1.2; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.3 - k * .06, t0 + .02); g.gain.exponentialRampToValueAtTime(.001, t0 + .15);
      o.connect(f); f.connect(g); g.connect(c.destination); o.start(t0, Math.random()); o.stop(t0 + .2); }
    const o = noise(c), f = c.createBiquadFilter(), g = c.createGain(), t0 = t + .6;           // then the wet gurgle of what comes up
    f.type = 'lowpass'; f.frequency.setValueAtTime(500, t0); f.frequency.exponentialRampToValueAtTime(90, t0 + .7); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.16, t0 + .1); g.gain.exponentialRampToValueAtTime(.001, t0 + .8);
    o.connect(f); f.connect(g); g.connect(c.destination); o.start(t0, Math.random()); o.stop(t0 + .85);
  }
  // sub-bass of something enormous displacing the water: sine 29/43 Hz + a lowpassed rumble, swelling and dying over `dur`
  function bassPass(dur) {
    const c = ac(); if (!c) return null; const t = c.currentTime, master = c.createGain(); master.gain.value = 0; master.connect(c.destination);
    const nodes = [];
    for (const [fr, a] of [[28.5, .55], [43, .3], [57.5, .12]]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(fr * 1.3, t); o.frequency.linearRampToValueAtTime(fr * .82, t + dur * .55); o.frequency.linearRampToValueAtTime(fr * 1.1, t + dur);
      g.gain.value = a; o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 1); nodes.push(o); }
    const n = noise(c), lf = c.createBiquadFilter(), ng = c.createGain(); lf.type = 'lowpass'; lf.frequency.value = 110; ng.gain.value = .5; n.connect(lf); lf.connect(ng); ng.connect(master); n.start(t); n.stop(t + dur + 1);
    const pk = gentle() ? .55 : 1;
    master.gain.setValueAtTime(0, t); master.gain.linearRampToValueAtTime(.5 * pk, t + dur * .45); master.gain.linearRampToValueAtTime(.62 * pk, t + dur * .6); master.gain.linearRampToValueAtTime(0, t + dur);
    // the surge as it goes by: a slosh of water
    const sl = noise(c), sf = c.createBiquadFilter(), sg = c.createGain(); sf.type = 'bandpass'; sf.frequency.setValueAtTime(260, t + dur * .55); sf.frequency.linearRampToValueAtTime(700, t + dur * .75); sf.Q.value = .8;
    sg.gain.setValueAtTime(0, t + dur * .5); sg.gain.linearRampToValueAtTime(.22 * pk, t + dur * .65); sg.gain.linearRampToValueAtTime(0, t + dur * .95); sl.connect(sf); sf.connect(sg); sg.connect(c.destination); sl.start(t); sl.stop(t + dur + 1);
    return master;
  }

  // ------------------------------------------------------------------ overlay: veins creeping in from the edges
  const cv = document.createElement('canvas'); cv.id = 'goopveins'; cv.width = 480; cv.height = 270;
  Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: 7, opacity: 0 });
  document.body.appendChild(cv); const g2 = cv.getContext('2d');
  const veins = [];
  (function makeVeins() {
    const W = cv.width, H = cv.height;
    for (let i = 0; i < 34; i++) {
      const side = i % 4, u = Math.random(); let x = side === 0 ? u * W : side === 1 ? W : side === 2 ? u * W : 0, y = side === 0 ? 0 : side === 1 ? u * H : side === 2 ? H : u * H;
      const ang0 = Math.atan2(H / 2 - y, W / 2 - x) + rnd(-.6, .6), pts = [[x, y]], len = rnd(.18, .5) * Math.min(W, H) * 1.4; let a = ang0, px = x, py = y; const br = [];
      for (let s = 0; s < 22; s++) { a += rnd(-.45, .45); px += Math.cos(a) * len / 22; py += Math.sin(a) * len / 22; pts.push([px, py]); if (s > 4 && s % 5 === 0 && Math.random() < .7) { const bp = []; let bx = px, by = py, ba = a + rnd(-1.2, 1.2); for (let k = 0; k < 7; k++) { ba += rnd(-.5, .5); bx += Math.cos(ba) * len / 60; by += Math.sin(ba) * len / 60; bp.push([bx, by]); } br.push({ at: s, pts: bp }); } }
      veins.push({ pts, br, th: rnd(1.1, 2.8), th0: u, delay: rnd(0, .55) });
    }
  })();
  function drawVeins(p, t) {
    const W = cv.width, H = cv.height; g2.clearRect(0, 0, W, H); if (p < .06) return;
    const g = gentle(), pulse = g ? 0 : .5 + .5 * Math.sin(t * (2.2 + p * 2.5)), k = g ? .55 : 1;
    const gr = g2.createRadialGradient(W / 2, H / 2, H * (.62 - p * .22), W / 2, H / 2, H * (1.0 + .15 * pulse));
    gr.addColorStop(0, 'rgba(2,10,5,0)'); gr.addColorStop(1, `rgba(1,8,4,${(.35 + .5 * p) * k})`); g2.fillStyle = gr; g2.fillRect(0, 0, W, H);
    g2.lineCap = 'round'; g2.lineJoin = 'round';
    for (const v of veins) {
      const grow = clamp((p - v.delay * .6) / (1 - v.delay * .6)) * (1 + .03 * pulse); if (grow <= 0) continue;
      const n = Math.max(2, Math.floor(v.pts.length * clamp(grow))); const th = v.th * (.5 + p * .9) * (g ? .6 : 1) * (1 + .25 * pulse);
      g2.strokeStyle = `rgba(3,14,7,${(.55 + .35 * p) * k})`; g2.lineWidth = th; g2.beginPath(); g2.moveTo(v.pts[0][0], v.pts[0][1]); for (let i = 1; i < n; i++) g2.lineTo(v.pts[i][0], v.pts[i][1]); g2.stroke();
      g2.strokeStyle = `rgba(40,110,60,${.18 * p * k})`; g2.lineWidth = Math.max(1, th * .25); g2.beginPath(); g2.moveTo(v.pts[0][0], v.pts[0][1]); for (let i = 1; i < n; i++) g2.lineTo(v.pts[i][0], v.pts[i][1]); g2.stroke();
      for (const b of v.br) if (b.at < n) { g2.strokeStyle = `rgba(3,14,7,${.5 * k})`; g2.lineWidth = Math.max(1, th * .4); g2.beginPath(); g2.moveTo(v.pts[b.at][0], v.pts[b.at][1]); for (const q of b.pts) g2.lineTo(q[0], q[1]); g2.stroke(); }
    }
  }
  let veinT = 0;

  // ------------------------------------------------------------------ the abyss (night 5): a hole in the floor of the deep end
  const aby = { mesh: null, mat: null, cx: -16, cz: -105, hx: 3.9, hz: 8.4, y: -.97 };
  function buildAbyss() {
    dropAbyss(); const w = world(); if (G.night < 5 || !w.fish) return;
    aby.mat = new THREE.ShaderMaterial({ vertexShader: ABY_V, fragmentShader: ABY_F, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      uniforms: { uOpen: { value: 0 }, uTime: { value: 0 }, uPass: { value: 0 }, uEye: { value: 0 }, uPassX: { value: 0 }, uTone: { value: 1 }, uC: { value: new THREE.Vector2(aby.cx, aby.cz) }, uHalf: { value: new THREE.Vector2(aby.hx, aby.hz) } } });
    const g = new THREE.PlaneGeometry(aby.hx * 2, aby.hz * 2); g.rotateX(-Math.PI / 2);
    aby.mesh = new THREE.Mesh(g, aby.mat); aby.mesh.position.set(aby.cx, aby.y, aby.cz); aby.mesh.renderOrder = 3; aby.mesh.frustumCulled = false; scene.add(aby.mesh);
  }
  function dropAbyss() { if (aby.mesh) { scene.remove(aby.mesh); aby.mesh.geometry.dispose(); aby.mat.dispose(); aby.mesh = null; } }

  // ------------------------------------------------------------------ collapse
  async function collapse() {
    if (S.collapsing) return; S.collapsing = true; const ov = $('overlay'), g = gentle();
    G.paused = true; A.sting && A.sting('shock'); if (ctx.haptic) ctx.haptic([300, 80, 300]);
    ov.className = 'on black'; if (g) ov.style.transition = 'none';
    await ctx.realWait(1.2);
    if (S.safe && ctx.teleport) ctx.teleport(S.safe.x, S.safe.z, P.yaw);
    for (const b of blobs) if (Math.hypot(b.x - P.x, b.z - P.z) < 3.2) b.on = false;     // you crawled out of it
    rebuild();
    ov.className = ''; if (g) setTimeout(() => { ov.style.transition = ''; }, 50); G.paused = false; S.poison = .38; S.shown = .38;
    G.t += 25; G.battery = Math.max(0, G.battery - 6); P.sweat = Math.min(1, P.sweat + .3); P.fear = Math.min(1, P.fear + .3);
    ctx.sub(['Your knees go. The floor is warm against your cheek, and it breathes with you.', 'There is something in the veins of your wrists. It is humming.', 'You lost twenty-five minutes. Your mouth tastes of the pool.'], '', 3);
    S.collapsing = false;
  }

  // ------------------------------------------------------------------ per frame
  const COUGH = ['You cough. It comes up black and warm.', 'Something small and slick leaves your throat.', 'You taste the pool, from the inside.', 'The cough brings up a thread of dark water. It is still moving.'];
  function tick(dt) {
    S.t += dt; gMat.uniforms.uTime.value = S.t; const sc = scene.fog; if (sc) { gMat.uniforms.fogColor.value.copy(sc.color); gMat.uniforms.fogNear.value = sc.near; gMat.uniforms.fogFar.value = sc.far; }
    gMat.uniforms.uTone.value = gentle() ? .8 : 1;
    const w = world(); if (G.night >= 5) fishTrail();
    // exposure
    const og = overGoop(), inWet = w.inWater && w.inWater(P.x, P.z);
    S.inGoop += (og - S.inGoop) * Math.min(1, dt * 6);
    if (og > 0) S.poison = Math.min(1, S.poison + dt * .075 * (.6 + og * .6) * (inWet ? 1.15 : 1));
    else S.poison = Math.max(0, S.poison - dt * .011);                         // slow: ~90 s from full. Torch and running water do nothing.
    S.shown += (S.poison - S.shown) * Math.min(1, dt * 1.2); const p = S.shown;
    if (og === 0 && S.poison < .25) { S.safeT -= dt; if (S.safeT <= 0) { S.safeT = 1; S.safe = { x: P.x, z: P.z }; } }
    // body and senses
    if (p > .03) { P.ex = Math.max(P.ex, p * .55); P.sweat = Math.min(1, P.sweat + dt * p * .01); P.fear = Math.min(1, P.fear + dt * p * .004); }
    if (!au.lp) setupLowpass();
    if (au.lp) { const c = ac(); const f = 20000 * Math.pow(650 / 20000, gentle() ? p * .6 : p); if (c) au.lp.frequency.setTargetAtTime(Math.max(500, f), c.currentTime, .3); }
    $('vig') && p > .05 && ($('vig').style.filter = `hue-rotate(${p * 40}deg)`);
    // sticky steps
    const ph = Math.floor((P.bob || 0) / Math.PI); if (ph !== S.foot) { S.foot = ph; if (P.speed01 > .1 && (S.inGoop > .02 || p > .12)) squelch(clamp(S.inGoop * .9 + p * .6, .15, 1)); }
    // coughing
    if (p > .3 && !S.collapsing) { S.cough -= dt * (.6 + p); if (S.cough <= 0) { S.cough = rnd(9, 18) * (1.2 - p * .5); coughSnd(); G.shake = Math.max(G.shake || 0, gentle() ? .15 : .4); P.sweat = Math.min(1, P.sweat + .08); ctx.sub(COUGH[S.lines++ % COUGH.length], '', 2.4); } }
    // veins
    veinT -= dt; if (veinT <= 0) { veinT = gentle() ? .12 : .05; drawVeins(p, S.t); cv.style.opacity = p > .06 ? 1 : 0; }
    // collapse at max
    if (S.poison >= .995 && !S.collapsing && !G.paused) collapse();
    // megalophobia
    megaTick(dt, w);
  }

  function megaTick(dt, w) {
    if (!aby.mesh || !w.fish) { S.dolly = 0; return; }
    const f = w.fish, st = w.state, prog = f._p || 0, inHall = w.region && w.region(P.x, P.z) === 'hall', ps = S.pass, u = aby.mat.uniforms;
    const open = sstep(.08, .3, prog + (w.loops || 0) * .15); u.uOpen.value += (open - u.uOpen.value) * Math.min(1, dt * .5); u.uTime.value = S.t; u.uTone.value = gentle() ? .75 : 1;
    aby.mesh.position.y = aby.y;
    // passes
    if (!ps.on) { ps.next -= dt * (inHall ? 1 : .25); if (ps.next <= 0 && u.uOpen.value > .6 && inHall) { ps.on = true; ps.t = 0; ps.dur = 18; ps.snd = bassPass(ps.dur); if (!ps.told++) ctx.sub(['Under the tiles something is passing.', 'It is wider than the pool. It is wider than the room.'], '', 2.8); ps.next = rnd(45, 75); } }
    else {
      ps.t += dt; const k = ps.t / ps.dur; u.uPassX.value = k; u.uPass.value = sstep(0, .12, k) * (1 - sstep(.88, 1, k));
      // water: it draws back as the mass approaches, then surges as it goes by
      let want = 0; if (k < .5) want = -.3 * sstep(0, .5, k); else if (k < .66) want = -.3 + .75 * sstep(.5, .62, k); else want = .45 * (1 - sstep(.66, .95, k));
      const kk = Math.min(1, dt * .25); if (st) st.level += want - ps.off * (1 - kk); ps.off = want;
      if (k > .5 && k < .7) { G.shake = Math.max(G.shake || 0, (gentle() ? .12 : .3) * Math.sin((k - .5) / .2 * Math.PI)); if (st && st.surge !== undefined && k > .58 && k < .6) st.surge = Math.max(st.surge, .6); }
      if (ps.t > ps.dur) { ps.on = false; u.uPass.value = 0; ps.off = 0; }
    }
    // the eye: opens in the dark below once it has been closing on you for a while, shuts again when you leave the hall
    const wantEye = inHall && prog > .5 ? sstep(.5, .75, prog) : 0; S.eye += (wantEye - S.eye) * Math.min(1, dt * .35); u.uEye.value = S.eye * (.8 + .2 * Math.sin(S.t * .3));
    // dolly zoom: looking down into the shaft, the room stretches away behind you
    const d = Math.hypot(P.x - aby.cx, (P.z - aby.cz) * .55), look = clamp((-(P.pitch || 0) - .2) / .7), near = clamp(1 - d / 9);
    const tgt = look * near * u.uOpen.value; S.dolly += (tgt - S.dolly) * Math.min(1, dt * 2);
  }
  const fov = () => S.dolly * (gentle() ? 7 : 20);
  function camFx(cam) {                                  // pull the camera back along its look so the near floor holds while the far one drops away
    const p = S.shown;
    if (S.dolly > .01) { const k = S.dolly * (gentle() ? .12 : .4); const dir = new THREE.Vector3(); cam.getWorldDirection(dir); cam.position.addScaledVector(dir, -k); }
    if (p > .08 && !gentle()) { cam.rotation.z += Math.sin(S.t * .9) * .035 * p; cam.rotation.x += Math.sin(S.t * 1.3 + 1) * .012 * p; cam.rotation.y += Math.sin(S.t * .7 + 2) * .012 * p; }
    else if (p > .08) cam.rotation.z += Math.sin(S.t * .6) * .008 * p;
  }
  const moveMul = () => 1 - .5 * S.shown * S.shown - .15 * S.shown - S.inGoop * .12;
  // the phone screen smears: green-black thumbprints dragged across it
  function smearPhone(c, W, H) {
    const p = S.shown; if (p < .15 && S.inGoop < .05) return; c.save(); const k = clamp(p * 1.2);
    let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 3 + Math.floor(k * 9); i++) { const x = r() * W, y = r() * H, len = 120 + r() * 380, a = -1.2 + r() * .6, g = c.createLinearGradient(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len);
      g.addColorStop(0, `rgba(4,16,8,${.55 * k})`); g.addColorStop(.6, `rgba(6,26,14,${.3 * k})`); g.addColorStop(1, 'rgba(4,16,8,0)'); c.strokeStyle = g; c.lineWidth = 30 + r() * 60; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); c.stroke(); }
    c.restore();
  }

  function onNight(n) {
    S.night = n; S.poison = Math.min(S.poison, .15); S.shown = 0; S.lastFish = null; S.pass.on = false; S.pass.next = 20; S.pass.off = 0; S.eye = 0; S.safe = null;
    if (n >= 3) { populate(n); } else { blobs = []; rebuild(); }
    buildAbyss();
  }
  function dispose() { scene.remove(goop); gGeo.dispose(); gMat.dispose(); dropAbyss(); cv.remove(); }
  return { tick, onNight, moveMul, fov, camFx, smearPhone, dispose, get poison() { return S.poison; }, set poison(v) { S.poison = clamp(v); }, get dolly() { return S.dolly; }, _S: S, _blobs: () => blobs, _aby: aby, pool, trail, addBlob, rebuild, collapse };
}
