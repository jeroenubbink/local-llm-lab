/* EMBERLING — src/entities.js
   The world (tiles + water + prerendered level layer) and everything that
   moves in it: Pip, the creatures, the hazards, the pickups, the projectiles
   and VOLTRAX the Storm Moth.

   Everything steps at a fixed 60 Hz, so the constants below are in
   pixels-per-frame and pixels-per-frame-per-frame.
*/
(function (PL) {
  'use strict';

  var T = 16;                       // tile size
  var V = PL.util, M = Math;
  var clamp = V.clamp, lerp = V.lerp, rand = V.rand, randi = V.randi, pick = V.pick, sign = V.sign, TAU = V.TAU;

  /* Feel notes (round 2). The numbers below are tuned around three rules:
       - you should never lose a jump to a timing window you could not feel,
         so coyote time and input buffering are both ~0.15 s;
       - the top of a jump is where you steer, so gravity is lighter there and
           heavier on the way down (a fast fall reads as "committed");
       - being hit is a setback, not a trip back down the level.
  */
  var PHYS = {
    GRAV: 0.55, GRAV_FALL: 0.76, GRAV_APEX: 0.30, APEX: 1.45, MAXFALL: 12.4,
    RUN: 2.58, ACCEL: 0.66, AIR_ACCEL: 0.46, AIR_TURN: 0.86, FRIC: 0.55, AIRFRIC: 0.10,
    JUMP: 8.5, JUMP_CUT: 0.42, DJUMP: 7.6,
    COYOTE: 8, BUFFER: 10,        // 0.13 s of late jumps, 0.17 s of early ones
    DASH_V: 6.4, DASH_T: 11, DASH_CD: 24,
    STOMP: 8.2, KNOCK: 3.4, KNOCK_UP: 4.0, HURT_T: 14,
    INV: 92,                      // invulnerable frames after a hit (1.5 s)
    HEARTS: 4,                    // hearts on a fresh run; lanterns top back up to this
    CORNER: 7,                    // px a falling corner snap can lift you over a lip
    W_GRAV: 0.16, W_MAX: 2.4, W_SWIM: 3.0, W_RUN: 1.9, W_DRAG: 0.90,
    BREATH: 250,                  // frames of air in the lungs
    GLIDE: 0.16                   // fall clamp while gliding (Wind Step)
  };
  PL.PHYS = PHYS;

  var SOLID = { '#': 1, '>': 1, '<': 1, 'K': 1 };
  var HAZARD = { '^': 1 };

  /* ======================= WORLD ======================= */
  function World(level) {
    this.L = level;
    this.w = level.w; this.h = level.h;
    this.pxW = level.w * T; this.pxH = level.h * T;
    this.frame = 0;
    this.crumble = {};             // key -> {t: framesLeft, gone:bool, back:frames}
    this.solids = [];              // moving platforms + pistons
    this.pools = [];
    this.winds = [];
    this.currents = [];
    this.air = [];
    this.ents = [];                // enemies + pickups + props (drawn & updated)
    this.shots = [];
    this.tideY = 1e9;
    this.windX = 0;
    this.anim = [];                // tiles that need live drawing
    this.parts = new V.Particles();
    this.bolts2 = [];              // boss lightning columns
    this.done = false;
    this.motes = 0; this.motesTotal = 0;
    this.checkpoints = [];
    this.spawn = { x: 2 * T, y: 2 * T };
    this.exit = null;
    this.boss = null;
    this.walls = [];               // boss arena barriers
  }

  World.prototype.tile = function (tx, ty) {
    if (ty >= this.h) return '.';            // off the bottom: nothing to land on
    if (tx < 0 || ty < 0 || tx >= this.w) return '#';
    return this.L.g[ty][tx];
  };
  World.prototype.partsAt = function () { return this.parts; };
  World.prototype.isSolid = function (tx, ty) {
    var c = this.tile(tx, ty);
    if (SOLID[c]) return true;
    if (c === 'x') { var s = this.crumble[ty * this.w + tx]; return !(s && s.gone); }
    return false;
  };
  World.prototype.isHazard = function (tx, ty) { return !!HAZARD[this.tile(tx, ty)]; };

  World.prototype.build = function () {
    var L = this.L, self = this;
    for (var y = 0; y < this.h; y++) for (var x = 0; x < this.w; x++) {
      var c = L.g[y][x], px0 = x * T, py0 = y * T;
      switch (c) {
        case 'S': this.spawn = { x: px0 + 3, y: py0 + 4 }; break;
        case 'X': this.exit = new Shard(px0 + T / 2, py0 + T / 2); break;
        case 'P': this.checkpoints.push(new Lantern(px0 + T / 2, py0 + T)); break;
        case 'm': this.motesTotal++; this.ents.push(new Mote(px0 + T / 2, py0 + T / 2)); break;
        case '$': this.ents.push(new Core(px0 + T / 2, py0 + T / 2)); break;
        case 'g': this.ents.push(new Rind(px0, py0)); break;
        case 'b': this.ents.push(new Bat(px0, py0)); break;
        case 'n': this.ents.push(new Burr(px0, py0)); break;
        case 'd': this.ents.push(new Drone(px0, py0)); break;
        case 'j': this.ents.push(new Bell(px0, py0)); break;
        case 'c': this.ents.push(new Cap(px0, py0)); break;
        case '*': break;                 // deco, painted into the static layer
        case '>': case '<': this.anim.push({ x: x, y: y, k: 'conv', d: c === '>' ? 0 : 1 }); break;
        case 'x': this.anim.push({ x: x, y: y, k: 'crumb' }); break;
      }
    }
    // props
    L.props.forEach(function (p) {
      if (p.t === 'plat') self.solids.push(new Mover(p));
      else if (p.t === 'piston') self.solids.push(new Piston(p));
      else if (p.t === 'steam') self.ents.push(new Steam(p));
      else if (p.t === 'gear') self.ents.push(new Gear(p));
      else if (p.t === 'bolt') self.ents.push(new Bolt(p));
      else if (p.t === 'wind') self.winds.push(p);
      else if (p.t === 'current') self.currents.push(p);
      else if (p.t === 'pool') self.pools.push({ x: p.x * T, y: p.y * T, w: p.w * T, h: p.h * T, sy: p.y * T });
      else if (p.t === 'air') self.air.push(new AirPocket(p.x * T + T / 2, p.y * T + T / 2));
      else if (p.t === 'sign') self.ents.push(new Sign(p));
      else if (p.t === 'boss') { self.boss = new Boss(p); self.arena = p.arena; }
    });
    this.checkpoints.sort(function (a, b) { return a.x - b.x; });
    this.render = prerenderLevel(this);
    return this;
  };

  World.prototype.tideUpdate = function () {
    var t = this.L.meta.tide;
    if (t) this.tideY = (t.midY + Math.sin(this.frame * TAU / t.period) * t.amp) * T;
    else this.tideY = 1e9;
    var ty = this.tideY;
    for (var i = 0; i < this.pools.length; i++) {
      var p = this.pools[i];
      p.sy = Math.max(p.y, ty);
      p.dry = p.sy >= p.y + p.h - 2;
    }
    var w = this.L.meta.wind;
    this.windX = w ? Math.sin(this.frame * TAU / w.period) * w.amp : 0;
    this.tideRise = t ? Math.cos(this.frame * TAU / t.period) : 0;
  };
  World.prototype.inWater = function (px, py) {
    for (var i = 0; i < this.pools.length; i++) {
      var p = this.pools[i];
      if (p.dry) continue;
      if (px >= p.x && px <= p.x + p.w && py >= p.sy && py <= p.y + p.h) return true;
    }
    return false;
  };
  World.prototype.waterAt = function (px, py) {
    for (var i = 0; i < this.pools.length; i++) {
      var p = this.pools[i];
      if (p.dry) continue;
      if (px >= p.x && px <= p.x + p.w && py >= p.sy && py <= p.y + p.h) return p;
    }
    return null;
  };
  /** wind/current acceleration for a body at (px,py) with size w,h */
  World.prototype.zoneAccel = function (px, py, w, h, inWater) {
    var ax = this.windX, ay = 0, cx = px + w / 2, cy = py + h / 2, i, z;
    for (i = 0; i < this.winds.length; i++) {
      z = this.winds[i];
      if (cx > z.x * T && cx < (z.x + z.w) * T && cy > z.y * T && cy < (z.y + z.h) * T) {
        ax += z.fx; ay += z.fy || 0;
      }
    }
    if (inWater) for (i = 0; i < this.currents.length; i++) {
      z = this.currents[i];
      if (cx > z.x * T && cx < (z.x + z.w) * T && cy > z.y * T && cy < (z.y + z.h) * T) { ax += z.fx; ay += z.fy; }
    }
    return { x: ax, y: ay };
  };

  World.prototype.stepCrumble = function () {
    for (var k in this.crumble) {
      var s = this.crumble[k];
      if (s.gone) {
        s.back--;
        if (s.back <= 0) { s.gone = false; s.t = 0; }
      } else if (s.t > 0) {
        s.t--;
        if (s.t <= 0) {
          s.gone = true; s.back = 260;
          var tx = (+k) % this.w, ty = Math.floor((+k) / this.w);
          V.burstAt(this, tx * T + 8, ty * T + 4, 12, { col: ['#8d7b84', '#5a4a52', '#3a2f3a'], smax: 2.4, g: 0.22, lmax: 46 });
          PL.audio.sfx('crumble');
        }
      }
    }
  };
  World.prototype.touchCrumble = function (tx, ty) {
    var k = ty * this.w + tx, s = this.crumble[k];
    if (!s) { s = this.crumble[k] = { t: 46, gone: false, back: 0 }; PL.audio.sfx('crumble'); }
    else if (!s.gone && s.t > 20) s.t = 20;
  };

  /* ---------- AABB helper against the tile grid ---------- */
  function hitsSolid(W, x, y, w, h, dyn) {
    var x0 = Math.floor(x / T), x1 = Math.floor((x + w - 0.01) / T);
    var y0 = Math.floor(y / T), y1 = Math.floor((y + h - 0.01) / T);
    for (var ty = y0; ty <= y1; ty++) for (var tx = x0; tx <= x1; tx++) {
      if (W.isSolid(tx, ty)) return { tx: tx, ty: ty };
    }
    if (dyn) for (var i = 0; i < dyn.length; i++) {
      var s = dyn[i];
      if (s.dead) continue;
      if (x < s.x + s.w && x + w > s.x && y < s.y + s.h && y + h > s.y) return { dyn: s };
    }
    return null;
  }
  World.prototype.dyn = function () { return this.solids.concat(this.walls); };
  World.prototype.hits = function (x, y, w, h) { return hitsSolid(this, x, y, w, h, this.dyn()); };

  /* ======================= PLAYER ======================= */
  function Player(W, g) {
    this.W = W; this.g = g;
    this.w = 9; this.h = 12;
    this.reset(W.spawn.x, W.spawn.y, 90);
    this.spawn = { x: W.spawn.x, y: W.spawn.y };
    this.ability = 1;              // 1 jump, 2 +double, 3 +dash, 4 +windstep
    this.anim = 0; this.frameName = 'idle'; this.animFrame = 0;
    this.steps = 0; this.dropT = 0; this.onOneWay = false; this.wasOn = false;
    this.landV = 0; this.ride = null;
  }
  Player.prototype.reset = function (x, y, inv) {
    this.x = x; this.y = y; this.vx = 0; this.vy = 0;
    this.onGround = false; this.coyote = 0; this.buf = 0;
    this.jumps = 0; this.dashT = 0; this.dashCd = 0; this.dashDir = 1;
    this.face = 1; this.inv = inv == null ? 0 : inv; this.hurtT = 0; this.dead = false;
    this.breath = PHYS.BREATH; this.submerged = false; this.swimT = 0;
    this.glide = 0; this.ride = null;
    this.combo = 0; this.comboT = 0; this.land = 0; this.wetT = 0;
    this.squash = 0; this.stretch = 0;
    this.deadT = 0;
  };
  Player.prototype.can = function (n) { return this.ability >= n; };
  Player.prototype.centerX = function () { return this.x + this.w / 2; };
  Player.prototype.centerY = function () { return this.y + this.h / 2; };
  Player.prototype.feetY = function () { return this.y + this.h; };
  Player.prototype.rect = function () { return { x: this.x, y: this.y, w: this.w, h: this.h }; };
  /** What can actually be hit: a little smaller than the collision box, so a
      sprite that overhangs the box no longer catches teeth or teeth-less
      corners on your behalf. */
  Player.prototype.hurtRect = function () {
    return { x: this.x + 2, y: this.y + 1, w: this.w - 4, h: this.h - 2 };
  };

  /* A hit costs a HEART and a moment of control. It does not send you back to
     the lantern, and it does not cost you the ground you earned: that is what
     the lanterns, pits, pistons and drowning are for. Everything on one screen,
     everything visible: hearts, a flash, a shove, and a second of grace. */
  Player.prototype.hurt = function (fromX, kind) {
    if (this.inv > 0 || this.dead || this.g.state !== 'play') return;
    var g = this.g;
    var away = sign(this.centerX() - fromX) || -this.face;
    this.inv = PHYS.INV; this.hurtT = PHYS.HURT_T;
    this.vx = away * PHYS.KNOCK;
    this.vy = -PHYS.KNOCK_UP;
    this.dashT = 0; this.dashCd = Math.max(this.dashCd, 18);
    this.jumps = Math.min(this.jumps, 1);
    if (g.assistGod) {
      // assist mode: the hit still lands, it just never takes anything
      g.flash = 3; g.shakeQ(3, 8);
      PL.audio.sfx('thud');
      V.burstAt(this.W, this.centerX(), this.centerY(), 6, { col: ['#c9a8ff', '#ffe9a0'], smax: 2, g: 0.1, lmax: 22, shape: 'spark' });
      return;
    }
    g.lives--;
    g.flash = 14; g.shakeQ(5, 18); g.hitStop = 7; g.hurtPulse = 26;
    PL.audio.sfx(kind === 'shot' ? 'thud' : 'hurt');
    V.burstAt(this.W, this.centerX(), this.centerY(), 16, { col: ['#ff6a4a', '#ffb14a', '#ffe9a0'], smax: 3, g: 0.18, lmax: 34, shape: 'spark' });
    V.burstAt(this.W, this.centerX(), this.centerY(), 1, { shape: 'ring', col: '#ff6a4a', size: 13, g: 0, lmax: 24, drag: 1 });
    g.comboBreak();
    this.squash = 0.9;
    if (g.lives <= 0) { g.lives = 0; this.die('hearts'); }
  };
  /* Pit, crush, drowned, or the last heart gone: the lantern walks you back. */
  Player.prototype.die = function (cause) {
    if (this.dead) return;
    this.dead = true; this.deadT = 0;
    var g = this.g;
    if (cause !== 'hearts') g.lives--;
    g.levelDeaths++; g.runDeaths++;
    g.flash = 8; g.shakeQ(7, 26); g.hitStop = 5; g.hurtPulse = 30;
    PL.audio.sfx('death');
    V.burstAt(this.W, this.centerX(), this.centerY(), 34, { col: ['#ffd257', '#ff8a2a', '#ff5a3a', '#fff6c8'], smax: 4.2, g: 0.14, lmax: 60, shape: 'spark' });
    V.burstAt(this.W, this.centerX(), this.centerY(), 1, { shape: 'ring', col: '#ffd257', size: 16, g: 0, lmax: 34, drag: 1 });
    if (g.lives <= 0) { g.lives = 0; g.setState('gameover'); }
    else {
      g.respawnT = 46;
      g.banner(cause === 'drown' ? 'UP FOR AIR' :
        cause === 'crush' ? 'CRUSHED' : 'BACK TO THE LANTERN', '#ff9a8a');
    }
  };

  Player.prototype.touchingWall = function () {
    var W = this.W;
    var y0 = Math.floor((this.y + 2) / T), y1 = Math.floor((this.y + this.h - 2) / T);
    var lx = Math.floor((this.x - 1) / T), rx = Math.floor((this.x + this.w) / T);
    for (var ty = y0; ty <= y1; ty++) if (W.isSolid(lx, ty) || W.isSolid(rx, ty)) return true;
    return false;
  };

  Player.prototype.update = function (g) {
    var W = this.W, inp = PL.input;
    if (this.dead) {
      this.deadT++;
      this.vy = Math.min(this.vy + PHYS.GRAV, PHYS.MAXFALL);
      this.x += this.vx; this.y += this.vy; this.vx *= 0.96;
      return;
    }
    if (this.inv > 0) this.inv--;
    if (this.hurtT > 0) this.hurtT--;
    if (this.land > 0) this.land--;
    // squash and stretch ease back to square every frame
    this.squash = this.squash > 0.02 ? this.squash * 0.82 : 0;
    this.stretch = this.stretch > 0.02 ? this.stretch * 0.86 : 0;
    if (this.comboT > 0) { this.comboT--; if (!this.comboT) this.combo = 0; }

    var head = this.submerged, wet = W.inWater(this.centerX(), this.centerY() + 2);
    var wasSub = this.submerged;
    this.submerged = W.inWater(this.centerX(), this.y + 3);
    if (!wasSub && this.submerged) { PL.audio.sfx('splash'); V.burstAt(W, this.centerX(), this.y + 2, 10, { col: '#bdf0ff', smax: 2.2, g: 0.16, lmax: 30, oy: 2 }); this.wetT = 20; }
    if (wasSub && !this.submerged && this.breath < PHYS.BREATH) { PL.audio.sfx('surface'); V.burstAt(W, this.centerX(), this.y, 8, { col: '#e6fbff', smax: 1.6, g: -0.05, lmax: 34 }); }

    // --- breath
    if (this.submerged) {
      this.breath--;
      if (this.breath % 26 === 0) V.burstAt(W, this.centerX() + this.face * 4, this.y + 2, 1, { col: '#cdeefb', shape: 'rect', size: 2, g: -0.06, lmax: 50, drag: 0.995 });
      if (this.breath <= 0) { this.die('drown'); return; }
      if (this.breath < 70 && this.breath % 40 === 0) PL.audio.sfx('breath');
    } else if (this.breath < PHYS.BREATH) {
      this.breath = Math.min(PHYS.BREATH, this.breath + 3);
    }
    for (var ai = 0; ai < W.air.length; ai++) {
      var ap = W.air[ai];
      if (!ap.gone && V.circRect(ap.x, ap.y, 15, this.x, this.y, this.w, this.h)) {
        if (this.breath < PHYS.BREATH) { PL.audio.sfx('bubble'); }
        this.breath = PHYS.BREATH;
      }
    }

    var inWater = wet || this.submerged;
    var ax = inp.axisX(), dir = ax !== 0 ? sign(ax) : 0;

    // --- input: jump buffering
    if (inp.hit('jump')) this.buf = PHYS.BUFFER;
    if (this.buf > 0) this.buf--;
    if (this.dashCd > 0) this.dashCd--;

    var maxRun = inWater ? PHYS.W_RUN : PHYS.RUN;
    if (this.dashT <= 0) {
      // turning around in mid-air is the one thing a platformer must never make
      // you fight, so reversing direction gets more grip than pressing on does
      var accel = this.onGround ? PHYS.ACCEL
        : (dir && dir !== sign(this.vx) ? PHYS.AIR_TURN : PHYS.AIR_ACCEL);
      accel *= inWater ? 0.55 : 1;
      if (dir) {
        this.vx = V.approach(this.vx, dir * maxRun, accel);
        this.face = dir;
      } else {
        this.vx = V.approach(this.vx, 0, (this.onGround ? PHYS.FRIC : PHYS.AIRFRIC) * (inWater ? 0.4 : 1));
      }
    }

    // --- jump / swim / double jump
    if (this.buf > 0) {
      if (inWater) {
        this.vy = V.approach(this.vy, -PHYS.W_SWIM, 1.1);
        this.vx += dir * 0.35;
        this.buf = 0; this.swimT = 8;
        V.burstAt(W, this.centerX(), this.feetY(), 3, { col: '#cdeefb', smax: 1.2, g: -0.04, lmax: 26 });
      } else if (this.onGround || this.coyote > 0) {
        this.vy = -PHYS.JUMP; this.onGround = false; this.coyote = 0; this.buf = 0;
        this.jumps = 1; this.land = 0; this.stretch = 0.7;
        PL.audio.sfx('jump');
        V.burstAt(W, this.centerX(), this.feetY(), 6, { col: '#ffe9a0', smax: 1.6, g: 0.1, lmax: 20, spread: 1.2, a: -Math.PI / 2 });
      } else if (this.can(2) && this.jumps < 2) {
        this.vy = -PHYS.DJUMP; this.jumps = 2; this.buf = 0; this.stretch = 0.85;
        PL.audio.sfx('double');
        W.doubleJumpFx = 14;
        V.burstAt(W, this.centerX(), this.feetY() - 2, 14, { col: ['#ffe9a0', '#ffb14a'], smax: 2.4, g: 0.05, lmax: 26, shape: 'ring', size: 8, drag: 1, g0: 0 });
        V.burstAt(W, this.centerX(), this.feetY() - 2, 8, { col: '#ffd257', smax: 2.2, g: 0.12, lmax: 24 });
      } else if (this.g.assist.climb && !inWater && this.vy > -0.5 && this.touchingWall()) {
        // assist: any wall becomes a ladder, for anyone who just wants to see
        // the rest of the game
        this.vy = -5.6; this.buf = 0; this.jumps = 1; this.stretch = 0.5;
        PL.audio.sfx('double');
        V.burstAt(W, this.centerX(), this.feetY(), 5, { col: '#c9a8ff', smax: 1.6, g: 0.06, lmax: 22 });
      }
    }
    // variable height
    if (!PL.input.down('jump') && this.vy < -PHYS.JUMP * PHYS.JUMP_CUT && this.dashT <= 0) {
      this.vy = -PHYS.JUMP * PHYS.JUMP_CUT;
    }

    // --- dash
    if (inp.hit('dash') && this.dashT <= 0 && this.dashCd <= 0 && !inWater) {
      var dd = dir || this.face;
      this.dashT = PHYS.DASH_T; this.dashCd = PHYS.DASH_CD; this.dashDir = dd;
      this.vx = dd * PHYS.DASH_V; this.vy = 0; this.stretch = 1;
      if (this.can(4)) this.jumps = Math.min(this.jumps, 1);   // Wind Step refunds the air jump
      PL.audio.sfx('dash');
      g.shakeQ(2, 8);
      for (var i = 0; i < 9; i++) {
        V.burstAt(W, this.centerX(), this.centerY(), 1, {
          col: ['#ffd257', '#ff8a2a', '#fff6c8'], a: Math.PI + (dd > 0 ? 0 : Math.PI),
          spread: 0.5, smin: 0.6, smax: 2.4, g: 0.02, lmax: 26, shape: 'spark', drag: 0.94
        });
      }
    }
    if (this.dashT > 0) {
      this.dashT--;
      this.vy = 0;
      this.vx = this.dashDir * PHYS.DASH_V * (0.55 + 0.45 * (this.dashT / PHYS.DASH_T));
      if (this.dashT % 2 === 0) {
        V.burstAt(W, this.centerX(), this.centerY(), 1, { col: ['#ffb14a', '#ffd257'], smin: 0.4, smax: 2, g: 0, lmax: 16, drag: 0.9 });
      }
    }

    // --- gravity / water buoyancy
    var dz = W.zoneAccel(this.x, this.y, this.w, this.h, inWater);
    if (inWater) {
      this.vy += PHYS.W_GRAV + dz.y;
      this.vy *= PHYS.W_DRAG;
      this.vx *= 0.985;
      if (this.vy > PHYS.W_MAX) this.vy = PHYS.W_MAX;
      if (this.swimT > 0) this.swimT--;
      this.jumps = 0;
    } else {
      // lighter at the top of the arc (that is where you steer), heavier on the
      // way down (so a fall looks and feels like a fall)
      var gv = PHYS.GRAV;
      if (this.vy > 0.05) gv = PHYS.GRAV_FALL;
      else if (this.vy > -PHYS.APEX && inp.down('jump')) gv = PHYS.GRAV_APEX;
      this.vy += gv + dz.y * 6;
      // Wind Step glide
      this.glide = 0;
      if (this.can(4) && !this.onGround && this.vy > 0 && PL.input.down('jump') && this.jumps >= 1) {
        this.glideT = (this.glideT || 0) + 1;
        this.glide = clamp(this.glideT / 8, 0, 1);      // eases in, so a tap does not look like a parachute
        this.vy = Math.min(this.vy, 2.0);
        if (this.glide >= 1 && this.animFrame % 3 === 0) {
          V.burstAt(W, this.centerX(), this.feetY(), 1, { col: '#cfe4ff', smin: 0.3, smax: 1, g: -0.02, lmax: 22, drag: 1 });
        }
      } else this.glideT = 0;
      if (this.vy > PHYS.MAXFALL) this.vy = PHYS.MAXFALL;
      this.vx += dz.x * 1.4;
      this.vx = clamp(this.vx, -6.5, 6.5);
    }

    // --- drop through one-way platforms
    this.dropT = this.dropT || 0;
    if (this.dropT > 0) this.dropT--;
    if (inp.down('down') && inp.hit('jump') && this.onGround && this.onOneWay) { this.dropT = 12; this.y += 2; this.onGround = false; }

    // --- integrate + collide
    this.moveX(this.vx);
    this.moveY(this.vy);

    // --- conveyor push
    if (this.onGround) {
      var below = this.tileBelow();
      if (below === '>') this.vx += 0.34;
      else if (below === '<') this.vx -= 0.34;
    }

    // --- tile hazards
    var hx = this.overlapsHazard();
    if (hx) this.hurt(hx.tx * T + 8, 'spike');

    // --- crush check (pistons)
    if (!this.dead && W.hits(this.x + 1, this.y + 1, this.w - 2, this.h - 2)) {
      var hs = W.hits(this.x + 1, this.y + 1, this.w - 2, this.h - 2);
      if (hs.dyn) { this.die('crush'); return; }
    }

    // --- fall out of the world
    if (this.y > W.pxH + 40) { this.die('pit'); return; }

    // --- ride platforms
    if (this.ride && !this.ride.dead) { this.x += this.ride.dx; this.y += this.ride.dy; }
    this.ride = null;

    // --- animation state
    this.animFrame = (this.animFrame || 0) + 1;
    this.anim += inWater ? 0.22 : (this.onGround ? Math.abs(this.vx) * 0.18 + 0.06 : 0.10);
    if (this.dashT > 0) this.frameName = 'dash';
    else if (this.hurtT > 0) this.frameName = 'hurt';
    else if (inWater) this.frameName = 'swim';
    else if (!this.onGround) this.frameName = this.vy < -0.4 ? 'jump' : 'fall';
    else if (this.land > 6) this.frameName = 'land';
    else if (Math.abs(this.vx) > 0.35) this.frameName = 'run';
    else this.frameName = 'idle';
    if (this.onGround && this.frameName === 'run') {
      this.steps += Math.abs(this.vx);
      if (this.steps > 19) { this.steps = 0; PL.audio.sfx('step'); }
    }
    // ember trail while moving fast
    if ((Math.abs(this.vx) > 2.2 || this.dashT > 0) && this.animFrame % 4 === 0) {
      V.burstAt(W, this.centerX() - this.face * 5, this.centerY() - 2, 1, { col: ['#ffb14a', '#ff8a2a'], smin: 0.2, smax: 1.1, g: -0.03, lmax: 22, drag: 0.96 });
    }
  };

  Player.prototype.moveX = function (dx) {
    var W = this.W, dyn = W.dyn();
    this.x += dx;
    var hit = hitsSolid(W, this.x, this.y, this.w, this.h, dyn);
    if (hit) {
      var nudged = false;
      // corner assist one way: a fall that only clips the lip of a ledge snaps
      // up onto it instead of bouncing you back into the pit
      if (!hit.dyn && this.vy > 0.5 && this.vy < 11 && !this.onGround && !this.onOneWay) {
        var top = hit.ty * T, ov = (this.y + this.h) - top;
        if (ov > 0 && ov <= PHYS.CORNER && !hitsSolid(W, this.x, top - this.h, this.w, this.h, dyn)) {
          this.y = top - this.h;
          this.vy = 0; this.onGround = true; this.coyote = PHYS.COYOTE; this.jumps = 0; this.land = 9;
          this.squash = 0.5;
          return;
        }
      }
      // ... and the other way: a rising head that clips a ceiling corner slides
      // out sideways rather than killing the jump
      if (!hit.dyn && this.vy < -0.5) {
        var nd = this.centerX() < hit.tx * T + T / 2 ? -1 : 1;
        for (var k = 2; k <= 5; k += 3) {
          var nx = this.x + nd * k;
          if (!hitsSolid(W, nx, this.y + 1, this.w, this.h - 2, dyn)) {
            this.x = nx; nudged = true; break;
          }
        }
      }
      if (hit.dyn) {
        if (dx > 0) this.x = hit.dyn.x - this.w; else if (dx < 0) this.x = hit.dyn.x + hit.dyn.w;
      } else {
        var tx = hit.tx;
        if (dx > 0) this.x = tx * T - this.w; else if (dx < 0) this.x = (tx + 1) * T;
      }
      if (!nudged) this.vx = 0;
    }
    if (this.x < 0) { this.x = 0; this.vx = 0; }
    if (this.x + this.w > W.pxW) { this.x = W.pxW - this.w; this.vx = 0; }
  };
  Player.prototype.moveY = function (dy) {
    var W = this.W, dyn = W.dyn();
    this.y += dy;
    this.onGround = false; this.onOneWay = false;
    // solid tiles + moving solids
    var hit = hitsSolid(W, this.x, this.y, this.w, this.h, dyn);
    if (hit) {
      if (hit.dyn) {
        if (dy > 0) { this.y = hit.dyn.y - this.h; this.ride = hit.dyn; }
        else if (dy < 0) this.y = hit.dyn.y + hit.dyn.h;
        if (dy > 0) this.landV = dy;
        this.vy = 0; this.onGround = true; this.coyote = PHYS.COYOTE; this.jumps = 0;
      } else {
        var ty = hit.ty;
        if (dy > 0) { this.y = ty * T - this.h; this.landV = dy; }
        else if (dy < 0) this.y = (ty + 1) * T;
        this.vy = 0;
        this.onGround = true; this.coyote = PHYS.COYOTE; this.jumps = 0;
        if (dy > 0 && this.tileBelow() === 'x') {
          var tx = Math.floor(this.centerX() / T);
          W.touchCrumble(tx, ty);
        }
      }
    }
    // one-way platforms
    if (!this.onGround && dy >= 0 && this.dropT <= 0) {
      var fy = this.y + this.h, pfy = fy - dy;
      var x0 = Math.floor((this.x + 1) / T), x1 = Math.floor((this.x + this.w - 1) / T);
      for (var tx = x0; tx <= x1; tx++) {
        for (var ty = Math.floor(pfy / T); ty <= Math.floor(fy / T); ty++) {
          if (ty < 0) continue;
          if (W.tile(tx, ty) === '=') {
            var top = ty * T;
            if (pfy <= top + 1.5 && fy >= top) {
              this.y = top - this.h; this.landV = dy; this.vy = 0;
              this.onGround = true; this.onOneWay = true; this.coyote = PHYS.COYOTE; this.jumps = 0;
            }
          }
        }
      }
    }
    if (this.onGround && dy > 3.2 && !this.wasOn) {
      this.land = 12;
      // the landing sound and the dust tell you how far you fell, for free
      var hard = clamp(dy / PHYS.MAXFALL, 0.2, 1);
      this.squash = hard;
      PL.audio.sfx('land', hard);
      if (hard > 0.55) this.g.shakeQ(1 + hard * 2, 7);
      V.burstAt(W, this.centerX(), this.feetY(), Math.round(3 + hard * 7), { col: '#ffe9a0', smin: 0.4, smax: 1.6 + hard, g: 0.14, lmax: 20, a: -Math.PI / 2, spread: 2.4 });
    }
    this.wasOn = this.onGround;
    if (!this.onGround && this.coyote > 0) this.coyote--;
  };
  Player.prototype.tileBelow = function () {
    return this.W.tile(Math.floor(this.centerX() / T), Math.floor((this.feetY() + 1) / T));
  };
  Player.prototype.overlapsHazard = function () {
    var W = this.W, hb = this.hurtRect();
    var x0 = Math.floor(hb.x / T), x1 = Math.floor((hb.x + hb.w) / T);
    var y0 = Math.floor(hb.y / T), y1 = Math.floor((hb.y + hb.h) / T);
    for (var ty = y0; ty <= y1; ty++) for (var tx = x0; tx <= x1; tx++) {
      if (!W.isHazard(tx, ty)) continue;
      // silver is drawn as a full tile of teeth but only the teeth themselves
      // kill: the box sits inside the tile, so brushing an edge is survivable
      if (V.aabb(hb, { x: tx * T + 5, y: ty * T + 7, w: T - 10, h: T - 7 })) return { tx: tx, ty: ty };
    }
    return null;
  };
  World.prototype.crumbleStateGone = function (tx, ty) {
    var s = this.crumble[ty * this.w + tx];
    return !!(s && s.gone);
  };

  /* ======================= ENEMIES ======================= */
  function Mob(x, y, w, h) {
    this.x = x; this.y = y; this.w = w; this.h = h;
    this.vx = 0; this.vy = 0; this.t = Math.random() * 100;
    this.dead = false; this.stompable = true; this.hurtPlayer = true;
    this.x0 = x; this.y0 = y; this.face = -1; this.anim = 0;
    this.hp = 1; this.wake = 0;
  }
  Mob.prototype.rect = function () { return { x: this.x, y: this.y, w: this.w, h: this.h }; };
  Mob.prototype.touch = function (p, g) {
    if (!this.hurtPlayer || p.dead || p.inv > 0) return;
    // only bodies that actually meet hurt (insets on both sides so corners feel fair)
    var hr = p.hurtRect();
    if (!V.aabb({ x: this.x + 1, y: this.y + 1, w: this.w - 2, h: this.h - 2 },
      { x: hr.x, y: hr.y, w: hr.w, h: hr.h })) return;
    var stomp = p.vy > 1.2 && (p.feetY() - this.y) < 10 && p.centerY() < this.y + this.h * 0.4;
    if (stomp && this.stompable) {
      this.kill(g, true);
      p.vy = -PHYS.STOMP; p.jumps = Math.min(p.jumps, 1);
      g.score += 40; g.hitStop = 4; g.shakeQ(2, 8);
      PL.audio.sfx('stomp');
    } else if (p.dashT > 0 && this.dashBreakable !== false) {
      this.kill(g, false);
      g.score += 40; g.hitStop = 3;
      PL.audio.sfx('stomp');
    } else {
      p.hurt(this.x + this.w / 2, 'mob');
    }
  };
  Mob.prototype.kill = function (g, stomped) {
    this.dead = true;
    V.burstAt(g.W, this.x + this.w / 2, this.y + this.h / 2, 16, {
      col: this.col || ['#ffb14a', '#ff8a2a', '#fff6c8'], smax: 3, g: 0.16, lmax: 34, shape: 'spark'
    });
    V.burstAt(g.W, this.x + this.w / 2, this.y + this.h / 2, 1, { shape: 'ring', col: '#ffe9a0', size: 12, g: 0, drag: 1, lmax: 22 });
  };
  Mob.prototype.distToPlayer = function (p) {
    return Math.hypot(p.centerX() - (this.x + this.w / 2), p.centerY() - (this.y + this.h / 2));
  };

  // Rindback — a beetle that paces its ledge and won't walk off it.
  function Rind(x, y) {
    Mob.call(this, x + 1, y + 4, 14, 11);
    this.kind = 'rind';
    this.vx = -0.5; this.col = ['#8cc873', '#69a05a', '#bfe89a'];
  }
  Rind.prototype = Object.create(Mob.prototype);
  Rind.prototype.update = function (g) {
    var W = g.W, p = g.player;
    this.t++;
    if (Math.abs(p.centerX() - this.x) < 220) this.vy = Math.min(this.vy + PHYS.GRAV, PHYS.MAXFALL);
    this.x += this.vx; this.y += this.vy;
    // wall or edge -> turn
    var ahead = this.x + (this.vx > 0 ? this.w + 1 : -1);
    if (W.hits(ahead, this.y + 2, 1, this.h - 3) ) this.vx *= -1;
    var foot = W.tile(Math.floor((this.x + (this.vx > 0 ? this.w + 2 : -2)) / T), Math.floor((this.y + this.h + 2) / T));
    if (foot === '.' || foot === '=') { if (!W.inWater(this.x, this.y + this.h)) this.vx *= -1; }
    if (this.vx) this.face = sign(this.vx);
    var ty = Math.floor((this.y + this.h + 1) / T);
    if (W.isSolid(Math.floor(this.x / T), ty) || W.isSolid(Math.floor((this.x + this.w) / T), ty)) this.vy = 0;
    if (this.y > W.pxH + 30) this.dead = true;
    this.anim++;
  };

  // Sootwing — a bat on a lazy sine patrol.
  function Bat(x, y) {
    Mob.call(this, x + 2, y + 3, 13, 10);
    this.kind = 'bat';
    this.col = ['#8a76a8', '#6a527c', '#ffd24a'];
    this.rng = 46 + Math.random() * 40; this.ph = Math.random() * TAU;
  }
  Bat.prototype = Object.create(Mob.prototype);
  Bat.prototype.update = function (g) {
    var W = g.W, p = g.player;
    this.t++;
    var near = Math.abs(p.centerX() - this.x) < 190;
    if (near) {
      this.x = this.x0 + Math.sin(this.t * 0.021 + this.ph) * this.rng;
      this.y = this.y0 + Math.sin(this.t * 0.038 + this.ph) * 20 + Math.min(26, Math.abs(p.centerY() - this.y0) * 0.12);
    }
    this.face = Math.cos(this.t * 0.021 + this.ph) > 0 ? 1 : -1;
    this.anim++;
  };

  // Cinderburr — a spiky seed that opens and spits embers. Cannot be jumped on.
  // It always shows its shot first: the shell cramps open and chirps about
  // WIND frames before anything leaves it, and the embers are aimed the moment
  // they are fired, so walking sideways out of the line beats them.
  var BURR_WIND = 26;
  function Burr(x, y) {
    Mob.call(this, x + 2, y + 3, 12, 12);
    this.kind = 'burr';
    this.stompable = false; this.dashBreakable = true;
    this.col = ['#ffb14a', '#ff8a2a', '#8b6a52'];
    this.cd = randi(90, 190); this.aim = 0;
  }
  Burr.prototype = Object.create(Mob.prototype);
  Burr.prototype.update = function (g) {
    var W = g.W, p = g.player;
    this.t++; this.anim++;
    var d = this.distToPlayer(p);
    this.aim = d < 210 && this.cd <= BURR_WIND ? (BURR_WIND - this.cd) / BURR_WIND : 0;
    this.open = this.aim > 0 || d < 170 && this.cd > 170;
    if (d < 200) {
      if (this.cd === BURR_WIND) PL.audio.sfx('telegraph');
      this.cd--;
      if (this.cd <= 0) {
        this.cd = randi(140, 210);
        var a0 = Math.atan2(p.centerY() - (this.y + 6), p.centerX() - (this.x + 6));
        for (var i = -1; i <= 1; i++) {
          var a = a0 + i * 0.34;
          g.W.shots.push(new Shot(this.x + 6, this.y + 6, Math.cos(a) * 1.95, Math.sin(a) * 1.95, 160, 'ember'));
        }
        PL.audio.sfx('shoot');
      }
    }
  };

  // Drone — foundry watchdog that hovers and zaps. Its eye goes red for
  // DRONE_WIND frames before the zap, and the zap does not re-aim after that.
  var DRONE_WIND = 24;
  function Drone(x, y) {
    Mob.call(this, x + 2, y + 2, 14, 11);
    this.kind = 'drone';
    this.col = ['#c9b6bf', '#ff5b3a', '#8d7b84'];
    this.stompable = true; this.cd = randi(80, 170);
    this.range = 42; this.aim = 0;
  }
  Drone.prototype = Object.create(Mob.prototype);
  Drone.prototype.update = function (g) {
    var W = g.W, p = g.player;
    this.t++; this.anim++;
    var d = this.distToPlayer(p);
    this.x = this.x0 + Math.sin(this.t * 0.017) * this.range;
    this.y = this.y0 + Math.sin(this.t * 0.03) * 6;
    this.face = p.centerX() < this.x ? -1 : 1;
    this.aim = d < 170 && this.cd <= DRONE_WIND ? (DRONE_WIND - this.cd) / DRONE_WIND : 0;
    if (d < 150) {
      if (this.cd === DRONE_WIND) PL.audio.sfx('telegraph');
      this.cd--;
      if (this.cd <= 0) {
        this.cd = randi(120, 190);
        var a = Math.atan2(p.centerY() - (this.y + 6), p.centerX() - (this.x + 6));
        g.W.shots.push(new Shot(this.x + 7, this.y + 8, Math.cos(a) * 2.2, Math.sin(a) * 2.2, 140, 'zap'));
        PL.audio.sfx('shoot');
      }
    }
  };

  // Glowbell — an underwater jelly that bobs through the flooded halls.
  function Bell(x, y) {
    Mob.call(this, x + 3, y + 2, 13, 14);
    this.kind = 'bell';
    this.col = ['#8ef0ff', '#3ba9c8', '#e6fbff'];
    this.ph = Math.random() * TAU; this.rng = 30 + Math.random() * 26;
  }
  Bell.prototype = Object.create(Mob.prototype);
  Bell.prototype.update = function (g) {
    var W = g.W, p = g.player;
    this.t++; this.anim++;
    this.x = this.x0 + Math.sin(this.t * 0.013 + this.ph) * this.rng * 0.5;
    this.y = this.y0 + Math.sin(this.t * 0.019 + this.ph) * this.rng;
    this.face = Math.cos(this.t * 0.013 + this.ph) > 0 ? 1 : -1;
  };

  /* ======================= HAZARD PROPS ======================= */
  function Steam(p) {
    this.x = p.x * T; this.y = p.y * T; this.dir = p.dir || 'up';
    this.period = p.period; this.on = p.on; this.ph = p.ph || 0;
    this.len = (p.len || 4) * T;
    this.t = 0; this.kind = 'steam'; this.active = false;
    this.rects = [];
  }
  Steam.prototype.update = function (g) {
    var W = g.W, p = g.player;
    this.t++;
    var u = (this.t + this.ph) % this.period;
    this.warn = u > this.period - 30;
    this.active = u < this.on;
    if (this.active) {
      var dx = this.dir === 'right' ? T : this.dir === 'left' ? -T : 0;
      var dy = this.dir === 'down' ? T : this.dir === 'up' ? -T : 0;
      this.rects = [{ x: this.x - 2, y: this.y - (dy < 0 ? this.len : 0) + (dy > 0 ? T : 0), w: 20, h: this.len }];
      if (dx) this.rects = [{ x: this.x + (dx > 0 ? T : -this.len), y: this.y - 2, w: this.len, h: 20 }];
      if (this.t % 3 === 0) {
        V.burstAt(W, this.x + 8 + (dx ? (dx > 0 ? 10 : -this.len + rand(0, this.len)) : rand(-2, 10)),
          this.y + 4 + (dy ? (dy > 0 ? 8 + rand(0, this.len) : -rand(0, this.len)) : rand(-4, 6)), 2, {
          col: '#e8f4ff', smin: 2, smax: 5, g: -0.03, lmax: 34, drag: 0.97
        });
      }
      if (this.rects[0] && V.aabb(p.hurtRect(), this.rects[0]) && p.inv <= 0) {
        p.hurt(this.x + 8, 'steam');
        p.vy = dy < 0 ? -7.5 : (dy > 0 ? 6 : p.vy);
        p.vx = dx ? (dx > 0 ? 5 : -5) : p.vx;
        p.dashT = 0;
      }
      if (this.t % 40 === 0) PL.audio.sfx('steam');
    }
  };

  function Gear(p) {
    this.x = p.x * T; this.y = p.cy * T; this.r = p.r; this.spd = p.spd;
    this.a = Math.random() * TAU; this.kind = 'gear';
  }
  Gear.prototype.update = function (g) {
    var p = g.player;
    this.a += this.spd;
    if (p.inv <= 0 && !p.dead && V.circRect(this.x, this.y, this.r - 2, p.x + 2, p.y + 1, p.w - 4, p.h - 2)) p.hurt(this.x, 'gear');
    if (Math.abs(this.x - p.centerX()) < 120 && g.W.frame % 46 === 0) PL.audio.sfx('whir');
  };

  function Bolt(p) {
    this.x = p.x * T; this.y = p.y * T; this.h = p.h * T;
    this.period = p.period; this.ph = p.ph || 0;
    this.t = 0; this.kind = 'bolt'; this.strike = 0; this.warn = 0;
  }
  Bolt.prototype.update = function (g) {
    var p = g.player, W = g.W;
    this.t++;
    var u = (this.t + this.ph) % this.period;
    this.warn = u > this.period - 54 && u < this.period - 14;
    this.strike = u >= this.period - 14 || u < 12;
    if (this.strike && !this.fired) {
      this.fired = true;
      PL.audio.sfx('bolt'); g.shakeQ(4, 12);
      V.burstAt(W, this.x + 8, this.y, 12, { col: ['#fff6c8', '#ffe479'], smax: 3, g: 0.2, lmax: 24, shape: 'spark' });
    }
    if (!this.strike) this.fired = false;
    if (this.strike && p.inv <= 0 && !p.dead) {
      var hr = p.hurtRect();
      if (hr.x < this.x + 13 && hr.x + hr.w > this.x + 3 && hr.y < this.y + this.h && hr.y + hr.h > this.y) {
        p.hurt(this.x, 'bolt');
      }
    }
    if (this.warn && this.t % 18 === 0) PL.audio.sfx('uiMove');
  };

  function AirPocket(x, y) { this.x = x; this.y = y; this.kind = 'air'; this.t = Math.random() * 9; }
  AirPocket.prototype.update = function (g) {
    this.t++;
    if (g.W.frame % 34 === 0) V.burstAt(g.W, this.x + rand(-6, 6), this.y - 6, 1, { col: '#d6f6ff', size: 2, g: -0.05, lmax: 60, drag: 0.995 });
  };

  function Sign(p) { this.x = p.x * T; this.y = p.y * T; this.lines = p.lines; this.kind = 'sign'; this.show = 0; }
  Sign.prototype.update = function (g) {
    var p = g.player;
    var near = Math.abs(p.centerX() - (this.x + 8)) < 26 && Math.abs(p.feetY() - (this.y + 16)) < 30;
    this.show = V.clamp(this.show + (near ? 1 : -1), 0, 90);
  };

  function Cap(p, py) {
    this.x = p; this.y = py + 3; this.w = 16; this.h = 13; this.kind = 'cap';
    this.push = 0; this.t = 0;
  }
  Cap.prototype.update = function (g) {
    var p = g.player;
    this.t++;
    if (this.push > 0) this.push *= 0.86;
    if (p.vy > 0.5 && p.feetY() > this.y && p.feetY() < this.y + 16 &&
      p.centerX() > this.x - 2 && p.centerX() < this.x + 18 && !p.dead) {
      p.vy = -12.6; p.jumps = Math.min(p.jumps, 1); p.dashT = 0;
      this.push = 5; PL.audio.sfx('bounce');
      V.burstAt(g.W, this.x + 8, this.y + 4, 10, { col: ['#ff9dc0', '#ffe9a0'], smax: 2.6, g: 0.12, lmax: 28 });
    }
  };

  /* ======================= MOVING SOLIDS ======================= */
  function Mover(p) {
    this.x0 = p.x * T; this.y0 = p.y * T;
    this.x = this.x0; this.y = this.y0; this.dx = 0; this.dy = 0;
    this.w = (p.w || 2) * T; this.h = (p.h || 1) * T;
    this.ddx = (p.dx || 0) * T; this.ddy = (p.dy || 0) * T;
    this.spd = p.speed || 0.02; this.ph = p.ph || 0;
    this.mode = p.mode || 'sine'; this.t = 0; this.kind = 'mover';
  }
  Mover.prototype.update = function (g) {
    this.t++;
    var u = 0.5 - 0.5 * Math.cos((this.t + this.ph) * this.spd);
    var nx = this.x0 + this.ddx * u, ny = this.y0 + this.ddy * u;
    this.dx = nx - this.x; this.dy = ny - this.y;
    this.x = nx; this.y = ny;
  };

  function Piston(p) {
    this.x0 = p.x * T; this.y0 = p.y * T;
    this.x = this.x0; this.y = this.y0; this.dx = 0; this.dy = 0;
    this.w = (p.w || 2) * T; this.h = (p.h || 1) * T;
    this.dist = (p.dist || 4) * T;
    this.dir = p.dir || 'down';
    this.period = p.period || 120; this.hold = p.hold || 18;
    this.ph = p.ph || 0; this.t = 0; this.kind = 'piston';
    this.slamT = 10; this.wasDown = false;
  }
  Piston.prototype.update = function (g) {
    this.t++;
    var u = ((this.t + this.ph) % this.period) / this.period;
    var slam = this.slamT / this.period, hold = this.hold / this.period;
    var k = 0;
    if (u < slam) { var q = u / slam; k = q * q; }                          // accelerate down
    else if (u < slam + hold) k = 1;                                        // held on the floor
    else { var r = (u - slam - hold) / (1 - slam - hold); k = 1 - r * r * (3 - 2 * r); }
    var nx = this.x0, ny = this.y0;
    if (this.dir === 'down') ny = this.y0 + this.dist * k;
    else if (this.dir === 'up') ny = this.y0 - this.dist * k;
    else if (this.dir === 'right') nx = this.x0 + this.dist * k;
    else nx = this.x0 - this.dist * k;
    this.dx = nx - this.x; this.dy = ny - this.y;
    this.x = nx; this.y = ny;
    if (k >= 1 && !this.wasDown) {
      this.wasDown = true; PL.audio.sfx('clank');
      V.burstAt(g.W, this.x + this.w / 2, this.y + this.h, 8, { col: ['#ffb14a', '#c9b6bf'], smax: 2.4, g: 0.2, lmax: 22 });
      if (Math.abs(this.x + this.w / 2 - g.player.centerX()) < 120) g.shakeQ(2, 8);
    }
    if (k < 0.5) this.wasDown = false;
  };

  /* ======================= PICKUPS / GOALS ======================= */
  function Mote(x, y) { this.x = x; this.y = y; this.kind = 'mote'; this.t = Math.random() * 6; this.got = false; }
  Mote.prototype.update = function (g) {
    var p = g.player;
    this.t++;
    if (this.got) return;
    var d = Math.hypot(p.centerX() - this.x, p.centerY() - this.y);
    if (d < 34 && !p.dead) { // magnet
      this.x += (p.centerX() - this.x) * 0.16; this.y += (p.centerY() - this.y) * 0.16;
    }
    if (d < 13) {
      this.got = true; p.combo++; p.comboT = 100;
      g.score += 10 + Math.min(60, p.combo * 5);
      g.W.motes++;
      PL.audio.sfx('mote', Math.min(12, p.combo));
      V.burstAt(g.W, this.x, this.y, 8, { col: ['#ffd257', '#ffe9a0', '#fff6c8'], smax: 2.2, g: 0.04, lmax: 26 });
      if (p.combo % 10 === 0) {
        g.parts.spawn({ x: this.x, y: this.y - 8, life: 46, col: '#ffe9a0', shape: 'text', text: p.combo + ' SPARKS', size: 1, g: -0.02 });
        PL.audio.sfx('core');
      }
    }
  };

  function Core(x, y) { this.x = x; this.y = y; this.kind = 'core'; this.t = Math.random() * 6; this.got = false; }
  Core.prototype.update = function (g) {
    var p = g.player;
    this.t++;
    if (this.got) return;
    if (V.circRect(this.x, this.y, 13, p.x, p.y, p.w, p.h)) {
      this.got = true; g.lives = Math.min(Math.max(6, g.maxHearts()), g.lives + 1); g.score += 250;
      PL.audio.sfx('core');
      V.burstAt(g.W, this.x, this.y, 26, { col: ['#ffd257', '#ff8a2a', '#fff6c8'], smax: 3, g: 0.05, lmax: 44, shape: 'spark' });
      V.burstAt(g.W, this.x, this.y, 1, { shape: 'ring', col: '#ffd257', size: 18, g: 0, drag: 1, lmax: 30 });
      g.parts.spawn({ x: this.x, y: this.y - 12, life: 70, col: '#ffd257', shape: 'text', text: '+1 LIFE', size: 1, g: -0.02 });
    }
  };

  function Lantern(x, y) {
    this.x = x; this.y = y; this.kind = 'lantern'; this.on = false; this.t = 0;
    this.save = { x: x - 8, y: y - 26 };
  }
  Lantern.prototype.update = function (g) {
    var p = g.player;
    this.t++;
    if (!this.on && Math.abs(p.centerX() - this.x) < 22 && Math.abs(p.feetY() - this.y) < 30) {
      this.on = true;
      p.spawn = { x: this.save.x, y: this.save.y };
      g.checkpoint = this.save;
      // the lantern is also a bath: it is the one place the hearts come back,
      // which is what makes the hard rooms ahead survivable
      var want = (g.maxHearts ? g.maxHearts() : PHYS.HEARTS);
      var refilled = false;
      if (g.lives < want) { g.lives = want; refilled = true; }
      PL.audio.sfx('checkpoint');
      if (refilled) PL.audio.sfx('core');
      V.burstAt(g.W, this.x, this.y - 14, 22, { col: ['#ffd257', '#ffe9a0', '#fff6c8'], smax: 2.4, g: -0.05, lmax: 56 });
      g.banner(refilled ? 'LANTERN LIT - HEARTS BACK UP' : 'CHECKPOINT', '#ffe9a0');
      g.parts.spawn({ x: this.x, y: this.y - 30, life: 60, col: '#ffe9a0', shape: 'ring', size: 12, g: 0, drag: 1 });
    }
  };

  function Shard(x, y) { this.x = x; this.y = y; this.kind = 'shard'; this.t = 0; this.taken = false; }
  Shard.prototype.update = function (g) {
    var p = g.player;
    this.t++;
    if (this.taken) return;
    if (this.t % 6 === 0) V.burstAt(g.W, this.x + rand(-8, 8), this.y + rand(-8, 8), 1, { col: ['#ffd257', '#fff6c8'], smin: 0.4, smax: 1.4, g: -0.02, lmax: 40, drag: 0.99 });
    if (V.circRect(this.x, this.y, 16, p.x, p.y, p.w, p.h)) {
      this.taken = true;
      g.winLevel();
    }
  };

  /* ======================= PROJECTILES ======================= */
  function Shot(x, y, vx, vy, life, kind) {
    this.x = x; this.y = y; this.vx = vx; this.vy = vy;
    this.life = life; this.kind = kind || 'ember'; this.t = 0; this.r = kind === 'orb' ? 7 : 3;
  }
  Shot.prototype.update = function (g) {
    var W = g.W, p = g.player;
    this.t++; this.life--;
    if (this.kind === 'orb') this.vy += 0.03;
    this.x += this.vx; this.y += this.vy;
    if (this.t % 2 === 0) {
      V.burstAt(W, this.x, this.y, 1, {
        col: this.kind === 'zap' ? '#ff9a6a' : (this.kind === 'orb' ? '#c9a8ff' : '#ffb14a'),
        smin: 0.4, smax: 1.6, g: 0, lmax: 14, drag: 0.94
      });
    }
    if (this.life <= 0) { this.dead = true; return; }
    if (W.hits(this.x - 2, this.y - 2, 4, 4)) {
      this.dead = true;
      V.burstAt(W, this.x, this.y, 6, { col: ['#ffb14a', '#ffe9a0'], smax: 2, g: 0.1, lmax: 20 });
      return;
    }
    if (!p.dead && p.inv <= 0) {
      var hr = p.hurtRect();
      if (V.circRect(this.x, this.y, this.r, hr.x, hr.y, hr.w, hr.h)) {
        p.hurt(this.x, 'shot'); this.dead = true;
      }
    }
  };

  /* ======================= VOLTRAX, THE STORM MOTH ======================= */
  function Boss(p) {
    this.x0 = p.x * T; this.y0 = p.y * T;
    this.x = this.x0; this.y = this.y0 - 200;
    this.w = 40; this.h = 30;                  // body hitbox (wings are decoration)
    this.arena = p.arena;
    this.hp = 3; this.maxhp = 3;
    this.t = 0; this.state = 'enter'; this.st = 0;
    this.face = -1; this.hitFlash = 0; this.inv = 0;
    this.vx = 0; this.vy = 0; this.tx = this.x0; this.ty = this.y0;
    this.charge = 0; this.deadT = 0; this.dead = false;
    this.kind = 'boss'; this.angry = 0;
  }
  Boss.prototype.center = function () { return { x: this.x + this.w / 2, y: this.y + this.h / 2 }; };
  Boss.prototype.phase = function () { return this.maxhp - this.hp; };
  Boss.prototype.pickState = function (g) {
    var ph = this.phase();
    var pool = ['hover', 'dive', 'hover', 'orbit'];
    if (ph >= 1) pool.push('sparks', 'dive');
    if (ph >= 2) pool.push('boltline', 'dive', 'orbit');
    var s = pick(pool), n = 0;
    while (s === this.last && n++ < 4) s = pick(pool);
    this.last = s;
    return s;
  };
  Boss.prototype.update = function (g) {
    var p = g.player, W = g.W, c = this.center();
    this.t++; this.st++;
    if (this.hitFlash > 0) this.hitFlash--;
    if (this.inv > 0) this.inv--;

    if (this.dead) {
      this.deadT++;
      this.vy += 0.05; this.y += this.vy; this.x += this.vx; this.vx *= 0.99;
      if (this.deadT % 7 === 0) {
        V.burstAt(W, this.x + rand(0, this.w), this.y + rand(0, this.h), 14, { col: ['#c9a8ff', '#ffe479', '#fff6c8'], smax: 4, g: 0.1, lmax: 50, shape: 'spark' });
        PL.audio.sfx('thud');
        g.shakeQ(4, 14);
      }
      return;
    }
    if (!g.bossActive) {
      // waiting in the rafters: bob at the top of the arena
      this.y = lerp(this.y, this.arena.y * T + 20, 0.02);
      this.x = lerp(this.x, this.x0, 0.02);
      if (p.centerX() > this.arena.x * T + 12 && !this.entered) {
        this.entered = true;
        if (g.startBoss) g.startBoss();
      }
      return;
    }

    var spd = 1 + this.phase() * 0.42;
    if (this.state === 'enter') {
      this.y = lerp(this.y, this.y0, 0.05);
      this.x = lerp(this.x, this.x0, 0.05);
      if (this.st > 60) { this.state = this.pickState(g); this.st = 0; }
    } else if (this.state === 'hover') {
      this.tx = p.centerX() + (this.face * 60) + Math.sin(this.t * 0.02) * 40;
      this.ty = this.arena.y * T + 118 + Math.sin(this.t * 0.03) * 28;
      this.moveTowards(g, 0.05 * spd);
      if (this.st > 150) { this.state = this.pickState(g); this.st = 0; }
    } else if (this.state === 'dive') {
      if (this.st < 42) {          // telegraph: pull up and glow
        if (this.st === 14) PL.audio.sfx('telegraph');
        this.charge = this.st / 42;
        this.ty = Math.max(this.arena.y * T + 24, this.y - 1.4);
        this.tx = p.centerX();
        this.moveTowards(g, 0.06);
      } else if (this.st === 42) {
        this.charge = 0;
        var a = Math.atan2(p.centerY() - c.y, p.centerX() - c.x);
        this.vx = Math.cos(a) * (4.6 + this.phase()); this.vy = Math.sin(a) * (4.6 + this.phase());
        PL.audio.sfx('shoot');
        g.shakeQ(2, 8);
      } else if (this.st < 92) {   // dive
        this.x += this.vx; this.y += this.vy;
        this.vx *= 0.99; this.vy *= 0.99;
        if (this.t % 2 === 0) V.burstAt(W, c.x, c.y, 1, { col: ['#c9a8ff', '#ffe479'], smin: 1, smax: 3, g: 0, lmax: 18, shape: 'spark', drag: 0.94 });
        var ar = this.arenaRect();
        if (this.x < ar.x || this.x + this.w > ar.x + ar.w || this.y < ar.y || this.y + this.h > ar.y + ar.h) { this.state = 'recover'; this.st = 0; this.vx = this.vy = 0; }
      } else { this.state = 'recover'; this.st = 0; }
    } else if (this.state === 'orbit') {
      var r = 70 + Math.sin(this.t * 0.01) * 26, ang = this.t * 0.028 * spd;
      this.tx = this.arena.x * T + this.arena.w * T / 2 + Math.cos(ang) * r * 1.6;
      this.ty = this.arena.y * T + this.arena.h * T * 0.45 + Math.sin(ang) * r;
      this.moveTowards(g, 0.075 * spd);
      if (this.st % 46 === 0) {
        var aa = Math.atan2(p.centerY() - c.y, p.centerX() - c.x);
        W.shots.push(new Shot(c.x, c.y + 8, Math.cos(aa) * 2.3, Math.sin(aa) * 2.3, 190, 'orb'));
        PL.audio.sfx('shoot');
      }
      if (this.st > 210) { this.state = this.pickState(g); this.st = 0; }
    } else if (this.state === 'sparks') {
      this.tx = this.arena.x * T + (this.st < 105 ? 40 : this.arena.w * T - 80);
      this.ty = this.arena.y * T + 34;
      this.moveTowards(g, 0.05);
      if (this.st % 22 === 0 && this.st < 150) {
        for (var i = -1; i <= 1; i++) {
          W.shots.push(new Shot(c.x + i * 12, c.y + 10, i * 0.9, 2.4 + Math.random() * 0.6, 200, 'ember'));
        }
        PL.audio.sfx('shoot');
      }
      if (this.st > 190) { this.state = this.pickState(g); this.st = 0; }
    } else if (this.state === 'boltline') {
      if (this.st < 60) {
        if (this.st === 18) PL.audio.sfx('telegraph');
        this.tx = p.centerX() - this.w / 2; this.ty = this.arena.y * T + 30;
        this.charge = this.st / 60;
        this.moveTowards(g, 0.09);
      } else if (this.st === 60) {
        W.bolts2 = W.bolts2 || [];
        var col = Math.floor(p.centerX() / T);
        W.bolts2.push({ tx: col, t: 0, warn: 44, len: this.arena.h });
        PL.audio.sfx('bolt'); g.shakeQ(5, 16);
      } else if (this.st > 110) { this.charge = 0; this.state = this.pickState(g); this.st = 0; }
    } else if (this.state === 'recover') {
      // the punish window: the moth drifts low and slow so a jump-dash can reach it
      this.tx = this.x0 + Math.sin(this.t * 0.03) * 44;
      this.ty = this.y0 + 6;
      this.moveTowards(g, 0.045);
      if (this.st > 54) { this.state = this.pickState(g); this.st = 0; }
    }

    this.face = p.centerX() < c.x ? -1 : 1;

    // touching the moth hurts... unless you are falling on it or dashing
    var phr = p.hurtRect();
    if (!p.dead && V.aabb(phr, { x: this.x + 6, y: this.y + 4, w: this.w - 12, h: this.h - 8 })) {
      var stomp = p.vy > 1.6 && (p.feetY() - this.y) < 20 && p.centerY() < c.y;
      if (stomp && this.inv <= 0) this.damage(g, p);
      else if (p.dashT > 0 && this.inv <= 0) this.damage(g, p);
      else if (p.inv <= 0) { p.hurt(c.x, 'boss'); p.vy = -6; }
    }
  };
  Boss.prototype.arenaRect = function () {
    return { x: this.arena.x * T, y: this.arena.y * T, w: this.arena.w * T, h: this.arena.h * T };
  };
  Boss.prototype.moveTowards = function (g, k) {
    this.x += (this.tx - this.x) * k;
    this.y += (this.ty - this.y) * k;
    var ar = this.arenaRect();
    this.x = clamp(this.x, ar.x + 4, ar.x + ar.w - this.w - 4);
    this.y = clamp(this.y, ar.y + 4, ar.y + ar.h - this.h - 10);
  };
  Boss.prototype.damage = function (g, p) {
    this.hp--; this.inv = 110; this.hitFlash = 26;
    this.state = 'recover'; this.st = 0; this.charge = 0;
    p.vy = -PHYS.STOMP - 1.2; p.dashT = 0;
    g.score += 1500; g.hitStop = 12; g.shakeQ(9, 30); g.flash = 6;
    PL.audio.sfx('hitBoss');
    var c = this.center();
    V.burstAt(g.W, c.x, c.y, 30, { col: ['#fff6c8', '#ffe479', '#c9a8ff'], smax: 4.4, g: 0.08, lmax: 44, shape: 'spark' });
    V.burstAt(g.W, c.x, c.y, 1, { shape: 'ring', col: '#ffe479', size: 26, g: 0, drag: 1, lmax: 30 });
    g.parts.spawn({ x: c.x, y: c.y - 26, life: 60, col: '#ffe479', shape: 'text', text: this.hp ? 'HIT! ' + this.hp : 'DOWN', size: 1, g: -0.03 });
    if (this.hp <= 0) {
      this.dead = true; this.vy = -2; this.vx = 0;
      PL.audio.sfx('killBoss');
      g.bossActive = false; g.bossDown = true; g.bossDownT = 0;
      g.setState('bossdown');
    }
  };

  /* ======================= STATIC LEVEL LAYER ======================= */
  function prerenderLevel(W) {
    var L = W.L, theme = PL.art.tiles(L.meta.theme), deco = PL.art.backdrop(L.meta.theme);
    var out = PL.art.mk(W.pxW, W.pxH), x = out.x;
    x.imageSmoothingEnabled = false;
    // background deco tiles
    for (var y = 0; y < W.h; y++) for (var tx = 0; tx < W.w; tx++) {
      if (L.g[y][tx] !== '*') continue;
      var v = Math.floor(PL.util.hash2(tx * 3 + 1, y * 7 - 3) * 3);
      x.drawImage(deco ? theme.deco[v].c : theme.deco[0].c, tx * T, y * T);
    }
    // solid + platform tiles with neighbour-aware edges
    for (y = 0; y < W.h; y++) for (tx = 0; tx < W.w; tx++) {
      var c = L.g[y][tx];
      if (c === '#' || c === '>' || c === '<' || c === 'x') {
        var up = W.isSolid(tx, y - 1), lf = W.isSolid(tx - 1, y), rt = W.isSolid(tx + 1, y);
        x.drawImage(up ? theme.body.c : theme.top.c, tx * T, y * T);
        if (!up) { /* capped */ }
        if (!lf) PL.art.px(x, tx * T, y * T, 2, T, 'rgba(0,0,0,0.30)');
        if (!rt) PL.art.px(x, tx * T + T - 2, y * T, 2, T, 'rgba(0,0,0,0.30)');
        if (!up) PL.art.px(x, tx * T, y * T + T - 1, T, 1, 'rgba(0,0,0,0.22)');
        if (c === '>' || c === '<') { PL.art.px(x, tx * T, y * T, T, 3, 'rgba(255,177,74,0.16)'); }
        if (c === 'x') PL.art.px(x, tx * T, y * T, T, T, 'rgba(0,0,0,0.14)');
      } else if (c === '=') {
        x.drawImage(theme.plat.c, tx * T, y * T + (T - 8));
      } else if (c === '^') {
        x.drawImage(theme.spike.c, tx * T, y * T);
        PL.art.px(x, tx * T, y * T + T - 2, T, 2, 'rgba(255,255,255,0.10)');
      }
    }
    return out;
  }

  PL.World = World;
  PL.Player = Player;
  PL.entities = {
    Rind: Rind, Bat: Bat, Burr: Burr, Drone: Drone, Bell: Bell,
    Steam: Steam, Gear: Gear, Bolt: Bolt, Cap: Cap, Sign: Sign,
    Mote: Mote, Core: Core, Lantern: Lantern, Shard: Shard, Shot: Shot,
    Mover: Mover, Piston: Piston, Boss: Boss, Mob: Mob, AirPocket: AirPocket
  };
  PL.hitsSolid = hitsSolid;
})(window.EMBERLING = window.EMBERLING || {});
