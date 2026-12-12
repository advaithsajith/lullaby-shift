// Ward C floor plan: drawn on the phone (G.view === 'map') and as an optional corner HUD map (M / the Map button).
// The ward is not a fixed plan (cells are instantiated around Mara and the corridors loop), so this maps what she has walked:
// a fog-of-war made from her own trail, in world coordinates around her, plus the known places. It is allowed not to add up.
export function createMinimap(ctx) {
  const { G, P, api, trail } = ctx;
  const world = () => ctx.world();
  const $ = id => document.getElementById(id);
  const CELL = 2.5, REVEAL = 5.5, MAXPTS = 1800;
  const seen = new Map();               // key -> {x,z}: where she has been (world coords, shifted when the world teleports her)
  let lastW = null, last = null, acc = 0, hudOn = false, shown = 0, drawT = 0, scale = 7;   // px per metre on the HUD canvas
  const AB = { station: 'STATION', room9: '9', room10: '10', room11: '11', room12: '12', dayroom: 'DAY', sluice: 'SLUICE', stair: 'STAIR', pool: 'POOL', lodge: 'LODGE', b1: 'B1', crawlspace: 'CRAWL', hatch: 'HATCH' };

  const css = document.createElement('style');
  css.textContent = `#hudmap{position:fixed;top:calc(14px + env(safe-area-inset-top));right:calc(14px + env(safe-area-inset-right));width:168px;height:168px;border-radius:50%;pointer-events:none;z-index:3;opacity:0;transition:opacity .35s;box-shadow:0 0 0 2px rgba(200,225,210,.25),0 0 18px rgba(0,0,0,.7)}#hudmap.on{opacity:.9}
#mapbtn{bottom:calc(148px + env(safe-area-inset-bottom));right:calc(14px + env(safe-area-inset-right))}#mapbtn.on{background:rgba(120,170,190,.32)}body.sc-lock #mapbtn{display:none}body.sc-lock #hudmap{opacity:0}@media (max-height:440px){#hudmap{width:112px;height:112px}}`;
  document.head.appendChild(css);
  const hud = document.createElement('canvas'); hud.id = 'hudmap'; hud.width = hud.height = 168; document.body.appendChild(hud);
  const btn = document.createElement('button'); btn.className = 'rb'; btn.id = 'mapbtn'; btn.textContent = 'Map'; btn.setAttribute('aria-label', 'Ward floor plan'); document.body.appendChild(btn);
  btn.addEventListener('pointerdown', e => e.stopPropagation());
  btn.onclick = () => toggle();

  function reveal(x, z) {
    const k = Math.round(x / CELL) + ',' + Math.round(z / CELL);
    if (seen.has(k)) return; seen.set(k, { x, z });
    if (seen.size > MAXPTS) { const it = seen.keys().next(); seen.delete(it.value); }
  }
  function shift(dx, dz) { const old = [...seen.values()]; seen.clear(); for (const p of old) { p.x += dx; p.z += dz; seen.set(Math.round(p.x / CELL) + ',' + Math.round(p.z / CELL), p); } }
  function known(x, z) { for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (seen.has((Math.round(x / CELL) + i) + ',' + (Math.round(z / CELL) + j))) return true; return false; }

  function places() {
    const w = world(); const out = []; if (!w || !w.places) return out;
    for (const [n, p] of Object.entries(w.places)) { if (!p || p.here === false || Math.abs(p.x) > 5e4 || Math.abs(p.z) > 5e4) continue; out.push([n, p]); }
    return out;
  }

  // draws the plan into c inside the rectangle (X,Y,W,H); big: phone version with labels and legend
  function draw(c, X, Y, W, H, sc, big) {
    c.save(); c.beginPath(); c.rect(X, Y, W, H); c.clip();
    c.fillStyle = '#050908'; c.fillRect(X, Y, W, H);
    const cx = X + W / 2, cz = Y + H / 2, px = P.x, pz = P.z, t = performance.now() / 1000;
    const S = (x, z) => [cx + (x - px) * sc, cz + (z - pz) * sc];
    // explored floor: pale rooms of light where she has stood, soft edges
    c.globalCompositeOperation = 'source-over';
    for (const p of seen.values()) { const [sx, sz] = S(p.x, p.z); if (sx < X - 40 || sx > X + W + 40 || sz < Y - 40 || sz > Y + H + 40) continue; const r = REVEAL * sc;
      const g = c.createRadialGradient(sx, sz, r * .35, sx, sz, r); g.addColorStop(0, 'rgba(70,98,88,.55)'); g.addColorStop(1, 'rgba(70,98,88,0)'); c.fillStyle = g; c.fillRect(sx - r, sz - r, r * 2, r * 2); }
    // faint grid, as if ruled paper
    c.strokeStyle = 'rgba(150,190,170,.07)'; c.lineWidth = 1; const gs = 5 * sc, ox = (cx - px * sc) % gs, oz = (cz - pz * sc) % gs;
    c.beginPath(); for (let x = X + ((ox % gs) + gs) % gs; x < X + W; x += gs) { c.moveTo(x, Y); c.lineTo(x, Y + H); } for (let y = Y + ((oz % gs) + gs) % gs; y < Y + H; y += gs) { c.moveTo(X, y); c.lineTo(X + W, y); } c.stroke();
    // her trail, thin
    c.strokeStyle = 'rgba(190,225,205,.55)'; c.lineWidth = big ? 2 : 1.4; c.lineJoin = 'round'; c.beginPath();
    for (let i = Math.max(0, trail.length - 400), f = true; i < trail.length; i++) { const [sx, sz] = S(trail[i].x, trail[i].z); if (f) { c.moveTo(sx, sz); f = false; } else c.lineTo(sx, sz); } c.stroke();
    // places: only those she has seen or is standing near
    const fs = big ? 24 : 11; c.font = `600 ${fs}px system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    const lost = n => api.mech && api.mech.isLost && api.mech.isLost(n);
    for (const [n, p] of places()) {
      if (!known(p.x, p.z) && Math.hypot(p.x - px, p.z - pz) > 7) continue;
      const [sx, sz] = S(p.x, p.z); if (sx < X - 20 || sx > X + W + 20 || sz < Y - 20 || sz > Y + H + 20) continue; const r = Math.max(big ? 10 : 5, (p.r || 2) * sc * .6);
      const sealed = /^room\d+$/.test(n) && lost(n);
      c.strokeStyle = sealed ? 'rgba(210,70,60,.9)' : 'rgba(220,235,225,.75)'; c.lineWidth = big ? 2.5 : 1.5; c.strokeRect(sx - r, sz - r, r * 2, r * 2);
      if (sealed) { c.beginPath(); c.moveTo(sx - r, sz - r); c.lineTo(sx + r, sz + r); c.moveTo(sx + r, sz - r); c.lineTo(sx - r, sz + r); c.stroke(); }
      if (big || sc > 7) { c.fillStyle = sealed ? 'rgba(235,120,105,.95)' : 'rgba(225,238,230,.85)'; c.fillText(AB[n] || n.toUpperCase(), sx, sz + r + fs * .8); }
    }
    // calls: blinking red
    const on = Math.floor(t * 2.2) % 2;
    for (const k of G.calls || []) { const p = k.p; if (!p || Math.abs(p.x) > 5e4) continue; const [sx, sz] = S(p.x, p.z); const r = (big ? 9 : 4) + on * (big ? 6 : 3);
      c.fillStyle = on ? 'rgba(255,70,50,.95)' : 'rgba(150,30,25,.8)'; c.beginPath(); c.arc(sx, sz, r, 0, 7); c.fill(); if (on) { c.strokeStyle = 'rgba(255,80,60,.5)'; c.lineWidth = 2; c.beginPath(); c.arc(sx, sz, r * 2, 0, 7); c.stroke(); } }
    // Mara: an arrow. When it all gets to her, the map stutters and keeps a second, wrong arrow.
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
    const arrow = (ox, oz, a) => { const L = big ? 20 : 9, [ax, az] = [cx + ox, cz + oz]; c.fillStyle = `rgba(245,236,200,${a})`; c.beginPath(); c.moveTo(ax + fx * L, az + fz * L); c.lineTo(ax - fx * L * .6 - fz * L * .6, az - fz * L * .6 + fx * L * .6); c.lineTo(ax - fx * L * .25, az - fz * L * .25); c.lineTo(ax - fx * L * .6 + fz * L * .6, az - fz * L * .6 - fx * L * .6); c.closePath(); c.fill(); };
    arrow(0, 0, 1);
    if ((G.night >= 4 && P.fear > .55) || (world() && world().loops >= 2 && Math.sin(t * .7) > .93)) arrow(Math.sin(t * 3.1) * 30 * (big ? 1 : .5), Math.cos(t * 2.3) * 24 * (big ? 1 : .5), .3);
    c.restore();
  }

  function drawPhone(c, W, H) {
    const X = 22, Y = 150, MW = W - 44, MH = Math.min(H - Y - 190, 780);
    c.fillStyle = '#10191a'; c.fillRect(0, 76, W, 64); c.fillStyle = '#e8eee4'; c.font = '600 32px system-ui'; c.textAlign = 'center'; c.textBaseline = 'top'; c.fillText('Ward C: floor plan', W / 2, 92);
    draw(c, X, Y, MW, MH, 11, true);
    c.strokeStyle = 'rgba(200,225,210,.35)'; c.lineWidth = 2; c.strokeRect(X, Y, MW, MH);
    c.textAlign = 'center'; c.textBaseline = 'top'; c.fillStyle = 'rgba(232,238,228,.5)'; c.font = '400 24px system-ui';
    c.fillText(G.night >= 3 ? 'drawn from memory. it does not quite add up.' : 'only where you have walked', W / 2, Y + MH + 18);
    c.fillStyle = 'rgba(232,238,228,.35)'; c.font = '400 22px system-ui'; c.fillText(matchMedia('(pointer:coarse)').matches ? 'Map again: home' : 'M: home', W / 2, Y + MH + 54); c.textAlign = 'left';
  }

  function toggle(force) {
    if (G.raised && !G.choice) { G.view = G.view === 'map' ? 'home' : 'map'; ctx.drawPhone(); btn.classList.toggle('on', G.view === 'map'); return; }
    hudOn = force === undefined ? !hudOn : !!force; hud.classList.toggle('on', hudOn); document.body.classList.toggle('hudmap-on', hudOn); btn.classList.toggle('on', hudOn); if (hudOn) paintHud();
  }
  function paintHud() { const c = hud.getContext('2d'); draw(c, 0, 0, 168, 168, scale, false); }
  addEventListener('keydown', e => { if (e.code === 'KeyM' && !G.paused && !e.repeat && !document.body.classList.contains('sc-lock')) toggle(); });

  function tick(dt) {
    const w = world(); if (w !== lastW) { seen.clear(); last = null; lastW = w; }
    const p = { x: P.x, z: P.z };
    if (last) { const d = Math.hypot(p.x - last.x, p.z - last.z); if (d > 6 && dt < .2) shift(p.x - last.x - 0, p.z - last.z - 0); }   // the world moved her: move the map under her
    last = p; reveal(p.x, p.z);
    drawT -= dt; if (drawT <= 0) { drawT = .25; if (hudOn) paintHud(); btn.classList.toggle('on', G.raised && !G.choice ? G.view === 'map' : hudOn); }   // a message can swap the phone off the map
  }
  function reset() { seen.clear(); last = null; }
  return { tick, drawPhone, toggle, reset, get hudOn() { return hudOn; }, get explored() { return seen.size; } };
}
