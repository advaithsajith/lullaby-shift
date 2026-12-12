// Check for v2 GRAPHICS item 1 (baked light): Night 1, Ward C, 390x844, before (?bake=0) and after, on real frames.
//   npm run build && node scripts/check-ward-bake.mjs [outDir=art-src/ward_bake]
// For each profile (desktop, phone = touch emulation) it plays 4 s of virtual time, saves a still, reads window.__perf
// (draw calls, triangles), counts baked meshes, and measures on the still itself: the mean brightness of pixels where a
// wall meets the floor (wall hit within 15 cm of the floor) against open wall (1.0 to 1.8 m up), found by casting a ray
// through each sampled pixel into the world's own triangles.
import fs from 'fs';
import path from 'path';

const outDir = process.argv[2] || 'art-src/ward_bake';
let chromium;
for (const m of ['playwright-core', 'playwright', '/opt/node-tools/node_modules/playwright/index.mjs']) { try { ({ chromium } = await import(m)); break; } catch {} }
const exe = process.env.CHROME || ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
const game = 'file://' + path.resolve('dist/index.html');

// in the page: classify sampled pixels by what the camera ray hits first
const CLASSIFY = () => {
  const scene = window.__scene; let cam = null; scene.traverse(o => { if (!cam && o.isPerspectiveCamera && o.parent === scene) cam = o; });
  cam.updateMatrixWorld(); const world = scene.getObjectByName('lullaby-world');
  const tris = [];
  world.traverse(o => {
    if (!o.isMesh || !o.geometry.attributes.position || o.material.transparent) return;
    let vis = true; for (let p = o; p; p = p.parent) if (!p.visible) vis = false; if (!vis) return;
    const P = o.geometry.attributes.position, e = o.matrixWorld.elements, idx = o.geometry.index;
    const n = idx ? idx.count : P.count, v = i => { const k = idx ? idx.getX(i) : i, x = P.getX(k), y = P.getY(k), z = P.getZ(k); return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]; };
    for (let i = 0; i + 2 < n; i += 3) tris.push(v(i), v(i + 1), v(i + 2));
  });
  const ce = cam.matrixWorld.elements, inv = cam.projectionMatrixInverse.elements, o = [ce[12], ce[13], ce[14]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const out = [], NX = 48, NY = 104;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const sx = (i + 0.5) / NX, sy = (j + 0.5) / NY, ndc = [sx * 2 - 1, 1 - sy * 2, 0.5];
    // unproject (projection inverse, then camera world)
    const x = inv[0] * ndc[0] + inv[4] * ndc[1] + inv[8] * ndc[2] + inv[12], y = inv[1] * ndc[0] + inv[5] * ndc[1] + inv[9] * ndc[2] + inv[13], z = inv[2] * ndc[0] + inv[6] * ndc[1] + inv[10] * ndc[2] + inv[14], w = inv[3] * ndc[0] + inv[7] * ndc[1] + inv[11] * ndc[2] + inv[15];
    const vx = x / w, vy = y / w, vz = z / w;
    let d = [ce[0] * vx + ce[4] * vy + ce[8] * vz, ce[1] * vx + ce[5] * vy + ce[9] * vz, ce[2] * vx + ce[6] * vy + ce[10] * vz]; const l = Math.hypot(...d); d = d.map(q => q / l);
    let best = 1e9, bn = null;
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t], e1 = sub(tris[t + 1], a), e2 = sub(tris[t + 2], a), p = cross(d, e2), det = dot(e1, p); if (Math.abs(det) < 1e-9) continue;
      const s = sub(o, a), u = dot(s, p) / det; if (u < 0 || u > 1) continue; const q = cross(s, e1), v = dot(d, q) / det; if (v < 0 || u + v > 1) continue;
      const tt = dot(e2, q) / det; if (tt > 0.05 && tt < best) { best = tt; bn = cross(e1, e2); }
    }
    if (!bn || best > 12) continue;
    const nl = Math.hypot(...bn), ny = Math.abs(bn[1] / nl), hy = o[1] + d[1] * best;
    out.push({ sx, sy, kind: ny < 0.2 ? 'wall' : ny > 0.8 ? 'flat' : 'other', y: hy, dist: best });
  }
  return { samples: out, camY: o[1], tris: tris.length / 3 };
};

const rows = [];
for (const profile of ['desktop', 'phone']) for (const bake of [0, 1]) {
  const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, ...(profile === 'phone' ? { isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : {}) });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript({ path: path.resolve('scripts/export/vt.js') });
  await p.goto(`${game}?intro=0&rare=0&night=1&pr=1&bake=${bake}`);
  await p.evaluate(async () => { for (let i = 0; i < 10; i++) await __step(33); document.getElementById('newshift').click(); await __step(100); document.getElementById('begin').click(); });
  await p.evaluate(async () => { for (let t = 0; t < 4000; t += 33) await __step(33); });
  const perf = await p.evaluate(() => window.__perf);
  const baked = await p.evaluate(() => { let n = 0, m = 0; window.__scene.getObjectByName('lullaby-world').traverse(o => { if (o.isMesh) { m++; if (o.geometry.attributes.aBake && o.material.customProgramCacheKey && o.material.customProgramCacheKey() === 'lsw-surface-bake') n++; } }); return { n, m }; });
  // the standard frame above gives the perf numbers (same as the GRAPHICS.md baseline); the still is taken with the phone
  // lowered and the eye tipped down so the wall-floor line shows: same spot and view in both runs
  await p.evaluate(async () => { if (window.__G.raised) { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })); } });
  await p.evaluate(async () => { for (let t = 0; t < 1500; t += 33) { window.__P.pitch = -0.3; window.__P.yaw = window.__P.yaw0 ?? (window.__P.yaw0 = window.__P.yaw + 2.5); await __step(33); } });
  const shot = path.join(outDir, `check-${profile}-${bake ? 'after' : 'before'}.jpg`);
  const png = await p.screenshot({ type: 'png' });
  fs.writeFileSync(shot, await p.screenshot({ type: 'jpeg', quality: 85 }));
  const cls = await p.evaluate(CLASSIFY);
  // brightness at each sample, read back from the still
  const lum = await p.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    return { w: c.width, h: c.height, data: Array.from(d.filter((_, i) => i % 4 !== 3)) };
  }, png.toString('base64'));
  const L = (sx, sy) => { const x = Math.min(lum.w - 1, Math.floor(sx * lum.w)), y = Math.min(lum.h - 1, Math.floor(sy * lum.h)), k = (y * lum.w + x) * 3; return 0.2126 * lum.data[k] + 0.7152 * lum.data[k + 1] + 0.0722 * lum.data[k + 2]; };
  const floorY = cls.camY - 1.6 - 0.1; // eye height is about 1.6 m (+ bob); refined below from flat hits
  const flats = cls.samples.filter(s => s.kind === 'flat' && s.y < cls.camY - 1).map(s => s.y).sort((a, b) => a - b);
  const fy = flats.length ? flats[Math.floor(flats.length / 2)] : floorY;
  const corner = cls.samples.filter(s => s.kind === 'wall' && s.y - fy < 0.15 && s.y - fy > -0.05);
  const open = cls.samples.filter(s => s.kind === 'wall' && s.y - fy > 1.0 && s.y - fy < 1.8);
  const mean = a => a.length ? a.reduce((q, s) => q + L(s.sx, s.sy), 0) / a.length : NaN;
  rows.push({ profile, bake: bake ? 'after' : 'before', calls: perf.calls, tris: perf.tris, bakedMeshes: `${baked.n}/${baked.m}`, corner: +mean(corner).toFixed(1), nCorner: corner.length, openWall: +mean(open).toFixed(1), nOpen: open.length, ratio: +(mean(corner) / mean(open)).toFixed(3), errs: errs.length });
  if (errs.length) console.error(errs.join('\n'));
  await b.close();
}
console.table(rows);
fs.writeFileSync(path.join(outDir, 'check.json'), JSON.stringify(rows, null, 1));
