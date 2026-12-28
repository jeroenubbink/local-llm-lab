/* LS.Actors: everything alive, drawn into one overlay in world units. See DESIGN.md "Actors". */
(function (root) {
  'use strict';
  const LS = (root.LS = root.LS || {}), K = LS.Ink, { clamp, lerp, TAU } = K, X = LS.FX, C = LS.Creatures, F = LS.Folk, A = (LS.Actors = Object.assign(LS.Actors || {}, { ready: false }));
  const T = 64; let pim = null, vis = new WeakMap(), lastS = null, air = 0, airShow = 0, frame = 0.016, emitT = 0, stepT = 0, deadT = 0, clock = 0, seedN = 0;
  const V = (e) => { let v = vis.get(e); if (!v) { v = { seed: K.hash((e.cx ?? e.x ?? 0) * 1.7 + (e.cy ?? 0) * 3.1 + seedN++), dt: 0.016, face: e.face || 1 }; vis.set(e, v); } return v; };
  // who draws what: the world renderer may claim types by listing them in LS.Render.owns (a Set)
  const BACK = { sign: F.sign, exit: F.exit, npc: F.npc, postbox: F.postbox }, MID = { nipper: C.nipper, sootling: C.sootling, burr: C.burr, gustling: C.gustling, jelly: C.jelly, puffer: C.puffer, eel: C.eel }, FRONT = { button: F.button, tea: F.tea, letter: F.letter, airbell: F.airbell, seed: C.seed };
  const RAD = { exit: 180, eel: 520, npc: 300, airbell: 160 };
  A.init = () => { if (A.ready) return; A.ready = true; K.init(); X.init(); F.prepare(); newPim(); };
  function newPim() { pim = A.pim = new LS.Pim(1); pim.onStep = (side, u) => { const h = lastS?.hero; if (h && u > 0.55) X.puff(h.x - h.face * 14, h.y, 1, 26, dustCol(lastS), 0.2 + 0.1 * u); }; }
  const dustCol = (S) => ({ harbour: '#fff1d8', farms: '#f6e2ad', arcade: '#d6efe9', tower: '#cfd0ea' })[S?.level?.theme] || '#fff1d8';
  A.loadLevel = (S) => { A.init(); vis = new WeakMap(); X.clear(); newPim(); lastS = S; air = S?.hero?.air ?? 1; airShow = 0; deadT = 0; };
  const own = (t) => !!LS.Render?.owns?.has?.(t);
  const ix = (o, a) => (o.px === undefined ? o.x : o.px + (o.x - o.px) * a), iy = (o, a) => (o.py === undefined ? o.y : o.py + (o.y - o.py) * a);

  /* ------------------------------------------------------------ events -> juice */
  const EV = {
    jump(e, S, h) { if (e.water) { X.drops(e.x, e.y - 20, 9, 330); return; } pim.squash(-2.6); X.puff(e.x, e.y, 5, 95, dustCol(S), 0.34); X.lines(e.x, e.y - 14, 3, -Math.PI / 2, 20, 'rgba(255,255,255,.7)', 4); },
    land(e, S) { const k = clamp((e.v || 300) / 1100, 0, 1); pim.squash(1.2 + 4 * k); if (k > 0.16) { const n = 2 + Math.round(k * 9); for (let i = 0; i < n; i++) { const s = i & 1 ? 1 : -1; X.add(X.PUFF, e.x + s * 10, e.y - 3, s * (70 + X.R() * 210 * k), -10 - X.R() * 34, 0.32 + 0.3 * X.R(), (0.26 + 0.24 * k) * (0.7 + 0.5 * X.R()), dustCol(S), -30, 4.2, X.R() * 6, s * 3, 0.5); } } if (k > 0.75) X.ring(e.x, e.y - 2, 12, 0.3, 'rgba(255,250,235,.8)', 80, 0.22); },
    bounce(e) { pim.squash(e.high ? -5 : -3.6); X.ring(e.x, e.y, 14, 0.32, '#fff3c4', e.high ? 90 : 62, 0.3); X.stars(e.x, e.y - 4, e.high ? 7 : 5, e.high ? 260 : 190); X.lines(e.x, e.y - 40, 5, -Math.PI / 2, 40, 'rgba(255,255,255,.8)', 8); if (e.kind === 'jelly') X.bubbles(e.x, e.y, 10, 120); },
    glideOpen(e) { X.ring(e.x, e.y - 46, 20, 0.26, 'rgba(255,255,255,.9)', 56, 0.45); for (let i = 0; i < 4; i++) X.add(X.SWIRL, e.x + (i - 1.5) * 34, e.y - 20 + (i & 1) * 16, i < 2 ? -50 : 50, -46, 0.5, 11, 'rgba(255,255,255,.9)', 0, 2); },
    glideClose(e) { X.puff(e.x, e.y - 30, 2, 40, '#ffffff', 0.22); },
    swat(e) { pim.swat(); pim.squash(-0.8); X.lines(e.x + (e.face || 1) * 40, e.y, 3, e.face < 0 ? Math.PI : 0, 26, 'rgba(255,255,255,.75)', 34); },
    swatHit(e) { X.add(X.IMPACT, e.x, e.y, 0, 0, 0.26, 40, '#ffc93f', 0, 0, X.R() * 3); X.sparks(e.x, e.y, 9, 420, '#fff2b8', 7); X.stars(e.x, e.y, 4, 260); },
    step() {}, skid(e, S) { X.puff(e.x + (e.face || 1) * 12, e.y, 3, 60, dustCol(S), 0.3); },
    bonk(e) { X.stars(e.x, e.y - 34, 4, 130, '#ffe27a', 5); pim.squash(2); },
    hurt(e, S, h) { pim.squash(3.4); const a = X.add(X.HALF, e.x - 6, e.y - 34, -110, -330, 0.95, 15, '', 1100, 0.6, 0, -5); a.gr = 1; const b = X.add(X.HALF, e.x + 6, e.y - 34, 110, -330, 0.95, 15, '', 1100, 0.6, 0, 5); b.gr = -1; X.add(X.IMPACT, e.x, e.y, 0, 0, 0.24, 46, '#ff5a5f', 0, 0, 1); X.stars(e.x, e.y, 6, 280, '#fff3d0', 6); if (e.kind === 'lightning' || e.kind === 'bolt') X.sparks(e.x, e.y, 22, 420, '#cfd6ff', 9); if (e.kind === 'air') X.bubbles(e.x, e.y - 20, 14, 130, 7); },
    death(e) { deadT = 0; X.puff(e.x, e.y, 10, 230, '#eef0ff', 0.6); for (let i = 0; i < 9; i++) X.add(X.NOTE, e.x, e.y, (X.R() - 0.5) * 520, -150 - X.R() * 330, 1.2, 7 + X.R() * 4, '', 520, 1.4, X.R() * 6, (X.R() - 0.5) * 12); },
    respawn(e, S) { newPim(); X.puff(e.x, e.y - 24, e.soft ? 6 : 10, 130, '#ffffff', 0.44); X.ring(e.x, e.y - 34, 10, 0.4, '#fff0bd', 80); X.sparks(e.x, e.y - 34, 12, 220); },
    checkpoint(e, S) { const p = S?.ents?.find((o) => o.type === 'postbox' && Math.abs(o.x - e.x) < 2); if (p) V(p).pop = 1; X.stamps(e.x, e.y - 86, 26, 620); X.ring(e.x, e.y - 86, 12, 0.5, '#ffe49a', 130); X.sparks(e.x, e.y - 86, 14, 300, '#fff0b0', 7); if (e.heal) X.add(X.HEART, e.x, e.y - 118, 0, -46, 1.3, 17); },
    button(e) { X.fly('button', e.x, e.y); X.sparks(e.x, e.y, 6, 170, '#ffe79a', 6); X.ring(e.x, e.y, 8, 0.24, '#ffe9a8', 26); },
    maxHeart(e, S, h) { X.add(X.HEART, h.x, h.y - 110, 0, -50, 1.8, 28); X.sparks(h.x, h.y - 110, 24, 330, '#ffc3c8', 9); X.ring(h.x, h.y - 110, 14, 0.6, '#ffd5d8', 150); },
    tea(e) { X.add(X.HEART, e.x, e.y - 26, 0, -60, 1.2, 19); for (let i = 0; i < 6; i++) X.add(X.PUFF, e.x + (X.R() - 0.5) * 26, e.y, (X.R() - 0.5) * 40, -70 - X.R() * 50, 0.8, 0.28, '#fff7ea', -30, 1.5, 0, 1, 0.5); X.sparks(e.x, e.y, 10, 190, '#ffd8a8', 6); },
    letter(e) { X.fly('letter', e.x, e.y); X.ring(e.x, e.y, 14, 0.55, '#ffe9a0', 170); X.ring(e.x, e.y, 8, 0.4, '#fff', 100); X.sparks(e.x, e.y, 26, 420, '#ffeeb0', 10); for (let i = 0; i < 10; i++) X.add(X.FEA, e.x, e.y, (X.R() - 0.5) * 340, (X.R() - 0.8) * 260, 1.6 + X.R(), 9 + X.R() * 4, '#fffdf4', 90, 2, X.R() * 6, (X.R() - 0.5) * 6); pim.squash(-2); },
    splash(e) { const k = clamp((e.v || 300) / 900, 0.25, 1); X.drops(e.x, e.y, Math.round(8 + 18 * k), 300 + 420 * k); X.ring(e.x, e.y, 12, 0.5, 'rgba(235,252,255,.9)', 90 * k + 30, 0.2); if (!e.out) X.bubbles(e.x, e.y + 34, Math.round(6 + 12 * k), 110, 6); },
    surface(e) { X.drops(e.x, e.y, 6, 230); X.ring(e.x, e.y, 10, 0.5, 'rgba(235,252,255,.8)', 60, 0.2); },
    stroke(e, S, h) { X.bubbles(e.x - (h?.vx || 0) * 0.05, e.y - (h?.vy || 0) * 0.05, 7, 80, 6); X.ring(e.x, e.y, 14, 0.36, 'rgba(210,248,255,.8)', 46); pim.squash(-2.2); },
    airLow(e) { X.add(X.BUB, e.x, e.y - 34, 0, -60, 0.4, 9, '#fff', -100, 1); }, airFull(e) { X.ring(e.x, e.y, 44, 0.4, '#c8f6ff', 46); X.bubbles(e.x, e.y, 8, 90, 5); },
    bell(e) { for (let i = 0; i < 3; i++) X.ring(e.x, e.y, 18 + i * 16, 0.5 + i * 0.12, '#ffe08a', 120 + i * 60); X.sparks(e.x, e.y, 12, 330, '#ffeaa0', 8); },
    lever(e) { X.add(X.IMPACT, e.x, e.y, 0, 0, 0.26, 38, '#ffc93f'); X.sparks(e.x, e.y, 14, 330, '#ffe9a0', 8); }, gate(e) { X.puff(e.x, e.y + 60, 10, 130, '#f4e4c4', 0.5); }, mill(e) { X.leaves(e.x, e.y, 22, 280); X.ring(e.x, e.y, 20, 0.6, '#fff3c8', 200); },
    crumble(e, S) { const w = e.w || 64, n = e.stage ? 12 : 5; for (let i = 0; i < n; i++) { const x = e.x + (X.R() - 0.5) * w; if (e.stage) X.add(X.SPLINT, x, e.y + 8, (X.R() - 0.5) * 160, -60 - X.R() * 130, 0.9, 5 + X.R() * 9, '#b98455', 1300, 0.4, X.R() * 6, (X.R() - 0.5) * 16); X.puff(x, e.y + 14, 1, 40, dustCol(S), 0.26); } },
    enemyDown(e) { if (MID[e.type]) X.ghost(e.type, e.x, e.y + (e.type === 'gustling' ? 0 : 20), e.dir, e.by, null); X.add(X.IMPACT, e.x, e.y, 0, 0, 0.25, 48, '#ffc93f', 0, 0, X.R()); X.stars(e.x, e.y, 6, 270); if (e.type === 'sootling') for (let i = 0; i < 18; i++) { const a = X.R() * TAU; X.add(X.SOOT, e.x, e.y, Math.cos(a) * 170 * X.R(), Math.sin(a) * 150 * X.R() - 60, 0.5 + X.R() * 0.6, 4 + X.R() * 9, '', 130, 2.6); } if (e.type === 'gustling') X.puff(e.x, e.y, 9, 190, '#f2f6ff', 0.5); },
    nipperWarn(e) { X.sparks(e.x, e.y - 20, 4, 120, '#fff0b0', 5); }, nipperLunge(e, S) { X.puff(e.x, e.y, 5, 80, dustCol(S), 0.34); }, sootPeek(e) { for (let i = 0; i < 4; i++) X.add(X.SOOT, e.x + (X.R() - 0.5) * 22, (e.sy ?? e.y) - 20, (X.R() - 0.5) * 40, -70 - X.R() * 60, 0.6, 3 + X.R() * 4, '', 60, 1.6); }, sootUp(e) { for (let i = 0; i < 8; i++) X.add(X.SOOT, e.x + (X.R() - 0.5) * 26, e.y - 10, (X.R() - 0.5) * 190, -120 - X.R() * 160, 0.6, 3 + X.R() * 6, '', 320, 1.6); },
    burrShake(e) { X.leaves(e.x, e.y - 30, 5, 110); }, burrRoll(e, S) { X.puff(e.x, e.y, 6, 110, dustCol(S), 0.36); }, burrBump(e, S) { X.stars(e.x, e.y - 24, 5, 200); X.puff(e.x, e.y, 5, 120, dustCol(S), 0.4); },
    gustPuff(e) { for (let i = 0; i < 9; i++) X.add(X.SWIRL, e.x + e.face * (40 + X.R() * 60), e.y + (X.R() - 0.5) * 90, e.face * (340 + X.R() * 260), (X.R() - 0.5) * 40, 0.55 + X.R() * 0.3, 12 + X.R() * 9, 'rgba(255,255,255,.95)', 0, 1.6); X.leaves(e.x + e.face * 60, e.y, 5, 200); }, gustBack(e) { X.puff(e.x, e.y, 6, 80, '#f2f6ff', 0.4); },
    pufferUp(e) { X.bubbles(e.x, e.y, 6, 120); }, pufferSwat(e) { X.bubbles(e.x, e.y, 12, 190); }, eelGlow(e) { X.bubbles(e.x, e.y, 4, 60); }, eelDart(e) { X.bubbles(e.x, e.y, 14, 220); },
    lightning(e) { X.sparks(e.x, e.base ?? e.y, 26, 520, '#e8ebff', 10); X.ring(e.x, e.base ?? e.y, 12, 0.35, '#dfe4ff', 120, 0.25); X.puff(e.x, e.base ?? e.y, 6, 170, '#d9daf2', 0.42); },
    exit(e) { X.stamps(e.x, e.y - 60, 34, 680); X.sparks(e.x, e.y - 60, 24, 380, '#ffeeb0', 9); X.ring(e.x, e.y - 50, 20, 0.6, '#ffe9a0', 200); },
    bossSpit(e) { X.sparks(e.x, e.y, 14, 260, '#c9c4ff', 8); X.puff(e.x, e.y, 5, 140, '#cfd0f2', 0.5); }, bossHit(e) { X.add(X.IMPACT, e.x, e.y, 0, 0, 0.4, 120, '#ffc93f', 0, 0, 1); X.stars(e.x, e.y, 14, 520, '#ffd95a', 13); X.sparks(e.x, e.y, 30, 640, '#fff0b0', 12); X.ring(e.x, e.y, 30, 0.5, '#fff', 300); for (let i = 0; i < 10; i++) X.add(X.PUFF, e.x, e.y, (X.R() - 0.5) * 620, (X.R() - 0.6) * 420, 0.9, 0.9, '#c4c6e6', -40, 2, 0, 2, 0.5); if (LS.Bront?.hit) LS.Bront.hit(); },
    bossSlam(e, S) { const y = S?.boss?.floor ?? e.y; for (let i = 0; i < 26; i++) { const s = i & 1 ? 1 : -1; X.add(X.PUFF, e.x + s * (70 + X.R() * 40), y - 6, s * (150 + X.R() * 430), -20 - X.R() * 120, 0.5 + X.R() * 0.5, 0.6 + X.R() * 0.7, '#d2d2ec', -30, 3, X.R() * 6, s * 3, 0.5); } X.ring(e.x, y, 70, 0.45, '#eef0ff', 260, 0.16); for (let i = 0; i < 8; i++) X.add(X.SPLINT, e.x + (X.R() - 0.5) * 180, y - 6, (X.R() - 0.5) * 320, -260 - X.R() * 260, 1.1, 5 + X.R() * 9, '#8b84a8', 1300, 0.4, X.R() * 6, (X.R() - 0.5) * 14); }, bossStuck(e) { X.stars(e.x, e.y - 90, 6, 180); },
    bossLamp(e) { X.ring(e.x, e.y, 30, 0.9, '#fff0b8', 700); X.sparks(e.x, e.y, 34, 700, '#ffeeb0', 13); }, bossExhale(e) { X.puff(e.x, e.y, 12, 320, '#d9dbf4', 0.8); }, bossLetter(e, S, h) { X.sparks(h.x, h.y - 90, 24, 200, '#ffeeb0', 9); }, bossEnd(e) { X.sparks(e.x, e.y - 100, 50, 620, '#fff3c8', 12); X.stamps(e.x, e.y - 60, 40, 800); },
  };
  Object.assign(EV, { drop() {}, seedLand(e) { X.sparks(e.x, e.y, 10, 240, '#d5d1ff', 7); X.ring(e.x, e.y + 26, 10, 0.3, '#d9d6ff', 70, 0.25); }, seedPop(e) { X.sparks(e.x, e.y, 18, 330, '#d5d1ff', 8); X.puff(e.x, e.y, 5, 110, '#cfd0f2', 0.4); }, seedBack(e) { X.add(X.IMPACT, e.x, e.y, 0, 0, 0.3, 64, '#ffc93f', 0, 0, X.R()); X.sparks(e.x, e.y, 16, 460, '#ffeaa0', 9); }, bellDull(e) { X.ring(e.x, e.y, 16, 0.4, '#b9bcd8', 60); }, bossCalm(e) { X.puff(e.x, e.y + 100, 14, 420, '#d9dbf4', 0.9); }, bossStart(e) { X.puff(e.x, e.y + 160, 16, 520, '#c4c6e6', 1); }, bossDone() {} });
  A.event = (e, S) => { if (!A.ready) A.init(); lastS = S || lastS; const f = EV[e.t]; if (f && S?.hero) f(e, S, S.hero); };

  /* ------------------------------------------------------------ per frame */
  A.update = (dt, S) => {
    if (!A.ready) A.init(); if (dt > 0.05) dt = 0.05; frame = dt; clock += dt; if (!S) { X.update(dt, null); return; } if (S !== lastS) { if (lastS && S.level !== lastS.level) A.loadLevel(S); lastS = S; }
    const h = S.hero; // something worth looking at: the nearest pickup, creature or person ahead
    let best = 340, tgt = null; for (const e of S.ents) { if (e.dead || !(e.type in MID || e.type in FRONT || e.type === 'npc' || e.type === 'bell' || e.type === 'lever')) continue; const d = Math.hypot(e.x - h.x, e.y - h.y); if (d < best) { best = d; tgt = e; } } if (S.boss && S.boss.phase !== undefined) tgt = { x: S.boss.headX ?? S.boss.x, y: S.boss.headY ?? S.boss.y - 300 };
    const L = pim.lookO || (pim.lookO = { x: 0, y: 0 }); if (tgt) { L.x = tgt.x; L.y = tgt.y; pim.look = L; } else pim.look = null;
    const st = h.state, cut = S.phase === 'cutscene' || S.boss?.phase === 5; if (S.phase === 'dead') deadT += dt; pim.giveLetter = cut && S.boss && S.boss.phase >= 5; pim.update(dt, S.phase === 'dead' ? Object.assign(A._d || (A._d = {}), h, { state: 'dead' }) : pim.giveLetter ? Object.assign(A._d || (A._d = {}), h, { state: 'give' }) : S.phase === 'exit' ? Object.assign(A._d || (A._d = {}), h, { state: h.onGround ? 'cheer' : h.state }) : h);
    // ambient: speed lines, wind, bubbles, drips
    emitT -= dt; const sp = Math.hypot(h.vx, h.vy); if (emitT <= 0) {
      if (h.inWater) { emitT = sp > 200 ? 0.09 : 0.38; X.add(X.BUB, h.x - h.vx * 0.09 + (X.R() - 0.5) * 16, h.y - 30 - h.vy * 0.09, 0, -20, 0.9 + X.R() * 0.6, 2.5 + X.R() * 3.4, '', -130, 1.6); }
      else if (st === 'glide') { emitT = 0.11; const w = S.env?.wind || 0; X.add(X.SWIRL, h.x + (X.R() - 0.5) * 170, h.y - 60 + (X.R() - 0.5) * 130, -h.vx * 0.2 + (w ? h.vx * 0.5 : 0), -70, 0.55, 8 + X.R() * 7, 'rgba(255,255,255,.6)', 0, 1); }
      else if (st === 'skid') { emitT = 0.035; X.puff(h.x + h.face * 14, h.y, 1, 46, dustCol(S), 0.32); }
      else if (Math.abs(h.vx) > 500 && h.onGround) { emitT = 0.1; X.lines(h.x - h.face * 34, h.y - 40, 1, h.vx > 0 ? 0 : Math.PI, 26, 'rgba(255,255,255,.55)', 28); }
      else if (h.vy > 760) { emitT = 0.05; X.lines(h.x + (X.R() - 0.5) * 46, h.y - 90, 1, Math.PI / 2, 34, 'rgba(255,255,255,.6)', 14); }
      else if (pim.wet > 0 && pim.wet < 1.2) { emitT = 0.12; X.add(X.DROP, h.x + (X.R() - 0.5) * 34, h.y - 20, h.vx * 0.3, 10, 0.4, 2.6, '#dff4ff', 1100, 0); } else emitT = 0.06; }
    for (const e of S.ents) if (e.type === 'burr' && e.state === 'roll' && !e.dead && X.R() < dt * 16) X.puff(e.x - (e.face || 1) * 16, e.y, 1, 40, dustCol(S), 0.26);
    const sub = h.submerged ?? h.inWater, want = sub || (h.air ?? 1) < 0.985 ? 1 : 0; airShow = K.damp(airShow, want, want ? 14 : 6, dt); air = h.air ?? 1; X.update(dt, h); LS.Bront?.update?.(dt, S);
  };

  const inView = (x, y, r, v) => x > v.x - r && x < v.x + v.w + r && y > v.y - r && y < v.y + v.h + r;
  const group = (c, S, tab, alpha, now, view) => { for (const e of S.ents) { const f = tab[e.type]; if (!f || e.dead || e.gone && e.type !== 'gustling' || own(e.type) || (e.type === 'gustling' && e.state === 'gone') || (e.when && !S.flags?.[e.when]) || (e.unless && S.flags?.[e.unless])) continue; const x = ix(e, alpha); let y = iy(e, alpha); if (!inView(x, y, RAD[e.type] || 110, view)) continue; const v = V(e); v.dt = frame; c.save(); if (e.type === 'sootling') y = (e.sy ?? e.y) + 1; c.translate(x, y); if (e.type === 'postbox') { v.lx = clamp((S.hero.x - x) / 160, -1, 1); v.ly = clamp((S.hero.y - y) / 200, -1, 1); } else if (tab === MID && e.type !== 'eel') { v.face = clamp(v.face + (e.face < 0 ? -1 : 1) * frame * 14, -1, 1); if (e.type !== 'jelly') c.scale(v.face < 0 ? Math.min(-0.15, v.face) : Math.max(0.15, v.face), 1); } else if (e.type === 'npc') { if (e.near) v.nf = S.hero.x < x ? -1 : 1; else if (e.flip) v.nf = -1; c.scale(v.nf || 1, 1); } if (e.type === 'eel') { const r = K.reach; K.reach = 1200; f(c, e, v, now); K.reach = r; } else f(c, e, v, now); c.restore(); } };
  /* the boss exists from the start of his level; his lamp room is only drawn when it is in view */
  const bossNear = (S, v) => !!S.boss && v.y < S.boss.floor + 200 && v.y + v.h > S.boss.floor - 1600;
  A.drawBehind = (c, S, alpha, now, view) => { if (S && bossNear(S, view)) LS.Bront?.drawBehind?.(c, S, alpha, now, view); };
  A.draw = (c, S, alpha, now, view) => {
    if (!A.ready) A.init(); if (!S) return; const h = S.hero, hx = ix(h, alpha), hy = iy(h, alpha); c.save(); c.lineJoin = 'round'; c.lineCap = 'round'; const v0 = view || { x: -1e9, y: -1e9, w: 2e9, h: 2e9 };
    const boss = bossNear(S, v0); if (boss && LS.Bront?.draw) LS.Bront.draw(c, S, alpha, now, v0);
    const reach0 = K.reach; K.reach = 220; // only Bront and the eel are larger
    group(c, S, BACK, alpha, now, v0); X.draw(c, v0, true); group(c, S, MID, alpha, now, v0); if (S.seeds) for (const e of S.seeds) if (!e.dead) { c.save(); c.translate(ix(e, alpha), iy(e, alpha)); C.seed(c, e, V(e), now); c.restore(); }
    group(c, S, FRONT, alpha, now, v0); if (boss && LS.Bront?.drawFront) { K.reach = reach0; LS.Bront.drawFront(c, S, alpha, now, v0); K.reach = 220; }
    const gone = S.phase === 'respawn' && (S.fade ?? 0) > 0.8; if (!gone && !(S.phase === 'dead' && deadT > 0.9)) {
      if (h.onGround && !h.inWater) K.oval(c, hx, hy + 1.5, 21, 3.6, 'rgba(45,25,60,.26)');
      if (h.inv > 0 && h.state !== 'hurt') c.globalAlpha = 0.55 + 0.45 * Math.sign(Math.sin(now * 34)); const drown = S.phase === 'dead' ? deadT : 0; pim.draw(c, hx, hy - drown * drown * 60); c.globalAlpha = 1; }
    K.reach = reach0; if (LS.Bront?.drawOver && boss) LS.Bront.drawOver(c, S, alpha, now, v0);
    X.drawItems(c, hx, hy, h.face); X.draw(c, v0, false); X.airRing(c, hx, hy - 40, air, airShow, now, frame); c.restore();
  };

  /* ------------------------------------------------------------ light the actors give off */
  const LP = [], pool = []; const light = (x, y, r, cr, cg, cb, i) => { const o = pool[LP.length] || (pool[LP.length] = { x: 0, y: 0, r: 0, color: [0, 0, 0], i: 0 }); o.x = x; o.y = y; o.r = r; o.color[0] = cr; o.color[1] = cg; o.color[2] = cb; o.i = i; LP.push(o); };
  A.lights = (S, alpha, now) => {
    LP.length = 0; if (!S) return LP; const h = S.hero, cam = S.cam || h, dark = S.env?.dark || 0; light(ix(h, alpha), iy(h, alpha) - 40, 250 + 90 * dark, 1, 0.86, 0.62, 0.14 + 0.4 * dark);
    for (const e of S.ents) { if (e.dead || LP.length > 26 || Math.abs(e.x - cam.x) > 1250 || Math.abs(e.y - cam.y) > 800) continue; const x = ix(e, alpha), y = iy(e, alpha);
      switch (e.type) { case 'letter': light(x, y, 210, 1, 0.86, 0.5, 0.45); break; case 'postbox': if (e.active) light(x, y - 92, 250, 1, 0.8, 0.45, 0.4 + 0.04 * Math.sin(now * 5)); break; case 'exit': light(x, y - 54, 360, 1, 0.76, 0.42, 0.6); break; case 'puffer': light(x, y, 210 + 60 * (e.inflate || 0), 1, 0.66 - 0.36 * (e.inflate || 0), 0.3, 0.8); break; case 'jelly': light(x, y, 190, 1, 0.5, 0.74, 0.55); break; case 'airbell': light(x, y, 260, 0.6, 0.94, 1, 0.75); break; case 'eel': if (e.state === 'glow' || e.state === 'dart' || e.state === 'hold') light(x + (e.dx || 0) * (e.ext || 0), y + (e.dy || 0) * (e.ext || 0), 260, 1, 0.3, 0.5, e.state === 'glow' ? clamp(e.t / 0.8, 0, 1) : 1); break; case 'sootling': if (e.rise > 0.4) light(x, (e.sy ?? y) - 30, 130, 1, 0.5, 0.25, 0.5 * e.rise); break; case 'tea': light(x, y, 110, 1, 0.75, 0.5, 0.35); break; case 'seed': light(x, y, 230, e.returned ? 1 : 0.6, e.returned ? 0.8 : 0.56, e.returned ? 0.35 : 1, 0.95); break; } }
    if (S.boss && LS.Bront?.lights) LS.Bront.lights(S, alpha, now, light); return LP;
  };

  /* ------------------------------------------------------------ busts and small figures for menus, HUD, cards
     who: pim | postmistress | gull | cat | kid | bront | nipper | ...; the figure stands on (0,0), about 100 units tall */
  const ports = new Map(); let portT = new Map(); const PM = { idle: ['idle'], happy: ['idle', { smile: 1, mouth: 0.5 }], cheer: ['cheer'], sad: ['idle', { smile: -1, brow: -1, gy: 0.7, headR: 0.12 }], brave: ['idle', { brow: 0.7, smile: 0.4, gx: 0.8 }], talk: ['talk'], give: ['give'], sit: ['sit'], run: ['run'], glide: ['glide'], swim: ['swim'], hurt: ['hurt'], rain: ['idle', { uo: 1, smile: 0.7 }], look: ['idle', { gy: -0.95, headR: -0.16, smile: 0.4, mouth: 0.2 }], think: ['idle', { gx: -0.6, gy: -0.7, smile: 0 }] };
  A.portrait = (c, who = 'pim', mood = 'idle', t = clock, key = who) => {
    if (!A.ready) A.init(); const lt = portT.get(key), dt = lt === undefined ? 0.016 : clamp(t - lt, 0, 0.05); portT.set(key, t); c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
    if (who === 'pim') { let p = ports.get(key); if (!p) { p = new LS.Pim(ports.size + 2); ports.set(key, p); for (let i = 0; i < 40; i++) p.update(0.016, { state: 'idle', onGround: true, face: 1, x: 0, y: 0 }); } const m = PM[mood] || PM.idle; p.mood = m[1] || null; const s = m[0], h = A._ph || (A._ph = { x: 0, y: 0 }); h.state = s; h.vx = s === 'run' ? 420 : s === 'glide' ? 160 : s === 'swim' ? 260 : 0; h.vy = s === 'glide' ? 120 : 0; h.face = 1; h.onGround = !/glide|swim|hurt/.test(s); h.inWater = s === 'swim'; h.air = 1; if (dt > 0) p.update(dt, h); p.giveLetter = s === 'give'; p.draw(c, 0, 0); }
    else if (who === 'bront') LS.Bront?.portrait?.(c, mood, t, dt, key); else { const v = ports.get(key) || { seed: K.hash(ports.size + 5), dt }; ports.set(key, v); v.dt = dt; const f = F[who] || C[who]; f?.(c, { who, near: mood === 'talk' || mood === 'happy', state: mood === 'idle' ? 'idle' : mood, t: 0.3, r: 34, fly: mood === 'fly', rise: 1, active: mood === 'happy' }, v, t); } c.restore();
  };
  LS.Sheets.fx = (c, q, label, Z) => { A.init(); const names = Object.keys(EV), h = { x: 0, y: 0, vx: 0, vy: 0, face: 1 }, S = { hero: h, ents: [], level: { theme: 'harbour' } }; let i = 0, tt = 0; const g = +q.get('burst') || 0.03; return (dt) => { tt -= dt; if (tt <= 0) { tt = 1.1; X.clear(); names.forEach((n, k) => { const x = (k % 10) * 190 + 95, y = Math.floor(k / 10) * 210 + 130; h.x = x; h.y = y + 34; EV[n]({ t: n, x, y, v: 900, face: 1, type: ['nipper', 'sootling', 'burr', 'gustling'][i++ % 4], by: 'stomp', stage: 1, w: 90, base: y, heal: true, kind: 'x' }, S, h); }); } X.update(dt, h); const view = { x: 0, y: 0, w: 1920, h: 1080 }; X.draw(c, view, true); X.drawItems(c, 900, 900, 1); X.draw(c, view, false); names.forEach((n, k) => label(n, (k % 10) * 190 + 60, Math.floor(k / 10) * 210 + 200)); X.airRing(c, 1700, 960, 0.6, 1, tt * 3, dt); X.airRing(c, 1500, 960, 0.2, 1, tt * 3, dt); }; };
})(typeof window !== 'undefined' ? window : globalThis);
