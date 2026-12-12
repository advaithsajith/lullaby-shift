// virtual clock: everything advances only when __step(ms) is called
(() => {
  let vt = 0; const base = 1765000000000;
  const rN = performance.now.bind(performance);
  performance.now = () => vt; Date.now = () => base + vt;
  let tid = 1; const timers = new Map();
  const _st = window.setTimeout, _ct = window.clearTimeout;
  window.setTimeout = (fn, ms = 0, ...a) => { const id = tid++; timers.set(id, { at: vt + Math.max(0, +ms || 0), fn, a }); return id; };
  window.setInterval = (fn, ms = 0, ...a) => { const id = tid++; timers.set(id, { at: vt + Math.max(1, +ms || 0), fn, a, iv: Math.max(1, +ms || 0) }); return id; };
  window.clearTimeout = window.clearInterval = id => timers.delete(id);
  let rafs = new Map(), rid = 1;
  window.requestAnimationFrame = fn => { const id = rid++; rafs.set(id, fn); return id; };
  window.cancelAnimationFrame = id => rafs.delete(id);
  const animStart = new WeakMap();
  window.__vt = () => vt;
  window.__step = async (ms) => {
    const end = vt + ms;
    // fire due timers in order (allowing microtasks between)
    for (let guard = 0; guard < 5000; guard++) {
      let best = null, bid = 0; for (const [id, t] of timers) if (t.at <= end && (!best || t.at < best.at)) { best = t; bid = id; }
      if (!best) break; vt = Math.max(vt, best.at);
      if (best.iv) best.at += best.iv; else timers.delete(bid);
      try { typeof best.fn === 'function' ? best.fn(...best.a) : 0; } catch (e) { console.error(e); }
      await Promise.resolve(); await Promise.resolve();
    }
    vt = end;
    if (window.__pre) try { window.__pre(vt); } catch (e) { console.error('pre', e); }
    const cur = rafs; rafs = new Map();
    for (const fn of cur.values()) { try { fn(vt); } catch (e) { console.error(e); } }
    if (window.__post) try { window.__post(vt); } catch (e) { console.error('post', e); }
    // CSS animations/transitions follow the virtual clock
    for (const an of document.getAnimations()) { if (!animStart.has(an)) animStart.set(an, vt - ms); try { an.pause(); an.currentTime = vt - animStart.get(an); } catch (e) {} }
    await Promise.resolve();
  };
})();
