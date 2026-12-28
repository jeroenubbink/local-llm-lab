/* MOTHWANE: the simulation. Pure logic: no DOM, no audio, runs in node. See DESIGN.md "Architecture" for the contract.
   Units: tiles and seconds. The centre of cell (c,r) is x=c, y=r. Directions: 0 right, 1 down, 2 left, 3 up (opposite = d ^ 2). */
(function (root) {
  'use strict';
  const MW = (root.MW = root.MW || {});
  const DT = 1 / 120, DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ------------------------------------------------------------------ tuning (bot results: PROGRESS.md) */
  const T = (MW.Tuning = {
    catchR: 0.55, touchR: 0.85, // Gloam touches Luna; Luna touches a fleeing wisp (generous)
    cutBefore: 0.4, cutAfter: 0.5, // turn window around a junction centre, in tiles: early turns cut the corner, late turns still count
    flitTime: 0.55, flitMul: 2, flitDew: 40, flitMax: 2,
    tunnelMul: 0.55, cornerMul: 0.85, cornerTime: 0.15, fleeMul: 0.62, frostMul: 0.45, eyesSpeed: 13,
    readyTime: 1.5, dyingTime: 1.2, giftTime: 10, veilTime: 6, frostTime: 6, bloomWarn: 2,
    mercySpeed: 0.03, mercyWit: 0.06, mercyMax: 3, // after every death in a garden the Gloams are quietly a little slower and less sharp
    lifeFirst: 10000, lifeEvery: 30000,
    // luna, gloam: tiles/s. bloom: s. wit: chance that a Gloam takes the best way at a junction. nose: 0 judges distance as the crow flies, 1 knows the paths. release: s after "go" per Gloam ('50%' = after that share of the dew)
    gardens: [
      { luna: 6.4, gloam: 5.0, bloom: 8.5, wit: 0.7, nose: 0.3, phases: [[9, 12], [8, 15], [7, 18], [6, 20]], release: [0.5, 6, 14, '50%'] },
      { luna: 6.6, gloam: 5.05, bloom: 8.4, wit: 0.74, nose: 0.35, phases: [[10, 11], [9, 14], [8, 16], [7, 18]], release: [0.5, 8, 17, '50%'] },
      { luna: 6.7, gloam: 5.2, bloom: 8.0, wit: 0.8, nose: 0.3, phases: [[9, 13], [8, 16], [7, 18], [6, 20]], release: [0.5, 7, 15, 32] },
      { luna: 6.8, gloam: 5.8, bloom: 7.0, wit: 0.84, nose: 0.35, phases: [[6.5, 21], [6, 23], [5, 25], [4, 27]], release: [0.5, 4, 10, 20] },
      { luna: 6.9, gloam: 6.1, bloom: 6.0, wit: 0.88, nose: 0.45, phases: [[5.5, 24], [5, 27], [4, 30], [4, 32]], release: [0.5, 4, 8, 18] },
      { luna: 7.0, gloam: 6.2, bloom: 5.8, wit: 0.87, nose: 0.48, phases: [[5, 26], [4, 30], [3, 36], [3, 36]], release: [0.5, 4, 8, 14] },
    ],
  });
  const IDS = ['bramble', 'hush', 'loom', 'fidget'];

  /* ------------------------------------------------------------------ maze compilation (cached per garden) */
  const cache = new Map();
  function compile(src) {
    if (cache.has(src)) return cache.get(src);
    const rows = src.rows, h = rows.length, w = rows[0].length, n = w * h;
    const wall = new Uint8Array(n), dew = new Uint8Array(n), nest = [], cells = []; let start = null, giftSpot = null, total = 0;
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const ch = rows[r][c] ?? 'x', i = r * w + c;
      if (ch === '#' || ch === 'x' || ch === 'H') { wall[i] = 1; if (ch === 'H') nest.push({ x: c, y: r }); continue; }
      cells.push(i);
      if (ch === '.') { dew[i] = 1; total++; } else if (ch === 'o') { dew[i] = 2; total++; }
      if (ch === 'P') start = { x: c, y: r }; if (ch === 'G') giftSpot = { x: c, y: r };
    }
    const nb = (i, d) => { const r = (i / w) | 0, c = i - r * w, rr = r + DY[d]; if (rr < 0 || rr >= h) return -1; const cc = (c + DX[d] + w) % w, j = rr * w + cc; return wall[j] ? -1 : j; };
    const next = new Int16Array(n * 4).fill(-1), deg = new Uint8Array(n);
    for (const i of cells) for (let d = 0; d < 4; d++) { const j = nb(i, d); next[i * 4 + d] = j; if (j >= 0) deg[i]++; }
    // all-pairs path distances
    const slot = new Int16Array(n).fill(-1); cells.forEach((i, k) => (slot[i] = k));
    const N = cells.length, dist = new Uint8Array(N * N).fill(255), q = new Int16Array(N);
    for (let s = 0; s < N; s++) {
      let a = 0, b = 0; q[b++] = cells[s]; dist[s * N + s] = 0;
      while (a < b) { const i = q[a++], di = dist[s * N + slot[i]]; for (let d = 0; d < 4; d++) { const j = next[i * 4 + d]; if (j >= 0 && dist[s * N + slot[j]] === 255) { dist[s * N + slot[j]] = di + 1; q[b++] = j; } } }
    }
    // nest: the H cell that touches floor is the door way; the floor cell outside is where they come out
    let door = null, gate = null;
    for (const c of nest) for (let d = 3; d >= 0 && !door; d--) { const rr = c.y + DY[d], cc = c.x + DX[d]; if (rr >= 0 && rr < h && !wall[rr * w + cc]) { door = { x: cc, y: rr }; gate = { x: c.x, y: c.y, dir: d }; } }
    const cy = Math.max(...nest.map((c) => c.y)), inner = nest.filter((c) => c.y === cy), cx = inner.reduce((s, c) => s + c.x, 0) / inner.length; // the room itself, without the shaft to the door
    // tunnel cells: rows open on both edges; slow zone = the arms up to the first junction
    const tunnel = new Uint8Array(n);
    for (let r = 0; r < h; r++) if (!wall[r * w] && !wall[r * w + w - 1]) for (const s of [0, w - 1]) { let i = r * w + s, k = 0; const dir = s ? 2 : 0; while (i >= 0 && deg[i] === 2 && k++ < 6) { tunnel[i] = 1; i = next[i * 4 + dir]; } }
    const near = (x, y) => { let best = cells[0], bd = 1e9; for (const i of cells) { if (tunnel[i]) continue; const r = (i / w) | 0, c = i - r * w, d = (c - x) ** 2 + (r - y) ** 2; if (d < bd) { bd = d; best = i; } } return { x: best % w, y: (best / w) | 0 }; };
    const m = { w, h, rows, wall, dew, total, cells, next, deg, slot, dist, N, start: start ?? near(w / 2, h - 2), giftSpot, nest: { x: cx, y: cy, door, gate, cells: nest },
      tunnel, corners: { bramble: near(w - 1, 0), hush: near(0, 0), loom: near(w - 1, h - 1), fidget: near(0, h - 1) } };
    m.giftSpot = giftSpot ?? near(m.start.x, m.start.y - 4); cache.set(src, m); return m;
  }

  /* ------------------------------------------------------------------ the sim */
  function create(opt = {}) {
    const o = { garden: 0, loop: 0, gentle: false, seed: 1, score: 0, lives: undefined, ...opt };
    const src = MW.Mazes[o.garden], m = compile(src), cfg = tuned(o), w = m.w, h = m.h;
    let seed = (o.seed * 2654435761 + o.garden * 977 + o.loop * 131) >>> 0 || 1;
    const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const S = {
      garden: o.garden, loop: o.loop, gentle: o.gentle, cfg, m,
      maze: { w, h, rows: src.rows, theme: src.theme, id: src.id, name: src.name },
      dew: m.dew.slice(), dewLeft: m.total, dewTotal: m.total,
      player: null, gloams: [], gift: null, nest: m.nest, start: m.start, phase: 'ready', phaseT: 0, time: 0, mode: 'wander',
      score: o.score, lives: o.lives ?? (o.gentle ? 5 : 3), chain: 0, danger: 0, events: [], deaths: 0, stats: { unravelled: 0, flits: 0, near: 0, gifts: 0 },
    };
    const W = (c, r) => r < 0 || r >= h || m.wall[r * w + ((c % w) + w) % w] === 1;
    S.wall = W;
    S.dist = (x1, y1, x2, y2) => { const a = m.slot[cellI(x1, y1)], b = m.slot[cellI(x2, y2)]; return a < 0 || b < 0 ? 255 : m.dist[a * m.N + b]; };
    const cellI = (x, y) => clamp(Math.round(y), 0, h - 1) * w + ((Math.round(x) % w) + w) % w;
    const emit = (t, d) => S.events.push(d ? { t, ...d } : { t });
    let phaseI = 0, modeT = 0, trail = [], trailT = 0, playT = 0, nextLife = o.score < T.lifeFirst ? T.lifeFirst : T.lifeFirst + T.lifeEvery * (Math.floor((o.score - T.lifeFirst) / T.lifeEvery) + 1);
    let giftsLeft = 2, frostT = 0, lastIn = -1, loomT = 0, loomTarget = null;

    function place() { // everybody to their starting places (start of the garden, or after a death)
      const p0 = S.player;
      const d0 = m.next[cellI(m.start.x, m.start.y) * 4 + 2] >= 0 ? 2 : [0, 1, 3].find((d) => m.next[cellI(m.start.x, m.start.y) * 4 + d] >= 0);
      S.player = { x: m.start.x, y: m.start.y, px: m.start.x, py: m.start.y, dir: d0, wish: d0, moving: false, speed: cfg.luna, flitT: 0, flitCharges: Math.max(1, p0?.flitCharges ?? 1), flitMeter: p0?.flitMeter ?? 0, bloomT: 0, bloomDur: cfg.bloom, veilT: 0, alive: true, safeT: 0 };
      S.gloams = IDS.map((id, i) => {
        const g = { id, i, x: 0, y: 0, px: 0, py: 0, dir: i % 2 ? 0 : 2, nextDir: i % 2 ? 0 : 2, nextAt: null, nextIn: 99, mode: 'nest', flash: false, speed: 0, frozen: false, cornerT: 0, waitT: 0, releaseT: typeof cfg.release[i] === 'string' ? Infinity : cfg.release[i], nearD: 9, burstT: 5, burst: true, plan: -1, stunT: 0 };
        const s = slotPos(i); g.x = g.px = s.x; g.y = g.py = s.y; return g;
      });
      if (lateJoin()) S.gloams.forEach((g) => { if (g.releaseT === Infinity) g.releaseT = 14; });
      S.chain = 0; S.danger = 0; frostT = 0; trail = []; phaseI = 0; modeT = 0; S.mode = 'wander'; playT = 0; if (S.gift) { giftsLeft++; S.gift = null; } lastIn = -1; loomT = 0;
    }
    const lateJoin = () => 1 - S.dewLeft / S.dewTotal >= parseFloat(cfg.release[3]) / 100; // '50%' = the 4th Gloam joins after half the dew
    const slotPos = (i) => ({ x: m.nest.x + [0, -0.9, 0.9, 0][i], y: m.nest.y + (i === 3 ? 0.12 : 0) });
    const mercy = () => (o.loop ? 0 : Math.min(T.mercyMax, S.deaths));
    const setPhase = (p) => { S.phase = p; S.phaseT = 0; };

    /* ------------------------------ Luna */
    function stepPlayer(inp) {
      const p = S.player; p.px = p.x; p.py = p.y;
      const di = inp.dir ?? -1;
      // A new direction is remembered until it can be taken. A direction that is still held (inp.held) keeps being wished for after an automatic bend.
      if (di >= 0 && (di !== lastIn || inp.held)) p.wish = di; lastIn = di;
      if (inp.flit && p.flitT <= 0 && p.flitCharges > 0) { p.flitCharges--; p.flitT = 1; S.stats.flits++; emit('flit', { x: p.x, y: p.y, dir: p.dir }); }
      p.speed = cfg.luna * (p.flitT > 0 ? T.flitMul : 1);
      if (p.flitT > 0) { p.flitT = Math.max(0, p.flitT - DT / T.flitTime); if (p.flitT === 0) p.safeT = 0.12; } else p.safeT = Math.max(0, p.safeT - DT);
      let d = p.speed * DT; p.moving = true;
      // straight back: always, at once
      if (p.wish === (p.dir ^ 2)) { const i = cellI(p.x, p.y); if (m.next[i * 4 + p.wish] >= 0 || along(p) > 0.001) p.dir = p.wish; }
      for (let guard = 0; guard < 4 && d > 1e-9; guard++) {
        const i = cellI(p.x, p.y), s = along(p);
        if (p.wish !== p.dir && p.wish !== (p.dir ^ 2) && m.next[i * 4 + p.wish] >= 0 && s >= -T.cutBefore && s <= T.cutAfter) { p.dir = p.wish; emit('turn'); }
        const s2 = along(p);
        if (m.next[i * 4 + p.dir] >= 0) { p.x += DX[p.dir] * d; p.y += DY[p.dir] * d; ease(p, d); d = 0; }
        else if (s2 < -1e-9) { const k = Math.min(d, -s2); p.x += DX[p.dir] * k; p.y += DY[p.dir] * k; ease(p, k); d -= k; }
        else { // a wall ahead and no usable wish: follow the bend; at a T she picks the calmer side
          if (s2 > 0) { p.x -= DX[p.dir] * s2; p.y -= DY[p.dir] * s2; }
          const a = (p.dir + 1) & 3, b = (p.dir + 3) & 3, oa = m.next[i * 4 + a] >= 0, ob = m.next[i * 4 + b] >= 0;
          const nd = oa && ob ? (sideScore(i, a) >= sideScore(i, b) ? a : b) : oa ? a : ob ? b : -1;
          if (nd < 0) { p.moving = false; break; }
          p.dir = nd; if (!inp.held) p.wish = nd; emit('turn');
        }
      }
      wrap(p);
      const i = cellI(p.x, p.y), k = S.dew[i];
      if (k) {
        S.dew[i] = 0; S.dewLeft--; const x = i % w, y = (i / w) | 0;
        if (k === 1) { addScore(10); emit('dew', { x, y, n: S.dewTotal - S.dewLeft }); } else { addScore(50); emit('flower', { x, y }); bloom(); }
        if (p.flitCharges < T.flitMax) { p.flitMeter += 1 / T.flitDew; if (p.flitMeter >= 1 - 1e-6) { p.flitMeter = 0; p.flitCharges++; emit('flitReady'); } }
        const eaten = 1 - S.dewLeft / S.dewTotal;
        if ((giftsLeft === 2 && eaten >= 1 / 3) || (giftsLeft === 1 && eaten >= 2 / 3)) spawnGift();
        if (lateJoin()) for (const g of S.gloams) if (g.releaseT === Infinity) g.releaseT = playT + 0.5;
      }
      // scent trail for Bramble
      trailT -= DT; if (trailT <= 0) { trailT = 0.1; trail.push(i); if (trail.length > 45) trail.shift(); }
    }
    const along = (p) => (p.dir & 1 ? (p.y - Math.round(p.y)) * DY[p.dir] : (p.x - Math.round(p.x)) * DX[p.dir]);
    function ease(p, d) { // slide back to the middle of the corridor after a cut corner
      if (p.dir & 1) { const c = Math.round(p.x), e = p.x - c; p.x = Math.abs(e) <= d ? c : p.x - Math.sign(e) * d; } else { const c = Math.round(p.y), e = p.y - c; p.y = Math.abs(e) <= d ? c : p.y - Math.sign(e) * d; }
    }
    function wrap(p) { if (p.x < -0.5) p.x += w; else if (p.x >= w - 0.5) p.x -= w; }
    function sideScore(i, d) { // how calm is it that way: distance of the nearest dangerous Gloam seen from two cells in; dew as tie-break
      let j = m.next[i * 4 + d]; const j2 = m.next[j * 4 + d]; if (j2 >= 0) j = j2; let near = 12;
      for (const g of S.gloams) if (g.mode === 'hunt' || g.mode === 'wander') near = Math.min(near, m.dist[m.slot[j] * m.N + m.slot[cellI(g.x, g.y)]]);
      return near + (S.dew[j] ? 0.5 : 0);
    }
    function addScore(n) { S.score += n; if (S.score >= nextLife) { nextLife += T.lifeEvery; S.lives++; emit('extraLife'); } }
    function bloom() {
      const p = S.player; p.bloomT = p.bloomDur = cfg.bloom; S.chain = 0;
      for (const g of S.gloams) if (g.mode === 'hunt' || g.mode === 'wander' || g.mode === 'flee') { const first = g.mode !== 'flee'; if (first) reverse(g); g.mode = 'flee'; g.flash = false; if (first) relook(g); }
    }
    function endBloom() { S.chain = 0; emit('bloomEnd'); for (const g of S.gloams) if (g.mode === 'flee') { g.mode = S.mode; g.flash = false; g.plan = -1; g.stunT = 0.35; if (S.dist(g.x, g.y, S.player.x, S.player.y) < 5) turnAway(g); relook(g); } }
    function spawnGift() {
      giftsLeft--; const r = rnd(), type = r < 0.36 ? 'honeybell' : r < 0.64 ? 'veil' : r < 0.93 ? 'frost' : 'honey';
      S.gift = { type, x: m.giftSpot.x, y: m.giftSpot.y, t: T.giftTime }; emit('giftSpawn', { type, x: S.gift.x, y: S.gift.y });
    }

    /* ------------------------------ Gloams */
    function reverse(g) { g.dir ^= 2; g.plan = -1; const i = cellI(g.x, g.y); if (alongG(g) >= 0 && m.next[i * 4 + g.dir] < 0) g.dir ^= 2; }
    function relook(g) { // after a reversal the shown cue must be true again
      const i = cellI(g.x, g.y); g.plan = -1; if (along(g) >= 0) { look(g, i); return; }
      if (m.deg[i] >= 3) { g.plan = choose(g, i, g.dir); g.nextAt = { x: i % w, y: (i / w) | 0 }; g.nextIn = 0; g.nextDir = g.plan; } else look(g, i, follow(i, g.dir));
    }
    function turnAway(g) { const i = cellI(g.x, g.y), a = m.next[i * 4 + g.dir], b = m.next[i * 4 + (g.dir ^ 2)], pi = m.slot[cellI(S.player.x, S.player.y)]; if (a >= 0 && b >= 0 && m.dist[m.slot[b] * m.N + pi] > m.dist[m.slot[a] * m.N + pi]) reverse(g); }
    const alongG = along;
    function gloamSpeed(g) {
      let v = cfg.gloam * (1 - T.mercySpeed * mercy()); const i = cellI(g.x, g.y);
      if (g.mode === 'flee') v = cfg.luna * T.fleeMul; else if (g.mode === 'eyes') return T.eyesSpeed; else if (frostT > 0) v *= T.frostMul;
      if (m.tunnel[i]) v = Math.min(v, cfg.gloam * T.tunnelMul);
      if (g.cornerT > 0) v *= T.cornerMul;
      return v;
    }
    function stepGloam(g) {
      g.px = g.x; g.py = g.y; g.frozen = frostT > 0 && (g.mode === 'hunt' || g.mode === 'wander'); g.cornerT = Math.max(0, g.cornerT - DT);
      if (g.stunT > 0) { g.stunT -= DT; g.speed = 0; return; }
      const p = S.player, N = m.nest;
      if (g.mode === 'nest') { // bob gently; wait for the turn, for the end of a bloom, and for Luna to be clear of the door
        g.speed = 0; const s = slotPos(g.i); g.y = s.y + Math.sin(S.time * 3 + g.i * 1.7) * 0.12; g.x += (s.x - g.x) * 0.05;
        if (playT >= g.releaseT && p.bloomT <= 0) { if (S.dist(N.door.x, N.door.y, p.x, p.y) > 5 || g.waitT > 5) { g.mode = 'leave'; g.waitT = 0; emit('release', { id: g.id }); } else g.waitT += DT; }
        return;
      }
      if (g.mode === 'leave' || g.mode === 'enter') {
        const path = g.mode === 'leave' ? [[N.gate.x, N.y], [N.door.x, N.door.y]] : [[N.gate.x, N.y], [slotPos(g.i).x, slotPos(g.i).y]];
        const k = g.step ?? 0, [tx, ty] = path[k]; let d = (g.mode === 'leave' ? 3.2 : 9) * DT; g.speed = d / DT;
        // sideways nests (door left/right) use the same two legs
        const dx = tx - g.x, dy = ty - g.y, L = Math.hypot(dx, dy);
        if (L <= d) { g.x = tx; g.y = ty; g.step = k + 1; if (g.step >= path.length) { g.step = 0; if (g.mode === 'leave') { g.mode = S.mode; const i = cellI(g.x, g.y), away = [0, 2, 1, 3].filter((q) => m.next[i * 4 + q] >= 0); g.dir = pickExit(i, away); g.plan = -1; look(g, i); } else { g.mode = 'nest'; g.releaseT = playT + 1.5; g.waitT = 0; emit('home', { id: g.id }); } } }
        else { g.x += (dx / L) * d; g.y += (dy / L) * d; g.dir = g.nextDir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3; }
        return;
      }
      if (g.id === 'fidget' && g.mode === 'hunt') { g.burstT -= DT; if (g.burstT <= 0) { g.burst = !g.burst; g.burstT = g.burst ? 5 : 4; } }
      g.speed = gloamSpeed(g); let d = g.speed * DT;
      for (let guard = 0; guard < 4 && d > 1e-9; guard++) {
        const i = cellI(g.x, g.y), s = along(g);
        if (s < -1e-7) { const k = Math.min(d, -s); g.x += DX[g.dir] * k; g.y += DY[g.dir] * k; d -= k; if (-s - k > 1e-7) break; snap(g); arrive(g, cellI(g.x, g.y)); if (g.mode === 'enter') return; continue; }
        if (s < 1e-7) { if (m.next[i * 4 + g.dir] < 0) { arrive(g, i); if (g.mode === 'enter' || m.next[i * 4 + g.dir] < 0) return; } }
        // move on, but not past the next cell centre in this sub-step
        const k = Math.min(d, 1 - s); g.x += DX[g.dir] * k; g.y += DY[g.dir] * k; d -= k; wrap(g);
        if (Math.abs(along(g)) < 1e-6 && k > 1e-6) { snap(g); arrive(g, cellI(g.x, g.y)); if (g.mode === 'enter') return; }
      }
      wrap(g);
    }
    const snap = (g) => { g.x = Math.round(g.x); g.y = Math.round(g.y); };
    function pickExit(i, dirs) { const pi = m.slot[cellI(S.player.x, S.player.y)]; let best = dirs[0], bd = -1; for (const q of dirs) { if (q > 2 && dirs.length > 1) continue; const dd = m.dist[m.slot[m.next[i * 4 + q]] * m.N + pi]; if (dd > bd) { bd = dd; best = q; } } return best; }

    // at a cell centre: take the planned way at a junction, follow the corridor elsewhere; then look ahead to the next junction
    function arrive(g, i) {
      if (g.mode === 'eyes') {
        const di = m.slot[cellI(m.nest.door.x, m.nest.door.y)]; if (m.slot[i] === di) { g.mode = 'enter'; g.step = 0; return; }
        let best = g.dir, bd = 999; for (let q = 0; q < 4; q++) { const j = m.next[i * 4 + q]; if (j >= 0) { const dd = m.dist[m.slot[j] * m.N + di]; if (dd < bd) { bd = dd; best = q; } } } g.dir = g.nextDir = best; return;
      }
      const was = g.dir;
      if (m.deg[i] >= 3) { const q = g.plan >= 0 && g.nextAt && g.nextAt.x === i % w && g.nextAt.y === ((i / w) | 0) && m.next[i * 4 + g.plan] >= 0 ? g.plan : choose(g, i, g.dir); g.dir = q; g.plan = -1; }
      else g.dir = follow(i, g.dir);
      if (g.dir !== was) g.cornerT = T.cornerTime;
      look(g, i);
    }
    function follow(i, d) { if (m.next[i * 4 + d] >= 0) return d; const a = (d + 1) & 3, b = (d + 3) & 3; return m.next[i * 4 + a] >= 0 ? a : m.next[i * 4 + b] >= 0 ? b : d ^ 2; }
    function look(g, i, d0 = g.dir) { // plan the way at the next junction; it may still change until 2 tiles before, then the shown cue is a promise
      let j = i, d = d0, k = 0; do { const nx = m.next[j * 4 + d]; if (nx < 0) break; j = nx; k++; if (m.deg[j] >= 3) break; d = follow(j, d); } while (k < 24);
      if (g.plan < 0 || k > 2) { g.plan = m.deg[j] >= 3 ? choose(g, j, d) : -1; }
      g.nextAt = { x: j % w, y: (j / w) | 0 }; g.nextIn = k; g.nextDir = g.plan >= 0 ? g.plan : g.dir;
    }
    function choose(g, i, inDir) {
      const opts = []; for (let q = 0; q < 4; q++) if (q !== (inDir ^ 2) && m.next[i * 4 + q] >= 0) opts.push(q);
      if (!opts.length) return inDir ^ 2; if (opts.length === 1) return opts[0];
      const pi = m.slot[cellI(S.player.x, S.player.y)];
      if (g.mode === 'flee') { let best = opts[0], bs = -1e9; for (const q of opts) { const s = m.dist[m.slot[m.next[i * 4 + q]] * m.N + pi] + rnd() * 3.5; if (s > bs) { bs = s; best = q; } } return best; }
      const t = target(g); let best = opts[0], bs = 1e9; const sc = [];
      for (const q of opts) {
        const j = m.next[i * 4 + q], c = j % w, r = (j / w) | 0; let s = Math.hypot(c - t.x, r - t.y) * (1 - cfg.nose) + S.dist(c, r, t.x, t.y) * cfg.nose;
        // another Gloam just went that way: leave it to them
        for (const o2 of S.gloams) if (o2 !== g && (o2.mode === 'hunt' || o2.mode === 'wander')) { const dd = m.dist[m.slot[j] * m.N + m.slot[cellI(o2.x, o2.y)]]; if (dd <= 4 && (o2.dir === q || dd <= 1)) s += 5 - dd * 0.8; }
        sc.push([q, s]); if (s < bs) { bs = s; best = q; }
      }
      if (rnd() > cfg.wit - T.mercyWit * mercy()) { const rest = sc.filter((e) => e[0] !== best); return rest[(rnd() * rest.length) | 0][0]; }
      return best;
    }
    function target(g) {
      const p = S.player, veil = p.veilT > 0; if (g.mode === 'wander' || veil) return m.corners[g.id];
      const d = S.dist(g.x, g.y, p.x, p.y), here = { x: p.x, y: p.y };
      if (g.id === 'bramble') { if (d <= 5) return here; const i = trail[Math.max(0, trail.length - 30)]; return i === undefined ? here : { x: i % w, y: (i / w) | 0 }; }
      if (g.id === 'hush') { const a = ahead(); return S.dist(g.x, g.y, a.x, a.y) < 3 ? here : a; }
      if (g.id === 'loom') { if (d <= 4) return here; return loomTarget ?? here; }
      return g.burst ? here : m.corners.fidget;
    }
    function ahead() { // the junction Luna is heading for, 4 to 6 tiles on
      let i = cellI(S.player.x, S.player.y), d = S.player.dir, k = 0;
      while (k < 6) { d = follow(i, d); const j = m.next[i * 4 + d]; if (j < 0) break; i = j; k++; if (k >= 4 && m.deg[i] >= 3) break; } return { x: i % w, y: (i / w) | 0 };
    }
    function findDew() { // Loom: the junction near Luna (4 to 11 tiles) with the thickest dew around it
      const pi = m.slot[cellI(S.player.x, S.player.y)]; let best = null, bs = 0;
      for (const i of m.cells) { if (m.deg[i] < 3) continue; const dp = m.dist[m.slot[i] * m.N + pi]; if (dp < 4 || dp > 11) continue; const c = i % w, r = (i / w) | 0; let s = 0; for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) { const cc = c + x, rr = r + y; if (cc >= 0 && rr >= 0 && cc < w && rr < h && S.dew[rr * w + cc]) s++; } s -= dp * 0.6; if (s > bs) { bs = s; best = { x: c, y: r }; } }
      loomTarget = best;
    }

    /* ------------------------------ one step */
    S.step = function (inp = {}) {
      S.time += DT; S.phaseT += DT; const p = S.player;
      if (S.phase === 'ready') { p.px = p.x; p.py = p.y; if ((inp.dir ?? -1) >= 0) { p.wish = inp.dir; if (m.next[cellI(p.x, p.y) * 4 + inp.dir] >= 0) p.dir = inp.dir; } for (const g of S.gloams) { g.px = g.x; g.py = g.y; g.y = slotPos(g.i).y + Math.sin(S.time * 3 + g.i * 1.7) * 0.12; } if (S.phaseT >= T.readyTime) { setPhase('play'); emit('go'); } return; }
      if (S.phase === 'dying') { p.px = p.x; p.py = p.y; for (const g of S.gloams) { g.px = g.x; g.py = g.y; } if (S.phaseT >= T.dyingTime) { if (S.lives <= 0) { setPhase('over'); emit('over'); } else { place(); setPhase('ready'); emit('ready'); } } return; }
      if (S.phase !== 'play') { p.px = p.x; p.py = p.y; for (const g of S.gloams) { g.px = g.x; g.py = g.y; } return; }
      playT += DT;
      // wander / hunt clock (stands still during a bloom)
      if (p.bloomT <= 0) {
        modeT += DT; const ph = cfg.phases[Math.min(phaseI >> 1, cfg.phases.length - 1)], len = ph[phaseI & 1];
        if (modeT >= len) { modeT = 0; phaseI++; S.mode = phaseI & 1 ? 'hunt' : 'wander'; emit('phase', { mode: S.mode }); for (const g of S.gloams) if (g.mode === 'hunt' || g.mode === 'wander') { g.mode = S.mode; reverse(g); if (g.id === 'fidget') { g.burst = true; g.burstT = 5; } relook(g); } }
      } else { p.bloomT -= DT; if (p.bloomT <= 0) { p.bloomT = 0; endBloom(); } else if (p.bloomT <= T.bloomWarn) for (const g of S.gloams) g.flash = g.mode === 'flee'; }
      if (p.veilT > 0) p.veilT = Math.max(0, p.veilT - DT); if (frostT > 0) frostT -= DT; S.frostT = Math.max(0, frostT);
      loomT -= DT; if (loomT <= 0) { loomT = 0.8; findDew(); }
      stepPlayer(inp); for (const g of S.gloams) stepGloam(g);
      // gift
      if (S.gift) { S.gift.t -= DT; if (Math.hypot(S.gift.x - p.x, S.gift.y - p.y) < 0.7) takeGift(); else if (S.gift.t <= 0) S.gift = null; }
      // touching
      let dang = 0;
      for (const g of S.gloams) {
        if (g.mode === 'eyes' || g.mode === 'enter' || g.mode === 'nest') continue;
        const dd = Math.hypot(g.x - p.x, g.y - p.y);
        if (g.mode === 'flee') { if (dd < T.touchR) { S.chain++; S.stats.unravelled++; const pts = 100 * 2 ** Math.min(4, S.chain); addScore(pts); g.mode = 'eyes'; g.flash = false; emit('unravel', { x: g.x, y: g.y, id: g.id, points: pts, chain: S.chain }); backToCentre(g); } continue; }
        if (g.mode === 'leave') continue;
        if (dd < T.catchR && p.flitT <= 0 && p.safeT <= 0) { die(g); return; }
        if (dd < T.catchR && p.flitT <= 0) p.safeT = Math.max(p.safeT, 0.05); // a flit that ends inside a Gloam lasts until she is out
        if (dd < g.nearD) g.nearD = dd; else if (dd > 1.7) { if (g.nearD < 1.2) { S.stats.near++; emit('near', { id: g.id, x: p.x, y: p.y }); } g.nearD = 9; }
        const pd = S.dist(g.x, g.y, p.x, p.y); dang = Math.max(dang, clamp(1 - (pd - 1.5) / 7.5, 0, 1) * (g.mode === 'hunt' ? 1 : 0.6));
      }
      S.danger += ((p.veilT > 0 ? dang * 0.4 : dang) - S.danger) * (1 - Math.exp(-DT * (dang > S.danger ? 5 : 1.8)));
      if (S.dewLeft <= 0) { setPhase('clear'); emit('clear'); }
    };
    function backToCentre(g) { g.plan = -1; const i = cellI(g.x, g.y); if (m.next[i * 4 + g.dir] < 0 && along(g) >= 0) { snap(g); arrive(g, i); } }
    function takeGift() {
      const { type, x, y } = S.gift, p = S.player; S.gift = null; S.stats.gifts++; let points = type === 'honeybell' ? 500 + 300 * o.garden : 200;
      if (type === 'veil') p.veilT = T.veilTime; if (type === 'frost') frostT = T.frostTime; if (type === 'honey') { S.lives++; emit('extraLife'); }
      addScore(points); emit('gift', { type, x, y, points });
    }
    function die(g) { const p = S.player; p.alive = false; p.moving = false; p.bloomT = 0; p.veilT = 0; S.lives--; S.deaths++; S.danger = 0; setPhase('dying'); emit('death', { x: p.x, y: p.y, by: g.id }); }

    place(); emit('ready'); return S;
  }
  function tuned(o) {
    const b = T.gardens[o.garden], f = 1 + 0.04 * o.loop, c = { ...b };
    c.luna = b.luna * f; c.gloam = Math.min(c.luna * 0.96, b.gloam * f * (1 + 0.025 * o.loop)) * (o.gentle ? 0.8 : 1); c.bloom = Math.max(3, b.bloom - 0.5 * o.loop) + (o.gentle ? 1.5 : 0); c.wit = Math.min(0.97, b.wit + 0.05 * o.loop); c.nose = Math.min(1, b.nose + 0.2 * o.loop);
    if (o.loop) { c.phases = b.phases.map(([x, y]) => [Math.max(2, x * 0.75 ** o.loop), y * (1 + 0.25 * o.loop)]); c.release = b.release.map((r, i) => (typeof r === 'string' ? 10 : r) * 0.75 ** o.loop + (i ? 0 : 0.1)); } // Second Night: shorter breathers, everybody out sooner
    return c;
  }
  MW.Sim = { create, compile, DT, DX, DY, IDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = MW;
})(typeof window !== 'undefined' ? window : globalThis);
