// Two staged set pieces, built from simple figures, a few boxes and light tricks (no art assets).
//  nurse():      Night 3, a calm beat. A second night nurse, Adaeze, is at the end of the corridor. The lights go. In the strobe, Hale
//                takes her head off. Mara is locked in place. Then darkness, and she is gone: no body, a wet floor and a lanyard.
//  waterboard(): Night 5, the poolrooms. Behind a locked grate Mara watches Hale waterboard Graham Pell. Every button does nothing;
//                she can only look away, and looking away makes it worse (the glass stops muffling it). Hale talks to her through it.
// Gentle Mode: the nurse scene cuts to black on the blow (no head, no blood); the waterboarding is a frosted pane and sound only.
import * as THREE from 'three';

export function createScenes(ctx) {
  const { scene, camera, G, P, A, api } = ctx;
  const world = () => ctx.world();
  const $ = id => document.getElementById(id);
  const SC = { busy: false, slow: 1, state: '', log: [], objs: [], tok: G.tok, away: 0, lockYaw: null, head: null, hale: null, stage: null, stream: null };
  const rw = ms => new Promise(r => setTimeout(r, ms * SC.slow));
  const mark = s => { SC.state = s; SC.log.push(s); };
  const add = o => { scene.add(o); SC.objs.push(o); return o; };
  const mk = (geo, color, o = {}) => new THREE.Mesh(geo, new THREE.MeshStandardMaterial(Object.assign({ color, roughness: .8 }, o)));
  const fwdOf = a => ({ x: -Math.sin(a), z: -Math.cos(a) });

  // ------------------------------------------------------------------ DOM: strobe blackout, lock styling
  const css = document.createElement('style');
  css.textContent = `#scblack{position:fixed;inset:0;background:#000;pointer-events:none;z-index:6;opacity:0}body.sc-lock #phonebtn,body.sc-lock #torchbtn,body.sc-lock #crouchbtn,body.sc-lock #breathbtn,body.sc-lock #act,body.sc-lock #cambtn{pointer-events:none;opacity:.25}`;
  document.head.appendChild(css);
  const black = document.createElement('div'); black.id = 'scblack'; document.body.appendChild(black);
  const setBlack = (v, fade) => { black.style.transition = fade ? `opacity ${fade}s` : 'none'; black.style.opacity = v ? 1 : 0; };
  let nothingT = 0;
  addEventListener('keydown', e => { if (!G.lock) return; if (/^(Space|KeyF|KeyQ|KeyT|KeyE|KeyC|KeyM|KeyB|Digit\d|Enter)$/.test(e.code)) { e.stopImmediatePropagation(); e.preventDefault();
    if (SC.mode === 'grate' && performance.now() - nothingT > 6000) { nothingT = performance.now(); api.sub('The grate does not move. Nothing you press does anything.', '', 2.4); } } }, true);
  function lock(on) { G.lock = !!on; document.body.classList.toggle('sc-lock', !!on); if (on) { try { api.raise(false); } catch (_) {} } }

  // ------------------------------------------------------------------ sound (synthesised on the game's context)
  const AC = () => (A.context && A.context.state === 'running') ? A.context : null;
  let nb = null; const noise = () => { const c = AC(); if (!c) return null; if (!nb) { nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return nb; };
  let bus = null;                  // master: gain -> lowpass (the glass) -> pan -> out. Looking away opens the lowpass.
  function mkBus() { const c = AC(); if (!c || bus) return; const g = c.createGain(), lp = c.createBiquadFilter(), pn = c.createStereoPanner(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = .7; g.gain.value = .7; g.connect(lp); lp.connect(pn); pn.connect(c.destination); bus = { g, lp, pn }; }
  const dst = () => bus ? bus.g : (AC() && AC().destination);
  function nz(t, dur, type, f, q, gain, to) { const c = AC(); if (!c) return; const b = c.createBufferSource(); b.buffer = noise(); const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur); fl.Q.value = q; const g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + Math.min(.02, dur / 3)); g.gain.exponentialRampToValueAtTime(.0008, t + dur); b.connect(fl); fl.connect(g); g.connect(dst()); b.start(t, Math.random()); b.stop(t + dur + .05); }
  function tone(t, dur, f0, f1, gain, type = 'sine') { const c = AC(); if (!c) return; const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + .01); g.gain.exponentialRampToValueAtTime(.0005, t + dur); o.connect(g); g.connect(dst()); o.start(t); o.stop(t + dur + .05); }
  const snd = {
    strike() { const c = AC(); if (!c) return; const t = c.currentTime + .01; tone(t, .5, 70, 28, 1.3); nz(t, .35, 'lowpass', 900, 1, 1.4); nz(t, .03, 'highpass', 3500, 1, 1.2); nz(t + .02, .5, 'bandpass', 600, 3, .9, 140); tone(t + .05, .06, 220, 120, .8, 'square'); tone(t + .13, .05, 180, 90, .6, 'square'); },
    thud(g = 1) { const c = AC(); if (!c) return; const t = c.currentTime + .005; tone(t, .22, 95, 38, .9 * g, 'triangle'); nz(t, .12, 'lowpass', 500, 1, .6 * g); },
    ring(sec = 5) { const c = AC(); if (!c) return; const t = c.currentTime; for (const f of [3920, 4210]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.05, t + .05); g.gain.exponentialRampToValueAtTime(.0005, t + sec); o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + sec + .1); } },
    drag(sec = 2.6) { const c = AC(); if (!c) return; const t = c.currentTime + .01; nz(t, sec, 'bandpass', 260, 4, .55, 160); nz(t + .1, sec, 'lowpass', 700, 1, .25); },
    buzz(sec = 1) { const c = AC(); if (!c) return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = 100; g.gain.setValueAtTime(0, t); for (let i = 0; i < sec * 14; i++) g.gain.linearRampToValueAtTime(Math.random() < .5 ? .18 : .02, t + i / 14); g.gain.linearRampToValueAtTime(0, t + sec); o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + sec + .05); },
    pour(sec) { const c = AC(); if (!c) return; const t = c.currentTime + .02; nz(t, sec, 'bandpass', 2200, .8, .8, 1500); nz(t, sec, 'highpass', 4200, .7, .35); },
    splashOn(sec) { const c = AC(); if (!c) return; const t = c.currentTime; for (let i = 0; i < sec * 5; i++) nz(t + i / 5 + Math.random() * .1, .12, 'bandpass', 900 + Math.random() * 900, 2, .25); },
    choke(len = .8, gentle) { const c = AC(); if (!c) return; const t = c.currentTime + .01, o = c.createOscillator(), f1 = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(150 + Math.random() * 30, t); o.frequency.linearRampToValueAtTime(85, t + len); f1.type = 'bandpass'; f1.frequency.value = gentle ? 380 : 760; f1.Q.value = 5;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gentle ? .16 : .34, t + .06); g.gain.linearRampToValueAtTime(.001, t + len); lfo.frequency.value = 9 + Math.random() * 4; lg.gain.value = .12; lfo.connect(lg); lg.connect(g.gain);
      o.connect(f1); f1.connect(g); g.connect(dst()); o.start(t); lfo.start(t); o.stop(t + len + .05); lfo.stop(t + len + .05); nz(t, len, 'bandpass', 420, 3, .35, 260); },
    gasp(gentle) { const c = AC(); if (!c) return; const t = c.currentTime + .01; nz(t, .45, 'bandpass', 500, 2, gentle ? .4 : .9, 2400); tone(t + .38, .5, 240, 120, gentle ? .08 : .2, 'sawtooth'); },
    sob(gentle) { const c = AC(); if (!c) return; const t = c.currentTime + .01; for (let i = 0; i < 4; i++) tone(t + i * .26, .2, 190 - i * 8, 150, gentle ? .05 : .11, 'sawtooth'); },
  };

  // ------------------------------------------------------------------ small helpers
  const ray = new THREE.Raycaster(); ray.camera = camera; ray.params.Points = { threshold: 0 }; ray.params.Line = { threshold: 0 };
  // how far you can see along heading a at chest height: walls via world.collide, furniture and glass-less obstacles via a ray into the scene
  function freeLen(a, max = 12, x0 = P.x, z0 = P.z, useRay = false) { const f = fwdOf(a), w = world(); let L = 0; for (let d = .7; d <= max; d += .7) { const x = x0 + f.x * d, z = z0 + f.z * d, c = w.collide(x, z, .3); if (Math.abs(c.x - x) + Math.abs(c.z - z) > 1e-3) break; L = d; }
    if (useRay && L > 0) { for (const h of [1.3]) { ray.set(new THREE.Vector3(x0, (P.fy || 0) + h, z0), new THREE.Vector3(f.x, 0, f.z)); ray.far = L + 1;
        let hits = []; try { hits = ray.intersectObjects(scene.children, true); } catch (_) {}
        for (const it of hits) { if (it.distance < 1.1) continue; const o = it.object, m = o.material; if (!o.visible || o.isPoints || o.isLine || o.isSprite || o.isLight || (m && (m.transparent && m.opacity < .9 || m.visible === false))) continue; if (SC.objs.some(q => q === o || q.children.includes(o))) continue; L = Math.min(L, it.distance - .4); break; } } }
    return Math.max(0, L); }
  function bestDir(min) { const cands = []; for (let k = 0; k <= 12; k++) for (const s of k ? [1, -1] : [1]) { const a = P.yaw + s * k * .3; cands.push({ a, k, L: freeLen(a), }); }
    cands.sort((u, v) => (Math.min(v.L, 11) - v.k * .35) - (Math.min(u.L, 11) - u.k * .35)); let best = null;
    for (const c of cands.slice(0, 5)) { c.L = freeLen(c.a, 12, P.x, P.z, true); c.sc = Math.min(c.L, 11) - c.k * .35; if (!best || c.sc > best.sc) best = c; }
    return best && best.L >= min ? best : null; }
  const hl = (h, pose) => { if (!h || !h.setPose) return; h.setPose(pose); h.update(.35, { look: camera.position }); h.update(.35, { look: camera.position }); };
  function dropHale() { if (SC.hale) { SC.hale.dispose ? SC.hale.dispose() : scene.remove(SC.hale.g); SC.hale = null; } }
  function cleanup(all) { for (const o of SC.objs.splice(0)) { if (!all && o.userData.keep) { SC.objs.push(o); continue; } scene.remove(o); o.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose && m.material.dispose(); }); } }
  const ease = s => 1 - Math.pow(1 - s, 3);
  const redMat = () => new THREE.MeshStandardMaterial({ color: 0x5c0707, roughness: .12, metalness: .1, emissive: 0x1a0000 });

  // ------------------------------------------------------------------ SCENE 1: Nurse Adaeze
  async function nurse(opts = {}) {
    if (SC.busy || G.chase) return false; SC.busy = true; let D = null; const tk0 = G.tok;
    for (let i = 0; i < 40 && !D && tk0 === G.tok; i++) { if (!G.chase && !G.lock && (i === 0 || P.speed01 < .15)) D = bestDir(opts.min || 6.5); if (!D) await api.wait(4); }   // wait for a long clear view (a corridor)
    if (!D) { SC.busy = false; return false; }
     SC.mode = 'nurse'; const tok = G.tok, gentle = G.gentle; SC.tok = tok; mark('setup');
    try { api.haleGone && api.haleGone(); } catch (_) {}
    const f = fwdOf(D.a), dist = Math.max(2.5, Math.min(D.L - 1.6, 8.5)), fy = ctx.floorAt(P.x + f.x * dist, P.z + f.z * dist);
    const nx = P.x + f.x * dist, nz_ = P.z + f.z * dist, faceAway = Math.atan2(f.x, f.z), faceMara = Math.atan2(-f.x, -f.z);
    // Adaeze: scrubs the colour of a swimming pool, hair up, a lanyard and a clipboard
    const nur = ctx.figure({ coat: 0x4f8a8c, skin: 0x6b4630, h: 1.68 }); nur.position.set(nx, fy, nz_); nur.rotation.y = faceAway; add(nur);
    const hair = mk(new THREE.SphereGeometry(.125, 10, 8, 0, Math.PI * 2, 0, Math.PI * .62), 0x0b0706); hair.position.y = .05; hair.rotation.x = -.3; nur.userData.head.add(hair);
    const bun = mk(new THREE.SphereGeometry(.07, 8, 6), 0x0b0706); bun.position.set(0, .1, -.1); nur.userData.head.add(bun);
    const clip = mk(new THREE.BoxGeometry(.22, .3, .018), 0xb9a77a); clip.position.set(.24, 1.0, .16); clip.rotation.set(.2, 0, .1); nur.add(clip);
    const lan = new THREE.Group(); const strap = mk(new THREE.BoxGeometry(.03, .38, .01), 0x226a6a); strap.position.set(0, 1.18, .19); strap.rotation.x = .15; const card = mk(new THREE.BoxGeometry(.075, .105, .006), 0xe6e3d8, { roughness: .4 }); card.position.set(0, .96, .215); lan.add(strap, card); nur.add(lan);
    const stump = mk(new THREE.CylinderGeometry(.075, .085, .06, 10), 0x4a0505, { roughness: .2 }); stump.position.y = 1.5; stump.visible = false; nur.add(stump);
    const nl = add(new THREE.PointLight(0xffe2b0, 5, 7, 1.6)); nl.position.set(nx - f.x * 1.2, fy + 2.4, nz_ - f.z * 1.2);
    const key = add(new THREE.PointLight(0xdce8ff, 0, 22, 1.4)); key.position.set(P.x, fy + 2.6, P.z);  // the strobe: only lit in "lit" frames
    // she talks to you first
    SC.pull = D.a; await api.wait(.5); if (tok !== G.tok) return abort();
    nur.rotation.y = faceMara; mark('line1');
    await api.sub(['“Oh, thank God. I thought it was only me on nights.”', '“Are the heaters off for you too? It’s so wet in here.”'], 'Nurse Adaeze', 3.2);
    if (tok !== G.tok) return abort();
    mark('line2'); await api.sub(['“I’ve been telling the lift about my day. It’s a very good listener. Don’t tell Sister.”'], 'Nurse Adaeze', 3.4);
    nur.rotation.y = faceAway;                                       // she goes back to what she was doing, humming
    await api.wait(2.2); if (tok !== G.tok) return abort();
    // the lights go. You cannot move.
    lock(true); SC.lockYaw = D.a; P.pitch = -.04; A.hush && A.hush(14); api.flicker(3); snd.buzz(1.6); api.fear(.4); mark('flicker');
    await rw(1700); if (tok !== G.tok) return abort();
    const hale = SC.hale = ctx.makeHale(Math.max(3, G.night)); const hg = hale.g; hg.visible = false;
    const sx = -f.z * .5, sz = f.x * .5, hx = nx + f.x * 1.1 + sx, hz = nz_ + f.z * 1.1 + sz; hg.position.set(hx, fy, hz); hg.rotation.y = faceMara;
    const lite = (on, fx2, fz2, fy2) => { key.intensity = on ? 16 : 0; if (fx2 !== undefined) key.position.set(fx2, fy2, fz2); };
    const front = () => lite(true, P.x + f.x * (dist * .5) + (-f.z) * .4, P.z + f.z * (dist * .5) + f.x * .4, fy + 2.4);   // from Mara's side: faces lit
    const back = () => lite(true, nx + f.x * 4.5, nz_ + f.z * 4.5, fy + 1.6);                                                // from behind them: silhouettes
    const dark = (ms, label) => { setBlack(true); lite(false); mark(label); return rw(ms); };
    const lit = (ms, label) => { setBlack(false); mark(label); return rw(ms); };
    const headWorld = new THREE.Vector3();
    await dark(350, 'f1-dark'); hg.visible = true; hl(hale, 'idle'); hg.position.set(hx, fy, hz);
    front(); await lit(90, 'f2-hale-behind'); snd.thud(.4);
    await dark(260, 'f3-dark'); hl(hale, 'lunge'); hg.position.set(nx + f.x * .6 + sx * .3, fy, nz_ + f.z * .6 + sz * .3); nur.rotation.y = faceAway + .9;
    back(); await lit(90, 'f4-hands-up');
    if (gentle) {                                                    // Gentle Mode: cut away on the blow
      await dark(1, 'gentle-cut'); snd.thud(.7); await rw(500); snd.ring(5); dropHale(); mark('gentle-black'); await rw(3800); return finishNurse(nur, nx, nz_, fy, f, faceMara, true, tok);
    }
    await dark(130, 'f5-strike'); snd.strike(); G.shake = Math.max(G.shake || 0, 1); A.sting && A.sting('shock');
    // detach the head, throw it toward Mara
    const head = nur.userData.head; nur.updateMatrixWorld(true); scene.attach(head); SC.head = head; stump.visible = true; lan.visible = true;
    head.position.set(nx + f.x * .3, fy + 1.6, nz_ + f.z * .3); const hs = head.position.clone(); const ht = new THREE.Vector3(P.x + f.x * 3.5 + .5, fy + .13, P.z + f.z * 3.5); SC.rollT = 0; SC.roll = { from: hs, to: ht, t: 0, dur: 1.4, lastHop: 0, on: true };
    nur.rotation.x = .35; nur.rotation.y = faceAway;
    const blood = SC.blood = []; for (let i = 0; i < 18; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(.03 + Math.random() * .03, 6, 5), new THREE.MeshBasicMaterial({ color: 0x7a0808 })); m.position.set(nx, fy + 1.45, nz_); m.userData.v = new THREE.Vector3(f.x * (Math.random() * 2 - 1.2) + (Math.random() - .5) * 2, 1.5 + Math.random() * 2.5, f.z * (Math.random() * 2 - 1.2) + (Math.random() - .5) * 2); add(m); blood.push(m); }
    const pool = SC.pool = mk(new THREE.CircleGeometry(1, 24), 0x5c0707, { roughness: .06, metalness: .2, emissive: 0x1a0000 }); pool.rotation.x = -Math.PI / 2; pool.position.set(nx, fy + .012, nz_); pool.scale.setScalar(.05); add(pool);
    front(); await lit(70, 'f6-spray');
    await dark(190, 'f7-dark'); snd.thud(1.2); nur.rotation.x = Math.PI / 2 - .05; nur.position.y = fy + .2; hg.position.set(nx + f.x * 1.6 + sx, fy, nz_ + f.z * 1.6 + sz); hl(hale, 'idle'); hg.rotation.y = faceMara;
    back(); await lit(85, 'f8-silhouette');
    await dark(280, 'f9-dark'); snd.thud(.8); setTimeout(snd.thud, 220 * SC.slow); lite(false);
    key.position.set(P.x + f.x * 2.3 + .6, fy + 2.1, P.z + f.z * 2.3); lite(true, key.position.x, key.position.z, fy + 2.1); key.intensity = 12;
    await lit(160, 'f10-head-in-light');
    await dark(120, 'f11-dark'); hg.position.set(P.x + f.x * 1.6, fy, P.z + f.z * 1.6); hl(hale, 'lunge'); hg.rotation.y = faceMara; key.position.set(P.x + .5, fy + 2.3, P.z); key.intensity = 18;
    await lit(55, 'f12-hale-close');
    setBlack(true, 0); lite(false); mark('black'); dropHale(); snd.ring(6);
    return finishNurse(nur, nx, nz_, fy, f, faceMara, false, tok);
  }
  function abort() { setBlack(false); lock(false); SC.lockYaw = null; dropHale(); cleanup(true); SC.busy = false; SC.mode = ''; return false; }
  async function finishNurse(nur, nx, nz_, fy, f, faceMara, gentle, tok) {
    // the dark: the sound of something wet being dragged, and a line from nowhere
    mark('dark-hold'); const wasHead = SC.head; await rw(1800); snd.drag(2.8); await rw(1700);
    if (tok === G.tok) A.playAt && A.playAt('drip', nx, nz_);
    await rw(900);
    // lights back: no body, no blood. Wet floor, a lanyard.
    SC.roll = null; if (wasHead) { wasHead.parent && wasHead.parent.remove(wasHead); wasHead.geometry && wasHead.geometry.dispose(); SC.head = null; }
    for (const b of SC.blood || []) scene.remove(b); SC.blood = null;
    scene.remove(nur); SC.objs = SC.objs.filter(o => o !== nur); cleanup(false);
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(1.15, 28), new THREE.MeshStandardMaterial({ color: 0x0a1416, roughness: .04, metalness: .5, transparent: true, opacity: .85 })); puddle.rotation.x = -Math.PI / 2; puddle.position.set(nx, fy + .01, nz_); puddle.userData.keep = 1; add(puddle);
    const lg = new THREE.Group(); const lstrap = mk(new THREE.TorusGeometry(.16, .008, 4, 20), 0x226a6a); lstrap.rotation.x = -Math.PI / 2; lstrap.scale.y = 1.6; const lcard = mk(new THREE.BoxGeometry(.075, .006, .105), 0xe6e3d8, { roughness: .3 }); lcard.position.z = .27; lg.add(lstrap, lcard); lg.position.set(nx - f.x * .15, fy + .03, nz_ - f.z * .15); lg.rotation.y = 1.1; lg.userData.keep = 1; add(lg);
    const gl = new THREE.PointLight(0xcfe6e0, 1.2, 3, 1.5); gl.position.set(nx, fy + .8, nz_); gl.userData.keep = 1; add(gl);
    setBlack(false, .25); lock(false); SC.lockYaw = null; mark('after');
    api.fear(.3); G.flags.adaeze = 'taken';
    SC.busy = false; SC.mode = '';
    (async () => { await api.sub('“Sit down, love.”', 'Mr. Hale', 2.4); })();
    api.interact({ x: nx - f.x * .15, z: nz_ - f.z * .15 }, 'Pick up the lanyard', async () => { G.flags.lanyard = true; scene.remove(lg); await api.card('N. ADAEZE · Night Nurse · Ward C', 'A lanyard, the plastic full of water. Behind it a photo of a small boy with a missing tooth, the ink run into a blue cloud.<br><br>On the back, in biro: <i>If found: I am on nights. I am always on nights.</i>'); api.msg('ellie', ['who was that', 'i didnt know there was another nurse']); }, { r: 2.2 });
    return true;
  }

  // ------------------------------------------------------------------ SCENE 2: the grate (Night 5)
  async function waterboard() {
    if (SC.busy) return false; SC.busy = true; SC.mode = 'grate'; const tok = G.tok, gentle = G.gentle; SC.tok = tok; mark('gsetup'); SC.away = 0;
    const a = P.yaw, L0 = freeLen(a, 13), depth = Math.max(8, Math.min(12.5, L0 + 1.5)), fy = P.fy || ctx.floorAt(P.x, P.z);
    const hideStory = G.graham && G.graham.visible; if (G.graham) G.graham.visible = false;
    lock(true); mkBus(); if (bus) { bus.lp.frequency.value = 650; bus.g.gain.value = .75; }
    // flicker out, set the stage while it is dark
    api.flicker(1.4); snd.buzz(1.2); setBlack(true, .15); await rw(350);
    SC.hidden = []; for (const c of scene.children) { if (c === camera || c.isLight || c.name === 'lullaby-body' || SC.objs.includes(c)) continue; let n = 0; c.traverse(() => n++); if (n > 40 && c.visible) { c.visible = false; SC.hidden.push(c); } }   // the real hall would poke through: hide it, the set replaces it
    const st = SC.stage = new THREE.Group(); st.position.set(P.x, fy, P.z); st.rotation.y = a; add(st);
    // measure how wide the real passage is, and build the set just inside it so the real walls never poke through
    const fw = fwdOf(a), rt = { x: Math.cos(a), z: -Math.sin(a) }; let half = 4.5; for (const v of [1.5, 3.5, 5.5, 7.5]) for (const sg of [1, -1]) { let d = .2; for (; d < half; d += .2) { const x = P.x + fw.x * v + rt.x * sg * d, z = P.z + fw.z * v + rt.z * sg * d, c = world().collide(x, z, .15); if (Math.abs(c.x - x) + Math.abs(c.z - z) > 1e-3) break; } half = Math.min(half, d - .12); }
    const W = Math.max(2.1, Math.min(9, half * 2)), hu = Math.min(.8, W / 2 - .3), tile = 0x6b7c78;
    const box = mk(new THREE.BoxGeometry(W, 2.6, depth), 0x1d2928, { side: THREE.BackSide, roughness: .6, emissive: 0x0a1110 }); box.position.set(0, 1.3, -(.5 + depth / 2)); st.add(box);
    const fl = mk(new THREE.PlaneGeometry(W, 6.2), tile, { roughness: .3 }); fl.rotation.x = -Math.PI / 2; fl.position.set(0, .03, -(.5 + 3.1)); st.add(fl);
    const bas = mk(new THREE.PlaneGeometry(W, depth - 5.7), 0x0b2a2c, { roughness: .8 }); bas.rotation.x = -Math.PI / 2; bas.position.set(0, -1.6, -(6.2 + (depth - 5.7) / 2)); st.add(bas);
    const water = mk(new THREE.PlaneGeometry(W, depth - 5.7), 0x14484c, { roughness: .05, metalness: .3, emissive: 0x0b3a40, transparent: true, opacity: .88 }); water.rotation.x = -Math.PI / 2; water.position.set(0, -.3, -(6.2 + (depth - 5.7) / 2)); st.add(water);
    const lip = mk(new THREE.BoxGeometry(W, .3, .2), 0xc9d4cf, { roughness: .3 }); lip.position.set(0, -.12, -6.2); st.add(lip);
    // the grate: it is across the whole width. A chain and a padlock in the middle.
    const barM = new THREE.MeshStandardMaterial({ color: 0x2a2d2c, roughness: .5, metalness: .7 });
    for (let u = -W / 2 + .1; u <= W / 2; u += .22) { const b = new THREE.Mesh(new THREE.BoxGeometry(.035, 2.6, .035), barM); b.position.set(u, 1.3, -1.2); st.add(b); }
    for (const y of [.12, 1.95, 2.55]) { const r = new THREE.Mesh(new THREE.BoxGeometry(W, .06, .05), barM); r.position.set(0, y, -1.2); st.add(r); }
    const chain = new THREE.Mesh(new THREE.TorusGeometry(.09, .012, 5, 14), barM); chain.position.set(W * .3, 1.2, -1.18); st.add(chain); const lockB = mk(new THREE.BoxGeometry(.07, .09, .04), 0x8d7a3c, { metalness: .8, roughness: .35 }); lockB.position.set(W * .3, 1.08, -1.15); st.add(lockB);
    // glass behind it, and in Gentle Mode a frosted pane that shows nothing
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(W, 2.6), gentle ? new THREE.MeshBasicMaterial({ color: 0x4a5553 }) : new THREE.MeshStandardMaterial({ color: 0xcfe8e8, roughness: .05, transparent: true, opacity: .1 })); glass.position.set(0, 1.3, -1.35); st.add(glass);
    // lights: a hanging bulb on the chair, and the pool lamp under the water
    const spot = new THREE.SpotLight(0xffe9c8, 0, 14, .5, .6, 1.2); spot.position.set(0, 2.5, -3.4); spot.target.position.set(0, 0, -5.2); st.add(spot, spot.target);
    const uw = new THREE.PointLight(0x4cd6dc, 0, 12, 1.4); uw.position.set(0, -.9, -8.5); st.add(uw);
    const fill = new THREE.PointLight(0x9fb8b2, 0, 14, 1.8); fill.position.set(0, 2.3, -6.5); st.add(fill);
    // the chair, Graham, the cloth, the bucket, Hale
    const chair = new THREE.Group(); chair.position.set(0, .5, -5.0); chair.rotation.x = -.3; st.add(chair);
    const slab = mk(new THREE.BoxGeometry(.78, .07, 2.1), 0xe9eeec, { roughness: .5 }); chair.add(slab);
    for (const [lx, lz] of [[-.35, -.9], [.35, -.9], [-.35, .9], [.35, .9]]) { const lg = mk(new THREE.BoxGeometry(.05, .5, .05), 0xe9eeec); lg.position.set(lx, -.28, lz); chair.add(lg); }
    let gra = null, cloth = null, hale = null, bucket = null, stream = null, splash = null;
    if (!gentle) {
      gra = ctx.figure({ coat: 0x3a3f3a, skin: 0x8a7a6a, h: 1.8 }); gra.position.set(0, .56, -3.95); gra.rotation.x = -Math.PI / 2 - .3; st.add(gra);
      for (const [y, w] of [[.9, .65], [.55, .4], [.12, .3]]) { const s = mk(new THREE.BoxGeometry(w, .07, .5), 0x15110e); s.position.set(0, y, 0); gra.add(s); }
      cloth = mk(new THREE.PlaneGeometry(.32, .52), 0xdbd5c3, { side: THREE.DoubleSide, roughness: 1 }); cloth.position.set(0, 1.6, .13); gra.add(cloth);
      hale = SC.hale = ctx.makeHale(Math.max(4, G.night)); hale.g.position.set(hu, 0, -5.75); hale.g.rotation.y = -Math.PI / 2; st.add(hale.g); hl(hale, 'idle');
      bucket = new THREE.Group(); bucket.add(mk(new THREE.CylinderGeometry(.15, .11, .28, 12, 1, true), 0x7e8785, { metalness: .7, roughness: .4, side: THREE.DoubleSide })); st.add(bucket); bucket.position.set(hu - .5, 1.15, -5.75);
      stream = new THREE.Mesh(new THREE.CylinderGeometry(.014, .02, 1, 6), new THREE.MeshBasicMaterial({ color: 0xcfe8f0, transparent: true, opacity: .7 })); st.add(stream); stream.visible = false; SC.stream = stream;
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(90), 3)); splash = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xe6f4f6, size: .035 })); st.add(splash);
    }
    SC.g = { gra, cloth, hale, bucket, stream, splash, chair, spot, uw, fill, pouring: 0, wet: 0, shake: 0, st, a, body: gra && gra.position.clone() };
    spot.intensity = gentle ? 8 : 60; uw.intensity = 10; fill.intensity = 3;
    setBlack(false, .1); mark('grate-lit'); await rw(300);
    const ps = SC.g;
    const sayHale = (lines, d = 3.4) => api.sub(lines, 'Mr. Hale', d);
    const pour = async sec => { ps.pouring = sec; snd.pour(sec); snd.splashOn(sec); for (let t = 0; t < sec; t += .95) { setTimeout(() => snd.choke(.7, gentle), t * 1000 * SC.slow * .5 + 150 * SC.slow); setTimeout(() => { if (ps.pouring > 0) snd.choke(.75, gentle); }, (t + .5) * 1000 * SC.slow * .6); } await api.wait(sec); ps.pouring = 0; snd.gasp(gentle); };
    if (tok !== G.tok) return abort2();
    api.sub('Behind a locked grate, the pool. Hale has somebody strapped to a lounger at the edge.', '', 3.6);
    await api.wait(3.8); mark('g-l1');
    if (!gentle) { await sayHale(['“Come and look, love. No, you can’t come in. I only brought you the front row.”'], 3.6); }
    else await sayHale(['“I won’t show you. You’ve had enough shown to you. You can have the sound.”'], 3.6);
    ps.cloth = cloth; mark('g-pour1'); const away1 = sayHale(['“Where is she, he asks you.”'], 2.6); await pour(4.2); await away1;
    await api.wait(1.2); mark('g-l2'); await sayHale(['“Where is she.”'], 1.6); await pour(5); mark('g-after2'); snd.sob(gentle); await api.wait(1.4);
    await sayHale(['“Where is she.”'], 1.4); await pour(6.5);
    mark('g-letgo'); if (cloth) cloth.visible = false; ps.wet = 1; await api.wait(.8); snd.gasp(gentle); await api.wait(1.2); snd.choke(1, gentle); await api.wait(1.4);
    await sayHale(['“Now he knows how it sounds.”'], 3.2); snd.sob(gentle); await api.wait(1);
    await sayHale(['“There. Alive. I don’t do the other thing now. I only do this one.”', '“He’ll keep. Nobody comes down here to be sorry.”'], 3.4);
    if (gra) { gra.rotation.z = .3; gra.userData.limp = true; }
    snd.sob(gentle); await api.wait(1.6); if (!gentle) await api.sub('“…please. I only wanted her home. I only wanted her home.”', 'Graham Pell', 4);
    mark('g-end');
    // the light goes; the grate was never locked, it only stayed shut while you watched
    spot.intensity = 0; uw.intensity = 0; api.flicker(2); setBlack(true, .6); await rw(900); snd.drag(2.2); await rw(1600);
    teardownGrate(); G.flags.grahamBroken = true; G.flags.sawGraham = true;
    setBlack(false, .8); lock(false); SC.lockYaw = null; SC.busy = false; SC.mode = ''; mark('g-after');
    if (G.graham) { scene.remove(G.graham); G.graham = null; }
    api.fear(.25); api.sub('The grate is open. The chair is empty. It was only ever shut while you were watching.', '', 4);
    return true;
  }
  function teardownGrate() { for (const c of SC.hidden || []) c.visible = true; SC.hidden = null; dropHale(); cleanup(true); SC.stage = null; SC.g = null; if (bus) { try { bus.g.disconnect(); } catch (_) {} bus = null; } }
  function abort2() { setBlack(false); lock(false); teardownGrate(); SC.busy = false; SC.mode = ''; return false; }

  // ------------------------------------------------------------------ per frame
  const _v = new THREE.Vector3();
  function tick(dt) {
    if (SC.tok !== G.tok && (SC.busy || SC.objs.length)) { /* a new night began: sweep everything away */ setBlack(false); lock(false); SC.lockYaw = null; teardownGrate(); SC.busy = false; SC.mode = ''; SC.tok = G.tok; }
    if (SC.hale && SC.hale.update) SC.hale.update(dt, { look: camera.position });
    if (SC.pull !== undefined && SC.pull !== null && !G.lock) { let d = SC.pull - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * Math.min(1, dt * 2.2); if (Math.abs(d) < .12) SC.pull = null; } else if (G.lock) SC.pull = null;
    // keep Mara facing the corridor
    if (SC.lockYaw !== null && G.lock) { let d = SC.lockYaw - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * Math.min(1, dt * 4); P.pitch += (-.04 - P.pitch) * Math.min(1, dt * 4); }
    // the rolling head, with hops; the blood spray; the pool of it
    if (SC.roll && SC.roll.on && SC.head) { const r = SC.roll; r.t += dt; const s = Math.min(1, r.t / r.dur), e = ease(s); SC.head.position.lerpVectors(r.from, r.to, e); const hop = Math.abs(Math.sin(s * Math.PI * 4.5)) * Math.pow(1 - s, 2) * .45; SC.head.position.y = r.to.y + (r.from.y - r.to.y) * (1 - e) + hop;
      SC.head.rotation.x += dt * 9 * (1 - s); SC.head.rotation.z += dt * 5 * (1 - s); const ph = Math.floor(s * 4.5); if (ph > r.lastHop && s < .95) { r.lastHop = ph; snd.thud(.6); } if (s >= 1) { r.on = false; SC.head.rotation.set(-1.3, 0, .3); snd.thud(.4); } }
    if (SC.blood) for (const m of SC.blood) { const v = m.userData.v; if (m.position.y > (SC.pool ? SC.pool.position.y : 0) + .02) { v.y -= 9.8 * dt; m.position.addScaledVector(v, dt); } else { m.scale.y = .15; m.position.y = SC.pool.position.y + .01; } }
    if (SC.pool && SC.pool.parent) SC.pool.scale.setScalar(Math.min(1.4, SC.pool.scale.x + dt * .35));
    // the grate scene: shuddering, the stream, the splash; and the sound opens when she looks away
    const g = SC.g; if (g && SC.mode === 'grate') {
      const c = Math.cos(g.a), s = Math.sin(g.a); const cx = P.x + (-s) * 5.4, cz = P.z + (-c) * 5.4;      // the chair's head, in the world
      _v.set(-Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), -Math.cos(P.yaw) * Math.cos(P.pitch)); const tx = cx - camera.position.x, tz = cz - camera.position.z, td = Math.hypot(tx, tz) || 1;
      const dot = (tx * _v.x + tz * _v.z) / td / Math.max(.01, Math.hypot(_v.x, _v.z)), ang = Math.acos(Math.max(-1, Math.min(1, dot)));
      const away = ang > .8 || P.pitch < -.7; SC.away += ((away ? 1 : 0) - SC.away) * Math.min(1, dt * 2.5);
      if (bus) { bus.lp.frequency.setTargetAtTime(650 + SC.away * 7500, A.context.currentTime, .15); bus.g.gain.setTargetAtTime(.75 + SC.away * 1.1, A.context.currentTime, .2); bus.pn.pan.value = Math.max(-1, Math.min(1, (tx * Math.cos(P.yaw) - tz * Math.sin(P.yaw)) / td)) * (1 - SC.away * .6); }
      if (away && !g.saidAway && SC.away > .6) { g.saidAway = 1; api.sub('You can hear it better with your eyes off it.', '', 3); }
      if (away) { g.awayT = (g.awayT || 0) + dt; if (g.awayT > 5 && !g.hl) { g.hl = 1; api.sub('“That’s worse, isn’t it. Not looking. Everyone says it’s worse.”', 'Mr. Hale', 3.4); } }
      if (g.gra) { const p = g.pouring > 0 ? 1 : 0, sh = g.wet ? .04 : p * .09 + .01; g.shake += (sh - g.shake) * Math.min(1, dt * 6); const tt = performance.now() / 1000; g.gra.rotation.z = (g.gra.userData.limp ? .3 : 0) + Math.sin(tt * 31) * g.shake + Math.sin(tt * 11) * g.shake * .6; g.gra.position.y = .56 + Math.abs(Math.sin(tt * 17)) * g.shake * .5;
        if (g.cloth) { g.cloth.material.color.setHex(g.pouring > 0 ? 0x77837f : 0xdbd5c3); }
        if (g.stream) { g.stream.visible = g.pouring > 0; if (g.pouring > 0) { g.pouring -= dt; const top = g.bucket.position, bot = new THREE.Vector3(0, .35, -5.85); g.bucket.rotation.z = .9; g.stream.position.copy(top).lerp(bot, .5); g.stream.scale.set(1 + Math.sin(tt * 40) * .3, top.distanceTo(bot), 1); g.stream.lookAt(g.stream.parent.localToWorld(bot.clone())); g.stream.rotateX(Math.PI / 2); } else g.bucket.rotation.z += (0 - g.bucket.rotation.z) * Math.min(1, dt * 4); }
        if (g.splash) { const pa = g.splash.geometry.attributes.position; for (let i = 0; i < 30; i++) { const on = g.pouring > 0; pa.setXYZ(i, (Math.random() - .5) * .35, on ? .25 + Math.random() * .3 : -9, -5.85 + (Math.random() - .5) * .35); } pa.needsUpdate = true; } }
    }
  }
  return { nurse, waterboard, tick, probe: bestDir, state: SC, debug: SC };
}
