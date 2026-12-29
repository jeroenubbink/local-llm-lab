/* OVERCLOCK — entities.js : the simulation core (movement, daemon AI, rules).

   Everything here is plain data + math: no canvas, no DOM, no timers.  The
   browser draws what this produces, and tools/bot.mjs runs the exact same code
   headlessly, so bot results describe the game people actually play.

   Movement (round 2) — grid sliding with three forgiving rules:
     * a direction pressed before a junction is remembered (input buffer) and
       taken at the junction,
     * a direction pressed just *after* the junction centre still turns: the
       walker is snapped back to the centre (corner assist, ASSIST tiles),
     * reversing is always allowed, instantly, anywhere.
   The walker keeps sliding until it turns or hits a wall, and the whole sim
   runs on a fixed timestep, so speed does not depend on frame rate. */
(function (root) {
  'use strict';
  var OC = root.OC = root.OC || {};

  var COLS = OC.COLS || 28, ROWS = OC.ROWS || 21;

  OC.MOVE = {
    ASSIST: 0.42,     // tiles past the tile centre a turn still counts
    BUFFER: 0.55,     // seconds a pressed direction is remembered
    STOP: 0.48,       // how far past the centre a walker may sit against a wall
    TRAIL_DT: 0.05
  };

  // How long a daemon remembers where you were, and how often it picks the
  // second-best route at a junction.  Both are what keeps them readable and
  // survivable: nobody here is a perfect hunter.
  OC.SIGHT = 9;
  OC.MEMORY = 4.5;
  OC.NOISE = { sentinel: 0.06, phantom: 0.14, stalker: 0.22, drifter: 0.40, warden: 0.12 };

  OC.DAEMONS = {
    sentinel: { label: 'SENTINEL', color: [255, 74, 96], note: 'walks straight at you' },
    phantom: { label: 'PHANTOM', color: [96, 178, 255], note: 'cuts you off ahead' },
    stalker: { label: 'STALKER', color: [186, 122, 255], note: 'keeps its distance' },
    drifter: { label: 'DRIFTER', color: [255, 190, 88], note: 'roams, half commits' },
    warden: { label: 'WARDEN', color: [104, 240, 188], note: 'shadows behind you' }
  };

  /* ------------------------------------------------------------ utilities */
  function dist(ax, ay, bx, by, wrap) {
    var dx = ax - bx, dy = ay - by;
    if (wrap) {
      if (dx > COLS / 2) dx -= COLS; else if (dx < -COLS / 2) dx += COLS;
    }
    return Math.sqrt(dx * dx + dy * dy);
  }
  OC.dist = dist;

  function rng(a, b) { return a + OC.random() * (b - a); }
  // the bot seeds this to replay runs; the browser uses Math.random
  if (!OC.random) OC.random = function () { return Math.random(); };

  /* ------------------------------------------------------------- walkers */
  function Walker(sim, opts) {
    this.sim = sim;
    this.cfg = sim.cfg;
    this.x = 0; this.y = 0;
    this.dir = 'none';
    this.want = null; this.wantT = 0; this.wantHeld = false;
    this.speed = opts.speed;
    this.slowT = 0;
    this.blocked = false;
    this.trailOn = opts.trail !== false;
    this.trail = [];
    this._trailT = 0;
    this.tc = 0; this.tr = 0;          // last tile the walker occupied
  }

  Walker.prototype.setTile = function (c, r, dir) {
    this.x = c; this.y = r;
    this.tc = c; this.tr = r;
    this.dir = dir || 'none';
    this.want = null; this.wantT = 0;
    this.trail.length = 0;
    this.blocked = false;
  };

  Walker.prototype.tile = function () {
    return { c: OC.wrapCol(Math.round(this.x)), r: Math.round(this.y) };
  };

  Walker.prototype.queue = function (dir, held) {
    if (!dir || dir === 'none') return;
    if (this.want !== dir) { this.want = dir; this.wantT = OC.MOVE.BUFFER; }
    this.wantHeld = !!held;
  };

  Walker.prototype.speedScale = function () {
    var s = 1;
    if (this.slowT > 0) s *= this.cfg.cornerSlow;
    if (this.sim.frightT > 0 && this.kind === 'daemon' && this.state !== 'eyes') s *= this.cfg.frightSlow;
    if (this.sim.maze.isTunnelRow(this.tr) && (this.tc <= 1 || this.tc >= COLS - 2)) s *= this.cfg.tunnelSlow;
    return s;
  };

  Walker.prototype.turnTo = function (dir) {
    // corner assist: snap back/forward to the junction centre, then turn
    var c = Math.round(this.x), r = Math.round(this.y);
    this.x = c; this.y = r;
    this.dir = dir;
    this.want = null; this.wantT = 0;
    if (this.kind === 'daemon') this.slowT = this.cfg.cornerSlowTime;
    if (this.onTurn) this.onTurn(dir);
  };

  /** Move along the current direction, stopping flush against a wall. */
  Walker.prototype.advance = function (dt) {
    if (this.dir === 'none') return;
    var v = OC.dirVec[this.dir];
    var sp = this.speed * this.speedScale();
    var d = sp * dt;
    if (d <= 0) return;
    var c = Math.round(this.x), r = Math.round(this.y);
    var along = (this.x - c) * v[0] + (this.y - r) * v[1];
    var ahead = this.passable(c + v[0], r + v[1]);
    var next = along + d;
    this.blocked = false;
    if (!ahead && next > OC.MOVE.STOP) { next = OC.MOVE.STOP; this.blocked = true; }
    if (v[0]) this.x = c + v[0] * next; else this.y = r + v[1] * next;
    if (this.x >= COLS - 0.5) this.x -= COLS; else if (this.x < -0.5) this.x += COLS;

    var nc = OC.wrapCol(Math.round(this.x)), nr = Math.round(this.y);
    if (nc !== this.tc || nr !== this.tr) {
      this.tc = nc; this.tr = nr;
      if (this.onEnter) this.onEnter(nc, nr);
    }
  };

  /** Try the buffered turn if the walker is near a tile centre (or stuck). */
  Walker.prototype.tryTurn = function () {
    if (!this.want || this.want === this.dir) return;
    var v = OC.dirVec[this.dir], w = OC.dirVec[this.want];
    var c = Math.round(this.x), r = Math.round(this.y);
    // cross-track offset must be zero: walkers always ride the centre line
    var cross = v[0] !== 0 ? Math.abs(this.y - r) : Math.abs(this.x - c);
    if (cross > 0.02) return;
    var along = v[0] !== 0 ? Math.abs(this.x - c) : Math.abs(this.y - r);
    if (this.dir !== 'none' && !this.blocked && along > OC.MOVE.ASSIST) return;
    if (!this.passable(c + w[0], r + w[1])) return;
    this.turnTo(this.want);
  };

  Walker.prototype.updateTrail = function (dt) {
    if (!this.trailOn) return;
    this._trailT -= dt;
    if (this._trailT <= 0) {
      this._trailT = OC.MOVE.TRAIL_DT;
      this.trail.push({ x: this.x, y: this.y, t: 0 });
      if (this.trail.length > 14) this.trail.shift();
    }
    for (var i = 0; i < this.trail.length; i++) this.trail[i].t += dt;
  };

  /* -------------------------------------------------------------- player */
  function Player(sim) {
    Walker.call(this, sim, { speed: sim.cfg.playerSpeed });
    this.kind = 'player';
    this.radius = sim.cfg.playerRadius;
    this.spawn = sim.maze.playerStart;
    this.reset();
  }
  Player.prototype = Object.create(Walker.prototype);
  Player.prototype.constructor = Player;

  /** OVERCLOCK meter: a short, earned burst of extra speed. */
  Player.prototype.speedScale = function () {
    var s = Walker.prototype.speedScale.call(this);
    if (this.boosting && this.boost > 0) s *= this.cfg.boostFactor;
    return s;
  };

  Player.prototype.reset = function () {
    this.speed = this.cfg.playerSpeed;
    this.boost = 0.4;            // OVERCLOCK meter, 0..1
    this.boosting = false;
    this.boostCool = 0;
    this.setTile(this.spawn.c, this.spawn.r, 'left');
  };

  Player.prototype.passable = function (c, r) {
    return this.sim.maze.open(c, r, false);
  };

  Player.prototype.onEnter = function (c, r) {
    var got = this.sim.maze.eat(c, r);
    if (got === 1) this.sim.events.push({ e: 'dot', c: c, r: r });
    else if (got === 2) {
      this.sim.events.push({ e: 'power', c: c, r: r });
      this.sim.frighten();
    }
    if (got) this.boost = Math.min(1, this.boost + this.cfg.boostPerDot);
  };

  /* ------------------------------------------------------------- daemons */
  function Daemon(sim, idx, type) {
    Walker.call(this, sim, { speed: sim.cfg.daemonSpeed });
    this.kind = 'daemon';
    this.idx = idx;
    this.type = type;
    this.def = OC.DAEMONS[type] || OC.DAEMONS.sentinel;
    this.radius = sim.cfg.daemonRadius;
    var b = sim.maze.berths[idx % sim.maze.berths.length];
    this.berth = { c: b.c, r: b.r };
    this.releaseAt = 0;
    this.state = 'home';          // home | leaving | out | eyes
    this.phase = 'wander';
    this.phaseT = rng(sim.cfg.wander[0], sim.cfg.wander[1]);
    this.flipT = 0;
    this.patrolT = 0;
    this.patrol = null;
    this.lastSeen = null;
    this.lastSeenT = -99;
    this.seen = false;
    this.allowRev = true;
    this.eatenT = 0;
    this.reset();
  }
  Daemon.prototype = Object.create(Walker.prototype);
  Daemon.prototype.constructor = Daemon;

  Daemon.prototype.reset = function (releaseDelay) {
    this.state = 'home';
    this.phase = 'wander';
    this.phaseT = rng(this.cfg.wander[0], this.cfg.wander[1]);
    this.flipT = 0;
    this.slowT = 0;
    this.allowRev = true;
    this.patrol = null; this.patrolT = 0;
    this.lastSeen = null; this.lastSeenT = -99; this.seen = false;
    this.setTile(this.berth.c, this.berth.r, 'up');
    this.releaseAt = this.sim.time + (releaseDelay === undefined
      ? this.cfg.release[this.idx] + rng(-0.6, 0.6) : releaseDelay);
  };

  Daemon.prototype.passable = function (c, r) {
    var m = this.sim.maze;
    var here = this.tile();
    var loose = this.state === 'leaving' || this.state === 'eyes' ||
      m.insidePen(here.c, here.r) || m.gateAt(here.c, here.r);
    if (loose) return m.open(c, r, true) || m.insidePen(c, r);
    return m.open(c, r, false);
  };

  Daemon.prototype.isHunting = function () {
    return this.state === 'out' && this.phase === 'hunt' && this.sim.frightT <= 0;
  };

  Daemon.prototype.update = function (dt) {
    if (this.slowT > 0) this.slowT -= dt;
    if (this.flipT > 0) this.flipT -= dt;

    if (this.state === 'home') {
      if (this.sim.time >= this.releaseAt) {
        this.state = 'leaving';
        this.allowRev = true;
        this.sim.events.push({ e: 'release', idx: this.idx });
      } else {
        return;
      }
    }

    if (this.state === 'eyes') {
      this.speed = this.cfg.eyesSpeed;
      this.think(true);
      this.tryTurn();
      this.advance(dt);
      this.updateTrail(dt);
      var t = this.tile();
      if (t.c === this.berth.c && t.r === this.berth.r) {
        this.state = 'home';
        this.speed = this.cfg.daemonSpeed;
        this.reset(1.6);
        this.sim.events.push({ e: 'home', idx: this.idx });
      }
      return;
    }

    this.speed = this.cfg.daemonSpeed * this.sim.daemonSlow;

    // hunt / wander phases: this is what makes them read as personalities
    this.phaseT -= dt;
    if (this.phaseT <= 0) {
      this.phase = this.phase === 'hunt' ? 'wander' : 'hunt';
      var span = this.phase === 'hunt' ? this.cfg.hunt : this.cfg.wander;
      this.phaseT = rng(span[0], span[1]);
      this.flipT = 0.55;
      this.allowRev = true;
      if (this.phase === 'hunt') this.sim.events.push({ e: 'hunt', idx: this.idx });
    }

    if (this.state === 'leaving') {
      this.think(false, true, dt);
    } else {
      this.think(false, false, dt);
    }
    this.tryTurn();
    this.advance(dt);
    this.updateTrail(dt);

    if (this.state === 'leaving') {
      var p = this.tile();
      if (!this.sim.maze.insidePen(p.c, p.r) && !this.sim.maze.gateAt(p.c, p.r)) {
        this.state = 'out';
        this.allowRev = false;
      }
    }
  };

  /** Which way at this tile?  Decisions happen on entering a tile, so a daemon
      only ever picks a direction at a junction and never mid-corridor. */
  Daemon.prototype.think = function (eyes, leaving, dt) {
    var sim = this.sim, m = sim.maze;
    var t = this.tile();
    var opts = m.neighbors(t.c, t.r, 'door');
    if (leaving || this.state === 'leaving' || eyes) {
      opts = m.neighbors(t.c, t.r, 'pen');
    }
    var i, keep = [];
    for (i = 0; i < opts.length; i++) {
      if (opts[i].dir !== OC.opposite[this.dir] || this.allowRev || opts.length === 1) keep.push(opts[i]);
    }
    if (!keep.length) { this.allowRev = true; keep = opts; }
    if (keep.length === 1 && keep[0].dir === this.dir) { this.allowRev = false; return; }

    var target, mode = 'best';
    if (eyes) {
      target = this.berth; mode = 'best';
    } else if (leaving || this.state === 'leaving') {
      target = m.penOutside[0]; mode = 'best';
    } else if (sim.frightT > 0) {
      target = sim.player.tile(); mode = 'worst';
    } else if (this.phase === 'wander') {
      target = this.wanderTarget(dt); mode = 'best';
    } else {
      target = this.huntTarget(dt); mode = 'best';
    }

    var field = sim.field(target.c, target.r, (leaving || this.state === 'leaving' || eyes) ? 'pen' : 'door');
    var bestScore = null, pickDir = null, ties = [];
    var secondScore = null, secondDir = null;
    for (i = 0; i < keep.length; i++) {
      var n = keep[i];
      var d = field[n.r * COLS + n.c];
      if (d < 0) continue;
      var score = mode === 'best' ? d : 1e6 - d;
      // do not pile up: a branch another daemon is already working is worse
      if (!eyes && this.state !== 'leaving') score += this.crowdPenalty(n.c, n.r);
      if (bestScore === null || score < bestScore - 0.001) {
        secondScore = bestScore; secondDir = pickDir;
        bestScore = score; pickDir = n.dir; ties = [n.dir];
      } else if (Math.abs(score - bestScore) < 0.001) {
        ties.push(n.dir);
      } else if (secondScore === null || score < secondScore - 0.001) {
        secondScore = score; secondDir = n.dir;
      }
    }
    this.allowRev = false;
    if (!pickDir) return;
    if (ties.length > 1 && this.type === 'drifter') pickDir = OC.pick(ties);
    // personality: sometimes take the second-best road at a junction
    if (secondDir && OC.random() < (OC.NOISE[this.type] || 0.1)) pickDir = secondDir;
    if (pickDir === this.dir) return;
    this.want = pickDir;
    this.wantT = 1.0;
    this.wantHeld = true;
  };

  /** Penalty for walking into a knot of daemons: keeps the pack spread out so
      the player is never boxed in by three of them at once. */
  Daemon.prototype.crowdPenalty = function (c, r) {
    var pen = 0;
    for (var i = 0; i < this.sim.daemons.length; i++) {
      var o = this.sim.daemons[i];
      if (o === this || (o.state !== 'out' && o.state !== 'leaving')) continue;
      var d = dist(c, r, o.tc, o.tr, true);
      if (d <= 3.5) pen += (4.5 - d);
    }
    return pen;
  };

  Daemon.prototype.wanderTarget = function (dt) {
    var m = this.sim.maze;
    this.patrolT -= dt || 0.02;
    var t = this.tile();
    var field = this.sim.field(this.berth.c, this.berth.r, 'door');
    var home = field[t.r * COLS + t.c];
    // arrived home, or bored: pick another corner of the map to loiter in.
    // Never right outside the gate - that would make the pen a permanent mine.
    if (!this.patrol || this.patrolT <= 0 || (home >= 0 && home <= 2)) {
      this.patrolT = rng(5, 9);
      var cands = [], i;
      var nodes = this.sim.spotTiles;
      var lo = this.cfg.patrol ? this.cfg.patrol[0] : 5;
      var hi = this.cfg.patrol ? this.cfg.patrol[1] : 14;
      for (i = 0; i < nodes.length; i += 2) {
        var n = nodes[i];
        var d = field[n.r * COLS + n.c];
        if (d >= lo && d <= hi) cands.push(n);
      }
      if (!cands.length) {
        for (i = 0; i < nodes.length; i += 2) cands.push(nodes[i]);
      }
      var pick = cands.length ? OC.pick(cands) : this.berth;
      this.patrol = { c: pick.c, r: pick.r };
    }
    return this.patrol;
  };

  /** Where this daemon thinks you are: the real tile while it can see you,
      otherwise the last place it saw you, and after a while just a guess. */
  Daemon.prototype.trackedTile = function () {
    var sim = this.sim;
    var p = sim.player.tile();
    var pf = sim.field(p.c, p.r, 'door');
    var me = this.tile();
    var d = pf[me.r * COLS + me.c];
    this.seen = d >= 0 && d <= (this.cfg.sight || OC.SIGHT);
    if (this.seen) { this.lastSeen = p; this.lastSeenT = sim.time; return p; }
    if (this.lastSeen && sim.time - this.lastSeenT <= (this.cfg.memory || OC.MEMORY)) return this.lastSeen;
    return this.wanderTarget(0);
  };

  Daemon.prototype.huntTarget = function (dt) {
    var sim = this.sim;
    var p = this.trackedTile();
    var fresh = this.seen;
    switch (this.type) {
      case 'phantom': return fresh ? sim.aheadTile(4) : p;
      case 'stalker': {
        var me = this.tile();
        var far = dist(me.c, me.r, p.c, p.r, true) > 4.5;
        return far ? (fresh ? sim.aheadTile(3) : p) : sim.farFromPlayer(me);
      }
      case 'drifter': {
        var me2 = this.tile();
        if (fresh && dist(me2.c, me2.r, p.c, p.r, true) < 7 &&
            (this.idx + Math.floor(sim.time)) % 2 === 0) {
          return p;
        }
        return this.wanderTarget(dt);
      }
      case 'warden': return fresh ? sim.behindTile(5) : p;
      default: return p;
    }
  };

  /* ------------------------------------------------------------ the sim */
  function Sim(levelIdx, opts) {
    opts = opts || {};
    this.levelIdx = levelIdx;
    this.cfg = OC.LEVELS[levelIdx % OC.LEVELS.length];
    this.maze = new OC.Maze(levelIdx);
    this.time = 0;
    this.frightT = 0;
    this.combo = 0;
    this.events = [];
    this.fields = {};
    this.trailOn = opts.trail !== false;
    this.player = new Player(this);
    this.daemons = [];
    for (var i = 0; i < this.cfg.crew.length; i++) {
      this.daemons.push(new Daemon(this, i, this.cfg.crew[i]));
    }
    this.spotTiles = [];
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        if (this.maze.open(c, r, false)) this.spotTiles.push({ c: c, r: r });
      }
    }
    this.dropTimer = rng(8, 12);
    this.drop = null;
    this.done = false;
    // quiet mercy: after every death in this maze the crew walks a little
    // slower (3 % per death, at most 3 times).  The player never sees a
    // message; the maze just gets kinder after each mistake.
    this.mercy = 0;
    this.daemonSlow = 1;
  }

  Sim.prototype.field = function (c, r, mode) {
    var key = mode + ':' + r * COLS + c;
    var f = this.fields[key];
    if (!f) {
      if (Object.keys(this.fields).length > 900) this.fields = {};
      f = this.maze.distField(c, r, mode);
      this.fields[key] = f;
    }
    return f;
  };

  /** Tile the player is heading for, `steps` tiles down its current lane. */
  Sim.prototype.aheadTile = function (steps) {
    var p = this.player.tile(), v = OC.dirVec[this.player.dir];
    var c = p.c, r = p.r;
    for (var i = 0; i < steps; i++) {
      if (!this.maze.open(c + v[0], r + v[1], false)) break;
      c = OC.wrapCol(c + v[0]); r += v[1];
    }
    return { c: c, r: r };
  };

  Sim.prototype.behindTile = function (steps) {
    var p = this.player.tile(), v = OC.dirVec[this.player.dir];
    var c = p.c, r = p.r;
    for (var i = 0; i < steps; i++) {
      if (!this.maze.open(c - v[0], r - v[1], false)) break;
      c = OC.wrapCol(c - v[0]); r -= v[1];
    }
    return { c: c, r: r };
  };

  /** A tile that is far from the player, used by the daemon that camps. */
  Sim.prototype.farFromPlayer = function (near) {
    var field = this.field(near.c, near.r, 'door');
    var pf = this.field(this.player.tc, this.player.tr, 'door');
    var best = null, bestScore = -1;
    for (var i = 0; i < this.spotTiles.length; i++) {
      var n = this.spotTiles[i];
      var d = field[n.r * COLS + n.c];
      if (d < 0) continue;
      var s = d - pf[n.r * COLS + n.c] * 2;
      if (s > bestScore) { bestScore = s; best = n; }
    }
    return best || this.player.tile();
  };

  Sim.prototype.setIntent = function (dir, held, boost) {
    this.player.queue(dir, held);
    this.wantBoost = !!boost;
  };

  /** The OVERCLOCK meter: drains while held, refills while not, and needs a
      real charge before it will spin up again. */
  Sim.prototype.updateBoost = function (dt) {
    var p = this.player, cfg = this.cfg;
    p.boostCool = Math.max(0, p.boostCool - dt);
    if (this.wantBoost && !p.boosting && p.boost >= cfg.boostNeed && p.boostCool <= 0) {
      p.boosting = true;
      this.events.push({ e: 'boostStart' });
    } else if (!this.wantBoost && p.boosting) {
      p.boosting = false;
      this.boostEvents++;
    }
    if (p.boosting) {
      p.boost = Math.max(0, p.boost - cfg.boostDrain * dt);
      if (p.boost <= 0) {
        p.boosting = false;
        p.boostCool = cfg.boostCooldown;
        this.events.push({ e: 'boostEnd' });
      }
    } else {
      p.boost = Math.min(1, p.boost + cfg.boostRefill * dt);
    }
  };

  Sim.prototype.update = function (dt) {
    if (this.done) return;
    this.time += dt;
    this.events.length = 0;

    if (this.frightT > 0) {
      this.frightT -= dt;
      if (this.frightT <= 0) {
        this.frightT = 0;
        this.events.push({ e: 'frightEnd' });
      }
    }

    this.updateBoost(dt);
    this.player.step(dt);
    for (var i = 0; i < this.daemons.length; i++) this.daemons[i].update(dt);

    // collisions: real circle overlap, both hitboxes are smaller than a tile
    var p = this.player;
    for (var k = 0; k < this.daemons.length; k++) {
      var d = this.daemons[k];
      if (d.state === 'home' || d.state === 'eyes') continue;
      if (dist(p.x, p.y, d.x, d.y, true) >= this.cfg.hitDistance) continue;
      if (this.frightT > 0) {
        this.combo++;
        d.state = 'eyes';
        d.allowRev = true;
        d.trail.length = 0;
        this.events.push({ e: 'eat', idx: k, combo: this.combo, c: d.tc, r: d.tr });
      } else {
        this.done = true;
        this.events.push({ e: 'death', c: p.tc, r: p.tr });
        return;
      }
    }

    // bonus chips
    if (this.drop) {
      this.drop.t -= dt;
      if (this.drop.t <= 0) { this.drop = null; }
      else if (dist(p.x, p.y, this.drop.c, this.drop.r, true) < 0.55) {
        this.events.push({ e: 'drop', c: this.drop.c, r: this.drop.r });
        this.drop = null;
      }
    } else {
      this.dropTimer -= dt;
      if (this.dropTimer <= 0) {
        var s = OC.pick(this.maze.dropSpawns);
        this.drop = { c: s.c, r: s.r, t: 9 };
        this.dropTimer = rng(16, 24);
        this.events.push({ e: 'dropSpawn', c: s.c, r: s.r });
      }
    }

    if (this.maze.remaining <= 0 && !this.done) {
      this.done = true;
      if (this.frightT > 0) { this.frightT = 0; this.events.push({ e: 'frightEnd' }); }
      this.events.push({ e: 'clear' });
    }
  };

  // the player's step is the plain walker step plus its own trail bookkeeping
  Sim.prototype.playerStep = function (dt) { this.player.step(dt); };
  Walker.prototype.step = function (dt) {
    if (this.want && this.want !== this.dir && this.want === OC.opposite[this.dir] && this.dir !== 'none') {
      this.turnTo(this.want);          // reverse: always available, right away
    }
    this.tryTurn();
    this.advance(dt);
    this.updateTrail(dt);
    if (this.wantT > 0) {
      this.wantT -= dt;
      if (this.wantT <= 0 && !this.wantHeld) this.want = null;
    }
  };

  /** After a death: the player goes back to its corner and every daemon walks
      home and sleeps until its release time again. */
  Sim.prototype.respawn = function () {
    this.player.reset();
    this.mercy = Math.min(3, this.mercy + 1);
    this.daemonSlow = 1 - 0.03 * this.mercy;
    this.frightT = 0;
    this.combo = 0;
    this.done = false;
    this.drop = null;
    this.dropTimer = rng(8, 12);
    for (var i = 0; i < this.daemons.length; i++) this.daemons[i].reset(this.cfg.release[i] * 0.6 + i * 1.5);
  };

  Sim.prototype.frighten = function () {
    this.frightT = this.cfg.fright;
    this.combo = 0;
    for (var i = 0; i < this.daemons.length; i++) {
      var d = this.daemons[i];
      if (d.state === 'out') { d.want = null; }
    }
  };

  OC.Sim = Sim;
  OC.Walker = Walker;
  OC.Player = Player;
  OC.Daemon = Daemon;
})(typeof window !== 'undefined' ? window : globalThis);
