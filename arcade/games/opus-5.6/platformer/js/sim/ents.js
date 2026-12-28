/* Everything in a level that moves or reacts, except Pim and Bront. Rules: telegraph first, never act from off-screen, small hurt boxes, big bounce boxes. */
(function (root) {
  'use strict';
  const LS = (root.LS = root.LS || {});
  const Ph = LS.Phys, T = 64, app = LS.Hero.app;
  const DIRS = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] };
  const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const set = (e, s) => { if (e.state !== s) { e.state = s; e.t = 0; } };

  function init(S, e) {
    e.r = e.r || 0; const c = e.type;
    if (c === 'mover') { e.path = (e.path && e.path.length ? e.path : [[e.cx, e.cy], [e.cx + 4, e.cy]]).map(([x, y]) => [x * T + e.w / 2, y * T]); e.seg = 0; e.dirn = 1; e.k = 0; e.pause = 0; e.speed = e.speed || 2; e.wait = e.wait ?? 0.4; if (e.phase) { e.k = e.phase; } e.x = e.path[0][0]; e.y = e.path[0][1]; }
    if (c === 'nipper') { set(e, 'walk'); e.vx = 0; }
    if (c === 'sootling') { set(e, 'hidden'); e.rise = 0; e.t = (e.cx * 0.37) % 1.2; }
    if (c === 'puffer') { e.inflate = 0; e.ph = e.cx; } if (c === 'jelly') { e.squish = 0; e.ph = e.cx * 1.7; } if (c === 'gustling') e.ph = e.cx;
    if (c === 'eel') { const d = Array.isArray(e.dir) ? e.dir : DIRS[e.dir] || DIRS[['right', 'down', 'left', 'up'][e.dir]] || DIRS.right; e.dx = d[0]; e.dy = d[1]; e.len = (e.len || 4) * T; e.period = e.period || 3.2; e.ext = 0; set(e, 'hidden'); e.x = e.cx * T + 32 - e.dx * 32; e.y = e.cy * T + 32 - e.dy * 32; e.sx = e.px = e.x; e.sy = e.py = e.y; e.t = e.offset || 0; }
    if (c === 'rod') { e.period = Math.max(2, e.period || 4); e.hz = (e.ht || 8) * T; e.top = e.y - e.hz; e.warned = false; e.offset = e.offset || 0; }
    if (c === 'gate') { e.cells = []; for (let k = 0; k < e.ht; k++) for (let j = 0; j < (e.wt || 1); j++) { const i = (e.cy - k) * S.level.w + e.cx + j; if (i >= 0 && i < S.dyn.length) e.cells.push(i); } if (!S.flags[e.id] && e.state === 'closed') e.cells.forEach((i) => (S.dyn[i] = 1)); }
    if (c === 'mill') { e.spin = 0; e.spd = 0; set(e, 'still'); } if (c === 'lever') { set(e, 'off'); e.opens = [].concat(e.opens ?? []); }
    if (c === 'bell') { e.swing = 0; e.cd = 0; } if (c === 'airbell') e.refill = 1; if (c === 'crumble') set(e, 'idle'); if (c === 'postbox') e.active = false;
    if (['button', 'tea', 'letter'].includes(c)) e.ph = (e.cx + e.cy) * 0.6;
    if (c === 'sign' || c === 'npc') e.range = (e.range || 2.2) * T;
  }
  // enemies go back to where they came from after Pim was blown back; what is collected or opened stays
  const REVIVE = new Set(['nipper', 'sootling', 'burr', 'gustling', 'puffer', 'jelly', 'eel', 'crumble']);
  function revive(S) { for (const e of S.ents) if (REVIVE.has(e.type)) { e.dead = false; e.gone = false; e.x = e.px = e.sx; e.y = e.py = e.sy; e.vx = e.vy = 0; e.knock = 0; e.face = -1; e.ext = 0; e.inflate = 0; e.dizzy = 0; e.stood = false; set(e, 'idle'); if (e.type === 'nipper') set(e, 'walk'); if (e.type === 'sootling' || e.type === 'eel') set(e, 'hidden'); } }

  function down(S, e, by, dir = 0) { e.dead = true; e.deadT = 0; S.emit('enemyDown', e.x, e.y - (e.r ? 0 : e.h / 2), { type: e.type, by, dir }); S.hitstop = Math.max(S.hitstop, 0.05); S.cam.addShake(by === 'swat' ? 4 : 2.5); }
  // box of an entity: standing things have y at the feet, floating things at the centre
  const ebox = (e, inset = 0) => (e.r ? { x0: e.x - e.r + inset, x1: e.x + e.r - inset, y0: e.y - e.r * 0.85 + inset, y1: e.y + e.r * 0.85 - inset } : { x0: e.x - e.w / 2 + inset, x1: e.x + e.w / 2 - inset, y0: e.y - e.h + inset, y1: e.y });
  const over = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const hbox = (h) => ({ x0: h.x - h.w / 2, x1: h.x + h.w / 2, y0: h.y - h.h, y1: h.y });
  // the top 45 % of an enemy is a trampoline, judged on relative movement and on where the feet were one step ago
  function stomped(S, e) {
    const h = S.hero; if (S.phase !== 'play' || h.hurtT > 0 || h.onGround) return false;
    const b = ebox(e), H = b.y1 - b.y0, line = b.y0 + H * 0.45, evy = (e.y - e.py) * 120;
    if (h.vy - evy < -30 || h.vy < -60) return false;
    return h.x + h.w / 2 > b.x0 - 9 && h.x - h.w / 2 < b.x1 + 9 && h.y > b.y0 - 2 && (h.y <= line + 2 || h.py <= b.y0 + H * 0.45);
  }
  const touches = (S, e, inset = 7) => over(hbox(S.hero), ebox(e, inset));
  const swatted = (S, e, pad = 4) => { const s = S.swatBox, h = S.hero; if (!s || h.swatSet.has(e.uid)) return false; const b = ebox(e, -pad); if (!over(s, b)) return false; h.swatSet.add(e.uid); S.emit('swatHit', (e.x + h.x) / 2 + h.face * 20, clamp(e.y - (e.r ? 0 : e.h / 2), h.y - 90, h.y), { type: e.type }); S.hitstop = Math.max(S.hitstop, 0.045); return true; };
  const N = LS.HeroNum;
  function stompKill(S, e, kill = true) { const h = S.hero; h.y = Math.min(h.y, ebox(e).y0 + 10); LS.Hero.bounce(S, N.stomp, N.stompHeld, e.type); if (kill) down(S, e, 'stomp'); }
  const harm = (S, e, kind) => LS.Hero.hurt(S, e.x, kind);

  const STEP = {
    mover(S, e, dt) {
      if (e.when && !S.flags[e.when]) { e.vx = e.vy = 0; return; }
      if (e.pause > 0) { e.pause -= dt; e.vx = e.vy = 0; return; }
      const n = e.path.length, a = e.path[e.seg], j = e.loop ? (e.seg + 1) % n : e.seg + e.dirn, b = e.path[j]; if (!b) { e.dirn *= -1; return; }
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; e.k += (e.speed * T * dt) / d;
      const end = e.loop ? false : j === 0 || j === n - 1; let done = false; if (e.k >= 1) { e.k = 1; done = true; }
      const s = n === 2 || !e.loop ? (1 - Math.cos(Math.PI * e.k)) / 2 * 0.55 + e.k * 0.45 : e.k; // soft ends
      const x = lerp(a[0], b[0], s), y = lerp(a[1], b[1], s); e.vx = (x - e.x) / dt; e.vy = (y - e.y) / dt; e.x = x; e.y = y;
      if (done) { e.k = 0; e.seg = j; if (end) { e.dirn *= -1; e.pause = e.wait; } }
    },
    crumble(S, e, dt) {
      if (e.state === 'idle' && e.stood) { set(e, 'shake'); S.emit('crumble', e.x, e.y, { stage: 0, w: e.w }); }
      else if (e.state === 'shake' && e.t > 0.6) { set(e, 'gone'); e.gone = true; S.emit('crumble', e.x, e.y, { stage: 1, w: e.w }); }
      else if (e.state === 'gone' && e.t > 2.4) { set(e, 'back'); e.gone = false; e.stood = false; } else if (e.state === 'back' && e.t > 0.3) set(e, 'idle');
      if (e.state === 'idle' || e.state === 'back') e.stood = false;
    },
    awning(S, e, dt) { e.squish = Math.max(0, e.squish - dt * 2.2); }, net(S, e, dt) { e.squish = Math.max(0, e.squish - dt * 1.8); },
    button(S, e) { if (near(S, e, 40)) { e.dead = true; S.buttons++; S.emit('button', e.x, e.y, { n: S.buttons }); if (S.buttons % 50 === 0) { S.hero.maxHearts++; S.hero.hearts++; S.emit('maxHeart', e.x, e.y); } } },
    tea(S, e) { const h = S.hero; if (near(S, e, 48)) { if (h.hearts >= h.maxHearts) return; e.dead = true; h.hearts++; S.emit('tea', e.x, e.y); } },
    letter(S, e) { if (near(S, e, 54)) { e.dead = true; S.letters[e.li] = true; S.emit('letter', e.x, e.y, { index: e.li, n: S.letters.filter(Boolean).length }); S.hitstop = 0.06; } },
    postbox(S, e) {
      const h = S.hero; if (S.checkpoint === e.cp || Math.abs(h.x - e.x) > 60 || h.y < e.y - 240 || h.y - h.h > e.y) return;
      for (let y = h.y; y < e.y - 8; y += 32) if (Ph.solidAt(S, e.x, y) || Ph.onewayCell(S, Math.floor(e.x / T), Math.floor(y / T))) return; // jumping past counts, another storey does not
      const again = e.active; e.active = true; S.checkpoint = e.cp; S.safe = { x: e.x, y: e.y }; // the last one touched counts, also when you walk back through a hub
      const heal = !again && h.hearts < h.maxHearts; if (heal) h.hearts++; S.emit('checkpoint', e.x, e.y, { index: e.cp, heal, again });
    },
    exit(S, e) { const h = S.hero; if (e.when && !S.flags[e.when]) return; if (Math.abs(h.x - e.x) < 40 && h.y > e.y - 90 && h.y - h.h < e.y && S.phase === 'play') S.finish(); },
    bell(S, e, dt) { e.swing *= Math.exp(-1.6 * dt); e.cd = Math.max(0, e.cd - dt); if (e.cd <= 0 && swatted(S, e, 14)) { e.cd = 0.35; e.swing = S.hero.face; e.t = 0; S.ring(e); } },
    lever(S, e) { if (e.state === 'off' && swatted(S, e, 12)) { set(e, 'on'); e.opens.forEach((f) => S.setFlag(f)); S.emit('lever', e.x, e.y - 30, { opens: e.opens }); S.cam.addShake(4); } },
    mill(S, e, dt) { const on = !!S.flags[e.id]; if (on && e.state === 'still') { set(e, 'turning'); S.emit('mill', e.x, e.y - 60, { id: e.id }); } e.spd = app(e.spd, on ? 1.4 : 0.0, dt * 0.7); e.spin += e.spd * dt; },
    gate(S, e, dt) {
      const go = S.flags[e.id] || (e.needs && e.needs.length && e.needs.every((f) => S.flags[f]));
      if (e.state === 'closed' && go) { set(e, 'opening'); S.emit('gate', e.x, e.y - e.h / 2, { id: e.id }); }
      if (e.state === 'opening') { e.open = Math.min(1, e.t / 1.1); if (e.open > 0.55) e.cells.forEach((i) => (S.dyn[i] = 0)); if (e.open >= 1) set(e, 'open'); }
    },
    sign(S, e) { near2(S, e); }, npc(S, e) { near2(S, e); }, prop() {}, boss() {},
    airbell(S, e, dt) { const h = S.hero; e.refill = Math.min(1, e.refill + dt); if (h.inWater && Math.hypot(h.x - e.x, h.y - 34 - e.y) < e.r + 26) { const b = h.air; h.air = Math.min(1, h.air + dt * 3); if (h.air < 1) e.refill = 0.4; if (b < 1 && h.air >= 1) S.emit('airFull', e.x, e.y); } },

    nipper(S, e, dt) {
      const h = S.hero, scr = S.onScreen(e.x, e.y, -40); e.vy = Math.min(900, e.vy + 3400 * dt); let want = 0;
      const dx = h.x - e.x, sees = scr && S.phase === 'play' && Math.abs(dx) < 5 * T && h.y > e.y - 130 && h.y < e.y + 30 && Math.sign(dx) === e.face;
      if (e.state === 'walk') { want = e.face * 78; if (sees && e.t > 0.5 && Math.abs(dx) > 40) { set(e, 'warn'); S.emit('nipperWarn', e.x, e.y - 40); } }
      else if (e.state === 'warn') { if (e.t > 0.5) { set(e, 'lunge'); S.emit('nipperLunge', e.x, e.y); } }
      else if (e.state === 'lunge') { want = e.face * 400; if (e.t > 0.36) set(e, 'tired'); } else if (e.state === 'tired' && e.t > 0.9) set(e, 'walk');
      e.vx = app(e.vx, want, 3000 * dt);
      const ahead = e.x + e.face * (e.w / 2 + 6), grd = Ph.solidAt(S, ahead, e.y + 6) || Ph.onewayCell(S, Math.floor(ahead / T), Math.floor((e.y + 6) / T)), hz = Ph.HAZ[S.tiles(Math.floor(ahead / T), Math.floor((e.y - 8) / T))];
      if (e.onGround && (!grd || hz)) { if (e.state === 'lunge') { e.vx = 0; set(e, 'tired'); } else if (e.state === 'walk') { e.vx = 0; e.face *= -1; } }
      const m = Ph.move(S, e, e.vx * dt, e.vy * dt); if (m.floor) e.vy = 0; e.onGround = m.floor;
      if ((m.left && e.face < 0) || (m.right && e.face > 0)) { e.vx = 0; if (e.state === 'lunge') set(e, 'tired'); else if (e.state === 'walk') e.face *= -1; }
      if (e.y > S.level.ph + 200) { e.dead = true; return; }
      foe(S, e, 'nipper');
    },
    sootling(S, e, dt) {
      const per = { hidden: 1.5, peek: 0.5, up: 1.3, down: 0.25 }, nxt = { hidden: 'peek', peek: 'up', up: 'down', down: 'hidden' };
      if (e.state === 'idle') set(e, 'hidden');
      if (e.t > per[e.state]) { const s = nxt[e.state]; set(e, s); if (S.onScreen(e.x, e.y, 0)) { if (s === 'peek') S.emit('sootPeek', e.x, e.y); if (s === 'up') S.emit('sootUp', e.x, e.y); } }
      const goal = e.state === 'up' ? 1 : e.state === 'peek' ? 0.22 : 0; e.rise = app(e.rise, goal, dt * (e.state === 'up' ? 9 : 5)); e.y = e.sy + (1 - e.rise) * 50 - (e.state === 'up' ? Math.sin(e.t * 5) * 3 : 0);
      if (e.rise > 0.55) foe(S, e, 'sootling');
    },
    burr(S, e, dt) {
      const h = S.hero, dx = h.x - e.x; e.vy = Math.min(900, e.vy + 3400 * dt); let want = 0;
      if (e.state === 'idle') { if (S.phase === 'play' && S.onScreen(e.x, e.y, -48) && Math.abs(dx) < 8.5 * T && Math.abs(dx) > 70 && h.y > e.y - 5 * T && h.y < e.y + 9 * T) { set(e, 'shake'); e.face = e.dir ? (e.dir === 'left' || e.dir < 0 ? -1 : 1) : Math.sign(dx) || 1; S.emit('burrShake', e.x, e.y); } }
      else if (e.state === 'shake') { if (e.t > 0.6) { set(e, 'roll'); S.emit('burrRoll', e.x, e.y); } } else if (e.state === 'roll') { want = e.face * 300; if (e.t > 5) set(e, 'dizzy'); }
      else if (e.state === 'dizzy') { if (e.t > 1.6) set(e, 'idle'); }
      e.vx = app(e.vx, want, 900 * dt); e.rot = (e.rot || 0) + (e.vx * dt) / 26;
      const m = Ph.move(S, e, e.vx * dt, e.vy * dt); if (m.floor) e.vy = 0; e.onGround = m.floor;
      if (e.state === 'roll' && (m.left || m.right)) { set(e, 'dizzy'); e.vx = -e.face * 160; e.vy = -300; e.face *= -1; if (S.onScreen(e.x, e.y, 0)) S.emit('burrBump', e.x, e.y); }
      if (e.y > S.level.ph + 200) { e.dead = true; return; }
      foe(S, e, 'burr', e.state === 'dizzy' || e.state === 'idle');
    },
    gustling(S, e, dt) {
      const h = S.hero, dx = h.x - e.x, dy = h.y - 32 - e.y; e.ph += dt; e.x = e.sx + Math.sin(e.ph * 0.7) * 26; e.y = e.sy + Math.sin(e.ph * 1.6) * 10;
      if (e.state === 'gone') { if (e.t > 4.5) { set(e, 'rest'); S.emit('gustBack', e.x, e.y); } return; }
      if (e.state === 'idle') { e.face = Math.sign(dx) || 1; if (S.phase === 'play' && S.onScreen(e.x, e.y, -30) && Math.abs(dx) < 5.5 * T && Math.abs(dy) < 2.2 * T) { set(e, 'inhale'); S.emit('gustInhale', e.x, e.y); } }
      else if (e.state === 'inhale') { if (e.t > 0.7) { set(e, 'puff'); S.emit('gustPuff', e.x, e.y, { face: e.face }); } }
      else if (e.state === 'puff') { if (e.t > 0.55) set(e, 'rest'); if (Math.sign(dx) === e.face && Math.abs(dx) < 6 * T && Math.abs(dy) < 1.6 * T) { const k = (h.umbOn ? 1.6 : 1) * (1 - Math.abs(dx) / (7 * T)); h.vx = app(h.vx, e.face * 620, 5200 * k * dt); } }
      else if (e.state === 'rest') { if (e.t > 1.8) set(e, 'idle'); }
      if (stomped(S, e)) { stompKill(S, e, false); set(e, 'gone'); S.emit('enemyDown', e.x, e.y, { type: 'gustling', by: 'stomp' }); } else if (swatted(S, e)) { set(e, 'gone'); S.emit('enemyDown', e.x, e.y, { type: 'gustling', by: 'swat', dir: h.face }); }
    },
    jelly(S, e, dt) {
      e.ph += dt; e.squish = Math.max(0, e.squish - dt * 2.4); e.y = e.sy + Math.sin(e.ph * 0.9) * 12 + e.squish * 12; const h = S.hero; e.cd = Math.max(0, (e.cd || 0) - dt); if (e.cd > 0 || S.phase !== 'play') return;
      const fromTop = h.y < e.y + 12 && h.x + h.w / 2 > e.x - e.w / 2 - 8 && h.x - h.w / 2 < e.x + e.w / 2 + 8 && h.y > e.y - e.h / 2 - 4 && h.vy >= -20;
      if (fromTop) { e.squish = 1; e.cd = 0.25; set(e, 'squish'); if (h.inWater) { const up = h.jumpHeld; h.vy = up ? -880 : -700; h.buffer = 0; h.strokeT = 0.2; S.emit('bounce', h.x, h.y, { kind: 'jelly', high: up }); } else LS.Hero.bounce(S, N.awning * 0.92, N.awningHeld * 0.95, 'jelly'); }
      else if (h.inWater && touches(S, e, 6)) { const d = Math.hypot(h.x - e.x, h.y - 32 - e.y) || 1; h.vx = ((h.x - e.x) / d) * 420; h.vy = ((h.y - 32 - e.y) / d) * 420; e.squish = 0.7; e.cd = 0.3; S.emit('bounce', h.x, h.y, { kind: 'jelly' }); }
      if (e.state === 'squish' && e.t > 0.4) set(e, 'idle');
    },
    puffer(S, e, dt) {
      const h = S.hero, d = Math.hypot(h.x - e.x, h.y - 32 - e.y); e.ph += dt; const near = d < 3 * T && S.onScreen(e.x, e.y, 0) && S.phase === 'play';
      e.hold = near ? 0.7 : Math.max(0, (e.hold || 0) - dt); const was = e.inflate; e.inflate = app(e.inflate, e.hold > 0 && !(e.stun > 0) ? 1 : 0, dt / (e.hold > 0 ? 0.75 : 1.1)); if (was === 0 && e.inflate > 0) S.emit('pufferUp', e.x, e.y); e.stun = Math.max(0, (e.stun || 0) - dt);
      e.r = 24 + 28 * e.inflate; e.state = e.inflate > 0.7 ? 'big' : e.inflate > 0 ? 'inflate' : 'idle'; e.vx = app(e.vx, (e.sx - e.x) * 0.6, 300 * dt); e.vy = app(e.vy, (e.sy + Math.sin(e.ph) * 14 - e.y) * 0.8, 300 * dt);
      const m = Ph.move(S, { x: e.x, y: e.y + 20, w: 40, h: 40 }, 0, 0); void m; if (!Ph.boxHits(S, e.x + e.vx * dt, e.y + 24, 48, 48)) e.x += e.vx * dt; else e.vx *= -0.4; if (!Ph.boxHits(S, e.x, e.y + 24 + e.vy * dt, 48, 48)) e.y += e.vy * dt; else e.vy *= -0.4;
      if (swatted(S, e)) { e.vx = h.face * 420; e.vy = -60; e.stun = 1.6; S.emit('pufferSwat', e.x, e.y); } else if (e.inflate > 0.7 && d < e.r + 16 && S.phase === 'play') harm(S, e, 'puffer');
      else if (d < e.r + 14 && h.inWater) h.vx += (Math.sign(h.x - e.x) || 1) * 900 * dt;
    },
    eel(S, e, dt) {
      const h = S.hero, hx = e.x + e.dx * e.ext, hy = e.y + e.dy * e.ext; e.headX = hx; e.headY = hy; const scr = S.onScreen(e.x, e.y, 0);
      if (e.state === 'idle') set(e, 'hidden');
      if (e.state === 'hidden') { const w = Math.max(0.6, e.period - 2.6); if (e.t > w && scr && S.phase === 'play' && Math.hypot(h.x - e.x, h.y - e.y) < e.len + 7 * T) set(e, 'peek'); e.ext = app(e.ext, 0, 400 * dt); }
      else if (e.state === 'peek') { e.ext = app(e.ext, 26, 90 * dt); if (e.t > 0.5) { set(e, 'glow'); S.emit('eelGlow', e.x, e.y); } }
      else if (e.state === 'glow') { if (e.t > 0.8) { set(e, 'dart'); S.emit('eelDart', e.x, e.y); } }
      else if (e.state === 'dart') { e.ext = app(e.ext, e.len, 1050 * dt); if (e.ext >= e.len) set(e, 'hold'); } else if (e.state === 'hold') { if (e.t > 0.22) set(e, 'retreat'); }
      else if (e.state === 'retreat') { e.ext = app(e.ext, 0, 330 * dt); if (e.ext <= 0) set(e, 'hidden'); }
      if (e.ext > 40 && (e.state === 'dart' || e.state === 'hold' || e.state === 'retreat')) { const b = { x0: Math.min(e.x, hx) - (e.dx ? 0 : 15), x1: Math.max(e.x, hx) + (e.dx ? 0 : 15), y0: Math.min(e.y, hy) - (e.dy ? 0 : 15), y1: Math.max(e.y, hy) + (e.dy ? 0 : 15) }; if (over(hbox(h), b)) LS.Hero.hurt(S, e.dx ? h.x + e.dx * -10 : e.x, 'eel'); }
    },
    rod(S, e, dt) {
      if (e.when && !S.flags[e.when]) return; const ph = (S.time + e.offset) % e.period, near = S.onScreen(e.x, e.y - 100, 200), W = e.period - 1.2, h = S.hero;
      if (ph < W) set(e, 'idle'); else if (ph < W + 1) { if (e.state !== 'warn') { set(e, 'warn'); if (near) S.emit('lightningWarn', e.x, e.y - e.h, { top: e.top }); } }
      else { if (e.state !== 'strike') { const ok = e.state === 'warn'; set(e, 'strike'); if (near && ok) { S.emit('lightning', e.x, e.y - e.h, { top: e.top, base: e.y }); S.cam.addShake(5); } e.live = ok; } if (e.live && e.t < 0.14 && S.phase === 'play' && Math.abs(h.x - e.x) < h.w / 2 + 17 && h.y > e.top && h.y - h.h < e.y) harm(S, e, 'lightning'); }
      e.t += 0; void dt;
    },
  };
  const near = (S, e, r) => S.phase === 'play' && Math.abs(S.hero.x - e.x) < r && Math.abs(S.hero.y - 34 - e.y) < r + 12;
  function near2(S, e) { const h = S.hero, on = Math.abs(h.x - e.x) < e.range && Math.abs(h.y - e.y) < 150; if (on && !e.near) S.emit('text', e.x, e.y - e.h, { text: e.text, icon: e.icon, id: e.id, who: e.who }); e.near = on; if (on && (e.text || e.icon)) S.sign = e; }
  function foe(S, e, kind, harmless) {
    if (S.phase !== 'play') return;
    if (stomped(S, e)) return stompKill(S, e); if (swatted(S, e)) return down(S, e, 'swat', S.hero.face);
    if (!harmless && touches(S, e, 9)) harm(S, e, kind);
  }
  const SURF = new Set(['mover', 'crumble', 'awning', 'net']);
  LS.Ents = {
    init, revive, STEP, SURF, set, swatted, stomped, touches, over, hbox, ebox, down,
    surfaces(S, dt) { S.surfs.length = 0; for (const e of S.ents) if (SURF.has(e.type)) { e.t += dt; STEP[e.type](S, e, dt); if (!e.gone && !(e.unless && S.flags[e.unless]) && Math.abs(e.x - S.hero.x) < e.w / 2 + 120) S.surfs.push(e); } },
    step(S, dt) { const c = S.cam; for (const e of S.ents) { if (e.dead) { e.deadT = (e.deadT || 0) + dt; continue; } if (SURF.has(e.type)) continue; e.t += dt; if (Math.abs(e.x - c.x) > 1900 || Math.abs(e.y - c.y) > 1500) if (e.type !== 'mill' && e.type !== 'gate' && e.type !== 'rod') continue; STEP[e.type]?.(S, e, dt); } },
  };
})(typeof window !== 'undefined' ? window : globalThis);
