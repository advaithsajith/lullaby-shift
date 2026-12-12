// GRAPHICS item 2 check (shot-book style, on real frames): the game's renderer draws Hale at 8 m in torchlight at LOD 0
// and at LOD 1, side by side, for a Night 1 stage and a Night 3+ stage; plus the Fish's Night 5 shadow at LOD 1 / LOD 2.
//   node scripts/lod-check.mjs [outDir=art-src/creature_lods]
import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';

const outDir = process.argv[2] || 'art-src/creature_lods';
const r = await build({ entryPoints: ['scripts/lodcheck/entry.js'], bundle: true, format: 'iife', write: false, target: 'es2020' });
const tmp = path.resolve('out/.lodcheck.html'); fs.mkdirSync(path.dirname(tmp), { recursive: true });
fs.writeFileSync(tmp, `<!doctype html><meta charset=utf-8><body style="margin:0"><script>${r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')}</script>`);
let chromium;
for (const m of ['playwright-core', 'playwright', '/opt/node-tools/node_modules/playwright/index.mjs']) { try { ({ chromium } = await import(m)); break; } catch {} }
const exe = process.env.CHROME || ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1000, height: 700 } });
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if ((m.type() === 'warning' || m.type() === 'error') && !/GL Driver Message/.test(m.text())) errs.push(m.text()); });
await p.goto('file://' + tmp);
const shots = [
  ['hale-night1-8m', { who: 'hale', stage: 1 }], ['hale-night3-8m', { who: 'hale', stage: 3 }], ['hale-night4-8m', { who: 'hale', stage: 4, pose: 'stalk' }],
  ['hale-night1-8m-zoom', { who: 'hale', stage: 1, zoom: 6 }], ['hale-night3-8m-zoom', { who: 'hale', stage: 3, zoom: 6 }],
  ['fish-rise-14m', { who: 'fish', mode: 'rise', dist: 14 }], ['hale-night1-8m-desktop', { who: 'hale', stage: 1, quality: 1 }], ['hale-night3-8m-desktop', { who: 'hale', stage: 3, quality: 1 }],
];
const pairs = { 'fish-shadow-8m': [{ who: 'fish', mode: 'shadow', dist: 8, lod: 1 }, { who: 'fish', mode: 'shadow', dist: 8, lod: 2 }] };
for (const [name, o] of shots) pairs[name] = [{ ...o, lod: 0 }, { ...o, lod: 1 }];
fs.mkdirSync(outDir, { recursive: true });
for (const [name, [a, c]] of Object.entries(pairs)) {
  const A = await p.evaluate(o => window.check(o), a), C = await p.evaluate(o => window.check(o), c);
  // side by side on one canvas, labelled
  const url = await p.evaluate(async ([u1, u2, l1, l2, title]) => {
    const load = u => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = u; });
    const [i1, i2] = await Promise.all([load(u1), load(u2)]); const cv = document.createElement('canvas'); cv.width = i1.width * 2 + 8; cv.height = i1.height + 28;
    const x = cv.getContext('2d'); x.fillStyle = '#111'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(i1, 0, 28); x.drawImage(i2, i1.width + 8, 28);
    x.fillStyle = '#ddd'; x.font = '15px sans-serif'; x.fillText(l1, 8, 19); x.fillText(l2, i1.width + 16, 19); x.textAlign = 'right'; x.fillText(title, cv.width - 8, 19);
    return cv.toDataURL('image/jpeg', 0.92);
  }, [A.url, C.url, `LOD ${A.level}: ${A.tris} tris`, `LOD ${C.level}: ${C.tris} tris`, name]);
  const f = path.join(outDir, `check-${name}.jpg`); fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64'));
  // how different are the two frames? mean absolute difference over the creature's pixels, 0..255
  const diff = await p.evaluate(async ([u1, u2]) => {
    const load = u => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = u; });
    const [i1, i2] = await Promise.all([load(u1), load(u2)]); const cv = document.createElement('canvas'); cv.width = i1.width; cv.height = i1.height; const x = cv.getContext('2d', { willReadFrequently: true });
    x.drawImage(i1, 0, 0); const d1 = x.getImageData(0, 0, cv.width, cv.height).data; x.drawImage(i2, 0, 0); const d2 = x.getImageData(0, 0, cv.width, cv.height).data;
    let s = 0, n = 0, mx = 0; for (let i = 0; i < d1.length; i += 4) { const d = (Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2])) / 3; if (d > 0) { n++; s += d; mx = Math.max(mx, d); } }
    return { changedPx: n, meanDiffChanged: n ? +(s / n).toFixed(1) : 0, maxDiff: mx };
  }, [A.url, C.url]);
  console.log(`${f}: LOD ${A.level} ${A.tris} tris vs LOD ${C.level} ${C.tris} tris, ${diff.changedPx} px differ (mean ${diff.meanDiffChanged}, max ${diff.maxDiff})`);
}
await b.close();
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
