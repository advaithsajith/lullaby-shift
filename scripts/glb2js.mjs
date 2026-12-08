// Turn a Blender-exported .glb into an ES module the game can bundle offline (no fetch at run time).
// The same pattern fauna.glb -> src/mods/fauna/models.js already uses; this makes it one command for every v2 asset.
//
//   node scripts/glb2js.mjs <in.glb> <out.js> <EXPORT_NAME> [--budget-kb=N]
//
// Load it in the game with:
//   import { FISH_TRUE_GLB } from './models.js';
//   const bin = Uint8Array.from(atob(FISH_TRUE_GLB), c => c.charCodeAt(0)).buffer;
//   new GLTFLoader().parse(bin, '', gltf => { ... });
import fs from 'fs';
import path from 'path';

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const opt = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => a.slice(2).split('=')));
const [inp, out, name] = args;
if (!inp || !out || !/^[A-Z][A-Z0-9_]*$/.test(name || '')) {
  console.error('usage: node scripts/glb2js.mjs <in.glb> <out.js> <EXPORT_NAME> [--budget-kb=N]   (EXPORT_NAME in CAPS)');
  process.exit(2);
}
const buf = fs.readFileSync(inp);
if (buf.length < 20 || buf.toString('ascii', 0, 4) !== 'glTF' || buf.readUInt32LE(4) !== 2) {
  console.error(`${inp} is not a binary glTF 2.0 file (.glb)`);
  process.exit(1);
}
if (buf.readUInt32LE(8) !== buf.length) { console.error(`${inp}: header length ${buf.readUInt32LE(8)} != file size ${buf.length}`); process.exit(1); }
const json = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)));
const summary = {
  meshes: (json.meshes || []).length, skins: (json.skins || []).length, animations: (json.animations || []).map(a => a.name),
  images: (json.images || []).length, generator: json.asset && json.asset.generator,
};
const b64 = buf.toString('base64');
const src = `// ${path.basename(inp)}: built in Blender (source in art-src/), converted by scripts/glb2js.mjs. Do not edit by hand.\n` +
  `// ${JSON.stringify(summary)}\nexport const ${name} = '${b64}';\n`;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, src);
const kb = Math.round(src.length / 1024);
console.log(`${out}: ${kb} KB  ${JSON.stringify(summary)}`);
const budget = +(opt['budget-kb'] || 0);
if (budget && kb > budget) { console.error(`over budget: ${kb} KB > ${budget} KB. Decimate, drop unused bones/actions, or bake detail into a smaller texture.`); process.exit(1); }
