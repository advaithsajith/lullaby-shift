// Export the game's creatures (the Fish, Hale at Nights 1-4) as .glb files for Blender: shot inserts, LODs, bakes.
//   node scripts/export-models.mjs [outDir=out/models] [name ...]
// Needs Chrome or Chromium (CHROME=/path overrides) and playwright-core or playwright (npm i -D playwright-core).
import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';

const [outDir = 'out/models', ...only] = process.argv.slice(2);
const r = await build({ entryPoints: ['scripts/export/entry.js'], bundle: true, format: 'iife', write: false, target: 'es2020' });
const html = `<!doctype html><meta charset=utf-8><body><script>${r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')}</script>`;
const tmp = path.resolve('out/.export.html'); fs.mkdirSync(path.dirname(tmp), { recursive: true }); fs.writeFileSync(tmp, html);

let chromium;
for (const m of ['playwright-core', 'playwright', '/opt/node-tools/node_modules/playwright/index.mjs']) { try { ({ chromium } = await import(m)); break; } catch {} }
if (!chromium) { console.error('install playwright-core: npm i -D playwright-core'); process.exit(1); }
const exe = process.env.CHROME || ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file://' + tmp);
const names = only.length ? only : await p.evaluate(() => window.exportNames);
fs.mkdirSync(outDir, { recursive: true });
for (const n of names) {
  const r = await p.evaluate(n => window.exportModel(n), n);
  const f = path.join(outDir, `${n}.glb`); fs.writeFileSync(f, Buffer.from(r.b64, 'base64'));
  console.log(`${f}: ${(fs.statSync(f).size / 1024).toFixed(0)} KB, ${r.meshes} meshes, ${Math.round(r.tris)} triangles`);
}
await b.close();
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
