// Placeholder body (until the body/ module lands): two hands holding the phone, a torch, wet leaves.
import * as THREE from 'three';
export function createBody(scene, camera) {
  const rig = new THREE.Group(); camera.add(rig);
  const canvas = document.createElement('canvas'); canvas.width = 540; canvas.height = 1080;
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const phone = new THREE.Group(); rig.add(phone);
  const PW = .072, PH = .15;
  const shell = new THREE.Mesh(new THREE.BoxGeometry(PW + .006, PH + .006, .009), new THREE.MeshLambertMaterial({ color: 0x111214 })); phone.add(shell);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); glass.position.z = .0047; phone.add(glass);
  const skin = new THREE.MeshLambertMaterial({ color: 0x4a2e22 }), cuff = new THREE.MeshLambertMaterial({ color: 0x8fa7b4 });
  const hand = side => { const h = new THREE.Group(); const palm = new THREE.Mesh(new THREE.BoxGeometry(.03, .085, .07), skin); palm.position.set(side * (PW / 2 + .006), -.045, -.03); palm.scale.set(.8, 1, .8); h.add(palm);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(.009, .045, 3, 6), skin); thumb.position.set(side * (PW / 2 + .009), -.035, .008); thumb.rotation.z = side * .25; h.add(thumb);
    for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(new THREE.CapsuleGeometry(.0075, .03, 3, 6), skin); f.position.set(side * (PW / 2 - .004), .02 - i * .025, -.012); f.rotation.z = Math.PI / 2; h.add(f); }
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(.028, .034, .32, 8), skin); arm.position.set(side * (PW / 2 + .05), -.13, .12); arm.rotation.set(1.1, 0, side * -.35); h.add(arm);
    const sl = new THREE.Mesh(new THREE.CylinderGeometry(.045, .05, .14, 8), cuff); sl.position.set(side * (PW / 2 + .08), -.2, .23); sl.rotation.set(1.1, 0, side * -.35); h.add(sl);
    return h; };
  phone.add(hand(1)); phone.add(hand(-1));
  const glow = new THREE.PointLight(0xa9c8d6, .5, .7, 1.2); glow.position.set(0, 0, .08); phone.add(glow);
  const fill = new THREE.PointLight(0x8aa093, .35, 1.2, 1.5); fill.position.set(0, .25, .1); rig.add(fill);
  const torch = new THREE.SpotLight(0xfff2dd, 0, 18, .55, .55, 1.4); torch.position.set(0, .07, -.01); phone.add(torch); phone.add(torch.target); torch.target.position.set(0, .6, -6);
  let raised = 0, raisedT = 0, buzzT = 0, torchOn = false; const low = new THREE.Vector3(.0, -.2, -.2), high = new THREE.Vector3(0, -.035, -.21);
  const leavesApi = { attach() {}, update() {} };
  const body = {
    phone: { canvas, markDirty() { tex.needsUpdate = true; }, setRaised(t) { raisedT = t; }, setTorch(on) { torchOn = on; }, buzz() { buzzT = .45; },
      screenRect() { if (raised < .9) return null; const v = new THREE.Vector3(), r = { x: 1e9, y: 1e9, x2: -1e9, y2: -1e9 }; for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { v.set(sx * PW / 2, sy * PH / 2, .005); glass.localToWorld(v); v.project(camera); const px = (v.x + 1) / 2 * innerWidth, py = (1 - v.y) / 2 * innerHeight; r.x = Math.min(r.x, px); r.y = Math.min(r.y, py); r.x2 = Math.max(r.x2, px); r.y2 = Math.max(r.y2, py); } return { x: r.x, y: r.y, w: r.x2 - r.x, h: r.y2 - r.y }; } },
    get raised() { return raised; },
    update(dt, s) {
      raised += (raisedT - raised) * Math.min(1, dt * 7);
      const aspect = innerWidth / innerHeight, frac = aspect < 1 ? .5 : .84, dist = PH / (2 * frac * Math.tan(camera.fov * Math.PI / 360)); high.z = -dist; high.y = -.004 - dist * .02;
      phone.position.lerpVectors(low, high, raised); phone.rotation.x = THREE.MathUtils.lerp(-1.05, -.05, raised);
      const b = Math.sin(s.bobPhase) * .006 * s.speed01, bx = Math.cos(s.bobPhase * .5) * .008 * s.speed01;
      phone.position.y += b * (1 - raised * .6); phone.position.x += bx - s.turnRate * .004;
      if (buzzT > 0) { buzzT -= dt; phone.position.x += (Math.random() - .5) * .004; phone.rotation.z = (Math.random() - .5) * .04; } else phone.rotation.z *= .8;
      torch.intensity = torchOn ? 26 : 0; torch.target.position.set(0, raised < .5 ? 3 : .2, -6);
    },
    leaves: leavesApi, resize() {}, dispose() { camera.remove(rig); }
  };
  return body;
}
// wet leaf litter (placeholder): glossy dark leaves in the courtyard and blown along the galleries
export function stubLeaves(scene, world) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.translate(32, 32); g.beginPath(); g.moveTo(0, -30); g.bezierCurveTo(22, -16, 18, 18, 0, 30); g.bezierCurveTo(-18, 18, -22, -16, 0, -30); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -28); g.lineTo(0, 28); g.stroke();
  const t = new THREE.CanvasTexture(c);
  const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: .5, roughness: .22, metalness: .05, side: THREE.DoubleSide });
  const N = 2600, mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(.11, .16), m, N); const o = new THREE.Object3D(), col = new THREE.Color();
  const cy = world.courtyard; let n = 0; const pal = [0x2b2410, 0x3a2a12, 0x1f2a12, 0x4a3515, 0x24301a, 0x553d1a];
  for (let i = 0; i < N; i++) {
    let x, z, y = .005;
    if (i < N * .65) { x = cy.x0 + Math.random() * (cy.x1 - cy.x0); z = cy.z0 + Math.random() * (cy.z1 - cy.z0); y = -.145 + Math.random() * .02; }
    else { for (let k = 0; k < 8; k++) { x = 3 + Math.random() * 54; z = 15 + Math.random() * 33; const p = world.collide(x, z, .05); if (Math.abs(p.x - x) < 1e-3 && Math.abs(p.z - z) < 1e-3 && !world.isOutdoor(x, z)) break; } }
    o.position.set(x, y + Math.random() * .01, z); o.rotation.set(-Math.PI / 2 + (Math.random() - .5) * .5, 0, Math.random() * 7); const s = .7 + Math.random() * .8; o.scale.set(s, s, s); o.updateMatrix(); mesh.setMatrixAt(n, o.matrix); mesh.setColorAt(n++, col.set(pal[i % pal.length]));
  }
  scene.add(mesh); return mesh;
}
