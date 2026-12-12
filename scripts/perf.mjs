// Measure draw calls and triangles the way the GRAPHICS.md baseline was taken: headless Chrome (SwiftShader), the built
// dist/index.html, start a night, read window.__perf (renderer.info) after 4 s of play. Also reports page errors.
//   node scripts/perf.mjs [w x h ...]        default: 390x844 1280x720, Nights 1, 3 and 5
//   NIGHTS=1,3 node scripts/perf.mjs 390x844      TOUCH=1 emulates a touch phone (pointer: coarse, the game's phone quality)
import fs from 'fs';
import path from 'path';

let chromium;
for (const m of ['playwright-core', 'playwright', '/opt/node-tools/node_modules/playwright/index.mjs']) { try { ({ chromium } = await import(m)); break; } catch {} }
const exe = process.env.CHROME || ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
const sizes = (process.argv.slice(2).length ? process.argv.slice(2) : ['390x844', '1280x720']).map(s => s.split('x').map(Number));
const nights = (process.env.NIGHTS || '1,3,5').split(',').map(Number);
const file = 'file://' + path.resolve('dist/index.html');
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
let bad = 0;
for (const [w, h] of sizes) for (const n of nights) {
  const p = await b.newPage({ viewport: { width: w, height: h }, ...(process.env.TOUCH ? { hasTouch: true, isMobile: true } : {}) });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
  await p.goto(`${file}?night=${n}&intro=0${process.env.QS || ''}`);
  await p.waitForTimeout(800);
  await p.evaluate(() => document.getElementById('begin').click());
  await p.waitForFunction(() => window.__G && !window.__G.paused, null, { timeout: 60000 });
  await p.waitForTimeout(4000);
  const r = await p.evaluate(() => window.__perf);
  console.log(`Night ${n}  ${w}x${h}  calls ${r.calls}  tris ${(r.tris / 1000).toFixed(1)}k  ${errs.length ? 'ERRORS: ' + errs.join(' | ') : 'no page or console errors'}`);
  if (errs.length) bad++;
  await p.close();
}
await b.close();
process.exit(bad ? 1 : 0);
