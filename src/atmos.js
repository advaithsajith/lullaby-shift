// Atmosphere pass: the ward should feel like it is waiting for you, not like a level you walk through.
//  1. Ground mist. Every fogged material gets a height fog that pools at ankle height and drifts, integrated along the
//     view ray (so it thickens down corridors and you wade through it), with slow noise so it rolls. It thickens as the
//     night's tension rises. No extra draw calls: it lives in three's fog chunks.
//  2. Storm. Lightning that lights the mist and the ward for a moment, thunder that arrives late from far away or
//     cracks right overhead, and the rain swelling into a downpour after a close strike.
//  3. The undercurrent. A score that is almost not there: a sub you feel more than hear, bowed metal that tightens as
//     the night goes on and as Hale gets nearer, a glassy whine when he is close, and slow reversed swells that rise into
//     nothing. It drops out under the chase score.
//  4. Silence used on purpose. Now and then the whole world drains away over a few seconds (rain included) and leaves
//     only your breath and footsteps. Sometimes something small ends it. Sometimes nothing does, and the rain just
//     comes back.
//  5. A stinger the first time you see Hale in a while, and when he steps into your torch.
// The pacing (tension 0..1) is one number built from the night, time since anything happened, Hale's distance and fear.
// Gentle Mode keeps the mist and rain but softens the flash (one dim pulse, no strobe), the stingers and the sub.
import * as THREE from 'three';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const rnd = (a, b) => a + Math.random() * (b - a);

// ------------------------------------------------------------------ mist (shader chunks, installed before anything compiles)
// The scene fog is kept as FogExp2 for the program defines, but flagged isFog too, so three uploads fog.near and
// fog.far every frame. We use them as a side channel: near = time, far = 5000 + mist*1000 + density. Anything that
// does not go through atmos (far < 5000) gets plain exp2 fog as before.
export function installMist() {
  const C = THREE.ShaderChunk;
  if (C.fog_fragment.includes('lsMist')) return;
  C.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying float vFogDepth; varying vec3 vFogWorld;
#endif`;
  C.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = cameraPosition + transpose( mat3( viewMatrix ) ) * mvPosition.xyz;
#endif`;
  C.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWorld;
  uniform float fogDensity; uniform float fogNear; uniform float fogFar;
  float lsHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
  float lsNoise( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( mix( lsHash( i ), lsHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( lsHash( i + vec3( 0, 1, 0 ) ), lsHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
                mix( mix( lsHash( i + vec3( 0, 0, 1 ) ), lsHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( lsHash( i + vec3( 0, 1, 1 ) ), lsHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
#endif`;
  C.fog_fragment = /* glsl */`
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float lsD = fogDensity, lsMist = 0.0, lsT = 0.0;
    if ( fogFar > 4999.0 ) { float e = fogFar - 5000.0; lsMist = floor( e ) / 1000.0; lsD = fract( e ); lsT = fogNear; }
    float fogFactor = 1.0 - exp( - lsD * lsD * vFogDepth * vFogDepth );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
    if ( lsMist > 0.0 ) {
      // exponential height fog from the floor under the camera, integrated along the view ray
      vec3 ro = cameraPosition, rv = vFogWorld - ro; float dist = length( rv );
      float h0 = 1.55, b = 1.5, dy = rv.y, x = b * dy;
      float g = abs( x ) < 1e-3 ? 1.0 - 0.5 * x : ( 1.0 - exp( - x ) ) / x;
      vec3 drift = vec3( lsT * 0.09, - lsT * 0.015, lsT * 0.05 );
      vec3 pm = ro + rv * 0.55; pm.y = min( pm.y, ro.y - 1.2 );
      float n = 0.55 * lsNoise( pm * vec3( 0.42, 1.1, 0.42 ) + drift ) + 0.45 * lsNoise( vFogWorld * vec3( 0.55, 1.4, 0.55 ) + drift * 1.6 + 3.7 );
      float tau = lsMist * 0.85 * exp( - b * h0 ) * dist * g * ( 0.15 + 2.2 * n * n );
      float mf = ( 1.0 - exp( - tau ) ) * ( 1.0 - fogFactor * 0.6 );
      vec3 mc = fogColor * 1.7 + vec3( 0.014, 0.017, 0.016 );   // mist catches what light there is
      gl_FragColor.rgb = mix( gl_FragColor.rgb, mc, clamp( mf, 0.0, 0.85 ) );
    }
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
  #endif
#endif`;
}

// ------------------------------------------------------------------ the director
export function createAtmos(ctx) {
  const { scene, renderer, G, P, A } = ctx;
  const S = {
    t: 0, tension: 0, build: 0, prox: 0, mist: 0, quality: ctx.quality ?? 1,
    nextBolt: rnd(25, 50), flash: 0, flashQ: [], gust: 0,
    nextVoid: rnd(70, 110), voidT: 0, voiding: false,
    sawHale: false, unseenFor: 99, stingCool: 0, torchStung: false, nextSwell: rnd(8, 14), lastFear: 0,
    fogBase: null,
  };
  window.__atmos = S;

  // lightning: a scene-level light that is there from the first frame (so adding it never recompiles anything)
  const bolt = new THREE.HemisphereLight(0xc8d8ff, 0x2a3040, 0); bolt.name = 'atmos-lightning'; scene.add(bolt);
  const fogFlash = new THREE.Color(0x8e9bb0), tmpC = new THREE.Color();

  // ---------------------------------------------------------------- sound
  const AC = () => (A.context && A.context.state === 'running') ? A.context : null;
  let B = null;                                     // the undercurrent graph, built on first use
  let nbuf = null, bbuf = null;
  function bufs(c) {
    if (nbuf) return;
    const n = c.sampleRate * 3; nbuf = c.createBuffer(1, n, c.sampleRate); bbuf = c.createBuffer(1, n, c.sampleRate);
    const w = nbuf.getChannelData(0), br = bbuf.getChannelData(0); let last = 0;
    for (let i = 0; i < n; i++) { const r = Math.random() * 2 - 1; w[i] = r; last = (last + 0.02 * r) / 1.02; br[i] = last * 3.5; }
  }
  function dest(c) { const d = A._debug && A._debug(); return (d && d.master) || c.destination; }
  function build(c) {
    bufs(c);
    const out = c.createGain(); out.gain.value = 0; out.connect(dest(c));
    const mk = (t, f, to) => { const o = c.createOscillator(); o.type = t; o.frequency.value = f; o.connect(to); o.start(); return o; };
    // sub: two sines a little apart, beating slowly. Felt on headphones, gone on a phone speaker (that is fine)
    const sub = c.createGain(); sub.gain.value = 0; sub.connect(out); mk('sine', 33, sub); mk('sine', 33.55, sub);
    // bowed metal: noise through narrow resonances, a minor second and a tritone apart, breathing on a slow LFO
    const metal = c.createGain(); metal.gain.value = 0; metal.connect(out);
    const src = c.createBufferSource(); src.buffer = nbuf; src.loop = true; src.start();
    const res = [155.6, 164.8, 220, 311.1, 466.2].map((f, i) => { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 55; const g = c.createGain(); g.gain.value = [1, .8, .6, .5, .35][i] * 6; src.connect(b); b.connect(g); g.connect(metal); return b; });
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = .07; lg.gain.value = .5; lfo.connect(lg); const mBreath = c.createGain(); mBreath.gain.value = .6; lg.connect(mBreath.gain); lfo.start();
    metal.disconnect(); metal.connect(mBreath); mBreath.connect(out);
    // glass: two high sines beating, only when he is close
    const glass = c.createGain(); glass.gain.value = 0; glass.connect(out); mk('sine', 2489, glass); mk('sine', 2516, glass);
    // a low pedal tone, a fifth that slides flat as tension builds
    const pedal = c.createGain(); pedal.gain.value = 0; const plp = c.createBiquadFilter(); plp.type = 'lowpass'; plp.frequency.value = 180; pedal.connect(plp); plp.connect(out);
    const p1 = mk('sawtooth', 55, pedal), p2 = mk('sawtooth', 82.4, pedal);
    B = { out, sub, metal, glass, pedal, res, p1, p2 }; S.B = B;
  }
  const ramp = (p, v, tau) => { const c = AC(); if (!c) return; p.cancelScheduledValues(c.currentTime); p.setTargetAtTime(v, c.currentTime, tau); };
  function env(c, to, t, a, hold, rel, peak) { const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(.0005, t + a + hold + rel); g.connect(to); return g; }
  function noiseShot(c, to, t, dur, { buf, type = 'lowpass', f = 800, f2, q = .7, a = .01, peak = .5, off = 0 } = {}) {
    const s = c.createBufferSource(); s.buffer = buf || nbuf; const b = c.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + dur); b.Q.value = q;
    const g = env(c, to, t, a, 0, Math.max(.02, dur - a), peak); s.connect(b); b.connect(g); s.start(t, off || Math.random() * 2); s.stop(t + dur + .1);
  }
  function thunder(dist, gentle) {           // dist 0 (overhead) .. 1 (miles off)
    const c = AC(); if (!c) return; bufs(c);
    const o = c.createGain(); o.gain.value = (gentle ? .55 : 1) * (1 - dist * .55); o.connect(dest(c));
    const t = c.currentTime + .02, len = 4 + dist * 4;
    if (dist < .35) {                        // the crack: torn air, right on top of the flash
      noiseShot(c, o, t, .35, { type: 'highpass', f: 2500, f2: 900, a: .003, peak: .55 });
      noiseShot(c, o, t + .02, .9, { type: 'bandpass', f: 900, f2: 200, q: .8, a: .01, peak: .5 });
    }
    // the roll: brown noise, low-passed, in several overlapping waves that get lower and further
    for (let k = 0; k < 4; k++) { const tt = t + k * rnd(.5, 1.1) + (dist < .35 ? .15 : 0);
      noiseShot(c, o, tt, len * (1 - k * .15), { buf: bbuf, f: (dist < .35 ? 420 : 240) * (1 - k * .18), f2: 70, a: .08 + k * .1, peak: .9 * (1 - k * .2) }); }
    const sub = c.createOscillator(), sg = env(c, o, t, .2, .3, len * .7, gentle ? .1 : .22); sub.frequency.setValueAtTime(46, t); sub.frequency.exponentialRampToValueAtTime(28, t + len); sub.connect(sg); sub.start(t); sub.stop(t + len + .2);
    // the windows rattle in their frames
    if (dist < .5) for (let i = 0; i < 10; i++) noiseShot(c, o, t + .1 + i * rnd(.04, .09), .03, { type: 'bandpass', f: rnd(1600, 3200), q: 6, a: .002, peak: .12 * (1 - i / 11) });
  }
  function stinger(kind, gentle) {
    const c = AC(); if (!c) return; bufs(c);
    const o = c.createGain(); o.gain.value = gentle ? .45 : 1; o.connect(dest(c)); const t = c.currentTime + .02;
    if (kind === 'sight') {
      // a bowed cluster that snaps in and hangs, over a sub drop
      [146.8, 155.6, 207.7, 220, 311.1].forEach((f, i) => { const os = c.createOscillator(); os.type = 'sawtooth'; os.frequency.setValueAtTime(f * 1.01, t); os.frequency.exponentialRampToValueAtTime(f * .985, t + 3);
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(f * 6, t); bp.frequency.exponentialRampToValueAtTime(f * 2, t + 2.5); bp.Q.value = 1.4;
        const g = env(c, o, t, .015, .25, 2.6, .07 - i * .008); os.connect(bp); bp.connect(g); os.start(t); os.stop(t + 3.2); });
      noiseShot(c, o, t, .5, { type: 'bandpass', f: 3500, f2: 1200, q: 2, a: .004, peak: .18 });
      const s = c.createOscillator(); s.frequency.setValueAtTime(70, t); s.frequency.exponentialRampToValueAtTime(26, t + 1.6); const sg = env(c, o, t, .01, .1, 1.6, .5); s.connect(sg); s.start(t); s.stop(t + 2);
    } else if (kind === 'swell') {
      // a reversed breath of metal that rises and is cut off
      const len = rnd(3, 5);
      const s = c.createBufferSource(); s.buffer = nbuf; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 9; bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(rnd(1300, 2100), t + len);
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.exponentialRampToValueAtTime(.001, t + .1); g.gain.exponentialRampToValueAtTime(.16, t + len); g.gain.linearRampToValueAtTime(0, t + len + .04);
      s.connect(bp); bp.connect(g); g.connect(o); s.start(t, Math.random()); s.stop(t + len + .1);
    } else if (kind === 'tick') {             // the thing that ends a silence: one small sound, close
      const pan = c.createStereoPanner(); pan.pan.value = Math.random() < .5 ? -.8 : .8; pan.connect(o);
      noiseShot(c, pan, t, .05, { type: 'bandpass', f: rnd(1800, 2600), q: 4, a: .002, peak: .35 });
      noiseShot(c, pan, t + rnd(.4, .7), .05, { type: 'bandpass', f: rnd(1500, 2200), q: 4, a: .002, peak: .25 });
    }
  }

  // ---------------------------------------------------------------- pacing
  const NIGHT_BASE = [0, .08, .16, .26, .36, .46];
  function haleInfo() {
    const h = ctx.hale && ctx.hale(); if (!h) return null;
    const dx = h.position.x - P.x, dz = h.position.z - P.z, d = Math.hypot(dx, dz);
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), dot = (fx * dx + fz * dz) / (d || 1);
    return { d, dot, x: h.position.x, z: h.position.z };
  }
  function zoneMist(zone) { return { ward: .55, gallery: 1, stair: .5, basement: .85, pool: .9, dream: .45 }[zone] ?? .55; }
  function zoneSky(zone) { return { ward: .45, gallery: 1, stair: .3, basement: .06, pool: .12, dream: 0 }[zone] ?? .4; }

  function strike(force) {
    const zone = G.zone || 'ward', sky = G.night >= 5 ? 0 : zoneSky(zone); if (sky <= 0) return;   // night 5 is the Poolrooms: no sky down there
    const dist = force != null ? force : Math.random() < .3 + G.night * .05 ? rnd(0, .3) : rnd(.35, 1);
    const gentle = !!G.gentle, peak = (gentle ? .9 : 2.6) * sky * (1.15 - dist * .6);
    S.flashQ = gentle ? [[0, peak, .35]] : dist < .35 ? [[0, peak, .06], [.11, peak * .5, .05], [.2, peak * 1.1, .28]] : [[0, peak * .6, .08], [.25, peak * .4, .3]];
    S.flashT = 0;
    setTimeout(() => { if (!G.paused) thunder(dist, gentle); }, (dist * 3.2 + (dist < .35 ? .02 : .4)) * 1000);
    if (dist < .4) { S.gust = 1; P.fear = Math.min(1, P.fear + (gentle ? .03 : .08)); G.shake = Math.max(G.shake || 0, dist < .2 && !gentle ? .25 : 0); }
    window.__atmosLog = (window.__atmosLog || []).concat('bolt:' + dist.toFixed(2));
  }
  function flashTick(dt) {
    let f = 0;
    if (S.flashQ.length) { S.flashT += dt; for (const [at, pk, len] of S.flashQ) { const u = (S.flashT - at) / len; if (u >= 0 && u < 1) f = Math.max(f, pk * (u < .1 ? u / .1 : Math.pow(1 - (u - .1) / .9, 2))); }
      if (S.flashT > 2) S.flashQ = []; }
    S.flash = f; bolt.intensity = f;
  }

  // the world's rain streaks (and the courtyard's): heavier, longer and slanted in a gust, glinting in a flash
  let rainMats = [], rainScan = 0;
  function rainTick(dt) {
    rainScan -= dt;
    if (rainScan <= 0) { rainScan = 2; const seen = new Set(); rainMats = [];
      scene.traverse(o => { const m = o.material; if (m && !seen.has(m) && m.uniforms && ((m.uniforms.uWind && m.uniforms.uOp) || m.uniforms.uRain)) { seen.add(m); rainMats.push(m); if (m.uniforms.uOp && m.userData.op0 == null) m.userData.op0 = m.uniforms.uOp.value; } }); }
    const rain = A.state ? A.state.rain : .6, wind = clamp(.15 + S.gust * .85 + Math.sin(S.t * .23) * .12);
    for (const m of rainMats) { const u = m.uniforms; if (u.uRain) { u.uRain.value = clamp(.45 + rain * .55 + S.gust * .5, 0, 1.6); continue; } u.uWind.value = wind; u.uLen.value = 1 + rain * .6 + S.gust * .8; u.uOp.value = m.userData.op0 * (.6 + rain * .7); u.uFlash.value = clamp(S.flash * .6); }
  }

  async function theVoid() {               // the world drains away and leaves you with your breath
    S.voiding = true; window.__atmosLog = (window.__atmosLog || []).concat('void@' + G.night);
    const hold = rnd(7, 12);
    A.ambLevel && A.ambLevel(0, 1.4); A.frogs && A.frogs(false);
    await ctx.wait(hold);
    if (G.chase) { A.ambLevel && A.ambLevel(1, .6); A.frogs && A.frogs(null); S.voiding = false; return; }
    const r = Math.random();
    if (r < .35) stinger('tick', G.gentle);
    else if (r < .55 && G.night >= 2) A.distant && A.distant(Math.random() < .5 ? 'knock' : 'farsteps');
    else if (r < .7) strike();
    await ctx.wait(r < .35 ? 1.6 : .3);
    A.ambLevel && A.ambLevel(1, 3.5); A.frogs && A.frogs(null);
    S.voiding = false; S.build *= .4;
  }

  // ---------------------------------------------------------------- per frame
  function tick(dt) {
    if (G.paused) return;
    S.t += dt; const c = AC();
    const zone = G.zone || 'ward', night = G.night || 1, chase = !!G.chase;
    // tension
    const h = haleInfo(), hunting = ctx.hunting ? ctx.hunting() : !!h;
    S.prox += ((h && hunting ? clamp(1 - (h.d - 3) / 24) : 0) - S.prox) * Math.min(1, dt * 1.5);
    if (P.fear - S.lastFear > .15) S.build *= .5;          // something happened: the slow build starts over
    S.lastFear = P.fear;
    S.build = Math.min(.35, S.build + dt / 240);
    const target = clamp(NIGHT_BASE[night] + S.build + S.prox * .55 + P.fear * .2 + (zone === 'basement' || zone === 'pool' ? .08 : 0));
    S.tension += (target - S.tension) * Math.min(1, dt * .5);
    const T = S.tension;

    // mist and fog side channel
    const fog = scene.fog;
    if (fog && fog.isFogExp2 && S.off) { fog.isFog = false; }
    else if (fog && fog.isFogExp2) {
      fog.isFog = true;
      const mT = S.quality < .35 ? 0 : clamp((zoneMist(zone) * (.45 + night * .08) + T * .55) * (zone === 'dream' ? .6 : 1), 0, .999);
      S.mist = S.mistInit ? S.mist + (mT - S.mist) * Math.min(1, dt * .3) : mT; S.mistInit = true;
      fog.near = S.t % 1000;
      fog.far = 5000 + Math.floor(S.mist * 1000) + Math.min(.999, fog.density);
      // lightning lights the fog itself
      if (S.flash > 0) { if (!S.fogBase) S.fogBase = fog.color.clone(); fog.color.copy(S.fogBase).lerp(fogFlash, clamp(S.flash * .35)); }
      else if (S.fogBase) { fog.color.copy(S.fogBase); S.fogBase = null; }
    }

    // storm
    S.gust = Math.max(0, S.gust - dt / 25);
    A.rainGust && A.rainGust(S.gust * .5);
    S.nextBolt -= dt * (.6 + (A.state ? A.state.rain : .5) * .8);
    if (S.nextBolt <= 0 && !chase && !S.voiding) { S.nextBolt = rnd(40, 95) / (1 + (night - 1) * .12); if (zoneSky(zone) > 0) strike(); }
    flashTick(dt);
    rainTick(dt);

    // deliberate silence: only when nothing is close and nothing is chasing
    S.nextVoid -= dt;
    if (S.nextVoid <= 0 && !chase && !S.voiding && S.prox < .2 && P.fear < .55 && !G.raised) { S.nextVoid = rnd(90, 160) / (1 + (night - 1) * .1); if (night >= 1) theVoid(); }

    // stingers: Hale in view after a while unseen, and the first time he steps into the torch
    S.stingCool = Math.max(0, S.stingCool - dt);
    if (h) {
      const inView = h.dot > .8 && h.d < 18 && (!ctx.los || ctx.los(P.x, P.z, h.x, h.z));
      if (inView) { if (S.unseenFor > 20 && S.stingCool <= 0 && !chase) { stinger('sight', G.gentle); S.stingCool = 30; P.fear = Math.min(1, P.fear + .1); window.__atmosLog = (window.__atmosLog || []).concat('sting:sight'); } S.unseenFor = 0;
        if (G.torch && h.d < 8 && !S.torchStung && !chase) { S.torchStung = true; if (S.stingCool < 25) stinger('sight', G.gentle); } }
      else S.unseenFor += dt;
    } else { S.unseenFor += dt; S.torchStung = false; }

    // the undercurrent
    if (!c) return;
    if (!B) build(c);
    const duck = chase ? .15 : S.voiding ? 0 : 1, g = G.gentle ? .6 : 1;
    ramp(B.out.gain, duck, chase ? .3 : S.voiding ? 1.2 : 2.5);
    ramp(B.sub.gain, g * .07 * T * T, 2);
    ramp(B.metal.gain, .012 + .05 * Math.pow(T, 1.6), 2);
    ramp(B.glass.gain, .006 * Math.pow(clamp((S.prox - .55) / .45), 2), .8);
    ramp(B.pedal.gain, .02 * clamp((T - .35) / .5), 3);
    B.res.forEach((b, i) => ramp(b.detune, (i - 2) * (4 + T * 22) - T * 30, 4));
    ramp(B.p2.detune, -T * 60, 4);                 // the fifth sags toward a tritone
    S.nextSwell -= dt;
    if (S.nextSwell <= 0) { S.nextSwell = rnd(9, 18) * (1.4 - T); if (T > .45 && !chase && !S.voiding) stinger('swell', G.gentle); }
  }
  function onNight() { S.mistInit = false; S.build = 0; S.nextBolt = rnd(20, 45); S.nextVoid = rnd(60, 100); S.unseenFor = 99; S.fogBase = null; S.flashQ = []; bolt.intensity = 0; }
  return { tick, onNight, strike, state: S, debug: { void: theVoid, stinger: k => stinger(k, G.gentle), thunder: d => thunder(d, G.gentle) }, get tension() { return S.tension; } };
}
