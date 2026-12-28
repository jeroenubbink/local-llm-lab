/* The game world as a pure simulation: LS.Sim.create(levelIndex | levelDef, opts) -> S; S.step(input) = 1/120 s. No DOM. */
(function (root) {
  'use strict';
  const LS = (root.LS = root.LS || {});
  const DT = 1 / 120, T = 64, Ph = LS.Phys;
  function rng(seed) { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const NOIN = { pressed: {}, released: {}, moveX: 0, moveY: 0 };

  function create(which, opts = {}) {
    const def = typeof which === 'object' ? which : LS.Levels[which]; if (!def) throw new Error('no level ' + which);
    const L = LS.Level.parse(def);
    const S = {
      index: typeof which === 'number' ? which : -1, level: L, assist: { ...(opts.assist || {}) }, rnd: rng(opts.seed || 7), time: 0, playTime: 0, phase: 'play', phaseT: 0, ents: L.ents, surfs: [], waters: [], dyn: new Uint8Array(L.w * L.h), ghost: new Set(), swap: 0, flags: {},
      buttons: 0, letters: [false, false, false], deaths: 0, checkpoint: -1, events: [], hitstop: 0, fade: 0, env: { dark: 0, indoor: 0, wind: 0, layer: 0 }, sign: null, swatBox: null, boss: null, safe: null, safeT: 0, result: null, input: NOIN, carry: null, timeScale: opts.assist?.slow ? 0.8 : 1,
      emit(t, x, y, o) { S.events.push({ t, x, y, ...(o || {}) }); if (S.events.length > 400) S.events.splice(0, 200); },
      tiles(cx, cy) { return cx < 0 || cy < 0 || cx >= L.w || cy >= L.h ? ' ' : L.cells[cy * L.w + cx]; },
      solidAt: (x, y) => Ph.solidAt(S, x, y), isWater: (x, y) => Ph.isWater(S, x, y),
      active: (g) => !(g.when && !S.flags[g.when]) && !(g.unless && S.flags[g.unless]),
      onScreen(x, y, m = 0) { const c = S.cam, hw = 960 / c.zoom + m, hh = 540 / c.zoom + m; return x > c.x - hw && x < c.x + hw && y > c.y - hh && y < c.y + hh; },
      windAt(x, y) {
        let r = null; for (const g of L.regions) if (g.type === 'wind' && x >= g.x && x < g.x2 && y >= g.y && y < g.y2 && S.active(g)) { r = r || { ax: 0, ay: null }; r.ax += g.ax || 0; if (g.ay !== undefined && g.ay !== null) r.ay = (r.ay || 0) + g.ay; }
        const b = S.boss && LS.Boss.wind(S, x, y); if (b) return b; return r;
      },
      currentAt(x, y) { let r = null; for (const g of L.regions) if (g.type === 'current' && x >= g.x && x < g.x2 && y >= g.y && y < g.y2 && S.active(g)) { r = r || { ax: 0, ay: 0 }; r.ax += g.ax || 0; r.ay += g.ay || 0; } return r; },
      matAt(x, y) { const h = S.hero; if (h.ride) return h.ride.type; const c = S.tiles(Math.floor(x / T), Math.floor(y / T)); return c === '#' ? 'main' : c === '%' ? 'second' : c === '=' ? 'wood' : c === 'B' || c === 'U' ? 'metal' : 'main'; },
      setFlag(f) { S.flags[f] = true; },
      ring(e) { S.emit('bell', e.x, e.y, { boss: !!e.bossBell }); if (S.boss && e.bossBell) { LS.Boss.bell(S, e); return; } swap(S); },
      die(kind) { S.phase = 'dead'; S.phaseT = 0; S.deaths++; S.hero.vx = 0; S.emit('death', S.hero.x, S.hero.y - 30, { kind }); },
      finish() { S.phase = 'exit'; S.phaseT = 0; const l = S.letters.filter(Boolean).length; S.result = { time: S.playTime, buttons: S.buttons, buttonsTotal: L.buttonsTotal, letters: S.letters.slice(), deaths: S.deaths, par: L.par, stamps: { delivered: true, lost: l > 0 && l >= Math.min(3, L.lettersTotal), swift: S.playTime <= L.par, unruffled: S.deaths === 0 } }; S.emit('exit', S.hero.x, S.hero.y); },
      deliver() { if (S.boss) LS.Boss.deliver(S); }, step: (inp) => step(S, inp || NOIN),
    };
    let li = 0; for (const e of S.ents) if (e.type === 'letter') e.li = e.index ?? li++;
    for (const g of L.regions) if (g.type === 'water') S.waters.push(g);
    S.hero = LS.Hero.create(S, L.start.x, L.start.y); if (S.assist.hearts8) S.hero.hearts = S.hero.maxHearts = 8;
    S.cam = LS.Camera.create(S);
    for (const e of S.ents) LS.Ents.init(S, e);
    const be = S.ents.find((e) => e.type === 'boss'); if (be && LS.Boss) LS.Boss.create(S, be);
    if (opts.checkpoint !== undefined && opts.checkpoint !== null && opts.checkpoint >= 0 && L.checkpoints[opts.checkpoint]) { S.checkpoint = opts.checkpoint; for (const e of S.ents) if (e.type === 'postbox' && e.cp <= S.checkpoint) e.active = true; }
    const R = opts.resume; if (R) { if (R.cp >= 0 && L.checkpoints[R.cp]) { S.checkpoint = R.cp; for (const e of S.ents) if (e.type === 'postbox' && e.cp <= R.cp) e.active = true; } S.buttons = R.buttons | 0; S.deaths = R.deaths | 0; S.time = S.playTime = R.time || 0; (R.letters || []).forEach((v, i) => { if (v) { S.letters[i] = true; for (const e of S.ents) if (e.type === 'letter' && e.li === i) e.dead = true; } }); }
    place(S, spot(S)); S.safe = { x: S.hero.x, y: S.hero.y }; if (opts.bossPhase && S.boss) LS.Boss.jumpTo(S, opts.bossPhase);
    return S;
  }
  const spot = (S) => (S.boss && S.boss.active ? LS.Boss.respawn(S) : S.checkpoint >= 0 ? S.level.checkpoints[S.checkpoint] : S.level.start);
  function place(S, p, face) { const h = S.hero; h.x = h.px = p.x; h.y = h.py = p.y; h.vx = h.vy = 0; h.ride = null; h.onGround = !!Ph.groundUnder(S, h.x, h.y, h.w); h.umbOn = false; h.umb = 0; h.air = 1; h.hurtT = 0; h.swatT = 0; h.buffer = 0; h.squash = 0; h.squashV = 0; h.drownT = 0; h.inWater = false; h.fallFrom = h.baseY = h.y; h.fallT = 0; h.state = 'idle'; h.stT = 0; if (face) h.face = face; S.cam.snap(); }

  // brass <-> blue. A platform never appears inside Pim: lift or nudge Pim clear, else that tile waits until Pim has left it
  function swap(S) {
    const h = S.hero; S.swap ^= 1; S.ghost.clear(); if (h.onGround && !Ph.groundUnder(S, h.x, h.y, h.w) && !h.ride) h.onGround = false;
    if (!Ph.boxHits(S, h.x, h.y, h.w, h.h)) return;
    const top = Math.floor((h.y - 0.01) / T) * T; if (h.y - top <= 28 && !Ph.boxHits(S, h.x, top, h.w, h.h)) { h.y = top; h.vy = Math.min(0, h.vy); return; }
    for (let k = 2; k <= 22; k += 2) for (const s of [1, -1]) if (!Ph.boxHits(S, h.x + s * k, h.y, h.w, h.h)) { h.x += s * k; return; }
    eachCell(h, (c, r) => { if (c >= 0 && r >= 0 && c < S.level.w && r < S.level.h) { const i = r * S.level.w + c, ch = S.level.cells[i]; if (ch === 'B' || ch === 'U') S.ghost.add(i); } });
  }
  function eachCell(h, f) { for (let r = Math.floor((h.y - h.h + 0.01) / T); r <= Math.floor((h.y - 0.01) / T); r++) for (let c = Math.floor((h.x - h.w / 2 + 0.01) / T); c <= Math.floor((h.x + h.w / 2 - 0.01) / T); c++) f(c, r); }

  const app = LS.Hero.app;
  function step(S, inp) {
    const h = S.hero, dt = DT;
    if (S.noHitstop) S.hitstop = 0;
    if (S.hitstop > 0) { // a few frozen frames on impact; presses made meanwhile are kept
      S.hitstop -= dt; S.carry = S.carry || { pressed: {}, released: {} }; Object.assign(S.carry.pressed, inp.pressed); Object.assign(S.carry.released, inp.released);
      h.px = h.x; h.py = h.y; for (const e of S.ents) { e.px = e.x; e.py = e.y; } S.cam.px = S.cam.x; S.cam.py = S.cam.y; S.cam.pzoom = S.cam.zoom; return S;
    }
    if (S.carry) { inp = { ...inp, pressed: { ...S.carry.pressed, ...inp.pressed }, released: { ...S.carry.released, ...inp.released } }; S.carry = null; }
    S.input = inp; S.time += dt; S.phaseT += dt; h.px = h.x; h.py = h.y; for (const e of S.ents) { e.px = e.x; e.py = e.y; }
    S.sign = null;
    LS.Ents.surfaces(S, dt);
    if (S.phase === 'play') {
      S.playTime += dt; LS.Hero.step(S, inp, dt); LS.Ents.step(S, dt); if (S.boss) LS.Boss.step(S, dt);
      if (S.phase === 'play') world(S, dt);
    } else if (S.phase === 'respawn') {
      S.fade = S.phaseT < 0.2 ? S.phaseT / 0.2 : 1; LS.Ents.step(S, dt);
      if (S.phaseT >= 0.26) { place(S, S.safe || spot(S)); h.inv = 1.4; S.phase = 'play'; S.phaseT = 0; S.emit('respawn', h.x, h.y, { soft: true }); }
    } else if (S.phase === 'dead') {
      S.fade = S.phaseT < 0.3 ? 0 : Math.min(1, (S.phaseT - 0.3) / 0.22); h.vy = 0; LS.Ents.step(S, dt); if (S.boss) LS.Boss.step(S, dt);
      if (S.phaseT >= 0.6) { h.hearts = h.maxHearts; LS.Ents.revive(S); if (S.boss) LS.Boss.reset(S); const p = spot(S); S.safe = { x: p.x, y: p.y }; place(S, p); h.inv = 1; S.phase = 'play'; S.phaseT = 0; S.emit('respawn', h.x, h.y, {}); }
    } else { // exit, cutscene: Pim stands still, the world goes on
      LS.Hero.step(S, NOIN, dt); LS.Ents.step(S, dt); if (S.boss) LS.Boss.step(S, dt);
    }
    if (S.phase === 'play' || S.phase === 'exit') S.fade = Math.max(0, S.fade - dt / 0.24);
    if (S.ghost.size) for (const i of S.ghost) { const c = i % S.level.w, r = (i / S.level.w) | 0; if (h.x + h.w / 2 <= c * T + 0.01 || h.x - h.w / 2 >= c * T + 63.99 || h.y <= r * T + 0.01 || h.y - h.h >= r * T + 63.99) S.ghost.delete(i); }
    env(S, dt); LS.Camera.step(S, dt);
    return S;
  }
  function world(S, dt) {
    const h = S.hero, L = S.level;
    const z = Ph.hazardHit(S, h.x, h.y, h.w - 8, h.h - 8, h.vx, h.vy);
    if (z && h.inv <= 0) { if (h.inWater) LS.Hero.hurt(S, z.x, 'thorns'); else LS.Hero.hurt(S, z.x, 'thorns', { back: true }); }
    else if (z && !h.inWater) { h.thornT = (h.thornT || 0) + dt; if (h.thornT > 0.12) { h.thornT = 0; LS.Hero.hurt(S, z.x, 'thorns', { back: true }); } } else h.thornT = 0;
    if (S.phase !== 'play') return;
    if (h.y - h.h > L.ph + 24) { LS.Hero.hurt(S, h.x, 'pit', { back: true }); return; }
    // the last safe ground: solid under both feet, no thorns or foes close by, standing for a moment
    if (h.onGround && !h.ride && h.inv < 1.2 && !h.inWater) {
      const r = Math.floor((h.y + 2) / T), stable = (x) => { const k = S.tiles(Math.floor(x / T), r); return k === '#' || k === '%' || k === '='; };
      let ok = stable(h.x - 26) && stable(h.x + 26);
      if (ok) for (let c = Math.floor(h.x / T) - 1; c <= Math.floor(h.x / T) + 1 && ok; c++) for (let q = r - 2; q <= r && ok; q++) if (Ph.HAZ[S.tiles(c, q)]) ok = false;
      if (ok) for (const e of S.ents) if (!e.dead && (e.type === 'nipper' || e.type === 'burr' || e.type === 'rod') && Math.abs(e.x - h.x) < 130 && Math.abs(e.y - h.y) < 90) { ok = false; break; }
      S.safeT = ok ? S.safeT + dt : 0; if (S.safeT > 0.08) S.safe = { x: h.x, y: h.y };
    } else S.safeT = 0;
  }
  function env(S, dt) {
    const h = S.hero, y = h.y - 30; let dark = 0, ind = 0, layer = 0;
    for (const g of S.level.regions) { if (h.x < g.x || h.x >= g.x2 || y < g.y || y >= g.y2) continue; if (g.type === 'dark') dark = g.level ?? 1; else if (g.type === 'indoor') ind = 1; else if (g.type === 'music') layer = g.layer ?? 1;
      else if (g.type === 'text') { if (S.active(g)) { if (S.lastText !== g) S.emit('text', h.x, h.y, { id: g.id, text: g.text, icon: g.icon }); S.lastText = g; S.sign = S.sign || g; } } }
    if (S.boss) dark = Math.max(dark, S.boss.darkness || 0);
    const E = S.env; E.dark = app(E.dark, dark, dt * 1.2); E.indoor = app(E.indoor, ind, dt * 2); E.layer = app(E.layer, layer, dt); E.wind = app(E.wind, h.wind ? 1 : 0, dt * 3);
  }
  LS.Sim = { create, DT, swap, NOIN };
})(typeof window !== 'undefined' ? window : globalThis);
