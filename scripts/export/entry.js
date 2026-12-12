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
  // LOD sources (GRAPHICS item 2): the exact vertex buffers the game builds, unposed (Hale in his bind pose, the Fish's body
  // before its shader swims it), one per quality tier. art-src/creature_lods/build.py decimates these into index-only LODs.
  ...Object.fromEntries([['hale_src_q1', 'hale', 1], ['hale_src_q05', 'hale', 0.5], ['fish_src_q1', 'fish', 1], ['fish_src_q05', 'fish', 0.5]].map(([k, who, q]) => [k, s => {
    const src = who === 'hale' ? createHale(s, { quality: q, drips: false, trail: false }).mesh.geometry : createFish(s, { quality: q }).body.geometry;
    const g = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'aMask', 'aMask2']) g.setAttribute(a, src.attributes[a]); g.setIndex(src.index);
    const root = new THREE.Group(); root.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial())); return root;
  }])),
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
