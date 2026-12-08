// Lullaby Shift: first-person movement and camera feel.
//
// Mara is a tired night nurse in wet shoes, not a soldier. Everything here aims at "a body with weight":
// she gathers speed and sheds it, her head rides a real gait (dip at each heel strike, drift over the planted
// foot), she brushes along walls instead of sticking to them, she climbs stairs one riser at a time, she can
// crouch and lean round a door frame, and when she is terrified or spent she sometimes catches a foot.
//
// It drives the core's existing player object in place (P.x, P.z, P.yaw, P.pitch, P.vx, P.vz, P.bob, P.speed01,
// P.turn, P.fy), so every story beat that reads or writes P keeps working. No three.js import is needed.
//
//   const mv = createMovement({ camera, el: view, state: P, touch: TOUCH, joyEl: $('joy'), knobEl: $('knob'),
//                               enabled: () => !G.paused, claimPointer: e => G.raised && phoneTap(e.clientX, e.clientY) });
//   each frame (not paused):  const r = mv.update(dt, world, { speedMul, fear01: P.fear, exertion01: P.ex });
//                             for (const s of r.steps) A.step({ surface: world.surfaceAt(P.x, P.z), speed01: s.speed01, foot: s.foot });
//   every frame:              mv.applyCamera(dt, now / 1000);
//
// See README.md for the full integration patch and the knobs.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = v => clamp(v, 0, 1);
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const smooth = (a, b, t) => { t = clamp01((t - a) / (b - a)); return t * t * (3 - 2 * t); };
// critically damped spring: s = { v, vel }, w = stiffness (rad/s). Stable at any dt.
function spring(s, target, w, dt) {
  const x0 = s.v - target, e = Math.exp(-w * dt), t1 = (s.vel + w * x0) * dt;
  s.v = target + (x0 + t1) * e; s.vel = (s.vel - w * t1) * e;
}
const sp0 = (v = 0) => ({ v, vel: 0 });

export const DEFAULTS = {
  // body
  eye: 1.6, crouchEye: 1.08, radius: 0.32,
  // speeds, m/s (walk/hurry match the old core so story timings hold)
  walk: 1.45, hurry: 3.0, crouchSpeed: 0.72, backMul: 0.68, strafeMul: 0.84, leanMoveMul: 0.55,
  // inertia: rates in 1/s. Higher = snappier. Hurry builds slower than a walk; stopping takes ~0.3 s with a small slide.
  accel: 7.5, accelHurry: 3.4, decel: 9.5, stop: 8.5,
  // stride (m per footfall) at walk; grows with pace
  stride: 0.68,
  // look
  mouseSens: 0.0022,           // rad per mouse px
  touchSens: 2.0,              // rad per drag across the screen's short side
  touchAccel: 0.6,             // extra gain for fast flicks (0 = linear)
  mouseSmooth: 0.012,          // s, time constant (0 = raw)
  touchSmooth: 0.045,          // s
  touchMomentum: true,         // a flick coasts for a moment after the thumb lifts
  padSens: 2.6,                // rad/s at full right-stick
  keyTurn: 2.1,                // rad/s for J/L
  invertY: false,
  pitchMin: -1.25, pitchMax: 1.2,
  // feel
  bob: 1,                      // head-bob scale (0 = off). 'gentle' scales it to 0.35
  gentle: false,               // comfort mode: smaller bob and roll, no random stumbles
  roll: 1,                     // scale of all camera roll (turn, strafe, lean, stumble)
  idle: 1,                     // handheld idle sway + breathing
  stairs: true, riser: 0.17,   // climb stairs riser by riser on sloped floors
  lean: 0.34, leanRoll: 0.15,  // metres, radians
  stumbles: true, stumbleChance: 0.05, // per footfall at full fear/exhaustion while hurrying
  // stamina and the panicked sprint
  panicSpeed: 3.75,            // m/s when hurrying while terrified (or o.panic)
  staminaDrain: 0.085,         // per s at a hurry (about 12 s from full)
  panicDrain: 0.13,            // per s at a panicked sprint (about 7-8 s)
  staminaRegen: 0.07, staminaRegenStill: 0.12,
  windedUntil: 0.35,           // after running dry, no hurrying until stamina is back above this
  // water: depth (m) at which wading is fully heavy
  wade: true, wadeDepth: 0.7,
  // hiding
  hideTime: 0.9, hideReach: 1.3,
  // touch stick
  stickDead: 0.12, stickCurve: 1.35, stickFollow: true,
  touchSplit: 0.45,            // left share of the screen that starts the stick
  keys: {
    fwd: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
    hurry: ['ShiftLeft', 'ShiftRight'], crouch: ['KeyV', 'KeyX'], leanL: ['KeyZ'], leanR: ['KeyR'],
    turnL: ['KeyJ'], turnR: ['KeyL'],
  },
};

export function createMovement(opts = {}) {
  const camera = opts.camera;
  const el = opts.el || document.body;
  const P = opts.state || {};
  const touch = opts.touch !== undefined ? opts.touch : matchMedia('(pointer:coarse)').matches;
  const enabled = opts.enabled || (() => true);
  const claimPointer = opts.claimPointer || (() => false);
  const S = Object.assign({}, DEFAULTS, opts.settings || {});
  S.keys = Object.assign({}, DEFAULTS.keys, (opts.settings && opts.settings.keys) || {});
  for (const k of ['x', 'z', 'yaw', 'pitch', 'vx', 'vz', 'bob', 'speed01', 'turn']) if (P[k] === undefined) P[k] = 0;
  P.crouch = 0; P.lean = 0; P.noise = 0; P.stumble = 0; P.stamina = 1; P.winded = 0; P.wade = 0; P.hidden = 0; P.peek = 0;

  let joyEl = opts.joyEl || null, knobEl = opts.knobEl || null;
  const keys = Object.create(null);
  const has = (list) => { for (const c of list) if (keys[c]) return true; return false; };
  const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0, mag: 0, hurry: false };
  const lk = { id: null, lx: 0, ly: 0, lt: 0, mouse: false };
  const pend = { x: 0, y: 0 }, mom = { x: 0, y: 0, t: 0 };
  let lastLookTouch = false, locked = false, crouchOn = false, padCrouchPrev = false;
  let keyTurnV = 0;

  // springs and envelopes
  const fyS = sp0(), crouchS = sp0(), leanS = sp0(), stairS = sp0(), impact = sp0(), pitchK = sp0(), rollK = sp0();
  let bobAmp = 0, run01 = 0, slopeSm = 0, onStairs = 0, rollSm = 0, turnSm = 0, sp = 0, tiredSm = 0, fearSm = 0;
  let stum = { t: 9, cool: 0, side: 1 }, prevBob = P.bob, lastStepT = 0, clock = 0;
  let fyInit = false;
  let stamina = 1, winded = false, windT = 9, wadeSm = 0, exert = 0, sprint01 = 0;
  // hiding: H.mode null | 'in' | 'hidden' | 'out'
  const H = { mode: null, spot: null, t: 0, from: null, a: null, b: null, c: null, yaw0: 0, yaw1: 0, pitch0: 0, eye: null, backT: 0, peekS: sp0(), side: 1, pull: false };
  let overlay = null;

  // ---------------------------------------------------------------- input
  const onKeyDown = e => {
    keys[e.code] = true;
    if (!enabled() || e.repeat) return;
    if (S.keys.crouch.includes(e.code)) crouchOn = !crouchOn;
  };
  const onKeyUp = e => { keys[e.code] = false; };
  const clearInput = () => { for (const k in keys) keys[k] = false; endJoy(); lk.id = null; pend.x = pend.y = 0; mom.x = mom.y = 0; };
  addEventListener('keydown', onKeyDown); addEventListener('keyup', onKeyUp); addEventListener('blur', clearInput);
  const onVis = () => { if (document.hidden) clearInput(); }; document.addEventListener('visibilitychange', onVis);

  function addLook(dxRad, dyRad) { pend.x += dxRad; pend.y += (S.invertY ? -1 : 1) * dyRad; }
  function shortSide() { return Math.max(240, Math.min(innerWidth, innerHeight)); }
  function stickR() { return clamp(shortSide() * 0.12, 46, 72); }
  function showJoy() { if (!joyEl) return; joyEl.style.display = 'block'; joyEl.style.left = joy.ox + 'px'; joyEl.style.top = joy.oy + 'px'; }
  function endJoy() { joy.id = null; joy.x = joy.y = joy.mag = 0; joy.hurry = false; if (joyEl) joyEl.style.display = 'none'; if (knobEl) knobEl.style.transform = ''; }

  const onDown = e => {
    if (!enabled() || claimPointer(e)) return;
    if (e.pointerType === 'mouse') {
      if (!locked && !touch && opts.pointerLock !== false) { try { const r = el.requestPointerLock && el.requestPointerLock(); r && r.catch && r.catch(() => {}); } catch (_) {} }
      lk.id = e.pointerId; lk.lx = e.clientX; lk.ly = e.clientY; lk.mouse = true; return;
    }
    if (e.clientX < innerWidth * S.touchSplit && joy.id === null) {
      joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joy.x = joy.y = joy.mag = 0; showJoy();
    } else if (lk.id === null) {
      lk.id = e.pointerId; lk.lx = e.clientX; lk.ly = e.clientY; lk.lt = performance.now(); lk.mouse = false; mom.x = mom.y = 0;
    } else return;
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
  };
  const onMove = e => {
    if (locked && e.pointerType === 'mouse') {
      // Chrome sometimes reports a huge jump right after the lock engages: drop it
      if (Math.abs(e.movementX) > 280 || Math.abs(e.movementY) > 280) return;
      if (!enabled()) return;
      lastLookTouch = false; addLook(e.movementX * S.mouseSens, e.movementY * S.mouseSens); return;
    }
    if (e.pointerId === joy.id) {
      let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy; const R = stickR(); let d = Math.hypot(dx, dy);
      // the ring follows a thumb that wanders too far, so you never run out of stick
      if (S.stickFollow && d > R * 1.6) { const k = (d - R * 1.6) / d; joy.ox += dx * k; joy.oy += dy * k; dx = e.clientX - joy.ox; dy = e.clientY - joy.oy; d = R * 1.6; showJoy(); }
      const raw = d / R; let m = clamp01((Math.min(raw, 1) - S.stickDead) / (0.9 - S.stickDead)); m = Math.pow(m, S.stickCurve);
      joy.hurry = raw > 1.04; joy.mag = m;
      joy.x = d > 0 ? dx / d * m : 0; joy.y = d > 0 ? dy / d * m : 0;
      if (knobEl) { const c = Math.min(d, R) / (d || 1); knobEl.style.transform = `translate(${dx * c}px,${dy * c}px)`; }
    } else if (e.pointerId === lk.id) {
      const dx = e.clientX - lk.lx, dy = e.clientY - lk.ly, now = performance.now(), dtm = Math.max(4, now - lk.lt);
      lk.lx = e.clientX; lk.ly = e.clientY; lk.lt = now;
      if (!enabled()) return;
      let k;
      if (lk.mouse) { k = S.mouseSens * 1.4; lastLookTouch = false; }
      else {
        const v = Math.hypot(dx, dy) / dtm; // px per ms
        k = S.touchSens / shortSide() * (1 + S.touchAccel * smooth(0.35, 2.2, v)); lastLookTouch = true;
        // remember the finger's angular velocity for the coast after release
        const a = Math.min(1, dtm / 40); mom.x += (dx * k / (dtm / 1000) - mom.x) * a; mom.y += (dy * k * 0.85 / (dtm / 1000) - mom.y) * a; mom.t = now;
      }
      addLook(dx * k, dy * k * 0.85);
    }
  };
  const onUp = e => {
    if (e.pointerId === joy.id) endJoy();
    if (e.pointerId === lk.id) {
      lk.id = null;
      if (!(S.touchMomentum && !lk.mouse && performance.now() - mom.t < 60)) { mom.x = mom.y = 0; }
      else { const m = Math.hypot(mom.x, mom.y); if (m > 6) { mom.x *= 6 / m; mom.y *= 6 / m; } }
    }
  };
  const onLock = () => { locked = document.pointerLockElement === el; };
  el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', onUp);
  document.addEventListener('pointerlockchange', onLock);
  if (opts.crouchBtn) opts.crouchBtn.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); crouchOn = !crouchOn; });

  // ---------------------------------------------------------------- gamepad (free polish: any standard pad)
  function pad() {
    const gps = navigator.getGamepads ? navigator.getGamepads() : null; if (!gps) return null;
    for (const g of gps) if (g && g.connected && g.axes.length >= 4) {
      const dz = (x, y) => { const m = Math.hypot(x, y); if (m < 0.16) return [0, 0]; const k = Math.pow((m - 0.16) / 0.84, 1.5) / m; return [x * Math.min(1, k * 1), y * Math.min(1, k)]; };
      const [lx, ly] = dz(g.axes[0], g.axes[1]), [rx, ry] = dz(g.axes[2], g.axes[3]);
      const b = i => !!(g.buttons[i] && g.buttons[i].pressed);
      return { lx, ly, rx, ry, hurry: b(10) || b(7), crouch: b(1), leanL: b(4), leanR: b(5) };
    }
    return null;
  }

  // ---------------------------------------------------------------- public: stumble on demand (scares, cutscenes)
  function stumble(s = 1) {
    if (stum.t < 1.1) return false;
    stum = { t: 0, cool: 5, side: Math.random() < 0.5 ? -1 : 1, s };
    pitchK.vel -= 2.4 * s; rollK.vel += stum.side * 1.5 * s; impact.vel -= 1.0 * s;
    return true;
  }

  // ---------------------------------------------------------------- simulation
  function update(dt, world, o = {}) {
    dt = clamp(dt, 0, 0.05); clock += dt;
    const out = { steps: [], stumbled: false, moved: 0, speed: 0, bumped: 0 };
    const on = enabled() && !o.freeze;
    const fear = clamp01(o.fear01 !== undefined ? o.fear01 : P.fear || 0), ex = clamp01(o.exertion01 !== undefined ? o.exertion01 : P.ex || 0);
    fearSm += (fear - fearSm) * damp(2, dt);
    const tired = clamp01((ex - 0.75) * 4); tiredSm += (tired - tiredSm) * damp(1.5, dt);
    const gentle = S.gentle || o.gentle;

    // look
    const tau = lastLookTouch ? S.touchSmooth : S.mouseSmooth, kL = tau > 0 ? 1 - Math.exp(-dt / tau) : 1;
    let ax = pend.x * kL, ay = pend.y * kL; pend.x -= ax; pend.y -= ay;
    if (lk.id === null && (mom.x || mom.y)) { ax += mom.x * dt; ay += mom.y * dt; const f = Math.exp(-dt / 0.085); mom.x *= f; mom.y *= f; if (Math.hypot(mom.x, mom.y) < 0.05) mom.x = mom.y = 0; }
    const g = on ? pad() : null;
    if (g) { ax += g.rx * S.padSens * dt; ay += g.ry * S.padSens * 0.8 * dt * (S.invertY ? -1 : 1); }
    const kt = on ? (has(S.keys.turnR) ? 1 : 0) - (has(S.keys.turnL) ? 1 : 0) : 0;
    keyTurnV += (kt * S.keyTurn - keyTurnV) * damp(kt ? 6 : 10, dt); ax += keyTurnV * dt;
    if (!on || H.mode === 'in' || H.mode === 'out') { ax = ay = 0; pend.x = pend.y = 0; mom.x = mom.y = 0; }
    if (H.mode) { ax *= 0.6; ay *= 0.6; }               // cramped: looking is slower in a hiding place
    P.yaw -= ax; P.turn += ax;
    // soft pitch limits: slows as it nears the stop instead of hitting a wall
    let np = P.pitch - ay;
    if (np > S.pitchMax - 0.15 && ay < 0) np = P.pitch - ay * clamp01((S.pitchMax - P.pitch) / 0.15);
    if (np < S.pitchMin + 0.15 && ay > 0) np = P.pitch - ay * clamp01((P.pitch - S.pitchMin) / 0.15);
    P.pitch = clamp(np, S.pitchMin, S.pitchMax);
    turnSm += (ax / Math.max(dt, 1e-4) - turnSm) * damp(8, dt);
    if (H.mode) return hideUpdate(dt, world, out, on, g, o);

    // move input in local space: mx right, mz back
    let mx = 0, mz = 0, mag = 0, hurry = false;
    if (on) {
      mx = (has(S.keys.right) ? 1 : 0) - (has(S.keys.left) ? 1 : 0); mz = (has(S.keys.back) ? 1 : 0) - (has(S.keys.fwd) ? 1 : 0);
      mag = Math.min(1, Math.hypot(mx, mz)); hurry = has(S.keys.hurry);
      if (joy.id !== null) { mx = joy.x; mz = joy.y; mag = joy.mag; hurry = joy.hurry; }
      else if (g && (g.lx || g.ly)) { mx = g.lx; mz = g.ly; mag = Math.min(1, Math.hypot(mx, mz)); hurry = g.hurry; }
      if (g && g.crouch && !padCrouchPrev) crouchOn = !crouchOn; padCrouchPrev = !!(g && g.crouch);
    }
    if (mag > 0) { const d = Math.hypot(mx, mz) || 1; mx /= d; mz /= d; }
    if (-mz < 0.5) hurry = false;                    // only hurry forwards
    if (o.canRun === false || winded) hurry = false;
    if (hurry && mag > 0.3 && crouchOn) crouchOn = false;
    spring(crouchS, crouchOn ? 1 : 0, 9, dt); P.crouch = clamp01(crouchS.v);

    // lean: only when not hurrying; never through a wall
    let leanIn = on ? (has(S.keys.leanR) ? 1 : 0) - (has(S.keys.leanL) ? 1 : 0) : 0;
    if (g) leanIn += (g.leanR ? 1 : 0) - (g.leanL ? 1 : 0);
    if (sp > 1.9) leanIn = 0;
    let leanT = clamp(leanIn, -1, 1) * S.lean;
    if (leanT && world && world.collide) {
      const rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
      for (let i = 0; i < 4; i++) { const hx = P.x + rx * leanT, hz = P.z + rz * leanT, c = world.collide(hx, hz, 0.17); if (Math.abs(c.x - hx) + Math.abs(c.z - hz) < 1e-3) break; leanT *= 0.6; }
    }
    spring(leanS, leanT, 11, dt); P.lean = leanS.v / S.lean;

    // target velocity
    // water: how deep we are wading, 0..1 (eased so stepping in and out isn't a jolt)
    const depth = !S.wade || !world ? 0 : world.waterDepth ? world.waterDepth(P.x, P.z) : world.inWater && world.inWater(P.x, P.z) ? 0.5 : 0;
    wadeSm += (clamp01(depth / S.wadeDepth) - wadeSm) * damp(3, dt); const wade = wadeSm; P.wade = wade;
    const panic = o.panic !== undefined ? !!o.panic : fear > 0.8;
    const hurryV = (panic ? S.panicSpeed : S.hurry) - tiredSm * 0.6;
    const crouch = P.crouch, base = hurry ? hurryV + (S.walk * 1.2 - hurryV) * wade : S.walk * (winded ? 0.82 : 1);
    let dirMul = 1 - (1 - S.backMul) * Math.max(0, mz) - (1 - S.strafeMul) * Math.abs(mx) * (1 - Math.abs(mz));
    const fl0 = world && world.floorAt ? world.floorAt(P.x, P.z) : 0;
    // slope ahead (in the direction of travel or facing): uphill is slower, and it tells us we are on stairs
    { const vm = Math.hypot(P.vx, P.vz); let dx, dz; if (vm > 0.2) { dx = P.vx / vm; dz = P.vz / vm; } else { dx = -Math.sin(P.yaw); dz = -Math.cos(P.yaw); }
      const ahead = world && world.floorAt ? world.floorAt(P.x + dx * 0.35, P.z + dz * 0.35) : fl0, gr = clamp((ahead - fl0) / 0.35, -1.2, 1.2);
      slopeSm += ((Math.abs(ahead - fl0) > 0.6 ? 0 : gr) - slopeSm) * damp(10, dt); }
    onStairs += (smooth(0.18, 0.4, Math.abs(slopeSm)) - onStairs) * damp(6, dt);
    const slopeMul = 1 - 0.2 * clamp01(slopeSm) - 0.06 * clamp01(-slopeSm);
    const stumMul = 1 - 0.72 * (stum.t < 0.9 ? Math.sin(Math.PI * Math.min(1, stum.t / 0.9)) * (stum.s || 1) : 0);
    // wading surges: each leg drives, then the water holds you until the next push
    const surge = 1 - 0.28 * wade * (1 - Math.abs(Math.sin(P.bob)));
    const maxV = (base + (S.crouchSpeed - base) * crouch) * dirMul * (1 - (1 - S.leanMoveMul) * Math.abs(P.lean)) * slopeMul * stumMul
      * (o.speedMul !== undefined ? o.speedMul : 1) * (world && world.speedAt ? world.speedAt(P.x, P.z) : 1) * surge * mag;
    const s = Math.sin(P.yaw), c = Math.cos(P.yaw), tx = (mx * c + mz * s) * maxV, tz = (-mx * s + mz * c) * maxV;
    const vMag = Math.hypot(P.vx, P.vz), tMag = Math.hypot(tx, tz), dot = P.vx * tx + P.vz * tz;
    // in water she is slow to get going and slow to stop: the water holds her legs, then her weight carries on
    const rate = (tMag < 0.01 ? S.stop * (1 - 0.55 * wade) : tMag > vMag + 0.02 && dot >= 0 ? (hurry ? (vMag < S.walk ? S.accel : S.accelHurry) : S.accel) * (1 - 0.8 * wade) : S.decel * (1 - 0.5 * wade));
    const kv = damp(rate, dt); P.vx += (tx - P.vx) * kv; P.vz += (tz - P.vz) * kv;
    if (Math.hypot(P.vx, P.vz) < 0.01 && tMag < 0.01) P.vx = P.vz = 0;

    // move with sub-steps and slide along walls: the part of the velocity pushing into the wall is removed,
    // the part along it is kept, so a glancing blow becomes a brush along the plaster
    const r = S.radius, n = Math.max(1, Math.ceil(Math.hypot(P.vx, P.vz) * dt / (r * 0.45)));
    let x = P.x, z = P.z, bump = 0;
    for (let i = 0; i < n; i++) {
      const wx = x + P.vx * dt / n, wz = z + P.vz * dt / n;
      const cc = world && world.collide ? world.collide(wx, wz, r) : { x: wx, z: wz };
      const px = cc.x - wx, pz = cc.z - wz, pl = Math.hypot(px, pz);
      if (pl > 1e-6) { const nx = px / pl, nz = pz / pl, vn = P.vx * nx + P.vz * nz; if (vn < 0) { P.vx -= vn * nx; P.vz -= vn * nz; bump = Math.max(bump, -vn); const f = 1 - 0.25 * damp(10, dt); P.vx *= f; P.vz *= f; } }
      x = cc.x; z = cc.z;
    }
    const moved = Math.hypot(x - P.x, z - P.z); P.x = x; P.z = z;
    sp = moved / Math.max(dt, 1e-4); if (moved < 1e-5) sp = 0;
    P.speed01 = Math.min(1, sp / 3);
    run01 += (smooth(1.6, 2.8, sp) - run01) * damp(5, dt);
    sprint01 += ((panic && sp > S.hurry * 0.9 ? 1 : 0) - sprint01) * damp(4, dt);
    // stamina: a hurry burns it (a panicked sprint faster, water faster still); walking and standing give it back
    if (sp > 1.9) stamina -= (sprint01 > 0.5 ? S.panicDrain : S.staminaDrain) * (1 + 0.8 * wade) * dt;
    else stamina += (sp < 0.2 ? S.staminaRegenStill : S.staminaRegen) * (1 - 0.5 * wade) * (o.holdingBreath ? 0.15 : 1) * dt;
    if (wade > 0.3 && sp > 0.5) stamina -= 0.02 * wade * dt;     // wading is work even at a walk
    stamina = clamp01(stamina);
    if (!winded && stamina <= 0) { winded = true; windT = 0; out.winded = true; pitchK.vel -= 1.3; impact.vel -= 0.6; }
    if (winded && stamina > S.windedUntil) { winded = false; out.recovered = true; }
    windT += dt; P.stamina = stamina; P.winded = winded ? 1 : 0;
    // what the breathing should follow: the debt, a run, a little fear. Rises fast, falls slowly.
    const exT = clamp01(Math.max(1 - stamina, 0.45 * run01) + (winded ? 0.25 : 0));
    exert += (exT - exert) * damp(exT > exert ? 2.5 : 0.35, dt);
    out.moved = moved; out.speed = sp; out.bumped = bump;
    if (bump > 1.6) { impact.vel -= bump * 0.18; rollK.vel += (Math.random() - 0.5) * bump * 0.25; if (bump > 2.4 && S.stumbles && !gentle) { if (stumble(0.6)) out.stumbled = true; } }

    // gait: bob phase advances with distance; a footfall every half cycle
    const stride = (S.stride + 0.4 * run01 + 0.12 * sprint01) * (1 - 0.25 * crouch) * (1 - 0.08 * tiredSm) * (1 - 0.3 * wade);
    prevBob = P.bob;
    if (moved > 1e-4) P.bob += moved / stride * Math.PI;
    else { const tgt = Math.round(P.bob / Math.PI) * Math.PI; P.bob += (tgt - P.bob) * damp(5, dt); }
    const ampT = clamp(sp / S.walk, 0, 1.5);
    bobAmp += (ampT - bobAmp) * damp(ampT > bobAmp ? 4 : 6, dt);
    if (Math.floor(P.bob / Math.PI) > Math.floor(prevBob / Math.PI) && bobAmp > 0.12) {
      const foot = Math.floor(P.bob / Math.PI) & 1;
      const loud = clamp(clamp(sp / 3, 0.15, 1) * (1 - 0.55 * crouch) + 0.3 * wade, 0, 1);
      out.steps.push({ foot, speed01: loud, hard: false });
      impact.vel -= (0.05 + 0.12 * run01 + 0.06 * sprint01 + 0.05 * wade + 0.1 * onStairs * (slopeSm < 0 ? 1.4 : 0.7)) * Math.min(1, bobAmp) * S.bob * (gentle ? 0.4 : 1);
      lastStepT = clock;
      // terror or exhaustion at a run: sometimes a foot catches
      if (S.stumbles && !gentle && sp > 2.1 && stum.cool <= 0) {
        const risk = clamp01((fear - 0.7) / 0.3) + clamp01((ex - 0.8) / 0.2) * 0.8 + clamp01((0.25 - stamina) / 0.25) * 0.8 + 0.5 * wade;
        if (Math.random() < S.stumbleChance * risk) { if (stumble(0.8 + Math.random() * 0.4)) out.stumbled = true; }
      }
    }
    if (out.stumbled) out.steps.push({ foot: (Math.floor(P.bob / Math.PI) + 1) & 1, speed01: 1, hard: true });
    stum.t += dt; stum.cool = Math.max(0, stum.cool - dt); P.stumble = stum.t < 0.9 ? 1 - stum.t / 0.9 : 0;

    // floor height: rises quickly onto a step, settles down a little softer. Big jumps (other floor) snap.
    const fl = fl0;
    if (!fyInit || Math.abs(fl - fyS.v) > 1.4) { fyS.v = fl; fyS.vel = 0; fyInit = true; } else spring(fyS, fl, fl > fyS.v ? 15 : 12, dt);
    P.fy = fyS.v;
    // stairs: the world's flights are ramps; quantise the eye height to risers so you climb step by step
    let stT = 0;
    if (S.stairs && onStairs > 0.01) { const q = fl / S.riser, fq = Math.floor(q), e = smooth(0.25, 0.75, q - fq); stT = (S.riser * (fq + e) - fl) * onStairs; }
    spring(stairS, stT, 28, dt);

    P.noise = clamp01(clamp01(sp / 3) * (1 - 0.6 * crouch) + 0.25 * wade * clamp01(sp) + (out.stumbled ? 0.6 : 0) + (winded ? 0.25 : 0));
    out.exertion = exert; out.stamina = stamina; out.wade = wade;
    return out;
  }

  // ---------------------------------------------------------------- hiding: under beds, in lockers
  // Spots come from world.hidesNear(x, z, r) -> [{ kind: 'bed'|'locker', x, z, fx, fz }] where (fx, fz) is the bed's long
  // axis or the locker door's outward normal. Any other source with the same shape works (the demo adds its own).
  const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
  const yawOf = (vx, vz) => Math.atan2(-vx, -vz);
  function plan(spot, world) {
    const fy = world && world.floorAt ? world.floorAt(spot.x, spot.z) : (P.fy || 0);
    const fx = spot.fx, fz = spot.fz;
    if (spot.kind === 'locker') {
      const out = [fx, fz];
      return { kind: 'locker', fy, out, yaw: yawOf(fx, fz),
        entry: [spot.x + fx * 0.62, spot.z + fz * 0.62], inside: [spot.x + fx * 0.08, spot.z + fz * 0.08], eye: 1.56,
        peek: [fx * 0.15, 0, fz * 0.15], range: 0.45, pmin: -0.35, pmax: 0.25 };
    }
    // bed: come in from the nearer side, lie on your front facing back out that side
    const sx = fz, sz = -fx, dx = P.x - spot.x, dz = P.z - spot.z;
    const sg = dx * sx + dz * sz >= 0 ? 1 : -1, along = clamp(dx * fx + dz * fz, -0.55, 0.55);
    const ox = sx * sg, oz = sz * sg, cx = spot.x + fx * along, cz = spot.z + fz * along;
    return { kind: 'bed', fy, out: [ox, oz], yaw: yawOf(ox, oz),
      entry: [cx + ox * 0.9, cz + oz * 0.9], inside: [cx - ox * 0.05, cz - oz * 0.05], eye: 0.2,
      peek: [ox * 0.36, 0.04, oz * 0.36], range: 1.0, pmin: -0.22, pmax: 0.32 };
  }
  function hideNear(world, reach = S.hideReach) {
    if (!world || !world.hidesNear || H.mode) return null;
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw); let best = null, bd = 1e9;
    for (const s of world.hidesNear(P.x, P.z, reach + 1.2)) {
      const pl = plan(s, world); if (Math.abs(pl.fy - (P.fy || 0)) > 0.5) continue;
      const ex = pl.entry[0] - P.x, ez = pl.entry[1] - P.z, d = Math.hypot(ex, ez); if (d > reach) continue;
      const cx = s.x - P.x, cz = s.z - P.z, cd = Math.hypot(cx, cz) || 1; if ((fx * cx + fz * cz) / cd < 0.35) continue;   // must be facing it
      if (pl.kind === 'locker' && (s.fx * -cx + s.fz * -cz) / cd < 0.2) continue;                                   // and in front of the door
      if (d < bd) { bd = d; best = s; }
    }
    return best ? Object.assign({ key: best.kind + ':' + best.x.toFixed(2) + ',' + best.z.toFixed(2), label: best.kind === 'bed' ? 'Hide under the bed' : 'Hide in the locker' }, best) : null;
  }
  function eyeNow() { return [camera.position.x, camera.position.y, camera.position.z]; }
  function enterHide(spot, world) {
    if (H.mode || !spot) return false;
    const pl = plan(spot, world);
    H.mode = 'in'; H.t = 0; H.spot = pl; H.raw = spot; H.from = { x: P.x, z: P.z }; H.pull = false;
    H.a = eyeNow(); H.b = [pl.entry[0], pl.fy + (pl.kind === 'bed' ? 0.55 : 1.5), pl.entry[1]]; H.c = [pl.inside[0], pl.fy + pl.eye, pl.inside[1]];
    H.yaw0 = P.yaw; H.yaw1 = pl.yaw; H.pitch0 = P.pitch; H.peekS.v = H.peekS.vel = 0; H.backT = 0;
    crouchOn = false; P.vx = P.vz = 0; P.x = spot.x; P.z = spot.z;
    return true;
  }
  function exitHide(pulled = false) {
    if (!H.mode || H.mode === 'out') return false;
    const pl = H.spot; let ex = pl.entry[0] + pl.out[0] * (pl.kind === 'bed' ? 0.05 : 0.05), ez = pl.entry[1] + pl.out[1] * 0.05;
    if (H.world && H.world.collide) { const c = H.world.collide(ex, ez, S.radius); ex = c.x; ez = c.z; }
    H.mode = 'out'; H.t = 0; H.pull = pulled; H.exit = [ex, ez];
    H.a = eyeNow(); H.b = [pl.entry[0], pl.fy + (pl.kind === 'bed' ? 0.55 : 1.45), pl.entry[1]]; H.c = [ex, pl.fy + S.eye, ez];
    if (pulled) { pitchK.vel += 2.5; rollK.vel += 2; impact.vel -= 1; }
    return true;
  }
  function hideUpdate(dt, world, out, on, g, o) {
    H.world = world; H.t += dt; sp = 0; P.speed01 = 0; P.vx = P.vz = 0;
    bobAmp += (0 - bobAmp) * damp(6, dt); run01 += (0 - run01) * damp(5, dt); sprint01 = 0;
    const pl = H.spot;
    stamina = clamp01(stamina + S.staminaRegenStill * 1.25 * (o.holdingBreath ? 0.15 : 1) * dt);
    if (winded && stamina > S.windedUntil) { winded = false; out.recovered = true; }
    windT += dt; P.stamina = stamina; P.winded = winded ? 1 : 0;
    const exT = clamp01(1 - stamina + (winded ? 0.25 : 0)); exert += (exT - exert) * damp(exT > exert ? 2.5 : 0.35, dt);
    if (H.mode === 'in') {
      const k = H.t / S.hideTime; P.hidden = smooth(0, 1, k);
      if (k >= 1) { H.mode = 'hidden'; out.hid = true; }
    } else if (H.mode === 'hidden') {
      P.hidden = 1;
      let fwdIn = 0, backIn = 0;
      if (on) {
        fwdIn = has(S.keys.fwd) || has(S.keys.leanL) || has(S.keys.leanR) ? 1 : 0; backIn = has(S.keys.back) ? 1 : 0;
        if (joy.id !== null) { fwdIn = Math.max(fwdIn, clamp01(-joy.y * 1.4)); backIn = Math.max(backIn, joy.y > 0.6 ? 1 : 0); }
        if (g) { fwdIn = Math.max(fwdIn, clamp01(-g.ly * 1.4)); backIn = Math.max(backIn, g.ly > 0.6 ? 1 : 0); }
      }
      spring(H.peekS, fwdIn, 6, dt); P.peek = clamp01(H.peekS.v);
      H.backT = backIn ? H.backT + dt : 0; if (H.backT > 0.35) exitHide();
      // you can only turn your head so far in here
      const rel = wrapA(P.yaw - pl.yaw), lim = pl.range * (1 + 0.3 * P.peek);
      if (Math.abs(rel) > lim) P.yaw = pl.yaw + Math.sign(rel) * lim;
      P.pitch = clamp(P.pitch, pl.pmin, pl.pmax);
    } else if (H.mode === 'out') {
      const k = H.t / (S.hideTime * (H.pull ? 0.4 : 0.75)); P.hidden = 1 - smooth(0, 1, k); P.peek = 0; H.peekS.v *= 0.8;
      if (k >= 1) { H.mode = null; P.hidden = 0; P.x = H.exit[0]; P.z = H.exit[1]; out.left = true; out.pulled = H.pull; H.spot = null; }
    }
    P.noise = H.mode === 'hidden' ? (winded ? 0.18 : 0) : 0.15;
    out.exertion = exert; out.stamina = stamina; out.wade = 0; out.hidden = P.hidden;
    return out;
  }
  const lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  function path(k) {   // a -> b -> c, eased, with the first leg a little longer
    const k1 = smooth(0, 0.45, k), k2 = smooth(0.4, 1, k);
    return k < 0.4 ? lerp3(H.a, H.b, k1) : lerp3(lerp3(H.a, H.b, k1), H.c, k2);
  }
  function hideCamera(dt, t) {
    const pl = H.spot || {}; breathPh += dt * (1.3 + exert * 2.6 + fearSm * 0.8);
    const heave = Math.sin(breathPh) * (0.004 + exert * 0.012) * S.idle, trem = (Math.sin(t * 43.1) * 0.5 + Math.sin(t * 61.7 + 1) * 0.5) * fearSm * fearSm * 0.0012 * S.idle;
    let pos, yaw = P.yaw, pitch = P.pitch, roll = rollK.v * 0.1;
    if (H.mode === 'in') {
      const k = clamp01(H.t / S.hideTime); pos = path(k);
      yaw = P.yaw = H.yaw0 + wrapA(H.yaw1 - H.yaw0) * smooth(0.1, 0.9, k);
      pitch = P.pitch = H.pitch0 + ((pl.kind === 'bed' ? 0.06 : -0.02) - H.pitch0) * smooth(0, 0.8, k);
      roll += Math.sin(Math.PI * k) * (pl.kind === 'bed' ? 0.12 : 0.05) * S.roll;
    } else if (H.mode === 'out') {
      const k = clamp01(H.t / (S.hideTime * (H.pull ? 0.4 : 0.75))); pos = path(k);
      roll += Math.sin(Math.PI * k) * (H.pull ? 0.3 : 0.08) * S.roll;
    } else {
      const pk = H.peekS.v;
      pos = [H.c[0] + pl.peek[0] * pk, H.c[1] + pl.peek[1] * pk + heave, H.c[2] + pl.peek[2] * pk];
    }
    camera.position.set(pos[0], pos[1] + impact.v * 0.1, pos[2]);
    camera.rotation.set(pitch + heave * 0.4 + trem + pitchK.v * 0.1, yaw + trem * 0.7, roll, 'YXZ');
    drawOverlay();
  }
  // the view from inside: the mattress and sheet hem above you, or the locker door's slits in front of your eyes
  function drawOverlay() {
    if (typeof document === 'undefined' || opts.overlay === false) return;
    if (!overlay) {
      overlay = document.createElement('div'); overlay.id = 'mv-hide';
      overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;display:none';
      overlay.innerHTML = '<div class="bed" style="position:absolute;left:-5%;right:-5%;top:0;height:42%;background:linear-gradient(to bottom,#030403 0%,#070807 70%,rgba(7,8,7,.92) 88%,rgba(7,8,7,0) 100%)"><div style="position:absolute;left:0;right:0;bottom:2%;height:9%;background:repeating-linear-gradient(90deg,rgba(120,122,108,.35) 0 9px,rgba(90,92,80,.12) 9px 15px,rgba(120,122,108,.28) 15px 26px);-webkit-mask:linear-gradient(to bottom,#000 30%,transparent);mask:linear-gradient(to bottom,#000 30%,transparent)"></div></div>'
        + '<div class="bedv" style="position:absolute;inset:0;background:radial-gradient(120% 75% at 50% 85%,transparent 45%,rgba(0,0,0,.85) 100%)"></div>'
        + '<div class="lock" style="position:absolute;inset:0;overflow:hidden"><div class="vents" style="position:absolute;left:50%;top:44%;width:min(70vw,110vh);height:36vh;transform:translate(-50%,-50%);background:repeating-linear-gradient(to bottom,#060706 0 calc(var(--bar,14px) - 2px),rgba(150,160,150,.18) calc(var(--bar,14px) - 2px) var(--bar,14px),transparent var(--bar,14px) calc(var(--bar,14px) + var(--gap,9px)));box-shadow:0 0 0 200vmax #040504,inset 0 0 2.5vh 1vh #040504"></div></div>';
      document.body.appendChild(overlay);
    }
    const hb = H.mode ? clamp01(P.hidden * 1.25 - 0.1) : 0;
    overlay.style.display = hb > 0.001 ? 'block' : 'none'; overlay.style.opacity = hb;
    if (!H.spot) return;
    const bed = H.spot.kind === 'bed', pk = H.peekS.v;
    overlay.children[0].style.display = overlay.children[1].style.display = bed ? 'block' : 'none';
    overlay.children[2].style.display = bed ? 'none' : 'block';
    if (bed) overlay.children[0].style.height = (42 - 24 * pk) + '%';
    else { const v = overlay.children[2].firstChild; const s = Math.min(innerWidth, innerHeight) / 390; v.style.setProperty('--bar', (14 - 5 * pk) * s + 'px'); v.style.setProperty('--gap', (9 + 6 * pk) * s + 'px'); v.style.height = (36 + 24 * pk) + 'vh'; }
  }

  // ---------------------------------------------------------------- camera
  let breathPh = 0, idleT = 0;
  function applyCamera(dt, time) {
    dt = clamp(dt || 0, 0, 0.05); idleT = time !== undefined ? time : idleT + dt;
    const gentle = S.gentle, bobS = S.bob * (gentle ? 0.35 : 1), rollS = S.roll * (gentle ? 0.4 : 1);
    spring(impact, 0, 14, dt); spring(pitchK, 0, 7, dt); spring(rollK, 0, 6, dt);
    if (H.mode) return hideCamera(dt, idleT);
    if (overlay && overlay.style.display !== 'none') drawOverlay();
    const ex = clamp01(P.ex || 0), fear = fearSm, crouch = P.crouch || 0;
    const a = Math.min(1.3, bobAmp) * bobS, ph = P.bob, sn = Math.sin(ph), s2 = sn * sn, as = Math.abs(sn);
    // vertical: low at each heel strike, high over the planted foot; a bit of a cusp at the strike for weight
    const wade = wadeSm, wn = clamp01(1 - stamina);
    const vAmp = (0.024 + 0.03 * run01 + 0.012 * tiredSm + 0.014 * sprint01) * a * (1 - 0.35 * crouch) * (1 - 0.45 * wade);
    const bobY = vAmp * (0.6 * s2 + 0.4 * as - 0.55);
    // lateral: the head drifts over the stance foot, one full cycle per two steps
    // (wading: the hips swing wide to push each leg through the water)
    const bobX = (0.014 + 0.012 * run01 + 0.01 * tiredSm + 0.03 * wade) * a * Math.sin(ph);
    // breathing and an idle handheld sway (never quite still), with a tremor that grows with fear
    breathPh += dt * (1.3 + Math.max(ex, exert) * 2.4 + fear * 0.8);
    // winded: big heaving breaths, and for a moment she is bent over, hands on knees
    const breathe = Math.sin(breathPh) * (0.004 + Math.max(ex, exert) * 0.01 + (winded ? 0.012 : 0)) * S.idle;
    const bend = winded ? smooth(0, 0.4, windT) * (1 - smooth(1.6, 3.2, windT)) * (1 - Math.min(1, bobAmp)) : 0;
    const t = idleT, idle = S.idle * (1 - 0.6 * Math.min(1, bobAmp));
    const swayY = (Math.sin(t * 0.61) * 0.6 + Math.sin(t * 1.37 + 1.3) * 0.3 + Math.sin(t * 2.71 + 2.1) * 0.1) * 0.0028 * idle;
    const swayP = (Math.sin(t * 0.47 + 0.7) * 0.6 + Math.sin(t * 1.13 + 2.4) * 0.4) * 0.0022 * idle;
    const f2 = fear * fear, trem = (Math.sin(t * 43.1) * 0.5 + Math.sin(t * 61.7 + 1) * 0.3 + Math.sin(t * 29.3 + 2) * 0.2) * f2 * 0.0016 * S.idle;
    const weave = Math.sin(t * 0.9) * 0.014 * tiredSm;
    // roll: a little into turns and strafes, the gait, the lean, a stumble
    const vl = P.vx * Math.cos(P.yaw) - P.vz * Math.sin(P.yaw);
    rollSm += ((-clamp(turnSm, -4, 4) * 0.006 * Math.min(1, sp / S.walk) - vl * 0.007) - rollSm) * damp(6, dt);
    const roll = (rollSm - bobX * (0.4 + 0.5 * wade) - (P.lean || 0) * S.leanRoll + rollK.v * 0.1 + trem * 0.5) * rollS;
    const nod = -0.004 * a * (1 - as) * (1 + run01 + 2.5 * wade) - 0.32 * bend * (S.gentle ? 0.4 : 1);

    const leanM = leanS.v, rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
    const eye = S.eye + (S.crouchEye - S.eye) * crouch - 0.05 * Math.abs(P.lean || 0) - 0.16 * P.stumble * P.stumble - 0.06 * wade - 0.22 * bend;
    const lat = bobX + leanM;
    if (P.fy === undefined) P.fy = 0;
    camera.position.set(P.x + rx * lat, P.fy + stairS.v + eye + bobY + breathe + impact.v * 0.1, P.z + rz * lat);
    camera.rotation.set(P.pitch + breathe * 0.3 + swayP + nod + pitchK.v * 0.1 + trem, P.yaw + swayY + weave + trem * 0.7, roll, 'YXZ');
  }

  // what the core should add to its base FOV (speed opens it a touch, fear narrows it, a stumble punches it)
  function fovOffset() { return 5 * run01 + 3 * sprint01 - 4 * fearSm - 3 * (P.stumble || 0) - 2 * (P.crouch || 0) - (H.mode ? 4 + 8 * H.peekS.v * (H.spot && H.spot.kind === 'locker' ? 1 : 0.3) : 0); }

  // seamless loops / re-centres: move, keep momentum, and turn the velocity with the new heading
  function teleport(x, z, yaw) {
    if (yaw !== undefined) { const a = yaw - P.yaw, ca = Math.cos(a), sa = Math.sin(a), vx = P.vx, vz = P.vz; P.vx = vx * ca + vz * sa; P.vz = -vx * sa + vz * ca; P.yaw = yaw; }
    P.x = x; P.z = z;
  }
  function snapFloor(world) { const fl = world && world.floorAt ? world.floorAt(P.x, P.z) : 0; fyS.v = fl; fyS.vel = 0; P.fy = fl; stairS.v = stairS.vel = 0; fyInit = true; }
  function reset(world) { H.mode = null; H.spot = null; P.hidden = 0; P.peek = 0; stamina = 1; winded = false; exert = 0; wadeSm = 0; if (overlay) overlay.style.display = 'none'; P.vx = P.vz = 0; bobAmp = 0; run01 = 0; crouchOn = false; crouchS.v = crouchS.vel = 0; leanS.v = leanS.vel = 0; impact.v = impact.vel = 0; pitchK.v = pitchK.vel = 0; rollK.v = rollK.vel = 0; clearInput(); stum = { t: 9, cool: 2, side: 1 }; if (world) snapFloor(world); }

  function dispose() {
    removeEventListener('keydown', onKeyDown); removeEventListener('keyup', onKeyUp); removeEventListener('blur', clearInput);
    document.removeEventListener('visibilitychange', onVis); document.removeEventListener('pointerlockchange', onLock);
    el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp); el.removeEventListener('pointercancel', onUp);
    if (overlay) overlay.remove();
  }

  return {
    state: P, settings: S, update, applyCamera, fovOffset, teleport, snapFloor, reset, stumble, dispose,
    look(dx, dy) { addLook(dx, dy); },                        // radians, e.g. a cutscene nudge
    setCrouch(b) { crouchOn = !!b; }, toggleCrouch() { crouchOn = !crouchOn; return crouchOn; },
    get crouching() { return crouchOn; }, get locked() { return locked; },
    get moving() { return sp > 0.2; }, get hurrying() { return run01 > 0.5; },
    get onStairs() { return onStairs > 0.5; },
    get exertion() { return exert; }, get stamina() { return stamina; }, get winded() { return winded; }, get wade() { return wadeSm; },
    hide: {
      near: hideNear,                                    // (world) -> spot | null: a bed or locker in reach and in front of you
      enter: enterHide,                                  // (spot, world) -> bool
      exit: () => exitHide(false), pull: () => exitHide(true),   // pull: dragged out
      get mode() { return H.mode; }, get spot() { return H.raw && H.mode ? H.raw : null; }, get hidden() { return H.mode === 'hidden'; },
    },
    setStick(elJoy, elKnob) { joyEl = elJoy; knobEl = elKnob; },
    clearInput,
  };
}

export default createMovement;
