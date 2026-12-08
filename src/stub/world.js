// Placeholder world (until the world/ module lands): Ward C as a ring of galleries round a wet courtyard.
import * as THREE from 'three';
const C = 3, H = 2.9;
const WARD = [
'########################',
'#sss#ddddd#lll#ttt######',
'#sss#ddddd#lll#ttt######',
'#sss#ddddd#lll#ttt######',
'###+####+###+####x######',
'#..................#####',
'#.rrrrrrrrrrrrrrr..+999#',
'#.rcccccccccccccr..#999#',
'#.rcccccccccccccr..#####',
'#.rcccccccccccccr..+000#',
'#.rcccccccccccccr..#000#',
'#.rcccccccccccccr..#####',
'#.rcccccccccccccr..+111#',
'#.rrrrrrrrrrrrrrr..#111#',
'#..................#####',
'#..................+222#',
'####################222#',
'####################222#',
'########################'];
const B1 = [
'################',
'#uuu#bbbbbbbbbb#',
'#uuu+bbbbbbbbbb#',
'#uuu#bbbbbbbbbb#',
'#####bb######+##',
'#kkkkkk#####hhh#',
'#kkkkkkk+hhhhhh#',
'#kkkkkk#####hhh#',
'################'];
const POOL = [
'##########################',
'#vvv=====================E',
'#vvv#######I##############',
'#####pppppppppppppp#######',
'#####pwwwwwwwwwwwwp#######',
'#####pwwwwwwwwwwwHp+gggggg',
'#####pwwwwwwwwwwwwp#gggggg',
'#####pppppppppppppp#gggggg',
'##########L###############',
'##########################'];
const ANCH = { s: 'station', d: 'dayroom', l: 'sluice', t: 'stair', 9: 'room9', 0: 'room10', 1: 'room11', 2: 'room12', u: 'b1stair', b: 'b1', k: 'lockers', h: 'lodge', v: 'poolstair', p: 'pool', H: 'hatch', g: 'plants', L: 'door', I: 'inkdoor', E: 'loopend' };
function compose(night) {               // ward and basement side by side; Night 5 is the greenhouse alone
  if (night >= 5) return POOL.map(r => r.padEnd(27, '#'));
  const rows = Math.max(WARD.length, B1.length), out = [];
  for (let z = 0; z < rows; z++) out.push((WARD[z] || '#'.repeat(24)) + '####' + (B1[z] || '#'.repeat(16)));
  return out;
}
function rnd(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function canTex(w, h, draw, rx = 1, ry = 1) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function wallTex(r) { return canTex(256, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#9fae9a'); gr.addColorStop(.62, '#8c9c88'); gr.addColorStop(.64, '#566a5c'); gr.addColorStop(1, '#3d4c40'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) { const x = r() * w, y = h * (.45 + r() * .5); const s = g.createRadialGradient(x, y, 0, x, y, 20 + r() * 50); s.addColorStop(0, 'rgba(40,52,30,.45)'); s.addColorStop(1, 'rgba(40,52,30,0)'); g.fillStyle = s; g.fillRect(0, 0, w, h); }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(30,40,25,${r() * .35})`; const x = r() * w; g.fillRect(x, h * .62 + r() * 10, 1 + r() * 2, r() * h * .4); }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${r() * .06})`; g.fillRect(r() * w, r() * h, 2, 2); } }); }
function floorTex(r) { return canTex(256, 256, (g, w, h) => {
  g.fillStyle = '#6f746a'; g.fillRect(0, 0, w, h); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? '#757a6f' : '#686d63'; g.fillRect(x * 64 + 1, y * 64 + 1, 62, 62); }
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${r() < .5 ? 20 : 200},${r() < .5 ? 25 : 200},20,${r() * .08})`; g.fillRect(r() * w, r() * h, 2, 2); }
  for (let i = 0; i < 6; i++) { const x = r() * w, y = r() * h, s = g.createRadialGradient(x, y, 0, x, y, 30 + r() * 40); s.addColorStop(0, 'rgba(15,20,12,.5)'); s.addColorStop(1, 'rgba(15,20,12,0)'); g.fillStyle = s; g.fillRect(0, 0, w, h); } }); }
function soilTex(r) { return canTex(256, 256, (g, w, h) => { g.fillStyle = '#1b1a12'; g.fillRect(0, 0, w, h); for (let i = 0; i < 400; i++) { g.fillStyle = ['#2b2a15', '#3a3416', '#18200f', '#433018'][i % 4]; g.beginPath(); g.ellipse(r() * w, r() * h, 3 + r() * 7, 2 + r() * 3, r() * 6, 0, 7); g.fill(); } }); }

export function createWorld(scene, { night = 1, seed = 1 } = {}) {
  const r = rnd(seed * 7919), grp = new THREE.Group(); scene.add(grp); const MAP = compose(night);
  const rows = MAP.length, cols = MAP[0].length, cell = (x, z) => (MAP[z] && MAP[z][x]) || '#';
  const open = { stair: false, ink: false }; let loops = 0;
  const solid = ch => ch === '#' || ch === 'r' || (ch === 'x' && !open.stair) || (ch === 'I' && !open.ink) || ch === 'L';
  const wx = x => (x + .5) * C, wz = z => (z + .5) * C;
  const wm = new THREE.MeshLambertMaterial({ map: wallTex(r) }), fm = new THREE.MeshLambertMaterial({ map: floorTex(r) }), sm = new THREE.MeshLambertMaterial({ map: soilTex(r) });
  const cm = new THREE.MeshLambertMaterial({ color: 0x9a9f92 }), lamp = new THREE.MeshBasicMaterial({ color: 0xdff5e6 }), rail = new THREE.MeshLambertMaterial({ color: 0x3f3a2c });
  const boxG = new THREE.BoxGeometry(C, H, C), plane = new THREE.PlaneGeometry(C, C);
  const walls = [], floors = [], soils = [], ceils = [], rails = [], pools = []; const lamps = []; const places = {}, acc = {};
  for (let z = 0; z < rows; z++) for (let x = 0; x < cols; x++) {
    const ch = cell(x, z);
    if (ch === '#') { const nb = [cell(x + 1, z), cell(x - 1, z), cell(x, z + 1), cell(x, z - 1)]; if (nb.some(n => n !== '#')) walls.push([x, z]); continue; }
    if (ch === 'r') { rails.push([x, z]); floors.push([x, z]); continue; }
    if (ch === 'x' || ch === 'I' || ch === 'L') { floors.push([x, z]); ceils.push([x, z]); if (ANCH[ch]) { const k = ANCH[ch]; (acc[k] = acc[k] || []).push([x, z]); } continue; }
    if (ch === 'c' || ch === 'g') { soils.push([x, z]); if (ch === 'g') { (acc.plants = acc.plants || []).push([x, z]); } continue; }
    if (ch === 'w' || ch === 'H') { if (ch === 'H') (acc.hatch = acc.hatch || []).push([x, z]); pools.push([x, z]); ceils.push([x, z]); if (ch === 'w') (acc.pool = acc.pool || []).push([x, z]); continue; }
    floors.push([x, z]); ceils.push([x, z]);
    if (ANCH[ch]) { const k = ANCH[ch]; (acc[k] = acc[k] || []).push([x, z]); }
    if ((ch === '.' && (x + z) % 3 === 0) || (ch === '=' && x % 4 === 0) || (ANCH[ch] && r() < .3)) lamps.push(new THREE.Vector3(wx(x), H - .02, wz(z)));
  }
  for (const k in acc) { const a = acc[k]; places[k] = { x: a.reduce((s, p) => s + wx(p[0]), 0) / a.length, z: a.reduce((s, p) => s + wz(p[1]), 0) / a.length, r: C * .9 }; }
  const inst = (geo, mat, list, f) => { const m = new THREE.InstancedMesh(geo, mat, list.length); const o = new THREE.Object3D(); list.forEach((p, i) => { f(o, p); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); grp.add(m); return m; };
  inst(boxG, wm, walls, (o, [x, z]) => o.position.set(wx(x), H / 2, wz(z)));
  inst(plane, fm, floors, (o, [x, z]) => { o.position.set(wx(x), 0, wz(z)); o.rotation.set(-Math.PI / 2, 0, 0); });
  inst(plane, sm, soils, (o, [x, z]) => { o.position.set(wx(x), -.15, wz(z)); o.rotation.set(-Math.PI / 2, 0, 0); });
  inst(plane, cm, ceils, (o, [x, z]) => { o.position.set(wx(x), H, wz(z)); o.rotation.set(Math.PI / 2, 0, 0); });
  inst(new THREE.BoxGeometry(C, 1, .25), rail, rails, (o, [x, z]) => { const hz = cell(x - 1, z) === 'r' || cell(x + 1, z) === 'r'; o.position.set(wx(x), .5, wz(z)); o.rotation.set(0, hz ? 0 : Math.PI / 2, 0); });
  const lampM = inst(new THREE.BoxGeometry(1.3, .04, .18), lamp, lamps, (o, p) => o.position.copy(p));
  // the stair door, chained until the key; the loading door; the ink door
  let chain = null; if (night < 5) { chain = new THREE.Mesh(new THREE.BoxGeometry(C * .9, 2.2, .1), new THREE.MeshLambertMaterial({ color: 0x3b2f22 })); chain.position.set(wx(17), 1.1, wz(4)); grp.add(chain); }
  const water = pools.length ? inst(plane, new THREE.MeshStandardMaterial({ color: 0x2c3a22, roughness: .08, metalness: .2, transparent: true, opacity: .85 }), pools, (o, [x, z]) => { o.position.set(wx(x), -.05, wz(z)); o.rotation.set(-Math.PI / 2, 0, 0); }) : null;
  if (pools.length) inst(plane, new THREE.MeshLambertMaterial({ color: 0x1a1f14 }), pools, (o, [x, z]) => { o.position.set(wx(x), -1.2, wz(z)); o.rotation.set(-Math.PI / 2, 0, 0); });
  let inkDoor = null, ink = null;
  for (let z = 0; z < rows; z++) for (let x = 0; x < cols; x++) { const ch = cell(x, z);
    if (ch === 'L') { const d = new THREE.Mesh(new THREE.PlaneGeometry(C * .7, 2.4), new THREE.MeshBasicMaterial({ color: 0xbfc7c1 })); d.position.set(wx(x), 1.2, wz(z) - C / 2 + .05); grp.add(d); const sil = new THREE.Mesh(new THREE.PlaneGeometry(.55, 1.75), new THREE.MeshBasicMaterial({ color: 0x2a302c, transparent: true, opacity: .7 })); sil.position.set(wx(x) + .2, .95, wz(z) - C / 2 + .07); grp.add(sil); }
    if (ch === 'I') { inkDoor = new THREE.Mesh(new THREE.BoxGeometry(C, H, C), wm); inkDoor.position.set(wx(x), H / 2, wz(z)); grp.add(inkDoor);
      const t = document.createElement('canvas'); t.width = 256; t.height = 128; const g = t.getContext('2d'); g.strokeStyle = '#0b0b0b'; g.lineWidth = 12; g.lineCap = 'round'; g.beginPath(); g.moveTo(20, 64); g.bezierCurveTo(80, 20, 150, 110, 220, 64); g.moveTo(190, 34); g.lineTo(225, 64); g.lineTo(190, 94); g.stroke(); g.beginPath(); g.arc(40, 40, 16, 0, 7); g.fillStyle = '#0b0b0b'; g.fill();
      ink = new THREE.Mesh(new THREE.PlaneGeometry(1.2, .6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(t), transparent: true, opacity: 0 })); ink.position.set(wx(x) - 2.2, 1.4, wz(z) - C / 2 - .02); ink.rotation.y = Math.PI; grp.add(ink); } }
  if (pools.length) { const hp = acc.hatch && acc.hatch[0]; if (hp) { const hatch = new THREE.Mesh(new THREE.BoxGeometry(1.1, .08, 1.1), new THREE.MeshLambertMaterial({ color: 0x5a5a4a })); hatch.position.set(wx(hp[0]), -1.15, wz(hp[1])); grp.add(hatch); } }
  // a few point lights that follow the player through the lamps
  const pls = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xcfe8d6, 2.2, 9, 1.6); grp.add(l); return l; });
  const hemi = new THREE.HemisphereLight(0x6b7e76, 0x1a1c14, .85); grp.add(hemi);
  let acc2 = 0, flick = 0;
  return {
    spawn: night >= 5 ? { x: places.poolstair.x, z: places.poolstair.z, yaw: -Math.PI / 2 } : { x: places.station.x, z: places.station.z + 1.2, yaw: Math.PI },
    unlock(what) { open[what] = true; if (what === 'stair' && chain) chain.visible = false; if (what === 'ink') { if (inkDoor) inkDoor.visible = false; if (ink) ink.material.opacity = .95; } },
    get loops() { return loops; },
    speedAt(x, z) { const ch = cell(Math.floor(x / C), Math.floor(z / C)); return ch === 'w' || ch === 'H' ? .5 : 1; },
    zoneAt(x, z) { const ch = cell(Math.floor(x / C), Math.floor(z / C)); return 'ukbh'.includes(ch) ? 'basement' : 'w=pHvIEL'.includes(ch) ? 'pool' : ch === 't' ? 'stair' : 'ward'; },
    inWater(x, z) { const ch = cell(Math.floor(x / C), Math.floor(z / C)); return ch === 'w' || ch === 'H'; },
    places, lamps,
    collide(x, z, rad) {
      for (let it = 0; it < 2; it++) { const cx = Math.floor(x / C), cz = Math.floor(z / C);
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const gx = cx + dx, gz = cz + dz; if (!solid(cell(gx, gz))) continue;
          const nx = Math.max(gx * C, Math.min(x, gx * C + C)), nz = Math.max(gz * C, Math.min(z, gz * C + C)); const ddx = x - nx, ddz = z - nz, d = Math.hypot(ddx, ddz);
          if (d < rad) { if (d > 1e-5) { x = nx + ddx / d * rad; z = nz + ddz / d * rad; } else { x += rad; } } } }
      return { x, z };
    },
    surfaceAt(x, z) { const ch = cell(Math.floor(x / C), Math.floor(z / C)); if (ch === 'c' || ch === 'g' || ch === '2') return 'wetleaves'; if (ch === '.') { const gx = Math.floor(x / C), gz = Math.floor(z / C); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (cell(gx + a, gz + b) === 'r') return 'wetleaves'; } if (ch === 'w' || ch === 'H') return 'water'; if ('ukbh'.includes(ch)) return 'grate'; return 'tile'; },
    isOutdoor(x, z) { return cell(Math.floor(x / C), Math.floor(z / C)) === 'c'; },
    courtyard: { x0: 3 * C, x1: 16 * C, z0: 7 * C, z1: 13 * C },
    flicker(n = 2) { flick = n; },
    update(dt, p) {
      acc2 -= dt; if (acc2 <= 0) { acc2 = .4; const s = lamps.map(v => [v, (v.x - p.x) ** 2 + (v.z - p.z) ** 2]).sort((a, b) => a[1] - b[1]); pls.forEach((l, i) => s[i] && l.position.copy(s[i][0]).setY(H - .3)); }
      if (flick > 0) { flick -= dt; pls.forEach(l => l.intensity = Math.random() < .5 ? 0 : 2.2); if (flick <= 0) pls.forEach(l => l.intensity = 2.2); }
      else pls.forEach((l, i) => { if (i === 2) l.intensity = 2.2 * (Math.random() < .03 ? .2 : 1); });
      // the stairwell goes down without any stairs; the corridor under the pool goes round
      const cx = Math.floor(p.x / C), cz = Math.floor(p.z / C), ch = cell(cx, cz);
      if (ch === 't' && places.b1stair) { const t = places.stair, b = places.b1stair; if (Math.hypot(p.x - t.x, p.z - t.z) < 1.2) return { teleport: { x: b.x + (p.x - t.x) + 1.4, z: b.z + (p.z - t.z) } }; }
      if (ch === 'u' && places.stair) { const t = places.stair, b = places.b1stair; if (p.x < b.x - 1.2) return { teleport: { x: t.x, z: t.z + 2.2, yaw: Math.PI } }; }
      if (ch === 'E') { loops++; if (loops >= 2) this.unlock('ink'); return { teleport: { x: p.x - 20 * C, z: p.z } }; }
      return null;
    },
    setNight() {}, dispose() { scene.remove(grp); }
  };
}
