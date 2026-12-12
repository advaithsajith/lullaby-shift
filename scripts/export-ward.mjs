// Export Ward C and the basement cell by cell for the Cycles light bake (v2 GRAPHICS item 1).
//   node scripts/export-ward.mjs [outDir=out/ward_bake] [texelsPerMetre=auto]
// Writes <outDir>/<cell>.glb + <cell>.json and layout.json (the atlas layout the game will read).
// Then: /tmp/bvenv/bin/python art-src/ward_bake/build.py out/ward_bake   (or scripts/blender.sh art-src/ward_bake/build.py out/ward_bake)
// and:  node scripts/bake-pack.mjs out/ward_bake
import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';

const [outDir = 'out/ward_bake', dArg] = process.argv.slice(2);
const NIGHTS = [1, 3];            // Ward C from Night 1; the basement first exists on Night 3
const MAXPAGES = 4;
const r = await build({ entryPoints: ['scripts/export/ward-entry.js'], bundle: true, format: 'iife', write: false, target: 'es2020' });
const html = `<!doctype html><meta charset=utf-8><body><script>${r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')}</script>`;
const tmp = path.resolve('out/.export-ward.html'); fs.mkdirSync(path.dirname(tmp), { recursive: true }); fs.writeFileSync(tmp, html);

let chromium;
for (const m of ['playwright-core', 'playwright', '/opt/node-tools/node_modules/playwright/index.mjs']) { try { ({ chromium } = await import(m)); break; } catch {} }
if (!chromium) { console.error('install playwright-core: npm i -D playwright-core'); process.exit(1); }
const exe = process.env.CHROME || ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file://' + tmp);
const cells = await p.evaluate(n => window.collect(n), NIGHTS);
const area = cells.reduce((a, c) => a + c.area, 0);
console.log(`${cells.length} cells, ${area.toFixed(0)} m² of shell`);
// densest layout that fits MAXPAGES pages
let D = dArg ? +dArg : 40, L;
for (;;) { L = await p.evaluate(d => window.layout(d), D); if (dArg || L.pages <= MAXPAGES) break; D -= 1; }
console.log(`${D} texels/m (${(100 / D).toFixed(1)} cm), ${L.pages} pages`);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'layout.json'), JSON.stringify({ density: D, pages: L.pages, size: 1024, gutter: 3, neutral: [2, 2], cells: L.cells }));
for (let i = 0; i < cells.length; i++) {
  const { b64, json } = await p.evaluate(i => window.exportCell(i), i);
  fs.writeFileSync(path.join(outDir, `${json.id}.glb`), Buffer.from(b64, 'base64'));
  fs.writeFileSync(path.join(outDir, `${json.id}.json`), JSON.stringify(json));
  console.log(`${json.id}${json.alias.length ? " (+" + json.alias.join(",") + ")" : ""} (N${json.night}): page ${json.page}, ${json.charts.length} charts, ${json.tris.target} target + ${json.tris.occ} occluder tris, ${json.fixtures.length} tubes`);
}
await b.close();
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
