// Lullaby Shift: the walk. First-person core loop, controls, the phone in Mara's hands, and the story beats.
// World, body and audio come from modules (src/mods/*) with the same interfaces as the placeholders in src/stub/.
import * as THREE from 'three';
import { createPost } from './mods/world/post.js';
import { createWorld } from './mods/world.js';
import { titleBackground, lullabyHum, loadSettings, mediaPlayback } from './shell.js';
import { createPoolrooms } from './mods/poolrooms/index.js';
import { createHale, createFish } from './mods/creatures/index.js';
import { createBody, extraLeaves } from './mods/body.js';
import { createAudio } from './mods/audio.js';
import { createMovement } from './mods/movement.js';
import { createFauna } from './mods/fauna/index.js';
import { Cut } from './cutscenes.js';
import { NIGHTS, ending } from './story.js';
import { createMechanics } from './mechanics.js';
import { createDread } from './dread.js';
import { createGoop } from './goop.js';
import { createScenes } from './scenes.js';
import { createMinimap } from './minimap.js';
import { createLure } from './mods/lure/index.js';   // v2 / The Lure (the Fish's true form) beats
import { installMist, createAtmos } from './atmos.js';   // ground mist, storm, the undercurrent score, paced silence
installMist();

const $ = id => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const TOUCH = matchMedia('(pointer:coarse)').matches;
const store = { get(k, d) { try { const v = localStorage.getItem('ls3_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('ls3_' + k, JSON.stringify(v)); } catch (e) {} } };

// ------------------------------------------------------------------ renderer and scene
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
const SET = loadSettings(store, TOUCH);
const QUAL = { low: .6, med: .85, high: 1 }[SET.quality] || (TOUCH ? .85 : 1);
const PRMAX = () => qs.has('pr') ? +qs.get('pr') : Math.min(devicePixelRatio, SET.quality === 'high' ? 1.5 : 1.25) * QUAL;
renderer.setPixelRatio(PRMAX());
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
$('view').appendChild(renderer.domElement);
const post = createPost(renderer, { quality: TOUCH ? .5 : 1 }); post.enabled = qs.get('post') !== '0' && SET.quality !== 'low'; if (post.enabled) document.body.classList.add('post'); window.__post = post; setTimeout(() => { window.__scene = scene; }, 0);
const scene = new THREE.Scene(); const FOG = 0x0a0f0c; scene.background = new THREE.Color(FOG); scene.fog = new THREE.FogExp2(FOG, 0.075);
const camera = new THREE.PerspectiveCamera(72, 1, 0.03, 120); scene.add(camera);
const photoCam = new THREE.PerspectiveCamera(58, 3 / 4, 0.05, 60); photoCam.layers.enable(1);
const photoRT = new THREE.WebGLRenderTarget(300, 400);

const P = { wet: 0, x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, bob: 0, speed01: 0, turn: 0, ex: 0, fear: 0, sweat: 0, held: 0, lastStep: 0, still: 0 };
const G = { night: 1, t: 0, battery: 100, torch: false, raised: false, gentle: store.get('gentle', false), mic: 'off', paused: true, flags: { trust: 0, bells: 0, stalker: 0, confessed: false, haleHeard: false, shears: false, inkwell: false }, tasks: [], calls: [], frozen: 0, threads: { rota: [], ellie: [], unknown: [] }, view: 'home', notify: null, choice: null, tok: 0 };
window.__G = G; window.__P = P; window.__H = () => hale && { x: +hale.g.position.x.toFixed(1), z: +hale.g.position.z.toFixed(1), mode: hunt.mode, on: hunt.on, cool: hunt.cool, t: +ch.t.toFixed(1) };
let atmos = null, mech = null, dread = null, goop = null, scenes = null, minimap = null, fishM = null, world, body, A = wrapAudio(createAudio()), mara, hale = null, rain = null, leavesMesh = null;

// the audio module plus the phone's own buzz
function wrapAudio(a) {
  const buzz = () => { const ctx = a.context; if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime; for (const k of [0, .32]) { const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = 160 + Math.random() * 8; f.type = 'lowpass'; f.frequency.value = 900; g.gain.setValueAtTime(0, t + k); g.gain.linearRampToValueAtTime(.07, t + k + .02); g.gain.setValueAtTime(.07, t + k + .22); g.gain.linearRampToValueAtTime(0, t + k + .26); o.connect(f).connect(g).connect(ctx.destination); o.start(t + k); o.stop(t + k + .3); } };
  return new Proxy(a, { get(o, k) { if (k === 'sting') return n => n === 'buzz' ? buzz() : o.sting(n); const v = o[k]; return typeof v === 'function' ? v.bind(o) : v; } });
}

// ------------------------------------------------------------------ a figure (Hale, Mara for the photos)
function figure({ coat = 0x2d332e, skin = 0x5a4034, h = 1.85, wet = false } = {}) {
  const g = new THREE.Group(), cm = new THREE.MeshStandardMaterial({ color: coat, roughness: wet ? .35 : .9 }), sm = new THREE.MeshStandardMaterial({ color: skin, roughness: wet ? .25 : .8 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.2, h * .38, 4, 8), cm); torso.position.y = h * .58; g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.12, 10, 8), sm); head.position.y = h * .9; head.scale.set(1, 1.15, 1); g.add(head);
  for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CapsuleGeometry(.075, h * .4, 3, 6), cm); leg.position.set(s * .1, h * .24, 0); g.add(leg);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(.055, h * .38, 3, 6), cm); arm.position.set(s * .27, h * .55, 0); arm.rotation.z = s * .08; g.add(arm); }
  g.userData.head = head; return g;
}

// ------------------------------------------------------------------ input
const keys = {};
addEventListener('keydown', e => { keys[e.code] = true; if (G.paused) return;
  if (e.repeat && /^(Space|KeyF|KeyQ|KeyT|KeyE|Digit[1-3])$/.test(e.code)) { if (e.code === 'Space') e.preventDefault(); return; }   // a held key used to toggle the torch or phone over and over
  if (e.code === 'Space' || e.code === 'KeyF' || e.code === 'KeyQ') { togglePhone(); e.preventDefault(); }
  if (e.code === 'KeyT') toggleTorch(); if (e.code === 'KeyE') useNear();
  if (/^Digit[1-3]$/.test(e.code) && G.choice && G.raised) pick(+e.code.slice(5) - 1); });
addEventListener('keydown', e => { if (e.code === 'KeyC' && !G.paused) setBreath(true); });
// an on-screen button keeps keyboard focus after a click, so Enter or Space pressed later 'clicked' it again (torch off, phone
// down). In play, buttons hand focus straight back; menus (paused) keep normal keyboard navigation.
addEventListener('click', e => { const b = e.target && e.target.closest && e.target.closest('button'); if (b && !G.paused && (b.classList.contains('rb') || b.id === 'gear')) b.blur(); }, true);
addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'KeyC') setBreath(false); if (e.code === 'KeyE') holdEnd(); });
const view = $('view');
// walking, looking, crouch, lean, stairs and the camera's gait live in mods/movement (P is driven in place)
const mv = createMovement({ camera, el: view, state: P, touch: TOUCH, joyEl: $('joy'), knobEl: $('knob'), crouchBtn: $('crouchbtn'),
  enabled: () => !G.paused, claimPointer: e => { A.unlock(); return !!(G.raised && phoneTap(e.clientX, e.clientY)); }, settings: { gentle: G.gentle } });

// ------------------------------------------------------------------ phone: drawing the screen Mara holds
const NAMES = { rota: "St. Wren's Rota", ellie: 'ellie', unknown: 'UNKNOWN', note: 'reminder', call: 'nurse call' };
let photoTex = {};
// ------------------------------------------------------------------ tonight's list: Mara's own reminders on the lock screen, and the nurse-call pager.
// No arrows, no markers: a line of her own shorthand, and a distance and a rough direction the way a ward pager gives them.
const PLACE_NAMES = { room9: 'Room 9', room10: 'Room 10', room11: 'Room 11', room12: 'Room 12', station: 'the station', sluice: 'the sluice', dayroom: 'the day room', lockers: 'the B1 lockers', lodge: "the porters' lodge", stair: 'the stairwell', pool: 'the pool', hatch: 'the hatch' };
function whereOf(w) { return typeof w === 'string' ? world && world.places[w] : w; }
function bearing(p) { const dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz); let rel = Math.atan2(dx, dz) - (P.yaw + Math.PI); rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  const dir = d < 3 ? 'here' : Math.abs(rel) < .6 ? 'ahead' : Math.abs(rel) > 2.4 ? 'behind you' : rel > 0 ? 'to your left' : 'to your right';
  const fl = p.y !== undefined && Math.abs((p.y || 0) - (P.fy || 0)) > 2 ? ((p.y || 0) > (P.fy || 0) ? ' · upstairs' : ' · downstairs') : '';
  return d < 3 ? 'here' : Math.round(d) + ' m · ' + dir + fl; }
function addTask(id, text, where, o = {}) { if (G.tasks.some(t => t.id === id)) return; G.tasks.push({ id, text, where, t: 0, nudges: 0, quiet: o.quiet });
  if (o.silent) return drawPhone(); A.sting('buzz'); body.phone.buzz(); if (!(G.raised && G.view === 'home')) { G.notify = G.notify && G.choice ? G.notify : { who: 'note', text }; $('phonebtn').classList.add('ping'); } drawPhone(); }
function doneTask(id) { const t = G.tasks.find(t => t.id === id); if (!t || t.done) return; t.done = performance.now(); drawPhone(); }
function taskTick(dt) { const now = performance.now(); G.tasks = G.tasks.filter(t => !t.done || now - t.done < 7000);
  const t = G.tasks.find(t => !t.done && t.where && !t.quiet); if (!t || G.chase || G.raised || G.paused) return; const p = whereOf(t.where); if (!p) return;
  if (Math.hypot(p.x - P.x, p.z - P.z) < 6) { t.t = 0; return; } t.t += dt;
  if (t.t > 75 && t.nudges < 3) { t.t = 0; t.nudges++; body.phone.buzz(); A.sting('buzz'); G.notify = { who: 'note', text: t.text }; $('phonebtn').classList.add('ping'); drawPhone(); } }
function clock() { let m = Math.max(0, Math.min(359, Math.floor(G.t))); if (G.night === 4 && m === 220) m = 221; /* 03:39 → 03:41: the minute is gone */ return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
let hits = [];
function wrap(c, text, maxW) { const words = String(text).split(' '), out = []; let line = ''; for (const w of words) { const t = line ? line + ' ' + w : w; if (c.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; }
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); }
function drawPhone() {
  const cv = body.phone.canvas, c = cv.getContext('2d'), W = cv.width, H = cv.height; hits = [];
  const dead = G.battery <= 0;
  c.fillStyle = '#000'; c.fillRect(0, 0, W, H); if (dead) { body.phone.markDirty(); return; }
  const camOn = G.view === 'cam' && dread && dread.drawCam(c, W, H);
  c.fillStyle = 'rgba(235,240,232,.85)'; c.font = '600 30px system-ui,sans-serif'; c.textBaseline = 'top'; c.fillText(clock(), 34, 26);
  const bw = 54; c.strokeStyle = 'rgba(235,240,232,.8)'; c.lineWidth = 3; c.strokeRect(W - 34 - bw, 30, bw, 24); c.fillStyle = G.battery < 20 ? '#e0554a' : 'rgba(235,240,232,.85)'; c.fillRect(W - 31 - bw, 33, (bw - 6) * G.battery / 100, 18);
  if (camOn) { /* front camera drawn above */ }
  else if (G.view === 'map' && minimap) minimap.drawPhone(c, W, H);
  else if (G.view === 'home') {
    c.textAlign = 'center'; c.fillStyle = '#e8eee4'; c.font = '200 150px system-ui,sans-serif'; c.fillText(clock(), W / 2, 170); c.font = '400 30px system-ui,sans-serif'; c.fillStyle = 'rgba(232,238,228,.6)'; c.fillText('Night ' + G.night + ' · Ward C', W / 2, 345);
    // tonight: up to three of her own reminders, the first with a pager-style distance
    let ty = 405; const open = G.tasks.filter(t => !t.done).slice(0, 3), shown = [...G.tasks.filter(t => t.done), ...open].slice(-4);
    if (shown.length) { c.textAlign = 'left'; c.font = '600 22px system-ui'; c.fillStyle = 'rgba(232,238,228,.45)'; c.fillText('T O N I G H T', 44, ty); ty += 38;
      let first = true; for (const t of shown) { c.font = '400 31px system-ui'; c.fillStyle = t.done ? 'rgba(232,238,228,.35)' : 'rgba(240,244,236,.92)'; const ls = wrap(c, t.text, W - 120).slice(0, 2);
        ls.forEach((l, i) => { c.fillText((i ? '   ' : t.done ? '✓ ' : '·  ') + l, 44, ty + i * 38); if (t.done) c.fillRect(80, ty + i * 38 + 18, c.measureText(l).width, 2); }); ty += ls.length * 38;
        const p = !t.done && first && t.where && whereOf(t.where); if (p) { c.font = '400 24px system-ui'; c.fillStyle = 'rgba(233,196,106,.85)'; c.fillText('   ' + bearing(p), 44, ty + 2); ty += 34; } if (!t.done) first = false; ty += 8; } }
    const ny = Math.max(600, ty + 14);
    if (G.notify) { rr(c, 30, ny, W - 60, 170, 30); c.fillStyle = 'rgba(60,66,62,.9)'; c.fill(); c.textAlign = 'left'; c.fillStyle = '#e8eee4'; c.font = '700 30px system-ui'; c.fillText(NAMES[G.notify.who], 62, ny + 24); c.font = '400 34px system-ui'; wrap(c, G.notify.text, W - 124).slice(0, 2).forEach((l, i) => c.fillText(l, 62, ny + 70 + i * 42)); }
    c.textAlign = 'center'; c.fillStyle = 'rgba(232,238,228,.4)'; c.font = '400 26px system-ui'; c.fillText(G.torch ? 'torch on' : '', W / 2, H - 70);
    const call = G.calls[G.calls.length - 1], by = G.notify ? ny + 186 : ny;
    if (call) { const on = Math.floor(performance.now() / 500) % 2; rr(c, 30, by, W - 60, 128, 26); c.fillStyle = on ? 'rgba(150,30,30,.9)' : 'rgba(90,24,22,.9)'; c.fill(); c.fillStyle = '#fff'; c.font = '700 38px system-ui'; c.fillText(call.label.toUpperCase() + ': CALLING', W / 2, by + 22); c.font = '400 28px system-ui'; c.fillStyle = 'rgba(255,236,230,.9)'; c.fillText(bearing(call.p), W / 2, by + 78); }
    else if (G.room12 && Math.floor(performance.now() / 700) % 2) { rr(c, 30, by, W - 60, 120, 26); c.fillStyle = 'rgba(150,30,30,.85)'; c.fill(); c.fillStyle = '#fff'; c.font = '700 40px system-ui'; c.fillText('ROOM 12: CALLING', W / 2, by + 38); }
    c.textAlign = 'left';
  } else {
    const who = G.view, th = G.threads[who];
    c.fillStyle = '#16191a'; c.fillRect(0, 76, W, 96); c.fillStyle = '#e8eee4'; c.font = '600 40px system-ui'; c.textAlign = 'center'; c.fillText(NAMES[who], W / 2, 100); c.textAlign = 'left';
    const ch = G.choice && G.choice.who === who ? G.choice.opts : null;
    // lay out bubbles from the bottom up
    const items = []; c.font = '400 42px system-ui,sans-serif';
    for (const m of th.slice(-8)) { if (m.img) items.push({ img: m.img, out: m.out, h: 380 }); else { c.font = m.ill ? '400 32px system-ui,sans-serif' : '400 42px system-ui,sans-serif'; const lines = wrap(c, m.ill || m.text, W - 190); items.push({ lines, out: m.out, ill: !!m.ill, h: lines.length * (m.ill ? 40 : 52) + 34 }); } }
    let bottom = H - 40; if (ch) { c.font = '600 38px system-ui'; const bh = ch.map(o => wrap(c, o.label, W - 120).length * 46 + 36); bottom -= bh.reduce((a, b) => a + b + 16, 0) + 20;
      let y = bottom + 20; ch.forEach((o, i) => { rr(c, 30, y, W - 60, bh[i], 26); c.fillStyle = '#2f6f62'; c.fill(); c.fillStyle = '#f1f6ef'; wrap(c, o.label, W - 120).forEach((l, j) => c.fillText(l, 60, y + 18 + j * 46)); hits.push({ x: 30, y, w: W - 60, h: bh[i], i }); y += bh[i] + 16; }); }
    let y = bottom; c.font = '400 42px system-ui,sans-serif';
    for (let k = items.length - 1; k >= 0 && y > 180; k--) { const it = items[k]; y -= it.h + 14;
      if (it.img) { const im = photoTex[it.img]; if (im) c.drawImage(im, 40, y, 270, 360); continue; }
      if (it.ill) { c.font = '400 32px system-ui,sans-serif'; c.fillStyle = 'rgba(160,165,160,.75)'; it.lines.forEach((l, j) => { const yy = y + 17 + j * 40; c.fillText(l, 54, yy); c.fillRect(54, yy + 17, c.measureText(l).width, 2); }); c.font = '400 42px system-ui,sans-serif'; continue; }
      c.font = '400 42px system-ui,sans-serif'; const bw3 = Math.max(...it.lines.map(l => c.measureText(l).width)) + 48, bx3 = it.out ? W - 30 - bw3 : 30;
      rr(c, bx3, y, bw3, it.h, 30); c.fillStyle = it.out ? '#2f6f62' : who === 'unknown' ? '#3b2a2a' : '#34383a'; c.fill(); c.fillStyle = '#eef2ec'; it.lines.forEach((l, j) => c.fillText(l, bx3 + 24, y + 17 + j * 52)); }
    if (G.typing === who) { c.fillStyle = 'rgba(232,238,228,.5)'; c.font = '400 30px system-ui'; c.fillText(NAMES[who] + ' is typing…', 34, bottom - 4 > 200 ? bottom - 2 : 200); }
  }
  goop && goop.smearPhone(c, W, H);
  body.phone.markDirty();
}
function phoneTap(x, y) { const r = body.phone.screenRect && body.phone.screenRect(); if (!r || !G.choice || G.choice.who !== G.view) return false; const cv = body.phone.canvas, u = (x - r.x) / r.w * cv.width, v = (y - r.y) / r.h * cv.height; if (u < 0 || v < 0 || u > cv.width || v > cv.height) return false; const h = hits.find(h => u >= h.x && u <= h.x + h.w && v >= h.y && v <= h.y + h.h); if (h) { pick(h.i); return true; } return true; }
function pick(i) { const c = G.choice; if (!c || !c.opts[i]) return; G.choice = null; $('choices').innerHTML = ''; c.res(i); }
function togglePhone(force) { G.raised = force === undefined ? !G.raised : force; body.phone.setRaised(G.raised ? 1 : 0); if (G.raised) { if (G.notify && G.threads[G.notify.who]) G.view = G.notify.who; G.notify = null; $('phonebtn').classList.remove('ping'); } else if (!G.choice) G.view = 'home'; drawPhone(); renderChoices(); }
function toggleTorch() { if (G.battery <= 0) return; G.torch = !G.torch; body.phone.setTorch(G.torch); $('torchbtn').classList.toggle('on', G.torch); drawPhone(); }
function renderChoices() { // DOM fallback when the body module can't tell us where the glass is (and always for screen readers)
  const el = $('choices'); const c = G.choice; const usable = c && G.raised && G.view === c.who; const rect = body.phone.screenRect && body.phone.screenRect();
  el.innerHTML = usable && !rect ? c.opts.map((o, i) => `<button data-i="${i}">${o.label}</button>`).join('') : ''; el.querySelectorAll('button').forEach(b => b.onclick = () => pick(+b.dataset.i));
}

// ------------------------------------------------------------------ interactables and the hold button
const inter = []; let near = null, holdT = 0, holding = false;
function addInteract(o) { inter.push(o); return o; }
function useNear() { if (!near) return; if (near.hold) { holding = true; return; } fire(near); }
function holdEnd() { holding = false; holdT = 0; $('act').style.setProperty('--p', 0); }
function fire(o) { const i = inter.indexOf(o); if (i >= 0 && o.once !== false) inter.splice(i, 1); near = null; $('act').classList.remove('on'); o.fn(); }
const act = $('act');
act.addEventListener('pointerdown', e => { e.stopPropagation(); A.unlock(); if (near && near.hold) holding = true; else useNear(); });
act.addEventListener('pointerup', holdEnd); act.addEventListener('pointerleave', holdEnd);
{ const b = $('breathbtn'); b.addEventListener('pointerdown', e => { e.stopPropagation(); setBreath(true); }); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => setBreath(false)); }
$('phonebtn').onclick = e => { A.unlock(); togglePhone(); }; $('torchbtn').onclick = () => toggleTorch();

// ------------------------------------------------------------------ subtitles, cards
let subQ = Promise.resolve();
function sub(lines, who = '', d) { const tok = G.tok; subQ = subQ.then(async () => { for (const l of [].concat(lines)) { if (tok !== G.tok) return; const el = $('sub'); el.innerHTML = (who ? `<b>${who}</b>` : '') + l; el.className = 'on'; await wait(d || Math.max(2.6, l.length * .06)); el.className = ''; await realWait(.4); } }); return subQ; }
function realWait(s) { return new Promise(r => setTimeout(r, s * 1000)); }
const SPEED = +qs.get('speed') || 1; Cut.speed = SPEED; Cut.renderer = renderer;
const timers = []; function wait(s) { return new Promise(r => timers.push({ left: s / SPEED, r, tok: G.tok })); }
function card(title, html) { // read it in the world: the game keeps running behind the paper, walk away or tap to put it down
  return new Promise(res => { const el = $('paperv'); el.innerHTML = `<div class="paper"><small>${title}</small>${html}</div>`; el.className = 'on'; const ox = P.x, oz = P.z, tok = G.tok;
    const close = () => { el.className = ''; el.onclick = null; clearInterval(iv); res(); }; el.onclick = close; const iv = setInterval(() => { if (tok !== G.tok || Math.hypot(P.x - ox, P.z - oz) > 1.4) close(); }, 150); }); }

// v2 look pass: the call lamp is red glass with a thin hot rim (fresnel) over a dim body, so bloom catches only the
// edge and the lit core, not a flat red disc. uOn follows the lamp's blink (set in api.bell).
const lampMat = () => new THREE.ShaderMaterial({ uniforms: { uOn: { value: 1 } },
  vertexShader: 'varying vec3 vN, vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'uniform float uOn; varying vec3 vN, vV; void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); float rim = pow(f, 3.0), core = pow(1.0 - f, 6.0); vec3 red = vec3(1.0, 0.07, 0.04); gl_FragColor = vec4(red * (0.22 + uOn * (0.4 + 1.9 * rim + 0.6 * core)), 1.0); }' });
function bellLamp(p) { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.SphereGeometry(.09, 12, 8), lampMat()); m.position.y = 2.5; g.add(m); const l = new THREE.PointLight(0xff2a1a, 3, 7, 1.4); l.position.y = 2.3; g.add(l); g.position.set(p.x, floorAtXZ(p.x, p.z), p.z); scene.add(g); return g; }
// glimpses: a child at the edge of your sight, gone when you look
const glimpse = { t: 25 + Math.random() * 30, fig: null, life: 0 };
// ------------------------------------------------------------------ rare events: a few per run, never the same run twice
const RARE = { list: [], t: 0, seen: {}, figT: 0, fig: null, echo: 0 };
const RARE_POOL = {
  selfcall: { nights: [1, 2, 3, 4], run() { let n = 0; const ring = () => { if (n++ < 4) { A.sting('buzz'); setTimeout(ring, 1100); } }; ring(); sub(['Incoming call: <b style="display:inline;font:inherit;color:#e9c46a">your own number</b>.'], '', 3); setTimeout(() => sub('It stops before you can answer. One new voicemail: three seconds of rain, and someone breathing in time with you.', '', 4), 4800); } },
  window: { nights: [1, 2, 3, 4], run() { const sp = spotNear(5, 8); if (!sp || hale) return false; const f = figure({ coat: 0x1e2a24, skin: 0x3b4a3e, h: 1.95, wet: true }); f.position.set(sp.x, floorAtXZ(sp.x, sp.z), sp.z); f.rotation.y = Math.atan2(P.x - sp.x, P.z - sp.z); scene.add(f); RARE.fig = f; RARE.figT = 0; } },
  lullaby: { nights: [1, 2, 3, 4, 5], run() { const rooms = ['room9', 'room10', 'room11', 'dayroom', 'tv', 'lockers', 'learner', 'antechamber'].map(placeOf).filter(p => p && p.here !== false && Math.abs(p.x) < 5e4); const far = rooms.filter(p => Math.hypot(p.x - P.x, p.z - P.z) > 8).sort(() => Math.random() - .5)[0]; if (!far) return false; musicBox(far.x, far.z); setTimeout(() => sub('A music box, from a room nobody is in.', '', 3), 2500); } },
  echo: { nights: [2, 3, 4, 5], run() { RARE.echo = 9; A.playAt('farsteps', P.x + Math.sin(P.yaw) * 6, P.z + Math.cos(P.yaw) * 6); } },
  room13: { nights: [2, 3, 4], run() { A.playAt('bell', P.x + Math.sin(P.yaw) * 10, P.z + Math.cos(P.yaw) * 10); sub(['A call bell. The board lights up: ROOM 13.', 'There is no Room 13.'], '', 3); } },
  lights: { nights: [1, 2, 3, 4, 5], run() { api.flicker(3.5); A.sting('silence'); setTimeout(() => { A.playAt('knock', P.x - Math.sin(P.yaw) * 2, P.z - Math.cos(P.yaw) * 2); }, 2600); } },
  photo: { nights: [3, 4], run() { if (G.raised) return false; api.msg('unknown', ['You walk like her.']); } },
};
window.__rarePool = RARE_POOL;
function rareSetup(n) { RARE.list = []; RARE.t = 0; RARE.echo = 0; if (RARE.fig) { scene.remove(RARE.fig); RARE.fig = null; }
  if (qs.get('rare') === '0') return; const pool = Object.keys(RARE_POOL).filter(k => RARE_POOL[k].nights.includes(n)).sort(() => Math.random() - .5);
  const count = qs.get('rare') === 'all' ? pool.length : Math.random() < .35 ? 0 : Math.random() < .7 ? 1 : 2;   // a third of nights get nothing
  let at = 60 + Math.random() * 120; for (const k of pool.slice(0, count)) { RARE.list.push({ k, at: at / SPEED }); at += 90 + Math.random() * 150; } }
function rareTick(dt) {
  RARE.t += dt;
  if (RARE.fig) { RARE.figT += dt; const f = RARE.fig, hx = f.position.x - P.x, hz = f.position.z - P.z, d = Math.hypot(hx, hz) || 1; fwd.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
    if ((fwd.x * hx + fwd.z * hz) / d > .8 || RARE.figT > 14) { const seen = RARE.figT <= 14; setTimeout(() => { if (RARE.fig === f) { scene.remove(f); RARE.fig = null; if (seen) { api.flicker(.4); P.fear = Math.min(1, P.fear + .3); } } }, seen ? 350 : 0); RARE.figT = -99; } }
  if (RARE.echo > 0) RARE.echo -= dt;
  const e = RARE.list[0]; if (!e || RARE.t < e.at) return;
  const hd = hale ? Math.hypot(hale.g.position.x - P.x, hale.g.position.z - P.z) : 99;
  if (G.paused || G.chase || G.raised || $('sub').className === 'on' || (hunt.on && (hd < 14 || e.k === 'window' || e.k === 'echo'))) { e.at = RARE.t + 3 / SPEED; return; }
  RARE.list.shift(); if (RARE_POOL[e.k].run() === false) return; RARE.seen[e.k] = (RARE.seen[e.k] || 0) + 1; window.__rare = (window.__rare || []).concat(e.k + '@' + G.night);
}
function musicBox(x, z) { const ctx = A.context; if (!ctx || ctx.state !== 'running') return; const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz);
  const rel = Math.atan2(dx, dz) - (P.yaw + Math.PI); const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (pan) pan.pan.value = Math.max(-1, Math.min(1, -Math.sin(rel))); /* right of the camera is (cos yaw, -sin yaw) */
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200 / (1 + d * .08); const g = ctx.createGain(); g.gain.value = Math.min(.16, 1.4 / (1 + d)); lp.connect(g); (pan ? g.connect(pan) : g).connect(ctx.destination);
  const tune = [79, 76, 74, 76, 72, 74, 76, 79, 77, 76, 72]; let t = ctx.currentTime + .1; for (const [i, m] of tune.entries()) { const o = ctx.createOscillator(), e = ctx.createGain(); o.type = 'sine'; o.frequency.value = 440 * Math.pow(2, (m - 69) / 12) * (1 - i * .002); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(.5, t + .01); e.gain.exponentialRampToValueAtTime(.001, t + 1.4); o.connect(e).connect(lp); o.start(t); o.stop(t + 1.5); t += .48 + i * .03; } }
// rain drumming on the glass overhead (world v6 skylights)
const glassRain = { g: null };
function glassRainTick() { const ctx = A.context; if (!ctx || ctx.state !== 'running' || !world || !world.rainOverheadAt) return;
  if (!glassRain.g) { const n = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = n.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = .97 * b + .03 * w; d[i] = (Math.random() < .004 ? (Math.random() * 2 - 1) * 3 : 0) + w * .35 + b; }
    const src = ctx.createBufferSource(); src.buffer = n; src.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = .6; const lo = ctx.createBiquadFilter(); lo.type = 'lowshelf'; lo.frequency.value = 220; lo.gain.value = 8;
    glassRain.g = ctx.createGain(); glassRain.g.gain.value = 0; src.connect(bp).connect(lo).connect(glassRain.g).connect(ctx.destination); src.start(); }
  const v = world.rainOverheadAt(P.x, P.z) * (G.paused ? 0 : .22); glassRain.g.gain.setTargetAtTime(v, ctx.currentTime, .3); }
function glimpseTick(dt) {
  if (glimpse.fig) { const f = glimpse.fig, dx = f.position.x - P.x, dz = f.position.z - P.z, d = Math.hypot(dx, dz); fwd.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); const dot = (fwd.x * dx + fwd.z * dz) / d; glimpse.life -= dt;
    if (dot > .96 || glimpse.life <= 0 || d < 4) { scene.remove(f); glimpse.fig = null; if (dot > .96) { A.sting('whisper'); P.fear = Math.min(1, P.fear + .2); } } return; }
  if (hunt.on || G.night >= 5) return; glimpse.t -= dt; if (glimpse.t > 0) return; glimpse.t = 50 + Math.random() * 70;
  for (let k = 0; k < 12; k++) { const a = P.yaw + (Math.random() < .5 ? -1 : 1) * (.55 + Math.random() * .35), d = 9 + Math.random() * 9, x = P.x - Math.sin(a) * d, z = P.z - Math.cos(a) * d, c = world.collide(x, z, .3);
    if (Math.abs(c.x - x) + Math.abs(c.z - z) > 1e-3 || !los(P.x, P.z, x, z)) continue;
    const f = figure({ coat: 0xb9c3c0, skin: 0x5a3a2c, h: 1.3 }); f.position.set(x, floorAtXZ(x, z), z); f.rotation.y = Math.atan2(P.x - x, P.z - z); scene.add(f); glimpse.fig = f; glimpse.life = 2.2; return; }
}
// ------------------------------------------------------------------ story API
const placeOf = n => world.places[n];
const SAFE = { 1: ['dayroom', 'sluice', 'station'], 2: ['dayroom', 'sluice'], 3: ['dayroom'], 4: [], 5: [] };
function safeHere() { for (const n of SAFE[G.night] || []) { const p = world.places[n]; if (p && p.here !== false && Math.abs(p.x) < 5e4 && Math.hypot(P.x - p.x, P.z - p.z) < (p.r || 2.5) + .8) return p; } return null; }
const api = {
  G, P, A, wait, sub, card, store,
  get world() { return world; },
  clock(m) { if (G.t < m) G.t = m; },
  task(id, text, where, o) { addTask(id, text, where, o); }, done(id) { doneTask(id); }, hasTask(id) { return G.tasks.some(t => t.id === id && !t.done); },
  freeze(sec) { G.frozen = sec; },
  nearestSafe() { const l = (SAFE[G.night] || []).filter(n => { const p = world.places[n]; return p && p.here !== false && Math.abs(p.x) < 5e4; }).sort((a, b) => { const pa = world.places[a], pb = world.places[b]; return Math.hypot(pa.x - P.x, pa.z - P.z) - Math.hypot(pb.x - P.x, pb.z - P.z); }); return l[0] || null; },
  page(text) { G.threads.rota.push({ text }); A.sting('buzz'); body.phone.buzz(); navigator.vibrate && navigator.vibrate([200, 80, 200]); if (!(G.raised && G.view === 'rota')) { if (!G.choice) G.notify = { who: 'call', text }; $('phonebtn').classList.add('ping'); } drawPhone(); },
  reach(name, r) { const p = typeof name === 'string' ? placeOf(name) : name; const tok = G.tok; return new Promise(res => { const f = () => { if (tok !== G.tok) return; if (!p || Math.hypot(P.x - p.x, P.z - p.z) < (r || p.r || 2)) res(); else setTimeout(f, 150); }; f(); }); },
  near(name, r) { const p = placeOf(name); return p && Math.hypot(P.x - p.x, P.z - p.z) < (r || p.r || 2); },
  async msg(who, lines, { gap = 1.6 } = {}) { const tok = G.tok;
    for (const l of [].concat(lines)) { if (tok !== G.tok) return; G.typing = who; drawPhone(); await wait(Math.min(3.5, gap + (l.length || 10) * .03)); G.typing = null;
      const m = typeof l === 'string' ? { text: l } : l; G.threads[who].push(m); A.sting('buzz'); body.phone.buzz(); navigator.vibrate && navigator.vibrate([60, 60, 60]);
      if (G.raised && !G.choice) G.view = who; if (!(G.raised && G.view === who)) { G.notify = { who, text: m.img ? 'sent a photo' : m.ill ? '…' : m.text }; $('phonebtn').classList.add('ping'); } drawPhone(); }
  },
  choose(who, opts) { return new Promise(res => { if (G.raised) G.view = who; G.choice = { who, opts, res: async i => { const o = opts[i]; if (!o.silent) G.threads[who].push({ text: o.label, out: true }); o.fx && o.fx(); if (mech && o.deny) mech.deny(o.deny); if (mech && o.admit) mech.admit(o.admit, o.admit === 'all'); drawPhone(); if (o.reply) await api.msg(who, o.reply); res(i); } }; if (!(G.raised && G.view === who)) { G.notify = G.notify || { who, text: 'waiting for your reply' }; $('phonebtn').classList.add('ping'); } drawPhone(); renderChoices(); }); },
  interact(where, label, fn, o = {}) { const p = typeof where === 'string' ? placeOf(where) : where; if (!p) { console.warn('no place', where); return new Promise(() => {}); } const dx = o.dx || 0, dz = o.dz || 0; return new Promise(res => addInteract({ get x() { return p.x + dx; }, set x(v) {}, get z() { return p.z + dz; }, set z(v) {}, get y() { return p.y; }, r: o.r || 1.7, label, hold: o.hold, once: o.once, fn: () => { const v = fn && fn(); res(v); } })); },
  bell(name, sec, opts = {}) { if (mech && mech.isLost(name) && !opts.until) return mech.lostBell(name, sec); const p = placeOf(name); const tok = G.tok; const lamp = bellLamp(p); P.fear = Math.min(1, P.fear + .15); const call = { name, p, label: PLACE_NAMES[name] || name }; G.calls.push(call); api.page('Nurse call: ' + call.label); if (!opts.quiet) sub('A call bell. ' + call.label + '.', '', 2.2); const end = v => { G.calls = G.calls.filter(c => c !== call); drawPhone(); return v; }; return new Promise(res0 => { const res = v => res0(end(v)); let t = 0, ring = 0; const tick = () => { if (tok !== G.tok) { scene.remove(lamp); return; } t += .25 * SPEED; ring -= .25 * SPEED; if (opts.until && opts.until()) { scene.remove(lamp); return res(false); } if (Math.hypot(P.x - p.x, P.z - p.z) < (p.r || 2) + .5) { scene.remove(lamp); return res(true); } if (t >= sec) { scene.remove(lamp); return res(false); } lamp.children[1].intensity = (Math.floor(t * 2) % 2 ? 3 : .6); lamp.children[0].material.uniforms.uOn.value = lamp.children[1].intensity / 3; if (ring <= 0) { A.playAt('bell', p.x, p.z); ring = opts.fast ? 1.1 : 2.2; } setTimeout(tick, 250); }; tick(); }); },
  async photo(dist = 2.6, withHale = false) { if (withHale) { if (!hale) placeHaleBehind(10); hale.g.position.set(P.x + Math.sin(P.yaw) * .9, P.fy || 0, P.z + Math.cos(P.yaw) * .9); hale.g.rotation.y = P.yaw; } mara.visible = true; const fy0 = P.fy || 0; photoCam.position.set(P.x + Math.sin(P.yaw) * dist, fy0 + 1.75, P.z + Math.cos(P.yaw) * dist); photoCam.lookAt(P.x, fy0 + 1.35, P.z); mara.position.set(P.x, fy0, P.z); mara.rotation.y = P.yaw;
    renderer.setRenderTarget(photoRT); renderer.render(scene, photoCam); renderer.setRenderTarget(null); mara.visible = false;
    const px = new Uint8Array(300 * 400 * 4); renderer.readRenderTargetPixels(photoRT, 0, 0, 300, 400, px); const c = document.createElement('canvas'); c.width = 300; c.height = 400; const g = c.getContext('2d'), im = g.createImageData(300, 400);
    for (let y = 0; y < 400; y++) for (let x = 0; x < 300; x++) { const s = ((399 - y) * 300 + x) * 4, d = (y * 300 + x) * 4, l = px[s] * .3 + px[s + 1] * .59 + px[s + 2] * .11; if (G.gentle) { const v = 235 - Math.min(1, Math.abs(l - (px[s + 4] * .3 + px[s + 5] * .59 + px[s + 6] * .11 || l)) / 6 + (l < 18 ? .25 : 0)) * 170; im.data[d] = v; im.data[d + 1] = v - 4; im.data[d + 2] = v - 14; } else { im.data[d] = Math.min(255, l * 1.5 + 8); im.data[d + 1] = Math.min(255, l * 1.55 + 10); im.data[d + 2] = Math.min(255, l * 1.3); } im.data[d + 3] = 255; }
    g.putImageData(im, 0, 0); for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * .08})`; g.fillRect(Math.random() * 300, Math.random() * 400, 1, 1); } g.fillStyle = 'rgba(255,255,255,.75)'; g.font = '14px monospace'; g.fillText(clock(), 8, 392);
    const id = 'p' + Object.keys(photoTex).length; photoTex[id] = c; return id; },
  hale(where, lines, { stage = 1, leaveAfter = true, torchLine } = {}) { const p = typeof where === 'string' ? placeOf(where) : where; if (hale) api.haleGone(); hale = makeHale(stage); Object.assign(hale, { said: false, lines, torchLine }); const g = hale.g;
    g.position.set(p.x, floorAtXZ(p.x, p.z), p.z); A.playAt('step', p.x, p.z); hale.talk(1);
    return sub(lines, 'Mr. Hale').then(async () => { hale && hale.talk(0); if (leaveAfter) { await wait(2); api.haleGone(); } }); },
  haleGone() { if (hale) { hale.dispose ? hale.dispose() : scene.remove(hale.g); hale = null; } },
  flicker(n) { world.flicker && world.flicker(n); }, fear(v) { P.fear = Math.min(1, P.fear + v); },
  edge(text) { return G.flags.trust >= 1 ? api.msg('ellie', [text]) : api.msg('ellie', ['you can figure it out']); },
  trust(d) { G.flags.trust = Math.max(-3, Math.min(6, G.flags.trust + d)); },
  raise(on) { togglePhone(on); },
  async hush(sec = 6) { A.sting('silence'); A.frogs && A.frogs(false); await wait(sec); A.frogs && A.frogs(null); },
  ask(opts) { return new Promise(res => { const el = $('choices'); el.classList.add('say'); el.innerHTML = opts.map((o, i) => `<button data-i="${i}">${o}</button>`).join(''); el.querySelectorAll('button').forEach(b => b.onclick = e => { e.stopPropagation(); el.innerHTML = ''; el.classList.remove('say'); res(+b.dataset.i); }); window.__ask = i => { el.innerHTML = ''; el.classList.remove('say'); res(i); }; }); },
  ending(a) { return ending(api, a); },
  unlock(what) { world.unlock && world.unlock(what); },
  phoneDies() { G.battery = 0; if (G.torch) toggleTorch(); body.phone.setScreenOn && body.phone.setScreenOn(false); drawPhone(); },
  crack(on) { body.phone.setCracked && body.phone.setCracked(on); },
  triage(rooms, sec, o) { return mech.triage(rooms, sec, o); },
  allBells(sec) { for (const k of ['room9', 'room10', 'room11', 'room12']) if (placeOf(k) && placeOf(k).here !== false) api.bell(k, sec, { quiet: true }); },
  realWait, figure, scene, THREE, camera, body, cut: Cut,
  setRoom12(on) { G.room12 = on; drawPhone(); },
  hold(label, sec) { return new Promise(res => { const o = addInteract({ x: P.x, z: P.z, r: 99, label, hold: sec, follow: true, fn: () => res() }); }); },
  taps(label, n) { return new Promise(res => { let k = 0; const o = addInteract({ x: P.x, z: P.z, r: 99, label, follow: true, once: false, fn: () => { k++; act.textContent = label + ' ' + '·'.repeat(Math.min(k, 12)); A.sting('thump'); body.phone.buzz(); if (k >= n) { inter.splice(inter.indexOf(o), 1); res(); } } }); }); },
  mic: () => G.mic === 'granted' ? A.mic.level() : 0
};

// ------------------------------------------------------------------ the wordless intro: walk, light, breath
async function intro() {
  const g = $('ghost'); const show = c => { g.className = 'on ' + c; }; const hide = () => { g.className = ''; };
  const until = f => new Promise(r => { const t = () => f() ? r() : setTimeout(t, 120); t(); });
  const sx = P.x, sz = P.z, sy = P.yaw;
  show(TOUCH ? 'walk' : 'walk keys'); let walkT = 0; const kd = {}; const kdn = e => kd[e.code] = 1, kup = e => kd[e.code] = 0; addEventListener('keydown', kdn); addEventListener('keyup', kup);
  await until(() => Math.hypot(P.x - sx, P.z - sz) > 2.5 || (walkT += ($('joy').style.display === 'block' || kd.KeyW || kd.KeyA || kd.KeyS || kd.KeyD || kd.ArrowUp || kd.ArrowDown) ? .12 : 0) > 1.1 || G.tok < 0); removeEventListener('keydown', kdn); removeEventListener('keyup', kup); hide();
  show(TOUCH ? 'look' : 'look keys'); await until(() => Math.abs(P.yaw - sy) > .9); hide();
  api.flicker(1.5); await realWait(1.4); G.dark = true; A.sting('silence'); show('torch'); $('torchbtn').classList.add('ping'); await until(() => G.torch); $('torchbtn').classList.remove('ping'); hide();
  await realWait(1.5); A.frogs && A.frogs(false); A.playAt('step', P.x + Math.sin(P.yaw) * 7, P.z + Math.cos(P.yaw) * 7); await realWait(.8); A.playAt('step', P.x + Math.sin(P.yaw) * 6, P.z + Math.cos(P.yaw) * 6);
  const b = $('breathbtn'); G.introBreath = true; b.classList.add('on', 'ping'); show('breath'); let held = 0; await until(() => { held = hunt.held ? held + .12 : 0; return held > 2; }); b.classList.remove('on', 'ping'); G.introBreath = false; hide();
  A.frogs && A.frogs(null); G.dark = false; api.flicker(.6); store.set('intro', 1);
}

// ------------------------------------------------------------------ night flow
function buildNight(n) {
  if (world) world.dispose(); trail.length = 0; hunt.on = false; if (glimpse.fig) { scene.remove(glimpse.fig); glimpse.fig = null; } if (leavesMesh) { scene.remove(leavesMesh); leavesMesh = null; } inter.length = 0; G.tok++; timers.length = 0; hale && api.haleGone();
  world = n === 5 && qs.get('pool') !== '0' ? createPoolrooms(scene, { quality: TOUCH ? .5 : 1 }) : createWorld(scene, { night: n, seed: n * 31 + 7, quality: SET.quality === 'low' ? .3 : SET.quality === 'med' ? .5 : (TOUCH ? .7 : 1), renderer }); if (fishM) { fishM.dispose(); fishM = null; } if (world.fish && world.fish.attach && !qs.get('nofish')) { fishM = createFish(scene, { forward: '-z', length: 5, quality: TOUCH ? .5 : 1 }); fishM.setMode('shadow'); world.fish.attach(fishM); } lure.attach(world, n, { quality: TOUCH ? .5 : 1 }); body.leaves && body.leaves.attach && body.leaves.attach(world); fauna.attach(world, n); if (extraLeaves) leavesMesh = extraLeaves(scene, world);
  P.x = world.spawn.x; P.z = world.spawn.z; P.yaw = world.spawn.yaw; P.pitch = -.1; mv.reset(world); G.t = 0; G.battery = Math.max(G.battery, 70); G.threads = { rota: [], ellie: [], unknown: [] }; G.tasks = []; G.calls = []; G.frozen = 0; G.view = 'home'; G.notify = null; G.choice = null;
  buildRain();
  if (post.ao) post.ao = world.baked ? 0.5 : 0.85;   // v2 baked light: the bake carries the contact shadows, so desktop SSAO is lighter
  if (qs.get('precompile') === '1') try { renderer.compile(scene, camera); } catch (_) {}
}
function buildRain() { if (rain) scene.remove(rain); const cy = world.courtyard; if (!cy) { rain = null; return; } const N = 700, pos = new Float32Array(N * 6); for (let i = 0; i < N; i++) { const x = cy.x0 + Math.random() * (cy.x1 - cy.x0), z = cy.z0 + Math.random() * (cy.z1 - cy.z0), y = Math.random() * 6; pos.set([x, y, z, x, y - .35, z], i * 6); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9fb2aa, transparent: true, opacity: .35, fog: true })); rain.frustumCulled = false; scene.add(rain); }

async function runNight(n, woke = false) {
  Cut.audioContext = A.context;
  G.night = n; store.set('night', n); store.set('flags', G.flags); store.set('battery', G.battery); setTimeout(() => { $('saved').classList.add('on'); setTimeout(() => $('saved').classList.remove('on'), 2200); }, 3500); if (!woke) buildNight(n); G.drag = 1; G.caughtNight = 0; rareSetup(n); G.trap = (n - 1) * .12; A.trapped && A.trapped(G.trap); body.phone.setScreenOn && body.phone.setScreenOn(true); body.phone.setCracked && body.phone.setCracked(n >= 4);
  await Cut.cards([{ html: `<small>NIGHT ${n}</small>${['', 'Confirm Your Shift', 'Visiting Hours', 'Ask the Porter', 'The Truth Question', 'The Greenhouse'][n]}`, cls: 'title', d: 3 }], { bg: woke ? 'veil' : 'black' });
  Cut.clear(); G.paused = false; drawPhone(); mech && mech.onNight(n); dread && dread.onNight(n); goop && goop.onNight(n); atmos && atmos.onNight(n);
  if (n === 1 && qs.get('intro') !== '0' && (!store.get('intro', 0) || qs.get('intro'))) await intro();
  const result = await NIGHTS[n](api);
  if (result === 'end') { G.paused = true; return; }
  G.paused = true; togglePhone(false); G.torch = false; body.phone.setTorch(false);
  if (result === 'end') return;
  // straight into the dream from the last frame of the ward; wake with the next night already built behind the flash
  if (n < 5) { Cut.audioContext = A.context; await Cut.dream(n, { from: () => { renderer.render(scene, camera); return renderer.domElement; }, onWake: NIGHTS[n + 1] ? () => buildNight(n + 1) : null }); }
  if (NIGHTS[n + 1]) return runNight(n + 1, true);
}

// ------------------------------------------------------------------ Hale on the hunt: he walks your own path behind you
const trail = []; const hunt = { mode: 'trail', modeT: 20, peekT: 0, on: false, speed: 1.1, idx: 0, boost: 0, lost: 0, gecko: 0, breath: 0, caughtLines: [] };
const floorAtXZ = (x, z) => world && world.floorAt ? world.floorAt(x, z) : 0;
function los(ax, az, bx, bz) { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / .7); for (let i = 1; i < n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n, c = world.collide(x, z, .05); if (Math.abs(c.x - x) + Math.abs(c.z - z) > 1e-3) return false; } return true; }
function makeHale(stage) { if (qs.get('oldhale')) { const g = figure({ coat: 0x1e2a24, skin: 0x4b5a4e, h: 1.95, wet: true }); scene.add(g); return { g, stage, talk() {}, setPose() {}, update() {} }; }
  const c = createHale(scene, { stage: Math.max(1, Math.min(5, stage)), quality: TOUCH ? .5 : 1 }); c.g = c.group; c.stage = stage; return c; }
function placeHaleBehind(back = 26) {
  let i = Math.max(0, trail.length - back); while (i > 0 && Math.hypot(trail[i].x - P.x, trail[i].z - P.z) < 9) i--;
  let p = trail[i]; hunt.idx = i;
  if (!p || Math.hypot(p.x - P.x, p.z - P.z) < 9) { const far = Object.values(world.places).filter(q => q && q.here !== false && Math.abs(q.x) < 5e4 && Math.hypot(q.x - P.x, q.z - P.z) > 10).sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0]; p = far || { x: P.x, z: P.z + 12 }; hunt.idx = trail.length; hunt.direct = true; } else hunt.direct = false;
  if (!hale) hale = makeHale(G.night); hale.g.position.set(p.x, floorAtXZ(p.x, p.z), p.z); hunt.cool = 6; }
api.hunt = (on, o = {}) => { if (on && !hunt.on) A.sting('rise'); hunt.on = on; hunt.mode = 'trail'; hunt.modeT = 15 + Math.random() * 15; A.setFollower && A.setFollower(on ? .35 : null); hunt.speed = (o.speed || 1.1) * (mech ? mech.huntMul() : 1); hunt.caughtLines = o.lines || ['“Sit down, love. You look done in.”']; if (on) placeHaleBehind(o.back || 30); else { api.haleGone(); A.frogs && A.frogs(null); $('breathbtn').classList.remove('on'); A.holdBreath && A.holdBreath(false); } };
function spotInView(minD, maxD, spread) { for (let k = 0; k < 16; k++) { const a = P.yaw + (Math.random() * 2 - 1) * spread, d = minD + Math.random() * (maxD - minD), x = P.x - Math.sin(a) * d, z = P.z - Math.cos(a) * d, c = world.collide(x, z, .3); if (Math.abs(c.x - x) + Math.abs(c.z - z) > 1e-3 || !los(P.x, P.z, x, z)) continue; return { x, z }; } return null; }
function spotNear(minD, maxD) { for (let k = 0; k < 24; k++) { const a = P.yaw + Math.PI + (Math.random() * 2 - 1) * 2.2, d = minD + Math.random() * (maxD - minD), x = P.x - Math.sin(a) * d, z = P.z - Math.cos(a) * d, c = world.collide(x, z, .3);
  if (Math.abs(c.x - x) + Math.abs(c.z - z) > 1e-3 || !los(P.x, P.z, x, z)) continue; fwd.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); if ((fwd.x * (x - P.x) + fwd.z * (z - P.z)) / d > .5) continue; if (Math.abs(floorAtXZ(x, z) - P.fy) > 1) continue; return { x, z }; } return null; }
function haleMode() { // vary the stalking so it never settles into a pattern
  const r = Math.random(); hunt.mode = r < .5 ? 'trail' : r < .75 ? 'peek' : r < .9 ? 'dark' : 'still'; hunt.modeT = 14 + Math.random() * 22;
  if (hunt.mode === 'peek' || hunt.mode === 'still') { const sp = spotInView(10, 17, hunt.mode === 'peek' ? .9 : .25); if (!sp || !hale) { hunt.mode = 'trail'; return; } hale.g.position.set(sp.x, floorAtXZ(sp.x, sp.z), sp.z); hunt.peekT = 0; }
  if (hunt.mode === 'dark') { api.flicker(4); A.sting('silence'); }
}
function setBreath(on) { if (on === hunt.held) return; hunt.held = on; A.holdBreath && A.holdBreath(on); $('breathbtn').classList.toggle('held', on); if (!on) hunt.breath = 0; }
async function caught() {
  if (hale && hale.setPose) { hale.setPose('lunge'); hale.update(.3, { look: camera.position }); }
  G.paused = true; G.flags.caught = (G.flags.caught || 0) + 1; G.caughtNight = (G.caughtNight || 0) + 1; A.sting('shock'); setBreath(false);
  $('overlay').className = 'on black'; await realWait(1.2); $('overlay').className = '';
  G.paused = false; sub(hunt.caughtLines[(G.flags.caught - 1) % hunt.caughtLines.length], 'Mr. Hale'); await realWait(.1);
  G.t += 20; G.battery = Math.max(0, G.battery - 12); P.sweat = Math.min(1, P.sweat + .2); P.fear = 1; sub('You lost twenty minutes. You don’t remember sitting down.');
  placeHaleBehind(60); if (G.night >= 3 && (G.caughtNight || 0) >= 3 && api.onOvergrown) api.onOvergrown();
}
// ------------------------------------------------------------------ chases: he runs, the torch does nothing, get somewhere safe or get out of his sight and hold your breath
const ch = { res: null, t: 0, hid: 0, safe: null, speed: 2.6, sec: 40, prev: null };
api.chase = (o = {}) => new Promise(res => {
  const was = { on: hunt.on, speed: hunt.speed }; ch.prev = was; ch.res = res; ch.t = 0; ch.hid = 0; ch.prog = null; ch.safe = o.safe === false ? null : o.safe ? placeOf(o.safe) : 'auto'; ch.last = null; ch.speed = o.speed || 2.6; ch.sec = o.sec || 40;
  hunt.on = true; hunt.caughtLines = o.lines || hunt.caughtLines || ['“Sit down, love.”']; placeHaleBehind(o.back || 16); hunt.mode = 'chase'; hunt.cool = 2;
  G.chase = true; document.body.classList.add('chase'); (A.scare ? A.scare('reveal') : A.sting('shock')); A.chase ? A.chase.start() : 0; P.fear = 1; navigator.vibrate && navigator.vibrate([200, 80, 200]);
});
function endChase(r) { if (!ch.res) return; const f = ch.res; ch.res = null; G.chase = false; document.body.classList.remove('chase'); A.chase && A.chase.stop(r === 'caught' ? 'caught' : 'escaped'); hunt.mode = 'trail'; hunt.modeT = 20;
  if (!ch.prev.on) api.hunt(false); else { hunt.speed = ch.prev.speed; placeHaleBehind(70); }
  if (r !== 'caught') A.sting('silence'); window.__chaseLog = (window.__chaseLog || []).concat(r + '@' + G.night); f(r); }
function chaseTick(dt, d, inView) {
  ch.t += dt;
  if (ch.safe === 'auto' ? safeHere() : ch.safe && Math.hypot(P.x - ch.safe.x, P.z - ch.safe.z) < (ch.safe.r || 2) + .6) { sub('He stops at the doorway. He doesn’t come in. Not yet.'); return endChase('safe'); }
  if (!inView && d > 6 && hunt.held && P.speed01 < .1) { ch.hid += dt; if (ch.hid > 3.5) { sub('The footsteps stop. Wet breathing, very close. Then they go away.'); return endChase('hid'); } } else ch.hid = Math.max(0, ch.hid - dt * 2);
  if ((ch.t > ch.sec && d > 9) || ch.t > ch.sec + 15) return endChase('outlasted');
  // if a wall holds him up out of sight, he finds another way round: reappear closer, still out of view, with a clear run at you
  ch.prog = ch.prog || { t: 0, d }; ch.prog.t += dt; if (ch.prog.t > 1.6) { if (d > 2.5 && ch.prog.d - d < .8 && (!inView || ch.prog.n > 1)) { const sp = spotNear(Math.max(3.5, d * .6), Math.max(5, d * .8)); if (sp) { if (inView) api.flicker(.7); hale.g.position.set(sp.x, floorAtXZ(sp.x, sp.z), sp.z); hunt.idx = trail.length - 1; } } ch.prog = { t: 0, d, n: ch.prog.d - d < .8 ? (ch.prog.n || 0) + 1 : 0 }; }
  const direct = inView || d < 5;
  let tgt = direct ? { x: P.x, z: P.z } : (trail[Math.min(hunt.idx, trail.length - 1)] || { x: P.x, z: P.z });
  const v = ch.speed * ((G.caughtNight || 0) >= 1 ? .8 : 1) * (G.gentle ? .85 : 1) * Math.min(1, .55 + ch.t / 4) * (hunt.held && !inView ? .6 : 1);
  const tx = tgt.x - hale.g.position.x, tz = tgt.z - hale.g.position.z, td = Math.hypot(tx, tz);
  if (!direct && td < .4 && hunt.idx < trail.length - 1) hunt.idx++;
  else if (td > 1e-3) { const st = Math.min(td, v * dt), hp = hale.g.position, base = Math.atan2(tx, tz), sg = ch.side || 1;
    for (const a of [0, .5, -.5, 1.1, -1.1, 1.7, -1.7, 2.4, -2.4]) { const an = base + a * sg, c = world.collide(hp.x + Math.sin(an) * st, hp.z + Math.cos(an) * st, .3); if (Math.hypot(c.x - hp.x, c.z - hp.z) > st * .6) { if (a) ch.side = Math.sign(a) * sg; else ch.side = sg; hp.x = c.x; hp.z = c.z; break; } } }
  if (direct) { let best = hunt.idx; for (let i = trail.length - 1; i > hunt.idx; i--) if (Math.hypot(trail[i].x - hale.g.position.x, trail[i].z - hale.g.position.z) < 1.5) { best = i; break; } hunt.idx = best; }
  hale.g.position.y = floorAtXZ(hale.g.position.x, hale.g.position.z) + Math.abs(Math.sin(performance.now() / 140)) * .06;
  if (A.hale) A.hale.set(hale.g.position.x, hale.g.position.z, { speed01: 1, surface: world.surfaceAt(hale.g.position.x, hale.g.position.z), breathing: true });
  P.fear = 1; G.shake = Math.max(G.shake || 0, Math.max(0, 1 - d / 10) * .5);
  hunt.cool = Math.max(0, (hunt.cool || 0) - dt); if (d < .95 && !G.paused && hunt.cool <= 0) { caught(); endChase('caught'); }
}
// trapped: doors lock behind you (world addendum, optional)
api.lockBehind = () => { const r = world.lockBehind ? world.lockBehind(P.x, P.z, P.yaw) : null; if (r) { A.door ? A.door('slamlock', r.x, r.z) : A.playAt('door', r.x, r.z); G.shake = Math.max(G.shake || 0, .5); trap(.25); } return r; };
api.lockAround = (name, r = 7) => { const p = typeof name === 'string' ? placeOf(name) : name; if (!p || !world.lockNear) return []; const out = world.lockNear(p.x, p.z, r, true); out.forEach((q, i) => setTimeout(() => A.door ? A.door('slamlock', q.x, q.z) : A.playAt('door', q.x, q.z), i * 350)); trap(.5); return out; };
api.releaseLocks = () => { world.releaseLocks && world.releaseLocks(); };
function trap(add) { G.trap = Math.min(1, (G.trap || 0) + add); A.trapped && A.trapped(G.trap); }
// earned scares: he is behind you; you hear him first; when you turn, he is there
api.behind = (o = {}) => new Promise(res => { placeHaleBehind(8); const put = () => hale.g.position.set(P.x + Math.sin(P.yaw) * (o.dist || 1.1), P.fy || 0, P.z + Math.cos(P.yaw) * (o.dist || 1.1)); put(); hale.lockBehind = true; let t = 0;
  const tick = () => { if (!hale) return res(false); t += .05; const hx = hale.g.position.x - P.x, hz = hale.g.position.z - P.z, dd = Math.hypot(hx, hz); fwd.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
    if ((fwd.x * hx + fwd.z * hz) / dd > .55) { A.scare ? A.scare('behind') : A.sting('shock'); G.shake = 1.2; camera.fov -= 8; navigator.vibrate && navigator.vibrate(300); setTimeout(() => { if (!o.keep) api.haleGone(); res(true); }, (o.hold || .45) * 1000); return; }
    if (t > (o.max || 12)) { api.haleGone(); return res(false); } if (t < 1.5) put(); setTimeout(tick, 50); }; tick(); });
// ------------------------------------------------------------------ hiding (mods/movement): under beds, in lockers
// If he saw you get in, he comes straight to you and pulls you out. If not, he follows your trail to it, stands there and
// listens: a gasp, a winded breath or a peek with your face at the gap while he is right there gives you away.
let hideO = null; const hideExitO = { label: 'Get out', once: false, fn: () => mv.hide.exit() };
function hideOffer() { const s = mv.hide.near(world); if (!s) return null; if (!hideO || hideO.key !== s.key) hideO = { key: s.key, label: s.label, once: false, fn: () => enterHide(s) }; return hideO; }
function enterHide(s) { if (G.raised) togglePhone(false); if (!mv.hide.enter(s, world)) return; hunt.linger = 0;
  hunt.stuck = 0; hunt.hideD = undefined; hunt.sawHide = !!(hale && hunt.on && Math.hypot(hale.g.position.x - P.x, hale.g.position.z - P.z) < 14 && los(hale.g.position.x, hale.g.position.z, P.x, P.z)); }
function haleWalk(x, z, v, dt) { if (mech) v *= mech.haleMul(); const hp = hale.g.position, tx = x - hp.x, tz = z - hp.z, td = Math.hypot(tx, tz); if (td > 1e-3 && v > 0) { const st = Math.min(td, v * dt), c = world.collide(hp.x + tx / td * st, hp.z + tz / td * st, .3); hp.x = c.x; hp.z = c.z; }
  hp.y = floorAtXZ(hp.x, hp.z); if (A.hale) A.hale.set(hp.x, hp.z, { speed01: Math.min(1, v / 2.2), surface: world.surfaceAt(hp.x, hp.z), breathing: true }); }
function foundHiding(line) { hunt.sawHide = false; hunt.linger = 0; mv.hide.pull(); A.sting('shock'); G.shake = 1; sub(line, 'Mr. Hale'); const wasChase = hunt.mode === 'chase'; caught(); if (wasChase) endChase('caught'); }
function hidingTick(dt, d) {
  const chase = hunt.mode === 'chase', v = (chase ? ch.speed * .8 : hunt.speed) * ((G.caughtNight || 0) >= 1 ? .8 : 1);
  if (hunt.sawHide && d < 1.6) { foundHiding('“I saw you, love. I always see you.”'); return true; }
  // he follows your trail to it; if something holds him up a few metres short, he waits there instead (the doorway)
  const hp = hale.g.position, before = hunt.hideD === undefined ? d : hunt.hideD; hunt.stuck = d > before - .02 ? (hunt.stuck || 0) + dt : 0; hunt.hideD = d;
  if (hunt.sawHide && hunt.stuck > 1 && d < 9) {   // he knows where you are: the lights go, and he is simply there
    const sp = mv.hide.spot, a = Math.atan2(P.x - hp.x, P.z - hp.z); api.flicker(.8); hp.x = P.x - Math.sin(a) * 1.3; hp.z = P.z - Math.cos(a) * 1.3; const c = world.collide(hp.x, hp.z, .3); hp.x = c.x; hp.z = c.z; hunt.stuck = 0; return true; }
  if (d > 1.9 && !(hunt.stuck > 1.5 && d < 6 && !hunt.sawHide)) {
    let tgt = trail[Math.min(hunt.idx, trail.length - 1)] || P; if (hunt.idx >= trail.length - 2) tgt = P;
    if (Math.hypot(tgt.x - hp.x, tgt.z - hp.z) < .35 && hunt.idx < trail.length - 1) hunt.idx++; else haleWalk(tgt.x, tgt.z, v * (hunt.sawHide ? 1 : .8), dt);
    if (hunt.stuck > 1.2 && hunt.idx < trail.length - 1) { hunt.idx++; hunt.stuck = 0; }
    return true; }
  if (A.hale) A.hale.set(hale.g.position.x, hale.g.position.z, { speed01: 0, breathing: true });
  hunt.linger = (hunt.linger || 0) + dt; P.fear = 1;
  const loud = (!hunt.held && (P.winded || api.mic() > .45)) ? .35 : 0, peeking = P.peek > .6 ? .5 : 0;
  if (Math.random() < dt * (loud + peeking)) { foundHiding(peeking ? '“There you are.”' : '“I can hear you breathing, love.”'); return true; }
  if (hunt.linger > 6 + Math.random() * 3) { hunt.linger = 0; sub('He stands there a long time. Then the wet footsteps go away.'); if (chase) endChase('hid'); else placeHaleBehind(80); }
  return true;
}
function haleTick(dt) {
  const btn = $('breathbtn');
  if (!hale) { if (A.hale) A.hale.hide(); if (!G.introBreath) btn.classList.remove('on'); return; }
  const hx = hale.g.position.x - P.x, hz = hale.g.position.z - P.z, d = Math.hypot(hx, hz);
  fwd.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); const inView = (fwd.x * hx + fwd.z * hz) / (d || 1) > .78 && d < 18 && los(P.x, P.z, hale.g.position.x, hale.g.position.z);
  hale.g.rotation.y = Math.atan2(-hx, -hz);
  if (hale.update) { hale.setPose(hunt.on && (hunt.mode === 'peek' || hunt.mode === 'still') ? (hunt.mode === 'peek' ? 'peek' : 'idle') : hunt.on && hunt.mode === 'dark' && G.night >= 4 ? 'crawl' : 'auto'); hale.update(dt, { look: camera.position, lit: inView && G.torch }); }
  if (inView && G.torch && d < 9 && hale.torchLine && !hale.said) { hale.said = true; sub(hale.torchLine, 'Mr. Hale'); }
  if (!hunt.on) return;
  btn.classList.toggle('on', d < 13);
  // the animals warn you (bible §4): frogs go quiet, geckos click
  if (A.frogs) A.frogs(d < 11 ? false : null); hunt.gecko -= dt; if (d < 15 && d > 4 && hunt.gecko <= 0) { hunt.gecko = 3 + Math.random() * 4; A.playAt('gecko', hale.g.position.x, hale.g.position.z); }
  P.fear = Math.min(1, P.fear + dt * (d < 8 ? .08 : .02));
  if (hunt.held) { hunt.breath += dt * (1 + (1 - P.stamina) * 1.6); if (hunt.breath > 11) { setBreath(false); hunt.boost = 5; sub('You gasp.'); } }
  const mic = api.mic(); if (mic > .45 && d < 9 && !hunt.held) hunt.boost = Math.max(hunt.boost, 2);
  hunt.boost = Math.max(0, hunt.boost - dt);
  if (P.hidden > .9 && hidingTick(dt, d)) return;
  if (hunt.mode === 'chase') { chaseTick(dt, d, inView); return; }
  hunt.modeT -= dt; if (hunt.modeT <= 0) haleMode();
  if (hunt.mode === 'peek' || hunt.mode === 'still') {           // he just stands there. Look at him long enough, or get close, and he is somewhere else
    if (inView && (fwd.x * hx + fwd.z * hz) / (d || 1) > .97) hunt.peekT += dt;
    if (hunt.peekT > (hunt.mode === 'peek' ? .9 : 4) || d < 5) { A.sting(hunt.mode === 'peek' ? 'whisper' : 'thump'); P.fear = Math.min(1, P.fear + .25); placeHaleBehind(20); hunt.mode = 'trail'; hunt.modeT = 10 + Math.random() * 10; }
    return; }
  const sh = safeHere();
  if (sh && d < 8 && hunt.boost <= 0) { hunt.waitT = (hunt.waitT || 0) + dt; if (hunt.waitT > 7 && !hunt.waited) { hunt.waited = true; A.door ? A.door('rattle', hale.g.position.x, hale.g.position.z) : A.playAt('knock', hale.g.position.x, hale.g.position.z); sub('He stops at the door. He doesn’t come in. He can wait.'); }
    if (A.hale) A.hale.set(hale.g.position.x, hale.g.position.z, { speed01: 0, breathing: true }); return; } else if (!sh) { hunt.waitT = 0; hunt.waited = false; }
  const quiet = hunt.held && P.speed01 < .08;
  const mercy = (G.caughtNight || 0) >= 1 ? .75 : 1;
  let v = (inView && G.torch ? 0 : inView ? .45 : (hunt.speed + (hunt.boost > 0 ? .9 : 0)) * (hunt.mode === 'dark' ? 1.8 : 1)) * mercy;
  if (d < 3.2 && !hunt.warned) { hunt.warned = true; A.sting('whisper'); P.fear = 1; } if (d > 6) hunt.warned = false;
  if (quiet && d > 2.5 && hunt.boost <= 0) { v = 0; hunt.lost += dt; if (hunt.lost > 5) { hunt.lost = 0; sub('His footsteps stop. Then they go the other way.'); placeHaleBehind(80); return; } } else hunt.lost = 0;
  if (!inView && d > 20 && trail.length > 30) placeHaleBehind(24);
  // walk the breadcrumbs
  let tgt = trail[Math.min(hunt.idx, trail.length - 1)] || { x: P.x, z: P.z }; if (hunt.idx >= trail.length - 2) tgt = { x: P.x, z: P.z };
  const tx = tgt.x - hale.g.position.x, tz = tgt.z - hale.g.position.z, td = Math.hypot(tx, tz);
  if (td < .35 && hunt.idx < trail.length - 1) hunt.idx++; else if (td > 1e-3 && v > 0) { const st = Math.min(td, v * dt); const c = world.collide(hale.g.position.x + tx / td * st, hale.g.position.z + tz / td * st, .3); hale.g.position.x = c.x; hale.g.position.z = c.z; }
  hale.g.position.y = floorAtXZ(hale.g.position.x, hale.g.position.z) + Math.abs(Math.sin(performance.now() / 300)) * .03 * (v > 0 ? 1 : 0);
  if (A.hale) A.hale.set(hale.g.position.x, hale.g.position.z, { speed01: Math.min(1, v / 2.2), surface: world.surfaceAt(hale.g.position.x, hale.g.position.z), breathing: true }); else if (v > 0 && Math.random() < dt * 1.6) A.playAt('step', hale.g.position.x, hale.g.position.z);
  hunt.cool = Math.max(0, (hunt.cool || 0) - dt); if (d < .95 && !G.paused && hunt.cool <= 0) caught();
}

// ------------------------------------------------------------------ loop
const clockRate = 1 / 2.2; // in-game minutes per real second
const perf = { n: 0, acc: 0 };
let last = performance.now(), phoneT = 0, nearT = 0;
const fwd = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (!world || Cut.dreaming) return;
  if (!G.paused) {
    for (let i = timers.length - 1; i >= 0; i--) { const t = timers[i]; if (t.tok !== G.tok) { timers.splice(i, 1); continue; } t.left -= dt; if (t.left <= 0) { timers.splice(i, 1); t.r(); } }
    if (G.frozen > 0) G.frozen -= dt; else G.t += dt * clockRate; taskTick(dt); G.battery = Math.max(0, G.battery - dt * (G.torch ? .09 : .02)); if (G.battery <= 0 && G.torch) toggleTorch();
    // movement (mods/movement): inertia, wall sliding, stairs, crouch/lean, stumbles; footfalls come from its gait
    mv.settings.gentle = G.gentle;
    const mr = mv.update(dt, world, { speedMul: (G.raised ? .7 : 1) * (G.drag || 1) * (mech ? mech.moveMul() : 1) * (goop ? goop.moveMul() : 1), freeze: !!G.lock, fear01: P.fear, exertion01: P.ex, holdingBreath: hunt.held, panic: !!G.chase || P.fear > .8 });
    if (mr.winded) { sub('You can’t. You have to stop. Your chest is on fire.'); A.gasp && A.gasp(); navigator.vibrate && navigator.vibrate(120); }
    if (mr.steps.length) { const surf = mech ? mech.surface(world.surfaceAt(P.x, P.z)) : world.surfaceAt(P.x, P.z); for (const st of mr.steps) { A.step({ surface: surf, speed01: st.speed01, foot: st.foot }); if (RARE.echo > 0) setTimeout(() => A.step({ surface: surf, speed01: st.speed01 * .8, foot: st.foot ^ 1 }), 230); } }
    if (mr.stumbled) { A.sting('thump'); P.fear = Math.min(1, P.fear + .05); }
    const sp = mr.speed;
    P.ex = mr.exertion;                                   // stamina debt drives the breathing (A.setExertion below) and the sweat
    P.fear = Math.max(0, P.fear - dt * .012 + (hale ? dt * .04 : 0));
    P.sweat = Math.min(1, P.sweat + dt * (P.ex * .006 + P.fear * .004)); P.still = sp < .1 ? P.still + dt : 0;
    A.setExertion(P.ex); A.setFear(P.fear); A.setListener(P.x, P.z, P.yaw);
    const tp = world.update(dt, { x: P.x, z: P.z, yaw: P.yaw, camera }); if (tp && tp.teleport) { A.loopCrossed && A.loopCrossed(); const ddx = tp.teleport.x - P.x, ddz = tp.teleport.z - P.z; for (const q of trail) { q.x += ddx; q.z += ddz; } if (hale) { hale.g.position.x += ddx; hale.g.position.z += ddz; } mv.teleport(tp.teleport.x, tp.teleport.z, tp.teleport.yaw); }
    if (G.dark) world.flicker(.25);
    lure.update(dt, { torch: G.torch, x: P.x, z: P.z, gentle: G.gentle, onSee: k => { P.fear = Math.min(1, P.fear + (k === 'grate' ? .45 : .25)); if (k === 'grate') A.sting('silence'); } });
    if (world.roomSoundAt && A.setRoom) { const rs = world.roomSoundAt(P.x, P.z); if (rs !== G.roomS) { G.roomS = rs; A.setRoom(rs); } }
    if (world.events) for (const e of world.events) { if (e.type === 'door' && !e.locked) A.playAt('door', e.x, e.z); else if (e.type === 'drip') A.playAt('drip', e.x, e.z); else if (e.type === 'hush') { A.duck ? A.duck(e.s) : A.sting('silence'); } else if (e.type === 'stirred') P.fear = Math.min(1, P.fear + .15); else if (e.type === 'breach-warn') A.sting('rise'); else if (e.type === 'breach') { A.scare ? A.scare('reveal') : A.sting('shock'); P.fear = Math.min(1, P.fear + .4); } else if (e.type === 'splash') { G.shake = Math.max(G.shake || 0, e.shake || .9); P.wet = 1; A.sting('buzz'); navigator.vibrate && navigator.vibrate([120, 60, 120]); } }
    if (world.setInk) world.setInk(G.raised ? .95 : G.night >= 4 && G.torch ? .3 : .08);
    const zone = world.isOutdoor && world.isOutdoor(P.x, P.z) ? 'gallery' : (world.zoneAt ? world.zoneAt(P.x, P.z) : 'ward'); if (zone !== G.zone) { G.zone = zone; A.ambience(zone, G.night); }
    if (!trail.length || Math.hypot(P.x - trail[trail.length - 1].x, P.z - trail[trail.length - 1].z) > .5) { trail.push({ x: P.x, z: P.z }); if (trail.length > 500) { trail.shift(); hunt.idx = Math.max(0, hunt.idx - 1); } }
    haleTick(dt); atmos && atmos.tick(dt); glimpseTick(dt); rareTick(dt); mech && mech.tick(dt); dread && dread.tick(dt); goop && goop.tick(dt); scenes && scenes.tick(dt); minimap && minimap.tick(dt);
    // birds, a cat, rats, bats (mods/fauna): they go quiet and scatter before Hale does anything
    { const fr = fauna.update(dt, { x: P.x, z: P.z, yaw: P.yaw, camera, fy: P.fy, speed01: P.speed01, torch: G.torch, hale: hale && hale.g ? { x: hale.g.position.x, z: hale.g.position.z } : null, chase: !!G.chase, quiet: G.raised }); if (fr.fear) P.fear = Math.min(1, P.fear + fr.fear); } glassRainTick();
    // interactables
    nearT -= dt; if (nearT <= 0) { nearT = .12; fwd.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); let best = null, bd = 1e9; for (const o of inter) { if (o.follow) { o.fx = P.x; o.fz = P.z; } if (!o.follow && o.y !== undefined && Math.abs((P.fy || 0) - o.y) > 1.6) continue; const dx = (o.follow ? P.x : o.x) - P.x, dz = (o.follow ? P.z : o.z) - P.z, d = Math.hypot(dx, dz); if (d < o.r && (d < .9 || o.follow || (fwd.x * dx + fwd.z * dz) / d > .5) && d < bd) { bd = d; best = o; } }
      if (mv.hide.mode) best = hideExitO; else if (!best && !G.raised) best = hideOffer();
      if (best !== near) { near = best; holdEnd(); act.textContent = best ? (best.hold ? 'Hold: ' : '') + best.label : ''; act.classList.toggle('on', !!best); } }
    if (holding && near) { holdT += dt; act.style.setProperty('--p', Math.min(1, holdT / near.hold)); if (holdT >= near.hold) { holdEnd(); fire(near); } }
    phoneT -= dt; if (phoneT <= 0) { phoneT = G.room12 || G.calls.length ? .35 : 1; drawPhone(); A.setClock && A.setClock(G.t / 60); }
  }
  dread && dread.frameTick(dt);
  // camera
  mv.applyCamera(dt, now / 1000); dread && dread.camFx(camera); goop && goop.camFx(camera);
  const sh = G.shake || 0; G.shake = Math.max(0, sh - dt * 1.5); if (sh > 0) { camera.rotation.x += (Math.random() - .5) * sh * .05; camera.rotation.y += (Math.random() - .5) * sh * .05; camera.rotation.z += (Math.random() - .5) * sh * .03; }
  const fov = (innerWidth < innerHeight ? 76 : 72) + mv.fovOffset() + (G.chase ? P.speed01 * 6 : 0) + (dread ? dread.fov() : 0) + (goop ? goop.fov() : 0); if (Math.abs(camera.fov - fov) > .05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 5); camera.updateProjectionMatrix(); }
  const outdoor = world.isOutdoor && world.isOutdoor(P.x, P.z) && (!world.zoneAt || world.zoneAt(P.x, P.z) === 'gallery'), inW = world.inWater && world.inWater(P.x, P.z); P.wet = Math.min(1, Math.max(0, P.wet + dt * (outdoor ? .05 : inW ? .2 : -.004)));
  body.update(dt, { speed01: P.speed01, turnRate: P.turn / Math.max(dt, 1e-3) * .02, bobPhase: P.bob, exertion01: P.ex, sweat01: P.sweat, lookPitch: P.pitch, time: now / 1000, fear01: P.fear, reach01: G.chase ? 0 : (G.torch ? undefined : Math.max(0, P.fear - .7) * 2), wet01: P.wet, floorY: P.fy });
  P.turn = 0;
  if (rain) { const a = rain.geometry.attributes.position, arr = a.array, fall = dt * 9; for (let i = 0; i < arr.length; i += 6) { arr[i + 1] -= fall; arr[i + 4] -= fall; if (arr[i + 4] < -.15) { arr[i + 1] += 6; arr[i + 4] += 6; } } a.needsUpdate = true; }
  $('vig').style.opacity = (post.enabled ? P.fear * .35 : .55 + P.fear * .4) + (1 - P.stamina) * .15;
  post.setFear(Math.min(1, P.fear * .7 + (G.chase ? .3 : 0))); if ((G.shake || 0) > .9 && !G._hit) { G._hit = 1; post.hit(1); } if ((G.shake || 0) < .3) G._hit = 0;
  renderer.info.autoReset = false; renderer.info.reset(); const _t0 = performance.now();
  if (G.torch && body.phone.setBeamHaze) body.phone.setBeamHaze(world && world.darkAt ? .35 + .65 * world.darkAt(P.x, P.z) : 1);   // v2 look pass: the beam shows most in the dark
  post.render(scene, camera, dt); dread && dread.afterRender();
  window.__perf = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, gpuSubmitMs: +(performance.now() - _t0).toFixed(1), cpuMs: +(performance.now() - now).toFixed(1), pr: renderer.getPixelRatio() };
  // keep it playable on slower phones: drop the render resolution until frames come back under ~33 ms
  perf.n++; perf.acc += dt; if (perf.acc > 2.5 && !qs.has('pr')) { const fps = perf.n / perf.acc; perf.n = 0; perf.acc = 0; const pr = renderer.getPixelRatio();
    if (fps < 28 && pr > .55) { renderer.setPixelRatio(Math.max(.55, pr * .82)); resize(); } else if (fps > 55 && pr < PRMAX()) { renderer.setPixelRatio(Math.min(PRMAX(), pr * 1.1)); resize(); } }
  if (G.raised && G.choice && !$('choices').childElementCount && !(body.phone.screenRect && body.phone.screenRect())) renderChoices();
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.fov = w < h ? 76 : 70; camera.updateProjectionMatrix(); body && body.resize && body.resize(w, h); }
addEventListener('resize', resize);

// ------------------------------------------------------------------ boot
body = createBody(scene, camera, { quality: QUAL });
const lure = createLure({ scene, camera, renderer }); window.__lure = lure;
// debug jumps to each Lure beat: ?lure=found|overgrown (the endings shots), ?lure=gills|eastwing|grate (with ?night=1|4|5)
const LURE_JUMP = { gills: ['galE4', 27.5, 38.2, 0], eastwing: ['stairwin', null, null, -Math.PI / 2] };
window.__dbg = { world: () => world, mv, camera, renderer, THREE, scene };   // test hook: headless checks teleport against walls
window.__lureJump = (k) => { if (k === 'grate') { mv.teleport(-9.6, -76.9, Math.PI / 2); return true; } const j = LURE_JUMP[k]; if (!j || !world.warp) return false; const w = world.warp(j[0], j[1], j[2]); if (!w) return false; mv.teleport(w.x, w.z, j[3]); return w; };
const fauna = createFauna(scene, { quality: QUAL, touch: TOUCH }); fauna.setAudio(A);
A.onHeard && A.onHeard(() => { if (hunt.on) hunt.boost = 4; });
mara = figure({ coat: 0x7f99a6, skin: 0x4a2e22, h: 1.68 }); mara.traverse(o => o.layers.set(1)); mara.visible = false; scene.add(mara);
const HAPTIC = { bell: [200], fish: [600, 1400], freeze: [800] };
function haptic(k) { try { navigator.vibrate && navigator.vibrate(HAPTIC[k] || k); } catch (_) {} }
mech = createMechanics({ scene, camera, G, P, A, api, store, world: () => world, sub, haptic, realWait, floorAt: floorAtXZ, hidden: () => !!mv.hide.mode,
  teleport: (x, z, yaw) => { mv.teleport(x, z, yaw); },
  trailBack: m => { const k = Math.max(0, trail.length - 1 - Math.round(m * 2)); if (trail.length < 8) return null; const q = trail[k], q2 = trail[Math.min(trail.length - 1, k + 2)]; trail.length = k + 1; hunt.idx = Math.min(hunt.idx, k); return { x: q.x, z: q.z, yaw: Math.atan2(-(q2.x - q.x), -(q2.z - q.z)) || P.yaw }; },
  huntOn: () => hunt.on, busy: () => $('choices').childElementCount > 0 || !!(hale && !hunt.on), haleBehind: d => placeHaleBehind(d), placeName: (k, d = k) => PLACE_NAMES[k] || d });
api.mech = mech;
dread = createDread({ scene, camera, renderer, G, P, A, api, world: () => world, sub, haptic, figure, floorAt: floorAtXZ, drawPhone, togglePhone,
  hideSpot: () => mv.hide.mode ? mv.hide.spot : null, hideExit: () => mv.hide.exit(),
  pauseHunt: on => { if (on) { hunt.wasOn = hunt.on; hunt.on = false; if (hale) hale.g.visible = false; } else { if (hale) hale.g.visible = true; hunt.on = !!hunt.wasOn; } } });
api.dread = dread; api.ball = () => dread.ball();
atmos = createAtmos({ scene, renderer, G, P, A, wait, los, quality: SET.quality === 'low' ? .3 : 1, hale: () => hale && hale.g && hale.g.visible ? hale.g : null, hunting: () => hunt.on }); api.atmos = atmos;
goop = createGoop({ scene, camera, G, P, A, api, world: () => world, sub, haptic, realWait, floorAt: floorAtXZ, teleport: (x, z, yaw) => mv.teleport(x, z, yaw) }); api.goop = goop;
scenes = createScenes({ scene, camera, G, P, A, api, world: () => world, figure, makeHale, floorAt: floorAtXZ }); api.scenes = scenes; window.__scenes = scenes;
minimap = createMinimap({ G, P, api, trail, world: () => world, drawPhone: () => drawPhone() }); api.minimap = minimap;
resize(); requestAnimationFrame(frame);
// every touch: keep the media session, and wake the sound back up if the phone suspended or interrupted it (calls, app switch, lock screen)
for (const ev of ['pointerdown', 'touchend', 'keydown']) addEventListener(ev, () => { mediaPlayback(); if (A.context && A.context.state !== 'running' && $('hud').classList.contains('on')) A.unlock(); }, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden && A.context && A.context.state !== 'running' && $('hud').classList.contains('on')) A.context.resume().catch(() => {}); });
G.gentle = store.get('gentle', false); $('gentle').checked = G.gentle; $('phones').checked = store.get('phones', false);
$('micbtn').onclick = async () => { A.unlock(); $('micnote').textContent = 'Asking…'; const r = await A.mic.request(); G.mic = r;
  $('micnote').textContent = r === 'granted' ? 'Listening. Breathe quietly near the porter.' : r === 'denied' ? 'No microphone. Mara breathes on her own.' : 'This page can’t use a microphone here, so Mara breathes on her own. It works when the game is opened as a downloaded file.'; };
$('begin').onclick = async () => { A.unlock(); A.setOutput && A.setOutput($('phones').checked ? 'headphones' : 'auto'); store.set('phones', $('phones').checked); G.gentle = $('gentle').checked; store.set('gentle', G.gentle); $('title').remove(); $('hud').classList.add('on'); 
  if (qs.get('cheat') === '1') Object.assign(G.flags, { confessed: true, trust: 5, bells: 4, haleHeard: true, stalker: 3 }); if (qs.get('cheat') === '2') G.flags.stalker = 4;
  if (qs.get('lure') === 'found' || qs.get('lure') === 'overgrown') { $('hud').classList.remove('on'); Cut.lure(qs.get('lure'), { gentle: G.gentle }).then(() => { window.__lureDone = true; }); return; }
  const n = +qs.get('night') || 1; runNight(Math.min(5, Math.max(1, n))); };
// ------------------------------------------------------------------ title screen, settings, saves
const stopBg = titleBackground($('tbg')); let hum = null;
$('title').addEventListener('pointerdown', () => { if (!hum) { hum = lullabyHum(); const n = document.querySelector('.tapnote'); if (n) n.remove(); } }, { once: false });
const leaveTitle = () => { stopBg(); hum && hum.stop(); hum = null; };
const showWarn = then => { $('hero').style.display = 'none'; $('warnp').hidden = false; $('title').scrollTop = 0; begin2 = then; };
let begin2 = null; const realBegin = $('begin').onclick;
$('begin').onclick = () => { store.set('warned', 1); leaveTitle(); (begin2 || realBegin)(); };
$('newshift').onclick = () => showWarn(null);
{ const sn = store.get('night', 1); if (sn > 1 && !qs.get('night')) { const b = document.createElement('button'); b.id = 'cont'; b.className = 'ghostb'; b.textContent = 'Continue: Night ' + sn; $('contslot').appendChild(b);
  const go = () => { const f = store.get('flags', null); if (f) Object.assign(G.flags, f); G.battery = Math.max(store.get('battery', 100), 60); qs.set('night', sn); realBegin(); };
  b.onclick = () => { if (store.get('warned', 0)) { A.unlock(); leaveTitle(); go(); } else showWarn(go); }; } }
function applySettings() {
  mv.settings.mouseSens = 0.0022 * SET.sens; mv.settings.touchSens = 2.0 * SET.sens; mv.settings.invertY = !!SET.invert;
  document.body.classList.toggle('sub-l', SET.sub === 'l'); document.body.classList.toggle('sub-xl', SET.sub === 'xl'); document.body.classList.toggle('scrim', !!SET.scrim);
}
applySettings();
let pausedBySet = false;
function openSettings() {
  $('s_sens').value = SET.sens; $('o_sens').textContent = (+SET.sens).toFixed(1) + '×'; $('s_inv').checked = !!SET.invert; $('s_q').value = SET.quality; $('s_sub').value = SET.sub; $('s_scrim').checked = !!SET.scrim; $('s_phones2').checked = store.get('phones', false);
  $('setp').hidden = false; if (!G.paused && $('hud').classList.contains('on')) { G.paused = true; pausedBySet = true; }
}
$('s_sens').oninput = () => { $('o_sens').textContent = (+$('s_sens').value).toFixed(1) + '×'; };
$('setclose').onclick = () => {
  const q0 = SET.quality; Object.assign(SET, { sens: +$('s_sens').value, invert: $('s_inv').checked, quality: $('s_q').value, sub: $('s_sub').value, scrim: $('s_scrim').checked }); store.set('settings', SET);
  const ph = $('s_phones2').checked; store.set('phones', ph); if ($('phones')) $('phones').checked = ph; A.setOutput && A.context && A.setOutput(ph ? 'headphones' : 'auto');
  applySettings(); if (q0 !== SET.quality) { post.enabled = SET.quality !== 'low' && qs.get('post') !== '0'; document.body.classList.toggle('post', post.enabled); renderer.setPixelRatio(PRMAX()); resize(); }
  $('setp').hidden = true; if (pausedBySet) { G.paused = false; pausedBySet = false; }
};
$('s_mic').onclick = async () => { await $('micbtn').onclick(); $('s_micnote').textContent = $('micnote').textContent; };
$('setopen').onclick = openSettings; $('gear').onclick = e => { e.stopPropagation(); openSettings(); };
$('help').textContent = TOUCH ? 'Left thumb walks, push past the ring to hurry. Drag on the right to look. Tap the phone to lift it.' : 'WASD to walk, Shift to hurry, mouse to look. V crouches, Z and R lean. Space lifts the phone, E uses, T torch, B front camera, M map, hold C to hold your breath.';
// v2 look pass: the torch-beam haze stops at the wall the torch points at
body.phone.setBeamClip && body.phone.setBeamClip((x, z) => { if (!world) return false; const c = world.collide(x, z, .05); return Math.abs(c.x - x) + Math.abs(c.z - z) > 1e-3; });
// On a phone a second finger never gets a 'click' (browsers only synthesise clicks for single touches), so Torch, Phone,
// Behind and Map did nothing while the other thumb was on the stick. Fire them on pointerup instead, once.
for (const id of ['phonebtn', 'torchbtn', 'cambtn', 'mapbtn']) {
  const el = $(id); if (!el) continue; let pid = null, fired = -1e9;
  el.addEventListener('pointerdown', e => { pid = e.pointerId; e.stopPropagation(); });
  el.addEventListener('pointerup', e => { if (e.pointerId !== pid) return; pid = null; const r = el.getBoundingClientRect();
    if (e.clientX < r.left - 12 || e.clientX > r.right + 12 || e.clientY < r.top - 12 || e.clientY > r.bottom + 12 || !el.onclick) return;
    fired = performance.now(); el.onclick(e); });
  el.addEventListener('pointercancel', () => { pid = null; });
  el.addEventListener('click', e => { if (performance.now() - fired < 800) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}
window.__api = api; window.__inter = inter; window.__pick = pick; window.__use = () => { if (near && near.hold) { fire(near); } else useNear(); };
