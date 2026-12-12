// Look-pass check harness (v2 GRAPHICS.md item 6). Drives the built game in headless Chrome (SwiftShader).
//   node docs/v2/look-pass/harness/h.mjs <abs path to dist/index.html> <abs path to snippet.mjs> [w=390 h=844 touch=1]
//   OUT=/tmp/after/ node .../h.mjs $PWD/dist/index.html $PWD/docs/v2/look-pass/harness/stills.mjs
//   N=1 T=1 node .../h.mjs $PWD/dist/index.html $PWD/docs/v2/look-pass/harness/perf.mjs 390 844 1
// touch=1 emulates a phone (pointer:coarse, the game's phone quality); touch=0 matches the GRAPHICS.md baseline rows.
import fs from 'fs';
let chromium; for (const m of ['playwright-core', 'playwright', '/opt/node-tools/node_modules/playwright/index.mjs']) { try { ({ chromium } = await import(m)); break; } catch {} }
const exe = process.env.CHROME || ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
const [html, snip, w = 390, h = 844, touch = '1'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, hasTouch: touch === '1', isMobile: touch === '1' });
// test hook only: catch the world's shared uniform block so a still can pin the tube lights (window.__lightK)
await ctx.addInitScript(() => { const oa = Object.assign; window.__lightK = 1; Object.assign = function (t, ...s) { for (const o of s) if (o && o.uFixA && !window.__U) { window.__U = o; for (const v of o.uFixA.value) { const st = v.set; v.set = function (x, y, z, w) { return st.call(this, x, y, z, w * window.__lightK); }; } } return oa.call(Object, t, ...s); }; });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
globalThis.p = p; globalThis.errs = errs; globalThis.W = +w; globalThis.H = +h;
globalThis.sleep = ms => new Promise(r => setTimeout(r, ms));
globalThis.start = async (q) => { await p.goto('file://' + html + '?' + q); await sleep(800); await p.evaluate(() => document.getElementById('newshift').click()); await sleep(300); await p.evaluate(() => document.getElementById('begin').click()); };
globalThis.ready = async () => { for (let i = 0; i < 20; i++) { const r = await p.evaluate(() => __G.raised); if (!r && i > 4) break; if (r) await p.evaluate(() => document.getElementById('phonebtn').click()); await sleep(300); } await p.evaluate(() => { document.getElementById('hud').style.visibility = 'hidden'; }); await sleep(1200); };
const fn = (await import('file://' + snip)).default;
try { await fn(); } catch (e) { console.log('ERR', e.stack); }
console.log('pageerrors:', JSON.stringify(errs));
await b.close();
