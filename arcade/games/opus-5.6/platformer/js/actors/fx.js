/* Juice: one pool of hand-drawn particles, items that fly into the mailbag, and the gentle exits of defeated creatures. */
(function (root) {
  'use strict';
  const LS = (root.LS = root.LS || {}), K = LS.Ink, { clamp, lerp, TAU } = K, X = (LS.FX = {}), CO = LS.PimColors;
  const N = 720, P = []; for (let i = 0; i < N; i++) P.push({ on: false, k: 0, x: 0, y: 0, vx: 0, vy: 0, g: 0, dr: 0, r: 0, vr: 0, t: 0, life: 1, s: 1, gr: 0, col: '#fff', a: 1, f: 0 });
  let head = 0, seed = 1; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, RR = (a, b) => a + (b - a) * R(); X.R = R;
  const PUFF = 0, LINE = 1, DROP = 2, BUB = 3, SPARK = 4, LEAF = 5, FEA = 6, STAMP = 7, STAR = 8, RING = 9, SOOT = 10, SEED = 11, HALF = 12, HEART = 13, SPLINT = 14, SWIRL = 15, IMPACT = 16, NOTE = 17; Object.assign(X, { PUFF, LINE, DROP, BUB, SPARK, LEAF, FEA, STAMP, STAR, RING, SOOT, SEED, HALF, HEART, SPLINT, SWIRL, IMPACT, NOTE });
  const add = (X.add = (k, x, y, vx, vy, life, s, col = '#fff', g = 0, dr = 0, r = 0, vr = 0, gr = 0) => { const p = P[head]; head = (head + 1) % N; p.on = true; p.k = k; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = life; p.t = 0; p.s = s; p.col = col; p.g = g; p.dr = dr; p.r = r; p.vr = vr; p.gr = gr; p.a = 1; p.f = R(); return p; });
  let puffs = null, bubble = null; const tinted = new Map();
  X.init = () => {
    /* bubbles come by the hundred: one picture, scaled */
    { bubble = K.canvas(48, 48); const g = bubble.getContext('2d'); g.translate(24, 24); g.fillStyle = 'rgba(200,245,255,.28)'; g.strokeStyle = 'rgba(225,250,255,.95)'; g.lineWidth = 6.5; g.beginPath(); g.arc(0, 0, 18, 0, TAU); g.fill(); g.stroke(); K.dot(g, -6.3, -6.3, 4.3, '#fff'); }
    puffs = [0, 1, 2].map((q) => { const c = K.canvas(72, 72), g = c.getContext('2d'), p = new Path2D(), r = K.rng(q * 7 + 3); g.translate(36, 36); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + r() * 0.5, d = 11 + r() * 4, s = 11 + r() * 5; p.moveTo(Math.cos(a) * d + s, Math.sin(a) * d); p.arc(Math.cos(a) * d, Math.sin(a) * d, s, 0, TAU); } g.strokeStyle = 'rgba(70,45,80,.8)'; g.lineWidth = 3.6; g.stroke(p); g.fillStyle = '#fff'; g.fill(p); g.beginPath(); g.arc(0, 0, 13, 0, TAU); g.fill(); g.save(); g.clip(p); g.fillStyle = 'rgba(110,70,110,.24)'; g.beginPath(); g.arc(8, 13, 24, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(-9, -10, 14, 0, TAU); g.fill(); g.restore(); return c; });
  };
  const puffOf = (i, col) => { const key = col + i; let s = tinted.get(key); if (!s) { s = K.canvas(72, 72); const g = s.getContext('2d'); g.drawImage(puffs[i], 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = col; g.fillRect(0, 0, 72, 72); g.globalCompositeOperation = 'destination-in'; g.drawImage(puffs[i], 0, 0); tinted.set(key, s); } return s; };

  const items = [], ghosts = []; X.items = items; X.ghosts = ghosts; X.shieldT = 0;
  X.clear = () => { for (const p of P) p.on = false; items.length = ghosts.length = 0; };
  X.puff = (x, y, n, sp, col = '#fff6e4', s = 0.42) => { for (let i = 0; i < n; i++) add(PUFF, x + RR(-8, 8), y + RR(-5, 1), RR(-sp, sp), RR(-sp * 0.5, -8), RR(0.28, 0.55), s * RR(0.6, 1.15), col, -60, 3.4, RR(0, 6), RR(-3, 3), 0.5); };
  X.stars = (x, y, n, sp, col = '#ffd95a', s = 7) => { for (let i = 0; i < n; i++) { const a = (i / n) * TAU + R(), v = sp * RR(0.6, 1.1); add(STAR, x, y, Math.cos(a) * v, Math.sin(a) * v - 60, RR(0.4, 0.75), s * RR(0.7, 1.2), col, 620, 1.6, a, RR(-9, 9)); } };
  X.sparks = (x, y, n, sp, col = '#fff0b0', s = 5) => { for (let i = 0; i < n; i++) { const a = R() * TAU, v = sp * RR(0.3, 1); add(SPARK, x, y, Math.cos(a) * v, Math.sin(a) * v, RR(0.25, 0.7), s * RR(0.6, 1.3), col, 90, 3); } };
  X.ring = (x, y, s, life = 0.35, col = '#fff', gr = 160, flat = 1) => { const p = add(RING, x, y, 0, 0, life, s, col, 0, 0, 0, 0, gr); p.f = flat; };
  X.bubbles = (x, y, n, sp = 60, s = 5) => { for (let i = 0; i < n; i++) add(BUB, x + RR(-10, 10), y + RR(-10, 10), RR(-sp, sp), RR(-sp, sp * 0.3), RR(0.7, 1.7), s * RR(0.45, 1.2), '#dff8ff', -150, 2.2); };
  X.drops = (x, y, n, sp, col = '#dff4ff') => { for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + RR(-1.05, 1.05); add(DROP, x + RR(-16, 16), y, Math.cos(a) * sp * RR(0.4, 1), Math.sin(a) * sp * RR(0.5, 1.1), RR(0.45, 0.9), RR(2.6, 5.6), col, 1500, 0.4); } };
  X.leaves = (x, y, n, sp, cols = LEAFC) => { for (let i = 0; i < n; i++) add(LEAF, x + RR(-20, 20), y + RR(-20, 20), RR(-sp, sp), RR(-sp, sp * 0.4), RR(0.9, 1.9), RR(5, 9), cols[(R() * cols.length) | 0], 80, 1.6, R() * 6, RR(-5, 5)); };
  const LEAFC = ['#e7a33e', '#d8693c', '#9cb35a', '#f3cf73'], STAMPC = ['#e85d55', '#3f9aa6', '#f4b740', '#7a6fc0', '#6fae6a'];
  X.stamps = (x, y, n, sp) => { for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + RR(-0.95, 0.95); add(STAMP, x, y, Math.cos(a) * sp * RR(0.35, 1), Math.sin(a) * sp * RR(0.5, 1.1), RR(1.1, 2.1), RR(6, 9.5), STAMPC[i % 5], 560, 1.7, R() * 6, RR(-7, 7)); } };
  X.lines = (x, y, n, dir, len, col = 'rgba(255,255,255,.85)', spread = 40) => { for (let i = 0; i < n; i++) { const p = add(LINE, x, y + RR(-spread, spread), Math.cos(dir) * len * 5, Math.sin(dir) * len * 5, RR(0.16, 0.3), len * RR(0.6, 1.2), col, 0, 2); p.r = dir; } };
  X.fly = (type, x, y, idx = 0) => { if (items.length > 24) items.shift(); items.push({ type, x0: x, y0: y, t: 0, d: type === 'button' ? 0.36 : 0.62, idx, side: R() < 0.5 ? -1 : 1 }); };
  X.ghost = (type, x, y, dir, by, v) => { if (ghosts.length > 10) ghosts.shift(); ghosts.push({ type, x, y, vx: (dir || (R() < 0.5 ? -1 : 1)) * (by === 'swat' ? 330 : 90), vy: by === 'swat' ? -430 : -260, rot: 0, vr: (dir || 1) * (by === 'swat' ? 9 : 4), t: 0, face: 1, v: { seed: v?.seed ?? 0.3, dt: 0.016 }, e: { state: 'ko', t: 0, rise: 1, pot: false, inflate: 0, r: 26, h: 48 } }); };

  X.update = (dt, hero) => {
    for (let i = 0; i < N; i++) { const p = P[i]; if (!p.on) continue; p.t += dt; if (p.t >= p.life) { p.on = false; continue; } const d = Math.exp(-p.dr * dt); p.vx *= d; p.vy = p.vy * d + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; if (p.k === LEAF || p.k === FEA || p.k === SEED || p.k === STAMP) p.x += Math.sin(p.t * 5 + p.f * 6) * 34 * dt; if (p.k === BUB) p.x += Math.sin(p.t * 7 + p.f * 6) * 22 * dt; }
    for (let i = items.length - 1; i >= 0; i--) { const o = items[i]; o.t += dt; if (o.t >= o.d) { items.splice(i, 1); if (hero) X.sparks(hero.x - hero.face * 11, hero.y - 26, o.type === 'letter' ? 14 : 3, o.type === 'letter' ? 240 : 110); } }
    for (let i = ghosts.length - 1; i >= 0; i--) { const g = ghosts[i]; g.t += dt; g.v.dt = dt; g.e.t = g.t; const soft = g.type === 'gustling' || g.type === 'sootling'; if (!soft) { g.vy += 1500 * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.rot += g.vr * dt; } else { g.x += g.vx * dt * 0.5; g.vx *= Math.exp(-4 * dt); g.y -= 22 * dt; } if (g.type === 'burr' && g.t > 0.32) { for (let k = 0; k < 16; k++) { const a = R() * TAU; add(SEED, g.x, g.y - 20, Math.cos(a) * RR(40, 190), Math.sin(a) * RR(40, 170) - 60, RR(1.5, 2.9), RR(6, 9), '#fffaf0', -16, 2.3, RR(-0.4, 0.4), RR(-1, 1)); } X.puff(g.x, g.y - 20, 5, 130, '#f3dcb0'); ghosts.splice(i, 1); continue; } if (g.t > (soft ? 0.75 : 1.5)) { if (g.type === 'gustling') X.drops(g.x, g.y, 7, 120); ghosts.splice(i, 1); } }
  };

  const star = K.star(0, 0, 1, 0.48, 5, -Math.PI / 2), four = new Path2D('M0-1Q.12-.12 1 0Q.12 .12 0 1Q-.12 .12-1 0Q-.12-.12 0-1Z'), leaf = new Path2D('M-1 0Q0-.8 1 0Q0 .8-1 0Z'), heart = new Path2D('M0 .9C-1.5-.1-.9-1.1 0-.45C.9-1.1 1.5-.1 0 .9Z'), half = new Path2D('M0 .9C-1.5-.1-.9-1.1 0-.45L.18-.1L-.16 .2L.12 .5Z'), feath = new Path2D('M-1 .1Q-.3-.55 1-.15Q.2 .5-1 .1Z'); X.heart = heart;
  const imp = (() => { const p = new Path2D(); for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU, r = i & 1 ? 0.5 : i % 4 ? 1 : 0.78; i ? p.lineTo(Math.cos(a) * r, Math.sin(a) * r) : p.moveTo(Math.cos(a) * r, Math.sin(a) * r); } p.closePath(); return p; })();
  const inkFill = (c, path, s, col, lw = 2.4) => { c.scale(s, s); c.strokeStyle = K.INK; c.lineJoin = 'round'; c.lineWidth = lw / s; K.stroke(c, path); c.fillStyle = col; K.fill(c, path); };
  X.draw = (c, view, back) => {
    const x0 = view.x - 80, x1 = view.x + view.w + 80, y0 = view.y - 80, y1 = view.y + view.h + 80; const ga = c.globalAlpha;
    for (let i = 0; i < N; i++) {
      const p = P[i]; if (!p.on || p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue; const isBack = p.k === PUFF || p.k === RING; if (isBack !== back) continue; const u = p.t / p.life, out = u > 0.65 ? (1 - u) / 0.35 : 1; c.save(); c.translate(p.x, p.y);
      switch (p.k) {
        case PUFF: { const s = p.s * (0.55 + 0.65 * K.outCubic(u * 1.6)) * (u > 0.5 ? 1 - (u - 0.5) * 1.75 : 1); c.rotate(p.r * 0.2); c.scale(s, s); c.globalAlpha = ga * 0.94; c.drawImage(puffOf((p.f * 3) | 0, p.col), -36, -36); break; }
        case LINE: { c.globalAlpha = ga * out; c.rotate(p.r); const l = p.s * (1 - u * 0.6); c.fillStyle = p.col; c.beginPath(); c.moveTo(-l, 0); c.quadraticCurveTo(0, -2.2, l * 0.25, 0); c.quadraticCurveTo(0, 2.2, -l, 0); c.fill(); break; }
        case DROP: { const a = Math.atan2(p.vy, p.vx), s = p.s * out; c.rotate(a); c.fillStyle = 'rgba(40,70,110,.75)'; c.beginPath(); c.ellipse(0, 0, s * 1.5 + 1.2, s * 0.8 + 1.2, 0, 0, TAU); c.fill(); c.fillStyle = p.col; c.beginPath(); c.ellipse(0, 0, s * 1.5, s * 0.8, 0, 0, TAU); c.fill(); break; }
        case BUB: { const s = p.s * Math.min(1, u * 8) * (u > 0.94 ? 1.35 : 1) * 24 / 18; c.globalAlpha = ga * (u > 0.94 ? 0.5 : 0.95); c.drawImage(bubble, -s, -s, s * 2, s * 2); break; }
        case SPARK: { const s = p.s * out * (0.75 + 0.25 * Math.sin(p.t * 40 + p.f * 9)); c.globalCompositeOperation = 'lighter'; c.scale(s, s); c.fillStyle = p.col; K.fill(c, four); break; }
        case LEAF: c.globalAlpha = ga * out; c.rotate(p.r); c.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(p.t * 6 + p.f * 6))); inkFill(c, leaf, p.s, p.col, 2); break;
        case FEA: c.globalAlpha = ga * out; c.rotate(p.r); inkFill(c, feath, p.s, p.col, 2.2); break;
        case STAMP: { c.rotate(p.r); c.scale(0.35 + 0.65 * Math.abs(Math.cos(p.t * 7 + p.f * 6)), 1); const s = p.s * out; c.fillStyle = K.INK; c.fillRect(-s - 1.6, -s * 1.15 - 1.6, s * 2 + 3.2, s * 2.3 + 3.2); c.fillStyle = '#fff6e2'; c.fillRect(-s, -s * 1.15, s * 2, s * 2.3); c.fillStyle = p.col; c.fillRect(-s * 0.72, -s * 0.86, s * 1.44, s * 1.72); c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.arc(0, 0, s * 0.36, 0, TAU); c.fill(); break; }
        case STAR: c.rotate(p.r); inkFill(c, star, p.s * out, p.col, 3); break;
        case RING: { c.globalAlpha = ga * (1 - u); c.scale(1, p.f); c.strokeStyle = p.col; c.lineWidth = 5 * (1 - u) + 1; c.beginPath(); c.arc(0, 0, p.s + p.gr * K.outCubic(u), 0, TAU); c.stroke(); break; }
        case SOOT: { const s = p.s * (1 - u * u); K.dot(c, 0, 0, s, '#3b2d49'); K.dot(c, -s * 0.3, -s * 0.3, s * 0.4, 'rgba(255,200,160,.2)'); break; }
        case SEED: c.globalAlpha = ga * out; c.rotate(p.r + Math.sin(p.t * 3 + p.f * 6) * 0.3); K.line(c, 0, 0, 0, p.s, 1.6); K.oval(c, 0, p.s + 2, 1.7, 3, '#8a5a3a'); for (let k = -2; k <= 2; k++) K.line(c, 0, 0, Math.sin(k * 0.5) * p.s, -Math.cos(k * 0.5) * p.s, 1.5, '#fffaf0'); break;
        case HALF: c.rotate(p.r); c.scale(p.gr, 1); inkFill(c, half, p.s * out, '#ef3d52', 3); break;
        case HEART: { const s = p.s * K.outBack(Math.min(1, u * 5)) * out; c.rotate(Math.sin(p.t * 6) * 0.15); inkFill(c, heart, s || 0.01, '#ef3d52', 3); K.oval(c, -0.42, -0.36, 0.2, 0.13, 'rgba(255,255,255,.85)', -0.5); break; }
        case SPLINT: c.globalAlpha = ga * out; c.rotate(p.r); c.fillStyle = K.INK; c.fillRect(-p.s - 1.4, -3.4, p.s * 2 + 2.8, 6.8); c.fillStyle = p.col; c.fillRect(-p.s, -2.1, p.s * 2, 4.2); break;
        case SWIRL: { c.globalAlpha = ga * Math.sin(u * Math.PI); c.scale(p.vx < 0 ? -1 : 1, 1); c.strokeStyle = p.col; c.lineWidth = 2.6; c.lineCap = 'round'; const l = p.s, q = K.outCubic(u * 1.3); c.beginPath(); c.moveTo(-l * 2.4 * (1 - u * 0.4), 0); c.quadraticCurveTo(-l * 0.6, 4, l * 0.5, 0); if (q > 0.35) c.arc(l * 0.5, -l * 0.4, l * 0.4, 1.57, 1.57 - 4.4 * q, true); c.stroke(); break; }
        case IMPACT: { const s = p.s * K.outBack(Math.min(1, u * 3.4)) * (u > 0.5 ? 1 - (u - 0.5) * 1.6 : 1); c.rotate(p.r); inkFill(c, imp, s || 0.01, '#fffbe6', 4.5); c.scale(0.62, 0.62); c.fillStyle = p.col; K.fill(c, imp); break; }
        case NOTE: c.globalAlpha = ga * out; c.rotate(p.r); LS.drawLetter(c, p.s / 10); break;
      }
      c.restore();
    }
    c.globalAlpha = ga;
  };
  X.drawItems = (c, hx, hy, face) => {
    for (const o of items) { const u = o.t / o.d, e = u * u * (3 - 2 * u), tx = hx - face * 11, ty = hy - 26, cx = (o.x0 + tx) / 2 + o.side * 60, cy = Math.min(o.y0, ty) - 90, x = (1 - e) * (1 - e) * o.x0 + 2 * (1 - e) * e * cx + e * e * tx, y = (1 - e) * (1 - e) * o.y0 + 2 * (1 - e) * e * cy + e * e * ty, s = (o.type === 'letter' ? 1.9 : 1) * (1 + Math.sin(u * Math.PI) * 0.4) * (1 - 0.55 * e); c.save(); c.translate(x, y); c.rotate(o.side * e * 6.28); c.scale(s, s); if (o.type === 'letter') { K.glow(c, 0, 0, 40, 'rgb(255,226,150)', 0.8); LS.drawLetter(c, 1); } else { K.dot(c, 0, 0, 11, K.INK); K.dot(c, 0, 0, 9, '#ffc94d'); K.dot(c, -3, -3, 2.4, '#fff6cf'); } c.restore(); }
    for (const g of ghosts) { c.save(); c.translate(g.x, g.y); const soft = g.type === 'gustling' || g.type === 'sootling'; if (soft) { const s = 1 - K.smooth(g.t / 0.75); c.scale(s * (1 + Math.sin(g.t * 30) * 0.12) || 0.001, s * (1 - Math.sin(g.t * 30) * 0.12) || 0.001); } else { c.translate(0, -20); c.rotate(g.rot); c.translate(0, 20); } LS.Creatures[g.type]?.(c, g.e, g.v, g.t); c.restore(); }
  };
  /* the ring of air: twelve bubbles; what is left is what you see. The last three turn red and pulse */
  const airV = new Float32Array(12); X.airRing = (c, x, y, air, show, t, dt) => {
    if (show < 0.02) return; const n = 12, left = air * n, low = air < 0.27; c.save(); c.translate(x, y); if (low) c.translate(Math.sin(t * 34) * 1.4, 0);
    for (let i = 0; i < n; i++) { const k = clamp(left - i, 0, 1); airV[i] += (k - airV[i]) * Math.min(1, dt * 14); const a = -Math.PI / 2 + (i / n) * TAU, r = 71 + Math.sin(t * 2.6 + i) * 1.6, bx = Math.cos(a) * r * show, by = Math.sin(a) * r * show, s = (8.4 + (low ? Math.sin(t * 15) * 1.6 : 0)) * airV[i]; c.globalAlpha = show; K.dot(c, bx, by, 3, 'rgba(15,35,65,.6)'); if (s > 0.7) { K.dot(c, bx, by, s + 2.2, 'rgba(18,34,64,.85)'); K.dot(c, bx, by, s, low ? '#ff6d63' : '#8fe6fb'); K.dot(c, bx + s * 0.18, by + s * 0.2, s * 0.66, low ? '#ff938a' : '#c4f5ff'); K.dot(c, bx - s * 0.32, by - s * 0.34, s * 0.28, '#fff'); } } c.restore();
  };
})(typeof window !== 'undefined' ? window : globalThis);
