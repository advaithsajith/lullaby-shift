// Runs in headless Chrome: Hale (and the Fish) drawn by the game's own renderer setup, LOD 0 and LOD 1 side by side,
// for the GRAPHICS item 2 check. Driven by scripts/lod-check.mjs.
import * as THREE from 'three';
import { createHale, createFish } from '../../src/mods/creatures/index.js';

const W = 480, H = 640;
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

function corridor(scene) {   // a plain dark ward corridor, the game's fog and hemi light, a torch from the camera
  const FOG = 0x0a0f0c; scene.background = new THREE.Color(FOG); scene.fog = new THREE.FogExp2(FOG, 0.075);
  scene.add(new THREE.HemisphereLight(0xcfe0d0, 0x2a3326, 0.25));
  const m = new THREE.MeshStandardMaterial({ color: 0x6f7a70, roughness: 0.8 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 40), m); floor.rotation.x = -Math.PI / 2; floor.position.z = -10; scene.add(floor);
  for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(40, 3), m); w.rotation.y = -s * Math.PI / 2; w.position.set(s * 1.6, 1.5, -10); scene.add(w); }
}

window.check = async ({ who = 'hale', stage = 1, dist = 8, lod = 0, mode = 'rise', zoom = 1, quality = 0.5, pose = 'idle', t = 1.2 }) => {
  let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // same blinks and twitches in both frames
  const scene = new THREE.Scene(); corridor(scene);
  const cam = new THREE.PerspectiveCamera(76 / zoom, W / H, 0.03, 120); cam.position.set(0, 1.62, 0); scene.add(cam);
  const torch = new THREE.SpotLight(0xfff1dc, 14, 22, 0.46, 0.65, 1.4); torch.position.set(0.12, -0.15, 0); cam.add(torch);
  const tgt = new THREE.Object3D(); tgt.position.set(0, 0, -4); cam.add(tgt); torch.target = tgt;
  let c, info = {};
  if (who === 'hale') {
    c = createHale(scene, { stage, quality, drips: false, trail: false });
    c.group.position.set(0, 0, -dist); c.setPose(pose);
    for (let i = 0; i < Math.round(t / 0.05); i++) c.update(0.05, { look: cam.position, lit: true });
    cam.lookAt(0, zoom > 1 ? 1.55 : 1.0, -dist);
  } else {
    c = createFish(scene, { quality, forward: '-z', length: 5 }); c.setMode(mode);
    c.group.position.set(0, mode === 'shadow' ? -0.6 : 1.2, -dist); c.update(0.016, { look: cam.position });
    cam.lookAt(0, 0.8, -dist);
  }
  c.lod.force(lod);
  renderer.render(scene, cam);
  info = { level: c.lod.level, levels: c.lod.levels, tris: renderer.info.render.triangles, calls: renderer.info.render.calls };
  const url = renderer.domElement.toDataURL('image/png');
  c.dispose();
  return { url, ...info };
};
