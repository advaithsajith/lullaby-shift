// Title screen atmosphere, the lullaby hum, and player settings.

// A rain-streaked ward window at night: mullions, drops sliding down the glass, a green ward light
// behind you reflected faintly, the courtyard jungle as a dark mass, and rare lightning that shows
// something standing in the courtyard for one frame.
export function titleBackground(cv) {
  const c = cv.getContext('2d'); let W = 0, H = 0, raf = 0, alive = true;
  const drops = [], streaks = []; let flash = 0, nextFlash = 4 + Math.random() * 6, figure = false;
  const size = () => { const d = Math.min(devicePixelRatio || 1, 1.5); W = cv.width = Math.round(innerWidth * d * .6); H = cv.height = Math.round(innerHeight * d * .6); };
  size(); addEventListener('resize', size);
  for (let i = 0; i < 140; i++) drops.push({ x: Math.random(), y: Math.random(), r: .6 + Math.random() * 2.2, v: 0, stick: Math.random() * 3 });
  for (let i = 0; i < 70; i++) streaks.push({ x: Math.random(), y: Math.random(), l: .03 + Math.random() * .06, v: .5 + Math.random() * .6 });
  // the jungle silhouette, fixed per load
  const leaves = []; for (let i = 0; i < 46; i++) leaves.push({ x: Math.random(), y: .55 + Math.random() * .5, r: .05 + Math.random() * .12, a: Math.random() * 6.28 });
  let last = performance.now();
  const draw = now => {
    if (!alive) return; raf = requestAnimationFrame(draw); const dt = Math.min(.05, (now - last) / 1000); last = now; const t = now / 1000;
    nextFlash -= dt; if (nextFlash <= 0) { flash = 1; figure = Math.random() < .5; nextFlash = 7 + Math.random() * 9; }
    flash = Math.max(0, flash - dt * 2.6); const fl = flash > .6 ? 1 : flash * flash;
    // the night outside
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, `rgb(${8 + fl * 90},${14 + fl * 100},${12 + fl * 100})`); g.addColorStop(1, '#020403'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    // jungle mass, swaying a little
    c.fillStyle = `rgb(${4 + fl * 20},${9 + fl * 30},${6 + fl * 22})`;
    for (const l of leaves) { c.beginPath(); c.ellipse(l.x * W + Math.sin(t * .6 + l.a) * 4, l.y * H, l.r * W, l.r * W * .55, l.a + Math.sin(t * .4 + l.a) * .08, 0, 6.29); c.fill(); }
    // something stands in the courtyard, only in the lightning
    if (figure && flash > .05) { const fx = W * .62, fy = H * .58, fh = H * .2; c.fillStyle = `rgba(0,0,0,${Math.min(1, flash * 1.6)})`; c.beginPath(); c.ellipse(fx, fy, fh * .07, fh * .09, 0, 0, 6.29); c.fill(); c.fillRect(fx - fh * .1, fy + fh * .08, fh * .2, fh * .62); }
    // rain falling outside
    c.strokeStyle = `rgba(170,200,185,${.18 + fl * .3})`; c.lineWidth = 1; c.beginPath();
    for (const s of streaks) { s.y += s.v * dt; if (s.y > 1.1) { s.y = -.1; s.x = Math.random(); } c.moveTo(s.x * W, s.y * H); c.lineTo(s.x * W - 2, (s.y + s.l) * H); } c.stroke();
    // drops on the glass: they cling, then run
    for (const d of drops) {
      d.stick -= dt; if (d.stick <= 0) { d.v = Math.min(.25, d.v + dt * .3 * d.r); d.y += d.v * dt; d.x += Math.sin(t * 3 + d.r * 9) * .0004; if (Math.random() < dt * .4) { d.v = 0; d.stick = Math.random() * 2; } }
      if (d.y > 1.05) { d.y = -.02; d.x = Math.random(); d.v = 0; d.stick = Math.random() * 3; }
      const x = d.x * W, y = d.y * H, r = d.r * (W / 700);
      c.fillStyle = `rgba(200,225,210,${.10 + fl * .25})`; c.beginPath(); c.arc(x, y, r, 0, 6.29); c.fill();
      c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(x - r * .3, y - r * .5, Math.max(1, r * .35), Math.max(1, r * .35));
      if (d.v > .05) { c.strokeStyle = 'rgba(190,215,200,.07)'; c.lineWidth = r; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - r * 10); c.stroke(); }
    }
    // the window frame and the ward light on it
    const fw = Math.max(6, W * .018), mx = W / 2, my = H * .46;
    c.fillStyle = `rgb(${24 + fl * 40},${33 + fl * 50},${28 + fl * 44})`; c.fillRect(0, 0, W, fw); c.fillRect(0, H - fw * 2, W, fw * 2); c.fillRect(0, 0, fw, H); c.fillRect(W - fw, 0, fw, H); c.fillRect(mx - fw / 2, 0, fw, H); c.fillRect(0, my - fw / 2, W, fw);
    const hum = .5 + .5 * Math.sin(t * 1.3) * Math.sin(t * .37); const lg = c.createRadialGradient(W * .3, H * .15, 0, W * .3, H * .15, W * .7);
    lg.addColorStop(0, `rgba(120,170,140,${.10 + hum * .04})`); lg.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = lg; c.fillRect(0, 0, W, H);
    // vignette
    const vg = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .25, W / 2, H / 2, Math.max(W, H) * .75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.85)'); c.fillStyle = vg; c.fillRect(0, 0, W, H);
  };
  raf = requestAnimationFrame(draw);
  return () => { alive = false; cancelAnimationFrame(raf); removeEventListener('resize', size); };
}

// iPhones route Web Audio through the ringer: with the silent switch on, the game is mute. Asking for a 'playback'
// session (iOS 17+) and keeping a silent <audio> element playing (older iOS) moves it onto the media volume instead.
let _silent = null;
export function mediaPlayback() {
  try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (_) {}
  try { if (!_silent) { const n = 4000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, s) => [...s].forEach((c, i) => b[o + i] = c.charCodeAt(0));
      w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
      let bin = ''; for (const x of b) bin += String.fromCharCode(x); _silent = new Audio('data:audio/wav;base64,' + btoa(bin)); _silent.loop = true; _silent.setAttribute('playsinline', ''); _silent.preload = 'auto'; }
    if (_silent.paused) _silent.play().catch(() => {}); } catch (_) {}
}
// A music-box lullaby hummed under rain, on its own little audio graph (the game's audio starts later).
export function lullabyHum() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return { stop() {} };
  mediaPlayback(); const ctx = new AC(), out = ctx.createGain(); out.gain.value = 0; out.connect(ctx.destination); out.gain.linearRampToValueAtTime(.5, ctx.currentTime + 3);
  // rain: filtered noise
  const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const rn = ctx.createBufferSource(); rn.buffer = nb; rn.loop = true; const rf = ctx.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 2400; rf.Q.value = .4; const rg = ctx.createGain(); rg.gain.value = .09; rn.connect(rf).connect(rg).connect(out); rn.start();
  // the hum: a slow, slightly flat lullaby, two voices, with a little wow
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; const hg = ctx.createGain(); hg.gain.value = .16; lp.connect(hg).connect(out);
  const dl = ctx.createDelay(1); dl.delayTime.value = .38; const fb = ctx.createGain(); fb.gain.value = .35; hg.connect(dl).connect(fb).connect(dl); fb.connect(out);
  const tune = [[67, 1], [64, 1], [62, .5], [64, .5], [60, 2], [62, 1], [64, 1], [67, 1.5], [65, .5], [64, 2], [67, 1], [69, 1], [67, .5], [64, .5], [62, 2], [60, 1], [62, 1], [64, 1], [60, 3]];
  const hz = m => 440 * Math.pow(2, (m - 69) / 12) * .992;
  let t0 = ctx.currentTime + 1.5, alive = true, timer = 0;
  const sched = () => {
    if (!alive) return; let t = t0; const beat = .62;
    for (const [m, b] of tune) { for (const [k, gn] of [[1, .9], [2, .12]]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = hz(m) * k; o.detune.setValueAtTime(-6, t); o.detune.linearRampToValueAtTime(4, t + b * beat); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gn * .5, t + .12); g.gain.setTargetAtTime(0, t + b * beat * .7, .25); o.connect(g).connect(lp); o.start(t); o.stop(t + b * beat + 1.2); } t += b * beat; }
    t0 = t + 3.5; timer = setTimeout(sched, (t0 - ctx.currentTime - 2) * 1000);
  };
  sched();
  return { ctx, stop() { alive = false; clearTimeout(timer); try { out.gain.cancelScheduledValues(ctx.currentTime); out.gain.setValueAtTime(out.gain.value, ctx.currentTime); out.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.2); setTimeout(() => ctx.close(), 1500); } catch (_) {} } };
}

export const SETTINGS_DEFAULT = { sens: 1, invert: false, quality: null, sub: 'n', scrim: false };
export function loadSettings(store, touch) { const s = Object.assign({}, SETTINGS_DEFAULT, store.get('settings', {})); if (!s.quality) s.quality = touch ? 'med' : 'high'; return s; }
