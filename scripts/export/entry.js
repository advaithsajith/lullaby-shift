// Runs inside headless Chrome: builds the game's own creatures and exports them as .glb for Blender.
// This is how v2 meets the cinema skill's rule "never model a hero creature from scratch": the game's models are the
// supplied models for every Blender shot and bake.
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { createHale, createFish } from '../../src/mods/creatures/index.js';

const JOBS = {
  fish: s => { const f = createFish(s, { quality: 1, forward: '+z', length: 8.1 }); f.setMode('rise'); f.update(0.016, { look: new THREE.Vector3(0, 1, 12) }); return f.group; },
  fish_dead: s => { const f = createFish(s, { quality: 1 }); f.setMode('dead'); f.update(0.016, { look: new THREE.Vector3(0, 1, 12) }); return f.group; },
  ...Object.fromEntries([1, 2, 3, 4].map(n => [`hale${n}`, s => { const h = createHale(s, { stage: n, quality: 1 }); h.setPose('idle'); h.update(0.016, { look: new THREE.Vector3(0, 1.6, 3) }); return h.group; }])),
};

window.exportModel = async (name) => {
  const scene = new THREE.Scene();
  const root = JOBS[name](scene);
  root.updateMatrixWorld(true);
  const stats = { meshes: 0, tris: 0 };
  root.traverse(o => { if (o.isMesh && o.visible) { stats.meshes++; const g = o.geometry; stats.tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  const glb = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true, animations: [] });
  const bytes = new Uint8Array(glb); let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { b64: btoa(s), ...stats };
};
window.exportNames = Object.keys(JOBS);
