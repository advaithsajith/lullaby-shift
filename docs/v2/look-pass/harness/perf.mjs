// Draw calls, triangles (max over 90 frames) and mean rAF interval after ~8 s of play. N=night, T=1 torch on.
// SwiftShader frame times are CPU-bound noise; compare them only on a real device.
export default async () => {
  const n = +process.env.N || 1; await start('night=' + n + '&intro=0'); await sleep(4000 + 4000);
  const torch = process.env.T === '1';
  if (torch) { await ready(); await p.evaluate(() => { document.getElementById('torchbtn').click(); }); await sleep(1500); }
  const r = await p.evaluate(() => new Promise(res => { const ts = []; const c = [], t = []; let k = 0; const f = now => { ts.push(now); c.push(__perf.calls); t.push(__perf.tris); if (++k < 90) requestAnimationFrame(f); else res({ ms: (ts[ts.length - 1] - ts[0]) / (ts.length - 1), calls: Math.max(...c), tris: Math.max(...t), torch: __G.torch }); }; requestAnimationFrame(f); }));
  console.log('RESULT', n, W + 'x' + H, 'torch=' + r.torch, 'calls', r.calls, 'tris', (r.tris / 1000).toFixed(1) + 'k', 'frame', r.ms.toFixed(1) + 'ms');
};
