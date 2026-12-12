// Wave 2 of the horror pass: scare craft, not just systems.
//  1. The front camera ("Behind"): flip the phone round to see over your shoulder. It is the only way to check your trail
//     without turning, and it shows Mara's face, lit from below by the screen. Her face sags and twists as sleep debt, lies
//     and fear build; it stops blinking when you do; sometimes it smiles. Sometimes there is somebody behind her who is not
//     behind you.
//  2. The Red Death ball: the ward turns into a masked ball in red light while blood rains from the ceiling and runs down
//     the lens. A waltz plays; keep moving with it. When the clock chimes, everyone freezes. Freeze too, or every mask turns
//     to you and the dancers come closer.
//  3. The dread director: long dead silences, then something small and close. Claps in the dark and one at your ear, a
//     whisper, a music box behind you that stops when you turn, a face for one frame inside a flicker, the bed you hide
//     under bucking upward.
//  4. Surreal visuals: as sleep debt, fear and the ball build, the view breathes (FOV), lurches in dolly-zoom vertigo,
//     drifts in colour, rolls, and doubles.
// Gentle Mode keeps the systems but drops the blood (dark water instead), the flash frames and the worst of the face.
import * as THREE from 'three';

export function createDread(ctx) {
  const { scene, camera, renderer, G, P, A, api } = ctx;
  const world = () => ctx.world();
  const mech = () => api.mech;
  const F = G.flags;
  const $ = id => document.getElementById(id);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const D = { t: 0, v: 0, lurch: 0, roll: 0, cam: false, camT: 0, camDraw: 0, behindFig: null, behindArmed: false, smile: 0, faceBlink: 0, eyeSide: 0,
    ball: null, next: 90 + Math.random() * 60, quietFor: 0, incident: null, bedT: 0, bedDone: false, flash: 0 };

  // ------------------------------------------------------------------ DOM
  const css = document.createElement('style');
  css.textContent = `#cambtn{bottom:calc(84px + env(safe-area-inset-bottom));right:calc(76px + env(safe-area-inset-right))}
#cambtn.on{background:rgba(120,170,190,.32)}
#dbl{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;opacity:0;mix-blend-mode:screen}
#blood{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:4}
#flashf{position:fixed;inset:0;pointer-events:none;z-index:7;opacity:0;background-size:contain;background-position:center;background-repeat:no-repeat;background-color:#000}
#view{transition:filter .4s}`;
  document.head.appendChild(css);
  const camBtn = document.createElement('button'); camBtn.className = 'rb'; camBtn.id = 'cambtn'; camBtn.textContent = 'Behind'; camBtn.setAttribute('aria-label', 'Front camera: look behind you');
  document.body.appendChild(camBtn);
  const dbl = document.createElement('canvas'); dbl.id = 'dbl'; document.body.appendChild(dbl);
  const blood = document.createElement('canvas'); blood.id = 'blood'; document.body.appendChild(blood);
  const flashEl = document.createElement('div'); flashEl.id = 'flashf'; document.body.appendChild(flashEl);
  const bctx = blood.getContext('2d');
  function sizeOverlays() { const s = Math.min(1, 900 / Math.max(innerWidth, innerHeight)); blood.width = Math.round(innerWidth * s); blood.height = Math.round(innerHeight * s); dbl.width = Math.round(innerWidth / 3); dbl.height = Math.round(innerHeight / 3); }
  sizeOverlays(); addEventListener('resize', sizeOverlays);

  // ------------------------------------------------------------------ sound (synthesised on the game's own context)
  const AC = () => (A.context && A.context.state === 'running') ? A.context : null;
  let noiseBuf = null;
  function noise() { const c = AC(); if (!c) return null; if (!noiseBuf) { noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return noiseBuf; }
  // pan/gain for a world point relative to where Mara faces
  function place(x, z) {
    const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz) || .01;
    const rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);            // camera right vector in xz
    const pan = Math.max(-1, Math.min(1, (dx * rx + dz * rz) / d));
    return { pan, g: 1 / (1 + d * .45), behind: ((dx * -Math.sin(P.yaw) + dz * -Math.cos(P.yaw)) / d) < -.3 };
  }
  function out(pan, g) { const c = AC(); const p = c.createStereoPanner(); p.pan.value = pan; const v = c.createGain(); v.gain.value = g; v.connect(p); p.connect(c.destination); return v; }
  function clap(x, z, loud = 1) {
    const c = AC(); if (!c) return; const s = place(x, z), t = c.currentTime + .01;
    const o = out(s.pan, loud * s.g * (s.behind ? .8 : 1));
    for (const k of [0, .011, .024]) { const b = c.createBufferSource(); b.buffer = noise(); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100 + Math.random() * 400; f.Q.value = 1.2; const g = c.createGain();
      g.gain.setValueAtTime(0, t + k); g.gain.linearRampToValueAtTime(1.4, t + k + .002); g.gain.exponentialRampToValueAtTime(.001, t + k + (k > .02 ? .16 : .03)); b.connect(f); f.connect(g); g.connect(o); b.start(t + k, Math.random()); b.stop(t + k + .2); }
  }
  function whisper(pan = .9, dur = 1.8, g0 = .5) {
    const c = AC(); if (!c) return; const t = c.currentTime + .02, o = out(pan, g0);
    const b = c.createBufferSource(); b.buffer = noise(); const f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(); f1.type = f2.type = 'bandpass'; f1.Q.value = 6; f2.Q.value = 8;
    const g = c.createGain(); g.gain.setValueAtTime(0, t);
    // syllables: a breathy name in three soft pushes
    [[0, .35], [.45, .3], [.9, .7]].forEach(([a, l]) => { g.gain.linearRampToValueAtTime(.7, t + a + .06); g.gain.linearRampToValueAtTime(.08, t + a + l); });
    g.gain.linearRampToValueAtTime(0, t + dur);
    f1.frequency.setValueAtTime(700, t); f1.frequency.linearRampToValueAtTime(1300, t + .4); f1.frequency.linearRampToValueAtTime(500, t + .9); f1.frequency.linearRampToValueAtTime(1100, t + dur);
    f2.frequency.setValueAtTime(2400, t); f2.frequency.linearRampToValueAtTime(3100, t + dur);
    const m = c.createGain(); m.gain.value = .6; b.connect(f1); b.connect(f2); f1.connect(g); f2.connect(m); m.connect(g); g.connect(o); b.start(t); b.stop(t + dur + .1);
  }
  function bellTone(t, f, dur, g0, o) {
    const c = AC(); for (const [m, a] of [[1, 1], [2.01, .45], [2.76, .35], [5.4, .18], [.5, .5]]) { const os = c.createOscillator(), g = c.createGain(); os.frequency.value = f * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(g0 * a, t + .01); g.gain.exponentialRampToValueAtTime(.0005, t + dur * (1.2 - m * .1)); os.connect(g); g.connect(o); os.start(t); os.stop(t + dur * 1.3); }
  }
  function chime(n = 1, gap = 1.1) { const c = AC(); if (!c) return; const o = out(0, .55); for (let i = 0; i < n; i++) bellTone(c.currentTime + .02 + i * gap, 98 + (i % 2) * .7, 4.5, .5, o); }
  // the waltz: a music box in 3/4, slightly out of tune, with a low pad. Our own melody.
  const WALTZ = [64, 67, 71, 72, 71, 67, 64, 62, 64, 67, 69, 67, 64, 60, 62, 64, 67, 71, 74, 72, 71, 69, 67, 64, 62, 60, 62, 64, 59, 60];
  let waltz = null;
  function waltzStart(behindX, behindZ, gain = .32) {
    const c = AC(); if (!c || waltz) return; const o = c.createGain(); o.gain.value = gain; const p = c.createStereoPanner(); o.connect(p); p.connect(c.destination);
    const pad = c.createOscillator(), pg = c.createGain(); pad.type = 'sawtooth'; pad.frequency.value = 55; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240; pg.gain.value = .05; pad.connect(lp); lp.connect(pg); pg.connect(o); pad.start();
    let i = 0; const beat = .42; let nextT = c.currentTime + .05;
    const id = setInterval(() => { const cc = AC(); if (!cc || !waltz) return; if (behindX !== undefined) { const s = place(behindX, behindZ); p.pan.value = s.pan; }
      while (nextT < cc.currentTime + .3) { const midi = WALTZ[i % WALTZ.length] + (Math.random() < .08 ? -1 : 0), f = 440 * Math.pow(2, (midi - 69) / 12) * (1 + Math.sin(i * .7) * .006);
        const os = cc.createOscillator(), g = cc.createGain(); os.type = 'triangle'; os.frequency.value = f; g.gain.setValueAtTime(0, nextT); g.gain.linearRampToValueAtTime(i % 3 === 0 ? .5 : .32, nextT + .005); g.gain.exponentialRampToValueAtTime(.001, nextT + 1.1); os.connect(g); g.connect(o); os.start(nextT); os.stop(nextT + 1.2);
        if (i % 3 === 0) { const b = cc.createOscillator(), bg = cc.createGain(); b.type = 'sine'; b.frequency.value = f / 4; bg.gain.setValueAtTime(.25, nextT); bg.gain.exponentialRampToValueAtTime(.001, nextT + .9); b.connect(bg); bg.connect(o); b.start(nextT); b.stop(nextT + 1); }
        nextT += beat * (1 + Math.sin(i * .37) * .05); i++; } }, 100);
    waltz = { stop(abrupt) { clearInterval(id); const cc = AC(); if (cc) { o.gain.setTargetAtTime(0, cc.currentTime, abrupt ? .01 : .4); } setTimeout(() => { try { pad.stop(); } catch (_) {} o.disconnect(); }, 1500); waltz = null; } };
  }

  // ------------------------------------------------------------------ Mara's face (2D, underlit by the phone)
  const FW = 256, FH = 320, faceC = document.createElement('canvas'), warpC = document.createElement('canvas'), warpC2 = document.createElement('canvas');
  faceC.width = warpC.width = warpC2.width = FW; faceC.height = warpC.height = warpC2.height = FH;
  function drawFace(o) {           // o: { blink 0..1, smile 0..1, look -1..1, gentle }
    const c = faceC.getContext('2d'); c.clearRect(0, 0, FW, FH);
    const cx = FW / 2;
    // hair up for nights, a dark mass
    c.fillStyle = '#070505'; c.beginPath(); c.ellipse(cx, 92, 92, 84, 0, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(cx + 8, 26, 46, 34, .2, 0, Math.PI * 2); c.fill();
    // neck and scrub collar
    let g = c.createLinearGradient(0, 230, 0, FH); g.addColorStop(0, '#2b1810'); g.addColorStop(1, '#0d0806'); c.fillStyle = g; c.fillRect(cx - 38, 228, 76, 70);
    c.fillStyle = '#1d3a3a'; c.beginPath(); c.moveTo(0, FH); c.lineTo(cx - 70, 268); c.lineTo(cx, 300); c.lineTo(cx + 70, 268); c.lineTo(FW, FH); c.fill();
    // face, lit from below: bright chin and cheeks underside, dark brow
    g = c.createRadialGradient(cx, 250, 10, cx, 170, 150); g.addColorStop(0, '#8a6450'); g.addColorStop(.35, '#4e3022'); g.addColorStop(.75, '#1d110b'); g.addColorStop(1, '#090504');
    c.fillStyle = g; c.beginPath(); c.ellipse(cx, 160, 74, 98, 0, 0, Math.PI * 2); c.fill();
    // eye sockets
    c.fillStyle = 'rgba(5,2,1,.85)'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(cx + s * 28, 140, 22, 15, s * .08, 0, Math.PI * 2); c.fill(); }
    // eyes: wet, small, catching the screen glow
    for (const s of [-1, 1]) {
      const ex = cx + s * 28, ey = 142, open = 1 - o.blink;
      if (open > .05) { c.save(); c.beginPath(); c.ellipse(ex, ey, 13, 7 * open, 0, 0, Math.PI * 2); c.clip();
        c.fillStyle = '#b9b3a6'; c.fillRect(ex - 14, ey - 8, 28, 16); c.fillStyle = '#120a06'; c.beginPath(); c.arc(ex + o.look * 6, ey, 6.2, 0, Math.PI * 2); c.fill();
        c.fillStyle = 'rgba(220,240,255,.9)'; c.fillRect(ex + o.look * 6 + 1, ey + 2, 2, 2); c.restore(); }
      c.strokeStyle = 'rgba(10,5,3,.9)'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(ex - 14, ey - 7 * open + 1); c.quadraticCurveTo(ex, ey - 9 * open, ex + 14, ey - 7 * open + 1); c.stroke();
    }
    // nose: lit nostrils from below, shadowed bridge
    g = c.createLinearGradient(0, 150, 0, 196); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(160,120,96,.55)'); c.fillStyle = g; c.beginPath(); c.moveTo(cx - 9, 150); c.lineTo(cx - 17, 192); c.lineTo(cx + 17, 192); c.lineTo(cx + 9, 150); c.fill();
    c.fillStyle = '#0b0604'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(cx + s * 7, 192, 4.5, 2.5, 0, 0, Math.PI * 2); c.fill(); }
    // mouth: a line, or the smile that is too wide
    const sm = o.smile, w = 24 + sm * 40, up = sm * 18;
    c.fillStyle = '#150806'; c.beginPath(); c.moveTo(cx - w, 220 - up); c.quadraticCurveTo(cx, 226 + sm * 14, cx + w, 220 - up); c.quadraticCurveTo(cx, 229 + sm * 26, cx - w, 220 - up); c.fill();
    if (sm > .3 && !o.gentle) { c.fillStyle = `rgba(200,190,160,${(sm - .3) * .9})`; for (let k = -5; k <= 5; k++) c.fillRect(cx + k * (w / 6) - 2, 224 + sm * 6 - Math.abs(k) * 1.2, 4, 5 + sm * 4); }
    c.fillStyle = 'rgba(170,120,100,.35)'; c.beginPath(); c.ellipse(cx, 232 + sm * 12, 14, 4, 0, 0, Math.PI * 2); c.fill();
  }
  // sag pulls the lower face down and one side lower than the other; twist shears rows in slow waves
  function warpFace(sag, twist, t) {
    const a = warpC.getContext('2d'); a.clearRect(0, 0, FW, FH);
    for (let y = 0; y < FH; y += 3) {
      const below = Math.max(0, y - 120) / 200, dy = sag * 70 * Math.pow(below, 1.5), dx = twist * 18 * Math.sin(y * .045 + t * 1.7) * (0.3 + below);
      a.drawImage(faceC, 0, y, FW, 3, dx, y + dy, FW, 3 + sag * 2.2 * below);
    }
    const b = warpC2.getContext('2d'); b.clearRect(0, 0, FW, FH);
    for (let x = 0; x < FW; x += 3) {
      const side = (x - FW / 2) / (FW / 2), droop = sag * (side < 0 ? 26 : 8) * Math.abs(side) + sag * 6 * Math.sin(x * .09 + t);
      b.drawImage(warpC, x, 0, 3, FH, x, droop, 3, FH);
    }
    return warpC2;
  }
  function faceLevel() { const m = mech(); const s = m ? m.sleep : 0; return Math.min(1, s * .55 + Math.max(0, F.denial || 0) * .07 + (G.night - 1) * .07 + P.fear * .15 + (D.ball ? .3 : 0)); }

  // ------------------------------------------------------------------ the front camera
  const rearCam = new THREE.PerspectiveCamera(66, 9 / 16, .05, 45); rearCam.layers.enable(3);
  const RW = 135, RH = 240, rt = new THREE.WebGLRenderTarget(RW, RH), px = new Uint8Array(RW * RH * 4);
  const rearC = document.createElement('canvas'); rearC.width = RW; rearC.height = RH; const rearX = rearC.getContext('2d'), rearImg = rearX.createImageData(RW, RH);
  const GAM = new Uint8Array(256); for (let i = 0; i < 256; i++) GAM[i] = Math.min(255, Math.round(Math.pow(i / 255, .55) * 255 * 1.15));
  const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), flipQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  function setCam(on, auto) {
    if (on && G.battery <= 0) return;
    D.cam = on; camBtn.classList.toggle('on', on); D.camT = 0;
    if (on) { D.wasRaised = G.raised; ctx.togglePhone(true); G.view = 'cam'; if (D.behindArmed || (Math.random() < .12 + faceLevel() * .2 && !G.chase && G.night >= 2)) armBehind(); }
    else { if (G.view === 'cam') G.view = 'home'; if (D.behindFig) { D.behindFig.visible = false; }
      if (!auto && D.wasRaised === false && G.raised && !G.choice) ctx.togglePhone(false); D.wasRaised = undefined; }   // B again: the phone goes back down if B raised it
    ctx.drawPhone();
  }
  camBtn.onclick = e => { e.stopPropagation(); A.unlock && A.unlock(); if (!G.paused) setCam(!D.cam); };
  addEventListener('keydown', e => { if (e.code === 'KeyB' && !G.paused && !e.repeat && !document.body.classList.contains('sc-lock')) setCam(!D.cam); });
  function renderRear() {
    camera.getWorldPosition(tmpV); camera.getWorldQuaternion(tmpQ);
    rearCam.position.copy(tmpV); rearCam.quaternion.copy(tmpQ).multiply(flipQ); rearCam.rotateX(-.06);
    rearCam.position.y -= .25;
    // sit up to 35 cm behind her head, but never through a wall at her back (it used to look out of the far side)
    { const w = world(), bx = Math.sin(P.yaw), bz = Math.cos(P.yaw); let back = .35;
      if (w && w.collide) for (let d = .05; d <= .35 + 1e-6; d += .05) { const x = tmpV.x + bx * d, z = tmpV.z + bz * d, c = w.collide(x, z, .12); if (Math.abs(c.x - x) + Math.abs(c.z - z) > 1e-3) { back = Math.max(0, d - .05); break; } }
      rearCam.translateZ(-back); }
    // the world culls cells outside the forward view: show everything for this one render
    const wr = scene.getObjectByName('lullaby-world'), hidden = [];
    if (wr) for (const ch of wr.children) if (!ch.visible) { hidden.push(ch); ch.visible = true; }
    const prevRT = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(scene, rearCam); renderer.setRenderTarget(prevRT);
    for (const ch of hidden) ch.visible = false;
    renderer.readRenderTargetPixels(rt, 0, 0, RW, RH, px);
    const d = rearImg.data;
    for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) { const s = ((RH - 1 - y) * RW + (RW - 1 - x)) * 4, o = (y * RW + x) * 4; const n = (Math.random() - .5) * 18;
      d[o] = Math.max(0, Math.min(255, GAM[px[s]] + n)); d[o + 1] = Math.max(0, Math.min(255, GAM[px[s + 1]] + n)); d[o + 2] = Math.max(0, Math.min(255, GAM[px[s + 2]] + n)); d[o + 3] = 255; }
    rearX.putImageData(rearImg, 0, 0);
  }
  function drawCam(c, W, H) {
    if (G.battery <= 0) { setCam(false, true); return false; }
    c.imageSmoothingEnabled = true; c.drawImage(rearC, 0, 0, W, H);
    // the face fills the lower half, mirrored like a selfie
    const lv = faceLevel(), t = D.t;
    const blinking = $('lids') && $('lids').className.includes('shut');
    const mirrorBlink = lv > .55 ? 0 : (blinking ? 1 : D.faceBlink > 0 ? 1 : 0);   // past a point she stops blinking when you do
    drawFace({ blink: mirrorBlink, smile: Math.max(D.smile, lv > .8 ? .15 : 0), look: D.eyeSide, gentle: G.gentle });
    const img = warpFace(G.gentle ? lv * .4 : lv, (G.gentle ? .3 : 1) * Math.max(0, lv - .25) * 1.3, t);
    const fw = W * 1.08, fh = fw * FH / FW, fx = (W - fw) / 2 + Math.sin(t * .9) * 6, fy = H - fh * .86 + Math.sin(t * 1.3) * 5;
    c.save(); c.globalAlpha = .96; c.drawImage(img, fx, fy, fw, fh); c.restore();
    // screen glow falloff and grain
    const g = c.createRadialGradient(W / 2, H * .75, 60, W / 2, H * .6, H * .7); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.55)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(232,238,228,.8)'; c.font = '600 26px system-ui'; c.textAlign = 'center'; c.fillText('● FRONT CAMERA', W / 2, 96); c.textAlign = 'left';
    return true;
  }
  // somebody standing behind her: only the camera can see them (layer 3)
  function armBehind() {
    D.behindArmed = false;
    if (!D.behindFig) { D.behindFig = ctx.figure({ coat: 0x2a2f2c, skin: 0x8a8f86, h: G.night >= 3 ? 1.85 : 1.2, wet: true }); D.behindFig.traverse(o => o.layers.set(3)); scene.add(D.behindFig); }
    const b = D.behindFig, d = 3.4; const x = P.x + Math.sin(P.yaw) * d, z = P.z + Math.cos(P.yaw) * d; const c = world().collide(x, z, .3);
    b.position.set(c.x, P.fy || 0, c.z); b.rotation.y = Math.atan2(P.x - c.x, P.z - c.z); b.visible = true; b.userData.d = Math.hypot(c.x - P.x, c.z - P.z); b.userData.t = 0;
  }
  function behindTick(dt) {
    const b = D.behindFig; if (!b || !b.visible) return;
    if (!D.cam) { b.visible = false; return; }
    b.userData.t += dt;
    if (b.userData.t > 2.5) {                                     // it steps closer while you watch
      b.userData.d = Math.max(.55, b.userData.d - dt * .5); b.position.set(P.x + Math.sin(P.yaw) * b.userData.d, P.fy || 0, P.z + Math.cos(P.yaw) * b.userData.d); b.rotation.y = P.yaw + Math.PI;
      D.eyeSide = Math.max(-1, D.eyeSide - dt);                   // her eyes in the screen slide to look past you, at it
      if (b.userData.d <= .6) { b.visible = false; D.eyeSide = 0; shock(G.night >= 3 ? 'face' : null, .85); api.fear(.4); ctx.sub('(right behind you, a wet breath)', '', 2); setTimeout(() => setCam(false), 400); }
    }
  }

  // ------------------------------------------------------------------ flashes, shocks
  let flashURL = null;
  function flashImage() {
    drawFace({ blink: 0, smile: 1, look: 0, gentle: false }); const img = warpFace(1, 1.4, D.t + 2);
    const c = document.createElement('canvas'); c.width = FW; c.height = FH; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, FW, FH); x.filter = 'contrast(1.6) brightness(1.3)'; x.drawImage(img, 0, 0);
    return c.toDataURL('image/jpeg', .8);
  }
  function shock(kind, shake = .6) {
    G.shake = Math.max(G.shake || 0, shake); A.sting(kind === 'face' ? 'shock' : 'thump'); ctx.haptic([90, 40, 160]);
    D.lurch = 1;
    if (kind === 'face' && !G.gentle) { flashURL = flashImage(); flashEl.style.backgroundImage = `url(${flashURL})`; flashEl.style.opacity = '1'; setTimeout(() => { flashEl.style.opacity = '0'; }, 90); }
  }

  // ------------------------------------------------------------------ the dread director
  const INCIDENTS = {
    claps: { n: 1, async run() {
      const back = P.yaw + Math.PI + rnd(-.8, .8), d = 8; const x = P.x + Math.sin(back) * -d * -1, z = P.z + Math.cos(back) * d;
      clap(x, z, 1.1); await api.wait(.55); clap(x, z, 1.1); ctx.sub('(two claps, somewhere in the dark)', '', 2.2);
      await api.wait(rnd(5, 8)); if (G.chase || D.ball) return;
      const rx = P.x + Math.sin(P.yaw) * .5 + Math.cos(P.yaw) * .25, rz = P.z + Math.cos(P.yaw) * .5 - Math.sin(P.yaw) * .25;
      clap(rx, rz, 2.2); G.shake = Math.max(G.shake || 0, .45); D.lurch = .8; api.fear(.35); ctx.sub('(a clap, right behind your head)', '', 2.2);
      D.behindArmed = true; } },
    whisper: { n: 1, async run() { whisper(Math.random() < .5 ? -.95 : .95, 1.9, .55); api.fear(.2); ctx.sub('(someone says your name, very close)', '', 2.4); } },
    flash: { n: 2, async run() { if (G.gentle) return INCIDENTS.whisper.run(); api.flicker(1.4); await api.wait(.5); shock('face', .3); api.fear(.25); } },
    musicbox: { n: 1, async run() {
      const bx = P.x + Math.sin(P.yaw) * 6, bz = P.z + Math.cos(P.yaw) * 6, y0 = P.yaw; waltzStart(bx, bz, .14); ctx.sub('(a music box, behind you)', '', 2.4);
      for (let k = 0; k < 40; k++) { await api.wait(.25); let dy = Math.abs(((P.yaw - y0 + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI); if (dy > 2.2) break; }
      waltz && waltz.stop(true); await api.wait(1.6); clap(P.x + Math.sin(P.yaw + Math.PI) * .5, P.z + Math.cos(P.yaw + Math.PI) * .5, 1.6); api.fear(.3); } },
    knock: { n: 1, async run() { const lost = mech() ? mech().lostList() : []; const p = lost.length ? world().places[lost[0]] : { x: P.x + Math.sin(P.yaw) * 5, z: P.z + Math.cos(P.yaw) * 5 };
      for (let k = 0; k < 3; k++) { A.playAt('knock', p.x, p.z); await api.wait(.55); } ctx.sub(lost.length ? '(three knocks, from inside ' + mech().names[lost[0]] + ')' : '(three knocks)', '', 2.4); api.fear(.2); } },
  };
  async function runIncident() {
    const pool = Object.keys(INCIDENTS).flatMap(k => Array(INCIDENTS[k].n).fill(k)).filter(k => G.night >= 2 || k === 'whisper' || k === 'flash' || k === 'knock');
    const k = pool[Math.floor(Math.random() * pool.length)]; D.incident = k; window.__dreadLog = (window.__dreadLog || []).concat(k + '@' + G.night);
    A.hush && A.hush(rnd(9, 14)); A.frogs && A.frogs(false);           // dead air first
    await api.wait(rnd(6, 10));
    if (!G.chase && !D.ball) await INCIDENTS[k].run();
    A.frogs && A.frogs(null); D.incident = null;
  }
  function directorTick(dt) {
    if (G.night >= 5 || D.ball || G.chase || D.incident) return;
    D.quietFor = P.fear < .45 ? D.quietFor + dt : 0;
    D.next -= dt;
    if (D.next <= 0 && D.quietFor > 10 && !G.raised) { D.next = rnd(110, 200) / (1 + (G.night - 1) * .15); runIncident(); }
  }
  // the bed: hide under it long enough and it bucks
  function bedTick(dt) {
    const h = ctx.hideSpot(); if (!h || h.kind !== 'bed' || G.night < 2 || D.bedDone || G.chase) { D.bedT = 0; return; }
    D.bedT += dt; if (D.bedT < 6) return; D.bedDone = Math.random() < .55 ? true : 'skip'; if (D.bedDone === 'skip') return;
    (async () => { ctx.sub('(the mattress above you pushes down. Then again. Harder)', '', 2.6);
      for (let k = 0; k < 7; k++) { G.shake = 1.1; A.sting('thump'); ctx.haptic([60]); api.fear(.12); await api.wait(.18 + Math.random() * .25); }
      await api.wait(.6); ctx.hideExit(); ctx.sub('You are out on the floor before you decide to be. The bed is empty. The sheet is still moving.', '', 3); })();
  }

  // ------------------------------------------------------------------ the Red Death ball
  let bloodRain = null;
  const drops = [];
  function rainMesh() {
    const N = 900, pos = new Float32Array(N * 6); for (let i = 0; i < N; i++) { const x = rnd(-9, 9), y = rnd(0, 5), z = rnd(-9, 9); pos.set([x, y, z, x, y - .28, z], i * 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: G.gentle ? 0x1a2420 : 0x6a0606, transparent: true, opacity: .85, fog: false }));
  }
  function lensDrop(big) { drops.push({ x: Math.random() * blood.width, y: Math.random() * blood.height * (big ? .5 : 1), r: (big ? rnd(10, 26) : rnd(3, 9)) * blood.width / 900, v: rnd(8, 40), life: rnd(4, 9), t: 0 }); }
  function bloodTick(dt, on) {
    const c = bctx, W = blood.width, H = blood.height;
    if (on && Math.random() < dt * 9) lensDrop(Math.random() < .2);
    if (!drops.length && !on) { if (D.bloodFade > 0) { D.bloodFade = Math.max(0, D.bloodFade - dt * .25); blood.style.opacity = D.bloodFade; if (!D.bloodFade) c.clearRect(0, 0, W, H); } return; }
    blood.style.opacity = on ? 1 : (D.bloodFade = Math.max(0, (D.bloodFade || 1) - dt * .12));
    const col = G.gentle ? [30, 40, 36] : [92, 4, 4];
    c.globalCompositeOperation = 'destination-out'; c.fillStyle = `rgba(0,0,0,${Math.min(.2, dt * .5)})`; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over';
    for (let i = drops.length - 1; i >= 0; i--) { const d = drops[i]; d.t += dt; const vy = d.v * dt * (1 + d.r * .05);
      c.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},.55)`; c.beginPath(); c.ellipse(d.x + Math.sin(d.t * 3 + d.r) * .6, d.y, d.r * (d.t < .15 ? .9 : .32), d.r * (d.t < .15 ? .9 : .45) + Math.min(vy, 3) * .5, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = `rgba(${col[0] + 70},${col[1] + 20},${col[2] + 20},.25)`; c.beginPath(); c.arc(d.x - d.r * .2, d.y - d.r * .2, d.r * .18, 0, Math.PI * 2); c.fill();
      d.y += vy; d.r *= 1 - dt * .05; if (d.t > d.life || d.y > H + 20) drops.splice(i, 1); }
    // the film slowly darkens toward the edges while it rains
    if (on) { const g = c.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, H * .85); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(${col[0] * .6 | 0},0,0,${.02 * dt * 30})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  }
  function makeDancer() {
    const f = ctx.figure({ coat: 0x4a0808, skin: 0xe2d8c4, h: 1.72 + Math.random() * .12 });
    const mask = f.userData.head; if (mask) { mask.scale.set(1.15, 1.25, .8); mask.material = new THREE.MeshBasicMaterial({ color: 0xd9d2c0, fog: false }); }
    scene.add(f); return f;
  }
  async function ball() {
    if (D.ball || G.night >= 5) return;
    const B = D.ball = { pairs: [], strikes: 0, chimes: 0, phase: 'in', t: 0, stillT: 0, grace: 0, fogC: new THREE.Color(0x3a0405), bg: new THREE.Color(0x120203), lastPos: { x: P.x, z: P.z } };
    F.balls = (F.balls || 0) + 1; ctx.pauseHunt(true);
    const lids = $('lids'); lids && (lids.className = 'shut heavy'); A.hush && A.hush(40);
    await api.wait(1.4);
    // pairs of dancers in a loose ring
    for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2 + rnd(-.2, .2), r = rnd(3.5, 7.5); const c = world().collide(P.x + Math.cos(a) * r, P.z + Math.sin(a) * r, .6);
      B.pairs.push({ a: makeDancer(), b: makeDancer(), x: c.x, z: c.z, spin: rnd(0, 6), sp: rnd(1.4, 2.1), frozen: false, close: 0 }); }
    bloodRain = rainMesh(); scene.add(bloodRain);
    lids && (lids.className = ''); ctx.sub(['The day room lights are red. Somebody is playing a waltz.', 'Everyone is wearing a mask. Everyone is dancing.'], '', 3);
    waltzStart(); B.phase = 'dance'; B.t = rnd(9, 12);
    await api.wait(4); ctx.sub(['When the clock strikes, stand still.', 'Until then, keep moving.'], '', 3);
    await new Promise(res => { B.done = res; });
    // out
    waltz && waltz.stop(true); for (const p of B.pairs) { scene.remove(p.a); scene.remove(p.b); } scene.remove(bloodRain); bloodRain = null;
    D.ball = null; ctx.pauseHunt(false); lids && (lids.className = '');
  }
  function ballTick(dt) {
    const B = D.ball; if (!B) return; B.t -= dt;
    // red fog wins over the world's own fog this frame
    if (scene.fog) { scene.fog.color.lerp(B.fogC, Math.min(1, dt * 3)); scene.fog.density += (.11 - scene.fog.density) * Math.min(1, dt * 2); } if (scene.background && scene.background.isColor) scene.background.lerp(B.bg, Math.min(1, dt * 3));
    if (bloodRain) { bloodRain.position.set(P.x, (P.fy || 0), P.z); const a = bloodRain.geometry.attributes.position, arr = a.array, fall = dt * 7; for (let i = 0; i < arr.length; i += 6) { arr[i + 1] -= fall; arr[i + 4] -= fall; if (arr[i + 4] < 0) { arr[i + 1] += 5; arr[i + 4] += 5; } } a.needsUpdate = true; }
    const moving = P.speed01 > .12;
    for (const p of B.pairs) {
      // keep the ring around you
      const d = Math.hypot(p.x - P.x, p.z - P.z);
      if (d > 11) { const a = P.yaw + Math.PI + rnd(-1.2, 1.2), r = rnd(4, 7); const c = world().collide(P.x - Math.sin(a) * r, P.z - Math.cos(a) * r, .6); p.x = c.x; p.z = c.z; }
      if (!p.frozen) p.spin += dt * p.sp;
      if (p.close > 0 && d > 1.3) { const s = Math.min(d - 1.2, dt * 1.6 * p.close); p.x += (P.x - p.x) / d * s; p.z += (P.z - p.z) / d * s; p.close = Math.max(0, p.close - dt * .3); }
      const ox = Math.cos(p.spin) * .32, oz = Math.sin(p.spin) * .32, fy = ctx.floorAt(p.x, p.z), bob = p.frozen ? 0 : Math.abs(Math.sin(p.spin * 1.5)) * .05;
      p.a.position.set(p.x + ox, fy + bob, p.z + oz); p.b.position.set(p.x - ox, fy + bob, p.z - oz);
      if (p.watch) { for (const f of [p.a, p.b]) f.rotation.y = Math.atan2(P.x - f.position.x, P.z - f.position.z); }
      else { p.a.rotation.y = -p.spin + Math.PI / 2; p.b.rotation.y = -p.spin - Math.PI / 2; }
      if (d < 1.15 && B.phase !== 'out') strike('“May I?” A gloved hand closes on your wrist.');
    }
    if (B.phase === 'dance') {
      B.stillT = moving ? 0 : B.stillT + dt;
      if (B.stillT > 3.5) { B.stillT = 0; const p = B.pairs.reduce((a, b) => Math.hypot(a.x - P.x, a.z - P.z) < Math.hypot(b.x - P.x, b.z - P.z) ? a : b); p.close = 1; ctx.sub('(a couple turns and waltzes toward you)', '', 1.8); }
      if (B.t <= 0) { B.phase = 'chime'; B.t = 4.6; B.grace = .9; B.chimes++; waltz && waltz.stop(true); chime(3, 1.15); for (const p of B.pairs) p.frozen = true; api.flicker(.3); }
    } else if (B.phase === 'chime') {
      B.grace -= dt;
      if (B.grace <= 0 && moving && !B.caughtThis) { B.caughtThis = true; for (const p of B.pairs) { p.watch = true; p.close = .7; } shock(null, .5); api.fear(.3); ctx.sub('(every mask turns to look at you)', '', 2.2); B.strikes++; if (B.strikes >= 3) return endBall(false); }
      if (B.t <= 0) {
        B.caughtThis = false; for (const p of B.pairs) { p.frozen = false; p.watch = false; }
        if (B.chimes >= 4) return endBall(true);
        B.phase = 'dance'; B.t = rnd(8, 12); waltzStart();
      }
    }
  }
  function strike(line) { const B = D.ball; if (!B || B.hit) return; B.hit = true; ctx.sub(line, '', 2.4); B.strikes++; shock('face', .8); for (const p of B.pairs) p.close = 0; const far = B.pairs.find(p => Math.hypot(p.x - P.x, p.z - P.z) < 1.4); if (far) { far.x += (far.x - P.x) * 3; far.z += (far.z - P.z) * 3; } setTimeout(() => { if (D.ball) D.ball.hit = false; }, 1500); if (B.strikes >= 3) endBall(false); }
  async function endBall(survived) {
    const B = D.ball; if (!B || B.phase === 'out') return; B.phase = 'out';
    waltz && waltz.stop(true); for (const p of B.pairs) { p.frozen = true; p.watch = true; }
    if (survived) {
      chime(12, .42); ctx.sub(['Midnight, twelve times.', 'Every mask turns to you at once.'], '', 3); await api.wait(5.2); shock('face', 1);
      await api.wait(.3); B.done(); ctx.sub(['The ward. Ordinary light. Your hands are clean.', 'The front of your dress is not.'], '', 3.2); P.sweat = Math.min(1, P.sweat + .3);
    } else {
      shock('face', 1.2); const lids = $('lids'); lids && (lids.className = 'shut heavy'); await api.wait(2.4); G.t += 15; G.battery = Math.max(0, G.battery - 10); P.fear = 1;
      B.done(); ctx.sub(['They danced you round and round until you fell.', 'Fifteen minutes are gone. Your mouth tastes of iron.'], '', 3.2);
    }
    D.bloodFade = 1;
  }

  // ------------------------------------------------------------------ surreal visuals
  function surrealLevel() { const m = mech(); const s = m ? m.sleep : 0; return Math.min(1, Math.max(0, s - .5) * 1.6 + Math.max(0, P.fear - .75) * 1.2 + (D.ball ? .7 : 0) + D.lurch * .5); }
  let lastFilter = '';
  function visualsTick(dt) {
    D.v += (surrealLevel() - D.v) * Math.min(1, dt * 1.5); D.lurch = Math.max(0, D.lurch - dt * .9);
    const v = D.v, t = D.t;
    const f = v < .03 ? '' : `hue-rotate(${(Math.sin(t * .23) * 28 * v).toFixed(1)}deg) saturate(${(1 + .5 * v).toFixed(2)}) blur(${(Math.max(0, Math.sin(t * 1.7)) * 1.4 * v).toFixed(2)}px)` + (D.ball && !G.gentle ? ` sepia(${(.25 * v).toFixed(2)})` : '');
    if (f !== lastFilter) { lastFilter = f; const el = $('view'); if (el) el.style.filter = f; }
    dbl.style.opacity = v > .25 ? Math.min(.38, (v - .25) * .6).toFixed(2) : '0';
    dbl.style.transform = `translate(${(Math.sin(t * .8) * 14 * v).toFixed(1)}px, ${(Math.cos(t * .63) * 6 * v).toFixed(1)}px) scale(${(1 + .02 * v).toFixed(3)})`;
  }
  // called after the main render: copy the frame for the double image (cheap, small)
  function afterRender() { if (D.v > .25) { const c = dbl.getContext('2d'); try { c.drawImage(renderer.domElement, 0, 0, dbl.width, dbl.height); } catch (_) {} } }
  function fov() { const v = D.v; return Math.sin(D.t * .7) * 5 * v + D.lurch * D.lurch * 16; }
  function camFx(cam) { const v = D.v; if (v > .02) { cam.rotation.z += Math.sin(D.t * .41) * .06 * v; cam.rotation.x += Math.sin(D.t * .29) * .015 * v; } }

  // ------------------------------------------------------------------ loop
  function tick(dt) {
    D.t += dt;
    if (D.faceBlink > 0) D.faceBlink -= dt; else if (Math.random() < dt * .25) D.faceBlink = .14;
    D.smile = Math.max(0, D.smile - dt * .8); if (D.cam && faceLevel() > .6 && Math.random() < dt * .06) D.smile = 1.4;
    if (D.cam) { G.battery = Math.max(0, G.battery - dt * .1); D.camDraw -= dt; if (D.camDraw <= 0) { D.camDraw = 1 / 12; renderRear(); ctx.drawPhone(); } if (!G.raised || G.view !== 'cam') setCam(false, true); }
    behindTick(dt); directorTick(dt); bedTick(dt); ballTick(dt);
  }
  function frameTick(dt) { bloodTick(dt, !!D.ball && D.ball.phase !== 'out'); visualsTick(dt); }   // runs even while paused
  function onNight() { D.bedDone = false; D.next = rnd(70, 130); D.quietFor = 0; if (D.cam) setCam(false, true); }
  window.__dread = { D, ball, runIncident, INCIDENTS, setCam, shock };
  return { tick, frameTick, afterRender, fov, camFx, drawCam, setCam, ball, onNight, get cam() { return D.cam; }, get ballOn() { return !!D.ball; } };
}
