// Lullaby Shift / world: procedural textures and the shared surface shader.
// Every surface is a MeshPhongMaterial (so the body module's torch SpotLight still lights it) with an
// injected block that adds the fluorescent tubes as *line lights*: soft diffuse plus a long specular
// streak on anything wet, which is what makes a hospital floor read as freshly mopped or flooded.
import * as THREE from 'three';
import { applyTileables } from './tileables.js';   // v2: baked tileables (GRAPHICS item 4)

export const MAXFIX = 12;

// Shared uniforms: one object, referenced by every material the world makes.
export const U = {
  uTime: { value: 0 },
  uFixA: { value: Array.from({ length: MAXFIX }, () => new THREE.Vector4()) },   // tube start xyz, intensity
  uFixB: { value: Array.from({ length: MAXFIX }, () => new THREE.Vector4()) },   // tube end xyz, unused
  uFixBox: { value: Array.from({ length: MAXFIX }, () => new THREE.Vector4(0, 0, 0, 0)) }, // room rect x0 z0 x1 z1 (light stays in its room)
  uFixCol: { value: new THREE.Color(0.86, 1.0, 0.9) },
  uInk: { value: 0.08 },
  uFlick: { value: 1 },
  uEnvCol: { value: new THREE.Color(0.12, 0.15, 0.13) },
  uWetAll: { value: 1 },
  uShaft: { value: 0.07 },
  uWind: { value: 1 },
  uPush: { value: new THREE.Vector4(0, -99, 0, 0) },   // player feet xyz, push spring 0..1 (fronds bend away)
  uProbe: { value: null },      // live cube map of the room around you (reflection probe), linear HDR
  uProbeOn: { value: 0 },
  uBounceCol: { value: new THREE.Color(0.32, 0.36, 0.3) },   // floor albedo for one-bounce light
  uBounce: { value: 1 },
  uRipple: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, -99)) }, // x z y startTime
};

// ------------------------------------------------------------------------------------- textures
export function rnd(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const TEX = {};
function canvasTex(key, w, h, draw, { repeat = true, clampY = false } = {}) {
  if (TEX[key]) return TEX[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h, rnd(key.length * 7919 + key.charCodeAt(0) * 31 + (key.charCodeAt(1) || 0)));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = clampY ? THREE.ClampToEdgeWrapping : (repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping);
  t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  TEX[key] = t; return t;
}
function speck(g, w, h, r, n, cols, a = 1, size = 3) {
  for (let i = 0; i < n; i++) { g.globalAlpha = a * (0.3 + r() * 0.7); g.fillStyle = cols[Math.floor(r() * cols.length)]; g.beginPath(); g.arc(r() * w, r() * h, r() * size + 0.4, 0, 7); g.fill(); }
  g.globalAlpha = 1;
}
function drips(g, w, h, r, n, col, from = 0) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y0 = from + r() * h * 0.2, len = 30 + r() * h * 0.6; const gr = g.createLinearGradient(0, y0, 0, y0 + len);
    gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.globalAlpha = 0.15 + r() * 0.3; g.fillRect(x, y0, 1.5 + r() * 6, len);
  }
  g.globalAlpha = 1;
}
function blotch(g, w, h, r, n, col, a, size) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, s = size * (0.4 + r());
    const gr = g.createRadialGradient(x, y, 0, x, y, s); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = a * (0.4 + r() * 0.6); g.fillStyle = gr; g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  g.globalAlpha = 1;
}

// Each texture maps to world metres through UVs: u,v = metres * scale (set per material below).
const DRAW = {
  // 4 x 2 atlas of public-health posters and notices, aged. Tile order: wash hands, dengue, visiting hours, no smoking,
  // immunise, no running/diving, staff fete, a child's crayon drawing (with one figure too tall).
  posters: (g, w, h, r) => {
    const T = w / 4;
    const tile = (i, bg, draw) => { const x = (i % 4) * T, y = Math.floor(i / 4) * T; g.save(); g.translate(x, y); g.fillStyle = bg; g.fillRect(4, 4, T - 8, T - 8); draw(g); g.restore(); };
    const txt = (g, t, y, size, col, font = 'sans-serif') => { g.fillStyle = col; g.font = `bold ${size}px ${font}`; g.textAlign = 'center'; const sx = Math.min(1, (T - 30) / g.measureText(t).width); g.save(); g.translate(T / 2, y); g.scale(sx, 1); g.fillText(t, 0, 0); g.restore(); };
    tile(0, '#e9e4d2', g => { txt(g, 'WASH', 60, 44, '#1f4f7a'); txt(g, 'YOUR HANDS', 100, 34, '#1f4f7a'); g.fillStyle = '#e0b090'; for (const dx of [-30, 30]) { g.beginPath(); g.ellipse(T / 2 + dx, 170, 24, 40, dx > 0 ? 0.3 : -0.3, 0, 7); g.fill(); } g.fillStyle = 'rgba(80,160,220,0.5)'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(T / 2 + (r() - 0.5) * 100, 150 + r() * 60, 5 + r() * 6, 0, 7); g.fill(); } txt(g, 'BEFORE AND AFTER EVERY PATIENT', 236, 13, '#333'); });
    tile(1, '#f0d64a', g => { txt(g, 'DENGUE', 56, 48, '#111'); txt(g, 'EMPTY ALL', 96, 26, '#111'); txt(g, 'STANDING WATER', 124, 26, '#111'); g.strokeStyle = '#111'; g.lineWidth = 3; g.beginPath(); g.ellipse(T / 2, 180, 26, 9, 0, 0, 7); g.stroke(); for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(T / 2 + k * 12 - 12, 184); g.lineTo(T / 2 + k * 16 - 16 + s * 6, 214); g.stroke(); } g.beginPath(); g.moveTo(T / 2 - 10, 172); g.lineTo(T / 2 - 50, 150); g.moveTo(T / 2 + 10, 172); g.lineTo(T / 2 + 50, 150); g.stroke(); txt(g, 'MINISTRY OF HEALTH', 240, 14, '#111'); });
    tile(2, '#e8e2cc', g => { txt(g, 'VISITING', 54, 40, '#7a1e1a'); txt(g, 'HOURS', 92, 40, '#7a1e1a'); txt(g, '2 – 4 PM', 144, 30, '#222'); txt(g, '7 – 8 PM', 182, 30, '#222'); txt(g, 'TWO VISITORS PER BED', 226, 15, '#444'); });
    tile(3, '#f2efe4', g => { g.strokeStyle = '#b02020'; g.lineWidth = 14; g.beginPath(); g.arc(T / 2, 112, 70, 0, 7); g.stroke(); g.fillStyle = '#ddd'; g.fillRect(T / 2 - 50, 104, 90, 16); g.fillStyle = '#c84'; g.fillRect(T / 2 + 40, 104, 12, 16); g.beginPath(); g.moveTo(T / 2 - 50, 62); g.lineTo(T / 2 + 50, 162); g.stroke(); txt(g, 'NO SMOKING', 222, 30, '#b02020'); });
    tile(4, '#cfe3d6', g => { txt(g, 'IMMUNISE', 56, 40, '#1d5a3a'); txt(g, 'YOUR CHILD', 92, 30, '#1d5a3a'); g.fillStyle = '#6a4a32'; g.beginPath(); g.arc(T / 2, 150, 34, 0, 7); g.fill(); g.fillStyle = '#e8e0c8'; g.fillRect(T / 2 - 30, 186, 60, 30); txt(g, 'CLINIC TUESDAYS · FREE', 238, 14, '#1d5a3a'); });
    tile(5, '#2a6a9a', g => { txt(g, 'NO', 62, 44, '#f2f2ea'); txt(g, 'RUNNING', 104, 36, '#f2f2ea'); txt(g, 'NO', 154, 44, '#f2f2ea'); txt(g, 'DIVING', 196, 36, '#f2f2ea'); });
    tile(6, '#f0e8d8', g => { txt(g, "ST. WREN'S", 50, 30, '#3a3a8a'); txt(g, 'STAFF FETE', 88, 36, '#b04a20'); txt(g, 'SATURDAY 14TH', 124, 22, '#333'); txt(g, 'BAKE SALE · RAFFLE', 156, 18, '#333'); txt(g, 'STEEL BAND', 184, 18, '#333'); for (let i = 0; i < 12; i++) { g.fillStyle = ['#e04a3a', '#3a8ae0', '#e0c03a'][i % 3]; g.beginPath(); g.moveTo(14 + i * 20, 12); g.lineTo(24 + i * 20, 12); g.lineTo(19 + i * 20, 26); g.fill(); } });
    tile(7, '#f6f3ea', g => { g.lineWidth = 5; g.lineCap = 'round'; g.strokeStyle = '#2a7ad0'; g.beginPath(); g.moveTo(10, 220); g.lineTo(T - 10, 220); g.stroke(); g.strokeStyle = '#e0a020'; g.beginPath(); g.arc(200, 50, 22, 0, 7); g.stroke();
      const fig = (x, hh, col) => { g.strokeStyle = col; g.beginPath(); g.arc(x, 220 - hh - 12, 12, 0, 7); g.moveTo(x, 220 - hh); g.lineTo(x, 220 - hh * 0.4); g.moveTo(x, 220 - hh * 0.4); g.lineTo(x - 12, 218); g.moveTo(x, 220 - hh * 0.4); g.lineTo(x + 12, 218); g.moveTo(x - 18, 220 - hh * 0.8); g.lineTo(x + 18, 220 - hh * 0.8); g.stroke(); };
      fig(50, 80, '#d03a3a'); fig(95, 60, '#3a9a4a'); fig(130, 40, '#8a4ad0'); fig(205, 170, '#111'); g.fillStyle = '#d03a3a'; g.font = 'bold 18px sans-serif'; g.fillText('ME AN MUMMY', 20, 30); });
    // age: yellowing, foxing, tape at the corners, water damage at the bottom (poster rows only)
    g.save(); g.beginPath(); g.rect(0, 0, w, 2 * T); g.clip();
    g.fillStyle = 'rgba(150,120,50,0.12)'; for (let i = 0; i < 8; i++) g.fillRect((i % 4) * T + 4, Math.floor(i / 4) * T + 4, T - 8, T - 8);
    speck(g, w, 2 * T, r, 500, ['#8a7a4a', '#6a5a3a'], 0.25, 3); blotch(g, w, 2 * T, r, 14, '#7a6a3a', 0.2, 40); g.restore();
    for (let i = 0; i < 8; i++) { const x = (i % 4) * T, y = Math.floor(i / 4) * T; g.fillStyle = 'rgba(230,225,190,0.7)'; for (const [a, b] of [[6, 6], [T - 30, 6]]) g.fillRect(x + a, y + b, 24, 10); }
    // ---- grime decals, rows 3-4, on transparent: water stain, mould, rust run, scuffs, crack, muddy footprints, splatter, drag smear
    const D = (i, fn) => { const x = (i % 4) * T, y = (2 + Math.floor(i / 4)) * T; g.save(); g.beginPath(); g.rect(x, y, T, T); g.clip(); g.translate(x, y); fn(g); g.restore(); };
    const soft = (g, cx, cy, rad, col, a) => { const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rad); gr.addColorStop(0, col.replace('A', a)); gr.addColorStop(1, col.replace('A', 0)); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, rad, 0, 7); g.fill(); };
    D(0, g => { for (let k = 0; k < 5; k++) { g.strokeStyle = `rgba(110,80,40,${0.35 - k * 0.05})`; g.lineWidth = 3 + r() * 4; g.beginPath(); for (let a = 0; a <= 6.3; a += 0.2) { const rr = (40 + k * 16) * (0.85 + 0.3 * Math.sin(a * 3 + k) * r()); g.lineTo(128 + Math.cos(a) * rr, 128 + Math.sin(a) * rr); } g.closePath(); g.stroke(); } soft(g, 128, 128, 110, 'rgba(120,95,50,A)', 0.3); });
    D(1, g => { soft(g, 128, 128, 120, 'rgba(20,30,18,A)', 0.45); for (let k = 0; k < 900; k++) { const a = r() * 6.3, d = Math.pow(r(), 0.7) * 115; g.fillStyle = `rgba(${10 + r() * 30},${25 + r() * 30},${12 + r() * 15},${0.3 + r() * 0.6})`; g.beginPath(); g.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 0.8 + r() * 3.5 * (1 - d / 130), 0, 7); g.fill(); } });
    D(2, g => { for (let k = 0; k < 7; k++) { const x = 100 + r() * 56, len = 120 + r() * 130, wd = 4 + r() * 12; const gr = g.createLinearGradient(0, 0, 0, len); gr.addColorStop(0, 'rgba(120,60,20,0.75)'); gr.addColorStop(1, 'rgba(110,60,25,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(x - wd / 2, 0); g.quadraticCurveTo(x + (r() - 0.5) * 10, len * 0.6, x, len); g.quadraticCurveTo(x + (r() - 0.5) * 10, len * 0.6, x + wd / 2, 0); g.fill(); } soft(g, 128, 6, 60, 'rgba(120,60,20,A)', 0.6); });
    D(3, g => { g.lineCap = 'round'; for (let k = 0; k < 26; k++) { g.strokeStyle = `rgba(30,30,28,${0.15 + r() * 0.4})`; g.lineWidth = 1 + r() * 4; const x = 20 + r() * 200, y = 80 + r() * 100; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 20 + r() * 30, y - 6 + r() * 12, x + 40 + r() * 60, y + (r() - 0.5) * 16); g.stroke(); } });
    D(4, g => { g.strokeStyle = 'rgba(15,14,12,0.85)'; g.lineCap = 'round'; const br = (x, y, a, len, wd, d) => { if (d > 4 || len < 6) return; let px = x, py = y; g.lineWidth = wd; g.beginPath(); g.moveTo(px, py); for (let i = 0; i < 6; i++) { a += (r() - 0.5) * 0.9; px += Math.cos(a) * len / 6; py += Math.sin(a) * len / 6; g.lineTo(px, py); } g.stroke(); br(px, py, a + 0.6, len * 0.6, wd * 0.7, d + 1); if (r() < 0.6) br(px, py, a - 0.7, len * 0.5, wd * 0.6, d + 1); }; br(128, 10, 1.57, 110, 3, 0); });
    D(5, g => { const shoe = (x, y, a) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = 'rgba(40,30,18,0.75)'; g.beginPath(); g.ellipse(0, -28, 17, 30, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(0, 34, 13, 17, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,0.6)'; for (let i = 0; i < 6; i++) g.fillRect(-12, -50 + i * 9, 24, 3); g.restore(); }; shoe(92, 110, -0.12); shoe(164, 160, 0.1); });
    D(6, g => { for (let k = 0; k < 40; k++) { const a = r() * 6.3, d = Math.pow(r(), 1.5) * 110, rr = 2 + r() * 10 * (1 - d / 120); g.fillStyle = `rgba(${60 + r() * 30},${30 + r() * 15},${20},${0.5 + r() * 0.4})`; g.beginPath(); g.ellipse(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, rr * (1 + r()), rr, a, 0, 7); g.fill(); } soft(g, 128, 128, 40, 'rgba(70,35,20,A)', 0.5); });
    D(7, g => { for (let k = 0; k < 14; k++) { const y = 90 + k * 6 + r() * 4; const gr = g.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, 'rgba(30,28,24,0)'); gr.addColorStop(0.15, `rgba(30,28,24,${0.2 + r() * 0.3})`); gr.addColorStop(0.8, `rgba(30,28,24,${0.1 + r() * 0.2})`); gr.addColorStop(1, 'rgba(30,28,24,0)'); g.fillStyle = gr; g.fillRect(0, y, 256, 2 + r() * 4); } });
    g.drawImage(g.canvas, 0, 2 * T, w, 2 * T, 0, 2 * T, w, 2 * T);   // build up the grime: twice as dense
  },
  // 1 repeat = 2 m. Terrazzo with chips, a hairline grid every 50 cm.
  terrazzo: (g, w, h, r) => {
    g.fillStyle = '#8c9384'; g.fillRect(0, 0, w, h);
    speck(g, w, h, r, 2600, ['#c9cfc0', '#5d665a', '#a58d74', '#e3e4d8', '#6f7a69'], 0.75, 2.0);
    blotch(g, w, h, r, 10, '#56604f', 0.25, 90);
    g.strokeStyle = 'rgba(40,45,36,0.55)'; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4, h); g.stroke(); g.beginPath(); g.moveTo(0, i * h / 4); g.lineTo(w, i * h / 4); g.stroke(); }
  },
  // Ward wall: 1 repeat = 1 m wide x 3 m tall (v clamped). Sage gloss dado to 1.15 m, cream above, grime at skirting.
  wardwall: (g, w, h, r) => {
    const yd = h * (1 - 1.15 / 3);
    g.fillStyle = '#d4d2b8'; g.fillRect(0, 0, w, yd); speck(g, w, yd, r, 300, ['#bdbca0', '#e0dfca', '#a9a98c'], 0.3, 10);
    g.fillStyle = '#6f8f78'; g.fillRect(0, yd, w, h - yd); speck(g, w, h - yd, r, 120, ['#5f7f68', '#7fa088'], 0.35, 8);
    g.fillStyle = '#3d5245'; g.fillRect(0, yd - 6, w, 10);
    drips(g, w, h, r, 7, '#6a7550', 0); drips(g, w, h, r, 5, '#3c4a36', yd);
    const gr = g.createLinearGradient(0, h - 40, 0, h); gr.addColorStop(0, 'rgba(30,36,22,0)'); gr.addColorStop(1, 'rgba(30,36,22,0.7)'); g.fillStyle = gr; g.fillRect(0, h - 40, w, 40);
  },
  plaster: (g, w, h, r) => { g.fillStyle = '#b8bba2'; g.fillRect(0, 0, w, h); speck(g, w, h, r, 400, ['#9aa686', '#c6cfb4', '#8a9477'], 0.35, 12); drips(g, w, h, r, 14, '#4f5f36'); blotch(g, w, h, r, 6, '#55663a', 0.25, 60); },
  acoustic: (g, w, h, r) => {          // 1 repeat = 1.2 m: 2x2 ceiling tiles, sagging stains
    g.fillStyle = '#c3c4b0'; g.fillRect(0, 0, w, h); speck(g, w, h, r, 2200, ['#a9aa96', '#d2d3c2'], 0.4, 1.4);
    g.fillStyle = '#7d8070'; for (let i = 0; i <= 2; i++) { g.fillRect(i * w / 2 - 3, 0, 6, h); g.fillRect(0, i * h / 2 - 3, w, 6); }
    blotch(g, w, h, r, 3, '#8a7a4a', 0.35, 70); blotch(g, w, h, r, 2, '#4d5a34', 0.2, 50);
  },
  timberceil: (g, w, h, r) => { g.fillStyle = '#3b2e20'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 32) { const c = 70 + r() * 30 | 0; g.fillStyle = `rgb(${c + 20},${c},${c - 25})`; g.fillRect(x, 0, 29, h); } blotch(g, w, h, r, 6, '#1f2a14', 0.4, 60); },
  pooltile: (g, w, h, r) => {          // 1 repeat = 1 m: 8 x 8 tiles of 12.5 cm, cream grout
    g.fillStyle = '#c9c7ae'; g.fillRect(0, 0, w, h); const n = 8, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = r(); g.fillStyle = k < 0.04 ? '#b9d2c4' : (k < 0.5 ? '#bfe3dc' : '#b5ddd5'); g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4); }
    speck(g, w, h, r, 30, ['#8fa58f'], 0.18, 18);
  },
  floortile: (g, w, h, r) => {         // ward sluice / bathroom 15 cm white tile
    g.fillStyle = '#8d9283'; g.fillRect(0, 0, w, h); const n = 8, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = r(); g.fillStyle = k < 0.5 ? '#d9dccf' : '#cfd3c4'; g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4); }
    blotch(g, w, h, r, 5, '#6a6f4a', 0.25, 50);
  },
  concrete: (g, w, h, r) => { g.fillStyle = '#6c716b'; g.fillRect(0, 0, w, h); speck(g, w, h, r, 900, ['#5a5f5a', '#858a84', '#4a4f4b'], 0.5, 4); blotch(g, w, h, r, 8, '#2f3a33', 0.35, 70); drips(g, w, h, r, 14, '#2a3229'); },
  b1wall: (g, w, h, r) => {            // painted block: 1 repeat = 1.2 m x 3 m (v clamped). Teal dado, rust drips.
    g.fillStyle = '#7c8579'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += h / 15) { g.fillStyle = 'rgba(40,45,40,0.35)'; g.fillRect(0, y, w, 2); const off = ((y / (h / 15)) % 2) * w / 4; for (let x = off; x < w + 1; x += w / 2) g.fillRect(x, y, 2, h / 15); }
    const yd = h * (1 - 1.2 / 3); g.fillStyle = 'rgba(46,92,92,0.75)'; g.fillRect(0, yd, w, h - yd);
    drips(g, w, h, r, 18, '#6b3c1c'); blotch(g, w, h, r, 6, '#2b3a33', 0.35, 60);
    const gr = g.createLinearGradient(0, h - 70, 0, h); gr.addColorStop(0, 'rgba(20,30,26,0)'); gr.addColorStop(1, 'rgba(20,30,26,0.85)'); g.fillStyle = gr; g.fillRect(0, h - 70, w, 70);
  },
  locker: (g, w, h, r) => {            // 1 repeat = 1.2 m wide (4 doors), v clamped to 2 m
    g.fillStyle = '#4b5d63'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += w / 4) {
      g.fillStyle = '#26333a'; g.fillRect(x, 0, 3, h);
      for (let k = 0; k < 5; k++) g.fillRect(x + 14, 26 + k * 9, w / 4 - 28, 3);
      g.fillStyle = '#b9bdb6'; g.fillRect(x + w / 4 - 16, h * 0.48, 6, 18);
      g.fillStyle = '#e3dfc8'; g.fillRect(x + 12, h * 0.3, 24, 10);
    }
    speck(g, w, h, r, 260, ['#7a4a22', '#5c3a1c', '#8a5a2a'], 0.55, 5); drips(g, w, h, r, 10, '#5c3a1c');
  },
  wood: (g, w, h, r) => { g.fillStyle = '#8a6a48'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 4) { g.fillStyle = `rgba(${30 + r() * 30 | 0},${20 + r() * 15 | 0},10,${0.25 + r() * 0.3})`; g.fillRect(0, y, w, 2); } blotch(g, w, h, r, 4, '#1d150c', 0.4, 50); },
  louvre: (g, w, h, r) => {            // jalousie: horizontal timber slats, cloud between, a few slats missing
    g.fillStyle = '#9fb0a6'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      if (r() < 0.12) continue;
      const gr = g.createLinearGradient(0, y, 0, y + 12); gr.addColorStop(0, '#6c5236'); gr.addColorStop(1, '#2f2215'); g.fillStyle = gr; g.fillRect(0, y + 2, w, 11);
    }
    g.fillStyle = '#21170e'; g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h);
    speck(g, w, h, r, 80, ['#2f4a2a', '#51613a'], 0.5, 6);
  },
  zinc: (g, w, h, r) => { g.fillStyle = '#7d8580'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 16) { g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x, 0, 5, h); g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(x + 9, 0, 4, h); } blotch(g, w, h, r, 10, '#6b3c1c', 0.5, 40); },
  fabric: (g, w, h, r) => { g.fillStyle = '#9fb4b6'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 6) { g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, y, w, 2); } blotch(g, w, h, r, 6, '#6a6f4a', 0.3, 40); },
  leaf: (g, w, h, r) => {              // 2x2 atlas of wet tropical leaves on transparent
    g.clearRect(0, 0, w, h); const q = w / 2;
    const leaf = (cx, cy, s, kind) => {
      g.save(); g.translate(cx, cy);
      const cols = ['#0d4a1f', '#145c28', '#1b6e2e', '#0a3a18', '#2a7a32'];
      if (kind === 0) {                // monstera-ish with splits
        g.fillStyle = cols[1]; g.beginPath(); g.ellipse(0, 0, s * 0.44, s * 0.4, 0, 0, 7); g.fill();
        g.strokeStyle = 'rgba(0,0,0,1)'; g.globalCompositeOperation = 'destination-out'; g.lineWidth = s * 0.035;
        for (let k = 0; k < 7; k++) { const a = -2.6 + k * 0.75; g.beginPath(); g.moveTo(Math.cos(a) * s * 0.16, Math.sin(a) * s * 0.16); g.lineTo(Math.cos(a) * s * 0.5, Math.sin(a) * s * 0.5); g.stroke(); }
        g.globalCompositeOperation = 'source-over';
      } else if (kind === 1) {         // long philodendron blades
        for (let k = 0; k < 4; k++) { g.save(); g.rotate(-0.6 + k * 0.4); g.fillStyle = cols[k % 5]; g.beginPath(); g.ellipse(0, -s * 0.22, s * 0.09, s * 0.25, 0, 0, 7); g.fill(); g.restore(); }
      } else if (kind === 2) {         // fern
        g.strokeStyle = cols[2]; g.lineWidth = 3; g.beginPath(); g.moveTo(0, s * 0.45); g.quadraticCurveTo(s * 0.05, 0, -s * 0.05, -s * 0.45); g.stroke();
        for (let k = 0; k < 16; k++) { const t = k / 16, y = s * 0.42 - t * s * 0.85, l = s * 0.24 * Math.sin(t * Math.PI) + 4; g.fillStyle = cols[(k + 1) % 4]; g.beginPath(); g.ellipse(-l / 2, y, l / 2, 3.5, -0.3, 0, 7); g.ellipse(l / 2, y, l / 2, 3.5, 0.3, 0, 7); g.fill(); }
      } else {                         // heart-shaped vine leaves
        for (let k = 0; k < 5; k++) { const x = (r() - 0.5) * s * 0.6, y = (r() - 0.5) * s * 0.6, z = s * (0.12 + r() * 0.1); g.fillStyle = cols[k % 5]; g.beginPath(); g.moveTo(x, y + z); g.bezierCurveTo(x - z * 1.3, y, x - z * 0.6, y - z * 1.1, x, y - z * 0.5); g.bezierCurveTo(x + z * 0.6, y - z * 1.1, x + z * 1.3, y, x, y + z); g.fill(); }
      }
      g.restore();
    };
    leaf(q / 2, q / 2, q * 0.95, 0); leaf(q * 1.5, q / 2, q * 0.95, 1); leaf(q / 2, q * 1.5, q * 0.95, 2); leaf(q * 1.5, q * 1.5, q * 0.95, 3);
    // a wet sheen: lighter midribs
    g.globalCompositeOperation = 'source-atop'; speck(g, w, h, r, 300, ['#3f9a55', '#6fbf7a'], 0.25, 3); g.globalCompositeOperation = 'source-over';
  },
  flower: (g, w, h, r) => { g.clearRect(0, 0, w, h); for (let k = 0; k < 6; k++) { g.save(); g.translate(w / 2, h / 2); g.rotate(k * Math.PI / 3); g.fillStyle = '#f4f1e6'; g.beginPath(); g.ellipse(0, -h * 0.22, w * 0.1, h * 0.22, 0, 0, 7); g.fill(); g.restore(); } g.fillStyle = '#d8d27a'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.06, 0, 7); g.fill(); },
  sky: (g, w, h, r) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#c9d3cc'); gr.addColorStop(1, '#7f8f86'); g.fillStyle = gr; g.fillRect(0, 0, w, h); blotch(g, w, h, r, 20, '#e8ece6', 0.4, 60); },
  ink: (g, w, h) => {                  // Ellie's arrow plus a one-eyed Inkwell, thick black marker
    g.clearRect(0, 0, w, h); g.strokeStyle = '#080808'; g.fillStyle = '#080808'; g.lineCap = 'round'; g.lineJoin = 'round';
    g.lineWidth = 14; g.beginPath(); g.moveTo(70, 150); g.bezierCurveTo(140, 120, 230, 160, 330, 128); g.moveTo(290, 90); g.lineTo(338, 128); g.lineTo(286, 170); g.stroke();
    g.lineWidth = 7; g.beginPath(); g.arc(70, 64, 30, Math.PI * 1.05, Math.PI * 1.95); g.stroke();           // head
    g.beginPath(); for (let k = 0; k < 4; k++) { g.moveTo(48 + k * 14, 70); g.quadraticCurveTo(40 + k * 16, 100, 52 + k * 14, 112); } g.stroke();  // arms
    g.beginPath(); g.ellipse(70, 54, 10, 12, 0, 0, 7); g.stroke(); g.beginPath(); g.arc(70, 56, 4, 0, 7); g.fill(); // the eye, always open
    g.beginPath(); g.moveTo(36, 38); g.lineTo(104, 38); g.moveTo(44, 38); g.quadraticCurveTo(70, 8, 96, 38); g.stroke(); // deerstalker
  },
  carpet: (g, w, h, r) => { g.fillStyle = '#4f6a66'; g.fillRect(0, 0, w, h); speck(g, w, h, r, 3000, ['#3f5a56', '#617d78', '#6e6a4a', '#2f4440'], 0.6, 1.3); blotch(g, w, h, r, 8, '#2c3a2a', 0.45, 60); blotch(g, w, h, r, 4, '#6a5a3a', 0.3, 40); },
  soil: (g, w, h, r) => { g.fillStyle = '#2e2a1e'; g.fillRect(0, 0, w, h); speck(g, w, h, r, 1600, ['#3d3626', '#1f1c14', '#4a4a2a', '#2a3a1e'], 0.7, 3); blotch(g, w, h, r, 10, '#14120c', 0.5, 50); speck(g, w, h, r, 120, ['#cfcfc0', '#9aa080'], 0.35, 5); },
  grate: (g, w, h) => { g.fillStyle = '#2a2d2a'; g.fillRect(0, 0, w, h); g.fillStyle = '#585d57'; for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 8, h); },
  bedsheet: (g, w, h, r) => { g.fillStyle = '#d9dccd'; g.fillRect(0, 0, w, h); blotch(g, w, h, r, 6, '#7a7a4a', 0.35, 30); blotch(g, w, h, r, 3, '#3d4a2a', 0.3, 40); },
};

export function tex(kind) {
  const big = { posters: 1024, terrazzo: 512, leaf: 512, ink: 384, wardwall: 256, b1wall: 256, locker: 256 };
  const s = big[kind] || 256;
  if (kind === 'wardwall' || kind === 'b1wall') return canvasTex(kind, s, s * 3, DRAW[kind], { clampY: true });
  if (kind === 'locker') return canvasTex(kind, s, s * 2, DRAW[kind], { clampY: true });
  if (kind === 'ink') return canvasTex(kind, 384, 192, DRAW[kind], { repeat: false });
  if (kind === 'posters') return canvasTex(kind, 1024, 1024, DRAW[kind], { repeat: false });
  return canvasTex(kind, s, s, DRAW[kind]);
}

// Text signs: room numbers, "SLUICE", "WARD C". Cached by text.
export function signTex(text, { w = text.length > 9 ? 512 : 256, h = 96, bg = '#e6e2cf', fg = '#1d2a22', font = 'bold 54px sans-serif', age = 0.5 } = {}) {
  return canvasTex('sign:' + text + bg, w, h, (g, W, H, r) => {
    g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    const sx = Math.min(1, W * 0.9 / Math.max(1, g.measureText(text).width)); g.save(); g.translate(W / 2, H / 2 + 3); g.scale(sx, 1); g.fillText(text, 0, 0); g.restore();
    blotch(g, W, H, r, 4, '#5a5a3a', 0.25 * age * 2, 30); drips(g, W, H, r, 4, '#3a3a22');
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 6; g.strokeRect(0, 0, W, H);
  }, { repeat: false });
}

// ------------------------------------------------------------------------------------- shader
const GLSL_PARS_V = /* glsl */`
varying vec3 vWPos; varying vec3 vWNrm; varying vec3 vLPos;
uniform float uSway; uniform float uWind; uniform float uTime;
attribute vec2 aFix; uniform vec4 uPush;
`;
// Foliage in the wind: a frond bends from its stem. aFix.x is how far a vertex is from the stem (0 base, 1 tip, squared),
// so the base stays put and the tip swings. A gust moves a clump as one; you brushing past pushes the tips away and
// they spring back (uPush: your feet xyz and a 0..1 spring the CPU runs).
const GLSL_SWAY = /* glsl */`
  if (uSway > 0.0) {
    float flex = aFix.x;
    mat4 swM = modelMatrix;
  #ifdef USE_BATCHING
    swM = modelMatrix * batchingMatrix;   // v2: cells drawn through a BatchedMesh sway the same as unbatched
  #endif
  #ifdef USE_INSTANCING
    swM = swM * instanceMatrix;
  #endif
    vec3 wp0 = (swM * vec4(transformed, 1.0)).xyz;
    float gust = 0.55 + 0.45 * sin(uTime * 0.37 + wp0.x * 0.05) * sin(uTime * 0.23 + wp0.z * 0.07);
    float ph = wp0.x * 0.9 + wp0.z * 0.7;
    vec3 off = vec3(sin(uTime * 1.7 + ph) + 0.4 * sin(uTime * 4.3 + ph * 3.1), 0.35 * sin(uTime * 2.9 + ph * 1.7), cos(uTime * 1.3 + ph * 1.2) + 0.4 * sin(uTime * 3.7 + ph * 2.3));
    off *= uWind * gust * 0.075 * flex;
    off.y -= 0.03 * flex * gust * uWind;                  // the tip sags a little more in a gust
    vec3 pd = wp0 - uPush.xyz; float dd = length(pd.xz);
    float infl = (1.0 - smoothstep(0.15, 0.75, dd)) * step(pd.y, 1.7) * step(-0.1, pd.y);
    vec2 away = pd.xz / max(dd, 1e-3);
    off += vec3(away.x, -0.35, away.y) * infl * 0.22 * uPush.w * flex;
    transformed += (inverse(mat3(swM)) * off) * uSway;
  }
`;
const GLSL_V = /* glsl */`
  { vec4 lp = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    lp = batchingMatrix * lp;
  #endif
  #ifdef USE_INSTANCING
    lp = instanceMatrix * lp;
  #endif
    vLPos = transformed; vWPos = (modelMatrix * lp).xyz;   // vLPos: the cell's own space, batched (instanced) or not
    vec3 on = objectNormal;
  #ifdef USE_BATCHING
    on = mat3(batchingMatrix) * on;
  #endif
  #ifdef USE_INSTANCING
    on = mat3(instanceMatrix) * on;
  #endif
    vWNrm = normalize(mat3(modelMatrix) * on); }
`;
const GLSL_PARS_F = /* glsl */`
#define MAXFIX ${MAXFIX}
uniform vec4 uFixA[MAXFIX]; uniform vec4 uFixB[MAXFIX]; uniform vec4 uFixBox[MAXFIX]; uniform vec3 uFixCol;
uniform float uTime; uniform float uWet; uniform float uPuddle; uniform float uGrime; uniform float uSpecK;
uniform samplerCube uProbe; uniform float uProbeOn; uniform vec3 uBounceCol; uniform float uBounce; uniform float uWetAll; uniform vec4 uRipple[6]; uniform vec3 uEnvCol;
varying vec3 vWPos; varying vec3 vWNrm; varying vec3 vLPos;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y); }
`;
// Grime, in cell-local space so a cloned room is just as dirty: rising damp and dark run-off streaks on walls,
// trodden dirt and a darker band along the skirting on floors. Strength per material (uGrime).
const GLSL_GRIME = /* glsl */`
  if (uGrime > 0.0) {
    vec3 n = normalize(vWNrm); float g = 0.0;
    if (abs(n.y) < 0.5) {
      float along = dot(vLPos.xz, vec2(abs(n.z), abs(n.x)));
      float y = mod(vLPos.y + 30.0, 3.0);
      float damp = (1.0 - smoothstep(0.05, 0.55 + 0.35 * vnoise(vec2(along * 1.3, 2.0)), y)) * (0.5 + 0.5 * vnoise(vec2(along * 3.0, y * 2.0)));
      float streak = smoothstep(0.55, 0.95, vnoise(vec2(along * 7.0, 0.5))) * smoothstep(0.2, 2.4, y) * (0.6 + 0.4 * vnoise(vec2(along * 20.0, y * 1.5)));
      float blot = smoothstep(0.55, 0.85, vnoise(vec2(along * 0.8, y * 0.8) + 7.0));
      g = damp * 0.45 + streak * 0.4 + blot * 0.2;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.6, 0.48), uGrime * damp * 0.6);  // tea-stain yellowing
    } else if (n.y > 0.5) {
      float d = vnoise(vLPos.xz * 0.6) * 0.6 + vnoise(vLPos.xz * 2.3 + 5.0) * 0.4;
      g = smoothstep(0.45, 0.85, d) * 0.45 + smoothstep(0.75, 0.95, vnoise(vLPos.xz * 9.0)) * 0.25;
    } else {
      g = smoothstep(0.5, 0.9, vnoise(vLPos.xz * 1.1)) * 0.5;                // ceiling water stains
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.85, 0.72, 0.5), uGrime * g);
    }
    diffuseColor.rgb *= 1.0 - uGrime * g * 0.55;
  }
`;
// After Phong's own lights: add tubes. N is the geometric world normal; puddles are procedural in cell-local space
// so a cloned room has the same puddles as its original.
const GLSL_F = /* glsl */`
  {
    vec3 N = normalize(vWNrm); if (!gl_FrontFacing) N = -N;
#ifdef USE_NORMALMAP
    N = normalize((vec4(normal, 0.0) * viewMatrix).xyz);   // v2 tileables: tubes see the baked relief too
#endif
    vec3 V = normalize(cameraPosition - vWPos);
    // specular anti-aliasing: where the normal turns faster than a pixel (the terrazzo grout grooves, a few mm wide,
    // seen from a few metres) the tube highlight landed on single pixels as a line of white sparkles. Fade it there.
    float specAA = 1.0 - smoothstep(0.08, 0.45, length(fwidth(N)));
    float wet = uWet * uWetAll;
    float pud = 0.0;
    if (uPuddle > 0.5 && N.y > 0.7) {
      float n = vnoise(vLPos.xz * 0.45) * 0.65 + vnoise(vLPos.xz * 1.7 + 3.1) * 0.35;
      pud = uPuddle > 1.5 ? 1.0 : smoothstep(0.55, 0.62, n);
      wet = max(wet, pud);
      if (uPuddle < 1.5) diffuseColor.rgb *= 1.0 - 0.3 * pud;
      // rain/drip rings and footstep ripples bend the puddle normal
      for (int i = 0; i < 6; i++) {
        vec4 rp = uRipple[i]; float age = uTime - rp.w; if (age < 0.0 || age > 2.5) continue;
        vec2 d = vWPos.xz - rp.xy; float r = length(d); float ring = r - age * 0.9;
        float a = exp(-ring * ring * 30.0) * (1.0 - age / 2.5) * 0.35;
        N.xz += normalize(d + 1e-4) * a * sin(ring * 40.0);
      }
      N = normalize(N);
    }
    vec3 R = reflect(-V, N);
    float shin = mix(18.0, 420.0, wet);
    vec3 diff = vec3(0.0), spec = vec3(0.0); float bounce = 0.0;
    for (int i = 0; i < MAXFIX; i++) {
      float I = uFixA[i].w; if (I <= 0.001) continue;
      vec4 bx = uFixBox[i];
      float out_ = max(max(bx.x - vWPos.x, vWPos.x - bx.z), max(bx.y - vWPos.z, vWPos.z - bx.w));
      float room = 1.0 - smoothstep(-0.05, 0.7, out_);
      if (room <= 0.0) continue;
      vec3 A = uFixA[i].xyz, B = uFixB[i].xyz, AB = B - A;
      float t = clamp(dot(vWPos - A, AB) / max(dot(AB, AB), 1e-4), 0.0, 1.0);
      vec3 L = A + AB * t - vWPos; float d2 = dot(L, L); float d = sqrt(d2); L /= d;
      float ndl = clamp((dot(N, L) + 0.2) / 1.2, 0.0, 1.0);
      diff += ndl * I / (1.0 + 0.55 * d2) * room;
      // one bounce: the lit floor under the tube glows back up onto walls, ceilings and the undersides of things
      vec3 Fp = vec3(A.x + AB.x * 0.5, A.y - 2.7, A.z + AB.z * 0.5) - vWPos; float fd2 = dot(Fp, Fp);
      bounce += max(dot(N, Fp * inversesqrt(max(fd2, 1e-4))), 0.0) * I / (1.0 + 0.35 * fd2) * room * smoothstep(-0.2, 0.6, vWPos.y - (A.y - 2.75));
      // specular: the point on the tube closest to the reflected ray, so highlights stretch like a real tube
      vec3 w0 = A - vWPos; float b = dot(R, AB), c = dot(AB, AB), dd = dot(R, w0), e = dot(AB, w0);
      float den = c - b * b; float s = clamp(den > 1e-4 ? (b * dd - e) / den : 0.0, 0.0, 1.0);
      vec3 L2 = normalize(A + AB * s - vWPos);
      float sp = pow(max(dot(R, L2), 0.0), shin) * (shin * 0.02 + 0.3);
      spec += sp * I / (1.0 + 0.08 * d2) * room * wet * specAA;
    }
    // the room itself in the wet: a soft sky/ceiling reflection, strongest at grazing angles
    float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    if (uProbeOn > 0.5) {
      // the live probe: the actual room, mirrored in puddles and smeared on wet surfaces
      vec3 env = textureCube(uProbe, R).rgb;
      float k = mix(0.2, 1.0, step(0.7, N.y));
      reflectedLight.indirectSpecular += env * wet * (0.04 + 0.85 * fres) * k * uSpecK * mix(0.5, 1.0, specAA);
    } else
      spec += uEnvCol * wet * (0.08 + 0.9 * fres) * smoothstep(-0.1, 0.4, R.y) / max(uFixCol, vec3(0.2));
    reflectedLight.indirectDiffuse += diffuseColor.rgb * uBounceCol * uFixCol * bounce * 0.22 * uBounce;
    reflectedLight.directDiffuse += diffuseColor.rgb * uFixCol * diff;
    reflectedLight.directSpecular += uFixCol * spec * (0.12 + 0.9 * wet) * uSpecK;
  }
`;

const ALL = [];
// Build a surface material. opts: map kind, color, wet (0..1 gloss), puddle (floors), side, alphaTest, transparent...
export function surface(opts = {}) {
  const m = new THREE.MeshPhongMaterial({
    color: opts.color ?? 0xffffff, map: opts.map ? tex(opts.map) : null, vertexColors: !!opts.vcol,
    shininess: opts.shininess ?? 20, specular: new THREE.Color(opts.specular ?? 0x222222),
    side: opts.side ?? THREE.FrontSide, alphaTest: opts.alphaTest ?? 0, transparent: !!opts.transparent, opacity: opts.opacity ?? 1,
    depthWrite: opts.depthWrite ?? true, emissive: new THREE.Color(opts.emissive ?? 0x000000),
  });
  const local = { uWet: { value: opts.wet ?? 0.1 }, uPuddle: { value: opts.puddle ?? 0 }, uGrime: { value: opts.grime ?? 0 }, uSway: { value: opts.sway ?? 0 }, uSpecK: { value: opts.specK ?? 1 } };
  m.userData.local = local;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, local);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + GLSL_PARS_V)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + GLSL_SWAY)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + GLSL_V);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL_PARS_F)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + GLSL_GRIME)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + GLSL_F);
  };
  m.customProgramCacheKey = () => 'lsw-surface';
  ALL.push(m); return m;
}

// Tube panels: unlit, brightness follows the same flicker as the light (computed in the vertex shader).
export function flicker(seed, t, bad) {
  if (bad >= 1.5) return 0;                               // dead tube
  const n = Math.floor(t * 7 + seed * 13);
  const r = Math.abs(Math.sin(n * 12.9898 + seed * 78.233) * 43758.5453) % 1;
  const off = r < bad * 0.4 ? 1 : 0;
  const hum = 0.94 + 0.06 * Math.sin(t * 6.1 + seed * 3);
  return (1 - off * 0.88) * hum;
}
export function panelMaterial() {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: U.uTime, uFixCol: U.uFixCol, uFlick: U.uFlick },
    vertexShader: /* glsl */`
      attribute vec2 aFix; uniform float uTime; varying float vB; varying vec2 vUv;
      #include <common>
      #include <fog_pars_vertex>
      void main(){
        float seed = aFix.x, bad = aFix.y;
        float n = floor(uTime * 7.0 + seed * 13.0);
        float r = fract(abs(sin(n * 12.9898 + seed * 78.233) * 43758.5453));
        float off = r < bad * 0.4 ? 1.0 : 0.0;
        float hum = 0.94 + 0.06 * sin(uTime * 6.1 + seed * 3.0);
        vB = bad >= 1.5 ? 0.0 : (1.0 - off * 0.88) * hum;
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uFixCol; uniform float uFlick; varying float vB; varying vec2 vUv;
      #include <common>
      #include <fog_pars_fragment>
      void main(){
        float edge = smoothstep(0.0, 0.25, min(vUv.y, 1.0 - vUv.y));
        vec3 c = mix(vec3(0.22,0.24,0.2), uFixCol * 1.6, vB * uFlick * (0.55 + 0.45 * edge));
        gl_FragColor = vec4(c, 1.0);
        #include <fog_fragment>
      }`,
    fog: true,
  });
  return m;
}

// Rain streaks: line segments falling in a vertex shader (no CPU per frame).
export function rainMaterial(color = 0xb8c8c0, opacity = 0.35) {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: U.uTime, uCol: { value: new THREE.Color(color) }, uOp: { value: opacity }, uWind: { value: 0 }, uLen: { value: 1 }, uFlash: { value: 0 } },   // wind, length, flash: driven by atmos.js
    vertexShader: /* glsl */`
      attribute float aPhase; attribute float aEnd; uniform float uTime, uWind, uLen; varying float vA;
      #include <common>
      #include <fog_pars_vertex>
      void main(){
        vec3 p = position; float h = 4.0; float sp = 7.5 + fract(aPhase * 7.1) * 2.0;
        float y = mod(aPhase * 97.0 * h - uTime * sp, h);
        p.y += y + aEnd * 0.3 * uLen; p.x += aEnd * (0.02 + 0.09 * uWind * uLen) - y * uWind * 0.18;
        vA = aEnd > 0.5 ? 0.0 : 1.0;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uCol; uniform float uOp, uFlash; varying float vA;
      #include <common>
      #include <fog_pars_fragment>
      void main(){ gl_FragColor = vec4(uCol * (1.0 + uFlash * 2.5), min(1.0, uOp * (1.0 + uFlash * 1.5)) * (0.3 + 0.7 * vA));
      #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, fog: true,
  });
}

// Blinking glow points: peenie wallies (green), a call-bell lamp (red), the amber streetlight bulb, EXIT-sign haze (3).
export function glowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: U.uTime, uPx: { value: Math.min(2, window.devicePixelRatio || 1) } },
    vertexShader: /* glsl */`
      attribute vec3 aG; uniform float uTime; uniform float uPx; varying float vA; varying vec3 vC; varying float vK;
      #include <common>
      #include <fog_pars_vertex>
      void main(){
        float ph = aG.x, sz = aG.y, ci = aG.z;
        float blink = ci < 0.5 ? smoothstep(0.55, 1.0, sin(uTime * (0.9 + ph) + ph * 40.0)) : (ci < 1.5 ? step(0.0, sin(uTime * 6.0)) : 1.0);
        vec3 p = position; if (ci < 0.5) { p.x += sin(uTime * 0.3 + ph * 9.0) * 0.25; p.y += sin(uTime * 0.21 + ph * 5.0) * 0.15; p.z += cos(uTime * 0.27 + ph * 7.0) * 0.25; }
        vA = 0.15 + 0.85 * blink; vC = ci < 0.5 ? vec3(0.55, 1.0, 0.45) : (ci < 1.5 ? vec3(1.0, 0.15, 0.1) : vec3(1.0, 0.7, 0.35));
        // v2 look pass: colour 3 is a lit EXIT sign's haze: green, steady, with a rare short dip; no hot core (the sign
        // face is the bright thing, this is only the air in front of it)
        vK = 1.0; if (ci > 2.5) { vC = vec3(0.3, 1.0, 0.45); vK = 0.0; vA = 1.0 - 0.6 * step(0.96, fract(sin(floor(uTime * 9.0) + ph * 17.0) * 43758.5)); }
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(sz * 600.0 * uPx / -mvPosition.z, 1.0, 24.0);
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      varying float vA; varying vec3 vC; varying float vK;
      #include <common>
      #include <fog_pars_fragment>
      void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard;
        // v2 look pass (cinema skill: no flat uniform halo): a small hot core that blooms, then thin haze falling off
        // fast, reaching zero at the sprite's edge. v1 was a filled disc with a linear ramp, which read as a flat blob.
        float core = exp(-d * d * 40.0), haze = exp(-d * 4.0) * (1.0 - d);
        gl_FragColor = vec4(vC * (core * 1.8 * vK + haze * (0.35 + 0.25 * (1.0 - vK))), vA);
      #ifdef USE_FOG
        #ifdef FOG_EXP2
          float ffog = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
        #else
          float ffog = smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        gl_FragColor.rgb *= 1.0 - ffog;   // additive: fade to nothing in fog, never to the fog colour
        #endif
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
  });
}


// Light shafts under the tubes: dusty fluorescent haze. Additive, fades at the frustum's edges, at the floor, and on faces seen edge-on.
// Flickers with its tube (same formula as panelMaterial) and with the global flicker.
export function shaftMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: U.uTime, uFixCol: U.uFixCol, uFlick: U.uFlick, uShaft: U.uShaft },
    vertexShader: /* glsl */`
      attribute vec4 aS; uniform float uTime; varying float vB; varying vec2 vS; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      #include <common>
      #include <fog_pars_vertex>
      void main(){
        float seed = aS.z, bad = aS.w;
        float n = floor(uTime * 7.0 + seed * 13.0);
        float r = fract(abs(sin(n * 12.9898 + seed * 78.233) * 43758.5453));
        vB = (1.0 - (r < bad * 0.4 ? 0.88 : 0.0)) * (0.94 + 0.06 * sin(uTime * 6.1 + seed * 3.0));
        vS = aS.xy;
        vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - wp.xyz;
        vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uFixCol; uniform float uFlick, uShaft, uTime; varying float vB; varying vec2 vS; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      #include <common>
      #include <fog_pars_fragment>
      void main(){
        float face = abs(dot(normalize(vN), normalize(vV)));
        float a = pow(face, 2.5) * (1.0 - smoothstep(0.2, 1.0, abs(vS.x))) * pow(1.0 - vS.y, 1.7) * smoothstep(0.0, 0.08, vS.y);
        // slow drifting dust in the light
        float dust = 0.75 + 0.25 * sin(vW.x * 3.1 + vW.y * 2.3 + uTime * 0.4) * sin(vW.z * 2.7 - vW.y * 1.7 + uTime * 0.31);
        float near = smoothstep(0.3, 1.6, length(vV));   // no haze in your face
        gl_FragColor = vec4(uFixCol * a * dust * near * vB * uFlick * uShaft, 1.0);
        #ifdef USE_FOG
        #ifdef FOG_EXP2
          float ffog = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
        #else
          float ffog = smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        gl_FragColor.rgb *= 1.0 - ffog;   // additive: fade to nothing in fog, never to the fog colour
        #endif
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, fog: true,
  });
}

// Rain-beaten skylight glass, seen from below: drops landing (a bead and a ring that spreads and fades), beads that sit,
// and rivulets running down the pane with a wobble. All procedural from the pane's own position, one draw per cell.
export function rainGlassMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: U.uTime, uFixCol: U.uFixCol, uEnvCol: U.uEnvCol, uRain: { value: 1 } },
    vertexShader: /* glsl */`
      varying vec2 vP;
      #include <common>
      #include <fog_pars_vertex>
      void main(){ vP = position.xz; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uRain; uniform vec3 uFixCol, uEnvCol; varying vec2 vP;
      #include <common>
      #include <fog_pars_fragment>
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      // one layer of landing drops: per grid cell, now and then a drop lands at a random spot (x: ring, y: bead, z: bead rim)
      vec3 drops(vec2 p, float sc, float rate, float keep){
        vec2 g = p * sc, id = floor(g), f = fract(g);
        float r = h21(id), per = 0.8 + r * 1.6, tt = uTime * rate + r * 10.0, cyc = floor(tt / per), t = fract(tt / per);
        float live = step(h21(id + cyc * 1.37), keep);
        vec2 c = vec2(0.2 + 0.6 * h21(id + cyc + 3.1), 0.2 + 0.6 * h21(id + cyc + 7.7));
        float d = length(f - c), rad = 0.07 + 0.06 * h21(id + 5.3);
        float ring = smoothstep(0.02, 0.0, abs(d - rad - t * 0.3)) * (1.0 - t) * (1.0 - t) * 0.6;
        float bead = smoothstep(rad, rad * 0.6, d) * (1.0 - t * 0.8);
        float hi = smoothstep(rad * 0.35, 0.0, length(f - c + vec2(rad * 0.3, -rad * 0.3))) * (1.0 - t * 0.8);
        return vec3(ring, bead, hi) * live;
      }
      void main(){
        vec2 p = vP;
        vec3 a = drops(p, 7.0, 1.0, 0.35), b = drops(p + 3.7, 12.0, 1.3, 0.22);
        // standing beads that do not move, a few, of different sizes
        vec2 gs = p * 18.0, ids = floor(gs), fs = fract(gs) - 0.5 - 0.3 * (vec2(h21(ids + 1.3), h21(ids + 2.9)) - 0.5);
        float br = 0.08 + 0.12 * h21(ids + 8.1), on0 = step(0.86, h21(ids));
        float sb = on0 * smoothstep(br, br * 0.55, length(fs)), shi = on0 * smoothstep(br * 0.4, 0.0, length(fs + vec2(br * 0.35, -br * 0.35)));
        // rivulets: a few thin wobbling streams running along z, a bright bead at the head and a wet, fading trail
        float col = p.x * 9.0, cid = floor(col), cr = h21(vec2(cid, 4.2));
        float on = step(0.72, cr);
        float wob = sin(p.y * 7.0 + cid * 3.1) * 0.16 + sin(p.y * 19.0 + cid) * 0.05;
        float dx = abs(fract(col) - 0.5 - wob);
        float run = fract(p.y * 0.35 + uTime * (0.12 + cr * 0.25) + cr * 7.0);
        float head = smoothstep(0.93, 0.985, run) * smoothstep(1.0, 0.985, run);
        float trail = on * (smoothstep(0.05, 0.0, dx) * smoothstep(0.2, 0.9, run) * 0.35 + smoothstep(0.12, 0.0, dx) * head);
        float body = clamp(a.y + b.y + sb + trail, 0.0, 1.0);          // water on the glass: darker lens
        float spark = clamp(a.z + b.z + shi + a.x + b.x * 0.7 + head * on * smoothstep(0.07, 0.0, dx), 0.0, 1.5) * uRain;
        // the pane itself: low night cloud through smeared glass, lit from below by the ward's tubes
        vec3 base = uEnvCol * 0.9 + vec3(0.015, 0.02, 0.025);
        vec3 lit = uFixCol * 0.4 + uEnvCol * 1.2;
        float smear = 0.5 + 0.5 * sin(p.x * 3.1 + sin(p.y * 2.3) * 1.7);
        vec3 c = base * (0.85 + 0.3 * smear) * (1.0 - body * 0.5 * uRain) + lit * spark;
        float alpha = clamp(0.28 + 0.1 * smear + body * 0.35 * uRain + spark * 0.4, 0.0, 0.9);
        gl_FragColor = vec4(c, alpha);
        #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: true,
  });
}

// Falling leaves: camera-independent tumbling cards that spiral down and loop. Lit flatly by the room's tube colour.
export function leafFallMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: U.uTime, uWind: U.uWind, uFixCol: U.uFixCol, uEnvCol: U.uEnvCol, map: { value: tex('leaf') } },
    vertexShader: /* glsl */`
      attribute vec2 aC; attribute vec3 aP; uniform float uTime, uWind; varying vec2 vUv; varying float vShade;
      #include <common>
      #include <fog_pars_vertex>
      void main(){
        float p = aP.x, H = aP.y, tile = aP.z;
        float sp = 0.28 + fract(p * 13.7) * 0.2;
        float y = H - mod(p * H * 7.0 + uTime * sp, H);
        float a = uTime * (0.9 + p) + p * 30.0;
        vec3 c = position + vec3(sin(a) * 0.35 + sin(uTime * 0.3 + p * 9.0) * 0.6 * uWind, y, cos(a * 0.8) * 0.35);
        // tumble: rotate the card about two axes
        float r1 = uTime * (1.5 + p * 2.0) + p * 40.0, r2 = uTime * 0.9 + p * 17.0;
        vec3 q = vec3(aC * 0.075, 0.0);
        q = vec3(q.x * cos(r1) - q.z * sin(r1), q.y, q.x * sin(r1) + q.z * cos(r1));
        q = vec3(q.x, q.y * cos(r2) - q.z * sin(r2), q.y * sin(r2) + q.z * cos(r2));
        vShade = 0.55 + 0.45 * abs(cos(r1) * cos(r2));
        float fade = smoothstep(0.0, 0.4, y) * smoothstep(H, H - 0.6, y);
        vec4 mvPosition = modelViewMatrix * vec4(c + q * fade, 1.0); gl_Position = projectionMatrix * mvPosition;
        vec2 base = vec2(mod(tile, 2.0) * 0.5, tile < 2.0 ? 0.5 : 0.0);
        vUv = base + (aC * 0.5 + 0.5) * 0.5;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D map; uniform vec3 uFixCol, uEnvCol; varying vec2 vUv; varying float vShade;
      #include <common>
      #include <fog_pars_fragment>
      void main(){ vec4 t = texture2D(map, vUv); if (t.a < 0.5) discard; gl_FragColor = vec4(t.rgb * (uEnvCol * 3.0 + uFixCol * 0.35) * vShade, 1.0);
      #include <fog_fragment>
      }`,
    side: THREE.DoubleSide, fog: true,
  });
}

// Contact shadows: a soft dark pad under furniture, so things sit on the floor instead of floating.
export function contactMaterial() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 4, 32, 32, 32); grd.addColorStop(0, 'rgba(0,0,0,1)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.6)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: t, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, fog: true });
}

// The material palette, keyed by name, created once.
let PAL = null;
export function palette() {
  if (PAL) return PAL;
  PAL = {
    terrazzo: surface({ grime: 0.6, map: 'terrazzo', vcol: true, wet: 0.35, puddle: 1, shininess: 60, specular: 0x333333 }),
    floortileDry: surface({ grime: 0.5, map: 'floortile', vcol: true, wet: 0.12, shininess: 60, specular: 0x333333 }),
    carpet: surface({ grime: 0.5, map: 'carpet', vcol: true, wet: 0.02, shininess: 5, specular: 0x111111 }),
    soil: surface({ map: 'soil', vcol: true, wet: 0.6, puddle: 1, shininess: 60 }),
    poolceil: surface({ grime: 0.6, map: 'pooltile', vcol: true, wet: 0.1, color: 0xf0f4f0 }),
    floortile: surface({ grime: 0.6, map: 'floortile', vcol: true, wet: 0.5, puddle: 1, shininess: 70, specular: 0x444444 }),
    concrete: surface({ grime: 0.7, map: 'concrete', vcol: true, wet: 0.45, puddle: 1, shininess: 40 }),
    pooltile: surface({ grime: 0.5, map: 'pooltile', vcol: true, wet: 0.35, puddle: 1, shininess: 80, specular: 0x555555 }),
    poolwall: surface({ grime: 0.7, map: 'pooltile', vcol: true, wet: 0.3, shininess: 80, specular: 0x555555 }),
    wardwall: surface({ grime: 0.9, map: 'wardwall', vcol: true, wet: 0.18, shininess: 30 }),
    plaster: surface({ grime: 0.9, map: 'plaster', vcol: true, wet: 0.12 }),
    b1wall: surface({ grime: 1, map: 'b1wall', vcol: true, wet: 0.3, shininess: 30 }),
    acoustic: surface({ grime: 0.7, map: 'acoustic', vcol: true, wet: 0.02 }),
    timberceil: surface({ grime: 0.4, map: 'timberceil', vcol: true, wet: 0.05 }),
    concceil: surface({ grime: 0.8, map: 'concrete', vcol: true, wet: 0.08, color: 0x9a9a9a }),
    louvre: surface({ map: 'louvre', vcol: true, wet: 0.2, emissive: 0x1a221e }),
    wood: surface({ grime: 0.4, map: 'wood', vcol: true, wet: 0.2, shininess: 30 }),
    locker: surface({ grime: 0.5, map: 'locker', vcol: true, wet: 0.35, shininess: 50, specular: 0x444444 }),
    paint: surface({ vcol: true, wet: 0.25, shininess: 40 }),                 // plain coloured props
    metal: surface({ vcol: true, wet: 0.7, shininess: 90, specular: 0x888888 }),
    fabric: surface({ map: 'fabric', vcol: true, wet: 0.05, side: THREE.DoubleSide }),
    sheet: surface({ map: 'bedsheet', vcol: true, wet: 0.15 }),
    leaf: surface({ sway: 1, specK: 0.3, map: 'leaf', vcol: true, wet: 0.85, alphaTest: 0.5, side: THREE.DoubleSide, shininess: 120, specular: 0x557755, emissive: 0x0a160c }),
    flower: surface({ sway: 1, map: 'flower', vcol: true, wet: 0.5, alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0x5a5a52 }),
    poster: (() => { const m = surface({ map: 'posters', vcol: true, wet: 0.12, side: THREE.DoubleSide, transparent: true, depthWrite: false }); m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; m.forceSinglePass = true; return m; })(),   // posters and grime decals share one atlas, one draw
    sky: new THREE.MeshBasicMaterial({ map: tex('sky'), fog: true }),
    nightsky: new THREE.MeshBasicMaterial({ map: tex('sky'), color: 0x55625f, fog: true }),   // above the skylights: low cloud at night
    zinc: surface({ map: 'zinc', vcol: true, wet: 0.6, shininess: 80, specular: 0x666666 }),
    grate: surface({ map: 'grate', vcol: true, wet: 0.6 }),
    panel: panelMaterial(),
    ink: new THREE.MeshBasicMaterial({ map: tex('ink'), transparent: true, opacity: 0.08, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, fog: true }),
    sign: null,   // signs get their own materials (one per text)
    water: surface({ color: 0x2a3a32, wet: 1, puddle: 2, transparent: true, opacity: 0.72, shininess: 300, specular: 0x667766, depthWrite: false }),
    glass: (m => (m.forceSinglePass = true, m))(surface({ specK: 0.35, color: 0xbfd0c8, wet: 1, transparent: true, opacity: 0.35, shininess: 200, specular: 0x999999, side: THREE.DoubleSide, depthWrite: false })),
    rainglass: rainGlassMaterial(),
    frosted: (m => (m.forceSinglePass = true, m))(surface({ color: 0xd9e2dc, wet: 0.4, transparent: true, opacity: 0.85, emissive: 0x3a423e, side: THREE.DoubleSide })),
    dark: new THREE.MeshBasicMaterial({ color: 0x050605, fog: true }),
  };
  applyTileables(PAL, surface);   // v2: baked albedo + normal pairs, and the Night 3 paper material
  return PAL;
}
const SIGNS = {};
export function signMaterial(text, o) {
  const k = text + JSON.stringify(o || {});
  if (!SIGNS[k]) SIGNS[k] = surface({ map: null, wet: 0.2, shininess: 40 }), SIGNS[k].map = signTex(text, o);
  // v2 look pass: o.lit makes a lightbox sign (EXIT). The face lights itself through its own texture, so only the pale
  // letters pass the bloom threshold: a thin bright edge on the glyphs, not a halo over the whole sign.
  if (o && o.lit && !SIGNS[k].emissiveMap) { SIGNS[k].emissiveMap = SIGNS[k].map; SIGNS[k].emissive.setScalar(o.lit); }
  return SIGNS[k];
}
export function setInk(v) { const p = palette(); p.ink.opacity = v; }
