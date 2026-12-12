// The Lure: shot-book style checks on real frames, in headless Chrome, at phone portrait and landscape.
//   node art-src/fish_true/check.mjs [beat ...]      beats: found overgrown grate eastwing gills   (default: all)
// Needs dist/index.html (npm run build). Writes stills to art-src/fish_true/ and prints a JSON report.
import fs from 'fs';
import path from 'path';

let chromium;
for (const m of ['playwright-core', 'playwright', '/opt/node-tools/node_modules/playwright/index.mjs']) { try { ({ chromium } = await import(m)); break; } catch {} }
const exe = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
const DIR = path.dirname(new URL(import.meta.url).pathname), HTML = 'file://' + path.resolve('dist/index.html');
const VIEWS = { portrait: { width: 390, height: 844 }, landscape: { width: 844, height: 390 } };
const only = process.argv.slice(2), report = {};
const browser = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });

async function open(view, qs) {
  const ctx = await browser.newContext({ viewport: VIEWS[view], deviceScaleFactor: 1 });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(`${HTML}?${qs}&pr=1&rare=0&intro=0`);
  await page.waitForTimeout(600);
  await page.click('#newshift').catch(() => {}); await page.waitForTimeout(200);
  await page.click('#begin', { force: true });
  return { page, ctx, errors };
}
const waitT = (page, t) => page.waitForFunction(t => window.__lureCine && window.__lureCine.t >= t, t, { timeout: 240000, polling: 50 });
const shot = (page, name) => page.screenshot({ path: path.join(DIR, name + '.jpg'), type: 'jpeg', quality: 82 });

// project points of the scene into the frame: what fraction of the creature's outer edge is on screen and not lost in haze
const OUTLINE = () => {
  const c = window.__lureCine; if (!c) return null; const { cam, ctx } = c; const THREE_V = cam.position.constructor;
  const ft = ctx.ft; const g = ft.body.geometry, p = g.attributes.position; let maxR = 0; for (let i = 0; i < p.count; i++) maxR = Math.max(maxR, Math.hypot(p.getX(i), p.getZ(i)));
  let inFrame = 0, visible = 0, n = 0; const v = new THREE_V(); const fog = c.scene.fog.density;
  for (let i = 0; i < p.count; i++) { if (Math.hypot(p.getX(i), p.getZ(i)) < maxR * 0.9) continue; n++; v.set(p.getX(i), p.getY(i), p.getZ(i)); const d = v.distanceTo(cam.position); v.project(cam);
    if (Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z < 1) { inFrame++; if (Math.exp(-((fog * d) ** 2)) > 0.02) visible++; } }
  // the hospital's box in the frame (fraction of the frame width and height)
  const H = ctx.hospital; let hb = null; if (H) { H.updateMatrixWorld(true); let x0 = 9, y0 = 9, x1 = -9, y1 = -9; H.traverse(o => { if (!o.isMesh) return; o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; for (const cx of [b.min.x, b.max.x]) for (const cy of [b.min.y, b.max.y]) for (const cz of [b.min.z, b.max.z]) { v.set(cx, cy, cz).applyMatrix4(o.matrixWorld).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } });
    hb = [(x0 + 1) / 2, (1 - y1) / 2, (x1 + 1) / 2, (1 - y0) / 2].map(q => +q.toFixed(3)); }
  return { edgeVerts: n, inFrame, visibleThroughHaze: visible, hospitalBox: hb, hospitalWidthFrac: hb ? +(hb[2] - hb[0]).toFixed(3) : null, perf: window.__perf };
};
// warm, bright pixels: their bounding box as a fraction of the frame (the hospital as a cluster)
async function warmCluster(page, file, hb) {
  return page.evaluate(async ([src, hb]) => {
    const img = new Image(); img.src = src; await img.decode(); const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const c = cv.getContext('2d'); c.drawImage(img, 0, 0);
    const d = c.getImageData(0, 0, cv.width, cv.height).data; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0;
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) { const i = (y * cv.width + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2]; if (r > 150 && r > b * 1.6 && g > 70 && Math.abs(x - cv.width / 2) < cv.width) { const cx = x / cv.width, cy = y / cv.height; if (hb ? (cx >= hb[0] && cx <= hb[2] && cy >= hb[1] && cy <= hb[3]) : true) { n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } } }
    return { warmPx: n, box: n ? [x0 / cv.width, y0 / cv.height, x1 / cv.width, y1 / cv.height].map(v => +v.toFixed(3)) : null };
  }, ['data:image/jpeg;base64,' + fs.readFileSync(file).toString('base64'), hb]);
}

async function found(view) {
  const { page, ctx, errors } = await open(view, 'lure=found');
  const r = { frames: [] };
  for (const [t, tag] of [[0.3, 'hatch'], [1.6, 'cleared'], [4.5, 'rise'], [8.2, 'eyes'], [10.2, 'mouth'], [12.4, 'hero']]) {
    await waitT(page, t); const o = await page.evaluate(OUTLINE); const name = `check-found-${view}-${tag}`; await shot(page, name);
    const f = { t, tag, still: `art-src/fish_true/${name}.jpg`, ...o };
    if (tag === 'hero' || tag === 'cleared') f.warm = await warmCluster(page, path.join(DIR, name + '.jpg'), o && o.hospitalBox);
    r.frames.push(f);
  }
  // the whole move: worst case of the outline over every frame we can sample
  r.maxEdgeVisible = Math.max(...r.frames.map(f => f.visibleThroughHaze));
  await page.waitForFunction(() => window.__lureDone, null, { timeout: 120000 }).catch(() => {});
  r.errors = errors; await ctx.close(); return r;
}
async function overgrown(view) {
  const { page, ctx, errors } = await open(view, 'lure=overgrown');
  await waitT(page, 5); const name = `check-overgrown-${view}`; await shot(page, name);
  const perf = await page.evaluate(() => window.__perf);
  await page.waitForFunction(() => window.__lureDone, null, { timeout: 120000 }).catch(() => {});
  const r = { still: `art-src/fish_true/${name}.jpg`, perf, errors }; await ctx.close(); return r;
}
async function inNight(view, night, beat, fn) {
  const { page, ctx, errors } = await open(view, `night=${night}`);
  await page.waitForFunction(() => window.__G && !window.__G.paused && window.__lure, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  const r = await fn(page); r.errors = errors; await ctx.close(); return r;
}
const setLook = (page, yaw, pitch) => page.evaluate(([y, p]) => { window.__P.yaw = y; window.__P.pitch = p; }, [yaw, pitch]);
async function grate(view) {
  return inNight(view, 5, 'grate', async page => {
    await page.evaluate(() => window.__lureJump('grate')); await page.waitForTimeout(1500);
    // stand at the deck edge by the grate and look down at it, torch off: the eye is open
    await page.evaluate(() => { window.__api.raise && window.__api.raise(false); window.__P.x = -12.7; window.__P.z = -76.4; });
    await page.evaluate(() => { const P = window.__P; P.yaw = Math.PI / 2; P.pitch = -0.72; });
    await page.waitForTimeout(2500);
    const name0 = `check-grate-${view}-open`; await shot(page, name0);
    const geo = await page.evaluate(() => {   // the eye's width and the opening's width, projected into this frame
      const cam = window.__api.camera; cam.updateMatrixWorld(); const g = window.__lure.grate; g.root.updateMatrixWorld(true); const V = cam.position.constructor;
      const S = (v, M) => { v = v.clone().applyMatrix4(M); v.project(cam); return v; };
      const W = innerWidth, H = innerHeight, px = v => [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H];
      const box = pts => { const xs = pts.map(q => px(q)[0]), ys = pts.map(q => px(q)[1]); return { w: Math.round(Math.max(...xs) - Math.min(...xs)), h: Math.round(Math.max(...ys) - Math.min(...ys)), x0: Math.round(Math.min(...xs)), x1: Math.round(Math.max(...xs)) }; };
      // the eye's rim: a circle of its radius around its centre, laid flat (it looks straight up), in the pit's space
      const e = g.eye.items[0]; g.under.updateMatrixWorld(true); const ring = [];
      for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; ring.push(S(new V(e.p.x + Math.cos(a) * e.size, e.p.y, e.p.z + Math.sin(a) * e.size), g.under.matrixWorld)); }
      const hole = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => S(new V(a * 1.2, 0, b * 0.8), g.root.matrixWorld));
      const eb = box(ring), ob = box(hole);
      return { camPos: cam.position.toArray().map(q => +q.toFixed(2)), eyeBoxPx: eb, openingBoxPx: ob, eyeWidthPx: eb.w, openingWidthPx: ob.w, perf: window.__perf, close: e.close };
    });
    // torch on: time from the torch landing to the lid fully down
    await page.evaluate(() => { window.__lureT0 = performance.now(); window.__G.torch = false; document.getElementById('torchbtn').click(); });
    const timing = await page.evaluate(() => new Promise(res => { const t0 = performance.now(); const tick = () => { const s = window.__lure.state.grate, e = window.__lure.grate.eye.items[0]; if (e.close > 0.97 && s.closedAt >= 0) res({ msFromTorchToShut: Math.round(performance.now() - t0), gameSecondsLitToShut: s.closedAt >= 0 ? +(s.closedAt - s.firstLit).toFixed(3) : null }); else if (performance.now() - t0 > 8000) res({ timeout: true, close: e.close }); else requestAnimationFrame(tick); }; tick(); }));
    await page.waitForTimeout(300);
    const name1 = `check-grate-${view}-shut`; await shot(page, name1);
    return { stills: [`art-src/fish_true/${name0}.jpg`, `art-src/fish_true/${name1}.jpg`], ...geo, ...timing, eyeWiderThanOpening: geo.eyeWidthPx > geo.openingWidthPx };
  });
}
async function eastwing(view) {
  return inNight(view, 4, 'eastwing', async page => {
    const w = await page.evaluate(() => window.__lureJump('eastwing')); await page.waitForTimeout(1200);
    await page.evaluate(() => { window.__P.pitch = 0.02; if (window.__G.torch) document.getElementById('torchbtn').click(); });
    await page.waitForTimeout(1500);
    const shots = [];
    for (const [tag, cond] of [['lit', 's => s.ew.t > 0.2'], ['clusters', 's => s.ew.t > 5'], ['last', 's => s.ew.t > 10.6'], ['blink', 's => s.ew.blinked && Math.abs(s.ew.t - (11*0.9+1.2+0.3)) < 0.06']]) {
      await page.waitForFunction(new Function('return (' + cond + ')(window.__lure.state)'), null, { timeout: 120000, polling: 16 }).catch(() => {});
      const name = `check-eastwing-${view}-${tag}`; await shot(page, name); shots.push(`art-src/fish_true/${name}.jpg`);
    }
    const perf = await page.evaluate(() => window.__perf);
    return { warp: w, stills: shots, perf };
  });
}
async function gills(view) {
  return inNight(view, 1, 'gills', async page => {
    const w = await page.evaluate(() => window.__lureJump('gills')); await page.waitForTimeout(1500);
    await page.evaluate(() => { window.__api.raise && window.__api.raise(false); window.__P.pitch = 0.22; });
    const a = `check-gills-${view}-torchoff-a`, b = `check-gills-${view}-torchoff-b`, c = `check-gills-${view}-torchon`, d = `check-gills-${view}-debug-near`;
    await page.waitForFunction(() => window.__lure && Math.abs(window.__P.yaw) < 1, null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(2500); await shot(page, a); await page.waitForTimeout(1800); await shot(page, b);
    const gillOff = await page.evaluate(() => window.__lure.gill.uGill.value);
    await page.evaluate(() => document.getElementById('torchbtn').click()); await page.waitForTimeout(1500); await shot(page, c);
    const gillOn = await page.evaluate(() => window.__lure.gill.uGill.value);
    // debug still: torch off again and the gills pulled in to 2 m, to prove the ceiling shader on this frame
    await page.evaluate(() => { document.getElementById('torchbtn').click(); window.__lure.gill.uGillNear.value = 2; }); await page.waitForTimeout(3500); await shot(page, d);
    await page.evaluate(() => { window.__lure.gill.uGillNear.value = 12; });
    const perf = await page.evaluate(() => window.__perf);
    return { warp: w, stills: [a, b, c, d].map(n => `art-src/fish_true/${n}.jpg`), uGillTorchOff: +gillOff.toFixed(3), uGillTorchOn: +gillOn.toFixed(3), perf };
  });
}

const BEATS = { found, overgrown, grate, eastwing, gills };
for (const [k, fn] of Object.entries(BEATS)) {
  if (only.length && !only.includes(k)) continue;
  report[k] = {};
  for (const view of Object.keys(VIEWS).filter(v => !process.env.VIEW || v === process.env.VIEW)) { try { report[k][view] = await fn(view); } catch (e) { report[k][view] = { failed: String(e).slice(0, 400) }; } console.error(k, view, 'done'); }
}
await browser.close();
const out = path.join(DIR, 'check-report.json'); let prev = {}; try { prev = JSON.parse(fs.readFileSync(out)); } catch {}
for (const k of Object.keys(report)) prev[k] = { ...(prev[k] || {}), ...report[k] };   // merge per beat and view
fs.writeFileSync(out, JSON.stringify(prev, null, 1));
console.log(JSON.stringify(report, null, 1));
