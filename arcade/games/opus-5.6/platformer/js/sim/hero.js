/* Pim: running, jumping, gliding, swatting, bouncing, swimming. All feel numbers live here (keep DESIGN.md "Numbers" in sync). */
(function (root) {
  'use strict';
  const LS = (root.LS = root.LS || {});
  const Ph = LS.Phys, T = 64;
  const N = (LS.HeroNum = {
    W: 34, H: 62, run: 512, acc: 4600, dec: 6000, turn: 8000, airAcc: 3600, airDec: 1800,
    jump: 1150, gUp: 3000, gDown: 4600, apexV: 130, apexG: 0.5, cut: 0.45, minJump: 0.05, maxFall: 1120, coyote: 0.1, buffer: 0.13, touchCoyote: 0.03, touchBuffer: 0.05, // a glass button gives no click to feel, so presses there come a little later and less even
    head: 14, foot: 12, glideFall: 135, glideFallAssist: 95, glideRun: 450, umbOpen: 0.08, autoGlide: 0.25, autoDrop: 80, windSteer: 230, windAcc: 2400,
    awning: 1350, awningHeld: 1620, stomp: 880, stompHeld: 1230, late: 0.12,
    swim: 340, swimAcc: 2000, swimDrag: 900, stroke: 620, strokeCd: 0.36, sink: 26, waterJump: 1080, air: 22, airHurt: 3,
    swat: 0.14, swatCd: 0.28, swatBuf: 0.1, swatReach: 96, inv: 1.4, hurtLock: 0.24, knockX: 330, knockY: 430,
  });
  const app = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));

  function create(S, x, y) {
    return { x, y, px: x, py: y, vx: 0, vy: 0, w: N.W, h: N.H, face: 1, onGround: false, state: 'idle', stT: 0, hearts: 4, maxHearts: 4, inv: 0, air: 1, inWater: false, submerged: false, umb: 0, umbOn: false, swatT: 0, swatCd: 0, swatAnim: 0, swatBuf: 0, swatSet: null,
      squash: 0, squashV: 0, coyote: 0, buffer: 0, jumping: false, jumpT: 0, bounceT: 9, bounceHeld: 0, hurtT: 0, strokeCd: 0, strokeT: 0, ride: null, stepD: 0, landT: 9, landV: 0, airWarn: 0, waterCoy: 0, idleT: 0, baseY: y, mx: 0, my: 0, skidOn: false, wind: null, fallFrom: y };
  }
  const kick = (h, v) => { h.squash = v; h.squashV = 0; };

  function bounce(S, v, held, kind) {
    const h = S.hero, up = h.jumpHeld || h.buffer > 0;
    h.vy = -(up ? held : v); h.onGround = false; h.jumping = false; h.umbOn = false; h.bounceT = 0; h.bounceHeld = up ? 0 : held - v; h.buffer = 0; h.coyote = 0; h.ride = null; h.fallFrom = h.baseY = h.y;
    h.bounceKind = kind; kick(h, 0.3);
    S.emit('bounce', h.x, h.y, { kind, high: up });
  }

  function step(S, inp, dt) {
    const h = S.hero, A = S.assist, pr = inp.pressed || {}, rl = inp.released || {};
    let mx = inp.moveX || 0, my = inp.moveY || 0;
    h.jumpHeld = !!inp.a;
    h.inv = Math.max(0, h.inv - dt); h.hurtT = Math.max(0, h.hurtT - dt); h.swatCd = Math.max(0, h.swatCd - dt); h.swatBuf = Math.max(0, h.swatBuf - dt); h.strokeCd = Math.max(0, h.strokeCd - dt);
    h.buffer = Math.max(0, h.buffer - dt); h.bounceT += dt; h.landT += dt; h.waterCoy = Math.max(0, h.waterCoy - dt); h.jumpT += dt;
    if (h.hurtT > 0) { mx = 0; my = 0; }
    h.mx = mx; h.my = my;
    if (mx && !(h.swatT > 0)) h.face = Math.sign(mx);

    // ---- water?
    const chest = Ph.isWater(S, h.x, h.y - 34), wasIn = h.inWater, hd = Ph.isWater(S, h.x, h.y - h.h + 16);
    h.inWater = chest || (wasIn && Ph.isWater(S, h.x, h.y - 22)); h.submerged = h.inWater && hd;
    if (h.inWater && !wasIn) { S.emit('splash', h.x, Ph.waterTop(S, h.x, h.y - 24), { v: Math.abs(h.vy) }); h.vy *= 0.45; h.vx *= 0.8; h.umbOn = false; h.onGround = false; h.ride = null; h.jumping = false; }
    if (!h.inWater && wasIn) { S.emit('surface', h.x, h.y - 30); h.waterCoy = 0.14; }

    // ---- riding a mover: it carries you, walls and ceilings still win
    if (h.ride) {
      const r = h.ride, on = !r.gone && h.x + h.w / 2 > r.x - r.w / 2 && h.x - h.w / 2 < r.x + r.w / 2;
      if (on && h.onGround) { const dx = r.x - r.px, dy = r.y - h.y; Ph.move(S, h, dx, 0); if (dy < 0) { const m = Ph.move(S, h, 0, dy, { oneway: false }); if (m.ceil) { h.ride = null; h.onGround = false; } } else if (!Ph.boxHits(S, h.x, r.y, h.w, h.h)) h.y = r.y; }
      else h.ride = null;
    }

    if (pr.a && h.hurtT <= 0 && !(S.boss && S.boss.near)) h.buffer = N.buffer + (A.touch ? N.touchBuffer : 0);
    if (pr.x) h.swatBuf = N.swatBuf;
    if (h.inWater) swim(S, h, inp, mx, my, dt); else air(S, h, inp, mx, my, dt, A);

    // ---- umbrella swing
    if (h.swatBuf > 0 && h.swatCd <= 0 && h.hurtT <= 0) { h.swatBuf = 0; h.swatT = N.swat; h.swatCd = N.swatCd; h.swatAnim = 0.26; h.swatSet = new Set(); if (mx) h.face = Math.sign(mx); S.emit('swat', h.x, h.y - 36, { face: h.face }); }
    if (h.swatT > 0) { h.swatT = Math.max(0, h.swatT - dt); S.swatBox = { x0: h.face > 0 ? h.x - 14 : h.x - 17 - N.swatReach, x1: h.face > 0 ? h.x + 17 + N.swatReach : h.x + 14, y0: h.y - 96, y1: h.y + 8 }; } else S.swatBox = null;
    h.swatAnim = Math.max(0, h.swatAnim - dt);

    // ---- squash spring, animation state
    h.squashV += (-420 * h.squash - 24 * h.squashV) * dt; h.squash += h.squashV * dt;
    h.umb = app(h.umb, h.umbOn ? 1 : 0, dt / N.umbOpen);
    animate(S, h, mx, dt);
  }

  function air(S, h, inp, mx, my, dt, A) {
    const pr = inp.pressed || {}, wind = S.windAt(h.x, h.y - 34), wasGround = h.onGround;
    h.wind = wind;
    // horizontal
    const open = h.umbOn && h.umb > 0.4;
    let max = open ? N.glideRun : N.run, target = mx * max;
    if (open && wind) { target = wind.ax * T + mx * N.windSteer; h.vx = app(h.vx, target, N.windAcc * dt); }
    else if (h.hurtT > 0) h.vx = app(h.vx, 0, 500 * dt);
    else {
      const fast = Math.abs(h.vx) > max && Math.sign(h.vx) === Math.sign(target || h.vx);
      let a;
      if (h.onGround) a = !mx ? N.dec : Math.sign(target) !== Math.sign(h.vx) && Math.abs(h.vx) > 8 ? N.turn : N.acc;
      else a = !mx ? N.airDec : fast ? 700 : Math.sign(target) !== Math.sign(h.vx) ? N.airAcc * 1.25 : N.airAcc;
      h.vx = app(h.vx, target, a * dt);
      if (wind && !h.onGround) h.vx += wind.ax * T * 0.9 * dt;
    }
    // jump: buffered, with coyote time; down + jump falls through thin platforms
    if (h.onGround) h.coyote = N.coyote + (A.touch ? N.touchCoyote : 0); else h.coyote = Math.max(0, h.coyote - dt);
    if (h.buffer > 0 && (h.onGround || h.coyote > 0 || h.waterCoy > 0)) {
      const thin = h.onGround && (h.ride || Ph.groundUnder(S, h.x, h.y, h.w) === 'oneway');
      if (inp.down && my > 0.5 && thin) { h.y += 3; h.buffer = 0; h.coyote = 0; h.onGround = false; h.ride = null; h.vy = 120; S.emit('drop', h.x, h.y); }
      else {
        h.vy = -N.jump; if (h.ride) { h.vx += h.ride.vx; if (h.ride.vy < 0) h.vy += h.ride.vy * 0.6; }
        h.jumping = true; h.jumpT = 0; h.onGround = false; h.coyote = h.buffer = h.waterCoy = 0; h.ride = null; h.fallFrom = h.y; kick(h, 0.26); S.emit('jump', h.x, h.y);
        h.jumpHeld = !!inp.a || !!pr.a;
      }
    } else if (pr.a && !h.onGround && h.hurtT <= 0) {
      if (h.bounceT < N.late && h.bounceHeld > 0) { h.vy -= h.bounceHeld; h.bounceHeld = 0; h.buffer = 0; } // jump pressed a moment after the bounce still counts
      else { h.umbOn = true; h.wantGlide = true; S.emit('glideOpen', h.x, h.y - 60); }
    }
    // still holding jump while falling below where the jump began, or while sinking into an updraft: the umbrella opens by itself (kind to newcomers, never on a normal hop or an awning)
    h.fallT = !h.onGround && h.vy > 0 && h.jumpHeld && !h.umbOn && h.hurtT <= 0 ? (h.fallT || 0) + dt : 0;
    if (h.onGround) h.baseY = h.y;
    if (wind && wind.ay < 0 ? h.fallT > 0.1 : h.fallT > N.autoGlide && h.y > h.baseY + N.autoDrop) { h.umbOn = true; h.fallT = 0; S.emit('glideOpen', h.x, h.y - 60, { auto: true }); }
    if (!h.jumpHeld) { if (h.umbOn) { h.umbOn = false; S.emit('glideClose', h.x, h.y - 60); } if (h.jumping && h.vy < 0 && h.jumpT >= N.minJump) { h.vy *= N.cut; h.jumping = false; } }
    // vertical
    const fallMax = A.longglide ? N.glideFallAssist : N.glideFall;
    if (open && wind && wind.ay !== null) h.vy = app(h.vy, wind.ay * T + my * 100, (h.vy > wind.ay * T ? 3400 : 1500) * dt);
    else if (open && h.vy > fallMax) h.vy = app(h.vy, fallMax, 7600 * dt);
    else {
      let g = h.vy < 0 ? N.gUp : N.gDown;
      if (h.jumpHeld && Math.abs(h.vy) < N.apexV) g *= N.apexG;
      if (open && h.vy >= 0) g *= 0.5;
      h.vy = Math.min(h.vy + g * dt, open ? Math.max(fallMax, h.vy) : N.maxFall);
    }
    if (!wasGround && h.vy < 0) h.fallFrom = Math.min(h.fallFrom, h.y);
    // move
    if (wasGround && h.vy > 0 && h.vy < 200) h.vy = 60;
    const v = h.vy, m = Ph.move(S, h, h.vx * dt, h.vy * dt, { head: N.head, foot: !wasGround && h.vy > -260 ? N.foot : 0, dir: Math.sign(h.vx), surfaces: S.surfs });
    if (m.left || m.right) { h.wall = m.left ? -1 : 1; h.vx = 0; } else h.wall = 0;
    if (m.ceil) { h.vy = Math.max(h.vy, 0); h.jumping = false; S.emit('bonk', h.x, h.y - h.h); }
    h.onGround = m.floor;
    if (m.floor) {
      const s = m.surface;
      if (s && (s.type === 'awning' || s.type === 'net')) { s.squish = 1; s.hitX = h.x; h.y = s.y - 0.5; if (s.type === 'net') bounce(S, N.awning * 0.93, N.awningHeld * 0.95, 'net'); else bounce(S, N.awning, N.awningHeld, 'awning'); return; }
      h.vy = 0; h.jumping = false; h.umbOn = false; h.ride = s;
      if (s && !wasGround) s.stood = true; if (s && s.type === 'crumble') s.stood = true;
      if (!wasGround) { h.landT = 0; h.landV = v; if (v > 260) { kick(h, -Math.min(0.34, v / 3200)); S.emit('land', h.x, h.y, { v }); } }
      h.fallFrom = h.y;
    } else h.ride = null;
    h.air = Math.min(1, h.air + dt * 1.4);
  }

  function swim(S, h, inp, mx, my, dt) {
    const pr = inp.pressed || {}, cur = S.currentAt(h.x, h.y - 32), cx = cur ? cur.ax * T : 0, cy = cur ? cur.ay * T : 0;
    h.wind = null; h.coyote = 0; h.ride = null; h.jumping = false; if (h.umbOn) h.umbOn = false;
    const len = Math.hypot(mx, my), k = len > 1 ? 1 / len : 1;
     const top = Ph.waterTop(S, h.x, h.y - 24), open = !Ph.isWater(S, h.x, top - 6) && !Ph.solidAt(S, h.x, top - 6), atTop = open && h.y - h.h < top + 20, // rock above the water is no surface
      idle = !mx && !my;
    let tx = mx * k * N.swim + cx, ty = my * k * N.swim + cy + (idle ? (open && h.y - top < 230 ? -90 : N.sink) : 0); // near the surface Pim bobs up, deeper down Pim hangs almost still
    if (atTop && !(my > 0.2)) ty = app(0, (top + 40 + Math.sin(S.time * 2.4) * 3 - h.y) * 7, 170); // float with the head out
    const over = Math.hypot(h.vx - cx, h.vy - cy) > N.swim + 10, a = idle ? N.swimDrag : over ? 1100 : N.swimAcc;
    if (h.hurtT <= 0) { h.vx = app(h.vx, tx, a * dt); h.vy = app(h.vy, ty, (h.vy > 500 ? 3200 : a) * dt); } else { h.vx = app(h.vx, 0, 500 * dt); h.vy = app(h.vy, 0, 500 * dt); }
    if (h.buffer > 0 && h.hurtT <= 0) {
      if (atTop && !(my > 0.4)) { h.vy = -N.waterJump; h.buffer = 0; h.jumping = true; h.jumpT = 0; h.fallFrom = h.y; kick(h, 0.26); S.emit('splash', h.x, top, { v: 500, out: true }); S.emit('jump', h.x, h.y, { water: true }); h.waterJump = 0.2; }
      else if (h.strokeCd <= 0) { let dx = mx, dy = my; if (idle) dy = -1; const l = Math.hypot(dx, dy) || 1; h.vx = (dx / l) * N.stroke + cx * 0.5; h.vy = (dy / l) * N.stroke + cy * 0.5; h.strokeCd = N.strokeCd; h.strokeT = 0.26; h.buffer = 0; kick(h, 0.2); S.emit('stroke', h.x, h.y - 32); }
    }
    const wasGround = h.onGround, m = Ph.move(S, h, h.vx * dt, h.vy * dt, { head: N.head, foot: 0, dir: Math.sign(h.vx), surfaces: [] , oneway: my < 0.3 });
    if (m.left || m.right) h.vx = 0; if (m.ceil || m.floor) h.vy = 0; h.onGround = m.floor; if (m.floor && !wasGround) h.landT = 0;
    // air
    if (h.submerged && !A_noair(S)) {
      const before = h.air; h.air = Math.max(0, h.air - dt / N.air);
      if (before > 0.3 && h.air <= 0.3) S.emit('airLow', h.x, h.y - 40, { level: 1 });
      if (h.air < 0.3) { h.airWarn += dt; if (h.airWarn > (h.air < 0.12 ? 0.6 : 1.1)) { h.airWarn = 0; S.emit('airLow', h.x, h.y - 40, { level: h.air < 0.12 ? 2 : 1, tick: true }); } }
      if (h.air <= 0) { h.drownT = (h.drownT || 0) + dt; if (h.drownT > N.airHurt) { h.drownT = 0; hurt(S, h.x, 'air', { soft: true }); } } else h.drownT = 1.2;
    } else { const b = h.air; h.air = Math.min(1, h.air + dt * 1.6); if (b < 0.98 && h.air >= 0.98) S.emit('airFull', h.x, h.y - 40); }
  }
  const A_noair = (S) => !!S.assist.noair;

  /* Damage. opt.soft: no knock-back. opt.back: hazards and pits, back to the last safe ground. */
  function hurt(S, srcX, kind, opt = {}) {
    const h = S.hero;
    if (S.phase !== 'play' || (h.inv > 0 && !opt.back)) return false;
    const free = h.inv > 0 || (kind === 'pit' && S.assist.nopit); // knocked into a pit or thorns by the last hit: that is one mistake, not two
    if (!free) h.hearts--;
    S.emit('hurt', h.x, h.y - 32, { kind, hearts: h.hearts, free }); S.hitstop = 0.07; S.cam.addShake(kind === 'pit' ? 4 : 9);
    h.umbOn = false; h.inv = N.inv; h.jumping = false; h.swatT = 0;
    if (h.hearts <= 0) { S.die(kind); return true; }
    if (opt.back) { S.phase = 'respawn'; S.phaseT = 0; h.vx = 0; return true; }
    if (!opt.soft) { const d = Math.sign(h.x - srcX) || -h.face; h.vx = d * N.knockX; h.vy = -N.knockY * (h.inWater ? 0.4 : 1); h.hurtT = N.hurtLock; h.onGround = false; h.ride = null; kick(h, -0.2); }
    return true;
  }

  function animate(S, h, mx, dt) {
    let s;
    const sp = Math.abs(h.vx);
    if (h.hurtT > 0) s = 'hurt'; else if (h.swatAnim > 0) s = 'swat';
    else if (h.inWater) { h.strokeT = Math.max(0, h.strokeT - dt); s = h.strokeT > 0 ? 'stroke' : h.onGround && !h.submerged ? (sp > 20 ? 'run' : 'idle') : 'swim'; }
    else if (h.onGround) { const skid = mx && Math.sign(mx) !== Math.sign(h.vx) && sp > 140; if (skid && !h.skidOn) S.emit('skid', h.x, h.y, { face: h.face }); h.skidOn = skid; s = skid ? 'skid' : sp > 24 && !h.wall ? 'run' : h.landT < 0.12 ? 'land' : 'idle'; }
    else if (h.umbOn) s = 'glide'; else if (h.vy < 0) s = h.bounceT < 0.45 ? 'bounce' : 'jump'; else s = 'fall';
    if (s === 'run' && h.onGround) { h.stepD += sp * dt; if (h.stepD > 86) { h.stepD = 0; S.emit('step', h.x, h.y, { mat: S.matAt(h.x, h.y + 4) }); } } else h.stepD = 50;
    if (s !== h.state) { h.state = s; h.stT = 0; } else h.stT += dt;
    h.idleT = s === 'idle' ? h.idleT + dt : 0;
  }
  LS.Hero = { create, step, hurt, bounce, app };
})(typeof window !== 'undefined' ? window : globalThis);
