// Lullaby Shift: the small living things. A pigeon up in the conduit, a black cat crossing the far end of a
// corridor, rats along the skirting, fruit bats over the courtyard, and the sounds of them where you can't see.
// They make the building feel inhabited by things that are not you, and fewer of them come each night.
//
//   const fauna = createFauna(scene, { quality, touch });
//   fauna.setAudio(A);                   // the audio module (uses its context and ambience bus when it has them)
//   fauna.attach(world, night);          // after each world is built
//   const r = fauna.update(dt, { x, z, yaw, fy, speed01, torch, camera, hale: {x,z}|null, quiet });  // r.fear: a small startle to add
//   fauna.spawn('cat'|'pigeon'|'rats'|'bat'|'sound:<kind>')   // for testing; window.__fauna exposes the same
//
// Models: one GLB made in Blender (fauna.py), about 200 KB, skinned, Lambert materials, no textures.
// Cost: nothing on screen most of the time; at most one animal kind at once (1 to 4 draw calls), no lights.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skelClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { FAUNA_GLB } from './models.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const headingOf = (dx, dz) => Math.atan2(-dx, -dz);         // rotation.y that points -Z (model forward) along (dx, dz)
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

// how alive each night is, and what lives in each kind of place
const DENS = { 1: 1, 2: 0.9, 3: 0.7, 4: 0.45, 5: 0.12 };
const SEEN = {   // visible animals per audio zone
  ward: [['cat', 0.35], ['pigeon', 0.35], ['rats', 0.3]],
  gallery: [['pigeon', 0.35], ['cat', 0.3], ['bat', 0.35]],
  stair: [['pigeon', 0.5], ['rats', 0.5]],
  basement: [['rats', 0.75], ['cat', 0.25]],
};
const HEARD = {  // sound-only events per zone
  ward: ['coo', 'scratch', 'meow', 'above', 'coo'],
  gallery: ['owl', 'coo', 'meow', 'owl'],
  stair: ['coo', 'above', 'scratch'],
  basement: ['scratch', 'squeak', 'scratch', 'meow'],
  pool: ['glass'],
};

export function createFauna(scene, { quality = 1, touch = false } = {}) {
  const root = new THREE.Group(); root.name = 'fauna'; scene.add(root);
  let T = null;                         // templates once the GLB is parsed
  let world = null, night = 1, A = null;
  const live = [];                      // active animals
  const st = { nextSeen: rnd(18, 30), nextHeard: rnd(8, 16), nextWarn: rnd(20, 35), px: 0, pz: 0, has: false, time: 0, fear: 0 };
  const tmpV = new THREE.Vector3(), camF = new THREE.Vector3();

  // ------------------------------------------------------------------ models
  const glow = (() => {                 // soft dot for eyeshine
    const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  try {
    const bin = Uint8Array.from(atob(FAUNA_GLB), ch => ch.charCodeAt(0)).buffer;
    new GLTFLoader().parse(bin, '', g => {
      const mats = {};
      g.scene.traverse(o => {
        if (!o.isMesh) return;
        const m = o.material, k = m.name;
        if (!mats[k]) mats[k] = new THREE.MeshLambertMaterial({ color: m.color, name: k });
        o.material = mats[k]; o.frustumCulled = false; o.castShadow = o.receiveShadow = false;
      });
      const get = n => { const o = g.scene.getObjectByName(n); if (o) o.removeFromParent(); return o; };
      const clips = {}; for (const c of g.animations) clips[c.name] = c;
      T = { cat: get('cat_rig'), pigeon: get('pigeon_rig'), rat: get('rat_rig'), bat: get('bat_rig'), clips, mats };
      window.__faunaReady = true;
    }, e => console.warn('fauna: model failed', e));
  } catch (e) { console.warn('fauna: no models', e); }

  function instance(kind) {
    const o = skelClone(T[kind]); o.rotation.set(0, 0, 0); o.position.set(0, 0, 0);
    const mixer = new THREE.AnimationMixer(o), acts = {};
    for (const [n, c] of Object.entries(T.clips)) if (n.startsWith(kind === 'rat' ? 'rat_' : kind + '_')) acts[n.split('_')[1]] = mixer.clipAction(c);
    root.add(o); o.updateMatrixWorld(true);
    return { o, mixer, acts, cur: null };
  }
  function play(a, name, fade = 0.2, speed = 1) {
    const n = a.acts[name]; if (!n) return; n.timeScale = speed;
    if (a.cur === n) return; n.reset().play(); if (a.cur) n.crossFadeFrom(a.cur, fade, false); a.cur = n;
  }
  function eyes(inst, boneName, pts, color, size) {
    let bone = null; inst.o.traverse(b => { if (!bone && b.isBone && b.name.replace(/_\d+$/, '') === boneName) bone = b; });
    if (!bone) return null;
    const g = new THREE.BufferGeometry(), arr = [];
    for (const p of pts) { tmpV.set(p[0], p[1], p[2]); inst.o.localToWorld(tmpV); bone.worldToLocal(tmpV); arr.push(tmpV.x, tmpV.y, tmpV.z); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    const m = new THREE.PointsMaterial({ color, size, map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0, sizeAttenuation: true });
    const pnt = new THREE.Points(g, m); pnt.frustumCulled = false; pnt.renderOrder = 5; bone.add(pnt); return pnt;
  }
  function drop(a) {
    a.dead = true; if (a.inst) { a.inst.mixer.stopAllAction(); a.inst.o.removeFromParent(); a.inst.o.traverse(o => { if (o.isPoints) { o.geometry.dispose(); o.material.dispose(); } }); }
    for (const r of a.rats || []) { r.mixer.stopAllAction(); r.o.removeFromParent(); r.o.traverse(o => { if (o.isPoints) { o.geometry.dispose(); o.material.dispose(); } }); }
  }

  // ------------------------------------------------------------------ space queries (world.collide is the only truth)
  const free = (x, z, r = 0.12) => { if (!world) return false; if (world.placeAt && !world.placeAt(x, z)) return false; /* outside every cell is not open floor */ const c = world.collide(x, z, r); return Math.abs(c.x - x) + Math.abs(c.z - z) < 1e-3; };
  const floorY = (x, z) => (world && world.floorAt ? world.floorAt(x, z) : 0);
  function los(ax, az, bx, bz, r = 0.04) { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1); /* walls are thin: small steps */ for (let i = 1; i < n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; if (!free(x, z, r)) return false; } return true; }
  function clearRun(x, z, dx, dz, max, r = 0.12) { let d = 0; const s = 0.1; while (d < max) { const nx = x + dx * (d + s), nz = z + dz * (d + s); if (!free(nx, nz, r)) break; d += s; } return d; }
  function wallBeside(x, z, dx, dz, max = 2.2) { // first wall along (dx,dz) from a free point
    for (let d = 0.1; d <= max; d += 0.08) if (!free(x + dx * d, z + dz * d, 0.03)) return d; return null; }
  function spotAhead(P, dmin, dmax, spread = 0.55, r = 0.15, hy = 0.15) {
    let need = 5;   // at most a few scene raycasts per placement
    for (let k = 0; k < 20; k++) {
      if (k === 12) { dmax = dmin; dmin *= 0.6; }            // small room: come in a little closer
      const a = P.yaw + rnd(-spread, spread), d = rnd(dmin, dmax), x = P.x - Math.sin(a) * d, z = P.z - Math.cos(a) * d;
      if (!free(x, z, r) || !los(P.x, P.z, x, z) || Math.abs(floorY(x, z) - (P.fy || 0)) > 0.4) continue;
      if (need-- <= 0) return null; if (!sightClear(P, x, floorY(x, z) + hy, z)) continue;
      return { x, z, a, d };
    }
    return null;
  }
  // what you would actually see: a ray against the drawn scene (furniture, counters, doors), only when placing an animal
  const ray = new THREE.Raycaster(), rFrom = new THREE.Vector3(), rTo = new THREE.Vector3(), blockers = [];
  function sightClear(P, x, y, z) {
    const cam = P.camera; if (!cam) return true;
    cam.getWorldPosition(rFrom); rTo.set(x, y, z).sub(rFrom); const dist = rTo.length(); rTo.normalize();
    ray.set(rFrom, rTo); ray.far = dist - 0.25; ray.camera = cam;
    blockers.length = 0; for (const o of scene.children) if (o !== root && o !== cam && o.visible && !o.isLight) blockers.push(o);
    const hits = ray.intersectObjects(blockers, true);
    for (const h of hits) {
      const o = h.object; if (!o.isMesh || o.isInstancedMesh && o.count === 0) continue;
      const m = Array.isArray(o.material) ? o.material[0] : o.material; if (m && m.transparent && m.opacity < 0.6) continue;
      let vis = true; for (let q = o; q; q = q.parent) if (!q.visible) { vis = false; break; } if (vis) return false;
    }
    return true;
  }
  const inView = (P, x, z, cos = 0.72) => { const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz) || 1; return (-Math.sin(P.yaw) * dx - Math.cos(P.yaw) * dz) / d > cos; };

  // ------------------------------------------------------------------ sound (synthesised, placed in the stereo field)
  let noiseBuf = null;
  function ctxOK() { const c = A && A.context; return c && c.state === 'running' ? c : null; }
  function bus(ctx) { try { const d = A._debug && A._debug(); if (d && d.amb) return d.amb; if (d && d.master) return d.master; } catch (_) { /* stub */ } return ctx.destination; }
  function noise(ctx) { if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf; const n = ctx.sampleRate * 1.5, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return (noiseBuf = b); }
  // a placed voice: gain by distance, darker with distance, behind or through a wall
  function voice(ctx, x, z, { g = 1, muffle = 0, life = 4 } = {}) {
    const dx = x - st.px, dz = z - st.pz, d = Math.hypot(dx, dz) || 0.01, yaw = st.yaw;
    const pan = clamp((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d * 0.9, -1, 1), front = (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / d;
    const out = ctx.createGain(); out.gain.value = g * clamp(1.4 / (1 + d * 0.32), 0.015, 1);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = clamp(16000 / (1 + d * 0.4), 450, 16000) * (front < -0.2 ? 0.55 : 1) * (muffle ? 0.12 : 1); lp.Q.value = 0.5;
    out.connect(lp); let tail = lp;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; lp.connect(p); tail = p; }
    tail.connect(bus(ctx));
    setTimeout(() => { try { out.disconnect(); lp.disconnect(); tail.disconnect(); } catch (_) { /* gone */ } }, (life + 1) * 1000);
    return out;
  }
  function burst(ctx, out, t, { f = 2000, q = 1, dur = 0.03, g = 0.3, type = 'bandpass', a = 0.002 }) {
    const s = ctx.createBufferSource(); s.buffer = noise(ctx); const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(fl).connect(e).connect(out); s.start(t, Math.random() * 1.2, dur + 0.05);
  }
  function tone(ctx, out, t, { f = 400, f2, dur = 0.2, g = 0.2, type = 'sine', a = 0.01 }) {
    const o = ctx.createOscillator(), e = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0008, t + dur); o.connect(e).connect(out); o.start(t); o.stop(t + dur + 0.05);
  }
  const SND = {
    coo(ctx, x, z, o = {}) {            // the throaty three-part coo, rough with a purr
      const out = voice(ctx, x, z, { g: 0.55 * (o.g || 1), muffle: o.muffle, life: 3 }), t = ctx.currentTime + 0.02;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 1.1; bp.connect(out);
      const pr = rnd(0.92, 1.08), parts = [[0, 0.16, 390, 360], [0.24, 0.5, 430, 330], [0.82, 0.22, 330, 300]];
      for (const [s, d, f1, f2] of parts) {
        const osc = ctx.createOscillator(), am = ctx.createOscillator(), amg = ctx.createGain(), e = ctx.createGain();
        osc.frequency.setValueAtTime(f1 * pr, t + s); osc.frequency.linearRampToValueAtTime(f2 * pr, t + s + d);
        am.frequency.value = rnd(26, 34); amg.gain.value = 0.45; am.connect(amg); e.gain.setValueAtTime(0, t + s);
        e.gain.linearRampToValueAtTime(0.5, t + s + d * 0.3); e.gain.linearRampToValueAtTime(0, t + s + d);
        const amp = ctx.createGain(); amp.gain.value = 0.55; amg.connect(amp.gain);
        osc.connect(amp).connect(e).connect(bp); osc.start(t + s); osc.stop(t + s + d + 0.02); am.start(t + s); am.stop(t + s + d + 0.02);
      }
    },
    wings(ctx, x, z, o = {}) {          // take-off clatter, then beats thinning out
      const out = voice(ctx, x, z, { g: 0.9 * (o.g || 1), muffle: o.muffle, life: 3 }), t = ctx.currentTime + 0.01, dur = o.dur || 1.3, rate = o.rate || 11;
      burst(ctx, out, t, { f: 1400, q: 0.7, dur: 0.05, g: 0.9 }); burst(ctx, out, t + 0.06, { f: 1800, q: 0.7, dur: 0.05, g: 0.7 });
      for (let k = 0, tt = 0.12; tt < dur; k++, tt += 1 / rate * rnd(0.9, 1.1)) {
        const fall = 1 - tt / dur; burst(ctx, out, t + tt, { f: rnd(900, 1700), q: 0.8, dur: 0.045, g: 0.55 * fall + 0.05, a: 0.006 });
      }
      if (!o.noWhistle) tone(ctx, out, t + 0.15, { f: 1300, f2: 900, dur: 0.6, g: 0.025, type: 'triangle', a: 0.1 });
    },
    meow(ctx, x, z, o = {}) {           // short-haired cat; 'wrong' is drawn out and sinks
      const out = voice(ctx, x, z, { g: 0.5 * (o.g || 1), muffle: o.muffle, life: 4 }), t = ctx.currentTime + 0.02, w = !!o.wrong, D = w ? 1.9 : rnd(0.55, 0.8);
      const src = ctx.createOscillator(); src.type = 'sawtooth'; const f0 = w ? 360 : rnd(460, 560);
      src.frequency.setValueAtTime(f0, t); src.frequency.linearRampToValueAtTime(f0 * (w ? 1.08 : 1.35), t + D * 0.35); src.frequency.linearRampToValueAtTime(f0 * (w ? 0.62 : 0.85), t + D);
      if (w) { const v = ctx.createOscillator(), vg = ctx.createGain(); v.frequency.value = 5.5; vg.gain.value = 14; v.connect(vg).connect(src.frequency); v.start(t); v.stop(t + D + 0.05); }
      const e = ctx.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.2, t + 0.06); e.gain.setValueAtTime(0.2, t + D * 0.6); e.gain.linearRampToValueAtTime(0, t + D);
      const mix = ctx.createGain(); mix.gain.value = 1; mix.connect(out);
      for (const [a, b, c, q, g] of [[600, 1150, 650, 6, 1], [1700, 2500, 1500, 8, 0.6]]) {
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q; bp.frequency.setValueAtTime(a, t); bp.frequency.linearRampToValueAtTime(b, t + D * 0.4); bp.frequency.linearRampToValueAtTime(c, t + D);
        const gg = ctx.createGain(); gg.gain.value = g; e.connect(bp).connect(gg).connect(mix);
      }
      src.connect(e); src.start(t); src.stop(t + D + 0.05);
    },
    hiss(ctx, x, z, o = {}) {
      const out = voice(ctx, x, z, { g: 0.8 * (o.g || 1), life: 2 }), t = ctx.currentTime + 0.01;
      burst(ctx, out, t, { f: 4200, q: 0.6, dur: 0.9, g: 0.35, a: 0.04 }); burst(ctx, out, t, { f: 7000, q: 1, dur: 0.6, g: 0.2, a: 0.02 });
      const gr = ctx.createOscillator(), lp = ctx.createBiquadFilter(), e = ctx.createGain(); gr.type = 'sawtooth'; gr.frequency.value = 78; lp.type = 'lowpass'; lp.frequency.value = 380;
      e.gain.setValueAtTime(0, t + 0.5); e.gain.linearRampToValueAtTime(0.18, t + 0.65); e.gain.linearRampToValueAtTime(0, t + 1.4); gr.connect(lp).connect(e).connect(out); gr.start(t + 0.5); gr.stop(t + 1.45);
    },
    skitter(ctx, x, z, o = {}) {        // claws on terrazzo, a squeak
      const out = voice(ctx, x, z, { g: 0.7 * (o.g || 1), muffle: o.muffle, life: 3 }), t = ctx.currentTime + 0.01, dur = o.dur || 1.1;
      for (let tt = 0; tt < dur; tt += rnd(0.018, 0.045)) burst(ctx, out, t + tt, { f: rnd(4500, 7500), q: 2, dur: 0.008, g: rnd(0.08, 0.22), type: 'bandpass', a: 0.001 });
      if (Math.random() < 0.7) SND.squeak(ctx, x, z, { g: 0.6, at: rnd(0.1, dur) });
    },
    squeak(ctx, x, z, o = {}) {
      const out = voice(ctx, x, z, { g: 0.35 * (o.g || 1), muffle: o.muffle, life: 2 }), t = ctx.currentTime + 0.02 + (o.at || 0);
      for (let k = 0, n = 1 + Math.floor(Math.random() * 3); k < n; k++) { const f = rnd(4200, 6200); tone(ctx, out, t + k * rnd(0.08, 0.14), { f, f2: f * rnd(0.8, 1.15), dur: rnd(0.04, 0.09), g: 0.12, a: 0.004 }); }
    },
    scratch(ctx, x, z, o = {}) {        // claws inside the wall, moving
      const out = voice(ctx, x, z, { g: 0.9 * (o.g || 1), muffle: 1, life: 5 }), t = ctx.currentTime + 0.02, dur = o.dur || rnd(1.8, 3.2);
      for (let tt = 0; tt < dur; tt += rnd(0.12, 0.3)) { const n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) burst(ctx, out, t + tt + i * 0.035, { f: rnd(1800, 3500), q: 1.2, dur: 0.05, g: rnd(0.25, 0.5), a: 0.008 }); }
      if (Math.random() < 0.4) tone(ctx, out, t + dur * 0.5, { f: 120, f2: 70, dur: 0.12, g: 0.25 });   // something heavier shifts
    },
    owl(ctx, x, z, o = {}) {            // a low, soft double hoot from the trees
      const out = voice(ctx, x, z, { g: 0.6 * (o.g || 1), life: 4 }), t = ctx.currentTime + 0.02;
      for (const [s, d] of [[0, 0.32], [0.62, 0.22], [0.9, 0.42]]) { tone(ctx, out, t + s, { f: 330, f2: 296, dur: d, g: 0.16, a: 0.07 }); burst(ctx, out, t + s, { f: 380, q: 3, dur: d, g: 0.05, a: 0.06 }); }
    },
    above(ctx, x, z) {                  // wings beating on the other side of the ceiling tiles
      SND.wings(ctx, x, z, { g: 0.7, muffle: 1, dur: 0.9, rate: 15, noWhistle: true });
      const out = voice(ctx, x, z, { g: 0.7, muffle: 1, life: 3 }); tone(ctx, out, ctx.currentTime + 1.0, { f: 95, f2: 55, dur: 0.14, g: 0.4 });
    },
    glass(ctx, x, z) {                  // a bird trapped under the glasshouse roof, hitting the panes
      SND.wings(ctx, x, z, { g: 0.6, dur: 0.8, rate: 17, noWhistle: true });
      const out = voice(ctx, x, z, { g: 0.6, life: 4 }), t = ctx.currentTime + 0.85;
      tone(ctx, out, t, { f: 180, f2: 90, dur: 0.08, g: 0.3 }); burst(ctx, out, t, { f: 2400, q: 3, dur: 0.12, g: 0.15 });
      setTimeout(() => { const c = ctxOK(); if (c) SND.wings(c, x, z, { g: 0.4, dur: 0.5, rate: 18, noWhistle: true }); }, 1900);
    },
  };
  function sound(kind, x, z, o) { const ctx = ctxOK(); if (ctx && SND[kind]) try { SND[kind](ctx, x, z, o); } catch (e) { /* audio is best-effort */ } }

  // ------------------------------------------------------------------ the animals
  function spawnPigeon(P) {
    for (let k = 0; k < 8; k++) {
      const s = spotAhead(P, 5, 11, 0.6, 0.2, 1.0); if (!s) return null;
      const fx = -Math.sin(s.a), fz = -Math.cos(s.a), side = Math.random() < 0.5 ? 1 : -1;
      for (const sd of [side, -side]) {
        const wx = -fz * sd, wz = fx * sd, wd = wallBeside(s.x, s.z, wx, wz); if (wd == null || wd < 0.3) continue;
        const x = s.x + wx * (wd - 0.13), z = s.z + wz * (wd - 0.13), y = floorY(x, z) + 2.74;
        if (!sightClear(P, x, y + 0.1, z)) continue;
        const inst = instance('pigeon'); inst.o.position.set(x, y, z);
        const along = Math.random() < 0.5 ? 1 : -1; inst.o.rotation.y = headingOf(fz * along, -fx * along) + rnd(-0.5, 0.5) + (night >= 3 ? 0 : 0);
        inst.o.scale.setScalar(rnd(0.95, 1.08));
        const wings = inst.o.getObjectByName('pigeon_wings'); if (wings) wings.visible = false;
        play(inst, 'perch'); inst.cur && (inst.cur.time = rnd(0, 3));
        return { kind: 'pigeon', inst, wings, state: 'perch', t: 0, cooT: rnd(1.5, 4), x, y, z, hidden: 0, life: rnd(26, 40) };
      }
    }
    return null;
  }
  function pigeonTakeoff(a, P, scare) {
    if (a.state === 'fly') return;
    a.state = 'fly'; a.t = 0; if (a.wings) a.wings.visible = true; play(a.inst, 'fly', 0.05, rnd(0.9, 1.1));
    // the clearest way out, away from you if there is one; if not, straight over your head
    let best = null, bd = 0; const ax = a.x - P.x, az = a.z - P.z, away = Math.atan2(ax, az);
    for (let k = 0; k < 9; k++) { const h = away + (k - 4) * 0.45, dx = Math.sin(h), dz = Math.cos(h), d = clearRun(a.x, a.z, dx, dz, 12, 0.2); if (d > bd) { bd = d; best = { dx, dz }; } }
    if (!best || bd < 3) { const dx = P.x - a.x, dz = P.z - a.z, d = Math.hypot(dx, dz) || 1; best = { dx: dx / d, dz: dz / d }; a.over = true; }
    a.vx = best.dx; a.vz = best.dz; a.speed = 0.5; a.y0 = a.y; a.inst.o.rotation.y = headingOf(a.vx, a.vz);
    sound('wings', a.x, a.z, { g: scare ? 1.2 : 0.9 });
    const d = Math.hypot(ax, az); if (d < 5.5) st.fear += a.over ? 0.12 : 0.05;
  }
  function tickPigeon(a, dt, P) {
    a.t += dt; const o = a.inst.o, d = Math.hypot(a.x - P.x, a.z - P.z);
    if (a.state === 'perch' || a.state === 'coo') {
      if (night >= 3) { const want = headingOf(P.x - a.x, P.z - a.z); o.rotation.y += angDiff(want, o.rotation.y) * Math.min(1, dt * 2); }   // it watches you
      a.cooT -= dt; if (a.cooT <= 0 && night <= 3) { a.cooT = rnd(4, 9); play(a.inst, 'coo', 0.15); a.state = 'coo'; a.cooEnd = 1.25; sound('coo', a.x, a.z); }
      if (a.state === 'coo' && (a.cooEnd -= dt) <= 0) { a.state = 'perch'; play(a.inst, 'perch', 0.3); }
      const near = d < (night >= 4 ? 2.8 : 4.5) || (P.speed01 > 0.7 && d < 8) || (a.hale && Math.hypot(a.x - a.hale.x, a.z - a.hale.z) < 9);
      if (near) pigeonTakeoff(a, P, d < 4);
      else if (a.t > a.life) pigeonTakeoff(a, P, false);
      if (!inView(P, a.x, a.z, 0.3)) { a.hidden += dt; if (a.hidden > 6 && d > 8) return false; } else a.hidden = 0;
      return true;
    }
    // flying: fast, rising to the ceiling, flaps slowing into a glide
    a.speed = Math.min(6.5, a.speed + dt * 9); const nx = a.x + a.vx * a.speed * dt, nz = a.z + a.vz * a.speed * dt;
    if (!a.over && !free(nx, nz, 0.08)) { // turn along the wall
      const l = clearRun(a.x, a.z, -a.vz, a.vx, 6, 0.15), r = clearRun(a.x, a.z, a.vz, -a.vx, 6, 0.15); const s = l > r ? 1 : -1;
      [a.vx, a.vz] = [-a.vz * s, a.vx * s]; o.rotation.y = headingOf(a.vx, a.vz);
      if (Math.max(l, r) < 0.6) return false;
    } else { a.x = nx; a.z = nz; }
    a.y = a.y0 + Math.min(0.25, a.t * 0.4) - (a.over ? Math.max(0, 0.55 - Math.abs(d - 0) * 0.15) : 0) * Math.min(1, a.t * 3);
    o.position.set(a.x, a.y, a.z); o.rotation.z = Math.sin(a.t * 7) * 0.12;
    if (a.t > 1.2 && a.inst.cur) a.inst.cur.timeScale = 0.75;
    return !(a.t > 5 || (a.t > 0.8 && (d > 13 || !inView(P, a.x, a.z, 0) && d > 5)));
  }

  function spawnCat(P) {
    const sit = Math.random() < (night >= 3 ? 0.65 : 0.4);
    const s = spotAhead(P, sit ? 6 : 7, sit ? 10 : 12, 0.5, 0.25); if (!s) return null;
    const inst = instance('cat'); inst.o.position.set(s.x, floorY(s.x, s.z), s.z);
    // eyes sit just in front of the skull (Blender +Y forward -> model -Z)
    const ey = eyes(inst, 'head', [[-0.02, 0.325, -0.262], [0.02, 0.325, -0.262]], 0xc8f070, 0.06);
    const a = { kind: 'cat', inst, ey, x: s.x, z: s.z, t: 0, hidden: 0, lookT: 0 };
    if (sit) { a.state = 'sit'; inst.o.rotation.y = headingOf(P.x - s.x, P.z - s.z) + rnd(-0.3, 0.3); play(inst, 'sit'); a.life = rnd(9, 16); if (night <= 2 && Math.random() < 0.5) a.meowAt = rnd(1.5, 4); }
    else { a.state = 'walk'; if (!catRoute(a, P)) { drop(a); return null; } play(inst, 'walk', 0.1, 1); }
    inst.o.scale.setScalar(rnd(0.92, 1.05));
    return a;
  }
  function catRoute(a, P, flee = false) {  // somewhere out of sight, or just away down the corridor
    let best = null, score = -1; const ax = a.x - P.x, az = a.z - P.z, away = Math.atan2(ax, az);
    for (let k = 0; k < 14; k++) {
      const h = flee ? away + rnd(-1.3, 1.3) : rnd(-Math.PI, Math.PI), dx = Math.sin(h), dz = Math.cos(h), run = clearRun(a.x, a.z, dx, dz, 9, 0.18);
      if (run < 2) continue; const ex = a.x + dx * run * 0.9, ez = a.z + dz * run * 0.9, hidden = !los(P.x, P.z, ex, ez);
      const toward = (dx * -ax + dz * -az) / (Math.hypot(ax, az) || 1); if (toward > 0.3) continue;   // never comes at you
      const sc = run + (hidden ? 6 : 0) + (flee ? -toward * 4 : Math.abs(toward) < 0.5 ? 3 : 0);
      if (sc > score) { score = sc; best = { dx, dz, run: run * 0.9 }; }
    }
    if (!best) return false; a.vx = best.dx; a.vz = best.dz; a.left = best.run; return true;
  }
  function catBolt(a, P, hiss) {
    if (a.state === 'run') return; if (hiss) sound('hiss', a.x, a.z); else if (Math.random() < 0.3) sound('skitter', a.x, a.z, { g: 0.4, dur: 0.4 });
    if (!catRoute(a, P, true)) { a.vanish = true; return; } a.state = 'run'; play(a.inst, 'run', 0.08, 1.1); a.speed = 4.2;
    if (Math.hypot(a.x - P.x, a.z - P.z) < 6) st.fear += 0.04;
  }
  function tickCat(a, dt, P) {
    a.t += dt; const o = a.inst.o, d = Math.hypot(a.x - P.x, a.z - P.z);
    if ((a.seeT = (a.seeT || 0) - dt) <= 0) { a.seeT = 0.2; a.seen = inView(P, a.x, a.z, 0.55) && los(P.x, P.z, a.x, a.z); } const seen = a.seen;
    const haleNear = a.hale && Math.hypot(a.x - a.hale.x, a.z - a.hale.z) < 9;
    if (a.state === 'sit') {
      const want = headingOf(P.x - a.x, P.z - a.z); o.rotation.y += angDiff(want, o.rotation.y) * Math.min(1, dt * (night >= 3 ? 3 : 0.6));
      if (a.meowAt && a.t > a.meowAt) { a.meowAt = 0; sound('meow', a.x, a.z); }
      if (haleNear) catBolt(a, P, true);
      else if (night >= 4 && d < 4.5) { a.vanish = true; }
      else if (d < (night >= 3 ? 3.5 : 5) || (P.torchOn && seen && d < 8 && (a.lookT += dt) > (night >= 3 ? 4 : 1.6)) || a.t > a.life) catBolt(a, P, haleNear);
      if (night >= 3 && !seen) { a.hidden += dt; if (a.hidden > 1.6) { if (night >= 4 && Math.random() < 0.5) sound('meow', P.x + Math.sin(P.yaw) * 3, P.z + Math.cos(P.yaw) * 3, { wrong: true }); return false; } }   // gone when you look back
    } else {
      if (haleNear && a.state === 'walk') catBolt(a, P, true);
      if (a.state === 'walk' && d < 4) catBolt(a, P, false);
      const sp = a.state === 'run' ? a.speed : 1.05; const step = sp * dt;
      const nx = a.x + a.vx * step, nz = a.z + a.vz * step;
      if (a.left <= 0 || !free(nx, nz, 0.15)) { if (!catRoute(a, P, a.state === 'run')) a.vanish = true; }
      else { a.x = nx; a.z = nz; a.left -= step; }
      const want = headingOf(a.vx, a.vz); o.rotation.y += angDiff(want, o.rotation.y) * Math.min(1, dt * 8);
      o.position.set(a.x, floorY(a.x, a.z), a.z);
      if (!seen) { a.hidden += dt; if (a.hidden > 0.8) return false; } else a.hidden = 0;
      if (a.t > 14 || d > 16) return false;
    }
    if (a.vanish) return !seen ? false : (a.t += 0, true);
    // eyeshine: needs light on it and the face toward you
    if (a.ey) {
      const fx = -Math.sin(o.rotation.y), fz = -Math.cos(o.rotation.y), face = clamp(((P.x - a.x) * fx + (P.z - a.z) * fz) / (d || 1) * 1.4 - 0.2);
      const lit = P.torchOn ? (inView(P, a.x, a.z, 0.93) ? 1 : 0.55) : 0.18;
      a.ey.material.opacity = face * lit * clamp(1.6 / (1 + d * 0.12)) * (0.85 + 0.15 * Math.sin(a.t * 0.7));
      a.ey.visible = a.ey.material.opacity > 0.01;
    }
    return true;
  }

  function spawnRats(P) {
    for (let k = 0; k < 8; k++) {
      const s = spotAhead(P, 3.5, 8, 0.7, 0.1); if (!s) return null;
      const fx = -Math.sin(s.a), fz = -Math.cos(s.a);
      for (const sd of [1, -1]) {
        const wx = -fz * sd, wz = fx * sd, wd = wallBeside(s.x, s.z, wx, wz, 1.8); if (wd == null || wd < 0.2) continue;
        const x = s.x + wx * (wd - 0.1), z = s.z + wz * (wd - 0.1);
        // run along the skirting, the longer way, mostly across your view
        const r1 = clearRun(x, z, wz, -wx, 7, 0.06), r2 = clearRun(x, z, -wz, wx, 7, 0.06); const dir = r1 > r2 ? 1 : -1, run = Math.max(r1, r2);
        if (run < 2.5) continue;
        const n = night <= 2 ? 1 + Math.floor(Math.random() * 3) : 1, rats = [];
        for (let i = 0; i < n; i++) { const r = instance('rat'); r.lag = i * rnd(0.25, 0.5); r.off = rnd(-0.04, 0.04); play(r, 'sniff'); r.cur && (r.cur.time = rnd(0, 1)); r.o.position.set(x, floorY(x, z), z); r.o.scale.setScalar(rnd(0.85, 1.1)); rats.push(r); }
        const vx = wz * dir, vz = -wx * dir;
        for (const r of rats) r.o.rotation.y = headingOf(vx, vz);
        return { kind: 'rats', rats, x, z, vx, vz, wx, wz, run, t: 0, go: rnd(0.4, 1.6), soundT: 0 };
      }
    }
    return null;
  }
  function tickRats(a, dt, P) {
    a.t += dt; const tt = a.t - a.go; if (a.hale && Math.hypot(a.x - a.hale.x, a.z - a.hale.z) < 8 && a.go > a.t) a.go = a.t;
    if (tt > 0 && a.soundT <= 0) { a.soundT = 99; sound('skitter', a.x + a.vx * 2, a.z + a.vz * 2, { dur: Math.min(1.6, a.run / 3) }); }
    let alive = false;
    for (const r of a.rats) {
      const rt = tt - r.lag, s = rt > 0 ? Math.min(a.run, rt * 3.2) : 0;
      if (s >= a.run) { r.o.visible = false; continue; }
      alive = true; if (rt > 0) play(r, 'run', 0.05, 1.2);
      const x = a.x + a.vx * s + a.wx * r.off, z = a.z + a.vz * s + a.wz * r.off;
      r.o.position.set(x, floorY(x, z), z);
      if (rt > 0 && s > a.run - 0.4) r.o.scale.multiplyScalar(0.8);     // into the gap under a door
    }
    return alive && a.t < 12;
  }

  function spawnBat(P) {
    const cy = world && world.courtyard; if (!cy) return null;
    const inYard = P.x > cy.x0 - 6 && P.x < cy.x1 + 6 && P.z > cy.z0 - 6 && P.z < cy.z1 + 6; if (!inYard) return null;
    const inst = instance('bat'); play(inst, 'flap', 0.05, rnd(1.3, 1.6));
    const cx = (cy.x0 + cy.x1) / 2, cz = (cy.z0 + cy.z1) / 2, rx = (cy.x1 - cy.x0) / 2, rz = (cy.z1 - cy.z0) / 2;
    return { kind: 'bat', inst, cx, cz, rx, rz, ph: rnd(0, 6.28), w: rnd(0.9, 1.4) * (Math.random() < 0.5 ? 1 : -1), y: floorY(cx, cz) + rnd(3, 4.6), t: 0, life: rnd(5, 9) };
  }
  function tickBat(a, dt) {
    a.t += dt; const p = a.ph + a.t * a.w, jit = Math.sin(a.t * 5.3) * 0.6 + Math.sin(a.t * 8.1) * 0.3;
    const x = a.cx + Math.cos(p) * (a.rx * 0.8 + jit), z = a.cz + Math.sin(p * 1.3) * (a.rz * 0.8 + jit), y = a.y + Math.sin(a.t * 3.7) * 0.4;
    const o = a.inst.o; o.rotation.y = headingOf(x - o.position.x, z - o.position.z); o.rotation.z = Math.sin(a.t * 4) * 0.4; o.position.set(x, y, z);
    return a.t < a.life;
  }

  // ------------------------------------------------------------------ director
  const TICK = { pigeon: tickPigeon, cat: tickCat, rats: tickRats, bat: tickBat };
  const SPAWN = { pigeon: spawnPigeon, cat: spawnCat, rats: spawnRats, bat: spawnBat };
  function zone(P) { if (!world) return 'ward'; let z = world.zoneAt ? world.zoneAt(P.x, P.z) : 'ward'; if (world.isOutdoor && world.isOutdoor(P.x, P.z)) z = 'gallery'; return z; }
  function spawn(kind, P = last) {
    if (!world || !P) return false;
    if (kind.startsWith('sound:')) { heard(kind.slice(6), P); return true; }
    if (!T || !SPAWN[kind]) return false;
    const a = SPAWN[kind](P); if (!a) return false; live.push(a); window.__faunaLog = (window.__faunaLog || []).concat(kind + '@' + night); return true;
  }
  function heard(kind, P) {
    const a = P.yaw + rnd(-Math.PI, Math.PI);
    if (kind === 'scratch') { const s = Math.random() < 0.5 ? 1 : -1, x = P.x + Math.cos(P.yaw) * 1.6 * s, z = P.z - Math.sin(P.yaw) * 1.6 * s; sound('scratch', x, z); return; }
    if (kind === 'above') { sound('above', P.x - Math.sin(a) * 3, P.z - Math.cos(a) * 3); return; }
    const d = kind === 'owl' ? rnd(14, 26) : kind === 'glass' ? rnd(10, 18) : rnd(8, 16);
    sound(kind === 'squeak' ? 'squeak' : kind, P.x - Math.sin(a) * d, P.z - Math.cos(a) * d, { wrong: kind === 'meow' && (night >= 3 || zone(P) === 'basement'), muffle: kind === 'meow' && Math.random() < 0.5 });
  }
  let last = null;

  const api = {
    get ready() { return !!T; },
    get active() { return live.map(a => ({ kind: a.kind, state: a.state, x: +(a.x || 0).toFixed(1), z: +(a.z || 0).toFixed(1) })); },
    setAudio(a) { A = a; },
    attach(w, n) { api.clear(); world = w; night = n || 1; st.nextSeen = rnd(14, 26); st.nextHeard = rnd(7, 15); st.has = false; },
    clear() { for (const a of live) drop(a); live.length = 0; },
    spawn(kind) { return spawn(kind); },
    update(dt, P) {
      st.fear = 0; if (!world || !P) return { fear: 0 };
      // the world re-centres sometimes: carry the animals with the jump
      if (st.has) { const jx = P.x - st.px, jz = P.z - st.pz; if (Math.hypot(jx, jz) > 3) for (const a of live) { for (const k of ['x', 'cx']) if (a[k] !== undefined) a[k === 'x' ? 'x' : 'cx'] += jx; if (a.z !== undefined) a.z += jz; if (a.cz !== undefined) a.cz += jz; for (const o of [a.inst && a.inst.o, ...(a.rats || []).map(r => r.o)]) if (o) { o.position.x += jx; o.position.z += jz; } } }
      st.px = P.x; st.pz = P.z; st.yaw = P.yaw; st.has = true; st.time += dt; last = P; st.why = (P.quiet ? 'quiet ' : '') + (P.chase ? 'chase ' : '') + (P.hale ? 'hale ' : '') + zone(P);
      const torchOn = !!P.torch;
      const Q = { ...P, torchOn };
      for (let i = live.length - 1; i >= 0; i--) {
        const a = live[i]; a.hale = P.hale;
        let keep = true; try { keep = TICK[a.kind](a, dt, Q); } catch (e) { keep = false; console.warn('fauna', e); }
        if (a.inst) a.inst.mixer.update(dt); for (const r of a.rats || []) r.mixer.update(dt);
        if (!keep) { drop(a); live.splice(i, 1); }
      }
      const dens = DENS[night] ?? 0.5, z = zone(P), calm = !P.quiet && !P.chase;
      // the animals know before you do: something goes up near him
      if (P.hale) { st.nextWarn -= dt; const hd = Math.hypot(P.hale.x - P.x, P.hale.z - P.z); if (st.nextWarn <= 0 && hd > 6 && hd < 20) { st.nextWarn = rnd(22, 40); sound(Math.random() < 0.6 ? 'wings' : 'hiss', P.hale.x, P.hale.z, { g: 0.8 }); } }
      if (P.chase || !T) return { fear: st.fear };
      st.nextHeard -= dt * dens; if (st.nextHeard <= 0) { st.nextHeard = rnd(16, 34); const ks = HEARD[z] || HEARD.ward; if (night < 5 || z === 'pool') heard(pick(ks), P); }
      if (!calm) return { fear: st.fear };
      st.nextSeen -= dt * dens;
      const haleD = P.hale ? Math.hypot(P.hale.x - P.x, P.hale.z - P.z) : 99;
      if (st.nextSeen <= 0 && !live.length && haleD > 22 && night < 5) {
        const table = SEEN[z]; st.nextSeen = rnd(6, 12);       // retry soon if nothing fits here
        if (table) { let r = Math.random() * table.reduce((s, e) => s + e[1], 0), kind = table[0][0]; for (const [k, w] of table) { if ((r -= w) <= 0) { kind = k; break; } }
          if (spawn(kind, P)) st.nextSeen = rnd(35, 70); }
      }
      return { fear: st.fear };
    },
    dispose() { api.clear(); root.removeFromParent(); glow.dispose(); if (T) for (const m of Object.values(T.mats)) m.dispose(); },
  };
  window.__fauna = api; api._root = root; api._world = () => world; api._st = st;
  return api;
}
