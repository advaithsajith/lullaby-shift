// Stills for the look-pass check: dark corridor + torch, EXIT sign (lit and dark), call-bell lamp, phone raised.
// dark corridor (torch), EXIT sign, call-bell lamp: same poses for before and after. OUT env = file prefix
const OUT = process.env.OUT;
const put = (name, lx, lz, yaw, pitch) => p.evaluate(([n, x, z, y, pt]) => { const w = __api.world.warp(n, x, z); __P.x = w.x; __P.z = w.z; __P.yaw = y; __P.pitch = pt; return w; }, [name, lx, lz, yaw, pitch]);
export default async () => {
  await start('night=1&intro=0'); await sleep(5000); await ready();
  // 1. dark corridor, tubes at 5% (the game's lights-out level), torch on
  await p.evaluate(() => { window.__lightK = 0.05; if (!__G.torch) document.getElementById('torchbtn').click(); });
  console.log('corr', JSON.stringify(await put('gallery', 13.5, 21, Math.PI, -0.08)));
  await sleep(2500); await p.screenshot({ path: OUT + 'corridor-dark.png' });
  console.log('perf', JSON.stringify(await p.evaluate(() => window.__perf)));
  // 2. EXIT sign over the lobby doors (lights at the game's normal level, torch off)
  await p.evaluate(() => { window.__lightK = 1; if (__G.torch) document.getElementById('torchbtn').click(); __api.unlock('lobby'); });
  await put('lobby', 8, 9.2, Math.PI, 0.28); await sleep(2500);
  await p.screenshot({ path: OUT + 'exit-sign.png' });
  await p.evaluate(() => { window.__lightK = 0.05; }); await sleep(1500);
  await p.screenshot({ path: OUT + 'exit-sign-dark.png' });
  // 3. a call bell ringing: the red lamp over the bed
  await p.evaluate(() => { window.__lightK = 0.3; });
  const w = await put('galE1', 29.6, 16.6, Math.atan2(-3.4, 0.85), 0.26); await p.evaluate(() => { __api.bell('room9', 600, { quiet: true }); }); await sleep(600);
  const lamp = await p.evaluate(() => { let r = null; __scene.traverse(o => { if (o.isPointLight && o.distance === 7 && o.decay === 1.4) { const v = o.parent.position; r = { x: v.x, y: v.y, z: v.z }; } }); return r; });
  console.log('lamp', JSON.stringify(lamp), JSON.stringify(w));
  
  await sleep(1200);
  // the lamp blinks at 2 Hz: catch it lit
  for (let i = 0; i < 8; i++) { const on = await p.evaluate(() => { let v = 0; __scene.traverse(o => { if (o.isPointLight && o.distance === 7 && o.decay === 1.4) v = o.intensity; }); return v; }); if (on > 2) break; await sleep(120); }
  await p.screenshot({ path: OUT + 'call-light.png' });
  // 4. the phone raised in the dark (the screen is an emissive prop: no halo)
  await p.evaluate(() => { window.__lightK = 0.05; document.getElementById('phonebtn').click(); }); await sleep(2000);
  await p.screenshot({ path: OUT + 'phone-raised.png' });
};
