// Runs inside headless Chrome: builds real game cells with the game's own Builder, palette and shaders, lights them with
// a torch like the body module's, and renders check stills (shot-book "Check the result" on real frames).
import * as THREE from 'three';
import { NIGHTS } from '../../src/mods/world/cells.js';
import { Builder, buildShell, finish } from '../../src/mods/world/build.js';
import { palette, U } from '../../src/mods/world/materials.js';

const W = 390, H = 844;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

function cell(night, id, S) {
  const N = NIGHTS(night, night * 31 + 7, 12345);
  Object.assign(N.state, S || {});
  const t = N.templates.find(t => t.id === id);
  const B = new Builder(t, 1, 1); buildShell(B, t); if (t.build) t.build(B, N.state, t);
  const f = finish(B), P = palette(), g = new THREE.Group();
  for (const [k, geo] of f.geos) if (!k.startsWith('sign:')) g.add(new THREE.Mesh(geo, P[k] || P.paint));
  return { g, t };
}

// shot: { night, id, S, cam:[x,y,z], look:[x,y,z], torch:[x,y,z], aim:[x,y,z], amb, t }
window.still = async (o) => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x050605);
  const { g } = cell(o.night, o.id, o.S); scene.add(g);
  scene.add(new THREE.HemisphereLight(0xcfe0d0, 0x2a3326, o.amb ?? 0.06));
  const cam = new THREE.PerspectiveCamera(72, W / H, 0.03, 60); cam.position.set(...o.cam); cam.lookAt(...o.look); scene.add(cam);
  const torch = new THREE.SpotLight(0xfff1dc, o.I ?? 14, 22, 0.46, 0.65, 1.4); torch.position.set(...o.torch); torch.target.position.set(...o.aim);
  scene.add(torch, torch.target);
  U.uTime.value = o.t ?? 3; U.uFlick.value = 1;
  await new Promise(r => setTimeout(r, 300));            // let the baked JPEGs decode (they normally do during the menu)
  renderer.compile(scene, cam); renderer.render(scene, cam);
  const info = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles,
    paper: g.children.some(m => m.material === palette().paper), normalMaps: g.children.filter(m => m.material.normalMap).map(m => Object.keys(palette()).find(k => palette()[k] === m.material)) };
  return { img: renderer.domElement.toDataURL('image/jpeg', 0.9), info };
};
window.ready = true;
