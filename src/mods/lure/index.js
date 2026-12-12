// The Lure in play: the beats that show a little more of the Fish's true form each night (FISH-TRUE-FORM.md table).
//   Nights 1-2  gills      ceiling tiles at the dark far end of a corridor rise and fall like gills, torch off only (G5)
//   Night 4     eastwing   from the stairwell window the east wing's windows go dark in clusters until one is left,
//                          and it blinks (G3)
//   Night 5     grate      under a grate in the Long Pool's deck: a pale curve too big for the room, and one eye wider
//                          than the opening. It shuts within 0.5 s of the torch finding it (G4)
//   FOUND / OVERGROWN      in-engine cinematics, see cinema.js
// Night 3 (the paper wall) belongs to the tileables work, not here.
// Everything is additive: the world modules are not rebuilt, only given a material key ('eastwing'), and the pool
// rooms get a grate laid on their deck. Gentle Mode: nothing here bleeds in either mode; the eye only ever shuts.
import * as THREE from 'three';
import { U as WU, palette } from '../world/materials.js';
import { createFishTrue, createEyes, createOrbs } from '../creatures/fish_true.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ================================================================== Nights 1-2: the gill ceiling (no new geometry)
// The suspended ceiling's own material gains a few lines: past 12 m from you, with the torch off, each tile's edge opens
// a slit and closes again, a slow wave running down the corridor. Near you, or in torchlight, it is a ceiling.
const GILL = { uGill: { value: 0 }, uGillNear: { value: 12 } };   // uGillNear: debug only (check.mjs pulls it in to prove the shader)
let gillsPatched = false;
function patchGills() {
  if (gillsPatched) return; gillsPatched = true;
  const P = palette();
  for (const k of ['acoustic', 'timberceil']) {
    const m = P[k]; if (!m) continue; const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      prev && prev.call(m, sh, r);
      Object.assign(sh.uniforms, GILL);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGill, uGillNear;')
        .replace('#include <fog_fragment>', `{
          // the Lure, Nights 1-2: gills in the far ceiling (G5)
          float gw = uGill * smoothstep(uGillNear, uGillNear + 4.0, distance(vWPos, cameraPosition)) * step(0.5, abs(normalize(vWNrm).y)) * step(cameraPosition.y + 0.6, vWPos.y);   // overhead surfaces only
          if (gw > 0.001) {
            vec2 gg = vWPos.xz / 0.6, gc = floor(gg), gf = fract(gg);
            float ph = uTime * 0.85 - (gc.x + gc.y) * 0.55 + h21(gc) * 0.9;
            float open = smoothstep(0.15, 1.0, sin(ph));
            float slit = (1.0 - smoothstep(0.0, 0.05 + 0.16 * open, gf.y)) * open;   // (no reversed-edge smoothstep: undefined in GLSL)
            float lip = smoothstep(0.04, 0.2, gf.y) * (1.0 - smoothstep(0.24, 0.5, gf.y)) * open;
            gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.05, 0.012, 0.014), slit * gw * 0.95);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.3, 0.23, 0.21), lip * gw * 0.75);   // pale wet lip either side of the slit
          }
        }
        #include <fog_fragment>`);
    };
    m.customProgramCacheKey = () => 'lsw-surface-gill';
    m.needsUpdate = true;
  }
}

// ================================================================== Night 4: the east wing, seen from the stairwell
// One pane in the top landing (cells.js, night 4) uses this material: it draws, with parallax, a wet night facade
// 38 m away, every window a light. uOff runs 0 -> 1: clusters go dark; the last lit window (uLast) blinks like an eye.
export function eastWingMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uOff: { value: 0 }, uBlink: { value: 0 }, uTime: WU.uTime, uCenter: { value: new THREE.Vector3(2.985, 1.6, 0.9) }, uLast: { value: new THREE.Vector2(7, 2) } },
    vertexShader: /* glsl */`
      varying vec3 vL; varying vec3 vN; varying vec3 vC;
      void main(){ vL = position; vN = normal; vC = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      varying vec3 vL; varying vec3 vN; varying vec3 vC;
      uniform float uOff, uBlink, uTime; uniform vec3 uCenter; uniform vec2 uLast;
      float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main(){
        vec3 n = normalize(vN), dir = normalize(vL - vC); float dn = -dot(dir, n); if (dn <= 0.02) discard;
        vec3 rgt = normalize(cross(vec3(0.0, 1.0, 0.0), n));
        vec3 hit = vL + dir * (38.0 / dn);
        float u = dot(hit - uCenter, rgt), v = hit.y - uCenter.y;
        // sky: low cloud lit from below by nothing; rain
        vec3 col = mix(vec3(0.03, 0.04, 0.045), vec3(0.08, 0.1, 0.1), clamp(v / 40.0, 0.0, 1.0));
        // the east wing: 5 floors, 16 bays, from 14 m below your eye to 12 m above
        if (v < 12.0 && v > -14.0 && abs(u) < 26.0) {
          col = vec3(0.025, 0.028, 0.026) * (0.8 + 0.2 * h(floor(vec2(u, v) * 2.0)));
          vec2 cell = vec2((u + 26.0) / 3.25, (v + 14.0) / 5.2), id = floor(cell), f = fract(cell);
          vec2 cl = floor(id / vec2(3.0, 2.0));                    // clusters go dark together
          float rank = h(cl + 3.1) * 0.82 + h(id) * 0.16 + 0.01;
          bool last = all(equal(id, uLast));
          float on = last ? 1.0 : step(uOff, rank);
          float open = last ? 1.0 - uBlink : 1.0;
          float win = step(0.22, f.x) * step(f.x, 0.78) * step(0.25, f.y) * step(f.y, 0.25 + 0.55 * open);
          vec3 warm = mix(vec3(1.0, 0.72, 0.38), vec3(0.75, 0.9, 0.85), step(0.8, h(id + 9.0)));
          col = mix(col, warm * (0.8 + 0.4 * h(id + 2.0)) * 1.6, win * on);
          col = mix(col, vec3(0.06, 0.06, 0.055), win * (1.0 - on) * 0.6);
        }
        // the pane: mullions, wired glass, rain running down
        vec2 pp = vec2(dot(vL - uCenter, rgt), vL.y - uCenter.y);
        float mull = step(abs(pp.x), 0.02) + step(abs(pp.y), 0.02);
        vec2 wire = abs(fract(pp * 9.0) - 0.5); float wr = step(0.47, max(wire.x, wire.y)) * 0.25;
        float rain = step(0.985, h(vec2(floor(pp.x * 60.0), floor(pp.y * 8.0 + uTime * 3.0 + h(vec2(floor(pp.x * 60.0), 1.0)) * 9.0))));
        col = mix(col, vec3(0.02), clamp(mull, 0.0, 1.0)); col = mix(col, vec3(0.1, 0.11, 0.1), wr); col += rain * 0.08;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

// ================================================================== Night 5: the eye under the grate
const LOOK = new THREE.Vector3(), INV = new THREE.Matrix4();
const GRATE = { x: -15.5, z: -76.4, y: -0.35, hx: 1.2, hz: 0.8 };   // in the Long Pool's near deck (poolrooms HALL.deck)
function buildGrate(scene, renderer, { quality = 1 } = {}) {
  // The opening shows a small scene of its own (what is under the deck), rendered from the player's camera into a
  // half-resolution target just before the opening is drawn, the way three's Reflector draws a mirror. The deck itself
  // is never cut, so the pool rooms module is untouched.
  const root = new THREE.Group(); root.name = 'LureGrate'; root.position.set(GRATE.x, GRATE.y, GRATE.z); scene.add(root);
  const pit = new THREE.Scene(); pit.background = new THREE.Color(0x020504);
  const under = new THREE.Group(); under.position.copy(root.position); pit.add(under);
  const own = [];
  pit.add(new THREE.HemisphereLight(0x9fbcb4, 0x0a0d0c, 1.1));
  const torchL = new THREE.SpotLight(0xfff1dc, 0, 16, 0.46, 0.65, 1.4); pit.add(torchL, torchL.target);
  // the shaft: dark wet tile going down into the water's own dark
  const shaftM = new THREE.MeshLambertMaterial({ color: 0x23322e, side: THREE.BackSide });
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(GRATE.hx * 2, 5.0, GRATE.hz * 2), shaftM); shaft.position.y = -2.5; under.add(shaft); own.push(shaft);
  // the pale curve too big for the room: the true form's lip (LOD 2, no texture), seen only through the opening
  const ft = createFishTrue(under, { lod: 2, quality, eyes: false, orbs: false });
  ft.group.scale.setScalar(0.045); ft.group.position.set(2.45, -1.25, 0.2); ft.group.rotation.y = 0.15;
  ft.ready.then(() => ft.setMode('shadow'));
  // the eye: wider than the opening (6 m across against the 2.4 m opening, so its rim is always cut off by the deck), looking up at you through the bars
  const eye = createEyes(1, { quality, seg: 28 }); under.add(eye.mesh);
  eye.place(0, new THREE.Vector3(-0.15, -3.5, 0.05), 3.0, { out: new THREE.Vector3(0, 1, 0) }); eye.aim(0, new THREE.Vector3(0, 10, 0));
  eye.items[0].lag = 6; eye.items[0].rate = 0.8; eye.uniforms.uMurk.value = 0.08; eye.uniforms.uBase.value = 0.3;
  const socket = new THREE.Mesh(new THREE.TorusGeometry(3.08, 0.75, 10, 40), new THREE.MeshLambertMaterial({ color: 0x9a948a })); socket.rotation.x = -Math.PI / 2; socket.scale.set(1, 0.78, 1); socket.position.set(-0.15, -2.7, 0.05); under.add(socket); own.push(socket);
  // two or three lure lights drifting in the water beside it
  const orbs = createOrbs([{ p: new THREE.Vector3(-0.8, -0.32, 0.4), size: 0.35 }, { p: new THREE.Vector3(0.8, -0.4, -0.38), size: 0.3 }, { p: new THREE.Vector3(0.25, -0.45, 0.5), size: 0.28 }]);
  orbs.uniforms.uFog.value = 0.05; under.add(orbs.core, orbs.glow);
  const lureL = new THREE.PointLight(0xffa860, 2.2, 4, 2); lureL.position.set(0, -0.7, 0); under.add(lureL);
  // the opening in the deck: shows the pit render, darkened as if through the water
  const size = new THREE.Vector2(); renderer.getDrawingBufferSize(size);
  const rt = new THREE.WebGLRenderTarget(Math.max(2, size.x >> 1), Math.max(2, size.y >> 1));
  const holeM = new THREE.ShaderMaterial({ uniforms: { tPit: { value: rt.texture }, uRes: { value: size.clone() }, uMurk: { value: 0.12 } }, polygonOffset: true, polygonOffsetFactor: -2,
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tPit; uniform vec2 uRes; uniform float uMurk;
      void main(){ vec3 c = texture2D(tPit, gl_FragCoord.xy / uRes).rgb; gl_FragColor = vec4(mix(c, vec3(0.01, 0.03, 0.028), uMurk), 1.0); }` });
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(GRATE.hx * 2, GRATE.hz * 2), holeM); hole.rotation.x = -Math.PI / 2; hole.position.y = 0.003; root.add(hole); own.push(hole);
  const fwd = new THREE.Vector3();
  hole.onBeforeRender = (r, sc, cam) => {
    r.getDrawingBufferSize(size); if (rt.width !== Math.max(2, size.x >> 1) || rt.height !== Math.max(2, size.y >> 1)) rt.setSize(Math.max(2, size.x >> 1), Math.max(2, size.y >> 1));
    holeM.uniforms.uRes.value.copy(size);
    torchL.position.copy(cam.position); cam.getWorldDirection(fwd); torchL.target.position.copy(cam.position).addScaledVector(fwd, 4); torchL.intensity = api.torch ? 9 : 0;
    const cur = r.getRenderTarget(), auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    r.setRenderTarget(rt); r.clear(); r.render(pit, cam); r.setRenderTarget(cur); r.shadowMap.autoUpdate = auto;
  };
  // the grate itself: cast-iron bars on the deck
  const ironM = new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.6, metalness: 0.7 });
  const bars = []; const n = 13;
  for (let i = 0; i < n; i++) { const g = new THREE.BoxGeometry(0.035, 0.06, GRATE.hz * 2 + 0.1); g.translate(-GRATE.hx + (i + 0.5) * (GRATE.hx * 2 / n), 0.02, 0); bars.push(g); }
  for (const z of [-GRATE.hz, 0, GRATE.hz]) { const g = new THREE.BoxGeometry(GRATE.hx * 2 + 0.12, 0.07, 0.05); g.translate(0, 0.025, z); bars.push(g); }
  const grate = new THREE.Mesh(mergeBoxes(bars), ironM); root.add(grate); own.push(grate);
  const api = { root, under, pit, ft, eye, orbs, lureL, own, rt, torch: false, center: new THREE.Vector3(GRATE.x, GRATE.y - 3.5, GRATE.z) };
  return api;
}
function mergeBoxes(list) {
  const g = new THREE.BufferGeometry(); const parts = list.map(x => x.toNonIndexed()); const n = parts.reduce((s, p) => s + p.attributes.position.count, 0);
  for (const [k, sz] of [['position', 3], ['normal', 3]]) { const a = new Float32Array(n * sz); let o = 0; for (const p of parts) { a.set(p.attributes[k].array, o); o += p.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(a, sz)); }
  list.forEach(x => x.dispose()); parts.forEach(x => x.dispose()); return g;
}

// ================================================================== the controller the game talks to
export function createLure({ scene, camera, renderer } = {}) {
  patchGills();
  palette().eastwing = palette().eastwing || eastWingMaterial();
  const ew = palette().eastwing;
  let night = 0, world = null, grate = null, t = 0;
  const S = { ew: { on: false, t: 0, done: false }, grate: { lit: 0, shut: 0, firstLit: -1, closedAt: -1, seen: false } };
  const v = new THREE.Vector3(), fwd = new THREE.Vector3();
  const api = {
    state: S, gill: GILL, get grate() { return grate; },
    // call after every world (re)build
    attach(w, n, { quality = 1 } = {}) {
      api.detach(); world = w; night = n; t = 0;
      S.ew = { on: false, t: 0, done: false }; ew.uniforms.uOff.value = 0; ew.uniforms.uBlink.value = 0;
      if (n === 5 && w && w.places && w.places.pool && w.fish) {   // the pool rooms
        grate = buildGrate(scene, renderer, { quality }); S.grate = { lit: 0, shut: 0, firstLit: -1, closedAt: -1, seen: false };
        w.places.grate = { x: GRATE.x, z: GRATE.z, y: GRATE.y, r: 2.2, here: true };
      }
    },
    detach() {
      if (grate) { grate.root.removeFromParent(); grate.ft.dispose(); grate.eye.dispose(); grate.orbs.dispose(); grate.rt.dispose(); grate.own.forEach(m => { m.geometry.dispose(); m.material.dispose && m.material.dispose(); }); grate = null; }
      GILL.uGill.value = 0;
    },
    // Night 4: start the windows going dark (story.js calls this when Mara is at the stairwell window, or update() does)
    startEastWing() { if (!S.ew.on && !S.ew.done) { S.ew.on = true; S.ew.t = 0; } },
    update(dt, { torch = false, x = 0, z = 0, gentle = false, onSee } = {}) {
      t += dt;
      // ---- Nights 1-2: gills breathe only in the dark
      const gillT = (night === 1 || night === 2) && !torch ? 1 : 0;
      GILL.uGill.value += (gillT - GILL.uGill.value) * Math.min(1, dt * (gillT ? 0.6 : 4));
      // ---- Night 4: the east wing
      if (night === 4 && world && world.places) {
        const p = world.places.stairwin;
        if (p && p.here !== false && !S.ew.on && !S.ew.done) {
          camera.getWorldDirection(fwd); v.set(p.x - x, 0, p.z - z); const d = v.length();
          // near the landing and looking out of the window (stairpane is the glass itself, so this holds however the cell turns)
          const q = world.places.stairpane, ox = q ? q.x - p.x : 1, oz = q ? q.z - p.z : 0, ol = Math.hypot(ox, oz) || 1;
          if (d < 2.6 && (fwd.x * ox + fwd.z * oz) / ol > 0.6) api.startEastWing();
        }
        if (S.ew.on) {
          S.ew.t += dt; const e = S.ew.t;
          // clusters go dark in steps (a breath between each), until only the one window is left
          const step = Math.min(1, Math.floor(e / 0.9) / 11); ew.uniforms.uOff.value = step * 0.995;
          // then it blinks: a slow lid down and up, twice, and once more much later
          const b = e - 11 * 0.9 - 1.2; const blink = at => clamp(1 - Math.abs(b - at) / 0.18, 0, 1);
          ew.uniforms.uBlink.value = b > 0 ? Math.max(blink(0.3), blink(2.1), blink(7.5)) : 0;
          if (b > 8.5) { S.ew.on = false; S.ew.done = true; }
          if (b > 0 && !S.ew.blinked) { S.ew.blinked = true; onSee && onSee('eastwing'); }
        }
      }
      // ---- Night 5: the grate eye
      if (grate) {
        const g = grate, eye = g.eye.items[0]; g.torch = torch;
        g.root.visible = camera.position.distanceTo(g.root.position) < 24;   // no extra pass unless you could see it
        g.orbs.update(dt, { spin: 0.25, bob: 0.25 }); g.lureL.intensity = 2 + 0.4 * Math.sin(t * 1.7);
        g.ft.update(dt, {});
        // is the torch on it? The phone is held ahead, so the beam follows the view: inside a 0.42 rad cone, within 12 m
        camera.getWorldDirection(fwd); v.copy(g.center).sub(camera.position); const d = v.length();
        const toOpening = v.copy(g.root.position).sub(camera.position); const dd = toOpening.length();
        const lit = torch && dd < 12 && fwd.dot(toOpening) / dd > Math.cos(0.42);
        if (lit) { if (S.grate.firstLit < 0) S.grate.firstLit = t; S.grate.lit += dt; } else S.grate.lit = 0;
        // it shuts at once (the lid is fully down in ~0.3 s), and stays shut while the light is on it
        if (lit && eye.closeT < 1) { g.eye.close(0, 1); S.grate.shut = t; if (!S.grate.seen) { S.grate.seen = true; onSee && onSee('grate'); } }
        if (eye.close > 0.97 && S.grate.closedAt < 0 && S.grate.firstLit >= 0) S.grate.closedAt = t;
        // it opens again, slowly, a while after the light has gone
        if (!lit && eye.closeT > 0 && t - S.grate.shut > 7) g.eye.close(0, 0);
        // the eye is so big that aiming it straight at you would swing the pupil out under the deck: it looks up, leaning toward you
        LOOK.copy(camera.position).sub(g.center); LOOK.x *= 0.3; LOOK.z *= 0.3; LOOK.add(g.center);
        g.eye.update(dt, LOOK, INV.copy(g.under.matrixWorld).invert());
        // staring at a lure light starts the Foresight in the eye (only while it is open)
        const st = g.orbs.stare(camera, dt);
        if (st > 1.2 && eye.close < 0.3 && g.eye.foresight < 0.05 && !S.grate.fore) { S.grate.fore = true; g.eye.showFuture(Math.floor(t) % 4, 2.6); onSee && onSee('foresight'); }
        if (st < 0.1) S.grate.fore = false;
      }
    },
    dispose() { api.detach(); },
  };
  return api;
}
