// Check stills for GRAPHICS item 4 (baked tileables) and the Night 3 paper wall, at 390x844 (phone portrait).
//   node art-src/tileables/check.mjs [outDir=art-src/tileables]
import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
const outDir = process.argv[2] || 'art-src/tileables';
const r = await build({ entryPoints: ['art-src/tileables/check-entry.js'], bundle: true, format: 'iife', write: false, target: 'es2020' });
const html = `<!doctype html><meta charset=utf-8><body style="margin:0"><script>${r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')}</script>`;
const tmp = path.resolve('out/.tileables-check.html'); fs.mkdirSync(path.dirname(tmp), { recursive: true }); fs.writeFileSync(tmp, html);
let chromium;
for (const m of ['playwright-core', 'playwright', '/opt/node-tools/node_modules/playwright/index.mjs']) { try { ({ chromium } = await import(m)); break; } catch {} }
const exe = process.env.CHROME || ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !/GL Driver Message/.test(m.text())) errs.push(m.text()); });
await p.goto('file://' + tmp); await p.waitForFunction(() => window.ready);
const SHOTS = JSON.parse(fs.readFileSync(new URL('./shots.json', import.meta.url)));
for (const [name, o] of Object.entries(SHOTS)) {
  const res = await p.evaluate(o => window.still(o), o);
  fs.writeFileSync(path.join(outDir, name + '.jpg'), Buffer.from(res.img.split(',')[1], 'base64'));
  console.log(name, JSON.stringify(res.info));
}
await b.close();
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
