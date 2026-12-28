/* Camera: looks ahead where you walk, keeps the ground you stand on in frame, follows heights by platform instead of by hop. Critically damped. */
(function (root) {
  'use strict';
  const LS = (root.LS = root.LS || {});
  const VW = 1920, VH = 1080, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  // critically damped spring towards a target, exact enough at 120 Hz
  function damp(o, k, target, time, dt) { const w = 2 / Math.max(0.01, time), x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), d = o[k] - target, v = o['v' + k] || 0, tmp = (v + w * d) * dt; o['v' + k] = (v - w * tmp) * e; o[k] = target + (d + tmp) * e; }
  function create(S) {
    const c = { x: 0, y: 0, px: 0, py: 0, zoom: 1, pzoom: 1, shake: 0, shx: 0, shy: 0, look: 0, vlook: 0, fx: 0, dyn: 0, anchor: 0, dirT: 0, lookDir: 1, peek: 0, held: 0, low: 0, // low: how much deeper the camera may look so that thumbs do not cover the floor (touch only, set by the page)
      addShake(v) { c.shake = Math.min(16, Math.max(c.shake, v)); }, snap() { snap(S, c); }, view() { return { x: c.x - VW / 2 / c.zoom, y: c.y - VH / 2 / c.zoom, w: VW / c.zoom, h: VH / c.zoom }; } };
    return c;
  }
  function region(S) { const h = S.hero; let r = null; for (const g of S.level.regions) if (g.type === 'camera' && h.x >= g.x && h.x < g.x2 && h.y - 30 >= g.y && h.y - 30 < g.y2 && S.active(g)) r = g; return r; }
  function target(S, c) {
    const h = S.hero, r = region(S), z = r?.zoom || (S.boss && S.boss.phase >= 0 && S.boss.active ? 0.98 : 1);
    let x = h.x + c.look, y = c.anchor - 120 + c.dyn + c.peek + (r?.dy || 0) * 64;
    if (r?.lock) { x = (r.x + r.x2) / 2; y = (r.y + r.y2) / 2; if (r.lock === 'x') y = c.anchor - 120 + c.dyn; if (r.lock === 'y') x = h.x + c.look; }
    if (S.boss && S.boss.active) { x = S.boss.x + (h.x - S.boss.x) * 0.25; y = S.boss.floor - 400 + c.low + Math.min(0, (h.y - S.boss.floor + 420) * 0.35); }
    return { x, y, z };
  }
  function bound(S, c, t) { const hw = VW / 2 / c.zoom, hh = VH / 2 / c.zoom, L = S.level; t.x = L.pw <= hw * 2 ? L.pw / 2 : clamp(t.x, hw, L.pw - hw); t.y = L.ph <= hh * 2 ? L.ph - hh : clamp(t.y, hh, L.ph - hh); return t; }
  function snap(S, c) { const h = S.hero; c.look = h.face * 110; c.vlook = 0; c.lookDir = h.face; c.anchor = h.y; c.tm = 0.28; c.dyn = c.vdyn = c.vpeek = 0; c.peek = 0; c.vx = c.vy = 0; const t = target(S, c); c.zoom = c.pzoom = t.z; bound(S, c, t); c.x = c.px = t.x; c.y = c.py = t.y; }
  function step(S, dt) {
    const c = S.cam, h = S.hero; c.px = c.x; c.py = c.y; c.pzoom = c.zoom;
    // look ahead: turn only when a new direction lasts, so small corrections do not swing the view
    const d = Math.abs(h.vx) > 60 ? Math.sign(h.vx) : 0; if (d && d !== c.lookDir) { c.dirT += dt; if (c.dirT > 0.22) { c.lookDir = d; c.dirT = 0; } } else c.dirT = 0;
    damp(c, 'look', c.lookDir * (85 + 150 * Math.min(1, Math.abs(h.vx) / 512)), 0.62, dt);
    // height: follow the platform you stand on; in the air only when leaving a comfortable band
    const free = h.inWater || h.state === 'glide' || h.ride;
    const goal = h.onGround || free ? h.y : h.y > c.anchor ? h.y : h.y < c.anchor - 270 ? h.y + 270 : c.anchor, lim = (Math.abs(h.vy) + 700) * dt; c.anchor += clamp(goal - c.anchor, -lim, lim);
    const want = h.inWater ? clamp(h.vy * 0.28, -110, 110) + 60 : h.state === 'glide' && h.vy > 0 ? 130 : h.vy > 620 ? 190 : 0; damp(c, 'dyn', want, h.vy > 620 ? 0.3 : 0.6, dt);
    const still = h.state === 'idle' && Math.abs(h.my) > 0.6; c.held = still ? c.held + dt : 0; damp(c, 'peek', c.held > 0.45 ? Math.sign(h.my) * 210 : 0, 0.45, dt);
    const t = target(S, c); damp(c, 'zoom', t.z, 0.9, dt); bound(S, c, t);
    damp(c, 'x', t.x + (Math.abs(h.vx) > 1 && !(S.boss && S.boss.active) ? 0 : 0), 0.2, dt); const tm = h.vy > 700 && !h.onGround ? 0.12 : free ? 0.22 : 0.28; c.tm = (c.tm || 0.28) + clamp(tm - (c.tm || 0.28), -0.5 * dt, 0.35 * dt); damp(c, 'y', t.y, c.tm, dt); // the stiffness changes gradually too
    // Pim never leaves the picture
    const hw = VW / 2 / c.zoom - 150, hh = VH / 2 / c.zoom; if (h.x < c.x - hw) c.x = h.x + hw; if (h.x > c.x + hw) c.x = h.x - hw; if (h.y > c.y + hh - 90) c.y = h.y - hh + 90; if (h.y - h.h < c.y - hh + 60) c.y = h.y - h.h + hh - 60;
    const b = bound(S, c, { x: c.x, y: c.y }); c.x = b.x; c.y = b.y;
    c.shake = Math.max(0, c.shake - dt * (6 + c.shake * 5)); const s = c.shake, q = S.time * 60; c.shx = s * (Math.sin(q * 1.13) * 0.6 + Math.sin(q * 0.71 + 2) * 0.4); c.shy = s * (Math.sin(q * 0.97 + 1) * 0.6 + Math.sin(q * 1.31) * 0.4);
  }
  LS.Camera = { create, step, snap, damp, VW, VH };
})(typeof window !== 'undefined' ? window : globalThis);
