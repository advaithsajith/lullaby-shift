import { build } from 'esbuild';
import fs from 'fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2020' });
let js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const uri = f => 'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64');
const art = {}; for (const k of ['platform', 'platform2', 'desolate', 'tavern', 'tavern2', 'booth', 'dial', 'coast']) if (fs.existsSync(`art/dream_${k}.jpg`)) art[k] = uri(`art/dream_${k}.jpg`);
js = `window.__ART=${JSON.stringify(art)};` + js;
let html = fs.readFileSync('template.html', 'utf8');
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', html.replace('<!--BUNDLE-->', () => `<script>${js}</script>`));
const ver = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
for (const f of fs.readdirSync('web')) { const b = fs.readFileSync('web/' + f); fs.writeFileSync('dist/' + f, f === 'sw.js' ? b.toString().replace('__VERSION__', ver) : b); }
console.log('built', (fs.statSync('dist/index.html').size / 1024).toFixed(0) + ' KB');
