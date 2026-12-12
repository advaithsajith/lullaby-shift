// Lullaby Shift / world: a non-Euclidean St. Wren's.
//
// The building is a graph of cells (rooms, corridor segments, stair flights). Nothing has a fixed place:
// every frame the cells you could see are laid out *around the cell you are standing in*, by walking the
// links outward through doorways. Links can be anything: a corridor can lead back into itself, a door can
// open onto the room you just left, a small door can hold a big room. When two cells would land in the same
// space, the nearer one wins, and the swap is only ever made while the loser is out of sight (doors closed,
// behind a corner, behind you). The player never teleports, so the core needs nothing special: just call
// update() and use collide()/floorAt()/surfaceAt().
import * as THREE from 'three';
import { U, MAXFIX, palette, signMaterial, rainMaterial, glowMaterial, shaftMaterial, contactMaterial, leafFallMaterial, setInk, flicker } from './materials.js';
import { Builder, buildShell, finish, rectFloor, SIDE_Q } from './build.js';
import { NIGHTS } from './cells.js';
import { bakeTemplate, bakeMaterial } from './bake.js';   // v2 baked light (GRAPHICS item 1)

const MAXD = 5, MAXI = 18;
const rot = (k, x, z) => { k = ((k % 4) + 4) % 4; return k === 0 ? [x, z] : k === 1 ? [-z, x] : k === 2 ? [-x, -z] : [z, -x]; };
const DIRV = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export function createWorld(scene, { night = 1, seed = 1, quality = 1, runSeed, shadows = false, renderer = null, probe: probeOpt = true } = {}) {
  quality = Math.max(0.3, Math.min(1, quality));
  const root = new THREE.Group(); root.name = 'lullaby-world'; scene.add(root);
  const P = palette();
  const hemi = new THREE.HemisphereLight(0xcfe0d0, 0x2a3326, 0.25); root.add(hemi);
  const fog = new THREE.FogExp2(0x4d5a4c, 0.06);
  const prevFog = scene.fog, prevBg = scene.background;
  scene.fog = fog; scene.background = new THREE.Color(0x0c100d);
  const rainMat = rainMaterial(), glowMat = glowMaterial(), shaftMat = shaftMaterial(), blobMat = contactMaterial(), fallMat = leafFallMaterial();
  const signMats = new Map();
  const tmp = new THREE.Vector3(), proj = new THREE.Matrix4(), frustumM = new THREE.Matrix4();

  let N, S, insts = [], current = null, feetY = 0, time = 0, events = [];
  const doors = new Map();                       // world-position key -> door object
  const T = new Map();                           // template id -> template
  const places = {};
  let dirty = true, rippleI = 0, lastStepRip = 0, flickT = 0;

  // ------------------------------------------------------------------ templates
  function prepare(t) {
    const ports = t.portals.filter(p => !p.when || p.when(S));
    const key = (t.variant ? t.variant(S) : '') + '|' + ports.map(p => p.id).join(',');
    if (t.built && t.builtKey === key) return t.built;
    if (t.built) t.old = (t.old || []).concat([t.built]);   // keep old geometry alive for instances still showing it
    const B = new Builder(t, seed + hashStr(t.id) + hashStr(key), quality);
    buildShell(B, { ...t, portals: ports });
    if (t.build) t.build(B, S, t);
    const f = finish(B);
    const ver = (t.ver || 0) + 1; t.ver = ver;
    t.built = { ver, key, ports, hides: B.hides, geos: f.geos, rains: f.rains, glow: f.glow, shaft: f.shaft, blob: f.blob, fall: f.fall, segs: B.segs, fixtures: B.fixtures, signs: B.signs };
    t.built.bakePage = bakeTemplate(t, t.built);   // v2 bake hook: -1 when this cell has no bake
    t.builtKey = key;
    return t.built;
  }
  function material(k, built) {
    if (k.startsWith('sign:')) { if (!signMats.has(k)) { const s = built.signs.get(k); signMats.set(k, signMaterial(s.text, s.o)); } return signMats.get(k); }
    return bakeMaterial(P[k] || P.paint, built.geos.get(k)?.attributes.aBake ? built.bakePage : -1);   // v2 bake hook
  }

  // ------------------------------------------------------------------ placement
  function portalWorld(t, p, k, tx, ty, tz) {
    const r = t.rects.find(r => p.x >= r.x0 - 0.02 && p.x <= r.x1 + 0.02 && p.z >= r.z0 - 0.02 && p.z <= r.z1 + 0.02) || t.rects[0];
    const [wx, wz] = rot(k, p.x, p.z);
    return { x: wx + tx, z: wz + tz, y: rectFloor(r, p.x, p.z) + ty, dir: (SIDE_Q[p.side] + k) % 4 };
  }
  function spec(t, k, tx, ty, tz) {
    const boxes = t.rects.map(r => {
      const [ax, az] = rot(k, r.x0, r.z0), [bx, bz] = rot(k, r.x1, r.z1);
      const f0 = Math.min(rectFloor(r, r.x0, r.z0), rectFloor(r, r.x1, r.z1)), f1 = Math.max(rectFloor(r, r.x0, r.z0), rectFloor(r, r.x1, r.z1));
      return { x0: Math.min(ax, bx) + tx, x1: Math.max(ax, bx) + tx, z0: Math.min(az, bz) + tz, z1: Math.max(az, bz) + tz, y0: f0 + ty, y1: (r.top ?? f1 + (r.h ?? t.h ?? 3)) + ty };
    });
    const ver = t.built ? t.built.ver : 0, ports = t.built ? t.built.ports : t.portals;
    return { t, ports, k: ((k % 4) + 4) % 4, tx, ty, tz, boxes, key: `${t.id}#${ver}|${((k % 4) + 4) % 4}|${Math.round(tx * 50)}|${Math.round(ty * 50)}|${Math.round(tz * 50)}` };
  }
  function overlaps(a, b) {
    if (a.t.stack && b.t.stack) return false;
    for (const p of a.boxes) for (const q of b.boxes) {
      if (p.x0 < q.x1 - 0.06 && q.x0 < p.x1 - 0.06 && p.z0 < q.z1 - 0.06 && q.z0 < p.z1 - 0.06 && p.y0 < q.y1 - 0.1 && q.y0 < p.y1 - 0.1) return true;
    }
    return false;
  }
  function neighbourSpec(a, p) {
    const link = N.link(a.t.id, p.id, S);
    if (!link) return null;
    const t2 = T.get(link[0]); if (!t2) return null; prepare(t2);
    const q = t2.built.ports.find(o => o.id === link[1]); if (!q) return null;
    const W = portalWorld(a.t, p, a.k, a.tx, a.ty, a.tz);
    const k2 = ((SIDE_Q[p.side] + a.k + 2 - SIDE_Q[q.side]) % 4 + 4) % 4;
    const [qx, qz] = rot(k2, q.x, q.z);
    const qr = t2.rects.find(r => q.x >= r.x0 - 0.02 && q.x <= r.x1 + 0.02 && q.z >= r.z0 - 0.02 && q.z <= r.z1 + 0.02) || t2.rects[0];
    return spec(t2, k2, W.x - qx, W.y - rectFloor(qr, q.x, q.z), W.z - qz);
  }
  const doorKey = (W) => `${Math.round(W.x * 20)},${Math.round(W.y * 20)},${Math.round(W.z * 20)}`;
  function portalPassable(a, p) {
    if (!p.door || p.door === 'arch') return true;
    if (p.door === 'locked' || (p.lock && p.lock(S))) return false;
    const d = doors.get(doorKey(portalWorld(a.t, p, a.k, a.tx, a.ty, a.tz)));
    if (d && d.forced) return d.open > 0.001;
    return !!(d && (d.want || d.open > 0.001));
  }
  function desired(cur) {
    const list = [cur], q = [[cur, 0]];
    while (q.length && list.length < MAXI) {
      const [a, d] = q.shift();
      for (const p of a.ports) {
        if (!portalPassable(a, p)) continue;
        const n = neighbourSpec(a, p); if (!n) continue;
        if (list.some(o => o.key === n.key)) continue;
        if (list.some(o => overlaps(o, n))) continue;
        list.push(n); if (d + 1 < MAXD && p.see !== false) q.push([n, d + 1]);
        if (list.length >= MAXI) break;
      }
    }
    return list;
  }


  // ---------------------------------------------------------- reflection probe
  // A cube map of the room, re-rendered one face per frame (6 frames for a full refresh) at the player's eye, ping-ponged so
  // the wet floors never sample the face being drawn. Only with a renderer and quality >= 0.6; otherwise wet surfaces use a flat colour.
  let probe = null;
  if (renderer && probeOpt && quality >= 0.6) {
    const size = quality >= 0.85 ? 128 : 64, mk = () => new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false });
    const rig = new THREE.Object3D(), cams = [];
    for (const [ux, uy, uz, lx, ly, lz] of [[0, -1, 0, 1, 0, 0], [0, -1, 0, -1, 0, 0], [0, 0, 1, 0, 1, 0], [0, 0, -1, 0, -1, 0], [0, -1, 0, 0, 0, 1], [0, -1, 0, 0, 0, -1]]) {
      const c = new THREE.PerspectiveCamera(90, 1, 0.05, 30); c.up.set(ux, uy, uz); c.lookAt(lx, ly, lz); rig.add(c); cams.push(c);
    }
    probe = { a: mk(), b: mk(), rig, cams, face: 0, ready: false };
  }
  function updateProbe(cam) {
    if (!probe || !cam) return;
    if (probe.face === 0) { probe.rig.position.copy(cam.getWorldPosition(new THREE.Vector3())); probe.rig.updateMatrixWorld(true); }
    const prev = renderer.getRenderTarget(), sm = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    const xr = renderer.xr.enabled; renderer.xr.enabled = false;
    renderer.setRenderTarget(probe.b, probe.face); renderer.render(scene, probe.cams[probe.face]);
    renderer.setRenderTarget(prev); renderer.shadowMap.autoUpdate = sm; renderer.xr.enabled = xr;
    if (++probe.face === 6) { probe.face = 0; const t = probe.a; probe.a = probe.b; probe.b = t; U.uProbe.value = probe.a.texture; U.uProbeOn.value = 1; }
  }

  // ------------------------------------------------------------------ instances
  function instantiate(sp) {
    const built = prepare(sp.t);
    const g = new THREE.Group(); g.position.set(sp.tx, sp.ty, sp.tz); g.rotation.y = -sp.k * Math.PI / 2; g.matrixAutoUpdate = false; g.updateMatrix();
    for (const [k, geo] of built.geos) { const m = new THREE.Mesh(geo, material(k, built)); m.matrixAutoUpdate = false; if (k === 'ink' || k === 'water' || k === 'glass' || k === 'rainglass') m.renderOrder = 2; else if (shadows && k !== 'panel' && k !== 'sky' && k !== 'nightsky' && k !== 'rainglass' && k !== 'dark') { m.castShadow = k !== 'leaf' || quality > 0.8; m.receiveShadow = true; } g.add(m); }
    const fx = [];
    for (const geo of built.rains) { const l = new THREE.LineSegments(geo, rainMat); l.matrixAutoUpdate = false; l.renderOrder = 3; g.add(l); fx.push(l); }
    if (built.fall) { const fm = new THREE.Mesh(built.fall, fallMat); fm.matrixAutoUpdate = false; g.add(fm); fx.push(fm); }
    if (built.blob && quality >= 0.6) { const bm = new THREE.Mesh(built.blob, blobMat); bm.matrixAutoUpdate = false; bm.renderOrder = 1; g.add(bm); }
    if (built.shaft) { const sm = new THREE.Mesh(built.shaft, shaftMat); sm.matrixAutoUpdate = false; sm.renderOrder = 2; g.add(sm); fx.push(sm); }
    if (built.glow) { const pt = new THREE.Points(built.glow, glowMat); pt.matrixAutoUpdate = false; pt.renderOrder = 3; g.add(pt); fx.push(pt); }
    root.add(g); g.updateMatrixWorld(true);
    const W = (x, z) => { const [a, b] = rot(sp.k, x, z); return [a + sp.tx, b + sp.tz]; };
    const segs = built.segs.map(([a, b, c, d]) => [...W(a, b), ...W(c, d)]);
    const fix = built.fixtures.map(f => {
      const [ax, az] = W(f.a[0], f.a[2]), [bx, bz] = W(f.b[0], f.b[2]); const [p0, q0] = W(f.box[0], f.box[1]), [p1, q1] = W(f.box[2], f.box[3]);
      return { a: [ax, f.a[1] + sp.ty, az], b: [bx, f.b[1] + sp.ty, bz], seed: f.seed, bad: f.bad, I: f.I, box: [Math.min(p0, p1), Math.min(q0, q1), Math.max(p0, p1), Math.max(q0, q1)], c: [(ax + bx) / 2, f.a[1] + sp.ty, (az + bz) / 2] };
    });
    const inst = { ...sp, group: g, segs, fix, fx, ver: built.ver, hides: built.hides || [] };
    inst.bb = sp.boxes.reduce((m, b) => ({ x0: Math.min(m.x0, b.x0), x1: Math.max(m.x1, b.x1), z0: Math.min(m.z0, b.z0), z1: Math.max(m.z1, b.z1), y0: Math.min(m.y0, b.y0), y1: Math.max(m.y1, b.y1) }), { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, y0: 1e9, y1: -1e9 });
    return inst;
  }
  function destroy(inst) { batchOut(inst); root.remove(inst.group); }

  // ------------------------------------------------------------------ v2 (GRAPHICS item 2): one draw per material
  // Every cell is already merged per material. The cells in view share the palette materials, so each material's cells draw
  // together through one BatchedMesh (multi-draw, still culled per cell) instead of one draw per cell per material.
  // The cell's own Mesh stays in its group (hidden) as the source; the batch holds a copy of each template's geometry once.
  const BATCH = new Map(), batchRoot = new THREE.Group(); batchRoot.name = 'lullaby-world-batches'; root.add(batchRoot);
  const ATTRS = { position: 3, normal: 3, uv: 2, color: 3, aFix: 2, aBake: 2 };   // aBake: baked light atlas UV (bake.js)
  const batchable = (m) => m.isMesh && m.renderOrder === 0 && !m.material.transparent && !m.material.isShaderMaterial && !m.geometry.index &&
    Object.keys(m.geometry.attributes).every(k => k in ATTRS) && m.geometry.attributes.position.count > 0;
  function padded(geo) {   // every geometry in a batch needs the same attributes: add any missing one (zeros)
    const g = new THREE.BufferGeometry(), n = geo.attributes.position.count;
    for (const [k, w] of Object.entries(ATTRS)) g.setAttribute(k, geo.attributes[k] || new THREE.Float32BufferAttribute(new Float32Array(n * w), w));
    return g;
  }
  function batchFor(m) {
    let e = BATCH.get(m.material.id); if (e) return e;
    const bm = new THREE.BatchedMesh(64, 32768, 0, m.material); bm.frustumCulled = false; bm.castShadow = m.castShadow; bm.receiveShadow = m.receiveShadow; bm.matrixAutoUpdate = false;
    batchRoot.add(bm); BATCH.set(m.material.id, e = { bm, geo: new Map(), use: new Map(), gone: new Set(), verts: 0, cap: 32768, inst: 64, live: 0 }); return e;
  }
  function geoIn(e, src) {
    let id = e.geo.get(src); if (id !== undefined) return id;
    const n = src.attributes.position.count;
    if (e.verts + n > e.cap) { e.bm.optimize(); e.verts = 0; for (const g of e.geo.keys()) e.verts += g.attributes.position.count; }
    if (e.verts + n > e.cap) { e.cap = Math.max(e.cap * 2, e.verts + n); e.bm.setGeometrySize(e.cap, 0); }
    const pg = padded(src); id = e.bm.addGeometry(pg); pg.dispose(); e.geo.set(src, id); e.use.set(src, 0); e.verts += n;
    src.addEventListener('dispose', function gone() { src.removeEventListener('dispose', gone); e.gone.add(src); drop(e, src); });
    return id;
  }
  function drop(e, src) {   // a template's geometry was disposed: free it from the batch once no cell uses it
    if (!e.gone.has(src) || e.use.get(src) > 0 || !e.geo.has(src)) return;
    e.bm.deleteGeometry(e.geo.get(src)); e.verts -= src.attributes.position.count; e.geo.delete(src); e.use.delete(src); e.gone.delete(src);
  }
  function batchIn(inst) {
    inst.batched = [];
    for (const m of inst.group.children) {
      if (!batchable(m)) continue;
      const e = batchFor(m); e.bm.castShadow ||= m.castShadow; e.bm.receiveShadow ||= m.receiveShadow;
      if (e.live + 1 > e.inst) { e.inst *= 2; e.bm.setInstanceCount(e.inst); }
      const id = e.bm.addInstance(geoIn(e, m.geometry)); e.live++; e.use.set(m.geometry, e.use.get(m.geometry) + 1);
      e.bm.setMatrixAt(id, inst.group.matrixWorld); m.visible = false; inst.batched.push([e, id, m.geometry]);
    }
    inst.batchVis = true;
  }
  function batchOut(inst) {
    if (inst.batched) for (const [e, id, src] of inst.batched) { e.bm.deleteInstance(id); e.live--; e.use.set(src, e.use.get(src) - 1); drop(e, src); }
    inst.batched = null;
  }
  // doors: their leaves, windows and chains join the same batches as moving instances (matrix follows the swing)
  const doorParts = new Set();
  function batchDoor(d) {
    d.parts = [];
    d.obj.traverse(m => {
      if (!m.isMesh || m.material.isShaderMaterial) return;
      if (m.geometry.index) { const g = m.geometry.toNonIndexed(); m.geometry.dispose(); m.geometry = g; }
      if (!Object.keys(m.geometry.attributes).every(k => k in ATTRS)) return;
      const e = batchFor(m);
      if (e.live + 1 > e.inst) { e.inst *= 2; e.bm.setInstanceCount(e.inst); }
      const id = e.bm.addInstance(geoIn(e, m.geometry)); e.live++; e.use.set(m.geometry, e.use.get(m.geometry) + 1);
      m.visible = false; const part = { e, id, m }; d.parts.push(part); doorParts.add(part);
    });
  }
  function unbatchDoor(d) {
    for (const part of d.parts || []) { part.e.bm.deleteInstance(part.id); part.e.live--; part.e.use.set(part.m.geometry, part.e.use.get(part.m.geometry) - 1); doorParts.delete(part); part.m.geometry.dispose(); }
    d.parts = null;
  }
  function batchDoorsSync() { for (const { e, id, m } of doorParts) { m.updateWorldMatrix(true, false); e.bm.setMatrixAt(id, m.matrixWorld); } }
  function batchSync(moved) {   // follow each cell's visibility (and its matrix after the world shifts)
    for (const i of insts) {
      if (!i.batched) batchIn(i);
      const v = i.group.visible;
      if (v !== i.batchVis || moved) { for (const [e, id] of i.batched) { e.bm.setVisibleAt(id, v); if (moved) e.bm.setMatrixAt(id, i.group.matrixWorld); } i.batchVis = v; }
    }
  }
  function toLocal(inst, x, z) { return rot(-inst.k, x - inst.tx, z - inst.tz); }
  const push = { x: 0, z: 0, v: 0, has: false };
  function rectAt(inst, x, z) {
    const [lx, lz] = toLocal(inst, x, z);
    for (const r of inst.t.rects) if (lx >= r.x0 - 1e-3 && lx <= r.x1 + 1e-3 && lz >= r.z0 - 1e-3 && lz <= r.z1 + 1e-3) return [r, lx, lz];
    return null;
  }
  function instAt(x, z, yHint = feetY) {
    let best = null, bd = 1e9;
    for (const i of insts) {
      const h = rectAt(i, x, z); if (!h) continue;
      const fy = rectFloor(h[0], h[1], h[2]) + i.ty, d = Math.abs(fy - yHint) - (i === current ? 0.05 : 0);
      if (d < bd && d < 1.6) { bd = d; best = i; }
    }
    return best;
  }

  // ------------------------------------------------------------------ visibility (portal culling) for safe swaps
  const cullCam = new THREE.PerspectiveCamera(); cullCam.matrixAutoUpdate = false;
  function visibleSet(camera, px, pz) {
    const vis = new Set(); if (!current) return vis;
    camera.updateMatrixWorld(); proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const cam = camera.getWorldPosition(new THREE.Vector3());
    for (const i of insts) if (px > i.bb.x0 - 1.8 && px < i.bb.x1 + 1.8 && pz > i.bb.z0 - 1.8 && pz < i.bb.z1 + 1.8) vis.add(i);
    const stack = [[current, [-1, -1, 1, 1], null, 0]];
    const byPortal = new Map();
    for (const i of insts) for (const p of i.ports) { const W = portalWorld(i.t, p, i.k, i.tx, i.ty, i.tz); const key = doorKey(W); if (!byPortal.has(key)) byPortal.set(key, []); byPortal.get(key).push([i, p, W]); }
    while (stack.length) {
      const [a, rc, from, depth] = stack.pop(); vis.add(a); if (depth > 8) continue;
      for (const p of a.ports) {
        if (!portalPassable(a, p)) continue;
        const W = portalWorld(a.t, p, a.k, a.tx, a.ty, a.tz); const key = doorKey(W);
        const [dx, dz] = DIRV[W.dir];
        if ((cam.x - W.x) * dx + (cam.z - W.z) * dz > 0.25) continue;         // camera is beyond this doorway
        const others = (byPortal.get(key) || []).filter(([b]) => b !== a && b !== from);
        if (!others.length) continue;
        // portal opening corners
        const ax = dz !== 0 ? 1 : 0, az = dx !== 0 ? 1 : 0, hw = p.w / 2 + 0.1, ph = (p.h ?? 2.2) + 0.1;
        let x0 = 1, y0 = 1, x1 = -1, y1 = -1, behind = false;
        for (const [s, y] of [[-1, 0], [1, 0], [1, ph], [-1, ph]]) {
          tmp.set(W.x + ax * s * hw, W.y + y - 0.05, W.z + az * s * hw).applyMatrix4(proj);
          const v4w = new THREE.Vector4(W.x + ax * s * hw, W.y + y - 0.05, W.z + az * s * hw, 1).applyMatrix4(proj);
          if (v4w.w < 0.05) { behind = true; break; }
          x0 = Math.min(x0, tmp.x); x1 = Math.max(x1, tmp.x); y0 = Math.min(y0, tmp.y); y1 = Math.max(y1, tmp.y);
        }
        let r2 = behind ? rc.slice() : [Math.max(rc[0], x0 - 0.15), Math.max(rc[1], y0 - 0.15), Math.min(rc[2], x1 + 0.15), Math.min(rc[3], y1 + 0.15)];
        if (r2[0] >= r2[2] || r2[1] >= r2[3]) continue;
        for (const [b] of others) stack.push([b, r2, a, depth + 1]);
      }
    }
    return vis;
  }

  // ------------------------------------------------------------------ doors
  // forced locks (the chase): stored by template + portal id on both sides, so they survive the layout changing around them
  const forced = new Set();
  function forceDoor(d, on) {
    const k = doorKey(d.W);
    for (const i of insts) for (const p of i.ports) if (p.door && p.door !== 'arch' && doorKey(portalWorld(i.t, p, i.k, i.tx, i.ty, i.tz)) === k) { const f = i.t.id + ':' + p.id; if (on) forced.add(f); else forced.delete(f); }
    if (on && !d.forced) events.push({ type: 'door', x: d.W.x, z: d.W.z, open: false, locked: true });
    d.forced = on; if (on) { d.locked = true; d.want = false; } dirty = true;
  }
  function syncDoors(px, pz) {
    const seen = new Set();
    for (const [, d] of doors) d.forcedNow = false;
    for (const i of insts) for (const p of i.ports) {
      if (!p.door || p.door === 'arch') continue;
      const W = portalWorld(i.t, p, i.k, i.tx, i.ty, i.tz), key = doorKey(W); seen.add(key);
      let d = doors.get(key);
      if (!d) { d = makeDoor(p, W); doors.set(key, d); batchDoor(d); }
      if (forced.has(i.t.id + ':' + p.id)) d.forcedNow = true;
      d.inst = i; d.p = p; d.locked = p.door === 'locked' || !!(p.lock && p.lock(S));
      d.groupKey = p.airlock ? i.key + ':' + p.airlock : null;
    }
    for (const [k, d] of doors) if (!seen.has(k)) { unbatchDoor(d); root.remove(d.obj); doors.delete(k); }
    for (const [, d] of doors) { d.forced = d.forcedNow; if (d.forced) d.locked = true; }
    // airlocks: a door in a group may only open when every other door of that group is shut
    for (const [, d] of doors) {
      const dist = Math.hypot(px - d.W.x, pz - d.W.z);
      let want = !d.locked && dist < (d.p.reach ?? 1.5) && Math.abs(feetY - d.W.y) < 1.4;
      if (want && d.groupKey) for (const [, o] of doors) if (o !== d && o.groupKey === d.groupKey && (o.open > 0.001 || o.want)) want = false;
      if (want && !d.want) {
        // decide which way it swings (away from the player) and let the night script react before the link is used
        for (const L of d.leaves) {
          const tipL = L.pivot.children[0].position.clone().multiplyScalar(2); let best = 1, bd = -1;
          for (const sg of [1, -1]) { const a = sg * 1.75, x = tipL.x * Math.cos(a) + tipL.z * Math.sin(a), z = -tipL.x * Math.sin(a) + tipL.z * Math.cos(a); const dd = Math.hypot(L.pivot.position.x + x - px, L.pivot.position.z + z - pz); if (dd > bd) { bd = dd; best = sg; } }
          L.sign = best;
        }
        if (N.onDoor) N.onDoor(S, d.inst.t.id, d.p.id, api);
        events.push({ type: 'door', x: d.W.x, z: d.W.z, open: true });
        dirty = true;
      }
      if (!want && d.want) dirty = true;
      d.want = want;
    }
  }
  function makeDoor(p, W) {
    const obj = new THREE.Group(); const along = W.dir === 0 || W.dir === 2; const w = p.w, h = p.h ?? 2.2;
    const leaves = [];
    const mk = (hingeSide, width) => {
      const pivot = new THREE.Group();
      const ax = along ? 1 : 0, az = along ? 0 : 1;
      pivot.position.set(W.x + ax * hingeSide * w / 2, W.y, W.z + az * hingeSide * w / 2);
      const mat = p.door === 'fire' ? P.paint : P.wood;
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(along ? width : 0.05, h - 0.02, along ? 0.05 : width), mat);
      leaf.position.set(-ax * hingeSide * width / 2, h / 2, -az * hingeSide * width / 2);
      const col = new THREE.Color(...(p.doorColor || (p.door === 'fire' ? [0.55, 0.42, 0.3] : [0.75, 0.75, 0.7])));
      const cols = []; for (let i = 0; i < leaf.geometry.attributes.position.count; i++) cols.push(col.r, col.g, col.b);
      leaf.geometry.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      pivot.add(leaf);
      if (p.window) { const win = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.5), P.frosted); win.position.copy(leaf.position).add(new THREE.Vector3(0, 0.35, 0)); win.rotation.y = along ? 0 : Math.PI / 2; win.position.x += along ? 0 : 0.03; win.position.z += along ? 0.03 : 0; pivot.add(win); }
      if (typeof p.chain === 'function' ? p.chain(S) : p.chain) { const c = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.02, 4, 12), P.metal); c.position.set(-ax * hingeSide * (width - 0.15), 1.05, -az * hingeSide * (width - 0.15)); c.rotation.y = along ? 0 : Math.PI / 2; pivot.add(c); }
      obj.add(pivot); leaves.push({ pivot, hingeSide });
    };
    if (p.door === 'fire' || p.double) { mk(-1, w / 2); mk(1, w / 2); } else mk(p.hinge ?? -1, w);
    root.add(obj);
    return { obj, leaves, W, open: 0, want: false, swing: 1, p };
  }
  function animateDoors(dt) {
    for (const [, d] of doors) {
      const target = d.want ? 1 : 0, sp = d.p.door === 'fire' ? 1.1 : 1.6;
      const before = d.open;
      d.open += Math.sign(target - d.open) * Math.min(Math.abs(target - d.open), dt * sp);
      if (before > 0 && d.open === 0) { events.push({ type: 'door', x: d.W.x, z: d.W.z, open: false }); dirty = true; }
      const e = d.open * d.open * (3 - 2 * d.open);
      for (const L of d.leaves) L.pivot.rotation.y = (L.sign || 1) * e * 1.75;
    }
  }

  // ------------------------------------------------------------------ apply the desired layout
  function relayout(camera, px, pz, force) {
    if (!current) return;
    prepare(current.t);
    const want = desired(spec(current.t, current.k, current.tx, current.ty, current.tz));
    const wantKeys = new Set(want.map(w => w.key));
    const have = new Map(insts.map(i => [i.key, i]));
    const vis = force ? new Set() : visibleSet(camera, px, pz);
    let pending = false;
    const keep = [];
    for (const i of insts) {
      if (wantKeys.has(i.key) || i === current) keep.push(i);
      else if (vis.has(i)) { keep.push(i); pending = true; }
      else destroy(i);
    }
    insts = keep;
    for (const w of want) {
      if (have.has(w.key) && insts.includes(have.get(w.key))) continue;
      if (insts.some(o => overlaps(o, w))) { pending = true; continue; }
      insts.push(instantiate(w));
    }
    // template variants changed: swap stale instances once out of sight
    for (const i of insts) if (i.t.built && i.ver !== i.t.built.ver) pending = true;
    dirty = pending; ghostDirty = true;
  }

  // ------------------------------------------------------------------ lights
  const fixScratch = [];
  function updateLights(px, py, pz) {
    fixScratch.length = 0;
    for (const i of insts) for (const f of i.fix) { const d = Math.hypot(f.c[0] - px, f.c[2] - pz, (f.c[1] - py) * 1.5); if (d < 22) fixScratch.push([d, f]); }
    fixScratch.sort((a, b) => a[0] - b[0]);
    const th = N.theme(current ? current.t : null, S);
    for (let k = 0; k < MAXFIX; k++) {
      const A = U.uFixA.value[k], B = U.uFixB.value[k], X = U.uFixBox.value[k];
      const e = fixScratch[k];
      if (!e) { A.w = 0; continue; }
      const [d, f] = e; const fade = 1 - smooth(th.lightFar * 0.55, th.lightFar, d);
      let fl = flicker(f.seed, time, f.bad); if (flickT > 0) fl *= (Math.sin(f.seed * 91.7 + Math.floor(time * 13) * 7.3) > 0.1 ? 1 : 0.05);
      A.set(f.a[0], f.a[1], f.a[2], f.I * th.fixI * fade * fl); B.set(f.b[0], f.b[1], f.b[2], 0); X.set(f.box[0], f.box[1], f.box[2], f.box[3]);
    }
  }
  let fogTarget = null;
  function updateAtmos(dt) {
    const th = N.theme(current ? current.t : null, S);
    const k = 1 - Math.exp(-dt * 1.5);
    fog.color.lerp(tmpC.setHex(th.fog), k); fog.density += (th.density - fog.density) * k;
    scene.background && scene.background.isColor && scene.background.lerp(tmpC.setHex(th.bg ?? th.fog).multiplyScalar(0.6), k);
    hemi.color.lerp(tmpC.setHex(th.sky), k); hemi.groundColor.lerp(tmpC.setHex(th.ground), k); hemi.intensity += (th.amb - hemi.intensity) * k;
    U.uFixCol.value.lerp(tmpC.setHex(th.fixCol ?? 0xdcffe6), k); U.uEnvCol.value.lerp(tmpC.setHex(th.env ?? 0x1c241f), k);
    U.uBounceCol.value.lerp(tmpC.setHex(th.bounce ?? BOUNCE[th.floor] ?? 0x525a50), k);
    fogTarget = th;
  }
  const tmpC = new THREE.Color();
  const BOUNCE = { terrazzo: 0x5c6a5a, carpet: 0x5a4430, pooltile: 0x5a8a80, floortile: 0x667066, concrete: 0x5a5a52, soil: 0x3a3a22 };

  // ------------------------------------------------------------------ public api
  function setNight(n) {
    for (const i of insts) destroy(i); insts = [];
    for (const [, d] of doors) { unbatchDoor(d); root.remove(d.obj); } doors.clear();
    for (const t of T.values()) disposeTemplate(t); T.clear();
    N = NIGHTS(n, seed, runSeed);
    S = { night: n, t: 0, ...N.state };
    for (const t of N.templates) T.set(t.id, t);
    const sp0 = N.spawn; const t0 = T.get(sp0.cell); prepare(t0);
    current = instantiate(spec(t0, 0, 0, 0, 0)); insts = [current]; feetY = 0;
    api.spawn = { x: sp0.x, z: sp0.z, yaw: sp0.yaw };
    for (const k of Object.keys(places)) delete places[k];
    for (const name of N.placeNames) places[name] = { x: 1e5, z: 1e5, r: 1, here: false };
    dirty = true; relayout(null, sp0.x, sp0.z, true); syncDoors(sp0.x, sp0.z); relayout(null, sp0.x, sp0.z, true);
    const th = N.theme(t0, S); fog.color.setHex(th.fog); fog.density = th.density; hemi.intensity = th.amb;
    updatePlaces(sp0.x, sp0.z);
  }
  function disposeTemplate(t) { const all = [t.built, ...(t.old || [])].filter(Boolean); for (const b of all) { for (const g of b.geos.values()) g.dispose(); for (const g of b.rains) g.dispose(); b.glow?.dispose(); b.shaft?.dispose(); b.blob?.dispose(); b.fall?.dispose(); } t.built = null; t.old = []; }
  // The core moved the player somewhere that is not laid out (a cutscene, a respawn): find which cell holds
  // that point in the wide walk of the links and re-root the layout there.
  let lostT = 0;
  function relocate(px, pz) {
    if (!current) return null;
    const start = spec(current.t, current.k, current.tx, current.ty, current.tz);
    const seen = new Set([current.t.id]), q = [start]; let found = null;
    while (q.length && !found) {
      const a = q.shift();
      for (const p of a.ports) {
        const n = neighbourSpec(a, p); if (!n || seen.has(n.t.id)) continue; seen.add(n.t.id); q.push(n);
        if (n.boxes.some(b => px >= b.x0 && px <= b.x1 && pz >= b.z0 && pz <= b.z1)) { found = n; break; }
      }
    }
    if (!found) return null;
    for (const i of insts) destroy(i);
    current = instantiate(found); insts = [current]; feetY = found.boxes[0].y0; dirty = true; ghostDirty = true;
    relayout(null, px, pz, true);
    return current;
  }
  // Where would each place be if you walked there now? A wide walk of the links (closed doors included, no
  // overlap checks) gives a position for every place that is not laid out yet, so story beats can aim at it.
  let ghost = new Map(), ghostDirty = true;
  function computeGhost() {
    ghost = new Map(); if (!current) return;
    const start = spec(current.t, current.k, current.tx, current.ty, current.tz);
    const seen = new Set([current.t.id]), q = [start];
    const note = (sp) => { if (sp.t.place) for (const [name, a] of Object.entries(sp.t.place)) if (!ghost.has(name)) { const [x, z] = rot(sp.k, a.x, a.z); ghost.set(name, { x: x + sp.tx, z: z + sp.tz, y: (a.y || 0) + sp.ty, r: a.r }); } };
    note(start);
    while (q.length) {
      const a = q.shift();
      for (const p of a.ports) {
        if (p.door === 'locked' || (p.lock && p.lock(S))) continue;
        const n = neighbourSpec(a, p); if (!n || seen.has(n.t.id)) continue;
        seen.add(n.t.id); note(n); q.push(n);
      }
    }
    ghostDirty = false;
  }
  function updatePlaces(px, pz) {
    if (ghostDirty) computeGhost();
    for (const name of N.placeNames) {
      const pl = places[name]; let best = null, bd = 1e9;
      for (const i of insts) { if (!i.t.place || !i.t.place[name]) continue; const a = i.t.place[name]; const [x, z] = rot(i.k, a.x, a.z); const wx = x + i.tx, wz = z + i.tz; const d = Math.hypot(wx - px, wz - pz); if (d < bd) { bd = d; best = { x: wx, z: wz, y: (a.y || 0) + i.ty, r: a.r }; } }
      if (best) Object.assign(pl, best, { here: true });
      else if (ghost.has(name)) Object.assign(pl, ghost.get(name), { here: false });
      else Object.assign(pl, { x: 1e5, z: 1e5, here: false });
    }
  }

  const api = {
    spawn: { x: 0, z: 0, yaw: 0 },
    places,
    root,
    get night() { return S.night; },
    get state() { return S; },
    collide(x, z, r = 0.3) {
      for (let it = 0; it < 3; it++) {
        for (const i of insts) {
          if (x < i.bb.x0 - 2 || x > i.bb.x1 + 2 || z < i.bb.z0 - 2 || z > i.bb.z1 + 2) continue;
          if (feetY < i.bb.y0 - 1.2 || feetY > i.bb.y1 - 0.5) continue;
          for (const s of i.segs) [x, z] = pushOut(x, z, r, s);
        }
        for (const [, d] of doors) {
          if (d.open > 0.35 || Math.abs(d.W.y - feetY) > 1.5) continue;
          const along = d.W.dir === 0 || d.W.dir === 2, hw = d.p.w / 2 + 0.05;
          [x, z] = pushOut(x, z, r, along ? [d.W.x - hw, d.W.z, d.W.x + hw, d.W.z] : [d.W.x, d.W.z - hw, d.W.x, d.W.z + hw]);
        }
        // never step into a doorway that leads nowhere
        for (const i of insts) for (const p of i.ports) {
          const W = portalWorld(i.t, p, i.k, i.tx, i.ty, i.tz); if (Math.abs(W.x - x) > 2 || Math.abs(W.z - z) > 2 || Math.abs(W.y - feetY) > 1.5) continue;
          if (portalPassable(i, p) && insts.some(o => o !== i && o.ports.some(q => doorKey(portalWorld(o.t, q, o.k, o.tx, o.ty, o.tz)) === doorKey(W)))) continue;
          if (p.door && p.door !== 'arch' && !(p.door === 'locked' || (p.lock && p.lock(S)))) { const d = doors.get(doorKey(W)); if (d && d.open <= 0.35) continue; }
          const along = W.dir === 0 || W.dir === 2, hw = p.w / 2 + 0.05;
          [x, z] = pushOut(x, z, r, along ? [W.x - hw, W.z, W.x + hw, W.z] : [W.x, W.z - hw, W.x, W.z + hw]);
        }
      }
      return { x, z };
    },
    // hiding places near (x, z) in world space: [{ kind, x, z, fx, fz }], (fx, fz) = bed long axis / locker door normal
    hidesNear(x, z, r = 2.5) {
      const out = [];
      for (const i of insts) for (const h of i.hides || []) {
        const [wx, wz] = rot(i.k, h.x, h.z), X = wx + i.tx, Z = wz + i.tz;
        if (Math.abs(X - x) > r || Math.abs(Z - z) > r || instAt(X, Z) !== i) continue;   // only spots in a cell that is really there
        const [fx, fz] = rot(i.k, Math.sin(h.ry), Math.cos(h.ry)); out.push({ kind: h.kind, x: X, z: Z, fx, fz });
      }
      return out;
    },
    floorAt(x, z) { const i = instAt(x, z); if (!i) return feetY; const h = rectAt(i, x, z); return rectFloor(h[0], h[1], h[2]) + i.ty; },
    surfaceAt(x, z) {
      const i = instAt(x, z); if (!i) return 'tile';
      const [lx, lz] = toLocal(i, x, z); const h = rectAt(i, x, z);
      if (i.t.surface) { const s = i.t.surface(lx, lz, S, h && h[0]); if (s) return s; }
      return (h && h[0].surface) || N.theme(i.t, S).surface || 'tile';
    },
    placeAt(x, z) { const i = instAt(x, z); return i ? (i.t.area || i.t.id) : null; },
    // how a room should sound, for the audio module's setRoom: 'huge' (echo far bigger than the room), 'dead' (no echo at all),
    // 'shifting' (the echo keeps changing: looping corridors), or 'none' (ordinary). A template may set sound: 'huge' | ... | S => ...
    // 0..1: how loud rain on glass overhead should be here (skylights; 1 under the glass, gone 1.5 m away), for the audio drumming
    rainOverheadAt(x, z) {
      let best = 0;
      for (const i of insts) {
        if (Math.abs(i.ty - feetY) > 2.5) continue;
        const [lx, lz] = toLocal(i, x, z);
        for (const H of [...i.t.rects.flatMap(r => r.skylights || []), ...(i.t.skyPanes || [])]) {
          const dx = Math.max(H.x0 - lx, 0, lx - H.x1), dz = Math.max(H.z0 - lz, 0, lz - H.z1);
          best = Math.max(best, 1 - Math.min(1, Math.hypot(dx, dz) / 1.5));
        }
      }
      return best;
    },
    roomSoundAt(x, z) {
      const i = instAt(x, z); if (!i) return 'none'; const t = i.t;
      if (t.sound) return typeof t.sound === 'function' ? t.sound(S) : t.sound;
      const id = t.id;
      if (id === 'r12big' || id === 'hall') return 'huge';
      if (id === 'lodge' || id === 'r12' || id === 'basin') return 'dead';
      if (id === 'lockers' || /^t\d$/.test(id) || /^galX/.test(id)) return 'shifting';
      return 'none';
    },
    zoneAt(x, z) { const i = instAt(x, z); return i ? N.theme(i.t, S).zone : 'ward'; },
    // 0..1 loudness of fluorescent hum here (nearest live tubes)
    humAt(x, z) { let h = 0; for (let k = 0; k < MAXFIX; k++) { const A = U.uFixA.value[k]; if (A.w <= 0) continue; const d = Math.hypot(A.x - x, A.z - z); h += A.w / (1 + d * d * 0.3); } return Math.min(1, h * 0.6); },
    // how dark it is here (for the core: stamina of torch, fear)
    darkAt(x, z) { let l = 0; for (let k = 0; k < MAXFIX; k++) { const A = U.uFixA.value[k], B = U.uFixB.value[k]; if (A.w <= 0) continue; const d = Math.hypot((A.x + B.x) / 2 - x, (A.z + B.z) / 2 - z); l += A.w / (1 + d * d * 0.35); } return Math.max(0, 1 - l - hemi.intensity * 0.6); },
    setInk(v) { setInk(v); },
    flicker(sec = 1.5) { flickT = Math.max(flickT, sec); },
    unlock(what) { if (what === 'stair') S.stairOpen = true; if (what === 'ink') S.inkOpen = true; if (what === 'lobby') S.lobbyOpen = true; dirty = true; ghostDirty = true; },
    get loops() { return N.loops ? N.loops(S) : 0; },
    waterDepth(x, z) { const i = instAt(x, z); if (!i || !i.t.waterAt) return 0; const h = rectAt(i, x, z); const [lx, lz] = toLocal(i, x, z); const wy = i.t.waterAt(lx, lz, S); if (wy == null || !h) return 0; return Math.max(0, wy - rectFloor(h[0], h[1], h[2])); },
    inWater(x, z) { return api.waterDepth(x, z) > 0.3; },
    speedAt(x, z) { const d = api.waterDepth(x, z); return d < 0.05 ? 1 : Math.max(0.45, 1 - d * 0.6); },
    isOutdoor(x, z) { const i = instAt(x, z); return !!(i && i.t.outdoor); },
    // ripple in puddles/water at x,z (the core can call this on every footstep)
    ripple(x, z) { const R = U.uRipple.value[rippleI++ % 6]; R.set(x, z, 0, time); },
    setFlag(k, v) { S[k] = v; dirty = true; },
    update(dt, player) {
      dt = Math.min(dt, 0.1); time += dt; flickT = Math.max(0, flickT - dt); U.uFlick.value = flickT > 0 ? (Math.sin(Math.floor(time * 13) * 7.3) > 0 ? 1 : 0.08) : 1; S.t = time; U.uTime.value = time; events = [];
      const px = player.x, pz = player.z, cam = player.camera;
      // which cell am I in?
      let here = instAt(px, pz);
      if (!here) { lostT += dt; if (lostT > 0.25) { here = relocate(px, pz); lostT = 0; } } else lostT = 0;
      if (here && here !== current) {
        const prev = current; current = here; dirty = true; ghostDirty = true;
        if (N.onEnter) N.onEnter(S, here.t.id, prev && prev.t.id, api);
      }
      if (current) { const h = rectAt(current, px, pz); if (h) feetY = rectFloor(h[0], h[1], h[2]) + current.ty; }
      // fronds you brush past bend away and spring back: a damped spring driven by how fast you move
      { const P = U.uPush.value, sp = push.has ? Math.min(1, Math.hypot(px - push.x, pz - push.z) / Math.max(dt, 1e-3) / 1.4) : 0;
        push.v += (40 * (sp - P.w) - 6 * push.v) * dt; P.w = Math.max(-0.3, Math.min(1.3, P.w + push.v * dt));
        P.x = px; P.y = feetY; P.z = pz; push.x = px; push.z = pz; push.has = true; }
      syncDoors(px, pz); animateDoors(dt);
      if (N.tick) N.tick(S, dt, api);
      if (dirty && cam) relayout(cam, px, pz, false);
      else if (dirty) relayout(null, px, pz, true);
      if (cam && insts.length > 1) {
        // cull with a much wider view than the camera's: the core may turn the camera after update() this frame, and a cell
        // hidden for one frame shows as a black block through its doorway while you turn
        cam.updateMatrixWorld(); cullCam.matrix.copy(cam.matrixWorld); cullCam.matrixWorld.copy(cam.matrixWorld);
        cullCam.fov = Math.min(150, (cam.fov || 75) + 60); cullCam.aspect = cam.aspect || 1; cullCam.near = 0.05; cullCam.far = 200; cullCam.updateProjectionMatrix();
        const vis = visibleSet(cullCam, px, pz); for (const i of insts) i.group.visible = vis.has(i);
      }
      // distance culling: a cell entirely past where the fog is 98% opaque can't be seen; small effects (rain, shafts, leaves,
      // glow points) stop drawing sooner, earlier still on phones
      if (cam) {
        const cutAll = 1.98 / Math.max(0.02, fog.density), cutFx = Math.min(cutAll, quality < 0.6 ? 11 : 18);
        for (const i of insts) {
          if (i === current) { for (const f of i.fx) f.visible = true; continue; }
          const b = i.bb, dx = Math.max(b.x0 - px, 0, px - b.x1), dz = Math.max(b.z0 - pz, 0, pz - b.z1), d = Math.hypot(dx, dz);
          if (d > cutAll) i.group.visible = false;
          for (const f of i.fx) f.visible = d < cutFx;
        }
      }
      batchSync(false); batchDoorsSync();   // v2: after visibility, before the probe renders
      updateLights(px, feetY + 1.6, pz); updateAtmos(dt); updatePlaces(px, pz); updateProbe(cam);
      if (time - lastStepRip > 0.45 && player.moving && api.surfaceAt(px, pz) === 'water') { lastStepRip = time; api.ripple(px, pz); }
      // keep coordinates small after many loops: shift the whole world back toward the origin
      let out = null;
      if (Math.abs(px) > 400 || Math.abs(pz) > 400) {
        const ox = Math.round(px / 50) * 50, oz = Math.round(pz / 50) * 50;
        for (const i of insts) {
          i.tx -= ox; i.tz -= oz; i.group.position.set(i.tx, i.ty, i.tz); i.group.updateMatrix(); i.group.updateMatrixWorld(true);
          i.segs = i.segs.map(([a, b, c, d]) => [a - ox, b - oz, c - ox, d - oz]);
          for (const f of i.fix) { f.a[0] -= ox; f.a[2] -= oz; f.b[0] -= ox; f.b[2] -= oz; f.c[0] -= ox; f.c[2] -= oz; f.box[0] -= ox; f.box[2] -= ox; f.box[1] -= oz; f.box[3] -= oz; }
          for (const b of i.boxes) { b.x0 -= ox; b.x1 -= ox; b.z0 -= oz; b.z1 -= oz; } i.bb.x0 -= ox; i.bb.x1 -= ox; i.bb.z0 -= oz; i.bb.z1 -= oz;
          i.key = spec(i.t, i.k, i.tx, i.ty, i.tz).key; if (i.ver !== (i.t.built && i.t.built.ver)) i.key += '~old';
        }
        for (const [k, d] of [...doors]) { doors.delete(k); d.W.x -= ox; d.W.z -= oz; d.obj.position.x -= ox; d.obj.position.z -= oz; doors.set(doorKey(d.W), d); }
        batchSync(true);
        out = { teleport: { x: px - ox, z: pz - oz, yaw: player.yaw } };
        updatePlaces(px - ox, pz - oz);
      }
      api.events = events;
      return out;
    },
    events: [],
    // Re-root the layout at a cell (by template id or place name); returns world {x, z, y, yaw} for a local point in it.
    warp(name, lx, lz) {
      let t = T.get(name), local = null;
      if (!t) for (const tt of T.values()) if (tt.place && tt.place[name]) { t = tt; local = tt.place[name]; break; }
      if (!t) return null; prepare(t);
      if (lx == null) { lx = local ? local.x : (t.rects[0].x0 + t.rects[0].x1) / 2; lz = local ? local.z : (t.rects[0].z0 + t.rects[0].z1) / 2; }
      for (const i of insts) destroy(i);
      current = instantiate(spec(t, 0, 0, 0, 0)); insts = [current];
      const h = rectAt(current, lx, lz); feetY = h ? rectFloor(h[0], h[1], h[2]) : 0;
      dirty = true; ghostDirty = true; relayout(null, lx, lz, true); syncDoors(lx, lz); relayout(null, lx, lz, true);
      return { x: lx, z: lz, y: feetY };
    },
    // ---- trapped: the chase locks doors around you
    lockBehind(px, pz, yaw, r = 4) {
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw); let best = null, bd = r;
      for (const [, d] of doors) { if (d.locked && !d.forced) continue; const dx = d.W.x - px, dz = d.W.z - pz, dist = Math.hypot(dx, dz); if (dist > bd || Math.abs(d.W.y - feetY) > 1.5) continue; if ((dx * fx + dz * fz) / Math.max(dist, 1e-3) > 0.2) continue; bd = dist; best = d; }
      if (!best) return null; forceDoor(best, true); return { x: best.W.x, z: best.W.z };
    },
    lockNear(x, z, r = 6, on = true) {
      const out = [];
      for (const [, d] of doors) { if (Math.hypot(d.W.x - x, d.W.z - z) > r) continue; if (on && d.locked && !d.forced) continue; if (!on && !d.forced) continue; forceDoor(d, on); out.push({ x: d.W.x, z: d.W.z }); }
      if (!on) dirty = true;
      return out;
    },
    // lock(placeName, on): every door into or out of a place (within its radius + 3 m)
    lock(name, on = true) { const p = places[name]; if (!p || p.here === false) return []; return api.lockNear(p.x, p.z, (p.r || 2) + 3, on); },
    isLocked(x, z, r = 2) { let best = null, bd = r; for (const [, d] of doors) { const dd = Math.hypot(d.W.x - x, d.W.z - z); if (dd < bd) { bd = dd; best = d; } } return best ? !!best.locked : false; },
    releaseLocks() { forced.clear(); for (const [, d] of doors) d.forced = false; dirty = true; },
    debugDoors() { return [...doors.values()].map(d => ({ x: d.W.x, z: d.W.z, y: d.W.y, open: d.open, want: d.want, locked: d.locked, id: d.p.id, t: d.inst.t.id })); },
    debugPortals() { if (!current) return []; return current.ports.map(p => { const W = portalWorld(current.t, p, current.k, current.tx, current.ty, current.tz); const l = N.link(current.t.id, p.id, S); return { id: p.id, x: W.x, z: W.z, y: W.y, dir: W.dir, to: l && l[0] }; }); },
    get baked() { return [...T.values()].some(t => t.built && t.built.bakePage >= 0); },   // v2: any cell lit from the bake
    bakeTemplates() { for (const t of T.values()) prepare(t); return [...T.values()]; },   // v2 bake exporter (scripts/export-ward.mjs)
    debug() { return { current: current && current.t.id, insts: insts.map(i => i.t.id + '@' + i.k + ',' + i.tx.toFixed(1) + ',' + i.tz.toFixed(1) + ',' + i.ty.toFixed(1)), feetY, state: { ...S } }; },
    resize() {},
    dispose() {
      for (const i of insts) destroy(i); insts = [];
      for (const t of T.values()) disposeTemplate(t);
      for (const e of BATCH.values()) e.bm.dispose(); BATCH.clear();
      scene.remove(root); scene.fog = prevFog; scene.background = prevBg;
      if (probe) { probe.a.dispose(); probe.b.dispose(); U.uProbe.value = null; U.uProbeOn.value = 0; }
    },
  };
  // instance keys must change when a template's geometry version changes
  const _inst = instantiate;
  void _inst;
  api.setNight = setNight;
  setNight(night);
  return api;
}

function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function hashStr(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h % 100000; }
function pushOut(x, z, r, [ax, az, bx, bz]) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz; if (L2 < 1e-8) return [x, z];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
  const cx = ax + dx * t, cz = az + dz * t, ex = x - cx, ez = z - cz, d2 = ex * ex + ez * ez;
  if (d2 >= r * r) return [x, z];
  const d = Math.sqrt(d2);
  if (d < 1e-5) { const nx = -dz, nz = dx, n = Math.sqrt(L2); return [x + nx / n * r, z + nz / n * r]; }
  return [cx + ex / d * r, cz + ez / d * r];
}
