// Three systems that push back on the walk (horror mechanics pass):
//  1. Triage: several call bells at once. You can only reach one. The rooms you don't reach are lost for the rest of the game:
//     their doors stay shut, their bells ring behind the wood, their names fade from the whiteboard.
//  2. The flood: every evasive answer (to Ellie, to the Unknown) raises warm standing water across the ward on this and later
//     nights. Water slows you, speeds Hale, and lets something swim under the ward. Telling the truth drains it.
//  3. Microsleep: Mara has not slept. Standing still, hiding, the dark and reading the phone build sleep debt. Blinks get long,
//     things stand in the corridor between them, and at the end of it she wakes somewhere else, minutes later, with Hale closer.
// main.js owns the loop; it calls mech.tick(dt) each frame, mech.onNight(n) after a night is built, and asks mech for
// movement/hunter multipliers. Everything here is additive and reads the world through the same interface as the core.
import * as THREE from 'three';

const ROOMS = ['room9', 'room10', 'room11'];
const NAMES = { room9: 'Room 9', room10: 'Room 10', room11: 'Room 11', room12: 'Room 12' };

export function createMechanics(ctx) {
  const { scene, camera, G, P, A, api, store } = ctx;
  const world = () => ctx.world();
  const $ = id => document.getElementById(id);
  const F = G.flags;
  F.lost = F.lost || {}; F.denial = F.denial || 0; F.slept = F.slept || 0;
  const M = { level: 0, shown: 0, sleep: 0, blink: { t: 6, on: 0, dur: 0, ghost: null }, fish: { t: 30, on: 0, a: 0, r: 7, dir: 1, mesh: null, brushed: false }, mute: 0 };

  // ------------------------------------------------------------------ DOM: eyelids for blinks and microsleep
  const lids = document.createElement('div'); lids.id = 'lids';
  lids.innerHTML = '<i class="lt"></i><i class="lb"></i><div class="dream"></div>';
  document.body.appendChild(lids);
  const st = document.createElement('style');
  st.textContent = `#lids{position:fixed;inset:0;pointer-events:none;z-index:6}
#lids i{position:absolute;left:-5%;right:-5%;height:52%;background:#020302;transition:transform .16s ease-in;will-change:transform}
#lids .lt{top:0;transform:translateY(calc(-100% - 90px));border-radius:0 0 50% 50%/0 0 22% 22%;box-shadow:0 10px 40px 20px #020302}
#lids .lb{bottom:0;transform:translateY(calc(100% + 90px));border-radius:50% 50% 0 0/22% 22% 0 0;box-shadow:0 -10px 40px 20px #020302}
#lids.heavy i{transition-duration:.45s}
#lids.shut .lt{transform:translateY(0)} #lids.shut .lb{transform:translateY(0)}
#lids.droop .lt{transform:translateY(-78%)} #lids.droop .lb{transform:translateY(84%)}
#lids .dream{position:absolute;inset:0;background-size:cover;background-position:center;opacity:0;transition:opacity .25s;filter:saturate(.6) contrast(1.2);mix-blend-mode:screen}
#lids .dream.on{opacity:.55}`;
  document.head.appendChild(st);
  const lidState = c => { lids.className = c; };

  // ------------------------------------------------------------------ 1. TRIAGE
  const isLost = r => !!F.lost[r];
  const lostList = () => Object.keys(F.lost).filter(k => F.lost[k]);
  // ring several rooms at once; the first one you reach is answered, the others go quiet and are lost. Returns the room reached or null.
  async function triage(rooms, sec, o = {}) {
    let list = rooms.filter(r => r === 'room12' || !isLost(r));
    for (const r of ROOMS) { if (list.length >= Math.min(2, rooms.length)) break; if (!isLost(r) && !list.includes(r)) list.push(r); }
    list = list.filter(r => world().places[r] && Math.abs(world().places[r].x) < 5e4);
    if (!list.length) return null;
    const s = { won: null };
    ctx.sub(list.length > 2 ? ['Three call bells at once.', list.map(r => NAMES[r]).join(', ') + '.', 'You can only reach one.'] : ['Two call bells at once. ' + list.map(r => NAMES[r]).join(' and ') + '.', 'You can only reach one.'], '', 2.4);
    ctx.haptic([200, 80, 200, 80, 200]); P.fear = Math.min(1, P.fear + .2);
    await Promise.all(list.map(r => api.bell(r, sec, { ...o, quiet: true, until: () => !!s.won && s.won !== r }).then(ok => { if (ok && !s.won) s.won = r; })));
    for (const r of list) if (r !== s.won) loseRoom(r);
    return s.won;
  }
  function loseRoom(r) {
    if (r === 'room12') { api.fear(.2); return; }               // Ellie's room is never sealed: she is the one you keep failing
    F.lost[r] = G.night; const p = world().places[r];
    setTimeout(async () => {
      if (!p) return;
      const shut = world().lock ? world().lock(r, true) : [];
      for (const d of shut.slice(0, 1)) A.door ? A.door('slamlock', d.x, d.z) : A.playAt('door', d.x, d.z);
      api.flicker(.8); P.fear = Math.min(1, P.fear + .2);
      ctx.sub([NAMES[r] + ' goes quiet.', 'Down the corridor its door shuts by itself.', 'You try to remember who was in ' + NAMES[r] + '. You can’t.'], '', 2.8);
      const n = lostList().length;
      if (n === 1) { await api.wait(6); api.msg('ellie', ['you went the other way', 'thats ok. everybody goes to someone else', 'they dont come back though. the rooms']); api.raise(false); }
    }, 1200);
  }
  // later nights: lost rooms stay shut, with a dull red call lamp that never goes out
  const deadLamps = [];
  function sealLost() {
    for (const l of deadLamps) scene.remove(l); deadLamps.length = 0;
    for (const r of lostList()) { const p = world().places[r]; if (!p) continue; if (p.here !== false && world().lock) world().lock(r, true);
      const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0x5a0d08, fog: false })); m.position.y = 2.5; g.add(m);
      g.position.set(p.x, ctx.floorAt(p.x, p.z), p.z); scene.add(g); deadLamps.push(g); }
  }
  // a story bell for a lost room rings behind a door that will not open
  function lostBell(name, sec) {
    const p = world().places[name]; if (!p) return Promise.resolve(false);
    ctx.sub(['A call bell. ' + NAMES[name] + '.', 'Its door will not open. It rings anyway.'], '', 2.4);
    return new Promise(res => { let t = 0; const tok = G.tok; const tick = () => { if (tok !== G.tok) return res(false); t += .25; if (t >= Math.min(sec, 14)) return res(false); if (Math.round(t * 4) % 9 === 0) A.playAt('bell', p.x, p.z); setTimeout(tick, 250); }; tick(); });
  }
  let sealT = 0;
  function sealTick(dt) {
    const now = performance.now(); if (now < sealT || G.night >= 5) return; sealT = now + 700;
    const lost = lostList(); if (!lost.length) return;
    if (deadLamps.length !== lost.length) return sealLost();
    lost.forEach((r, i) => { const p = world().places[r]; if (!p) return; if (p.here !== false && world().lock) world().lock(r, true); deadLamps[i].position.set(p.x, ctx.floorAt(p.x, p.z), p.z); });
  }
  const huntMul = () => 1 + .06 * lostList().length;   // he gets bolder the more you leave behind

  // ------------------------------------------------------------------ 2. THE FLOOD
  const target = () => Math.min(.5, Math.max(0, F.denial) * .075);
  let firstRise = !F.denial;
  function deny(n = 1) {
    F.denial = Math.min(8, (F.denial || 0) + n);
    setTimeout(() => {
      if (G.night >= 5) return;
      A.playAt('drip', P.x + 2, P.z + 1); A.playAt('drip', P.x - 2, P.z - 2);
      if (firstRise) { firstRise = false; ctx.sub(['Water wells up out of the floor drains.', 'It is warm, like a bath somebody just got out of.'], '', 2.8);
        (async () => { await api.wait(9); if (F.trust >= 1) { await api.msg('ellie', ['the water comes up when you dont say true things', 'it did that for me too. for ages']); api.raise(false); } })(); }
      else ctx.sub('The water on the floor is higher.', '', 2.2);
    }, 2500);
  }
  function admit(n = 1, all = false) {
    const before = F.denial || 0; F.denial = all ? 0 : Math.max(0, before - n);
    if (before > 0 && G.night < 5) setTimeout(() => { A.sting('silence'); ctx.sub(all ? ['Somewhere under the ward, a drain opens.', 'The water goes down with a long sigh.'] : 'The water drops, a little. You can hear it draining.', '', 2.6); }, 1800);
  }
  // the water: one plane that follows you at ward-floor height, kept dry inside the sluice
  const wmat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: true, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uT: { value: 0 }, uP: { value: new THREE.Vector3() }, uMove: { value: 0 }, uDry: { value: new THREE.Vector4(0, 0, 0, 0) }, uA: { value: 0 }, uTorch: { value: 0 } }]),
    vertexShader: `varying vec3 vW; varying vec3 vV;
#include <fog_pars_vertex>
void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; vV = cameraPosition - w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`,
    fragmentShader: `uniform float uT, uMove, uA, uTorch; uniform vec3 uP; uniform vec4 uDry; varying vec3 vW; varying vec3 vV;
#include <fog_pars_fragment>
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
void main(){
  if (uDry.w > 0. && length(vW.xz - uDry.xy) < uDry.z) discard;
  vec2 q = vW.xz; float d = length(q - uP.xz);
  float w = n(q*1.7 + vec2(uT*.13, -uT*.09)) * .6 + n(q*4.3 - vec2(uT*.21, uT*.17)) * .4;
  float ring = sin(d*9. - uT*5.) * exp(-d*.55) * uMove;
  vec3 V = normalize(vV); float fres = pow(1. - abs(V.y), 3.);
  float fine = n(q*7.5 + vec2(uT*.4, uT*.3)) * n(q*3.1 - vec2(uT*.25, -uT*.2));
  float glint = smoothstep(.42, .62, fine + ring*.25) * (.25 + fres);
  float band = smoothstep(.75, 1., sin(q.x*.9 + w*2.) * sin(q.y*.35 - w*1.5)) * fres;   // long smears of ceiling light
  vec3 col = mix(vec3(.002,.004,.003), vec3(.025,.038,.032), fres) + glint * vec3(.05,.06,.052) + band * vec3(.05,.06,.052) + max(ring, 0.) * vec3(.03,.035,.03);
  col += uTorch * exp(-d*.35) * vec3(.2,.22,.19) * (0.5 + w);
  float a = uA * mix(.72, .9, fres) * smoothstep(0., .5, d + .25);
  gl_FragColor = vec4(col, a);
#include <fog_fragment>
}`
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(90, 90, 1, 1), wmat); water.rotation.x = -Math.PI / 2; water.renderOrder = 2; water.frustumCulled = false; water.visible = false; scene.add(water);
  // something under the water
  const fishMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), new THREE.MeshBasicMaterial({ color: 0x030605, transparent: true, opacity: 0, depthWrite: false, fog: true }));
  fishMesh.scale.set(.55, .12, 2.1); fishMesh.renderOrder = 1; fishMesh.visible = false; scene.add(fishMesh); M.fish.mesh = fishMesh;
  let wardY = 0;
  function onWard() { return G.night < 5 && Math.abs((P.fy || 0) - wardY) < 1.1; }
  function inDry() { const s = world().places.sluice; return !!(s && s.here !== false && Math.hypot(P.x - s.x, P.z - s.z) < (s.r || 2.5) + .6); }
  const depth = () => (onWard() && !inDry()) ? M.shown : 0;
  const moveMul = () => 1 - Math.min(.42, depth() * 1.05);
  const haleMul = () => 1 + depth() * .9;
  const surface = s => depth() > .06 ? 'water' : s;
  const fishMul = () => 1 + Math.max(0, F.denial || 0) * .08;

  // the floors themselves turn to standing water: the world's floor shader already knows how to be one big puddle (uPuddle 2),
  // mirroring the room through its live probe; we only flip that uniform while the ward is flooded and put it back after
  const floors = new Set(); let floorScan = 0, floorsOn = false;
  function setFloors(on, dt) {
    floorScan -= dt;
    if (on && floorScan <= 0) { floorScan = 1.5; scene.traverse(o => { const m = o.material; if (m && m.userData && m.userData.local && m.userData.local.uPuddle && (m.userData.local.uPuddle.value === 1 || floors.has(m))) floors.add(m); }); }
    if (on === floorsOn && !on) return; floorsOn = on;
    for (const m of floors) m.userData.local.uPuddle.value = on ? 2 : 1;
    if (!on) floors.clear();
  }
  let ripT = 0;
  function floodTick(dt) {
    const tgt = G.night >= 5 ? 0 : target();
    M.shown += Math.sign(tgt - M.shown) * Math.min(Math.abs(tgt - M.shown), dt * (tgt > M.shown ? .02 : .05));
    const vis = M.shown > .01 && onWard();
    water.visible = vis; setFloors(false, dt); if (!vis) { fishMesh.visible = false; return; }
    ripT -= dt; if (P.speed01 > .1 && ripT <= 0 && world().ripple) { ripT = .45; world().ripple(P.x, P.z); }
    water.position.set(P.x, wardY + M.shown, P.z);
    const u = wmat.uniforms; u.uT.value += dt; u.uP.value.set(P.x, 0, P.z); u.uMove.value += ((P.speed01 > .1 ? 1 : 0) - u.uMove.value) * Math.min(1, dt * 3); u.uA.value = Math.min(1, M.shown * 8); u.uTorch.value = G.torch ? 1 : 0;
    const s = world().places.sluice; if (s && s.here !== false) u.uDry.value.set(s.x, s.z, (s.r || 2.5) + .4, 1); else u.uDry.value.w = 0;
    // the shape under the floor: only once the water is deep enough to hide it
    const f = M.fish;
    if (M.shown < .16 || G.chase || G.paused) { f.on = 0; fishMesh.visible = false; return; }
    if (!f.on) { f.t -= dt; if (f.t <= 0) { f.on = 9; f.a = Math.random() * 6.28; f.r = 4.5 + Math.random() * 3; f.dir = Math.random() < .5 ? 1 : -1; f.brushed = false; A.sting('rise'); } fishMesh.visible = false; return; }
    f.on -= dt; f.a += f.dir * dt * .42; f.r = Math.max(.6, f.r - dt * (P.still > 1.5 ? .9 : .35));
    const fx = P.x + Math.cos(f.a) * f.r, fz = P.z + Math.sin(f.a) * f.r;
    fishMesh.visible = true; fishMesh.position.set(fx, wardY + M.shown - .09, fz); fishMesh.rotation.y = -f.a + (f.dir > 0 ? 0 : Math.PI);
    fishMesh.material.opacity = Math.min(.85, Math.min(f.on, 9 - f.on) * .4);
    const d = Math.hypot(fx - P.x, fz - P.z);
    if (d < 1.6 && !f.brushed) { f.brushed = true; ctx.haptic('fish'); P.fear = Math.min(1, P.fear + .25);
      if (P.still > 1.5 && M.shown > .25) pulled(); else ctx.sub('Something long and slow moves past your legs under the water.', '', 2.4); }
    if (f.on <= 0) { f.on = 0; f.t = 32 + Math.random() * 30; fishMesh.visible = false; }
  }
  async function pulled() {
    G.paused = true; A.scare ? A.scare('reveal') : A.sting('shock'); G.shake = 1; lidState('shut');
    await ctx.realWait(2.2); G.t += 10; P.wet = 1; P.fear = 1; G.battery = Math.max(0, G.battery - 8);
    lidState(''); G.paused = false; ctx.sub(['Something had your ankle.', 'Then it didn’t. Ten minutes are gone, and you are soaked to the waist.'], '', 3);
  }

  // ------------------------------------------------------------------ 3. MICROSLEEP
  let ghost = null;
  function ghostFig() { if (!ghost) { ghost = api.figure({ coat: 0x8fa3a0, skin: 0x5b4334, h: 1.2 }); ghost.visible = false; scene.add(ghost); } return ghost; }
  const art = () => { const a = window.__ART || {}; const k = Object.keys(a); return k.length ? a[k[Math.floor(Math.random() * k.length)]] : null; };
  function sleepRate(dt) {
    if (G.night >= 5 || G.chase || G.paused) return -dt * .02;
    const w = world(); let r = .0011 + .0004 * (G.night - 1);
    if (P.still > 2) r += .012 + .003 * G.night;
    if (ctx.hidden()) r += .02;
    if (G.raised) r += .004;
    if (!G.torch && w.darkAt && w.darkAt(P.x, P.z) > .7) r += .003;
    if (P.speed01 > .75) r -= .012;
    if (P.fear > .75) r -= .008;
    if (G.gentle) r *= .6;
    return r * dt;
  }
  let sleeping = false;
  function sleepTick(dt) {
    M.sleep = Math.max(0, Math.min(1, M.sleep + sleepRate(dt)));
    const s = M.sleep, b = M.blink;
    if (sleeping || G.paused) return;
    if (s >= 1 && !G.chase && !G.raised && G.night < 5 && !ctx.hidden() && b.on <= 0 && !ctx.busy()) return microsleep();
    // eyelids
    if (b.on > 0) { b.on -= dt; if (b.on <= 0) { lidState(s > .8 ? 'droop' : ''); if (b.ghost) { const g = b.ghost; setTimeout(() => { g.visible = false; }, 180 + Math.random() * 120); b.ghost = null; } } return; }
    if (s > .82 && !G.chase) lidState('droop heavy'); else if (lids.className.includes('droop')) lidState('');
    if (s < .45) return;
    b.t -= dt; if (b.t > 0) return;
    b.t = 4 + (1 - s) * 14 + Math.random() * 4; b.on = .22 + s * s * 1.1; lidState('shut' + (s > .7 ? ' heavy' : ''));
    if (s > .62 && !G.chase && Math.random() < .4) {               // between blinks, a child standing in the corridor
      const g = ghostFig(), w = world(), a = P.yaw + (Math.random() - .5) * .5, dd = 6 + Math.random() * 4;
      let x = P.x - Math.sin(a) * dd, z = P.z - Math.cos(a) * dd; const c = w.collide(x, z, .3); x = c.x; z = c.z;
      if (Math.hypot(x - P.x, z - P.z) > 3.5) { g.position.set(x, ctx.floorAt(x, z), z); g.rotation.y = Math.atan2(P.x - x, P.z - z); g.visible = true; b.ghost = g; setTimeout(() => { if (b.ghost === g) P.fear = Math.min(1, P.fear + .12); }, b.on * 1000); }
    }
  }
  async function microsleep() {
    sleeping = true; const tok = G.tok; F.slept++;
    lidState('shut heavy'); A.sting('silence'); G.paused = true;
    await ctx.realWait(1.1);
    const img = art(); const dr = lids.querySelector('.dream'); if (img) { dr.style.backgroundImage = `url(${img})`; dr.classList.add('on'); A.sting('thump'); }
    await ctx.realWait(.9); dr.classList.remove('on');
    await ctx.realWait(1.2);
    if (tok !== G.tok) { sleeping = false; lidState(''); G.paused = false; return; }
    if (G.night === 4 && api.dread && !F.ball4 && !ctx.huntOn()) { F.ball4 = 1; G.paused = false; lidState(''); sleeping = false; M.sleep = .35; api.ball(); return; }
    // where did she walk to?
    const w = world(), pl = w.places;
    const SKIP = ['hale1', 'loopend', 'hatch', 'crawlspace', 'b1stair', 'poolstair', 'stair', 'plants', 'door', 'inkdoor', 'doors'];
    const opts = Object.keys(pl).filter(k => !SKIP.includes(k)).filter(k => pl[k] && pl[k].here !== false && Math.abs(pl[k].x) < 5e4 && !isLost(k) && Math.hypot(pl[k].x - P.x, pl[k].z - P.z) > 9 && Math.hypot(pl[k].x - P.x, pl[k].z - P.z) < 40 && Math.abs((pl[k].y || 0) - (P.fy || 0)) < 1);
    const k = opts.length ? opts[Math.floor(Math.random() * opts.length)] : null;
    let back = null;
    if (k) { const p = pl[k]; const c = w.collide(p.x + .4, p.z + .4, .35); ctx.teleport(c.x, c.z, P.yaw + Math.PI * (Math.random() - .5)); }
    else if ((back = ctx.trailBack(16))) ctx.teleport(back.x, back.z, back.yaw);
    G.t += 12; M.sleep = .3; P.fear = Math.min(1, P.fear + .35);
    if (ctx.huntOn()) ctx.haleBehind(7);
    G.paused = false; lidState('heavy'); await ctx.realWait(.5); lidState(''); sleeping = false;
    ctx.sub(['You were asleep on your feet.', k ? (NAMES[k] || ctx.placeName(k, '')) ? 'You are in ' + (NAMES[k] || ctx.placeName(k)) + '. You don’t remember walking here.' : 'You are somewhere else on the ward. You don’t remember walking here.' : back ? 'You are back where you were a few minutes ago. You walked it again in your sleep.' : 'You don’t know how long.'], '', 3);
    if (F.slept === 1) { await api.wait(5); api.msg('ellie', ['you fell asleep standing up', 'hale likes it when you sleep', 'theres cold water in the sluice']); api.raise(false); }
  }
  function splash() { M.sleep = 0; A.playAt('drip', P.x, P.z); ctx.sub('Cold water from the sluice tap, on your face and the back of your neck. Awake. For now.', '', 2.6); }

  // ------------------------------------------------------------------ night hooks
  function onNight(n) {
    wardY = (world().places.station && world().places.station.y) || 0; M.shown = G.night >= 5 ? 0 : target(); firstRise = !F.denial;
    M.sleep = Math.min(.35, .08 * (n - 1)); M.fish.t = 20 + Math.random() * 20; M.fish.on = 0; lidState('');
    if (n >= 5) { water.visible = false; return; }
    setTimeout(() => { if (G.night === n) sealLost(); }, 400);
    if (world().places.sluice) api.interact('sluice', 'Splash cold water on your face', splash, { once: false, dx: .6 });
    if (n > 1 && M.shown > .02) setTimeout(() => ctx.sub('The water from last night is still on the floor.', '', 2.4), 6000);
  }
  let ticks = 0;
  function tick(dt) { ticks++; floodTick(dt); sleepTick(dt); sealTick(dt); }
  window.__mech = { M, F, deadLamps, sealTick, get ticks() { return ticks; }, setSleep: v => { M.sleep = v; }, deny, admit, triage, loseRoom };
  return { tick, onNight, triage, isLost, lostBell, lostList, deny, admit, moveMul, haleMul, huntMul, fishMul, surface, get sleep() { return M.sleep; }, names: NAMES };
}
