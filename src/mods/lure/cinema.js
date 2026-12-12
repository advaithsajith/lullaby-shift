// The Lure, in-engine cinematics (docs/v2/FISH-TRUE-FORM.md, SHOTS.md G2):
//   pullback  FOUND ending: through the hatch, up the stalk, past the eyes and the lure lights, out past the lips,
//             until St. Wren's is a small cluster of warm lights in the throat. SB48 "one room, two sizes" + L8.5.
//   roots     OVERGROWN ending: the plants' roots, through the drained pool floor, grow into pale flesh with page-scales.
// Both render with the game's own renderer into its own scene, for a few seconds, then hand the canvas back.
// Check lines (verified on real frames by art-src/fish_true/check.mjs):
//   pullback: the creature's outline never fully enters frame; the hospital lights read as a cluster at phone size.
//   roots:    one shot, held; the roots meet the flesh in frame; nothing bleeds.
import * as THREE from 'three';
import { createFishTrue } from '../creatures/fish_true.js';

const $ = id => document.getElementById(id);
const ease = t => t * t * (3 - 2 * t), clamp01 = t => Math.min(1, Math.max(0, t));

// a lit window grid for the hospital miniature (warm, 30-60 % of windows lit, as the Worlds "City at Night" recipe)
function windowsTexture(seed = 3) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const c = cv.getContext('2d');
  c.fillStyle = '#060504'; c.fillRect(0, 0, 128, 64); let s = seed;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let y = 5; y < 60; y += 15) for (let x = 4; x < 126; x += 12.5) { if (r() < 0.55) { const k = 0.6 + r() * 0.4; c.fillStyle = `rgb(${255 * k | 0},${178 * k | 0},${96 * k | 0})`; c.fillRect(x, y, 7, 8); } }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

// St. Wren's at the bottom of the throat: a few blocks of lit wards, the hydrotherapy wing under the stalk, its hatch
function hospital(at) {
  const g = new THREE.Group(); g.name = 'StWrens'; g.position.copy(at);
  const tex = windowsTexture();
  const mat = new THREE.MeshLambertMaterial({ color: 0x1a1612, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 2.2, fog: false });   // lit windows carry through the haze
  const roof = new THREE.MeshLambertMaterial({ color: 0x2a2622 });
  // blocks from the approved hero frame (ref_frame.py hospital()), x1.5; blender (x, y, z) -> three (x, z, -y)
  const blocks = [[0, 0, 3.2, 1.4, 1.6], [2.6, 1.0, 1.6, 1.2, 2.4], [-2.4, 0.8, 1.4, 1.6, 1.2], [0.6, -1.9, 2.2, 0.9, 1.0], [-1.2, 2.2, 1.1, 0.9, 2.9]];
  for (const [x, y, sx, sy, sz] of blocks) {
    const geo = new THREE.BoxGeometry(sx * 1.5, sz * 1.5, sy * 1.5); const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx * 0.5, uv.getY(i) * sz * 0.4);
    const m = new THREE.Mesh(geo, mat); m.position.set(x, sz * 0.75, -y); g.add(m);   // roofs lit too (skylights, plant-room lamps): it must read from straight above
  }
  // the hydrotherapy wing under the stalk, and its hatch: the only warm square in a dark roof
  const hw = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 1.6), [mat, mat, roof, roof, mat, mat]); hw.position.set(1.5, 0.7, -2.0 - 0.6); g.add(hw);
  const hatch = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ color: 0xffc27a, toneMapped: false })); hatch.rotation.x = -Math.PI / 2; hatch.position.set(1.5, 1.405, -2.0 - 0.6); g.add(hatch);
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.26, 4, 1, Math.PI / 4), new THREE.MeshLambertMaterial({ color: 0x3a3732 })); rim.rotation.x = -Math.PI / 2; rim.position.set(1.5, 1.41, -2.6); g.add(rim);
  const light = new THREE.PointLight(0xffb070, 60, 40, 1.6); light.position.set(0, 6, 0); g.add(light);
  g.userData.hatch = new THREE.Vector3(1.5, 1.41, -2.6).add(at);
  g.userData.dispose = () => { tex.dispose(); mat.dispose(); roof.dispose(); g.traverse(o => o.geometry && o.geometry.dispose()); hatch.material.dispose(); rim.material.dispose(); };
  return g;
}

// one cinematic: own scene and camera, rendered by the game's renderer until done (or tapped through)
async function run({ renderer, build, duration, line, lineAt = 0.6, speed = 1, onFrame, tapSkip = true }) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1, 0.05, 900);
  const ctx = await build(scene, cam);
  const ov = $('overlay'); const prev = ov ? ov.className : '';
  if (ov) { ov.className = 'on'; ov.style.background = 'transparent'; ov.innerHTML = '<div id="cutline"></div>'; }
  const cl = $('cutline');
  const size = new THREE.Vector2();
  let t = 0, last = performance.now(), skip = false, shown = false;
  if (ov && tapSkip) ov.onclick = () => { skip = true; };
  window.__lureCine = { scene, cam, ctx, get t() { return t; }, duration };
  await new Promise(res => {
    const step = now => {
      const dt = Math.min(0.1, (now - last) / 1000) * speed; last = now; t += dt;
      renderer.getSize(size); const portrait = size.y > size.x; cam.aspect = size.x / size.y; cam.fov = portrait ? 74 : 46; cam.updateProjectionMatrix();
      ctx.update(Math.min(1, t / duration), dt, cam, portrait);
      renderer.setRenderTarget(null); renderer.info.autoReset = true; renderer.render(scene, cam);
      window.__perf = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, cine: true };
      onFrame && onFrame(t);
      if (cl && line && !shown && t > duration * lineAt) { shown = true; cl.textContent = line; cl.className = 'show quote'; }
      if (t >= duration || skip) res(); else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  if (cl) cl.className = '';
  if (ov) { ov.onclick = null; ov.style.background = ''; ov.className = 'on black'; ov.innerHTML = ''; }
  ctx.dispose(); window.__lureCine = null;
  await new Promise(r => setTimeout(r, 600 / speed));
  if (ov && prev !== 'on black') ov.className = prev;
}

// ------------------------------------------------------------------ FOUND: the pull-back (G2 / T6)
export function pullback({ renderer, line, speed = 1, quality = 1, gentle = false } = {}) {
  return run({ renderer, line, lineAt: 0.62, speed, duration: 14.5, build: async (scene, cam) => {
    scene.background = new THREE.Color(0x020607); scene.fog = new THREE.FogExp2(0x041214, 0.011);
    scene.add(new THREE.HemisphereLight(0x5f8a96, 0x0a0505, 0.16));
    const key = new THREE.DirectionalLight(0x8fb6c6, 0.3); key.position.set(0.2, 1, 0.3); scene.add(key);   // grey rain-light from straight above
    const ft = createFishTrue(scene, { lod: 0, quality }); await ft.ready; ft.setMode('rise');
    const H = hospital(ft.info.hospital); scene.add(H);
    const hatch = H.userData.hatch;
    // camera beats: the approved pullback.py beats, blender (x, y, z) -> three (x, z, -y); the first two leave the hatch
    const P = [
      [0.00, [hatch.x + 0.02, hatch.y + 0.55, hatch.z + 0.05], [hatch.x, hatch.y - 1, hatch.z]],          // down through the hatch: the warm square fills the frame
      [0.10, [hatch.x + 0.3, hatch.y + 3.2, hatch.z + 0.9], [hatch.x, hatch.y - 0.6, hatch.z]],           // clearing the opening: the roof, the wards: a miniature
      [0.26, [5.0, -124, -1.5], [0.5, -150, -1.0]],                                                       // the hospital fills the frame below
      [0.44, [-1.5, -88, 3.0], [0.5, -150, -1.5]],                                                        // rising beside the stalk, the first lure lights pass
      [0.62, [-3.0, -48, 14], [0.0, -140, -3.0]],                                                         // the eyes everywhere now
      [0.76, [-4.0, 8, 31], [0.0, -125, -4.0]],                                                           // through the mouth
      [0.80, [-4.0, 30, 40], [0.0, -110, -4.0]],                                                          // the approved hero frame
      [1.00, [-4.0, 30.5, 40.6], [0.0, -110, -4.0]],                                                      // a breath of drift in the hold
    ].map(([k, p, q]) => [k, new THREE.Vector3(...p), new THREE.Vector3(...q)]);
    const cp = new THREE.CatmullRomCurve3(P.map(b => b[1]), false, 'centripetal'), ct = new THREE.CatmullRomCurve3(P.map(b => b[2]), false, 'centripetal');
    const keyU = P.map((b, i) => [b[0], i / (P.length - 1)]);
    const u = k => { for (let i = 1; i < keyU.length; i++) if (k <= keyU[i][0]) { const a = keyU[i - 1], b = keyU[i], s = (k - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * ease(s); } return 1; };
    const tgt = new THREE.Vector3();
    return {
      ft, hospital: H,
      update(k, dt, c, portrait) {
        const uu = u(k); cp.getPoint(uu, c.position); ct.getPoint(uu, tgt); c.lookAt(tgt);
        // in portrait the frame is tall: step back a little at the hero frame so the lips still cut two edges
        if (portrait) c.position.y += 8 * ease(clamp01((k - 0.62) / 0.2));
        // the ward lights ramp up as we pull away (pullback.py), the lure lights keep turning, the eyes follow us late
        H.children[H.children.length - 1].intensity = 20 + 140 * ease(Math.min(1, k / 0.5));
        ft.update(dt, { look: c.position });
        // in the hold, the biggest eye by the lip (eye 0), which has been looking into the wall, rolls round to you
        const e0 = ft.eyes && ft.eyes.items[0]; if (e0) { e0.sleep = k < 0.9; e0.rate = k < 0.9 ? 1 : 9; }
        c.updateMatrixWorld();
      },
      dispose() { ft.dispose(); H.userData.dispose(); scene.traverse(o => o.isLight && o.dispose && o.dispose()); },
    };
  } });
}

// ------------------------------------------------------------------ OVERGROWN: what lay beneath (one shot, held)
export function roots({ renderer, line, speed = 1, quality = 1 } = {}) {
  return run({ renderer, line, lineAt: 0.35, speed, duration: 9, build: async (scene, cam) => {
    scene.background = new THREE.Color(0x030605); scene.fog = new THREE.FogExp2(0x0b1210, 0.06);
    scene.add(new THREE.HemisphereLight(0x8aa69c, 0x1a1210, 0.5));
    const key = new THREE.DirectionalLight(0xc8dcd4, 1.1); key.position.set(-0.6, 1, 0.4); scene.add(key);                // grey rain-light through the glass
    const rimL = new THREE.PointLight(0xffb06a, 6, 6, 2); rimL.position.set(1.2, -0.3, -1.6); scene.add(rimL);            // a lure light, far under
    // the flesh: the true form's lips, close (LOD 1), with its page-scale skin; the pool floor broken open above it
    const ft = createFishTrue(scene, { lod: 1, quality, eyes: true, orbs: false }); await ft.ready; ft.setMode('still');
    ft.group.scale.setScalar(0.05); ft.group.position.set(-2.7, -2.1, 0); ft.group.rotation.y = 0.2;
    // drained pool floor: tiles with a ragged hole the camera looks through
    const tiles = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'); c.fillStyle = '#9fb3ad'; c.fillRect(0, 0, 128, 128); c.strokeStyle = '#26302c'; c.lineWidth = 3; for (let i = 0; i <= 128; i += 32) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, 128); c.moveTo(0, i); c.lineTo(128, i); c.stroke(); } const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 10); return t; })();
    const shape = new THREE.Shape(); shape.moveTo(-6, -6); shape.lineTo(6, -6); shape.lineTo(6, 6); shape.lineTo(-6, 6);
    const hole = new THREE.Path(); for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI * 2, r = 1.05 + 0.25 * Math.sin(a * 5) + 0.12 * Math.sin(a * 11); hole.lineTo(Math.cos(a) * r * 1.3, Math.sin(a) * r); } shape.holes.push(hole);
    const floor = new THREE.Mesh(new THREE.ShapeGeometry(shape, 8), new THREE.MeshLambertMaterial({ map: tiles, color: 0xb4c2bc })); floor.rotation.x = -Math.PI / 2; scene.add(floor);
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.3, 0.25, 24, 1, true), new THREE.MeshLambertMaterial({ color: 0x2b2a24, side: THREE.DoubleSide })); edge.scale.set(1.3, 1, 1); edge.position.y = -0.14; scene.add(edge);
    // the roots: dark, from the soil above, down through the hole, thinning into the flesh where they go pale
    const rootMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const rootG = []; let seed = 5; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 14; k++) {
      const a = r() * Math.PI * 2, x0 = Math.cos(a) * (0.6 + r() * 0.9), z0 = Math.sin(a) * (0.5 + r() * 0.7);
      const pts = []; let x = x0, y = 0.35, z = z0;
      for (let i = 0; i < 8; i++) { pts.push(new THREE.Vector3(x, y, z)); x += (r() - 0.5) * 0.35 - x * 0.12; z += (r() - 0.5) * 0.3 - z * 0.1; y -= 0.2 + r() * 0.14; }
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.035 + r() * 0.03, 6, false);
      const p = g.attributes.position, col = new Float32Array(p.count * 3), rad = new Float32Array(p.count);
      for (let i = 0; i < p.count; i++) { const yy = p.getY(i), into = THREE.MathUtils.smoothstep(-0.9, -1.7, yy); col.set([0.18 + into * 0.55, 0.14 + into * 0.5, 0.1 + into * 0.45], i * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); rootG.push(g);
    }
    const rootsMesh = rootG.map(g => new THREE.Mesh(g, rootMat)); rootsMesh.forEach(m => scene.add(m));
    // plants above (dark leaves at the frame top), white flowers: a few cards
    const leafM = new THREE.MeshLambertMaterial({ color: 0x35603a, side: THREE.DoubleSide });
    for (let k = 0; k < 18; k++) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.11, 7), leafM); l.scale.set(1, 0.45, 1); l.position.set((r() - 0.5) * 4, 0.05 + r() * 0.2, (r() - 0.5) * 3); l.rotation.set(-Math.PI / 2 + (r() - 0.5), r() * 6, 0); scene.add(l); }
    return {
      ft, update(k, dt, c, portrait) {
        // held: the camera barely moves (cinema skill: slow), a drip of light from the lure under the flesh
        c.position.set(0.2 + k * 0.08, (portrait ? 3.3 : 2.6) - k * 0.2, portrait ? 1.7 : 1.9); c.lookAt(0.05, -0.6, -0.1);
        rimL.intensity = 4 + 2 * Math.sin(k * 9);
        ft.update(dt, { look: c.position });
      },
      dispose() { ft.dispose(); tiles.dispose(); floor.geometry.dispose(); floor.material.dispose(); edge.geometry.dispose(); edge.material.dispose(); rootG.forEach(g => g.dispose()); rootMat.dispose(); leafM.dispose(); },
    };
  } });
}
