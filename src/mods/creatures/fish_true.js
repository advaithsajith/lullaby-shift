// The Lure: the Fish's true form (docs/v2/FISH-TRUE-FORM.md, Direction A). The pale Fish is only the bait on a stalk;
// this is what holds the stalk: a throat lined with every page ever written in St. Wren's, crowded with human eyes,
// with warm lure lights drifting down it in a slow spiral, and St. Wren's itself at the bottom.
// It is never seen whole: the mesh is parts (throat, lips, a flank skirt that runs on into the haze, the stalk).
//
// Mesh, atlas and eye/orb placements are built in Blender (art-src/fish_true/build.py) and bundled by glb2js.
// The eyes are drawn here, instanced, with the Fish's own paintEye, so the Foresight can play in them.
//
//   const ft = createFishTrue(scene, { lod: 0, quality: 1 });   // lod 0 pull-back, 1 close detail, 2 Night 5 shadow
//   await ft.ready;  ft.update(dt, { look: camera.position, gaze: camera });  ft.setMode('rise' | 'shadow');  ft.dispose();
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FISH_TRUE_GLB } from './fish_true_model.js';
import { paintEye, FUTURES } from './fish.js';
import { clamp, damp, mulberry, smoothSeams } from './common.js';

const REGION = { page: [0, 0], skin: [0.5, 0], lip: [0, 0.5], flesh: [0.5, 0.5] };
let parsed = null;
function loadModel() {
  if (!parsed) parsed = new Promise((res, rej) => {
    const bin = Uint8Array.from(atob(FISH_TRUE_GLB), c => c.charCodeAt(0)).buffer;
    new GLTFLoader().parse(bin, '', res, rej);
  });
  return parsed;
}

// ------------------------------------------------------------------ the body: one merged mesh per LOD, one draw call
function bodyMaterial(atlas, U, textured) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, map: textured ? atlas : null, vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aRegion; varying vec2 vRegion; varying vec3 vObj; varying vec2 vTile;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRegion = aRegion; vObj = position;\n#ifdef USE_MAP\nvTile = uv;\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vRegion; varying vec3 vObj; varying vec2 vTile;
        uniform vec4 uOrbs[30]; uniform int uOrbN; uniform float uOrbGain, uMurk, uDeep; uniform vec3 uMurkCol, uWarm;`)
      .replace('#include <map_fragment>', `
        #ifdef USE_MAP
          // the atlas holds four tileable patches; mesh uvs are tile coordinates
          vec2 tu = vRegion + 0.004 + fract(vTile) * 0.492;
          vec4 sampledDiffuseColor = textureGrad(map, tu, dFdx(vTile) * 0.492, dFdy(vTile) * 0.492);
          diffuseColor *= sampledDiffuseColor;
        #endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {   // the lure lights warm the walls near them (wrap lighting, no normals needed inside a tube)
          vec3 acc = vec3(0.0);
          for (int i = 0; i < 30; i++) { if (i >= uOrbN) break; vec3 d = uOrbs[i].xyz - vObj; float d2 = dot(d, d); float R = uOrbs[i].w * 4.0; acc += uWarm * exp(-d2 / (R * R)); }
          reflectedLight.indirectDiffuse += diffuseColor.rgb * acc * uOrbGain;
          // further down it gets darker and wetter, until the floor glows with the wards
          float deep = clamp(-vObj.y / 150.0, 0.0, 1.0);
          reflectedLight.indirectDiffuse *= mix(1.0, 0.55, deep * uDeep); reflectedLight.directDiffuse *= mix(1.0, 0.45, deep * uDeep);
        }`)
      .replace('#include <fog_fragment>', `gl_FragColor.rgb = mix(gl_FragColor.rgb, uMurkCol, uMurk);\n#include <fog_fragment>`);
  };
  m.customProgramCacheKey = () => 'lure-body-' + (textured ? 1 : 0);
  return m;
}

function mergeLod(meshes, textured) {
  let nv = 0, ni = 0;
  for (const m of meshes) { nv += m.geometry.attributes.position.count; ni += m.geometry.index.count; }
  const pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), uv = textured ? new Float32Array(nv * 2) : null, reg = new Float32Array(nv * 2), idx = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const m of meshes) {
    const g = m.geometry, n = g.attributes.position.count, r = REGION[(m.material.name || 'page').replace('_vc', '')] || REGION.page;
    m.updateMatrix(); const mtx = m.matrix, v = new THREE.Vector3();
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(mtx); pos.set([v.x, v.y, v.z], (ov + i) * 3); reg[(ov + i) * 2] = r[0]; reg[(ov + i) * 2 + 1] = r[1]; }
    const c = g.attributes.color; for (let i = 0; i < n; i++) col.set([c.getX(i), c.getY(i), c.getZ(i)], (ov + i) * 3);
    if (uv) uv.set(g.attributes.uv.array.subarray(0, n * 2), ov * 2);
    const gi = g.index.array; for (let i = 0; i < gi.length; i++) idx[oi + i] = gi[i] + ov;
    ov += n; oi += gi.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aRegion', new THREE.BufferAttribute(reg, 2));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals(); smoothSeams(g, 1e-3); g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------ eyes: instanced, painted with the Fish's paintEye
// A 2x2 canvas atlas holds four different eyes; each instance picks one. A lid of pale skin slides over from the top
// (per-instance aClose), so an eye can shut without any extra geometry.
export function createEyes(count, { quality = 1, seg = 16 } = {}) {
  const S = quality >= 0.8 ? 256 : 160, cv = document.createElement('canvas'); cv.width = cv.height = S * 2; const ctx = cv.getContext('2d');
  const paintAll = (futures, flash) => { for (let k = 0; k < 4; k++) { ctx.save(); ctx.translate((k % 2) * S, (k >> 1) * S); paintEye(ctx, S, 21 + k * 7, futures ? { futures, flash } : {}); ctx.restore(); } tex.needsUpdate = true; };
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; paintAll();
  // the front cap of a sphere (+z), planar-mapped like the Fish's eyes
  const g = new THREE.SphereGeometry(1, seg, Math.max(5, seg >> 1), 0, Math.PI * 2, 0, Math.PI * 0.56); g.rotateX(Math.PI / 2);
  { const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) * 0.5, 0.5 - p.getY(i) * 0.5); }
  const aVar = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2), aClose = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  g.setAttribute('aVar', aVar); g.setAttribute('aClose', aClose);
  const U = { uBase: { value: 0.14 }, uFlash: { value: 0 }, uMurk: { value: 0 }, uMurkCol: { value: new THREE.Color(0x0b1714) }, uLid: { value: new THREE.Color(0xa89c8e) } };
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.12, metalness: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1 });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aVar; attribute float aClose; varying vec3 vEyeP; varying float vClose; varying vec2 vVar;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvVar = aVar; vEyeP = position; vClose = aClose;\n#ifdef USE_MAP\nvMapUv = vMapUv * 0.5 + aVar;\n#endif\n#ifdef USE_EMISSIVEMAP\nvEmissiveMapUv = vEmissiveMapUv * 0.5 + aVar;\n#endif');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vEyeP; varying float vClose; varying vec2 vVar; uniform float uFlash, uMurk, uBase; uniform vec3 uMurkCol, uLid;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        // the lid: pale skin from the top down to 1 - 2*close (a slight curve, like a real lid)
        float edge = 1.0 - 2.05 * vClose + 0.12 * vEyeP.x * vEyeP.x;
        float lid = smoothstep(edge - 0.03, edge + 0.03, vEyeP.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, uLid * (0.8 + 0.2 * vEyeP.y), lid);
        diffuseColor.rgb *= 1.0 - 0.6 * smoothstep(0.09, 0.0, abs(vEyeP.y - edge)) * step(0.02, vClose);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= (uFlash + uBase) * (1.0 - lid);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.5, lid);')
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, uMurkCol, uMurk);\n#include <fog_fragment>');
  };
  mat.customProgramCacheKey = () => 'lure-eyes';
  const mesh = new THREE.InstancedMesh(g, mat, count); mesh.name = 'LureEyes'; mesh.frustumCulled = false;
  const r = mulberry(77), items = [];
  for (let i = 0; i < count; i++) {
    const k = Math.floor(r() * 4); aVar.setXY(i, (k % 2) * 0.5, (k >> 1) * 0.5);
    items.push({ p: new THREE.Vector3(), size: 1, sleep: false, lag: 4 + Math.floor(r() * 12), q: new THREE.Quaternion(), close: 0, closeT: 0, rate: 1.2 + r() * 1.4, out: new THREE.Vector3(0, 0, 1), hold: 0 });
  }
  const hist = [], m4 = new THREE.Matrix4(), tq = new THREE.Quaternion(), tv = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3();
  let future = -1, flashT = 0, flash = 0, painted = false;
  const api = {
    mesh, items, uniforms: U, texture: tex,
    place(i, p, size, { sleep = false, out } = {}) { const e = items[i]; e.p.copy(p); e.size = size; e.sleep = sleep; if (out) e.out.copy(out).normalize(); else e.out.set(-p.x, 0, -p.z).normalize(); e.close = e.closeT = sleep ? 0.45 : 0; },
    // aim at a point now (no lag), e.g. at build time
    aim(i, target) { const e = items[i]; m4.lookAt(target, e.p, up.copy(e.out)); e.q.setFromRotationMatrix(m4); },
    close(i, v, instant = false) { const e = items[i]; if (!e) return; e.closeT = v; if (instant) e.close = v; },
    closeAll(v, instant) { for (let i = 0; i < count; i++) api.close(i, v, instant); },
    showFuture(k, hold = 2.2) { future = k; flashT = hold; },
    // look: world-space point (the camera) the eyes follow, each a few frames late. frame: the parent's inverse world matrix
    update(dt, look, inv = null) {
      if (look) { const l = look.clone(); if (inv) l.applyMatrix4(inv); hist.unshift(l); if (hist.length > 18) hist.pop(); }
      for (let i = 0; i < count; i++) {
        const e = items[i];
        if (hist.length) {
          const tgt = e.sleep ? tv.copy(e.p).add(sc.set(0, -10, 0)) : hist[Math.min(hist.length - 1, e.lag)];
          m4.lookAt(tgt, e.p, up.copy(e.out)); tq.setFromRotationMatrix(m4);
          e.q.slerp(tq, 1 - Math.exp(-e.rate * dt));
        }
        e.close = damp(e.close, e.closeT, e.closeT > e.close ? 14 : 2.5, dt); aClose.setX(i, clamp(e.close, 0, 1));
        m4.compose(e.p, e.q, sc.setScalar(e.size)); mesh.setMatrixAt(i, m4);
      }
      mesh.instanceMatrix.needsUpdate = true; aClose.needsUpdate = true;
      // the Foresight: the futures play in every pupil, flickering
      if (flashT > 0) { flashT -= dt; flash = 1; } else flash = damp(flash, 0, 5, dt);
      if (future >= 0 && flash > 0.02) { paintAll(FUTURES[future % FUTURES.length], flash * (0.75 + 0.25 * Math.sin(performance.now() / 25))); painted = true; }
      else if (painted) { painted = false; future = -1; paintAll(); }
      U.uFlash.value = flash * 0.7;
    },
    get foresight() { return flash; },
    dispose() { g.dispose(); mat.dispose(); tex.dispose(); mesh.removeFromParent(); },
  };
  return api;
}

// ------------------------------------------------------------------ the lure lights: a thin bright core, a soft layered
// falloff (never a flat halo), drifting in a slow spiral. Two draw calls for any number of orbs.
export function createOrbs(list, { warm = 0xffb45a } = {}) {
  const n = list.length, items = list.map((o, i) => ({ base: o.p.clone(), size: o.size, a0: Math.atan2(o.p.z, o.p.x), r0: Math.hypot(o.p.x, o.p.z), ph: i * 2.39, p: o.p.clone(), stare: 0 }));
  const core = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.16, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(warm).multiplyScalar(3), toneMapped: false, fog: false }), n);
  const quad = new THREE.PlaneGeometry(2, 2);
  const gm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uCol: { value: new THREE.Color(warm) }, uGain: { value: 1 }, uFog: { value: 0.006 } },
    vertexShader: `varying vec2 vQ; varying float vFog; uniform float uFog;
      void main(){ vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float s = length(instanceMatrix[0].xyz) * length(modelMatrix[0].xyz);
        vQ = position.xy; c.xy += position.xy * s * 2.6; float d = -c.z; vFog = exp(-uFog * uFog * d * d); gl_Position = projectionMatrix * c; }`,
    fragmentShader: `varying vec2 vQ; varying float vFog; uniform vec3 uCol; uniform float uGain;
      void main(){ float r = length(vQ); if (r > 1.0) discard;
        float a = exp(-r * r * 60.0) * 2.4 + exp(-r * r * 12.0) * 0.55 + exp(-r * r * 3.2) * 0.16;   // core, inner glow, haze
        gl_FragColor = vec4(mix(uCol, vec3(1.0, 0.95, 0.85), exp(-r * r * 60.0)) * a * uGain * vFog, 1.0); }`,
  });
  const glow = new THREE.InstancedMesh(quad, gm, n);
  core.frustumCulled = glow.frustumCulled = false; core.name = 'LureOrbCores'; glow.name = 'LureOrbGlow';
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), fwd = new THREE.Vector3();
  let t = 0;
  const api = {
    core, glow, items, uniforms: gm.uniforms,
    // spin: radians per second around the throat axis (y); bob: metres
    update(dt, { spin = 0.05, bob = 0.6 } = {}) {
      t += dt;
      for (let i = 0; i < n; i++) {
        const o = items[i], a = o.a0 + t * spin * (1 + 0.15 * Math.sin(o.ph)), y = o.base.y + Math.sin(t * 0.5 + o.ph) * bob * o.size;
        o.p.set(Math.cos(a) * o.r0, y, Math.sin(a) * o.r0);
        m4.compose(o.p, q, s.setScalar(o.size)); core.setMatrixAt(i, m4); glow.setMatrixAt(i, m4);
      }
      core.instanceMatrix.needsUpdate = glow.instanceMatrix.needsUpdate = true;
    },
    // how long the camera has been staring straight at one orb (seconds); a small cone, wider for big or near ones
    stare(camera, dt) {
      camera.getWorldDirection(fwd); let best = 0;
      for (const o of items) {
        v.copy(o.p); core.localToWorld(v); const d = v.sub(camera.position); const L = d.length(); if (L < 0.01) continue;
        const ang = Math.acos(clamp(d.dot(fwd) / L, -1, 1)), cone = Math.max(0.045, Math.atan(o.size * core.matrixWorld.getMaxScaleOnAxis() * 0.6 / L));
        o.stare = ang < cone ? o.stare + dt : Math.max(0, o.stare - dt * 2); best = Math.max(best, o.stare);
      }
      return best;
    },
    toWorld(i, out) { return core.localToWorld(out.copy(items[i].p)); },
    dispose() { core.geometry.dispose(); core.material.dispose(); quad.dispose(); gm.dispose(); core.removeFromParent(); glow.removeFromParent(); },
  };
  api.update(0);
  return api;
}

// ------------------------------------------------------------------ createFishTrue: createFish's API
export function createFishTrue(scene, { lod = 0, quality = 1, eyes = true, orbs = true } = {}) {
  const group = new THREE.Group(); group.name = 'FishTrue'; scene.add(group);
  const U = { uOrbs: { value: Array.from({ length: 30 }, () => new THREE.Vector4()) }, uOrbN: { value: 0 }, uOrbGain: { value: 1.3 }, uMurk: { value: 0 }, uDeep: { value: 1 },
    uMurkCol: { value: new THREE.Color(0x0b1714) }, uWarm: { value: new THREE.Color(1.0, 0.62, 0.3) } };
  let body = null, eyeSet = null, orbSet = null, mode = 'rise', t = 0, stareT = 0, staring = 0, future = 0;
  const info = { hospital: new THREE.Vector3(0, -149, 0), eyes: [], orbs: [], tris: 0 };
  const inv = new THREE.Matrix4();
  const api = {
    group, info, uniforms: U, onForesight: null,
    get mode() { return mode; }, get eyes() { return eyeSet; }, get orbs() { return orbSet; }, get body() { return body; },
    ready: loadModel().then(gltf => {
      const root = gltf.scene.getObjectByName('LOD' + lod); if (!root) throw new Error('fish_true: no LOD' + lod);
      const meshes = [], eyeN = [], orbN = [];
      root.traverse(o => { if (o.isMesh) meshes.push(o); else if (/_eye\d/.test(o.name)) eyeN.push(o); else if (/_orb\d/.test(o.name)) orbN.push(o); else if (/_hospital/.test(o.name)) info.hospital.copy(o.position); });
      const textured = lod < 2, atlas = textured ? meshes[0].material.map : null;
      if (atlas) { atlas.wrapS = atlas.wrapT = THREE.ClampToEdgeWrapping; atlas.anisotropy = 4; atlas.needsUpdate = true; }
      const geo = mergeLod(meshes, textured);
      body = new THREE.Mesh(geo, bodyMaterial(atlas, U, textured)); body.name = 'FishTrueBody'; body.frustumCulled = false; group.add(body);
      info.tris = geo.index.count / 3;
      if (eyes && eyeN.length) {
        eyeSet = createEyes(eyeN.length, { quality, seg: lod === 0 ? 16 : 12 }); group.add(eyeSet.mesh);
        eyeN.forEach((o, i) => { eyeSet.place(i, o.position, o.scale.x, { sleep: !!(o.userData && o.userData.sleep) }); eyeSet.aim(i, new THREE.Vector3(0, 40, 0)); });
        info.eyes = eyeN.map(o => ({ p: o.position.clone(), size: o.scale.x })); info.tris += eyeN.length * eyeSet.mesh.geometry.index.count / 3;
      }
      if (orbs && orbN.length) {
        orbSet = createOrbs(orbN.map(o => ({ p: o.position, size: o.scale.x }))); group.add(orbSet.core, orbSet.glow);
        info.orbs = orbN.map(o => ({ p: o.position.clone(), size: o.scale.x })); info.tris += orbN.length * (orbSet.core.geometry.attributes.position.count / 3 + 2);
      }
      api.setMode(mode);
      return api;
    }),
    // 'rise' (the pull-back: all of it lit), 'shadow' (Night 5: murky, under water), 'still' (OVERGROWN: no drift)
    setMode(m) {
      mode = m; const shadow = m === 'shadow';
      U.uMurk.value = shadow ? 0.55 : 0; if (eyeSet) eyeSet.uniforms.uMurk.value = shadow ? 0.35 : 0;
      if (orbSet) orbSet.uniforms.uGain.value = shadow ? 0.6 : 1;
    },
    showFuture(k, hold) { if (eyeSet) eyeSet.showFuture(k, hold); },
    update(dt, { look, gaze } = {}) {
      dt = Math.min(dt, 0.1); t += dt;
      group.updateMatrixWorld(true); inv.copy(group.matrixWorld).invert();
      if (orbSet) {
        orbSet.update(dt, { spin: mode === 'still' ? 0.01 : 0.05 });
        const n = Math.min(30, orbSet.items.length); U.uOrbN.value = n;
        for (let i = 0; i < n; i++) { const o = orbSet.items[i]; U.uOrbs.value[i].set(o.p.x, o.p.y, o.p.z, o.size * 1.4); }
        // staring at one starts the Foresight
        if (gaze) {
          stareT = orbSet.stare(gaze, dt);
          if (stareT > 1.2 && staring <= 0) { staring = 6; future = (future + 1) % FUTURES.length; api.showFuture(future, 2.6); api.onForesight && api.onForesight(future); }
          staring -= dt;
        }
      }
      if (eyeSet) eyeSet.update(dt, look, inv);
    },
    get stare() { return stareT; },
    dispose() { group.removeFromParent(); if (body) { body.geometry.dispose(); body.material.dispose(); } eyeSet && eyeSet.dispose(); orbSet && orbSet.dispose(); },
  };
  return api;
}
