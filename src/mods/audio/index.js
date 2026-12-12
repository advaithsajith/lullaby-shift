// Lullaby Shift: audio module (footsteps, breathing, mic, ambience).
// Everything is synthesised with Web Audio. No files, no network.
// Contract: see ../CONTRACT.md (audio/ section). Extras are marked EXTRA.

const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// Zone presets. Values are target gains (0..1 scale, mixed later) and reverb shape.
// rvRoom/rvVast: send level into the small room and the vast "too big" reverb.
// pre: pre-delay into the vast reverb, seconds (bigger = the space sounds larger than it looks).
const ZONES = {
  ward:     { hum: 0.5, buzz: 0.35, room: 0.5, vent: 0.25, water: 0,   drone: 0,   rain: 1.0, rainLp: 3200, frogs: 1,   rvRoom: 0.35, rvVast: 0.08, pre: 0.03, stepSend: 0.25, events: 0.6, kinds: ['door', 'drag', 'knock', 'drip', 'farsteps', 'gecko'] },
  gallery:  { hum: 0.12, buzz: 0.05, room: 0.25, vent: 0,  water: 0,   drone: 0,   rain: 1.4, rainLp: 9000, frogs: 1.3, rvRoom: 0.12, rvVast: 0.05, pre: 0.02, stepSend: 0.1,  events: 0.5, kinds: ['door', 'gecko', 'farsteps', 'branch'] },
  stair:    { hum: 0.3, buzz: 0.15, room: 0.6, vent: 0.5,  water: 0,   drone: 0.15, rain: 0.5, rainLp: 900,  frogs: 0.2, rvRoom: 0.2,  rvVast: 0.4,  pre: 0.09, stepSend: 0.5,  events: 0.8, kinds: ['farsteps', 'door', 'knock', 'pipe', 'drip'] },
  basement: { hum: 0.75, buzz: 0.5, room: 0.8, vent: 0.6,  water: 0.15, drone: 0.35, rain: 0.35, rainLp: 420, frogs: 0,   rvRoom: 0.25, rvVast: 0.45, pre: 0.12, stepSend: 0.55, events: 1.1, kinds: ['pipe', 'drip', 'groan', 'drag', 'farsteps', 'knock'] },
  pool:     { hum: 0.55, buzz: 0.6, room: 0.5, vent: 0.3,  water: 0.8, drone: 0.25, rain: 0.2, rainLp: 380,  frogs: 0,   rvRoom: 0.1,  rvVast: 0.75, pre: 0.16, stepSend: 0.8,  events: 1.0, kinds: ['drip', 'drip', 'slosh', 'pipe', 'farsteps', 'groan'] },
  dream:    { hum: 0.0, buzz: 0.0,  room: 0.4, vent: 0,    water: 0.3, drone: 0.8, rain: 0,   rainLp: 300,  frogs: 0,   rvRoom: 0.05, rvVast: 1.0,  pre: 0.22, stepSend: 0.9,  events: 0.7, kinds: ['groan', 'slosh', 'farsteps', 'drip'] }
};

// How much each surface is heard by the world (feeds noise()).
const SURF_LOUD = { leaves: 0.75, wetleaves: 0.55, tile: 0.7, water: 0.95, carpet: 0.22, grate: 1.0 };

export function createAudio(opts = {}) {
  let ctx = null, started = false, disposed = false, tickId = 0, lastTick = 0;
  let master, comp, sfx, amb, wallF, ambSend, stepBus, eqHp, eqLow, eqPres, pressF, haleBus, shiftLfo, shiftG, rvIn, rvRoom, rvVast, rvPre, rvVastIn, rvVastG, rvRoomG;
  let white, pink, brown, rainLight, rainHeavy;
  const N = {};                     // persistent ambience nodes
  const st = {
    zone: 'ward', night: 1, exertion: 0, fear: 0, rain: null, wrong: 0, follower: null,
    listener: { x: 0, z: 0, yaw: 0 }, holding: false, holdT: 0, gaspBoost: 0,
    nextBreath: 0, nextBeat: 0, nextEvent: 0, nextFrog: 0, frogsMuteUntil: 0, frogsForced: null,
    stepNoise: 0, lastStepT: -9, lastSurface: 'tile', lastSpeed: 0, synthBreathLevel: 0,
    loudT: 0, reactCool: 0, heardCbs: [], breathCbs: [], volume: opts.volume ?? 0.9,
    fearBoost: 0, ringing: 0, trap: 0, trapTarget: 0, chase: false, chaseLevel: null, chaseClose: 0, chaseT: 0, nextPulse: 0, pulseN: 0,
    mismatch: 'none', loops: 0, loopWrong: 0, loopDetune: 0, output: opts.output || 'auto'
  };
  // Hale: a positioned presence with his own breathing, wet steps and dragging cloth
  const H = { on: false, x: 0, z: 0, speed: 0, surface: 'wetleaves', breathing: true, phase: 0, nextBreath: 0, dist: 99, chain: null };
  const mic = { stream: null, src: null, an: null, buf: null, fbuf: null, state: 'off', floor: -60, level: 0, raw: 0,
    flat: 0, kind: 'quiet', on: false, breaths: [], calib: 0, mirror: null };

  // ---------- setup ----------
  function noiseBuffer(sec, kind) {
    const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w;
      else if (kind === 'pink') {
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      } else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    }
    // crossfade the loop seam
    const f = Math.min(2048, n >> 3);
    for (let i = 0; i < f; i++) { const k = i / f; d[n - f + i] = d[n - f + i] * (1 - k) + d[i] * k; }
    return b;
  }
  // Rain on a zinc roof: baked droplet "plinks" (short ringing sinusoids) over a hiss bed.
  function rainBuffer(sec, density, heavy) {
    const sr = ctx.sampleRate, n = Math.floor(sr * sec), b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < n; i++) { lp += 0.12 * ((Math.random() * 2 - 1) - lp); d[i] = lp * (heavy ? 0.5 : 0.18); }
      const drops = Math.floor(density * sec);
      for (let k = 0; k < drops; k++) {
        const at = Math.floor(Math.random() * n), f = heavy ? rnd(900, 4200) : rnd(2200, 6800);
        const len = Math.floor(sr * rnd(0.008, heavy ? 0.03 : 0.06)), amp = rnd(0.05, heavy ? 0.22 : 0.35);
        const w = 2 * Math.PI * f / sr, decay = 5 / len;
        for (let j = 0; j < len; j++) { const idx = (at + j) % n; d[idx] += amp * Math.sin(w * j) * Math.exp(-decay * j) * (j < 8 ? j / 8 : 1); }
      }
    }
    return b;
  }
  function impulse(sec, bloom) {
    const sr = ctx.sampleRate, n = Math.floor(sr * sec), b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, env = bloom ? (1 - Math.exp(-t / bloom)) * Math.exp(-t / (sec * 0.32)) : Math.pow(1 - i / n, 3);
        const k = bloom ? 0.25 + 0.7 * (1 - t / sec) : 0.6;   // darken the tail
        lp += k * ((Math.random() * 2 - 1) - lp); d[i] = lp * env;
      }
    }
    return b;
  }
  function loop(buf, out, rate = 1) {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
    s.loopStart = 0; s.loopEnd = buf.duration; s.connect(out); s.start(0, Math.random() * buf.duration); return s;
  }
  const gain = (v = 0, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const filt = (type, f, q = 0.7, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; };
  const osc = (type, f, to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; if (to) o.connect(to); o.start(); return o; };
  const setAmb = (v, tau) => { ramp(amb.gain, v * (st.speaker ? 0.8 : 1), tau); ramp(ambSend.gain, v, tau); };
  const ramp = (param, v, tau = 0.5) => { if (!ctx) return; param.cancelScheduledValues(ctx.currentTime); param.setTargetAtTime(v, ctx.currentTime, tau); };
  const panner = (p, to) => {
    if (ctx.createStereoPanner) { const s = ctx.createStereoPanner(); s.pan.value = clamp(p, -1, 1); if (to) s.connect(to); return s; }
    return gain(1, to);
  };

  function build() {
    master = gain(st.volume);
    // output EQ: flat for headphones; for phone speakers cut the lows they can't play (they only eat headroom)
    // and lift the 2-4 kHz band where footsteps, breath and cloth live
    eqHp = filt('highpass', 20, 0.7); eqLow = ctx.createBiquadFilter(); eqLow.type = 'lowshelf'; eqLow.frequency.value = 220;
    eqPres = ctx.createBiquadFilter(); eqPres.type = 'peaking'; eqPres.frequency.value = 2800; eqPres.Q.value = 0.8;
    pressF = filt('lowpass', 20000, 0.5);                 // ear-pressure dips when a loop is crossed
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.25;
    master.connect(eqHp); eqHp.connect(eqLow); eqLow.connect(eqPres); eqPres.connect(pressF); pressF.connect(comp);
    comp.connect(opts.destination || ctx.destination);
    sfx = gain(1, master); wallF = filt('lowpass', 20000, 0.5, master); amb = gain(1, wallF); stepBus = gain(1, sfx);
    // reverbs: a small room, and a vast space with a slow bloom behind a variable pre-delay
    rvIn = gain(1);
    rvRoom = ctx.createConvolver(); rvRoom.buffer = impulse(1.3, 0);
    rvVast = ctx.createConvolver(); rvVast.buffer = impulse(5.5, 0.45);
    rvRoomG = gain(0.35, master); rvVastG = gain(0.1, master);
    rvPre = ctx.createDelay(1); rvPre.delayTime.value = 0.03;
    rvVastIn = filt('lowpass', 5200, 0.5);
    rvIn.connect(rvRoom); rvRoom.connect(rvRoomG);
    ambSend = gain(1, rvIn);                   // ambience reverb sends: muted together with amb
    rvIn.connect(rvPre); rvPre.connect(rvVastIn);
    // 'shifting' rooms: the pre-delay wanders, so the room seems to change size while you stand in it
    shiftLfo = osc('sine', 0.045); shiftG = gain(0); shiftLfo.connect(shiftG); shiftG.connect(rvPre.delayTime); rvVastIn.connect(rvVast); rvVast.connect(rvVastG);

    white = noiseBuffer(3, 'white'); pink = noiseBuffer(4, 'pink'); brown = noiseBuffer(5, 'brown');
    rainLight = rainBuffer(7, 70, false); rainHeavy = rainBuffer(5, 900, true);

    // fluorescent hum: mains fundamental + harmonic body, and a thin high buzz that flickers
    N.hum = gain(0, amb); N.humF = filt('bandpass', 170, 0.9, N.hum);
    N.humO = [osc('sawtooth', 50, N.humF), osc('sawtooth', 100.2, N.humF)];
    N.buzz = gain(0, amb); N.buzzF = filt('highpass', 2400, 0.7, N.buzz); N.buzzK = gain(1, N.buzzF);
    N.buzzO = osc('sawtooth', 100, N.buzzK);
    N.humSend = gain(0.15, ambSend); N.hum.connect(N.humSend);
    // room tone: brown noise, breathing slowly
    N.room = gain(0, amb); N.roomBreath = gain(1, N.room); N.roomF = filt('lowpass', 240, 0.6, N.roomBreath);
    loop(brown, N.roomF);
    N.roomLfo = osc('sine', 0.06); N.roomLfoG = gain(0.3); N.roomLfo.connect(N.roomLfoG); N.roomLfoG.connect(N.roomBreath.gain);
    // ventilation
    N.vent = gain(0, amb); N.ventF = filt('bandpass', 480, 0.6, N.vent); loop(pink, N.ventF, 0.8);
    N.ventLfo = osc('sine', 0.11); N.ventLfoG = gain(120); N.ventLfo.connect(N.ventLfoG); N.ventLfoG.connect(N.ventF.frequency);
    // water lapping (pool)
    N.water = gain(0, amb); N.waterF = filt('bandpass', 330, 1.4, N.water); loop(pink, N.waterF, 0.6);
    N.waterLfo = osc('sine', 0.27); N.waterLfoG = gain(140); N.waterLfo.connect(N.waterLfoG); N.waterLfoG.connect(N.waterF.frequency);
    N.waterSend = gain(0.5, ambSend); N.water.connect(N.waterSend);
    // drone (dream, deep basement): beating low saws
    N.drone = gain(0, amb); N.droneF = filt('lowpass', 150, 0.8, N.drone);
    N.droneO = [osc('sawtooth', 41.2, N.droneF), osc('sawtooth', 41.7, N.droneF), osc('sawtooth', 61.9, N.droneF)];
    N.droneSend = gain(0.6, ambSend); N.drone.connect(N.droneSend);
    // rain on zinc, two layers, one filter that is opened outdoors and shut deep underground
    N.rainF = filt('lowpass', 3200, 0.5, amb); N.rainL = gain(0, N.rainF); N.rainH = gain(0, N.rainF);
    loop(rainLight, N.rainL); loop(rainHeavy, N.rainH);
    // heartbeat bus
    N.heart = gain(0.9, sfx); N.heartF = filt('lowpass', 420, 0.7, N.heart);
    // breath bus
    N.breath = gain(1, sfx); N.breathSend = gain(0.12, rvIn); N.breath.connect(N.breathSend);
    haleBuild();
    terrorBuild();
    applyOutput();
    applyZone(true);
  }

  // ---------- one-shot voices ----------
  // burst: a piece of noise through a filter with an envelope. out defaults to sfx with optional pan/send.
  function burst(t, o) {
    const dur = o.dur || 0.1, buf = o.buf || white;
    const s = ctx.createBufferSource(); s.buffer = buf; if (o.rate) s.playbackRate.value = o.rate;
    const f = filt(o.type || 'bandpass', o.f || 1000, o.q ?? 0.8);
    if (o.f2) { f.frequency.setValueAtTime(o.f, t); f.frequency.exponentialRampToValueAtTime(o.f2, t + dur); }
    const e = gain(0); const a = o.a ?? 0.002, g = o.g ?? 0.2;
    e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(g, t + a);
    e.gain.setTargetAtTime(0, t + a, Math.max(0.004, (dur - a) / 4));
    s.connect(f); f.connect(e);
    route(e, o);
    s.start(t, Math.random() * Math.max(0, buf.duration - dur - 0.2), dur + 0.15);
    s.onended = () => { try { e.disconnect(); } catch (_) { /* gone */ } };
  }
  function tone(t, o) {
    const dur = o.dur || 0.2, v = ctx.createOscillator(); v.type = o.type || 'sine';
    v.frequency.setValueAtTime(o.f, t); if (o.f2) v.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
    if (o.detune) v.detune.value = o.detune;
    const e = gain(0), a = o.a ?? 0.003, g = o.g ?? 0.1;
    e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(g, t + a);
    e.gain.setTargetAtTime(0, t + a, Math.max(0.004, (dur - a) / 4));
    v.connect(e); route(e, o); v.start(t); v.stop(t + dur + 0.1);
    v.onended = () => { try { e.disconnect(); } catch (_) { /* gone */ } };
  }
  function route(node, o) {
    if (o.out) { node.connect(o.out); return; }
    const p = panner(o.pan || 0, o.bus || sfx); node.connect(p);
    if (o.send) { const r = gain(o.send, rvIn); node.connect(r); }
  }
  // A spatial voice: everything connected to the returned node is placed at (pan, dist) with distance
  // lowpass and reverb. Used by playAt and the distant-event generator.
  function voice(pan, dist, extraSend = 0, behind = false) {
    const g = gain(clamp(1 / (1 + dist * 0.18), 0.02, 1));
    const lp = filt('lowpass', clamp(14000 / (1 + dist * 0.35), 500, 14000) * (behind ? 0.45 : 1), 0.5);
    g.connect(lp); const p = panner(pan, amb); lp.connect(p);
    const s = gain(clamp(0.15 + dist * 0.03 + extraSend, 0, 1.2), ambSend); lp.connect(s);
    setTimeout(() => { try { g.disconnect(); lp.disconnect(); p.disconnect(); s.disconnect(); } catch (_) { /* gone */ } }, 9000);
    return g;
  }
  function spatial(x, z) {
    const L = st.listener, dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz) || 0.001;
    const rx = Math.cos(L.yaw), rz = -Math.sin(L.yaw), fx = -Math.sin(L.yaw), fz = -Math.cos(L.yaw);
    const pan = (dx * rx + dz * rz) / d, front = (dx * fx + dz * fz) / d;
    return { pan: pan * 0.9, dist: d, behind: front < -0.2 };
  }
  function at(x, z, extraSend) {
    const s = spatial(x, z), v = voice(s.pan, s.dist, extraSend, s.behind);
    return { v, out: v };
  }
  function randomFar(minD = 14, maxD = 40, behindBias = 0) {
    const L = st.listener, ang = L.yaw + (Math.random() < behindBias ? Math.PI + rnd(-0.8, 0.8) : rnd(-Math.PI, Math.PI)), d = rnd(minD, maxD);
    return { x: L.x - Math.sin(ang) * d, z: L.z - Math.cos(ang) * d };
  }

  // ---------- footsteps ----------
  const SURF = {
    tile(t, g, pan, s, gap, send) {
      burst(t, { type: 'bandpass', f: rnd(1800, 2600), q: 1.3, dur: 0.035, g: g * 0.55, pan, send, bus: stepBus });
      tone(t, { f: 140, f2: 70, dur: 0.07, g: g * 0.35, pan, bus: stepBus });
      burst(t + gap, { type: 'bandpass', f: rnd(2600, 3400), q: 1.6, dur: 0.03, g: g * 0.3, pan, send, bus: stepBus });
      // damp tiles: a thin splat, and sometimes a rubber-sole squeak
      burst(t + 0.005, { type: 'highpass', f: 3500, q: 0.5, dur: 0.05, g: g * 0.12, pan, bus: stepBus });
      if (Math.random() < 0.08 + s * 0.12) { const f = rnd(1500, 2300); tone(t + gap * 0.6, { type: 'triangle', f, f2: f * rnd(1.15, 1.4), dur: rnd(0.05, 0.1), g: g * 0.05, pan, send, bus: stepBus }); }
    },
    grate(t, g, pan, s, gap, send) {
      const base = rnd(0.95, 1.05);
      [[620, 0.3], [1340, 0.22], [2270, 0.18], [3390, 0.1]].forEach(([f, a]) => tone(t, { f: f * base, dur: rnd(0.18, 0.35), g: g * a * 0.5, pan, send, bus: stepBus }));
      burst(t, { type: 'bandpass', f: 1500, q: 0.8, dur: 0.04, g: g * 0.5, pan, send, bus: stepBus });
      for (let i = 0; i < 3; i++) burst(t + 0.03 + i * rnd(0.025, 0.045), { type: 'bandpass', f: rnd(900, 2200), q: 3, dur: 0.02, g: g * 0.2, pan, bus: stepBus });
      tone(t + gap, { f: 760 * base, dur: 0.12, g: g * 0.12, pan, send, bus: stepBus });
    },
    carpet(t, g, pan, s, gap) {
      burst(t, { buf: pink, type: 'lowpass', f: 380, q: 0.6, dur: 0.09, a: 0.008, g: g * 0.7, pan, bus: stepBus });
      burst(t + gap * 0.8, { buf: pink, type: 'bandpass', f: 900, q: 0.5, dur: 0.12, a: 0.02, g: g * 0.18, pan, bus: stepBus });
    },
    leaves(t, g, pan, s, gap, send, wet = 0) {
      // crackle grains spread over the roll of the foot; wet leaves crackle less and lower, and squelch
      const grains = Math.round(lerp(12, 4, wet) * (0.6 + s * 0.6)), span = lerp(0.2, 0.14, s);
      for (let i = 0; i < grains; i++) {
        const k = Math.pow(Math.random(), 1.6);
        burst(t + k * span, { type: 'bandpass', f: rnd(lerp(1800, 900, wet), lerp(6200, 2800, wet)), q: rnd(2, 5), dur: rnd(0.006, 0.02), g: g * rnd(0.15, 0.45) * (1 - k * 0.6), pan: pan + rnd(-0.1, 0.1), bus: stepBus });
      }
      burst(t, { buf: pink, type: 'lowpass', f: 300, q: 0.7, dur: 0.08, a: 0.006, g: g * 0.5, pan, bus: stepBus });
      if (wet > 0) {
        burst(t + 0.01, { buf: pink, type: 'bandpass', f: 1100, f2: 260, q: 2.2, dur: 0.17, a: 0.02, g: g * 0.55 * wet, pan, send: send * 0.5, bus: stepBus });
        if (Math.random() < 0.5 * wet) tone(t + gap + 0.03, { f: rnd(260, 400), f2: rnd(90, 140), dur: 0.06, g: g * 0.06 * wet, pan, bus: stepBus });  // suction as the sole lifts
        if (Math.random() < 0.35 * wet) for (let i = 0; i < 2; i++) tone(t + rnd(0.12, 0.3), { f: rnd(1400, 2400), f2: rnd(2500, 3200), dur: 0.03, g: g * 0.05, pan: pan + rnd(-0.3, 0.3), bus: stepBus });
      }
    },
    water(t, g, pan, s, gap, send) {
      // wading: a slosh that swells as the shin pushes through, and a few bubbles
      const d = lerp(0.5, 0.32, s);
      burst(t, { buf: pink, type: 'bandpass', f: 260, f2: 1000, q: 1.1, dur: d * 0.45, a: 0.06, g: g * 0.9, pan, send, bus: stepBus });
      burst(t + d * 0.35, { buf: pink, type: 'bandpass', f: 1000, f2: 320, q: 1.0, dur: d * 0.65, a: 0.03, g: g * 0.75, pan, send, bus: stepBus });
      burst(t + d * 0.2, { type: 'bandpass', f: 2600, q: 0.7, dur: 0.2, a: 0.04, g: g * 0.06, pan, bus: stepBus });
      for (let i = 0, n = 2 + (Math.random() * 3 | 0); i < n; i++) { const f = rnd(380, 700); tone(t + rnd(0.05, d), { f, f2: f * rnd(1.5, 2.1), dur: rnd(0.02, 0.045), g: g * 0.06, pan: pan + rnd(-0.25, 0.25), send, bus: stepBus }); }
    }
  };
  SURF.wetleaves = (t, g, pan, s, gap, send) => SURF.leaves(t, g, pan, s, gap, send, 1);

  function playStep(t, surface, s, pan, g, send, out) {
    const fn = SURF[surface] || SURF.tile, gap = lerp(0.1, 0.045, s);
    if (!out) { fn(t, g, pan, s, gap, send); return; }
    // routed through a spatial voice (distant footsteps): temporarily swap the step bus
    const keep = stepBus; stepBus = out; fn(t, g, 0, s, gap, 0); stepBus = keep;
  }
  function dress(t, s, pan) {
    // fabric swish on each stride; heavier and lower as exertion soaks the dress
    const wet = clamp(st.exertion * 0.8 + st.fear * 0.2);
    const g = 0.05 * Math.pow(s, 1.2) * (0.6 + 0.4 * Math.random());
    if (g < 0.003) return;
    burst(t + 0.02, { type: 'bandpass', f: lerp(3400, 1600, wet), q: 0.7, dur: lerp(0.22, 0.3, wet), a: 0.06, g, pan: -pan * 0.5, bus: stepBus });
    if (s > 0.6) burst(t + 0.16, { type: 'bandpass', f: lerp(2800, 1300, wet), q: 0.8, dur: 0.18, a: 0.05, g: g * 0.6, pan: pan * 0.5, bus: stepBus });
  }

  // ---------- breathing (synthetic) ----------
  const effFear = () => clamp(Math.max(st.fear, st.fearBoost, st.trap * 0.85, st.chase ? 0.4 + st.chaseClose * 0.6 : 0));
  function scheduleBreath(t) {
    const ex = clamp(st.exertion + st.gaspBoost), fe = effFear(), tr = st.trap;
    const rate = 11 + 27 * ex + 13 * fe + 9 * tr, period = 60 / rate;
    const mouth = clamp(ex * 1.2 + fe * 0.5);                // nose at rest, mouth when winded or scared
    const lvl = (0.06 + 0.1 * ex + 0.05 * fe + 0.08 * st.gaspBoost) * (opts.breathVolume ?? 1);
    st.synthBreathLevel = clamp(0.12 + ex * 0.7 + fe * 0.2 + st.gaspBoost);
    // trapped: the throat tightens. Short, narrow, higher inhales; the exhale never quite finishes
    const inh = period * lerp(0.42, 0.36, ex) * (1 - tr * 0.3), exh = period * lerp(0.48, 0.55, ex) * (1 - tr * 0.35);
    const out = N.breath, tf = 1 + tr * 0.35, tq = 1 + tr * 1.5;
    // inhale: shaky (broken into catches) when afraid
    const catches = fe > 0.45 ? 2 + Math.round(fe * 3) : 1;
    for (let i = 0; i < catches; i++) {
      const ct = t + (inh / catches) * i * rnd(0.9, 1.05), cd = inh / catches * 0.95;
      burst(ct, { buf: pink, type: 'bandpass', f: lerp(2600, 1600, mouth) * tf, f2: lerp(3000, 2100, mouth) * tf, q: lerp(2.2, 1.1, mouth) * tq, dur: cd, a: cd * 0.6, g: lvl * (catches > 1 ? rnd(0.7, 1.1) : 1), out });
    }
    // exhale
    const et = t + inh + period * 0.03;
    burst(et, { buf: pink, type: 'bandpass', f: lerp(1900, 1100, mouth), f2: lerp(1300, 600, mouth), q: lerp(1.8, 0.8, mouth), dur: exh, a: exh * 0.18, g: lvl * lerp(0.8, 1.2, mouth), out });
    if (fe > 0.72 || ex > 0.85) {                             // a voiced edge on the exhale: barely there
      const f = rnd(190, 230);
      tone(et + 0.03, { type: 'triangle', f, f2: f * 0.86, dur: exh * 0.7, a: 0.08, g: 0.006 * (fe + ex), out });
    }
    // the room answers your breath, a little late, when things are wrong
    if (st.wrong > 0.35 && N.roomBreath) {
      const g = N.roomBreath.gain, w = st.wrong;
      g.setTargetAtTime(1 + 1.6 * w, t + inh + 0.6, 0.25); g.setTargetAtTime(1, t + inh + 1.4, 0.6);
    }
    st.breathCbs.forEach(fn => { try { fn({ synthetic: true, rate }); } catch (_) { /* host */ } });
    return period * rnd(0.93, 1.08);
  }
  function gasp(t) {
    burst(t, { buf: pink, type: 'bandpass', f: 1700, f2: 2400, q: 1.0, dur: 0.55, a: 0.25, g: 0.13, out: N.breath });
    burst(t + 0.6, { buf: pink, type: 'bandpass', f: 1200, f2: 600, q: 0.8, dur: 0.7, a: 0.1, g: 0.1, out: N.breath });
  }
  function heartbeat(t) {
    const fe = effFear(), ex = st.exertion, bpm = 62 + 62 * fe + 46 * ex;
    const g = 0.55 * sstep(0.3, 1, fe) + 0.25 * sstep(0.6, 1, ex);
    if (g > 0.01) {
      [[0, 1], [0.2 - fe * 0.05, 0.65]].forEach(([d, k]) => {
        tone(t + d, { f: 62, f2: 40, dur: 0.15, a: 0.008, g: g * k, out: N.heartF });
        tone(t + d, { f: 124, f2: 82, dur: 0.08, a: 0.004, g: g * k * 0.35, out: N.heartF });  // so phone speakers can feel it
        burst(t + d, { buf: pink, type: 'lowpass', f: 300, q: 0.7, dur: 0.05, g: g * k * 0.3, out: N.heartF });
      });
    }
    return 60 / bpm;
  }

  // ---------- distant events ----------
  const EVENTS = {
    door(x, z) {
      const { out } = at(x, z, 0.4), t = ctx.currentTime + 0.02;
      burst(t, { buf: pink, type: 'bandpass', f: 600, f2: 900, q: 6, dur: rnd(0.5, 1.1), a: 0.3, g: 0.12, out });            // hinge
      tone(t + 0.9, { f: 80, f2: 48, dur: 0.4, g: 0.6, out }); burst(t + 0.9, { type: 'lowpass', f: 400, dur: 0.25, g: 0.5, out }); // shut
      burst(t + 1.0, { type: 'bandpass', f: 2800, q: 4, dur: 0.03, g: 0.25, out });                                             // latch
    },
    knock(x, z, n) {
      const { out } = at(x, z, 0.3), t = ctx.currentTime + 0.02, k = n || 2 + (Math.random() * 3 | 0), gap = rnd(0.45, 0.9);
      for (let i = 0; i < k; i++) { tone(t + i * gap, { f: 110, f2: 70, dur: 0.18, g: 0.7, out }); burst(t + i * gap, { type: 'bandpass', f: 700, q: 1.5, dur: 0.05, g: 0.35, out }); }
    },
    drag(x, z) {
      const { out } = at(x, z, 0.2), t = ctx.currentTime + 0.02, d = rnd(1.2, 2.6);
      burst(t, { buf: brown, type: 'bandpass', f: 260, f2: 180, q: 1.5, dur: d, a: 0.25, g: 0.5, out });
      for (let i = 0; i < 8; i++) burst(t + rnd(0, d), { type: 'bandpass', f: rnd(500, 1400), q: 4, dur: rnd(0.03, 0.1), g: 0.12, out });
    },
    pipe(x, z) {
      const { out } = at(x, z, 0.6), t = ctx.currentTime + 0.02, f = rnd(300, 520), k = 3 + (Math.random() * 4 | 0);
      for (let i = 0; i < k; i++) { const tt = t + i * rnd(0.12, 0.3) + i * i * 0.02; tone(tt, { f, dur: 0.5, g: 0.3 * Math.pow(0.8, i), out }); tone(tt, { f: f * 2.71, dur: 0.25, g: 0.08 * Math.pow(0.8, i), out }); }
    },
    drip(x, z) {
      const { out } = at(x, z, 0.9), t = ctx.currentTime + 0.02, f = rnd(1300, 2100);
      tone(t, { f, f2: f * 1.5, dur: 0.06, g: 0.35, out });
    },
    groan(x, z) {
      const { out } = at(x, z, 0.8), t = ctx.currentTime + 0.02, d = rnd(2, 4), f = rnd(60, 95);
      const b = filt('bandpass', f * 4, 6, out);
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * rnd(0.75, 1.25), t + d);
      const e = gain(0); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.5, t + d * 0.4); e.gain.linearRampToValueAtTime(0, t + d);
      o.connect(e); e.connect(b); o.start(t); o.stop(t + d + 0.1);
    },
    slosh(x, z) {
      const { out } = at(x, z, 0.8), t = ctx.currentTime + 0.02;
      burst(t, { buf: pink, type: 'bandpass', f: 280, f2: 900, q: 1.2, dur: 0.6, a: 0.2, g: 0.5, out });
      burst(t + 0.5, { buf: pink, type: 'bandpass', f: 900, f2: 300, q: 1.2, dur: 0.9, a: 0.05, g: 0.35, out });
    },
    farsteps(x, z) {
      // somebody else's footsteps, on the surface you last walked on
      const { out } = at(x, z, 0.5), n = 3 + (Math.random() * 5 | 0), per = rnd(0.48, 0.7), t = ctx.currentTime + 0.02;
      for (let i = 0; i < n; i++) playStep(t + i * per, st.lastSurface, 0.4, 0, 0.6, 0, out);
    },
    gecko(x, z) {
      const { out } = at(x, z, 0.1), t = ctx.currentTime + 0.02;
      for (let i = 0; i < 6; i++) burst(t + i * 0.085, { type: 'bandpass', f: 3300, q: 7, dur: 0.025, g: 0.4 * (1 - i * 0.1), out });
    },
    branch(x, z) {
      const { out } = at(x, z, 0.1), t = ctx.currentTime + 0.02;
      for (let i = 0; i < 5; i++) burst(t + rnd(0, 0.25), { type: 'bandpass', f: rnd(1500, 4000), q: 3, dur: 0.02, g: 0.4, out });
      burst(t, { buf: pink, type: 'lowpass', f: 400, dur: 0.1, g: 0.3, out });
    },
    frog(x, z) {
      // whistling frog: two short rising whistles
      const { out } = at(x, z, 0.1), t = ctx.currentTime + 0.02, f = rnd(2400, 2900);
      tone(t, { f, f2: f * 1.08, dur: 0.07, g: 0.25, out }); tone(t + 0.1, { f: f * 1.15, f2: f * 1.22, dur: 0.1, g: 0.3, out });
    },
    bell(x, z) {
      // the ward call bell: two struck notes (E5 then G5) with inharmonic partials
      const { out } = at(x, z, 0.3), t = ctx.currentTime + 0.02;
      [[659.25, 0], [783.99, 0.42]].forEach(([f, d]) => {
        tone(t + d, { f, dur: 1.4, g: 0.25, out }); tone(t + d, { f: f * 2.76, dur: 0.6, g: 0.05, out }); tone(t + d, { f: f * 0.5, dur: 1.0, g: 0.06, out });
      });
    }
  };
  function distantEvent(kind, behindBias = 0.3) {
    const p = randomFar(kind === 'drip' ? 5 : 14, kind === 'drip' ? 18 : 42, behindBias);
    (EVENTS[kind] || EVENTS.drip)(p.x, p.z);
  }

  // ---------- zones ----------
  function dread() { return clamp((st.night - 1) / 4); }
  function rainLevel() {
    const base = st.rain != null ? st.rain : [0.35, 0.5, 0.65, 0.85, 1][clamp(st.night, 1, 5) - 1];
    return clamp(base + (st.rainGust || 0));             // EXTRA: gusts after a close lightning strike (atmos.js)
  }
  function applyZone(now) {
    if (!ctx || !N.hum) return;
    const z = ZONES[st.zone] || ZONES.ward, d = dread(), tau = now ? 0.01 : 1.2, rain = rainLevel();
    st.wrong = clamp((st.wrongOverride ?? 0) + st.loopWrong + d * (z.rvVast > 0.4 ? 0.7 : 0.3) + (st.zone === 'dream' ? 0.4 : 0));
    const mm = st.mismatch, dead = mm === 'dead', huge = mm === 'huge';
    ramp(N.hum.gain, z.hum * 0.05 * (dead ? 1.4 : 1), tau); ramp(N.buzz.gain, z.buzz * 0.006 * (dead ? 2 : 1), tau);
    ramp(N.room.gain, z.room * 0.16 * (dead ? 0.15 : huge ? 1.3 : 1), tau); ramp(N.vent.gain, z.vent * 0.05 * (dead ? 0 : 1), tau);
    ramp(N.roomF.frequency, 240 * (huge ? 0.6 : 1) * (1 + ((st.loops * 7919) % 13 - 6) * 0.04), tau);
    ramp(N.water.gain, z.water * 0.12, tau); ramp(N.drone.gain, z.drone * 0.05 * (0.6 + d * 0.6), tau);
    ramp(N.rainL.gain, z.rain * 0.22 * clamp(1.4 - rain), tau); ramp(N.rainH.gain, z.rain * 0.16 * rain * rain, tau);
    ramp(N.rainF.frequency, z.rainLp, tau);
    // a room's echo that doesn't match its size: 'huge' = a cupboard that rings like a cathedral,
    // 'dead' = a long hall with no echo at all, 'shifting' = the size keeps changing
    ramp(rvRoomG.gain, z.rvRoom * 1.4 * (dead ? 0.03 : huge ? 0.4 : 1), tau);
    ramp(rvVastG.gain, (huge ? Math.max(0.6, z.rvVast) * 0.9 : z.rvVast * (0.9 + st.wrong * 0.6)) * (dead ? 0.02 : 1), tau);
    ramp(rvPre.delayTime, clamp(z.pre + st.wrong * 0.18 + (huge ? 0.2 : 0) + (mm === 'shifting' ? 0.15 : 0), 0, 0.7), tau);
    ramp(shiftG.gain, mm === 'shifting' ? 0.13 : 0, tau);
    if (N.breathSend) ramp(N.breathSend.gain, dead ? 0 : huge ? 0.35 : 0.12, tau);
    // the hum goes out of tune as the nights go on, and shifts a little more with every loop
    const det = d * 22 + st.wrong * 18 + st.loopDetune;
    N.humO.forEach((o, i) => ramp(o.detune, i ? det : -det * 0.5, 3));
    N.droneO.forEach((o, i) => ramp(o.detune, (i - 1) * (6 + d * 30), 3));
    ramp(N.roomLfo.frequency, 0.05 + st.wrong * 0.1, 2);
  }

  // ---------- Hale ----------
  function haleBuild() {
    const c = {};
    c.in = gain(1); c.dist = gain(0); c.lp = filt('lowpass', 8000, 0.5); c.pan = panner(0);
    haleBus = gain(opts.haleVolume ?? 1, master);        // not on the ambience bus: 'silence' leaves only him
    c.in.connect(c.dist); c.dist.connect(c.lp); c.lp.connect(c.pan); c.pan.connect(haleBus);
    c.send = gain(0, rvIn); c.lp.connect(c.send);
    // wet cloth dragging on the floor while he moves
    c.drag = gain(0, c.in); c.dragF = filt('bandpass', 620, 0.9, c.drag); loop(pink, c.dragF, 0.7);
    c.dragLfo = osc('sine', 0.7); c.dragLfoG = gain(160); c.dragLfo.connect(c.dragLfoG); c.dragLfoG.connect(c.dragF.frequency);
    H.chain = c;
  }
  function haleBreath(t) {
    // heavy, slow, wet: a gurgle on the inhale and a low rattle under the exhale
    const out = H.chain.in, mv = H.speed, period = lerp(3.6, 2.3, mv) * rnd(0.9, 1.1), inh = period * 0.35;
    burst(t, { buf: pink, type: 'bandpass', f: 650, f2: 1050, q: 1.6, dur: inh, a: inh * 0.7, g: 0.5, out });
    for (let i = 0, n = 4 + (Math.random() * 6 | 0); i < n; i++) { const f = rnd(180, 480); tone(t + rnd(0.1, inh), { f, f2: f * rnd(1.3, 1.9), dur: rnd(0.015, 0.04), g: 0.12, out }); }
    const et = t + inh + 0.12, exh = period * 0.5;
    burst(et, { buf: brown, type: 'bandpass', f: 520, f2: 260, q: 1.2, dur: exh, a: 0.12, g: 0.9, out });
    tone(et, { type: 'sawtooth', f: rnd(62, 74), f2: rnd(52, 58), dur: exh * 0.8, a: 0.15, g: 0.035, out });
    return period;
  }
  function haleStep(t) {
    const out = H.chain.in, s = H.speed;
    playStep(t, H.surface, lerp(0.3, 0.8, s), 0, 0.9, 0, out);
    burst(t + 0.01, { buf: pink, type: 'lowpass', f: 900, q: 0.8, dur: 0.09, a: 0.004, g: 0.55, out });   // bare wet sole slapping down
    for (let i = 0, n = 1 + (Math.random() * 3 | 0); i < n; i++) { const f = rnd(1200, 2000); tone(t + rnd(0.15, 0.5), { f, f2: f * 1.5, dur: 0.05, g: 0.1, out }); } // dripping
    const dg = H.chain.drag.gain; dg.setTargetAtTime(0.45 * (0.5 + s), t + 0.05, 0.08); dg.setTargetAtTime(0.18 * (0.4 + s), t + 0.3, 0.2);
  }
  function haleTick(dt, now) {
    const c = H.chain; if (!c) return;
    if (!H.on) { ramp(c.dist.gain, 0, 0.3); ramp(c.drag.gain, 0, 0.3); H.dist = 99; return; }
    const sp = spatial(H.x, H.z); H.dist = sp.dist;
    // closer than you think: gain rises steeply inside 3 m
    const g = clamp(1.1 / (1 + sp.dist * 0.28) + (sp.dist < 3 ? (3 - sp.dist) * 0.12 : 0), 0, 1.4);
    ramp(c.dist.gain, g, 0.06);
    ramp(c.lp.frequency, clamp(11000 / (1 + sp.dist * 0.22), 600, 11000) * (sp.behind ? 0.4 : 1), 0.08);
    if (c.pan.pan) ramp(c.pan.pan, sp.pan * (sp.dist < 1 ? sp.dist : 1), 0.06);
    ramp(c.send.gain, clamp(0.12 + sp.dist * 0.035, 0, 1), 0.2);
    if (H.speed > 0.05) {
      H.phase += dt * (0.9 + 1.3 * H.speed);
      if (H.phase >= 1) { H.phase -= 1; haleStep(now + 0.02); }
    } else { H.phase = 0.6; ramp(c.drag.gain, 0, 0.4); }
    if (H.breathing && sp.dist < 30 && now >= H.nextBreath - 0.1) H.nextBreath = Math.max(now, H.nextBreath) + haleBreath(Math.max(now + 0.02, H.nextBreath));
    // canon: the whistling frogs fall silent when he is in the same stretch
    if (sp.dist < 14) st.frogsMuteUntil = Math.max(st.frogsMuteUntil, now + 4);
  }

  // ---------- mic ----------
  function micInFrameBlocked() {
    try { const fp = document.permissionsPolicy || document.featurePolicy; if (fp && fp.allowsFeature && !fp.allowsFeature('microphone')) return true; } catch (_) { /* old browser */ }
    return false;
  }
  async function micRequest() {
    if (mic.state === 'granted') return 'granted';
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.isSecureContext) { mic.state = 'unavailable'; return 'unavailable'; }
    if (micInFrameBlocked()) { mic.state = 'unavailable'; return 'unavailable'; }
    const t0 = performance.now();
    try {
      // noise suppression would strip out breathing, so it is off; echo cancellation keeps the game's own sound out
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
      if (disposed) { stream.getTracks().forEach(t => t.stop()); return 'unavailable'; }
      if (!ctx) init();
      mic.stream = stream; mic.src = ctx.createMediaStreamSource(stream);
      const hp = filt('highpass', 110, 0.7); const lp = filt('lowpass', 5000, 0.7);
      mic.an = ctx.createAnalyser(); mic.an.fftSize = 2048; mic.an.smoothingTimeConstant = 0.3;
      mic.src.connect(hp); hp.connect(lp); lp.connect(mic.an);
      mic.buf = new Float32Array(mic.an.fftSize); mic.fbuf = new Float32Array(mic.an.frequencyBinCount);
      mic.floor = -55; mic.calib = 1.5; mic.on = true; mic.state = 'granted';
      if (opts.mirror) enableMirror(lp);
      stream.getTracks().forEach(tr => { tr.onended = () => micStop(); });
      return 'granted';
    } catch (e) {
      const name = e && e.name;
      // A sandboxed frame refuses at once, with no prompt; a person saying no takes longer.
      if (name === 'NotAllowedError' && (performance.now() - t0 < 120 || window.top !== window.self)) { mic.state = 'unavailable'; return 'unavailable'; }
      mic.state = name === 'NotAllowedError' ? 'denied' : 'unavailable';
      return mic.state;
    }
  }
  function enableMirror(node) {
    // EXTRA (opts.mirror): your own breathing, late and far away behind you. Headphones only.
    const d = ctx.createDelay(4); d.delayTime.value = 2.6;
    const lp = filt('lowpass', 1400, 0.6), g = gain(0.35), p = panner(-0.6, amb), s = gain(0.6, rvIn);
    node.connect(d); d.connect(lp); lp.connect(g); g.connect(p); g.connect(s);
    mic.mirror = [d, lp, g, p, s];
  }
  function micStop() {
    if (mic.stream) mic.stream.getTracks().forEach(t => { t.onended = null; t.stop(); });
    try { mic.src && mic.src.disconnect(); } catch (_) { /* gone */ }
    if (mic.mirror) mic.mirror.forEach(n => { try { n.disconnect(); } catch (_) { /* gone */ } });
    mic.stream = mic.src = mic.an = mic.mirror = null; mic.on = false; mic.level = 0; mic.kind = 'quiet';
    if (mic.state === 'granted') mic.state = 'off';
  }
  function micAnalyse(dt, now) {
    if (!mic.on || !mic.an) return;
    mic.an.getFloatTimeDomainData(mic.buf);
    let sum = 0; for (let i = 0; i < mic.buf.length; i++) sum += mic.buf[i] * mic.buf[i];
    const db = 10 * Math.log10(sum / mic.buf.length + 1e-12);
    // noise floor: follows quiet moments fast, creeps up slowly
    if (mic.calib > 0) { mic.calib -= dt; mic.floor = Math.max(-78, Math.min(mic.floor, db) * 0.7 + db * 0.3); }
    else if (db < mic.floor) mic.floor = Math.max(-78, mic.floor + (db - mic.floor) * Math.min(1, dt * 4));
    else mic.floor += Math.min(db - mic.floor, 0.4 * dt);
    const raw = clamp((db - mic.floor - 4) / 28);
    mic.level += (raw - mic.level) * Math.min(1, dt * (raw > mic.level ? 10 : 2.2));
    mic.raw = raw;
    // spectral flatness over 200 Hz-4 kHz: breath is noisy (flat), a voice is tonal
    mic.an.getFloatFrequencyData(mic.fbuf);
    const hz = ctx.sampleRate / mic.an.fftSize, a = Math.floor(200 / hz), b = Math.floor(4000 / hz);
    let lg = 0, ar = 0, n = 0;
    for (let i = a; i < b; i++) { const p = Math.pow(10, mic.fbuf[i] / 10) + 1e-12; lg += Math.log(p); ar += p; n++; }
    const flat = Math.exp(lg / n) / (ar / n);
    mic.flat += (flat - mic.flat) * Math.min(1, dt * 6);
    const prev = mic.kind;
    mic.kind = mic.level < 0.12 ? 'quiet' : mic.level > 0.75 ? 'loud' : mic.flat > 0.18 ? 'breath' : 'voice';
    if (mic.kind !== 'quiet' && prev === 'quiet') {
      mic.breaths.push(now); while (mic.breaths.length && now - mic.breaths[0] > 20) mic.breaths.shift();
      st.breathCbs.forEach(fn => { try { fn({ synthetic: false, kind: mic.kind, level: mic.level }); } catch (_) { /* host */ } });
      if (st.wrong > 0.35 && N.roomBreath) { const g = N.roomBreath.gain; g.setTargetAtTime(1 + 1.6 * st.wrong, ctx.currentTime + 0.7, 0.25); g.setTargetAtTime(1, ctx.currentTime + 1.6, 0.6); }
    }
  }

  // ---------- the world listening ----------
  function noiseNow() {
    const breath = mic.on ? mic.level * (mic.kind === 'breath' ? 0.9 : 1) : (st.holding ? 0 : st.synthBreathLevel * 0.55);
    return clamp(Math.max(st.stepNoise, breath));
  }
  function worldReact(level) {
    st.reactCool = 22;
    const now = ctx.currentTime;
    st.frogsMuteUntil = Math.max(st.frogsMuteUntil, now + rnd(10, 18));          // the frogs go quiet
    ramp(N.hum.gain, (ZONES[st.zone] || ZONES.ward).hum * 0.015, 0.3);           // the building holds its breath
    setTimeout(() => applyZone(), 3200);
    const kind = pick(st.zone === 'pool' ? ['slosh', 'knock', 'farsteps'] : ['knock', 'drag', 'farsteps', 'door']);
    setTimeout(() => { if (!disposed && ctx) { const p = randomFar(10, 20, 0.85); EVENTS[kind](p.x, p.z); } }, rnd(2000, 4500));
    st.heardCbs.forEach(fn => { try { fn({ level, source: mic.on ? 'mic' : 'synthetic' }); } catch (_) { /* host */ } });
  }

  // ---------- chase, scares, doors, being trapped ----------
  const C = {};
  function terrorBuild() {
    C.bus = gain(0, master);                               // the chase score: not on the ambience bus
    C.cl = gain(0, C.bus); C.lp = filt('lowpass', 400, 1.2, C.cl);
    // a cluster a semitone and a tritone apart; it opens and sharpens as he gets closer
    C.osc = [73.42, 77.78, 110, 155.56, 207.65].map((f, i) => { const o = osc('sawtooth', f, C.lp); o.detune.value = (i - 2) * 4; return o; });
    C.sendG = gain(0.25, rvIn); C.lp.connect(C.sendG);
    // a high beating whine that only comes in when he is very close
    C.whine = gain(0, C.bus); osc('sine', 1661, C.whine); osc('sine', 1688, C.whine);
    C.pulse = gain(1, C.bus);
    // tinnitus: two close sines high up
    C.tin = gain(0, master); osc('sine', 6900, C.tin); osc('sine', 6923, C.tin);
  }
  function chaseTick(dt, now) {
    let close;
    if (st.chaseLevel != null) close = st.chaseLevel;
    else close = H.on ? clamp(1 - (H.dist - 2) / 22) : 0.35;
    st.chaseClose += (close - st.chaseClose) * Math.min(1, dt * 2.5);
    const c = st.chase ? st.chaseClose : 0;
    if (st.chase) st.chaseT += dt;
    ramp(C.bus.gain, st.chase ? 1 : 0, st.chase ? 0.4 : 0.03);
    ramp(C.sendG.gain, st.chase ? 0.25 : 0, st.chase ? 0.4 : 0.03);   // its reverb send used to bypass C.bus, so the cluster droned on in the reverb all night
    ramp(C.cl.gain, 0.012 + 0.035 * c * c, 0.3);
    ramp(C.lp.frequency, 260 + 3600 * Math.pow(c, 1.6), 0.25);
    ramp(C.whine.gain, 0.014 * sstep(0.7, 1, c), 0.2);
    const creep = Math.min(80, st.chaseT * 3);             // the whole cluster creeps sharp the longer it lasts
    C.osc.forEach((o, i) => ramp(o.detune, (i - 2) * (4 + c * 14) + creep, 0.5));
    // pulses: a low drum that speeds up with proximity, a tick on the off-beats when he is close
    if (!st.chase) return;
    if (now >= st.nextPulse - 0.08) {
      const t = Math.max(now + 0.02, st.nextPulse), bpm = 84 + 86 * c, acc = st.pulseN % 4 === 0;
      tone(t, { f: acc ? 64 : 58, f2: 36, dur: 0.22, a: 0.004, g: (acc ? 0.45 : 0.3) * (0.3 + 0.7 * c), out: C.pulse });
      tone(t, { f: 130, f2: 90, dur: 0.08, g: 0.1 * (0.3 + 0.7 * c), out: C.pulse });       // heard on phone speakers
      if (c > 0.45) burst(t + 30 / bpm, { type: 'bandpass', f: 5200, q: 4, dur: 0.02, g: 0.12 * c, out: C.pulse });
      st.pulseN++; st.nextPulse = t + 60 / bpm;
    }
  }
  function terrorTick(dt, now) {
    st.fearBoost *= Math.exp(-dt / 8);
    const tt = st.trapTarget; st.trap += (tt - st.trap) * Math.min(1, dt * (tt > st.trap ? 1 / 12 : 0.6));
    const tr = st.trap;
    ramp(C.tin.gain, 0.011 * tr * tr + 0.01 * st.ringing, 0.3);
    st.ringing = Math.max(0, (st.ringing || 0) - dt / 7);
    ramp(wallF.frequency, lerp(20000, 900, Math.pow(tr, 0.7)), 0.4);       // the world goes muffled and far away
    chaseTick(dt, now);
  }
  function aftermath(k = 1) {
    st.fearBoost = Math.max(st.fearBoost, k); st.ringing = k;               // ears ring, heart jumps
    st.gaspBoost = Math.max(st.gaspBoost, 0.6 * k); st.nextBreath = ctx.currentTime + 0.9;
    gasp(ctx.currentTime + 0.35);
  }
  function hush(dur) {                                                       // the silence before
    setAmb(0, 0.03); ramp(C.bus.gain, 0, 0.03);
    setTimeout(() => ctx && setAmb(1, 1.8), dur * 1000 + 700);
  }
  function scare(kind) {
    const now = ctx.currentTime;
    const side = Math.random() < 0.5 ? -1 : 1;
    if (kind === 'grab') {
      // a hand on you: silence, then cloth, a wet palm, the weight of a body, his breath at your ear
      hush(0.5); const t = now + rnd(0.45, 0.8);
      burst(t - 0.12, { buf: pink, type: 'bandpass', f: 500, f2: 2600, q: 0.8, dur: 0.16, a: 0.12, g: 0.35, pan: side * 0.6 });
      burst(t, { buf: pink, type: 'lowpass', f: 1400, q: 0.7, dur: 0.12, g: 0.9, pan: side * 0.8 });
      tone(t, { f: 72, f2: 38, dur: 0.5, g: 0.9 }); burst(t, { buf: brown, type: 'lowpass', f: 220, dur: 0.3, g: 0.8 });
      burst(t + 0.25, { buf: brown, type: 'bandpass', f: 520, f2: 280, q: 1.2, dur: 1.1, a: 0.08, g: 0.6, pan: side * 0.95 });
      setTimeout(() => ctx && aftermath(1), (t - now) * 1000);
    } else if (kind === 'reveal') {
      // nothing loud: the world drops out, and he is breathing right in front of you
      hush(2.2); const t = now + 1.1;
      tone(t, { f: 46, f2: 26, dur: 2.2, a: 0.4, g: 0.5 });
      burst(t + 0.2, { buf: brown, type: 'bandpass', f: 600, f2: 300, q: 1.3, dur: 1.4, a: 0.3, g: 0.5 });
      for (let i = 0; i < 5; i++) { const f = rnd(200, 450); tone(t + rnd(0.1, 0.6), { f, f2: f * 1.6, dur: 0.03, g: 0.1 }); }
      tone(t + 1.9, { f: 1700, f2: 2500, dur: 0.06, g: 0.2, send: 0.9 });
      setTimeout(() => ctx && aftermath(0.7), 1300);
    } else if (kind === 'window') {
      // a flat palm on glass beside you, and the pane ringing
      hush(0.35); const t = now + rnd(0.35, 0.6), p = side * 0.85;
      burst(t, { type: 'highpass', f: 1800, dur: 0.05, g: 0.8, pan: p }); burst(t, { buf: pink, type: 'lowpass', f: 600, dur: 0.12, g: 0.7, pan: p });
      [[2130, 0.6], [3310, 0.4], [4720, 0.25], [6050, 0.12]].forEach(([f, d]) => tone(t, { f: f * rnd(0.98, 1.02), dur: d, g: 0.08, pan: p, send: 0.5 }));
      for (let i = 0; i < 5; i++) burst(t + 0.05 + i * rnd(0.03, 0.06), { type: 'bandpass', f: rnd(2500, 4500), q: 5, dur: 0.02, g: 0.15, pan: p });
      setTimeout(() => ctx && aftermath(0.85), (t - now) * 1000);
    } else if (kind === 'behind') {
      // a floorboard gives right behind you, and an exhale on the back of your neck
      const t = now + 0.05, o = ctx.createOscillator(), b = filt('bandpass', 420, 9), e = gain(0);
      o.type = 'sawtooth'; o.frequency.setValueAtTime(38, t); o.frequency.linearRampToValueAtTime(29, t + 0.7);
      e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.5, t + 0.1); e.gain.linearRampToValueAtTime(0, t + 0.7);
      const lp = filt('lowpass', 1500, 0.6, sfx); o.connect(e); e.connect(b); b.connect(lp); o.start(t); o.stop(t + 0.8);
      burst(t + 0.9, { buf: brown, type: 'bandpass', f: 480, f2: 250, q: 1.2, dur: 1.3, a: 0.2, g: 0.45, out: lp });
      setTimeout(() => ctx && aftermath(0.5), 1000);
    }
  }
  function doorSound(kind, x, z) {
    const L = st.listener;
    if (x == null) { x = L.x + Math.sin(L.yaw) * 2.5; z = L.z + Math.cos(L.yaw) * 2.5; }   // right behind you
    const { out } = at(x, z, 0.5), t = ctx.currentTime + 0.02;
    if (kind === 'slam' || kind === 'slamlock') {
      tone(t, { f: 64, f2: 36, dur: 0.7, g: 1.0, out }); burst(t, { buf: pink, type: 'lowpass', f: 520, dur: 0.35, g: 0.9, out });
      burst(t, { type: 'bandpass', f: 1100, q: 1, dur: 0.05, g: 0.6, out });
      for (let i = 0; i < 6; i++) burst(t + 0.04 + i * rnd(0.03, 0.06), { type: 'bandpass', f: rnd(700, 1700), q: 5, dur: 0.02, g: 0.3 * (1 - i / 7), out });   // the frame rattles
      if (pressF) { const f = pressF.frequency; f.cancelScheduledValues(t); f.setValueAtTime(20000, t); f.exponentialRampToValueAtTime(700, t + 0.05); f.setTargetAtTime(20000, t + 0.2, 0.3); }  // the air pushes on your ears
      const k = N.buzzK.gain; k.setValueAtTime(0, t + 0.02); k.setValueAtTime(1.8, t + 0.1); k.setValueAtTime(0, t + 0.16); k.setValueAtTime(1, t + 0.3);
      st.fearBoost = Math.max(st.fearBoost, 0.6);
    }
    if (kind === 'lock' || kind === 'slamlock') {
      const lt = t + (kind === 'slamlock' ? rnd(0.8, 1.3) : 0);
      tone(lt, { f: 2400, dur: 0.03, g: 0.15, out }); tone(lt + 0.12, { f: 2100, dur: 0.03, g: 0.15, out });        // key
      burst(lt + 0.25, { type: 'bandpass', f: 1900, f2: 850, q: 3, dur: 0.22, a: 0.02, g: 0.4, out });              // bolt slides
      tone(lt + 0.47, { f: 190, f2: 120, dur: 0.12, g: 0.7, out }); burst(lt + 0.47, { type: 'bandpass', f: 1500, q: 2, dur: 0.04, g: 0.5, out }); // home
    }
    if (kind === 'rattle') {
      // someone trying the handle from the other side
      let tt = t; for (let i = 0, n = 6 + (Math.random() * 6 | 0); i < n; i++) {
        tt += rnd(0.06, 0.22); burst(tt, { type: 'bandpass', f: rnd(1400, 2600), q: 6, dur: 0.025, g: 0.35, out });
        if (Math.random() < 0.4) { tone(tt, { f: 90, f2: 60, dur: 0.15, g: 0.5, out }); }
      }
    }
  }

  // ---------- output ----------
  function speakerGuess() {
    try { return matchMedia('(pointer: coarse)').matches; } catch (_) { return false; }
  }
  function applyOutput() {
    if (!eqHp) return;
    const sp = st.output === 'speaker' || (st.output === 'auto' && speakerGuess());
    st.speaker = sp;
    ramp(eqHp.frequency, sp ? 130 : 20, 0.05); ramp(eqLow.gain, sp ? -6 : 0, 0.05); ramp(eqPres.gain, sp ? 4 : 0, 0.05);
    // phone speakers: footsteps, breath and Hale carry the game, so they come up against the bed
    ramp(stepBus.gain, sp ? 1.5 : 1, 0.05); ramp(N.breath.gain, sp ? 1.6 : 1, 0.05); ramp(amb.gain, sp ? 0.8 : 1, 0.05);
    if (haleBus) ramp(haleBus.gain, (opts.haleVolume ?? 1) * (sp ? 1.4 : 1), 0.05);
  }

  // ---------- tick ----------
  function tick() {
    if (!ctx || disposed || ctx.state !== 'running') return;
    const now = ctx.currentTime, dt = Math.min(0.25, Math.max(0, now - lastTick)); lastTick = now;
    st.stepNoise *= Math.exp(-dt / 0.6);
    st.gaspBoost *= Math.exp(-dt / 6);
    if (st.holding) st.holdT += dt;
    micAnalyse(dt, now);
    haleTick(dt, now);
    terrorTick(dt, now);
    // breathing: synthetic unless the real mic is live (then the player's own breath is the breath)
    const synthOn = !st.holding && !(mic.on && !opts.keepSynthBreath) && opts.breathVolume !== 0;
    if (!synthOn) { st.nextBreath = Math.max(st.nextBreath, now + 0.3); if (st.holding) st.synthBreathLevel = 0; }
    else if (now >= st.nextBreath - 0.12) st.nextBreath = Math.max(now, st.nextBreath) + scheduleBreath(Math.max(now + 0.02, st.nextBreath));
    if (now >= st.nextBeat - 0.12) st.nextBeat = Math.max(now, st.nextBeat) + heartbeat(Math.max(now + 0.02, st.nextBeat));
    // fluorescent flicker
    const z = ZONES[st.zone] || ZONES.ward;
    if (z.buzz > 0 && Math.random() < dt * (0.06 + dread() * 0.25)) {
      const t = now + 0.01, k = N.buzzK.gain, n = 1 + (Math.random() * 4 | 0);
      for (let i = 0; i < n; i++) { const tt = t + i * rnd(0.05, 0.14); k.setValueAtTime(0, tt); k.setValueAtTime(rnd(1, 2.2), tt + rnd(0.03, 0.08)); }
      k.setValueAtTime(1, t + n * 0.15 + 0.1);
      burst(t, { type: 'highpass', f: 5000, dur: 0.015, g: 0.05 * z.buzz, bus: amb });
    }
    // frogs (outside, through the louvres). Canon: they fall silent when something is near.
    const frogsOn = st.frogsForced != null ? st.frogsForced : z.frogs > 0;
    if (frogsOn && now > st.frogsMuteUntil && now >= st.nextFrog) {
      const p = randomFar(8, 30); EVENTS.frog(p.x, p.z);
      st.nextFrog = now + rnd(0.3, 2.2) / Math.max(0.3, z.frogs || 1);
    }
    // distant events
    if (now >= st.nextEvent) {
      if (st.nextEvent > 0) distantEvent(pick(z.kinds), 0.25 + dread() * 0.4);
      st.nextEvent = now + rnd(7, 22) / (z.events * (0.6 + dread()));
    }
    // being heard
    const nz = noiseNow();
    st.loudT = nz > (opts.hearThreshold ?? 0.62) ? st.loudT + dt : Math.max(0, st.loudT - dt * 2);
    st.reactCool = Math.max(0, st.reactCool - dt);
    if (st.loudT > 0.8 && st.reactCool === 0) worldReact(nz);
  }

  function init() {
    if (ctx || disposed || !AC) return;
    try { ctx = opts.context || new AC({ latencyHint: 'interactive' }); } catch (_) { ctx = new AC(); }
    build();
    lastTick = ctx.currentTime;
    tickId = setInterval(tick, 40);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);
  }
  function onVis() {
    if (!ctx || !started) return;
    if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
  }

  // ---------- public ----------
  const api = {
    unlock() {
      if (disposed || !AC) return;
      init(); started = true;
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      try { const b = ctx.createBuffer(1, 1, ctx.sampleRate), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch (_) { /* iOS nudge */ }
    },
    step({ surface = 'tile', speed01 = 0.5, foot = 0 } = {}) {
      if (!ctx || ctx.state !== 'running') return;
      const s = clamp(speed01), t = ctx.currentTime + 0.005;
      const g = (0.22 + 0.78 * Math.pow(s, 0.8)) * rnd(0.85, 1.1) * (opts.stepVolume ?? 1);
      const side = (foot === 1 || foot === 'R' || foot === 'right') ? 1 : -1, pan = side * 0.12 + rnd(-0.04, 0.04);
      const send = (ZONES[st.zone] || ZONES.ward).stepSend;
      playStep(t, surface, s, pan, g, send);
      dress(t, s, pan);
      st.stepNoise = Math.max(st.stepNoise, (SURF_LOUD[surface] ?? 0.6) * (0.25 + 0.75 * s));
      st.lastSurface = SURF[surface] ? surface : 'tile'; st.lastStepT = t; st.lastSpeed = s;
      // a second set of feet, a fraction behind yours. It drifts out of time. EXTRA knob: setFollower.
      const fol = st.follower != null ? st.follower : (['basement', 'pool', 'stair'].includes(st.zone) ? [0, 0, 0.12, 0.25, 0.45][clamp(st.night, 1, 5) - 1] : st.night >= 4 ? 0.15 : 0);
      if (fol > 0 && Math.random() < fol) {
        const lag = rnd(0.16, 0.34), p = randomFar(6, 12, 1), sp = spatial(p.x, p.z), v = voice(sp.pan, sp.dist, 0.4, true);
        playStep(t + lag, st.lastSurface, s, 0, g * 0.75, 0, v);
      }
    },
    setExertion(e) { st.exertion = clamp(+e || 0); },
    setFear(f) { st.fear = clamp(+f || 0); },
    mic: {
      request: () => micRequest().catch(() => 'unavailable'),
      level: () => (mic.on ? mic.level : 0),
      stop: micStop,
      // EXTRA: what the mic hears right now
      info: () => ({ state: mic.state, level: mic.on ? mic.level : 0, kind: mic.on ? mic.kind : 'quiet', breathsPerMin: mic.breaths.length * 3, floorDb: mic.floor })
    },
    ambience(zone, night) {
      if (ZONES[zone]) st.zone = zone;
      if (night != null) st.night = clamp(night | 0, 1, 5);
      applyZone();
    },
    setListener(x, z, yaw) { st.listener.x = +x || 0; st.listener.z = +z || 0; st.listener.yaw = +yaw || 0; },
    playAt(name, x, z) {
      if (!ctx || ctx.state !== 'running') return;
      const fn = EVENTS[name === 'frog' ? 'frog' : name];
      if (fn) fn(x, z);
    },
    sting(name = 'thump') {
      if (!ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime + 0.02;
      if (name === 'thump') { tone(t, { f: 52, f2: 36, dur: 0.9, g: 0.7, send: 0.6 }); burst(t, { buf: brown, type: 'lowpass', f: 160, dur: 0.4, g: 0.6 }); }
      else if (name === 'silence') { setAmb(0, 0.08); setTimeout(() => ctx && setAmb(1, 2.5), 2200); }
      else if (name === 'shock') {
        // everything drops out, then a smeared cluster hits
        setAmb(0, 0.05); const hit = t + 1.1;
        setTimeout(() => ctx && setAmb(1, 1.5), 1300);
        [[164.8, -40], [196, 35], [220, -70], [329.6, 60]].forEach(([f, d]) => tone(hit, { type: 'sawtooth', f, f2: f * 0.94, dur: 1.8, g: 0.09, detune: d, send: 0.9 }));
        burst(hit, { buf: pink, type: 'lowpass', f: 900, dur: 1.0, g: 0.6, send: 0.8 });
        tone(hit, { f: 48, f2: 30, dur: 1.2, g: 0.6 });
      } else if (name === 'whisper') {
        // breath right at one ear, moving across
        const side = Math.random() < 0.5 ? -1 : 1, p = panner(side * 0.95, sfx);
        p.pan && p.pan.linearRampToValueAtTime(-side * 0.4, t + 1.6);
        const g = gain(1, p);
        for (let i = 0; i < 3; i++) burst(t + i * 0.55, { buf: pink, type: 'bandpass', f: rnd(1800, 3200), f2: rnd(900, 1500), q: 2.5, dur: 0.45, a: 0.15, g: 0.09, out: g });
        setTimeout(() => { try { p.disconnect(); g.disconnect(); } catch (_) { /* gone */ } }, 4000);
      } else if (name === 'bell') EVENTS.bell(st.listener.x, st.listener.z - 25);
      else if (name === 'rise') {
        // a slow tension swell that ends abruptly
        const o = ctx.createOscillator(), b = filt('bandpass', 300, 3, sfx), e = gain(0);
        o.type = 'sawtooth'; o.frequency.setValueAtTime(55, t); o.frequency.exponentialRampToValueAtTime(110, t + 4);
        b.frequency.setValueAtTime(200, t); b.frequency.exponentialRampToValueAtTime(2400, t + 4);
        e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.12, t + 3.9); e.gain.setValueAtTime(0, t + 4);
        o.connect(e); e.connect(b); o.start(t); o.stop(t + 4.1);
      }
    },
    dispose() {
      disposed = true; clearInterval(tickId); micStop();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis);
      if (ctx && !opts.context) ctx.close().catch(() => {});
      ctx = null;
    },

    // ---------- EXTRA ----------
    noise: () => (ctx ? noiseNow() : 0),                 // 0..1: how loud the player is to the world right now
    onHeard(fn) { st.heardCbs.push(fn); return () => { st.heardCbs = st.heardCbs.filter(f => f !== fn); }; },
    onBreath(fn) { st.breathCbs.push(fn); return () => { st.breathCbs = st.breathCbs.filter(f => f !== fn); }; },
    holdBreath(on) {
      if (on && !st.holding) { st.holding = true; st.holdT = 0; }
      else if (!on && st.holding) {
        st.holding = false;
        if (st.holdT > 2.5 && ctx && !mic.on) { gasp(ctx.currentTime + 0.02); st.gaspBoost = clamp(st.holdT / 12, 0.25, 0.8); st.nextBreath = ctx.currentTime + 1.4; }
      }
    },
    setRain(v) { st.rain = v == null ? null : clamp(v); applyZone(); },
    // EXTRA (atmos.js): a downpour on top of the clock's rain, and the whole ambience bed drained or brought back slowly
    rainGust(v) { const g = clamp(+v || 0); if (Math.abs(g - (st.rainGust || 0)) < 0.01) return; st.rainGust = g; applyZone(); },
    ambLevel(v = 1, tau = 1.5) { if (ctx && amb) setAmb(clamp(+v), tau); },
    setClock(hour) {                                      // 22..24 then 0..6; rain peaks at 03:40
      const h = hour < 12 ? hour + 24 : hour, peak = 27 + 40 / 60;
      st.rain = h <= peak ? clamp(0.25 + 0.75 * (h - 22) / (peak - 22)) : clamp(1 - (h - peak) * 0.35, 0.3, 1);
      applyZone();
    },
    setSpace(wrong01) { st.wrongOverride = clamp(+wrong01 || 0); applyZone(); },   // world calls this in impossible spaces
    // the room's echo vs its size: 'none' | 'huge' | 'dead' | 'shifting'
    setRoom(mismatch = 'none') { st.mismatch = ['huge', 'dead', 'shifting'].includes(mismatch) ? mismatch : 'none'; applyZone(); },
    // call when World.update returns a teleport (a loop): ears pop, and the hum and room tone come back a little different
    loopCrossed() {
      st.loops++; st.loopWrong = clamp(st.loops * 0.06, 0, 0.45); st.loopDetune += rnd(5, 11) * (st.loops % 2 ? 1 : -0.6);
      if (ctx && pressF) {
        const t = ctx.currentTime, f = pressF.frequency;
        f.cancelScheduledValues(t); f.setValueAtTime(f.value, t); f.exponentialRampToValueAtTime(380, t + 0.06); f.setTargetAtTime(20000, t + 0.35, 0.25);
        const k = N.buzzK.gain; k.setValueAtTime(0, t + 0.02); k.setValueAtTime(1, t + 0.12);
      }
      applyZone();
    },
    // terror
    chase: {
      start() { if (!st.chase) { st.chase = true; st.chaseT = 0; st.pulseN = 0; if (ctx) st.nextPulse = ctx.currentTime + 0.05; } },
      set(level01) { st.chaseLevel = level01 == null ? null : clamp(level01); },   // override; default follows hale.distance()
      stop(outcome = 'escaped') {
        if (!st.chase) return; st.chase = false; st.chaseLevel = null;
        if (!ctx) return;
        if (outcome === 'caught') scare('grab');
        else if (outcome === 'escaped') { tone(ctx.currentTime + 0.02, { f: 73.4, dur: 3, g: 0.12, send: 1.2 }); aftermath(0.4); }
      }
    },
    scare(kind = 'grab') { if (ctx && ctx.state === 'running') scare(kind); },
    door(kind = 'slam', x, z) { if (ctx && ctx.state === 'running') doorSound(kind, x, z); },
    trapped(v) { st.trapTarget = v === true ? 1 : v === false || v == null ? 0 : clamp(+v); },
    setOutput(mode = 'auto') { st.output = ['speaker', 'headphones'].includes(mode) ? mode : 'auto'; applyOutput(); },
    hale: {
      set(x, z, { speed01 = 0, surface, breathing = true } = {}) {
        H.on = true; H.x = +x || 0; H.z = +z || 0; H.speed = clamp(speed01); H.breathing = breathing;
        if (surface) H.surface = surface;
      },
      hide() { H.on = false; },
      distance: () => (H.on ? H.dist : Infinity)
    },
    setFollower(v) { st.follower = v == null ? null : clamp(v); },
    frogs(on) { st.frogsForced = on == null ? null : !!on; if (on === false && ctx) st.frogsMuteUntil = ctx.currentTime; },
    distant(kind) { if (ctx && ctx.state === 'running') distantEvent(kind || pick((ZONES[st.zone] || ZONES.ward).kinds)); },
    setVolume(v) { st.volume = clamp(v, 0, 1.5); if (master) ramp(master.gain, st.volume, 0.1); },
    get context() { return ctx; },
    get state() { return { chase: st.chase ? +st.chaseClose.toFixed(2) : null, trap: +st.trap.toFixed(2), fearNow: +effFear().toFixed(2), output: st.speaker ? 'speaker' : 'headphones', mismatch: st.mismatch, loops: st.loops, hale: H.on ? +H.dist.toFixed(1) : null, zone: st.zone, night: st.night, exertion: st.exertion, fear: st.fear, wrong: st.wrong, rain: rainLevel(), holding: st.holding, mic: mic.state, running: !!ctx && ctx.state === 'running' }; },
    _debug: () => ({ ctx, master, comp, sfx, amb, stepBus, haleBus, N, H })
  };
  return api;
}

export default createAudio;
