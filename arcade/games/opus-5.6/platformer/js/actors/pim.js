/* Pim: the smallest courier of the Harbour Post. A small procedural rig: every state writes a target pose, the rig blends to it,
   springs do the coat, bag, cap, hood and umbrella. Origin = between the feet, y up is negative, drawn facing right. */
(function (root) {
  'use strict';
  const LS = (root.LS = root.LS || {}), K = LS.Ink, { clamp, lerp, damp, TAU } = K;
  const COL = { skin: '#efb78d', skinD: '#d98e6c', hair: '#5b3145', coat: '#f9c62f', coatD: '#e79b1f', lining: '#fff0c4', cap: '#2f5674', capD: '#223f5b', brass: '#ffd76a', boot: '#3f8578', bootD: '#2c5f5a', bag: '#a4613c', bagD: '#7c4430', letter: '#fff6df', wax: '#d8354a', red: '#dd3442', redD: '#a81f3c', redL: '#f2584f', cream: '#fff0d2', wood: '#b9763f' };
  LS.PimColors = COL;
  // pose fields: [name, blend rate]
  const F = { lean: 16, hip: 24, sq: 26, torso: 16, headR: 14, headX: 18, headY: 22, ax: 26, ay: 26, ar: 26, bx: 26, by: 26, br: 26, nx: 24, ny: 24, fx: 24, fy: 24, open: 30, brow: 14, mouth: 16, smile: 14, gx: 12, gy: 12, ux: 26, uy: 26, ur: 20, uo: 17, flare: 14, blush: 6, roll: 14, spin: 6 };
  const names = Object.keys(F);
  const base = { lean: 0, hip: 0, sq: 1, torso: 0, headR: 0, headX: 0, headY: 0, ax: -7, ay: 0, ar: 0, bx: 7, by: 0, br: 0, nx: -11, ny: -23, fx: 15, fy: -24, open: 1, brow: 0, mouth: 0, smile: 0.6, gx: 0.35, gy: 0, ux: 4, uy: -17, ur: -0.56, uo: 0, flare: 0, blush: 0.5, roll: 0, spin: 0 };
  const LEN = 98;

  /* the umbrella: handle at the origin, shaft up. o 0 rolled .. 1 open. Rib geometry decides the canopy, so it opens like a real one */
  LS.drawUmbrella = (c, o, spin, wob = 0, len = LEN) => {
    const R = 66, th = lerp(0.075, 1.24, Math.pow(clamp(o, 0, 1.15), 0.8)), hw = R * Math.sin(th), drop = R * Math.cos(th) * 0.94, top = -len + 6, e = hw * 0.13 * clamp(o * 1.4, 0, 1), rim = top + drop + 2;
    K.line(c, 0, 0, 0, top - 7, 5.2); K.line(c, 0, 0, 0, top - 6, 2.4, COL.brass);
    // canopy
    if (o > 0.25) { const p = new K.Shape(); p.ellipse(wob * 5, rim, hw * 0.985, e + 2.5, 0, 0, TAU); c.fillStyle = K.INK; c.strokeStyle = K.INK; c.lineWidth = 3; K.stroke(c, p); c.fillStyle = '#6f1535'; K.fill(c, p); for (let i = 0; i < 8; i++) { const a = spin + (i * TAU) / 8; K.line(c, 0, lerp(top, rim, 0.55), Math.sin(a) * hw * 0.95 + wob * 5, rim + Math.cos(a) * e * 0.9, 1.1, 'rgba(255,215,170,.5)'); } }
    const N = 8, p = new K.Shape(), xs = [], ys = [];
    for (let i = 0; i < N; i++) { let a = (spin + (i * TAU) / N) % TAU; if (a < 0) a += TAU; if (Math.cos(a) >= -0.02) { xs.push(Math.sin(a) * hw); ys.push(rim + Math.cos(a) * e); } }
    const idx = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b]), P = [[-hw, rim]]; for (const i of idx) if (Math.abs(xs[i]) < hw * 0.97) P.push([xs[i], ys[i]]); P.push([hw, rim]);
    const w5 = wob * 5, bul = lerp(0.35, 0.62, o);
    p.moveTo(0, top); p.bezierCurveTo(-hw * bul, top + drop * 0.02, -hw * 0.98 + w5, top + drop * 0.5, P[0][0] + w5, P[0][1]);
    for (let i = 1; i < P.length; i++) { const x0 = P[i - 1][0], y0 = P[i - 1][1], x1 = P[i][0], y1 = P[i][1], sc = Math.min(8, (x1 - x0) * 0.2) * clamp(o * 1.5, 0, 1); p.quadraticCurveTo((x0 + x1) / 2 + w5, (y0 + y1) / 2 - sc + Math.sin(spin * 3 + i) * wob, x1 + w5, y1); }
    p.bezierCurveTo(hw * 0.98 + w5, top + drop * 0.5, hw * bul, top + drop * 0.02, 0, top); p.closePath();
    K.paint(c, p, COL.red, 3.4, 0.3, 0.42, 7 * clamp(o + 0.35, 0, 1), 6 * clamp(o + 0.3, 0, 1));
    c.save(); K.clip(c, p);
    for (let i = 1; i < P.length - 1; i++) { const x = P[i][0] + w5, y = P[i][1]; if (i % 2 && o > 0.2) { c.fillStyle = 'rgba(120,10,50,.18)'; c.beginPath(); c.moveTo(0, top); c.quadraticCurveTo(x * 0.75, top + drop * 0.3, x, y); const n = P[i + 1]; c.lineTo(n[0] + w5, n[1]); c.quadraticCurveTo((n[0] + w5) * 0.75, top + drop * 0.3, 0, top); c.fill(); } K.curve(c, 0, top, x * 0.78, top + drop * 0.28, x, y, 1.5, 'rgba(90,12,45,.75)'); }
    // cream trim follows the rim
    c.strokeStyle = COL.cream; c.globalAlpha *= clamp(o * 2 + 0.35, 0, 1); c.lineWidth = lerp(2, 4.2, o); c.beginPath(); c.moveTo(P[0][0] + w5, P[0][1] - 3.5); for (let i = 1; i < P.length; i++) { const x0 = P[i - 1][0], x1 = P[i][0], sc = Math.min(8, (x1 - x0) * 0.2) * clamp(o * 1.5, 0, 1); c.quadraticCurveTo((x0 + x1) / 2 + w5, (P[i - 1][1] + P[i][1]) / 2 - sc - 4, x1 + w5, P[i][1] - 4); } c.stroke();
    c.restore();
    if (o < 0.3) { const y = top + drop * 0.55; K.line(c, -hw * 0.95, y, hw * 0.95, y + 2, 3, COL.cream); }
    K.line(c, 0, top + 1, 0, top - 8, 4.4); K.line(c, 0, top + 1, 0, top - 7, 1.8, COL.brass);
    for (let i = 0; i < P.length; i++) if (o > 0.4) K.dot(c, P[i][0] + w5, P[i][1], 1.7, COL.brass);
    // wooden hook
    c.lineCap = 'round'; for (const [w, col] of [[7, K.INK], [3.8, COL.wood]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(0, -12); c.lineTo(0, 5); c.arc(5, 5, 5, Math.PI, 0, true); c.stroke(); }
  };

  class Pim {
    constructor(seed = 1) {
      this.c = { ...base }; this.t = { ...base }; this.seed = seed; this.time = seed * 3.7; this.turn = 1; this.phase = 0; this.wRun = 0; this.wSwim = 0;
      this.state = 'idle'; this.stT = 0; this.hem = { v: 0, s: 0 }; this.hemY = { v: 0, s: 0 }; this.bag = { v: 0, s: 0 }; this.cap = { v: 0, s: 0 }; this.hood = { v: 0, s: 0 }; this.umb = { v: 0, s: 0 }; this.sq = { v: 0, s: 0 }; this.uw = { v: 0, s: 0 };
      this.blink = 0; this.nextBlink = 1.5; this.swatT = 9; this.spin = 0; this.look = null; this.fid = 0; this.fidT = 4; this.fidKind = 0; this.stepSide = 0; this.onStep = null; this.vx = 0; this.vy = 0; this.breath = 0; this.mood = null; this.talkT = 0; this.wet = 0;
    }
    squash(v) { this.sq.s += v; } // + = squash flat, - = stretch
    swat() { this.swatT = 0; }
    update(dt, h) {
      if (dt <= 0) return; if (dt > 0.05) dt = 0.05; const T = this.t, C = this.c; this.time += dt; const t = this.time;
      let st = h.state || 'idle'; const vx = h.vx || 0, vy = h.vy || 0, face = h.face < 0 ? -1 : 1, av = Math.abs(vx), fwd = vx * face;
      if (st !== this.state) { if (st === 'swat') this.swatT = Math.min(this.swatT, 0.0); this.prev = this.state; this.state = st; this.stT = 0; this.fid = 0; this.fidT = 2.5 + K.hash(t) * 3; } this.stT += dt; const s = this.stT; this.swatT += dt;
      this.turn = clamp(this.turn + face * dt * 16, -1, 1); this.vx = vx; this.vy = vy;
      for (const k of names) T[k] = base[k];
      const wet = h.inWater || st === 'swim' || st === 'stroke', ground = h.onGround && !wet;
      const runW = (st === 'run' || (st === 'swat' && av > 60 && ground)) ? clamp(av / 90, 0, 1) : 0; this.wRun = damp(this.wRun, runW, runW > this.wRun ? 30 : 18, dt); this.wSwim = damp(this.wSwim, wet ? 1 : 0, 12, dt);
      this.breath += dt * (st === 'idle' ? 2.1 : 3.2); const br = Math.sin(this.breath);
      // where to look
      let lx = 0.35, ly = 0; if (this.look) { const dx = (this.look.x - h.x) * face, dy = this.look.y - (h.y - 60), l = Math.hypot(dx, dy) || 1; lx = (dx / l) * 0.95; ly = (dy / l) * 0.95; }
      T.gx = lx; T.gy = ly;
      switch (st) {
        case 'run': T.lean = 0.05 + 0.14 * clamp(fwd / 512, -0.4, 1); T.torso = 0.05; T.smile = 0.75; T.gx = 0.6; T.ur = -0.72; T.flare = 0.5; break;
        case 'skid': T.lean = -0.3; T.hip = 5; T.ax = 17; T.ar = -0.45; T.bx = 3; T.br = -0.3; T.nx = -20; T.ny = -38; T.fx = 22; T.fy = -38; T.brow = 0.3; T.mouth = 0.4; T.smile = -0.3; T.headR = 0.18; T.flare = 0.8; break;
        case 'jump': case 'bounce': { const up = clamp(-vy / 1100, 0, 1); T.sq = 1 + 0.1 * up; T.lean = 0.07 * clamp(fwd / 400, -1, 1); T.ax = -9; T.ay = -3 + 6 * up; T.ar = 0.7; T.bx = 8; T.by = -12; T.br = -0.15; T.nx = -18; T.ny = -40 - 8 * up; T.fx = 21; T.fy = -47 - 9 * up; T.gy = -0.5; T.gx = 0.5; T.smile = 1; T.mouth = 0.45; T.brow = -0.3; T.headR = -0.1; T.ur = -0.42; T.flare = -0.35;
          if (st === 'bounce') { T.nx = -23; T.ny = -58; T.fx = 25; T.fy = -60; T.mouth = 1; T.bx = 6; T.by = -4; T.br = 0.5; T.roll = 0; } break; }
        case 'fall': { const d = clamp(vy / 900, 0, 1); T.ax = -8 + Math.sin(t * 15) * 2 * d; T.ay = -6; T.ar = 0.35; T.bx = 10; T.by = -9; T.br = -0.35; T.nx = -21; T.ny = -45 - 9 * d + Math.sin(t * 19) * 3 * d; T.fx = 23; T.fy = -45 - 10 * d + Math.cos(t * 17) * 3 * d; T.gy = 0.75; T.smile = 0.2 - d; T.mouth = 0.25 + 0.5 * d; T.brow = -0.5 * d; T.headR = 0.08; T.flare = 1; T.ur = -0.4; T.sq = 1 + 0.04 * d; break; }
        case 'glide': { const w = K.noise(t * 1.3, this.seed), sw = clamp((fwd) / 450, -1, 1); T.lean = -0.1 * sw + Math.sin(t * 2.1) * 0.045; T.nx = -19; T.ny = -64; T.fx = 25; T.fy = -66; T.ux = 24; T.uy = -66; T.ur = -0.16 + 0.2 * sw + w * 0.05 + clamp((h.wx || 0) * face * 0.02, -0.3, 0.3); T.uo = 1; T.ax = -8 - 6 * sw + Math.sin(t * 2.6) * 3; T.ay = -2; T.ar = 0.35 + 0.2 * sw; T.bx = 6 - 6 * sw + Math.sin(t * 2.6 + 0.8) * 3; T.by = -6; T.br = 0.12; T.gy = 0.15; T.gx = 0.6; T.smile = 0.9; T.mouth = 0.1; T.headR = -0.07 + 0.06 * Math.sin(t * 2.1); T.flare = 0.7; break; }
        case 'land': T.hip = 7; T.sq = 0.9; T.ax = -12; T.bx = 12; T.nx = -23; T.ny = -30; T.fx = 25; T.fy = -30; T.headY = 3; T.gy = 0.2; T.smile = 0.6; break;
        case 'hurt': T.lean = -0.38; T.nx = -22; T.ny = -53; T.fx = 24; T.fy = -52; T.ax = -2; T.ay = -10; T.ar = 0.5; T.bx = 17; T.by = -11; T.br = -0.7; T.open = 0.02; T.brow = -1; T.mouth = 0.85; T.smile = -1; T.headR = -0.18; T.flare = 1; break;
        case 'dead': case 'blown': T.roll = this.stT * 9; T.lean = 0; T.nx = -22; T.ny = -58; T.fx = 24; T.fy = -52; T.ax = -14; T.ay = -10; T.ar = 0.7; T.bx = 16; T.by = -12; T.br = -0.6; T.open = 1; T.gx = Math.sin(t * 20); T.gy = Math.cos(t * 20); T.mouth = 1; T.smile = -0.4; T.uo = 0.6; T.ux = 20; T.uy = -56; T.ur = 0.7; T.flare = 1; break;
        case 'swim': case 'stroke': {
          const sp = clamp(Math.hypot(vx, vy) / 260, 0, 1), k = st === 'stroke' ? 1 : 0, ang = Math.atan2(vy, Math.max(30, fwd)); T.roll = sp > 0.12 ? lerp(0.12, clamp(ang + 1.32, 0.1, 2.75), clamp(sp * 1.4, 0, 1)) : 0.08 + Math.sin(t * 1.7) * 0.06;
          const kick = Math.sin(t * (6 + sp * 7)); T.ax = -7; T.ay = -3 + kick * 5; T.ar = 0.55 + kick * 0.3; T.bx = 5; T.by = -3 - kick * 5; T.br = 0.55 - kick * 0.3;
          if (sp > 0.12) { T.nx = lerp(-4, -15, k); T.ny = lerp(-66 - Math.sin(t * 5) * 6, -28, k); T.fx = lerp(10, 12, k); T.fy = lerp(-74 + Math.sin(t * 5) * 6, -30, k); T.ux = 1; T.uy = -14; T.ur = Math.PI + 0.1; T.uo = lerp(0.5 + Math.sin(t * 9) * 0.05, 0.16, k); T.spin = 9 + 16 * sp + 22 * k; }
          else { T.nx = -24 + Math.sin(t * 2.4) * 4; T.ny = -40 + Math.cos(t * 2.4) * 7; T.fx = 26 - Math.sin(t * 2.4) * 4; T.fy = -40 + Math.cos(t * 2.4) * 7; }
          T.headR = -clamp(T.roll, 0, 1.6) * 0.42; T.smile = 0.2; T.mouth = 0.3; T.gx = 0.5; T.blush = 0.9; T.flare = 0.4; if ((h.air ?? 1) < 0.25) { T.brow = -1; T.smile = -0.8; T.mouth = 0.7; T.blush = 1; } break; }
        case 'talk': T.mouth = 0.25 + 0.45 * Math.abs(Math.sin(t * 9) * Math.sin(t * 3.1)); T.smile = 0.6; T.nx = -13; T.fx = 21 + Math.sin(t * 3) * 3; T.fy = -37 + Math.cos(t * 3.7) * 4; T.headR = Math.sin(t * 2.3) * 0.07; T.hip = -br * 0.5; break;
        case 'give': T.nx = 24; T.ny = -47; T.fx = 27; T.fy = -45; T.gy = -0.7; T.gx = 0.7; T.headR = -0.2; T.ax = -5; T.ay = 0; T.sq = 1.03; T.smile = 0.7; break;
        case 'cheer': { T.brow = -0.45; const j = Math.abs(Math.sin(t * 6)); T.ny = -76; T.nx = -19; T.fx = 23; T.fy = -78; T.mouth = 1; T.smile = 1; T.hip = -9 * j; T.ay = T.by = -9 * j; T.headR = Math.sin(t * 6) * 0.1; break; }
        case 'sit': T.hip = 13; T.ax = 12; T.ar = -1.1; T.bx = 21; T.br = -1.1; T.ay = -2; T.by = -2; T.nx = 6; T.ny = -24; T.fx = 13; T.fy = -24; T.headR = 0.05; T.gy = 0.2; break;
        default: { // idle: breathing plus fidgets
          T.hip = -0.7 * br + 0.7; T.sq = 1 + 0.012 * br; T.ny = -23 - br; T.fy = -24 - br; T.headY = -0.8 * Math.sin(this.breath - 0.6);
          this.fidT -= dt; if (this.fidT <= 0 && !this.fid) { this.fid = 0.001; this.fidKind = this.wet > 0 ? 3 : Math.floor(K.hash(t * 3.3) * 3.99); }
          if (this.fid) { this.fid += dt; const f = this.fid, k = this.fidKind, len = [2.6, 3.2, 2.4, 1.1][k], w = K.smooth(f * 4) * K.smooth((len - f) * 4);
            if (k === 0) { const a = Math.sin(clamp((f - 0.2) / 2.1, 0, 1) * TAU); T.gx = lerp(T.gx, a, w); T.headR = -0.05 * a * w; T.headX = 2 * a * w; } // look around
            else if (k === 1) { T.nx = lerp(T.nx, 14, w); T.ny = lerp(T.ny, -38, w); T.fx = lerp(T.fx, 18, w); T.fy = lerp(T.fy, -37, w); T.gx = lerp(T.gx, 0.6, w); T.gy = lerp(T.gy, 0.8, w); T.headR = 0.16 * w; T.smile = 1; this.letterOut = w; } // check the letter
            else if (k === 2) { T.gy = lerp(T.gy, -0.9, w); T.headR = -0.18 * w; T.fx = lerp(T.fx, 17, w); T.fy = lerp(T.fy, -74, w); T.brow = -0.3 * w; T.mouth = 0.25 * w; } // peer at the sky, hand on the cap
            else { T.headR = Math.sin(f * 46) * 0.16 * w; T.open = 1 - w; T.sq = 1 - 0.05 * w; this.hem.s += Math.sin(f * 46) * 60 * w * dt * 10; this.wet = Math.max(0, this.wet - dt); } // shake off the rain
            if (f > len) { this.fid = 0; this.fidT = 2.5 + K.hash(t * 1.7) * 4; }
          }
        }
      }
      if (st !== 'idle' || !this.fid || this.fidKind !== 1) this.letterOut = (this.letterOut || 0) * Math.exp(-10 * dt);
      if (wet) this.wet = 1.2;
      // hold on to whatever while standing at an edge or being hurt: mood override (cards, portraits)
      if (this.mood) { const m = this.mood; if (m.smile !== undefined) T.smile = m.smile; if (m.mouth !== undefined) T.mouth = m.mouth; if (m.brow !== undefined) T.brow = m.brow; if (m.gx !== undefined) T.gx = m.gx; if (m.gy !== undefined) T.gy = m.gy; if (m.open !== undefined) T.open = m.open; if (m.headR !== undefined) T.headR += m.headR; if (m.uo !== undefined) { T.uo = m.uo; T.ux = 13; T.uy = -36; T.ur = m.ur ?? 0.06; T.nx = 12; T.ny = -40; T.fx = 16; T.fy = -44; } }
      // the umbrella swing
      const sw = this.swatT; if (sw < 0.34) { const k = K.outCubic(sw / 0.13), rec = K.smooth((sw - 0.2) / 0.14); T.ur = lerp(-2.0, 1.95, k); T.ux = lerp(-2, 17, k); T.uy = lerp(-47, -31, k); T.nx = T.ux; T.ny = T.uy; T.fx = lerp(6, 19, k); T.fy = lerp(-44, -30, k); T.uo = 0.05; T.lean += lerp(-0.16, 0.2, k) * (1 - rec); T.torso += 0.08 * k; T.brow = 0.8; T.mouth = 0.5; T.smile = 0.5; T.gx = 0.9; }
      for (const k of names) { let r = F[k]; if (sw < 0.34 && (k[0] === 'u' || k === 'nx' || k === 'ny')) r = 60; C[k] = damp(C[k], T[k], r, dt); }
      if (sw < 0.02) { C.ur = -2.0; C.ux = -2; C.uy = -47; }
      if (st === 'dead' || st === 'blown') C.roll = T.roll; else if (C.roll > Math.PI && !wet) C.roll %= TAU;
      if (h.umb !== undefined && st === 'glide') C.uo = damp(C.uo, Math.max(T.uo, h.umb), 20, dt);
      this.spin += C.spin * dt + (st === 'glide' ? (0.5 + 0.0016 * vx * face) * dt : 0);
      // run cycle: phase follows the distance covered, so a planted foot stays where it is
      const u = clamp(av / 512, 0, 1), step = lerp(30, 78, u), stance = Math.min(step * 0.92, lerp(28, 40, u)), pp = this.phase; this.phase = (this.phase + (fwd * dt) / (2 * step) + 1) % 1; this.stepLen = step; this.stance = stance;
      if (this.wRun > 0.5) for (const o of [0, 0.5]) { const a = (pp + o) % 1, b = (this.phase + o) % 1; if (b < a - 0.5 && this.onStep) this.onStep(o ? 1 : 0, u); }
      // springs
      const ax = clamp(-fwd * 0.019, -11, 11), ay = clamp(-vy * 0.018, -14, 16);
      K.spring(this.hem, ax + Math.sin(this.phase * TAU * 2) * 2.2 * this.wRun, 260, 17, dt); K.spring(this.hemY, ay, 240, 15, dt); K.spring(this.bag, clamp(-fwd * 0.0011 + vy * 0.0002, -0.7, 0.7) + Math.sin(this.phase * TAU * 2) * 0.12 * this.wRun, 130, 8, dt);
      K.spring(this.cap, clamp(vy * 0.012, -1, 9), 340, 20, dt); K.spring(this.hood, clamp(fwd * 0.022 + vy * 0.012, -9, 16), 170, 11, dt); K.spring(this.umb, clamp(-fwd * 0.0004 - vy * 0.00022, -0.35, 0.35) + Math.cos(this.phase * TAU * 2) * 0.05 * this.wRun, 170, 9, dt); K.spring(this.sq, 0, 420, 19, dt); K.spring(this.uw, clamp(fwd * 0.0006, -0.4, 0.4), 90, 5, dt);
      this.nextBlink -= dt; if (this.nextBlink < 0) { this.blink = 0.16; this.nextBlink = K.hash(t) < 0.18 ? 0.24 : 1.4 + K.hash(t * 2.1) * 3.4; } if (this.blink > 0) this.blink -= dt;
    }

    draw(c, x, y) {
      const C = this.c, sgn = this.turn < 0 ? -1 : 1, tw = Math.abs(this.turn), ft = tw * 0.9 + 0.1; // ft: how far the face is turned to the side
      c.save(); c.translate(x, y); c.scale(sgn, 1);
      const sq = clamp(C.sq - this.sq.v, 0.6, 1.4); c.scale(1 / Math.sqrt(sq), sq);
      if (Math.abs(C.roll) > 0.002) { c.translate(0, -42); c.rotate(C.roll); c.translate(0, 42); }
      // feet
      const runP = this.wRun, foot = (o, fx, fy, fr, out) => {
        if (runP > 0.01) { const p = (this.phase + o) % 1, sf = this.stance / (2 * this.stepLen); let rx, ry, rr; const hs = this.stance / 2;
          if (p < sf) { rx = hs - (p / sf) * this.stance; ry = 0; rr = p < sf * 0.25 ? -0.3 * (1 - p / (sf * 0.25)) : p > sf * 0.65 ? ((p / sf - 0.65) / 0.35) * 0.5 : 0; }
          else { const q = (p - sf) / (1 - sf), lift = Math.sin(q * Math.PI); rx = -hs + (q * q * (3 - 2 * q)) * this.stance - Math.sin(q * TAU) * 7; ry = -lift * lerp(8, 21, this.stepLen / 78) * (1 - 0.25 * q); rr = lerp(0.95, -0.35, K.smooth(q * 1.15)); }
          fx = lerp(fx, rx, runP); fy = lerp(fy, ry, runP); fr = lerp(fr, rr, runP); }
        out[0] = fx; out[1] = fy; out[2] = fr; };
      const A = this.fa || (this.fa = [0, 0, 0]), B = this.fb || (this.fb = [0, 0, 0]); foot(0, C.ax, C.ay, C.ar, A); foot(0.5, C.bx, C.by, C.br, B);
      const bob = runP * (-3.5 + Math.abs(Math.sin((this.phase + 0.09) * TAU)) * -5 + 4), hipY = C.hip + bob;
      c.save(); // the feet stay on the ground while the body leans: rotate only the body
      const lean = C.lean; const hipX = Math.sin(lean) * 14;
      this.boot(c, hipX + 5, -20 + hipY, B, 0.86);
      const body = () => { c.translate(0, hipY); c.rotate(lean); };
      // umbrella behind the body
      const uAng = C.ur + this.umb.v * (1 - clamp(C.uo * 1.2, 0, 1)) + this.uw.v * C.uo, front = C.uo > 0.3 && C.spin < 2 || this.swatT < 0.3 || Math.abs(C.ur) > 1.2 && this.swatT < 0.5;
      const umbrella = () => { c.save(); c.translate(C.ux, C.uy); c.rotate(uAng); LS.drawUmbrella(c, C.uo, this.spin, this.uw.v * 2); c.restore(); };
      c.save(); body(); if (!front) umbrella(); c.restore();
      c.save(); body(); const runArm = Math.sin(this.phase * TAU) * runP * (this.swatT < 0.3 ? 0 : 1); this.arm(c, 8, -43, C.fx + runArm * 13 - 2 * runP, C.fy - runP * 4 - Math.abs(runArm) * 3, 0.9); c.restore();
      this.boot(c, hipX - 4, -20 + hipY, A, 1);
      body(); c.rotate(C.torso);
      if (front) umbrella();
      const nux = C.nx - runArm * 13, nuy = C.ny - runP * 3 - Math.abs(runArm) * 3, up = nuy < -54;
      this.coat(c, C, ft); if (up) this.arm(c, -7, -44, nux, nuy, 1); this.head(c, C, ft);
      const shake = this.letterOut || 0; if (shake > 0.05) { c.save(); c.translate(C.nx + 6, C.ny - 8); c.rotate(-0.15); c.scale(shake, shake); LS.drawLetter(c, 1); c.restore(); }
      if (this.giveLetter) { c.save(); c.translate(C.fx + 5, C.fy - 11); c.rotate(0.12 + Math.sin(this.time * 2) * 0.04); LS.drawLetter(c, 1.25); c.restore(); }
      if (!up) this.arm(c, -5, -43, nux, nuy, 1);
      c.restore();
      // the swing: a smear of colour along the arc
      const s = this.swatT; if (s < 0.2) { const k = K.outCubic(s / 0.13), a1 = lerp(-2.0, 1.95, k) - Math.PI / 2, a0 = Math.max(-2.0 - Math.PI / 2, a1 - 2.1 * (1 - s / 0.24)), al = 1 - s / 0.2, cx = 8, cy = -38; const g = (r0, r1, col) => { c.fillStyle = col; c.beginPath(); c.arc(cx, cy, r1, a0, a1); c.arc(cx + 5, cy + 2, r0, a1, a0, true); c.closePath(); c.fill(); }; c.globalAlpha *= al; g(58, 101, 'rgba(255,240,210,.55)'); g(74, 99, 'rgba(226,48,66,.75)'); g(90, 100, 'rgba(255,250,235,.9)'); }
      c.restore();
    }
    boot(c, hx, hy, f, sh) {
      const fx = f[0], fy = f[1], ax = fx - 1, ay = fy - 9, mx = (hx + ax) / 2 + 4, my = (hy + ay) / 2; K.curve(c, hx, hy, mx, my, ax, ay, 10); K.curve(c, hx, hy, mx, my, ax, ay, 6, sh < 1 ? '#3a4a66' : '#4a5d7e');
      c.save(); c.translate(ax, ay); c.rotate(f[2]); const p = this.bootP || (this.bootP = (() => { const b = new Path2D(); b.moveTo(-6, -7); b.lineTo(5.5, -7); b.quadraticCurveTo(5.5, 0, 8, 1); b.quadraticCurveTo(14.5, 2.5, 13.5, 8.5); b.quadraticCurveTo(13, 9.4, 11, 9.4); b.lineTo(-5.5, 9.4); b.quadraticCurveTo(-8, 8.5, -7.2, 4); b.closePath(); return b; })());
      K.paint(c, p, sh < 1 ? COL.bootD : COL.boot, 2.6, 0.3, 0.4, 3, 3); K.line(c, -5, -4.6, 4.6, -4.6, 2.6, COL.cream); K.line(c, -5.5, 8.3, 11.5, 8.3, 1.8, 'rgba(30,20,40,.55)'); K.oval(c, 9, 3.6, 2.2, 1, 'rgba(255,255,255,.55)', 0.3); c.restore();
    }
    arm(c, sx, sy, hx, hy, sh) {
      const dx = hx - sx, dy = hy - sy, d = Math.hypot(dx, dy) || 1, bend = Math.max(0, 25 - d) * 0.55 + 2, mx = (sx + hx) / 2 - (dy / d) * bend * -0.7 - 1, my = (sy + hy) / 2 + (dx / d) * bend * 0.4 + 1.5, a = Math.atan2(hy - my, hx - mx), px = Math.cos(a), py = Math.sin(a), nx = -py, ny = px;
      K.dot(c, hx + px * 2.5, hy + py * 2.5, 6.2, K.INK); K.dot(c, hx + px * 2.5, hy + py * 2.5, 4.6, sh < 1 ? COL.skinD : COL.skin);
      // sleeve: widens to an oversized cuff
      const w0 = 5.5, w1 = 7.8, p = new K.Shape(), ex = hx - px * 1.5, ey = hy - py * 1.5; p.moveTo(sx - 4, sy - 4); p.quadraticCurveTo(mx - nx * 7, my - ny * 7, ex - nx * w1, ey - ny * w1); p.lineTo(ex + nx * w1, ey + ny * w1); p.quadraticCurveTo(mx + nx * 6, my + ny * 6, sx + 4, sy + 5); p.quadraticCurveTo(sx - w0 * 1.3, sy + 3, sx - 4, sy - 4); p.closePath();
      K.paint(c, p, sh < 1 ? COL.coatD : COL.coat, 2.7, 0.24, 0.35, 3, 4); K.line(c, ex - nx * (w1 - 1), ey - ny * (w1 - 1), ex + nx * (w1 - 1), ey + ny * (w1 - 1), 3, COL.lining);
    }
    coat(c, C, ft) {
      const hx = this.hem.v, hy = this.hemY.v, fl = C.flare * 2.5, w = Math.sin(this.time * 9) * clamp(Math.abs(hx) * 0.12 + Math.abs(hy) * 0.1, 0, 2.2);
      // hood hanging on the back
      const hd = this.hood.v; const hp = K.blob([-3, -51, -15 - hd * 0.5, -51 - hd * 0.35, -23 - hd * 0.7, -42 - hd * 0.55, -17 - hd * 0.35, -33 - hd * 0.1, -5, -35, 4, -43]); K.paint(c, hp, COL.coatD, 2.8, 0.25, 0.3, 4, 5); K.curve(c, -6, -48, -15 - hd * 0.5, -47 - hd * 0.3, -16 - hd * 0.5, -40 - hd * 0.3, 2, 'rgba(120,50,30,.45)');
      const L = -22 + hx - fl, R = 20 + hx * 0.55 + fl, by = -11 + hy * 0.35; const p = new K.Shape();
      p.moveTo(-9, -48); p.quadraticCurveTo(-16, -44, -17, -34); p.quadraticCurveTo(-19 + hx * 0.4, -22 + hy * 0.4, L, by + hy * 0.5 + w);
      p.quadraticCurveTo(L + 9, by + 5 + hy * 0.3 - w, -4 + hx * 0.8, by + 1 + hy * 0.3 + w); p.quadraticCurveTo(7 + hx * 0.7, by + 5 + hy * 0.2 + w, R, by + hy * 0.25 - w);
      p.quadraticCurveTo(18 + hx * 0.2, -26, 16, -36); p.quadraticCurveTo(15, -46, 9, -49); p.closePath();
      K.paint(c, p, COL.coat, 3.2, 0.24, 0.45, 7, 6);
      c.save(); K.clip(c, p); // stripe, placket, pocket, folds
      c.strokeStyle = COL.lining; c.lineWidth = 4; c.beginPath(); c.moveTo(L - 4, by - 7 + hy * 0.5); c.quadraticCurveTo(L + 9, by - 2 + hy * 0.3, -4 + hx * 0.8, by - 6 + hy * 0.3); c.quadraticCurveTo(7 + hx * 0.7, by - 2 + hy * 0.2, R + 4, by - 7 + hy * 0.25); c.stroke();
      K.curve(c, 7 * ft + 1, -48, 9 * ft + 2, -30, 6 + hx * 0.6 + 3 * ft, by + 3, 1.8, 'rgba(150,75,20,.75)'); K.curve(c, -13, -36, -13 + hx * 0.4, -24, L + 6, by, 1.6, 'rgba(170,90,20,.5)'); K.curve(c, 13, -34, 14, -26, R - 5, by - 6, 1.4, 'rgba(170,90,20,.4)');
      c.restore();
      for (const yy of [-39, -28]) { K.dot(c, 10.5 * ft + (yy + 39) * 0.06 + hx * 0.1, yy, 2.6, K.INK); K.dot(c, 10.2 * ft + (yy + 39) * 0.06 + hx * 0.1, yy - 0.3, 1.7, COL.brass); }
      // strap and bag
      K.curve(c, 9, -46, 0, -36, -12, -26, 5); K.curve(c, 9, -46, 0, -36, -12, -26, 2.8, COL.bag);
      c.save(); c.translate(-12, -28); c.rotate(this.bag.v + 0.08); c.save(); c.translate(-1, -4); c.rotate(-0.2); LS.drawLetter(c, 0.72); c.restore();
      const b = this.bagP || (this.bagP = (() => { const q = new Path2D(); q.roundRect(-10.5, -2, 20, 16.5, [3, 3, 6, 6]); return q; })()); K.paint(c, b, COL.bag, 2.8, 0.3, 0.35, 4, 4);
      const f = this.flapP || (this.flapP = (() => { const q = new Path2D(); q.moveTo(-11.5, -3); q.lineTo(10.5, -3); q.quadraticCurveTo(10.5, 6, 0, 7.5); q.quadraticCurveTo(-11.5, 6, -11.5, -3); q.closePath(); return q; })()); K.paint(c, f, '#b9764a', 2, 0.2, 0.4, 3, 3); K.dot(c, -0.5, 6, 2.9, K.INK); K.dot(c, -0.5, 6, 2, COL.brass); c.restore();
      // collar
      const cp = K.blob([-10, -50, 0, -53, 12, -50, 13, -44, 3, -41, -9, -44]); K.paint(c, cp, COL.lining, 2.3, 0.22, 0.3, 3, 3);
    }
    head(c, C, ft) {
      const sx = ft * 4; c.save(); c.translate(1.5 + C.headX, -63 + C.headY); c.rotate(C.headR);
      const flop = this.hood.v * 0.25, cap = Math.max(-1.5, this.cap.v);
      // hair behind
      const hb = K.blob([-14, -15, -23 - flop * 0.3, -6, -24 - flop, 5 - flop * 0.4, -20 - flop * 0.8, 14 - flop * 0.4, -12, 15, -4, 8, 6, -14]); K.paint(c, hb, COL.hair, 2.8, 0.2, 0.18, 4, 4);
      const face = this.faceP || (this.faceP = (() => { const p = new Path2D(); p.moveTo(-19, -4); p.bezierCurveTo(-19, -24, 20, -24, 20.5, -3); p.bezierCurveTo(21.5, 11, 14, 19.5, 1.5, 19.5); p.bezierCurveTo(-11, 19.5, -19, 10, -19, -4); p.closePath(); return p; })());
      K.paint(c, face, COL.skin, 3, 0.2, 0.35, 5, 5);
      c.save(); K.clip(c, face); K.oval(c, 15.5 * ft, 9, 6, 4.2, `rgba(233,92,82,${0.35 + 0.25 * C.blush})`); K.oval(c, -8.5 + sx * 1.1, 9.6, 5.5, 4, `rgba(233,92,82,${0.35 + 0.25 * C.blush})`); K.oval(c, 2, -14, 24, 8, 'rgba(110,40,70,.24)'); c.restore();
      // ear
      const e = K.ovalP(-15.5 + (1 - ft) * -3, 4, 4.4, 5.4, -0.2); K.paint(c, e, COL.skin, 2.2, 0.18, 0.25, 2, 2, 0.5); K.curve(c, -17, 2, -13.5, 3, -15, 6.5, 1.2, 'rgba(160,70,60,.7)');
      // eyes, brows
      const bl = this.blink > 0 ? 1 - Math.sin((this.blink / 0.16) * Math.PI) : 1, op = clamp(C.open * bl, 0, 1), happy = C.smile > 0.95 && C.mouth > 0.8 ? 0.85 : 1; const ex1 = -3.5 + sx * 0.9, ex2 = 9.3 + sx * 0.95, ry = 7.6 * happy;
      K.eye(c, ex1, 0.8, 6.1, ry, op, C.gx, C.gy); K.eye(c, ex2, 0.8, 5.3, ry, op, C.gx, C.gy);
      const bw = C.brow, by = -9.4 + (bw < 0 ? 1.2 * bw : 1.4 * bw) - (C.mouth > 0.7 ? 1.4 : 0); K.brush(c, [ex1 - 5, by - bw * 1.6 + 0.8, ex1, by - 1.6, ex1 + 5, by + bw * 2.3 + 0.4], 3.4, '#43203a'); K.brush(c, [ex2 - 4, by + bw * 2.3 + 0.4, ex2 + 0.5, by - 1.6, ex2 + 5, by - bw * 1.6 + 0.8], 3.2, '#43203a');
      // nose, freckles, mouth
      K.oval(c, 7.4 + sx * 0.75, 7.1, 2.9, 2.2, '#dd7f63', -0.2); K.oval(c, 6.8 + sx * 0.75, 6.4, 1, 0.7, 'rgba(255,235,215,.8)');
      c.fillStyle = 'rgba(178,88,62,.75)'; for (const [fx, fy] of [[-6, 7.4], [-3.4, 8.7], [-7.6, 9.8]]) { c.beginPath(); c.arc(fx + sx, fy, 0.75, 0, TAU); c.fill(); }
      const mx = 5 + sx * 0.75, my = 12.2, mo = C.mouth, sm = C.smile;
      if (mo > 0.13) { const w = 3.2 + 2.6 * Math.max(0, sm) + mo * 1.4, hgt = 1.6 + mo * 5.2, p = new K.Shape(); p.moveTo(mx - w, my - sm * 1.3); p.quadraticCurveTo(mx, my - 1.2 - (sm < 0 ? -sm * 2.6 : 0), mx + w, my - sm * 1.5); p.quadraticCurveTo(mx + w * 0.75, my + hgt, mx, my + hgt); p.quadraticCurveTo(mx - w * 0.75, my + hgt, mx - w, my - sm * 1.3); p.closePath(); c.fillStyle = '#6d1f38'; K.fill(c, p); c.save(); K.clip(c, p); K.oval(c, mx, my + hgt, w * 0.8, hgt * 0.45, '#ee7a72'); c.restore(); c.strokeStyle = K.INK; c.lineWidth = 1.6; K.stroke(c, p); }
      else K.brush(c, [mx - 4.6, my - sm * 1.6 + 0.4, mx - 1.6, my + sm * 1.5, mx + 1.6, my + sm * 1.5, mx + 4.8, my - sm * 1.9 + 0.2], 2.3);
      // fringe
      const fr = new K.Shape(); fr.moveTo(-20, 1); fr.quadraticCurveTo(-21, -13, -10, -17); fr.quadraticCurveTo(8, -22, 21, -11); fr.quadraticCurveTo(18, -11, 14 + sx * 0.4, -12); fr.quadraticCurveTo(11, -9.4, 5 + sx * 0.4, -10.4); fr.quadraticCurveTo(3, -12, 1, -12.4); fr.quadraticCurveTo(-2, -8.6, -8, -9); fr.quadraticCurveTo(-12, -4, -13.5, 0); fr.quadraticCurveTo(-15.5, 7 + flop * 0.3, -19 - flop * 0.4, 8); fr.quadraticCurveTo(-20.5, 5, -20, 1); fr.closePath(); K.paint(c, fr, COL.hair, 2.3, 0.18, 0.2, 3, 3); K.curve(c, -14, -11, -5, -14, 3, -12.5, 1.5, 'rgba(255,190,170,.35)');
      // the cap, one size too big
      c.save(); c.translate(-1, -13.5 - cap); c.rotate(-0.1 - cap * 0.012 + C.headR * 0.2);
      const cr = this.crownP || (this.crownP = (() => { const p = new Path2D(); p.moveTo(-19, 2); p.bezierCurveTo(-24, -7, -21, -17, -9, -18.5); p.bezierCurveTo(3, -21, 20, -19, 22, -9); p.bezierCurveTo(23, -4, 20, 0, 18, 1.5); p.quadraticCurveTo(0, -4, -19, 2); p.closePath(); return p; })()); K.paint(c, cr, COL.cap, 3, 0.3, 0.32, 5, 5);
      const bd = this.bandP || (this.bandP = (() => { const p = new Path2D(); p.moveTo(-19.5, 2.4); p.quadraticCurveTo(0, -5.4, 19, 1.4); p.lineTo(19, -4.2); p.quadraticCurveTo(0, -11, -20.2, -3.4); p.closePath(); return p; })()); K.paint(c, bd, COL.capD, 1.8, 0.15, 0.2, 2, 2, 0.6); K.curve(c, -19.5, -1, 0, -8.2, 18.6, -2, 1.3, COL.brass);
      const br = this.brimP || (this.brimP = (() => { const p = new Path2D(); p.moveTo(1, -2.2); p.quadraticCurveTo(14, -3, 21, 0); p.quadraticCurveTo(31, 3.5, 31, 7); p.quadraticCurveTo(22, 5, 12, 4.4); p.quadraticCurveTo(4, 4, 1, -2.2); p.closePath(); return p; })()); K.paint(c, br, '#1d3049', 2.6, 0.2, 0.5, 2, 3, 0.7);
      K.dot(c, 9.5, -8.6, 5, K.INK); K.dot(c, 9.2, -9, 3.8, COL.brass); c.fillStyle = '#b2772a'; c.fillRect(6.9, -10.4, 4.7, 3.1); K.brush(c, [6.9, -10.2, 9.2, -8.4, 11.6, -10.2], 1.1, '#fff2c0'); K.oval(c, -8, -14.4, 5.4, 1.7, 'rgba(255,255,255,.22)', -0.25); c.restore();
      c.restore();
    }
  }
  LS.Pim = Pim;
  // the letter: cream envelope, wax seal; s = 1 is about 17 px wide
  LS.drawLetter = (c, s = 1, open = 0) => {
    c.save(); c.scale(s, s); c.fillStyle = K.INK; c.beginPath(); c.roundRect(-10.4, -7.6, 21.2, 15.6, 1.8); c.fill(); c.fillStyle = COL.letter; c.fillRect(-8.8, -6.2, 17.6, 12.2); c.fillStyle = 'rgba(190,140,110,.28)'; c.beginPath(); c.moveTo(-8.8, 6); c.lineTo(8.8, 6); c.lineTo(8.8, -6.2); c.lineTo(5, -1); c.closePath(); c.fill();
    K.line(c, -8, -5.6, 0, 1, 1.1, '#b98d72'); K.line(c, 8, -5.6, 0, 1, 1.1, '#b98d72'); K.dot(c, 0, 1, 2.9, COL.wax); K.dot(c, -0.8, 0.2, 0.9, 'rgba(255,220,210,.8)'); c.restore();
  };
})(typeof window !== 'undefined' ? window : globalThis);
