// v2 / GRAPHICS item 2: distance LODs for Hale and the Fish, built in Blender (art-src/creature_lods/build.py).
// Each LOD is only an index list over the creature's own LOD 0 vertices, so LOD 1 and LOD 2 share LOD 0's vertex buffer,
// skin weights, masks, skeleton and shader material: stage look, poses, blinks, eye-shine and the Foresight are the live
// ones at every LOD. Switching swaps mesh.geometry (the same attributes with another index), chosen by distance to the
// camera that is drawing, just before the mesh is drawn (the renderer calls update(camera) on objects with isLOD).
import * as THREE from 'three';
import { CREATURE_LODS_GLB } from './lods_data.js';

let META = null, BIN = null;
const decoded = new Map();
function load() {
  if (META) return;
  const b = Uint8Array.from(atob(CREATURE_LODS_GLB), c => c.charCodeAt(0)), dv = new DataView(b.buffer);
  const jl = dv.getUint32(12, true), js = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + jl)));
  META = js; BIN = b.subarray(20 + jl + 8);
}
// delta + zigzag + varint (see build.py)
function decode(view, count) {
  const out = new Uint32Array(count); let p = view.byteOffset || 0, prev = 0;
  for (let i = 0; i < count; i++) {
    let z = 0, s = 0, c; do { c = BIN[p++]; z += (c & 0x7f) * 2 ** s; s += 7; } while (c & 0x80);
    prev += (z % 2) ? -(z + 1) / 2 : z / 2; out[i] = prev;
  }
  return out;
}
function indexLists(name, vertexCount) {
  load();
  const m = META.extras.lullabyLods[name];
  if (!m || m.vertexCount !== vertexCount) { console.warn(`creature LODs: ${name} was built for ${m && m.vertexCount} vertices, the game made ${vertexCount}; drawing LOD 0 only. Rebuild with art-src/creature_lods/build.py.`); return null; }
  if (!decoded.has(name)) decoded.set(name, Object.entries(m.lods).map(([k, v]) => [+k, decode(META.bufferViews[v.view], v.count)]).sort((a, b) => a[0] - b[0]).map(e => e[1]));
  return decoded.get(name);
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
// mesh: the creature's one body mesh (Mesh or SkinnedMesh). pick(distance) -> 0, 1 or 2. Returns { level, force(n|null), dispose() }.
export function attachLod(mesh, name, pick, { hysteresis = 0.5 } = {}) {
  const base = mesh.geometry, geos = [base];
  let lists = null; try { lists = indexLists(name, base.attributes.position.count); } catch (e) { console.warn('creature LODs:', e); }
  for (const ix of lists || []) {
    const g = new THREE.BufferGeometry();
    for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);   // shared, uploaded once
    g.setIndex(new THREE.BufferAttribute(base.attributes.position.count < 65536 ? Uint16Array.from(ix) : ix, 1));
    g.boundingSphere = base.boundingSphere; g.boundingBox = base.boundingBox; g.name = `${name}_lod${geos.length}`;
    geos.push(g);
  }
  let level = 0, forced = null;
  const set = (n) => { n = Math.max(0, Math.min(geos.length - 1, n)); if (n !== level) { level = n; mesh.geometry = geos[n]; } };
  const ctl = new THREE.Object3D(); ctl.name = 'lod';
  ctl.isLOD = true; ctl.autoUpdate = true;
  ctl.update = (camera) => {
    if (geos.length < 2) return;
    if (forced !== null) return set(forced);
    camera.getWorldPosition(_a); mesh.getWorldPosition(_b); const d = _a.distanceTo(_b), want = pick(d);
    if (want !== level && pick(d + (want > level ? -hysteresis : hysteresis)) === want) set(want);
  };
  ctl.raycast = () => {};
  // first child of the mesh's parent, so it runs before the mesh is queued for this frame
  const parent = mesh.parent; parent.add(ctl); parent.children.splice(parent.children.indexOf(ctl), 1); parent.children.unshift(ctl);
  return {
    get level() { return level; }, get levels() { return geos.length; },
    force(n) { forced = n == null ? null : n; if (forced !== null) set(forced); },
    dispose() { ctl.removeFromParent(); mesh.geometry = base; for (let i = 1; i < geos.length; i++) geos[i].dispose(); },
  };
}
