/* Bront, the frightened storm-beast. Three phases that each teach their own answer; nothing hurts that was not announced.
   1 seeds: swat them back into the mouth.  2 paws: dodge the shadow, bounce off the stuck paw onto the crown.  3 dark: ring the bell while the lamp glows.
   Then Bront sits down, and Pim delivers the letter. Geometry (px above the floor): crown 640, head centre 500, mouth 420. */
(function (root) {
  'use strict';
  const LS = (root.LS = root.LS || {});
  const T = 64, app = LS.Hero.app, HN = LS.HeroNum;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, k) => a + (b - a) * k, ease = (k) => k * k * (3 - 2 * k);
  const K = (LS.BossNum = { headY: 500, crown: 140, mouth: 80, headW: 440, need: 3, puff: 0.9, seedFly: 1.85, seedG: 560, seedRest: 2.4, seedR: 30, lift: 0.55, aim: 1.05, slam: 0.13, stuck: 2.1, pawW: 200, pawH: 104, leanY: 300, gather: 1.0, inhale: 3.8, exhale: 1.2, glowAt: 0.9, boltWarn: 1.1 });

  function create(S, e) {
    const a = e.arena, B = { active: false, x: e.x, y: e.y, floor: e.y, left: a ? a.x * T : e.x - 13.5 * T, right: a ? (a.x + a.w) * T : e.x + 13.5 * T, phase: 0, state: 'sleep', t: 0, hits: 0, headX: e.x, headY: e.y - K.headY, crownY: 0, mouth: { x: 0, y: 0, open: 0 }, paws: [], glow: 0, inhale: 0, hurtT: 0, look: 0, bolts: [], darkness: 0, round: 0, last: 0, phaseT: 0, ent: e, sad: 0, near: false };
    B.paws = [-1, 1].map((side) => ({ side, x: e.x + side * 560, y: e.y - 60, state: 'rest', t: 0, shadow: 0, w: K.pawW, h: K.pawH, hx: e.x + side * 560 }));
    S.boss = B; pose(B);
    // the bell of the arena belongs to the fight: the nearest one within the arena
    let best = null; for (const o of S.ents) if (o.type === 'bell' && o.x > B.left && o.x < B.right && Math.abs(o.x - B.x) < 3 * T && o.y > B.floor - 14 * T && o.y < B.floor) if (!best || Math.abs(o.x - B.x) < Math.abs(best.x - B.x)) best = o;
    if (!best) { best = LS.Level.place({ type: 'bell', cx: Math.floor(e.x / T), cy: Math.floor(e.y / T) - 7 }, S.ents.length); S.ents.push(best); LS.Ents.init(S, best); } best.bossBell = true; B.bell = best;
    return B;
  }
  const go = (B, s) => { B.state = s; B.t = 0; };
  function pose(B) { B.crownY = B.headY - K.crown; B.mouth.x = B.headX; B.mouth.y = B.headY + K.mouth; }
  function phase(S, n) { const B = S.boss; B.phase = n; B.hits = 0; B.round = 0; B.phaseT = 0; clear(S); go(B, 'wait'); S.emit('bossPhase', B.headX, B.headY, { phase: n }); S.cam.addShake(8); }
  function clear(S) { const B = S.boss; for (const e of S.ents) if (e.type === 'seed') e.dead = true; S.ents = S.level.ents = S.ents.filter((e) => e.type !== 'seed'); B.bolts.length = 0; B.inhale = 0; B.glow = 0; B.paws.forEach((p) => { if (p.state !== 'rest') { p.state = 'back'; p.t = 0; p.fromX = p.x; p.fromY = p.y; } p.shadow = 0; }); }
  function hit(S) { const B = S.boss; B.hits++; B.hurtT = 1; S.emit('bossHit', B.headX, B.headY, { phase: B.phase, n: B.hits }); S.hitstop = 0.1; S.cam.addShake(12); }
  const respawn = (S) => ({ x: S.boss.left + 110, y: S.boss.floor });
  function reset(S) { const B = S.boss; if (!B.active || B.phase >= 4) return; const p = Math.max(1, B.phase); clear(S); B.phase = p; B.hits = 0; B.round = 0; B.hurtT = 0; go(B, 'wait'); B.t = -0.8; B.paws.forEach((q) => { q.state = 'rest'; q.x = q.hx; q.y = B.floor - 60; }); }
  function jumpTo(S, n) { const B = S.boss; B.active = true; B.phase = n; go(B, 'wait'); if (n >= 4) { go(B, 'sit'); B.sad = 1; } const h = S.hero, p = respawn(S); h.x = h.px = p.x; h.y = h.py = p.y; h.onGround = true; S.cam.snap(); S.emit('bossStart', B.x, B.headY); S.emit('bossPhase', B.x, B.headY, { phase: n }); }

  function step(S, dt) {
    const B = S.boss, h = S.hero; B.t += dt; B.phaseT += dt; B.hurtT = Math.max(0, B.hurtT - dt); const F = B.floor, play = S.phase === 'play';
    B.look = app(B.look, clamp((h.x - B.headX) / 600, -1, 1), dt * 3);
    if (!B.active) { if (play && h.x > B.left + 60 && h.x < B.right - 60 && h.y > F - 13 * T && h.y <= F + 4) { B.active = true; B.phase = 0; go(B, 'wake'); S.emit('bossStart', B.x, B.headY); S.cam.addShake(8); } head(B, B.x, F - K.headY + 60, 1.2, dt); return; }
    if (B.phase >= 0 && B.phase < 4) { const l = B.left + h.w / 2 + 2, r = B.right - h.w / 2 - 2; if (h.x < l) { h.x = l; h.vx = Math.max(0, h.vx); } if (h.x > r) { h.x = r; h.vx = Math.min(0, h.vx); } }
    let hx = B.x + Math.sin(S.time * 0.5) * 60, hy = F - K.headY + Math.sin(S.time * 1.1) * 10, sp = 1.6;
    if (B.phase === 0) { B.mouth.open = app(B.mouth.open, B.t > 0.7 && B.t < 1.7 ? 1 : 0, dt * 3); if (B.t > 2.2) phase(S, 1); }
    else if (B.phase === 1) seeds(S, B, dt, play);
    else if (B.phase === 2) { const q = paws(S, B, dt, play); if (q) { hx = q.x; hy = q.y; sp = q.sp; } }
    else if (B.phase === 3) dark(S, B, dt, play);
    else calm(S, B, dt);
    if (B.phase >= 4) { hx = B.x + 150; hy = F - 330 + Math.sin(S.time * 0.9) * 5; sp = 1; }
    B.darkness = app(B.darkness, B.phase === 3 ? 0.85 - B.hits * 0.2 : B.phase === 4 ? 0.25 : 0, dt * 0.6);
    if (B.phase !== 3) { B.inhale = app(B.inhale, 0, dt * 2); B.glow = app(B.glow, B.phase >= 4 ? 1 : 0, dt); }
    if (B.phase !== 2) for (const p of B.paws) pawHome(B, p, dt);
    head(B, hx, hy, sp, dt); seedStep(S, dt, play); bolts(S, B, dt, play);
  }
  function head(B, x, y, sp, dt) { const k = 1 - Math.exp(-sp * 2.2 * dt); B.headX += (x - B.headX) * k; B.headY += (y - B.headY) * k; pose(B); }

  /* ---- 1: thunder-seeds */
  function seeds(S, B, dt, play) {
    if (B.state === 'wait') { B.mouth.open = app(B.mouth.open, 0, dt * 3); if (B.t > (B.round ? 1.1 : 0.9) && play) { go(B, 'puff'); B.round++; B.toSpit = B.hits === 0 ? 1 : B.hits + (B.round % 2); S.emit('bossInhale', B.mouth.x, B.mouth.y, { small: true }); } }
    else if (B.state === 'puff') { B.mouth.open = app(B.mouth.open, 0.35, dt * 2); if (B.t > K.puff) go(B, 'spit'); }
    else if (B.state === 'spit') { B.mouth.open = app(B.mouth.open, 1, dt * 8); if (B.toSpit > 0 && B.t > 0.05) { spit(S, B); B.toSpit--; B.t = -0.75; } else if (B.toSpit <= 0 && B.t > 0.2) go(B, 'gape'); }
    else if (B.state === 'gape') { if (!S.ents.some((e) => e.type === 'seed' && !e.dead) || B.t > 6) go(B, 'wait'); }
    if (B.hits >= K.need && B.hurtT < 0.2) phase(S, 2);
  }
  function spit(S, B) {
    const h = S.hero, tx = clamp(h.x + h.vx * 0.25 + (S.rnd() - 0.5) * 60, B.left + 60, B.right - 60), t = K.seedFly, x = B.mouth.x, y = B.mouth.y + 10, ty = B.floor - 40;
    const e = { type: 'seed', uid: 10000 + (S.seedN = (S.seedN || 0) + 1), id: null, x, y, px: x, py: y, r: K.seedR, w: 60, h: 60, vx: (tx - x) / t, vy: (ty - y) / t - (K.seedG * t) / 2, state: 'fly', t: 0, face: 1, dead: false, sx: x, sy: y };
    S.ents.push(e); S.emit('bossSpit', x, y);
  }
  LS.Ents.STEP.seed = () => {};
  function seedStep(S, dt, play) {
    const B = S.boss, h = S.hero;
    for (const e of S.ents) {
      if (e.type !== 'seed' || e.dead) continue;
      if (e.state === 'back') { e.k = Math.min(1, e.k + dt / 0.55); const k = e.k; e.x = lerp(e.bx, B.mouth.x, ease(k)); e.y = lerp(e.by, B.mouth.y, ease(k)) - Math.sin(k * Math.PI) * 90; if (k >= 1) { e.dead = true; if (B.phase === 1 && B.hits < K.need) hit(S); } continue; }
      if (e.state === 'fly') { e.vy += K.seedG * dt; e.x += e.vx * dt; e.y += e.vy * dt; if (e.y > B.floor - 30) { e.y = B.floor - 30; e.state = 'rest'; e.t = 0; e.vx *= 0.25; e.vy = 0; S.emit('seedLand', e.x, e.y); } }
      else if (e.state === 'rest') { e.x += e.vx * dt; e.vx *= Math.exp(-3 * dt); if (e.t > K.seedRest) { e.dead = true; S.emit('seedPop', e.x, e.y); continue; } }
      if (!play) continue;
      if (LS.Ents.swatted(S, e, 26)) { e.state = 'back'; e.k = 0; e.bx = e.x; e.by = e.y; S.emit('seedBack', e.x, e.y); continue; }
      if (e.state === 'rest') continue; // on the ground it only glows and hisses: time to walk up and send it back
      const x = clamp(e.x, h.x - 13, h.x + 13), y = clamp(e.y, h.y - 58, h.y - 6); if (Math.hypot(e.x - x, e.y - y) < e.r - 11 && LS.Hero.hurt(S, e.x, 'seed')) { e.dead = true; S.emit('seedPop', e.x, e.y); }
    }
    if (S.ents.some((e) => e.type === 'seed' && e.dead && e.deadT > 1)) S.ents = S.level.ents = S.ents.filter((e) => !(e.type === 'seed' && e.dead && e.deadT > 1));
  }

  /* ---- 2: paws */
  function pawHome(B, p, dt) { if (p.state === 'rest') { p.x = p.hx; p.y = B.floor - 60; return; } p.t += dt; const k = Math.min(1, p.t / 0.8), s = ease(k); p.x = lerp(p.fromX ?? p.x, p.hx, s); p.y = lerp(p.fromY ?? p.y, B.floor - 60, s); p.shadow = app(p.shadow, 0, dt * 3); if (k >= 1) p.state = 'rest'; }
  function paws(S, B, dt, play) {
    const h = S.hero, F = B.floor; B.mouth.open = app(B.mouth.open, 0.15, dt * 2);
    let p = B.cur; for (const q of B.paws) if (q !== p || q.state === 'back' || q.state === 'rest') pawHome(B, q, dt);
    if (B.state === 'wait') { if (B.t > 0.9 && play && B.paws.every((q) => q.state === 'rest')) { B.round++; p = B.cur = B.paws[h.x < B.x ? 0 : 1]; if (B.hits === 1 && B.round % 2 === 0) p = B.cur = B.paws[h.x < B.x ? 1 : 0]; p.state = 'lift'; p.t = 0; p.fromX = p.x; p.fromY = p.y; go(B, 'paw'); S.emit('bossPaw', p.x, p.y, { side: p.side }); } return null; }
    if (B.state === 'crown') { if (B.t > 0.9) { if (B.hits >= K.need) { phase(S, 3); return null; } go(B, 'wait'); } return { x: B.leanX, y: F - K.leanY - 60, sp: 1 }; }
    if (!p) { go(B, 'wait'); return null; }
    p.t += dt; const track = clamp(h.x + h.vx * 0.12, B.left + 130, B.right - 130);
    if (p.state === 'lift') { const k = Math.min(1, p.t / K.lift); p.x = lerp(p.fromX, track, ease(k)); p.y = lerp(p.fromY, F - 640, ease(k)); p.shadow = k * 0.35; if (k >= 1) { p.state = 'aim'; p.t = 0; p.tx = track; S.emit('bossPawAim', p.x, F, { side: p.side }); } }
    else if (p.state === 'aim') { p.x = app(p.x, p.tx, 500 * dt); p.y = F - 640 - Math.sin(Math.min(1, p.t / K.aim) * Math.PI * 0.5) * 50; p.shadow = 0.35 + 0.65 * Math.min(1, p.t / K.aim); if (p.t > K.aim) { p.state = 'slam'; p.t = 0; p.fromY = p.y; } }
    else if (p.state === 'slam') { const k = Math.min(1, p.t / K.slam); p.y = lerp(p.fromY, F, k * k); if (play && p.y > h.y - h.h && Math.abs(h.x - p.x) < p.w / 2 - 6 + h.w / 2 && h.y > p.y - p.h) LS.Hero.hurt(S, p.x, 'paw'); if (k >= 1) { p.state = 'stuck'; p.t = 0; p.y = F; S.emit('bossSlam', p.x, F, { side: p.side }); S.emit('bossStuck', p.x, F, { side: p.side }); S.cam.addShake(14); B.leanX = clamp(p.x + (p.x < B.x ? 1 : -1) * 215, B.left + 240, B.right - 240); } }
    else if (p.state === 'stuck') {
      const top = F - p.h, dur = K.stuck + (B.hits === 0 && B.round < 3 ? 0.5 : 0); p.shadow = 1;
      // the paw is a trampoline; beside it you are pushed out gently, it no longer hurts
      if (play && h.vy >= 0 && Math.abs(h.x - p.x) < p.w / 2 + 10 && h.y >= top - 6 && h.y < top + 46 && !h.onGround && h.py <= top + 30) { h.y = top; LS.Hero.bounce(S, 1420, 1600, 'paw'); p.press = 1; }
      else if (play && h.onGround && h.y > top + 40 && Math.abs(h.x - p.x) < p.w / 2 + 10) { const d = Math.sign(h.x - p.x) || 1; LS.Phys.move(S, h, d * Math.min(240 * dt, p.w / 2 + 11 - Math.abs(h.x - p.x)), 0); }
      if (p.t > dur) { p.state = 'back'; p.fromX = p.x; p.fromY = p.y; p.t = 0; go(B, 'wait'); return null; }
    } else { go(B, 'wait'); return null; }
    p.press = Math.max(0, (p.press || 0) - dt * 2.5);
    // the crown: only while he leans in over his stuck paw
    if (p.state === 'stuck' && play && B.hurtT <= 0 && h.vy > -40 && Math.abs(h.x - B.headX) < K.headW * 0.4 && h.y > B.crownY - 14 && h.y < B.crownY + 90 && h.py <= B.crownY + 60) {
      h.y = Math.min(h.y, B.crownY); LS.Hero.bounce(S, 900, 1000, 'crown'); h.vx = (h.x < B.x ? 1 : -1) * 240; h.inv = Math.max(h.inv, 0.8); hit(S); p.state = 'back'; p.fromX = p.x; p.fromY = p.y; p.t = 0; B.leanX = B.headX; go(B, 'crown'); return null;
    }
    return p.state === 'stuck' ? { x: B.leanX, y: F - K.leanY, sp: 3.2 } : { x: lerp(B.x, p.x, 0.3), y: F - K.headY - 10, sp: 1.4 };
  }

  /* ---- 3: the dark */
  function dark(S, B, dt, play) {
    const h = S.hero;
    if (B.state === 'wait') { B.inhale = app(B.inhale, 0, dt * 3); B.mouth.open = app(B.mouth.open, 0.1, dt * 2); B.glow = app(B.glow, 0, dt * 3); if (B.t > 1.0 && play) { go(B, 'gather'); B.round++; S.emit('bossInhale', B.mouth.x, B.mouth.y, {}); } }
    else if (B.state === 'gather') { B.mouth.open = app(B.mouth.open, 0.6, dt); if (B.t > K.gather) go(B, 'inhale'); }
    else if (B.state === 'inhale') { B.inhale = app(B.inhale, 1, dt * 2.5); B.mouth.open = app(B.mouth.open, 1, dt * 3); const on = B.t > K.glowAt; if (on && !B.lit) { B.lit = true; S.emit('bossGlow', B.bell.x, B.bell.y); } B.glow = app(B.glow, on ? 1 : 0, dt * 3.5); if (B.t > K.inhale + (B.hits === 0 ? 0.8 : 0)) { go(B, 'exhale'); B.lit = false; B.boltN = 0; S.emit('bossExhale', B.mouth.x, B.mouth.y); } }
    else if (B.state === 'exhale') { B.inhale = app(B.inhale, 0, dt * 3); B.glow = app(B.glow, 0, dt * 2.5); B.mouth.open = app(B.mouth.open, 0.3, dt * 2); if (play && B.boltN < 1 + B.hits && B.t > 0.2 + B.boltN * 0.55) { B.boltN++; B.bolts.push({ x: clamp(h.x + (B.boltN === 2 ? Math.sign(B.x - h.x || 1) * 190 : 0), B.left + 40, B.right - 40), t: 0, warn: 0, strike: false, done: false }); S.emit('lightningWarn', B.bolts.at(-1).x, B.floor - 60, { top: B.floor - 900, boss: true }); } if (B.t > K.exhale + 0.5 * B.hits + K.boltWarn) go(B, 'wait'); }
    else if (B.state === 'flash') { B.inhale = app(B.inhale, 0, dt * 5); B.glow = app(B.glow, 1, dt * 6); if (B.t > 1.3) { if (B.hits >= K.need) { B.phase = 4; B.phaseT = 0; clear(S); B.lit = false; go(B, 'sit'); S.emit('bossPhase', B.headX, B.headY, { phase: 4 }); S.emit('bossCalm', B.headX, B.headY); } else { B.lit = false; go(B, 'wait'); } } }
  }
  function bell(S, e) { const B = S.boss; void e; if (B.active && B.phase === 3 && B.state === 'inhale' && B.glow > 0.3) { S.emit('bossLamp', B.bell.x, B.bell.y, { n: B.hits + 1 }); hit(S); go(B, 'flash'); } else S.emit('bellDull', B.bell.x, B.bell.y); }
  // the inhale: an open umbrella is lifted towards the lamp in the middle; without it only a light tug
  function wind(S, x, y) { const B = S.boss; if (!B.active || B.phase !== 3 || B.inhale < 0.15) return null; const dx = B.bell.x - x, dy = B.bell.y + 40 - y; return { ax: clamp(dx / 90, -4.2, 4.2) * B.inhale, ay: clamp(dy / 55, -5.6, 1.6) * B.inhale }; }
  function bolts(S, B, dt, play) { const h = S.hero; for (const b of B.bolts) { b.t += dt; b.warn = Math.min(1, b.t / K.boltWarn); const was = b.strike; b.strike = b.t > K.boltWarn && b.t < K.boltWarn + 0.18; if (b.strike && !was) { S.emit('lightning', b.x, B.floor - 60, { top: B.floor - 900, base: B.floor, boss: true }); S.cam.addShake(8); } if (b.strike && play && Math.abs(h.x - b.x) < 24 + h.w / 2) LS.Hero.hurt(S, b.x, 'lightning'); if (b.t > K.boltWarn + 0.3) b.done = true; } if (B.bolts.some((b) => b.done)) B.bolts = B.bolts.filter((b) => !b.done); }

  /* ---- 4 to 6: the letter */
  function calm(S, B, dt) {
    const h = S.hero; B.sad = app(B.sad, B.phase === 4 ? 1 : 0, dt * 0.8); B.mouth.open = app(B.mouth.open, 0, dt * 2);
    if (B.phase === 4) { B.near = S.phase === 'play' && Math.abs(h.x - (B.x + 40)) < 230 && h.onGround && B.t > 1.2; if (B.near) { S.sign = { text: 'Deliver the letter', icon: 'letter', boss: true, x: B.x + 40, y: B.floor }; h.swatBuf = 0; if (S.input.pressed.a || S.input.pressed.x) { B.phase = 5; go(B, 'letter'); S.phase = 'cutscene'; S.phaseT = 0; h.vx = 0; h.vy = 0; h.jumping = false; h.umbOn = false; h.face = 1; S.emit('bossLetter', h.x, h.y); } } }
    else if (B.phase === 5) { if (B.t > 1.2 && S.input.pressed.a) deliver(S); } else if (B.phase === 6) { if (B.t > 3.2 && S.phase === 'cutscene') { S.emit('bossDone', B.x, B.headY); S.finish(); } }
  }
  function deliver(S) { const B = S.boss; if (B.phase !== 5) return; B.phase = 6; go(B, 'rain'); S.emit('bossEnd', B.headX, B.headY); }
  LS.Boss = { create, step, wind, bell, deliver, reset, respawn, jumpTo };
})(typeof window !== 'undefined' ? window : globalThis);
