// Lullaby Shift - the Fish dreams (2D, drawn live) and the card sequences.
// Narration is quoted from the author's story "Praescia Vita".
const $ = id => document.getElementById(id);
const sleep = (s) => new Promise(r => setTimeout(r, s * 1000 / Cut.speed));
function rnd(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function grad(c, x0, y0, x1, y1, stops) { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, col]) => g.addColorStop(o, col)); return g; }
function glow(c, x, y, r, col, a = 1) { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.globalAlpha = a; c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); c.globalAlpha = 1; }
function finish(c, w, h, grainA = 0.06, vig = 0.6) {
  const g = c.createRadialGradient(w / 2, h * 0.48, h * 0.25, w / 2, h * 0.48, h * 0.75); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${vig})`); c.fillStyle = g; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? 255 : 0},${Math.random() < 0.5 ? 240 : 0},200,${Math.random() * grainA})`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
}
function person(c, x, y, s, col = '#0b0907') { c.fillStyle = col; c.beginPath(); c.moveTo(x - 9 * s, y); c.quadraticCurveTo(x - 12 * s, y - 40 * s, x - 5 * s, y - 62 * s); c.lineTo(x + 5 * s, y - 62 * s); c.quadraticCurveTo(x + 12 * s, y - 40 * s, x + 9 * s, y); c.fill(); c.beginPath(); c.arc(x, y - 70 * s, 7 * s, 0, 7); c.fill(); }

// ---- the boarded platform (Fish 1 & 2)
function platform(c, w, h, T, o = {}) {
  c.save(); if (o.tilt) { c.translate(w / 2, h / 2); c.rotate(o.tilt * 0.35); c.scale(1 + o.tilt * 0.5, 1 + o.tilt * 0.5); c.translate(-w / 2, -h / 2 + o.tilt * h * 0.2); }
  const z = 1 + (o.push || 0) * 0.12; c.translate(w / 2, h * 0.42); c.scale(z, z); c.translate(-w / 2, -h * 0.42);
  c.fillStyle = grad(c, 0, 0, 0, h, [[0, '#3a332a'], [1, '#14110d']]); c.fillRect(-w, -h, w * 3, h * 3);
  const vx = w * 0.52, vy = h * 0.4;
  c.fillStyle = '#1e1a15'; c.beginPath(); c.moveTo(-w, 0); c.lineTo(w * 2, 0); c.lineTo(w * 2, h * 0.16); c.lineTo(vx + 30, vy - 30); c.lineTo(vx - 40, vy - 30); c.lineTo(-w, h * 0.16); c.fill();
  c.fillStyle = '#0d0b08'; c.beginPath(); c.moveTo(w * 0.56, h); c.lineTo(vx + 6, vy); c.lineTo(vx + 60, vy); c.lineTo(w * 2, h * 0.9); c.lineTo(w * 2, h); c.fill();
  c.strokeStyle = '#6b5a3e'; c.lineWidth = 2; for (const k of [0.66, 0.9]) { c.beginPath(); c.moveTo(w * k, h); c.lineTo(vx + 12 + (k - 0.66) * 60, vy); c.stroke(); }
  c.fillStyle = '#4a4234'; c.beginPath(); c.moveTo(-w, h); c.lineTo(-w, h * 0.56); c.lineTo(vx - 60, vy); c.lineTo(vx + 2, vy); c.lineTo(w * 0.54, h); c.fill();
  c.fillStyle = 'rgba(216,207,190,.6)'; c.beginPath(); c.moveTo(w * 0.5, h); c.lineTo(vx - 2, vy); c.lineTo(vx + 3, vy); c.lineTo(w * 0.56, h); c.fill();
  // headlight, turning the colour of the Room 12 call light
  if (o.light) { const r = o.red || 0, col = `rgba(${255},${Math.round(240 - 180 * r)},${Math.round(210 - 170 * r)},1)`; glow(c, vx + 34, vy + 4, 30 + o.light * h * 0.5, col, 0.35 + o.light * 0.6); }
  glow(c, vx + 26, vy + 6, 26, '#e3a33b', 0.9); glow(c, vx + 44, vy + 6, 26, '#e3a33b', 0.9);
  const r = rnd(4);
  for (let i = 0; i < 9; i++) { const d = i / 9, x = w * 0.02 + d * (vx - w * 0.14) + Math.sin(T * 0.5 + i) * 2, y = h * 0.86 - d * (h * 0.86 - vy - 14), s = 2.6 - d * 2.1; for (let k = 0; k < 3; k++) { c.globalAlpha = 0.28; person(c, x + (k - 1) * 3 * s, y, s * (0.96 + r() * 0.1), '#1a1611'); } c.globalAlpha = 1; }
  if (o.fall !== undefined) { const p = Math.min(1, o.fall); c.globalAlpha = 1 - p; person(c, w * 0.47, h * 0.62 + p * 40, 1.25, '#0b0907'); c.globalAlpha = 1; person(c, w * 0.4, h * 0.63, 1.3, '#120f0b'); c.strokeStyle = '#120f0b'; c.lineWidth = 5; c.beginPath(); c.moveTo(w * 0.41, h * 0.555); c.lineTo(w * 0.455, h * 0.55); c.stroke(); }
  if (o.man) { person(c, w * 0.43, h * 0.6, 1.5); c.fillStyle = 'rgba(216,207,190,.45)'; c.beginPath(); c.ellipse(w * 0.43, h * 0.6 - 102, 6, 4, 0, 0, 7); c.fill(); }
  if (o.elder) { c.fillStyle = '#080604'; c.beginPath(); c.moveTo(-10, h); c.quadraticCurveTo(w * 0.02, h * 0.42, w * 0.16, h * 0.36); c.quadraticCurveTo(w * 0.26, h * 0.4, w * 0.24, h); c.fill(); }
  c.restore(); finish(c, w, h, 0.09, 0.7);
}
// ---- the desolate world (Fish 3)
function desolate(c, w, h, T, o = {}) {
  c.fillStyle = grad(c, 0, 0, 0, h, [[0, '#6b5a2e'], [0.5, '#c9b458'], [0.62, '#8a7436'], [1, '#2a2212']]); c.fillRect(0, 0, w, h);
  const bend = o.bend || 0; glow(c, w * 0.28 - bend * w * 0.1, h * 0.5 - bend * 40, 60, '#fff3b8', 0.9); glow(c, w * 0.42 + bend * w * 0.1, h * 0.53 - bend * 40, 40, '#ffe9a0', 0.8);
  const r = rnd(9); for (let i = 0; i < 14; i++) { c.fillStyle = `rgba(233,214,140,${0.08 + r() * 0.1})`; c.beginPath(); c.ellipse((r() * 1.4 - 0.2) * w + Math.sin(T * 0.1 + i) * 14, h * (0.2 + r() * 0.35), 120 + r() * 120, 22 + r() * 26, 0, 0, 7); c.fill(); }
  c.fillStyle = '#3a2f18'; c.fillRect(0, h * 0.62, w, h); c.fillStyle = '#120d06'; c.beginPath(); c.ellipse(w * 0.5, h * 0.78, w * 0.3, h * 0.07, 0, 0, 7); c.fill();
  for (let i = 0; i < 4; i++) { c.fillStyle = '#6b6046'; c.beginPath(); c.ellipse(w * (0.3 + i * 0.13), h * 0.8 + (i % 2) * 6, 26, 9, 0.2 * (i - 1.5), 0, 7); c.fill(); }
  c.fillStyle = '#22324a'; c.beginPath(); c.moveTo(w * 0.44, h * 0.79); c.quadraticCurveTo(w * 0.43, h * 0.7, w * 0.47, h * 0.69); c.lineTo(w * 0.53, h * 0.69); c.quadraticCurveTo(w * 0.57, h * 0.7, w * 0.56, h * 0.79); c.fill();
  c.fillStyle = '#1a140c'; c.beginPath(); c.arc(w * 0.5, h * 0.665, 13, 0, 7); c.fill();
  if (o.fish) {                                         // never the whole Fish: lips, the edge of an eye, scales
    const d = o.fish, y = -h * 0.5 + d * h * 0.78;
    c.fillStyle = '#27352f'; c.beginPath(); c.ellipse(w * 0.5, y, w * 0.85, h * 0.42, 0, 0, 7); c.fill();
    c.strokeStyle = 'rgba(120,150,130,.25)'; c.lineWidth = 2; for (let i = 0; i < 40; i++) { c.beginPath(); c.arc(w * (0.05 + (i % 8) * 0.13), y + h * 0.1 + Math.floor(i / 8) * 34, 30, 0.2, 2.9); c.stroke(); }
    c.fillStyle = '#c98a8f'; c.beginPath(); c.ellipse(w * 0.5, y + h * 0.4, w * 0.2, h * 0.05 * (1 - (o.close || 0)), 0, 0, 7); c.fill(); c.fillStyle = '#1a0d10'; c.beginPath(); c.ellipse(w * 0.5, y + h * 0.4, w * 0.15, h * 0.03 * (1 - (o.close || 0)), 0, 0, 7); c.fill();
    const ex = w * (0.2 + (o.eye || 0) * 0.08), ey = y + h * 0.22; c.fillStyle = '#e9efe0'; c.beginPath(); c.arc(ex, ey, 34, 0, 7); c.fill(); c.fillStyle = '#050505'; c.beginPath(); c.arc(ex + (o.look ? 0 : 12), ey + (o.look ? 14 : 16), 15, 0, 7); c.fill();
    c.strokeStyle = '#3a0f14'; c.lineWidth = 3; c.beginPath(); c.moveTo(ex - 6, ey + 34); c.lineTo(ex - 8, ey + 70 + Math.sin(T) * 6); c.stroke();
  }
  finish(c, w, h, 0.07, 0.55);
}
// ---- the tavern, the plane-tree street, the dial (Fish 4)
function tavern(c, w, h, T, o = {}) {
  if (o.street) {
    c.fillStyle = grad(c, 0, 0, 0, h, [[0, '#0b0d14'], [1, '#14110d']]); c.fillRect(0, 0, w, h); c.fillStyle = '#1b1814'; c.fillRect(0, h * 0.72, w, h);
    const on = !(o.out || (Math.sin(T * 13) > 0.92)); c.fillStyle = '#181512'; c.fillRect(w * 0.2, h * 0.2, 6, h * 0.52); c.fillRect(w * 0.2, h * 0.2, 50, 5);
    if (on) { glow(c, w * 0.2 + 50, h * 0.22, 190, '#e3a33b', 0.5); c.fillStyle = '#ffd58a'; c.beginPath(); c.arc(w * 0.2 + 50, h * 0.22, 6, 0, 7); c.fill(); }
    c.fillStyle = '#4a4436'; c.fillRect(w * 0.62, h * 0.18, 44, h * 0.56); const r = rnd(6); for (let i = 0; i < 22; i++) { c.fillStyle = ['#8a836a', '#2f2b22', '#6b6450'][i % 3]; c.beginPath(); c.ellipse(w * 0.62 + r() * 44, h * (0.2 + r() * 0.5), 9, 14, r(), 0, 7); c.fill(); }
    c.fillStyle = '#12160f'; for (let i = 0; i < 30; i++) { c.beginPath(); c.ellipse(w * (0.4 + r() * 0.6), h * (0.02 + r() * 0.2), 46, 20, r() * 3, 0, 7); c.fill(); }
    person(c, w * 0.46, h * 0.75, 2.2, '#07070a');
  } else if (o.dial) {
    c.fillStyle = '#120c07'; c.fillRect(0, 0, w, h); glow(c, w / 2, h * 0.2, h * 0.6, '#e3a33b', 0.35); c.fillStyle = '#3a2414'; c.fillRect(0, h * 0.5, w, h);
    const R = w * (0.2 + (o.zoom || 0) * 0.12), x = w / 2, y = h * 0.55; c.fillStyle = '#c9b458'; c.beginPath(); c.arc(x, y, R + 10, 0, 7); c.fill(); c.fillStyle = '#e9e2c8'; c.beginPath(); c.arc(x, y, R, 0, 7); c.fill();
    c.fillStyle = '#27352f'; c.beginPath(); c.ellipse(x, y + R * 0.2, R * 0.6, R * 0.32, 0, 0, 7); c.fill(); c.fillStyle = '#1a0d10'; c.beginPath(); c.ellipse(x - R * 0.45, y + R * 0.2, R * 0.14, R * 0.12 * (0.6 + Math.sin(T) * 0.2), 0, 0, 7); c.fill();
    c.strokeStyle = '#1b1b1b'; c.lineCap = 'round'; c.lineWidth = 5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.sin(3.67 / 12 * 6.283) * R * 0.5, y - Math.cos(3.67 / 12 * 6.283) * R * 0.5); c.stroke(); c.lineWidth = 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.sin(40 / 60 * 6.283) * R * 0.8, y - Math.cos(40 / 60 * 6.283) * R * 0.8); c.stroke();
  } else {
    c.fillStyle = '#0f0a06'; c.fillRect(0, 0, w, h); c.fillStyle = '#e3a33b'; c.globalAlpha = 0.16; c.beginPath(); c.moveTo(w * 0.5, h * 0.12); c.lineTo(w * 0.1, h * 0.75); c.lineTo(w * 0.9, h * 0.75); c.fill(); c.globalAlpha = 1;
    c.fillStyle = '#ffd58a'; c.beginPath(); c.arc(w * 0.5, h * 0.12, 9, 0, 7); c.fill(); c.fillStyle = '#2a190d'; c.fillRect(0, h * 0.3, w * 0.14, h * 0.5); c.fillRect(w * 0.86, h * 0.3, w * 0.14, h * 0.5);
    const face = Math.floor(T / 2.2) % 2;                 // his face keeps changing: Hale's, then Mara's
    c.fillStyle = '#17110b'; c.beginPath(); c.moveTo(w * 0.3, h * 0.7); c.quadraticCurveTo(w * 0.32, h * 0.42, w * 0.5, h * 0.38); c.quadraticCurveTo(w * 0.68, h * 0.42, w * 0.7, h * 0.7); c.fill();
    c.fillStyle = face ? '#5a3d2b' : '#8f9a8a'; c.beginPath(); c.ellipse(w * 0.5, h * 0.44, 22, 27, 0, 0, 7); c.fill(); c.fillStyle = '#0c0805'; c.beginPath(); c.ellipse(w * 0.5, h * 0.415, 26, 20, 0, Math.PI, 0); c.fill();
    if (face) { c.beginPath(); c.arc(w * 0.5, h * 0.385, 11, 0, 7); c.fill(); }
    c.fillStyle = '#3a2414'; c.fillRect(w * 0.08, h * 0.68, w * 0.84, h * 0.4); c.fillStyle = '#c98a2a'; c.fillRect(w * 0.3, h * 0.64, 14, 24); c.fillRect(w * 0.64, h * 0.64, 14, 24);
  }
  finish(c, w, h, 0.08, 0.75);
}
// ---- the coast at low tide (Fish 5, and real)
function coast(c, w, h, T, o = {}) {
  c.fillStyle = grad(c, 0, 0, 0, h * 0.5, [[0, '#7f8e8c'], [1, '#b7c2be']]); c.fillRect(0, 0, w, h); c.fillStyle = grad(c, 0, h * 0.44, 0, h * 0.66, [[0, '#5e6e70'], [1, '#3a4a4e']]); c.fillRect(0, h * 0.44, w, h * 0.24);
  const fx = w * (0.7 - (o.push || 0) * 0.08), fy = h * 0.44, s = 1 + (o.push || 0) * 0.5;
  c.fillStyle = '#2c3638'; c.beginPath(); c.ellipse(fx, fy - 8 * s, 70 * s, 18 * s, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(fx + 64 * s, fy - 8 * s); c.lineTo(fx + 92 * s, fy - 24 * s); c.lineTo(fx + 92 * s, fy + 6 * s); c.fill();
  c.fillStyle = '#7f8e8c'; c.beginPath(); c.arc(fx - 48 * s, fy - 12 * s, 4 * s, 0, 7); c.fill();
  c.fillStyle = 'rgba(183,194,190,.4)'; c.fillRect(0, fy - 30, w, 34);
  c.fillStyle = '#9aa39c'; c.fillRect(0, h * 0.66, w, h); c.strokeStyle = 'rgba(232,236,230,.7)'; c.lineWidth = 1.4;
  for (let i = 0; i < 9; i++) { const y = h * (0.69 + i * 0.035); c.beginPath(); c.moveTo(0, y); c.quadraticCurveTo(w * 0.5 + Math.sin(i + T * 0.05) * 30 - (o.push || 0) * i * 6, y - 10, w, y + 2); c.stroke(); }
  c.fillStyle = '#2f3b2e'; [[0.08, 0.8, 12, 26], [0.14, 0.82, 9, 18], [0.9, 0.78, 13, 28], [0.95, 0.81, 8, 16]].forEach(([x, y, a, b]) => { c.beginPath(); c.ellipse(w * x, h * y, a, b, 0, 0, 7); c.fill(); });
  const my = h * 0.74 + (o.laugh ? Math.sin(T * 14) * 1.2 : 0); person(c, w * 0.36, my, 1.0, '#1b2122'); c.fillStyle = '#8e2a22'; c.fillRect(w * 0.36 - 3, my - 71, 2, 2); c.fillRect(w * 0.36 + 2, my - 71, 2, 2);
  if (!o.dry) { c.strokeStyle = 'rgba(232,236,230,.22)'; for (let i = 0; i < 26; i++) { const x = (i * 97 + T * 60) % w, y = (i * 61 + T * 330) % h; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 3, y + 14); c.stroke(); } }
  finish(c, w, h, 0.05, 0.35);
  if (o.white) { c.fillStyle = `rgba(255,255,255,${o.white})`; c.fillRect(0, 0, w, h); }
}
// ---- overgrown epilogue: the glasshouse at dawn
function roots(c, w, h, T, o = {}) {
  c.fillStyle = grad(c, 0, 0, 0, h, [[0, '#8f9a98'], [0.4, '#2b3d2f'], [1, '#0b1410']]); c.fillRect(0, 0, w, h);
  const r = rnd(21), pan = (o.pan || 0) * h * 0.3;
  for (let i = 0; i < 160; i++) { c.fillStyle = ['#1f4a2e', '#2f6b3a', '#0f2f1c', '#3a5a2e'][i % 4]; c.beginPath(); c.ellipse(r() * w, r() * h * 1.2 - pan, 30 + r() * 60, 9 + r() * 14, r() * 3, 0, 7); c.fill(); }
  for (let i = 0; i < 60; i++) { c.fillStyle = '#f4f1e8'; c.beginPath(); c.arc(r() * w, r() * h * 1.1 - pan, 3 + r() * 5, 0, 7); c.fill(); }
  c.strokeStyle = '#3a2c1c'; c.lineWidth = 5; for (let i = 0; i < 12; i++) { c.beginPath(); const x = r() * w; c.moveTo(x, h * 0.7 - pan + h * 0.3); c.bezierCurveTo(x + 30, h * 0.9, x - 40, h * 1.0, x + r() * 60 - 30, h * 1.2); c.stroke(); }
  c.fillStyle = `rgba(63,127,134,${0.5})`; c.fillRect(0, h * 1.12 - pan, w, h);
  finish(c, w, h, 0.05, 0.6);
}

const L = (text, d, quote) => ({ text, d, quote });
// Blender renders (window.__ART, embedded at build time) with a slow push; falls back to the live drawing.
const ART = {};
if (typeof window !== 'undefined' && window.__ART) for (const k in window.__ART) { ART[k] = new Image(); ART[k].src = window.__ART[k]; }
const withArt = (name, fb, o = {}) => (c, w, h, T, p) => {
  const im = ART[name]; if (!(im && im.complete && im.naturalWidth)) return fb(c, w, h, T, p);
  const z = (o.z0 || 1.02) + (o.z1 === undefined ? 0.1 : o.z1) * p; c.save();
  if (o.tilt) { const t = Math.max(0, p * 1.6 - 0.5); c.translate(w / 2, h / 2); c.rotate(t * 0.35); c.scale(1 + t * 0.5, 1 + t * 0.5); c.translate(-w / 2, -h / 2 + t * h * 0.2); }
  const k = Math.max(w / im.naturalWidth, h / im.naturalHeight) * z, dw = im.naturalWidth * k, dh = im.naturalHeight * k;
  c.fillStyle = '#000'; c.fillRect(-w, -h, w * 3, h * 3); c.drawImage(im, (w - dw) / 2 + (o.dx || 0) * p * w, (h - dh) * (h > w ? 0.5 : 0.42), dw, dh); c.restore();
  if (o.over) o.over(c, w, h, T, p);
  finish(c, w, h, o.grain === undefined ? 0.06 : o.grain, o.vig === undefined ? 0.5 : o.vig);
  if (o.white) { const a = Math.min(1, p * 1.3); c.fillStyle = `rgba(255,255,255,${a})`; c.fillRect(0, 0, w, h); }
};
const DREAMS = {
  1: () => [
    { dur: 6, draw: withArt('platform', (c, w, h, T, p) => platform(c, w, h, T, { push: p }), { z1: 0.05 }) },
    { draw: withArt('platform', (c, w, h, T, p) => platform(c, w, h, T, { push: 1 + p * 0.4, man: true }), { z0: 1.07, z1: 0.08 }), lines: [L('“You shouldn’t murmur like that.”', 3.5, 1), L('“I am sorry for what happens. You are too good for this world, and for the world to come.”', 6.5, 1)] },
    { draw: withArt('platform', (c, w, h, T, p) => platform(c, w, h, T, { push: 1.4 + p * 0.5, man: true }), { z0: 1.15, z1: 0.12 }), lines: [
      L('Praescient Realism was a philosophy I had meant to be entirely my own.', 5.5),
      L('I did not yet realise that it had been written a hundred times before, by me, and would be written again until I got it right.', 8),
      L('The foreknowledge of life was the central principle of my thesis: that the future can be read, and that the only thing a person can hold to against it is principle.', 9.5),
      L('Praescia vita.', 6, 2)] },
    { dur: 3.2, draw: withArt('platform', (c, w, h, T, p) => platform(c, w, h, T, { push: 2, tilt: Math.max(0, p * 1.6 - 0.5), light: p }), { z0: 1.27, z1: 0.05, tilt: true, over: (c, w, h, T, p) => glow(c, w * 0.62, h * 0.47, 40 + p * h * 0.5, '#fff0d2', 0.3 + p * 0.6) }), nudge: 1.0 }
  ],
  2: () => [
    { dur: 7, draw: withArt('platform2', (c, w, h, T, p) => platform(c, w, h, T, { push: p, fall: Math.max(0, p * 2.4 - 1) }), { z1: 0.06 }) },
    { draw: withArt('platform2', (c, w, h, T, p) => platform(c, w, h, T, { push: 1, elder: true }), { z0: 1.08, z1: 0.04, dx: 0.02 }), lines: [L('“You shouldn’t interfere.”', 3.5, 1), L('“This one doesn’t lead anywhere useful. I’ve followed it before.”', 6, 1)] },
    { draw: withArt('platform2', (c, w, h, T, p) => platform(c, w, h, T, { push: 1 + p, light: 0.15 + p * 0.85, red: Math.max(0, p * 4 - 3) }), { z0: 1.12, z1: 0.3, over: (c, w, h, T, p) => glow(c, w * 0.6, h * 0.46, 30 + p * h * 0.55, '#e8402f', 0.15 + p * 0.75) }), lines: [
      L('I had time. That was the cruelty of it.', 5),
      L('I could have moved. I could have reached him. But I had already seen this ending.', 7),
      L('Not this man. Not this station. But the pattern: the way consequence settles into silence before impact, the way choice disguises itself as inevitability.', 10)], tail: 3 }
  ],
  3: () => [
    { dur: 6, draw: withArt('desolate', (c, w, h, T) => desolate(c, w, h, T), { z0: 1.25, z1: -0.1 }) },
    { draw: withArt('desolate', (c, w, h, T, p) => desolate(c, w, h, T, { fish: 0.25 + p * 0.75, eye: p, look: p > 0.72 }), { z0: 1.15, z1: -0.13 }), lines: [
      L('My lungs fill and choke as the big fish descends to ease me of my suffering.', 6.5),
      L('Its pink lips close over my head until I am no longer bound, my threads unravelling like wool.', 7),
      L('All the people come at its call and pour down its throat, and so must I.', 6.5),
      L('From its weeping eyes a dark wine drips onto its scaled hide, and onto my broken hands.', 7),
      L('The big fish shall wipe us all away.', 6, 2)] },
    { dur: 5, draw: withArt('desolate', (c, w, h, T, p) => desolate(c, w, h, T, { fish: 1 + p * 0.25, eye: 1, look: true, close: p, bend: p }), { z0: 1.02, z1: 0.25, over: (c, w, h, T, p) => { c.fillStyle = `rgba(10,6,2,${p * 0.95})`; c.fillRect(0, 0, w, h); } }) }
  ],
  4: () => [
    // the face changes on two cuts of light: Hale, then Mara, then Hale again (story bible, Fish 4)
    { draw: (c, w, h, T, p) => withArt(p > 0.3 && p < 0.62 ? 'tavern2' : 'tavern', (c, w, h, T) => tavern(c, w, h, T), { z1: 0.12, over: (c, w, h, T, p) => { const d = Math.min(Math.abs(p - 0.3), Math.abs(p - 0.62)); if (d < 0.025) { c.fillStyle = `rgba(0,0,0,${0.85 * (1 - d / 0.025)})`; c.fillRect(0, 0, w, h); } } })(c, w, h, T, p), lines: [L('“I am you.”', 4, 1), L('“The oldest story there is.”', 5, 1)], tail: 2 },
    { draw: (c, w, h, T, p) => tavern(c, w, h, T, { street: true, out: p > 0.97 }), lines: [
      L('A cup has one hole, so to a mathematician it is the same shape as a ring.', 6.5),
      L('Everything that passes through the hole is the same thing, seen from a different side.', 7),
      L('We share the same hole, and one of us has to die for the rest of us to go on.', 7.5, 2)] },
    // final beat: back in the booth, now empty, then push in to the dial
    { dur: 9, draw: (c, w, h, T, p) => {
      if (p < 0.45) return withArt('booth', (c, w, h, T) => tavern(c, w, h, T), { z0: 1.02, z1: 0.3 })(c, w, h, T, p / 0.45);
      const q = (p - 0.45) / 0.55;
      withArt('dial', (c, w, h, T, p) => tavern(c, w, h, T, { dial: true, zoom: p }), { z1: 0.22 })(c, w, h, T, q);
      if (q < 0.12) { c.fillStyle = `rgba(0,0,0,${1 - q / 0.12})`; c.fillRect(0, 0, w, h); }
    } }
  ],
  5: () => [
    { dur: 6, draw: withArt('coast', (c, w, h, T, p) => coast(c, w, h, T, { push: p * 0.2 }), { z1: 0.04, vig: 0.3 }) },
    { draw: withArt('coast', (c, w, h, T, p) => coast(c, w, h, T, { push: 0.2 + p * 0.8, dry: p > 0.6, laugh: p > 0.7 && p < 0.78 }), { z0: 1.06, z1: 0.2, dx: -0.03, vig: 0.3 }), lines: [
      L('I understood then that foresight was not knowledge.', 5.5), L('It was permission.', 4.5, 2),
      L('The Fish had never commanded me. It had only shown me the end and allowed me to decide whether that made my actions necessary.', 10),
      L('For the first time, the world refused to tell me how it ended.', 6.5), L('I laughed.', 3.5), L('Not because I was free.', 4), L('But because I was finally responsible.', 6, 2)] },
    { dur: 4.5, draw: withArt('coast', (c, w, h, T, p) => coast(c, w, h, T, { push: 1, dry: true, white: Math.min(1, p * 1.3) }), { z0: 1.26, z1: 0.02, dx: -0.03, vig: 0.3, white: true }) }
  ],
  roots: () => [{ draw: (c, w, h, T, p) => roots(c, w, h, T, { pan: p }), lines: [
    L('Plants grew there — thick, dark-leafed things with swollen stems — nurtured not by water but by what lay beneath them.', 9),
    L('The bodies were old. Not arranged. Not mourned. Reduced to nutrient and silence.', 7.5), L('Life had continued, insultingly efficient.', 6, 2)] }]
};

import { playDream } from './mods/dreams/index.js';
// v2 / The Lure: the in-engine endings shots (FISH-TRUE-FORM.md). Their lines live here with the rest of the cutscene text.
import { pullback as lurePullback, roots as lureRoots } from './mods/lure/cinema.js';
export const LURE_LINES = {
  found: 'Below the pool there is no floor. There is a throat, and all of St. Wren’s is in it, lit, like something swallowed that has not finished going down.',
  overgrown: 'Under the drained pool the roots do not stop at the soil. They go on down, into something pale and soft, ruled like paper.',
};
export const Cut = {
  speed: 1, onNudge: null,
  async dream(key, o = {}) {
    if (typeof key === 'number' && this.playable !== false) { this.dreaming = true; try { await playDream(key, { speed: this.speed, audioContext: this.audioContext, onNudge: this.onNudge, ...o }); } finally { this.dreaming = false; } return; }
    const ov = $('overlay'); ov.innerHTML = '<canvas id="cut"></canvas><div id="cutline"></div><button id="cutskip">skip ›</button>'; ov.className = 'on cut';
    const cv = $('cut'), c = cv.getContext('2d'), line = $('cutline'); const land = window.innerWidth > window.innerHeight; cv.width = land ? 800 : 450; cv.height = land ? 450 : 800; const w = cv.width, h = cv.height;
    let skipAll = false, skipLine = false; $('cutskip').onclick = e => { e.stopPropagation(); skipAll = true; }; ov.onclick = () => { skipLine = true; };
    for (const shot of DREAMS[key]()) {
      if (skipAll) break;
      const lines = shot.lines || [], total = (shot.dur || 0) + lines.reduce((a, l) => a + l.d + 0.9, 0) + (shot.tail || 0) + (lines.length ? 1 : 0);
      let t = 0, li = -1, lt = 0, last = performance.now(), nudged = false;
      await new Promise(res => {
        const step = now => {
          const dt = Math.min(0.1, (now - last) / 1000) * this.speed; last = now; t += dt; lt -= dt;
          shot.draw(c, w, h, now / 1000, Math.min(1, t / total));
          if (shot.nudge && !nudged && t > shot.nudge) { nudged = true; this.onNudge && this.onNudge(); }
          if (lines.length && (lt <= 0 || skipLine) && t > 0.8) {
            skipLine = false; li++;
            if (li < lines.length) { const l = lines[li]; line.className = ''; void line.offsetWidth; line.textContent = l.text; line.className = 'show' + (l.quote === 1 ? ' quote' : l.quote === 2 ? ' big' : ''); lt = l.d + 0.9; }
            else { line.className = ''; if (li === lines.length) { t = Math.max(t, total - (shot.tail || 0) - 0.5); } }
          }
          if (t >= total || skipAll) res(); else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      line.className = '';
    }
    ov.onclick = null; ov.className = 'on black'; ov.innerHTML = ''; await sleep(0.8);
  },
  // white-on-black cards. Each entry is a string or {html, d, cls}
  async cards(list, { bg = 'black', tap = false } = {}) {
    const ov = $('overlay'); ov.className = 'on ' + bg; ov.innerHTML = '<div id="card"></div>'; const card = $('card');
    for (const it of list) {
      const o = typeof it === 'string' ? { html: it } : it; card.className = o.cls || ''; card.innerHTML = o.html; void card.offsetWidth; card.classList.add('show');
      const d = o.d || Math.max(3.2, o.html.replace(/<[^>]+>/g, '').length * 0.062);
      await new Promise(res => { let done = false; const fin = () => { if (!done) { done = true; res(); } }; setTimeout(fin, d * 1000 / this.speed); if (tap || true) ov.onclick = fin; });
      card.classList.remove('show'); await sleep(0.7);
    }
    ov.onclick = null; ov.innerHTML = '';
  },
  // v2 / The Lure: 'found' (the pull-back) or 'overgrown' (roots into flesh). Needs Cut.renderer (set by main.js).
  async lure(kind, o = {}) {
    if (!this.renderer || this.playable === false) return;
    this.dreaming = true;
    try { await (kind === 'found' ? lurePullback : lureRoots)({ renderer: this.renderer, line: LURE_LINES[kind], speed: this.speed, ...o }); }
    catch (e) { console.warn('lure cinematic', e); }
    finally { this.dreaming = false; }
  },
  clear() { const ov = $('overlay'); ov.className = ''; ov.innerHTML = ''; ov.onclick = null; }
};
