// Placeholder audio (until the audio/ module lands): WebAudio synthesis only.
export function createAudio() {
  let ctx = null, master, noiseBuf, rainG, humG, breathG, breathF, heartT = 0, ex = 0, fear = 0, breathPh = 0, micState = 'off', analyser = null, micData = null;
  const L = { x: 0, z: 0, yaw: 0 };
  function noise(sec = 2) { const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0); let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + .02 * w) / 1.02; d[i] = w * .5 + last * 3; } return b; }
  function loop(buf, g, filt) { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(filt || g); if (filt) filt.connect(g); s.start(); return s; }
  function env(node, t, a, peak, d) { node.gain.setValueAtTime(0.0001, t); node.gain.exponentialRampToValueAtTime(peak, t + a); node.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function burst({ f = 800, q = 1, peak = .3, a = .005, d = .12, type = 'lowpass', pan = 0, out = master, delay = 0 }) { const t = ctx.currentTime + delay, s = ctx.createBufferSource(); s.buffer = noiseBuf; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); const p = ctx.createStereoPanner(); p.pan.value = pan; s.connect(fl).connect(g).connect(p).connect(out); env(g, t, a, peak, d); s.start(t, Math.random() * 1.5, a + d + .05); }
  function tone(f, t, d, peak, out = master, type = 'sine') { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f; o.connect(g).connect(out); env(g, t, .004, peak, d); o.start(t); o.stop(t + d + .05); }
  function spatial(x, z) { const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'exponential'; p.refDistance = 2; p.rolloffFactor = 1.1; p.positionX.value = x; p.positionY.value = 1.5; p.positionZ.value = z; p.connect(master); return p; }
  const A = {
    unlock() {
      if (ctx) { ctx.resume(); return; }
      ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = .9; master.connect(ctx.destination); noiseBuf = noise(3);
      rainG = ctx.createGain(); rainG.gain.value = .12; const rf = ctx.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 2600; rf.Q.value = .4; loop(noiseBuf, rainG, rf); rainG.connect(master);
      humG = ctx.createGain(); humG.gain.value = .018; humG.connect(master); [50, 100, 150].forEach((f, i) => { const o = ctx.createOscillator(); o.frequency.value = f; const g = ctx.createGain(); g.gain.value = [1, .5, .25][i]; o.connect(g).connect(humG); o.start(); });
      breathG = ctx.createGain(); breathG.gain.value = 0; breathF = ctx.createBiquadFilter(); breathF.type = 'bandpass'; breathF.frequency.value = 900; breathF.Q.value = .8; loop(noiseBuf, breathG, breathF); breathG.connect(master);
      setInterval(A._tick, 50);
    },
    _tick() { if (!ctx) return; const t = ctx.currentTime, rate = .25 + ex * .45 + fear * .3; breathPh += .05 * rate * Math.PI * 2; const s = Math.sin(breathPh); const v = Math.max(0, s) ** 1.6 * (.012 + ex * .09 + fear * .05) + Math.max(0, -s) ** 2 * (.008 + ex * .06);
      breathG.gain.setTargetAtTime(v, t, .04); breathF.frequency.setTargetAtTime(s > 0 ? 700 + ex * 500 : 1100 + ex * 400, t, .05);
      if (fear > .35) { heartT -= .05; if (heartT <= 0) { heartT = 60 / (70 + fear * 70); tone(48, t, .14, .25 * fear); tone(44, t + .16, .12, .18 * fear); } } },
    step({ surface = 'tile', speed01 = .5, foot = 'L' }) { if (!ctx) return; const pan = foot === 'L' ? -.15 : .15, k = .5 + speed01 * .7;
      if (surface === 'wetleaves' || surface === 'leaves') { burst({ f: 1800, q: .5, peak: .22 * k, a: .01, d: .2, pan }); burst({ f: 500, q: 1, peak: .25 * k, d: .1, pan }); burst({ f: 3500, type: 'highpass', peak: .05 * k, d: .25, pan, delay: .03 }); }
      else if (surface === 'water') { burst({ f: 900, q: 3, peak: .35 * k, d: .25, pan, type: 'bandpass' }); burst({ f: 2400, q: 6, peak: .1 * k, d: .3, pan, type: 'bandpass', delay: .05 }); }
      else { burst({ f: 260, q: 2, peak: .45 * k, a: .002, d: .07, pan }); burst({ f: 2600, q: 2, peak: .06 * k, a: .001, d: .04, pan, type: 'bandpass' }); if (Math.random() < .25) burst({ f: 3200, q: 9, peak: .04, d: .08, pan, type: 'bandpass', delay: .04 }); } },
    setExertion(e) { ex = e; }, setFear(f) { fear = f; },
    mic: {
      async request() { try { if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return micState = 'unavailable'; const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } }); A.unlock(); const src = ctx.createMediaStreamSource(st); analyser = ctx.createAnalyser(); analyser.fftSize = 1024; micData = new Float32Array(analyser.fftSize); src.connect(analyser); return micState = 'granted'; } catch (e) { return micState = (e && e.name === 'NotAllowedError' && !/policy|permissions/i.test(e.message || '')) ? 'denied' : 'unavailable'; } },
      level() { if (!analyser) return 0; analyser.getFloatTimeDomainData(micData); let s = 0; for (const v of micData) s += v * v; return Math.min(1, Math.sqrt(s / micData.length) * 12); },
      stop() {}
    },
    ambience(zone) { if (!ctx) return; const t = ctx.currentTime; rainG.gain.setTargetAtTime(zone === 'court' ? .3 : zone === 'basement' ? .03 : .12, t, .8); humG.gain.setTargetAtTime(zone === 'court' ? .004 : .018, t, .8); },
    rain(v) { if (rainG) rainG.gain.setTargetAtTime(v, ctx.currentTime, 2); },
    setListener(x, z, yaw) { if (!ctx) return; const l = ctx.listener; L.x = x; L.z = z; if (l.positionX) { l.positionX.value = x; l.positionY.value = 1.6; l.positionZ.value = z; l.forwardX.value = -Math.sin(yaw); l.forwardY.value = 0; l.forwardZ.value = -Math.cos(yaw); l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0; } else { l.setPosition(x, 1.6, z); l.setOrientation(-Math.sin(yaw), 0, -Math.cos(yaw), 0, 1, 0); } },
    playAt(name, x, z) { if (!ctx) return; const out = spatial(x, z), t = ctx.currentTime;
      if (name === 'bell') { for (let i = 0; i < 6; i++) { tone(1320, t + i * .16, .12, .22, out, 'square'); tone(1985, t + i * .16, .1, .06, out); } }
      else if (name === 'drag') burst({ f: 300, q: .7, peak: .5, a: .3, d: 1.4, out });
      else if (name === 'gecko') for (let i = 0; i < 5; i++) burst({ f: 3000, q: 8, peak: .3, d: .03, out, type: 'bandpass', delay: i * .09 });
      else if (name === 'drip') tone(1700 + Math.random() * 600, t, .12, .12, out);
      else if (name === 'door') { burst({ f: 180, q: 1, peak: .6, d: .4, out }); tone(70, t, .5, .2, out); }
      else if (name === 'step') burst({ f: 240, q: 2, peak: .5, d: .1, out }); },
    sting(name) { if (!ctx) return; const t = ctx.currentTime; if (name === 'buzz') { tone(170, t, .25, .08, master, 'sawtooth'); tone(170, t + .35, .25, .08, master, 'sawtooth'); } else if (name === 'low') { tone(41, t, 3, .4); tone(43.5, t, 3, .3); } else if (name === 'shutter') burst({ f: 4000, type: 'highpass', peak: .3, d: .05 }); },
    lullaby() { if (!ctx) return; const t = ctx.currentTime, n = [659, 587, 523, 587, 659, 659, 659, 0, 587, 587, 587, 0, 659, 784, 784]; n.forEach((f, i) => f && tone(f, t + i * .45, .5, .05, master, 'triangle')); },
    dispose() { ctx && ctx.close(); }
  };
  return A;
}
