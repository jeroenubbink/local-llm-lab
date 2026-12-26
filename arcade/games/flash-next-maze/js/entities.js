/* OVERCLOCK — entities.js : grid movement, player + daemon AI.
 * All movement is tile-center to tile-center so turns are crisp. */
(function (root) {
  'use strict';
  var OC = root.OC;
  var T = OC.T, COLS = OC.COLS, ROWS = OC.ROWS;
  var DIRS = ['up', 'down', 'left', 'right'];

  function opp(d) { return OC.opposite[d]; }
  function vec(d) { return OC.dirVec[d]; }

  /* advance an entity {c,r,x,y,dir} by stepPx along its dir.
   * onCenter(e, arrivedTileC, arrivedTileR) fires at every tile center.
   * blockedCb(e) may change e.dir and return true to continue. */
  function advance(e, stepPx, canMove, onCenter, onBlocked) {
    var remaining = stepPx, guard = 64;
    while (remaining > 0.0001 && e.dir && guard--) {
      var v = vec(e.dir), dx = v[0], dy = v[1];
      var cx = OC.tileCenterX(e.c), cy = OC.tileCenterY(e.r);
      if (e.x === cx && e.y === cy && !canMove(e, e.dir)) {
        var turned = onBlocked ? onBlocked(e) : false;
        if (!turned) { e.blocked = true; return; }
        continue;
      }
      e.blocked = false;
      var along = (e.x - cx) * dx + (e.y - cy) * dy;
      var toNext = T / 2 - along;
      if (toNext < 0) toNext = 0;
      var step = Math.min(remaining, toNext);
      e.x += dx * step; e.y += dy * step; remaining -= step;
      if (step >= toNext - 0.0001) {
        e.c += dx; e.r += dy;
        e.x = OC.tileCenterX(e.c); e.y = OC.tileCenterY(e.r);
        if (onCenter) onCenter(e);
      }
    }
  }
  OC.advance = advance;

  /* ------------------------------- player ------------------------------- */
  function Player(game) {
    this.game = game;
    this.mouth = 0;
    this.spin = 0;
    this.reset();
  }
  Player.prototype.reset = function () {
    var s = this.game.maze.playerStart;
    this.c = s.c; this.r = s.r;
    this.x = OC.tileCenterX(s.c); this.y = OC.tileCenterY(s.r);
    this.dir = 'left'; this.nextDir = 'left';
    this.blocked = false; this.alive = true;
    this.mouth = 0; this.spin = 0;
  };
  Player.prototype.update = function (dt) {
    var g = this.game, m = g.maze;
    var md = OC.Input.moveDir;
    if (md) this.nextDir = md;
    if (this.nextDir === opp(this.dir) && this.dir) this.dir = this.nextDir;

    var speed = g.playerSpeed();
    this.mouth += dt * (this.blocked ? 3 : 10.5);
    var self = this;
    advance(this, speed * T * dt,
      function (e, d) {
        var v = vec(d);
        return m.open(e.c + v[0], e.r + v[1], false);
      },
      function (e) {
        // tunnel wrap
        if (e.c < 0) { e.c = COLS - 1; e.x = OC.tileCenterX(e.c); }
        else if (e.c >= COLS) { e.c = 0; e.x = OC.tileCenterX(e.c); }
        g.onPlayerTile(e.c, e.r);
        if (e.nextDir && e.nextDir !== e.dir) {
          var v2 = vec(e.nextDir);
          if (m.open(e.c + v2[0], e.r + v2[1], false)) e.dir = e.nextDir;
        }
      },
      function (e) {
        if (e.nextDir && e.nextDir !== e.dir) {
          var v2 = vec(e.nextDir);
          if (m.open(e.c + v2[0], e.r + v2[1], false)) { e.dir = e.nextDir; return true; }
        }
        return false;
      });
    // pellet on current tile even when stopped mid-corridor
    g.onPlayerTile(this.c, this.r);
  };
  OC.Player = Player;

  /* ------------------------------ daemon ------------------------------- */
  var PROFILES = [
    { key: 'sentinel', color: '#ff3b4e', glow: '#ff0022', name: 'SENTINEL', trait: 'HUNTS YOU DIRECTLY',     speed: 0.90 },
    { key: 'phantom',  color: '#2fe0ff', glow: '#00b7ff', name: 'PHANTOM',  trait: 'AMBUSHES 4 TILES AHEAD',  speed: 0.90 },
    { key: 'shadow',   color: '#b66bff', glow: '#9026ff', name: 'SHADOW',   trait: 'MIRRORS YOUR POSITION',   speed: 0.88 },
    { key: 'captain',  color: '#ffd23e', glow: '#ffb300', name: 'CAPTAIN',  trait: 'HUNTS CLOSE, LODGES FAR', speed: 0.92 },
    { key: 'drone',    color: '#7dff9a', glow: '#19ff5e', name: 'DRONE',    trait: 'ROAMS ERRATICALLY',       speed: 0.86 },
    { key: 'warden',   color: '#f2f5ff', glow: '#9fb4ff', name: 'WARDEN',   trait: 'ALWAYS RUSHES THE DOOR',  speed: 0.94 }
  ];
  OC.DAEMON_PROFILES = PROFILES;
  OC.LEVEL_DAEMONS = [3, 4, 4, 5, 5, 6];

  function Daemon(game, idx) {
    this.game = game;
    this.idx = idx;
    this.p = PROFILES[idx % PROFILES.length];
    this.reset(false);
  }
  Daemon.prototype.reset = function (soft) {
    var g = this.game, m = g.maze;
    var b = m.berths[this.idx % m.berths.length];
    this.home = { c: b.c, r: b.r };
    this.c = b.c; this.r = b.r;
    this.x = OC.tileCenterX(b.c); this.y = OC.tileCenterY(b.r);
    this.baseY = this.y;
    this.dir = null;
    this.state = 'pen';
    this.stateT = 0;
    this.releaseT = [0, 3, 7, 12, 18, 26][this.idx % 6];
    this.field = null; this.fieldKey = '';
    this.reverseQueued = false;
    this.bobPhase = this.idx * 1.1;
    this.path = null;
    this.pathT = 0;
    if (!soft) this.forceFieldKey = null;
  };
  Daemon.prototype.insidePen = function () {
    var m = this.game.maze;
    return (this.r > m.door.r) || m.gateAt(this.c, this.r);
  };
  Daemon.prototype.doorTop = function () {
    var m = this.game.maze;
    return { c: m.door.c, r: m.door.r - 1 };
  };
  Daemon.prototype.release = function () {
    // scripted exit: slide along pen row to gate column, rise through gate, join corridor
    var m = this.game.maze;
    var col = this.home.c < 14 ? m.gates[0].c : m.gates[1].c;
    var top = this.doorTop();
    this.path = [
      { x: OC.tileCenterX(col), y: this.baseY },
      { x: OC.tileCenterX(col), y: OC.tileCenterY(top.r) },
      { x: OC.tileCenterX(top.c), y: OC.tileCenterY(top.r) }
    ];
    this.state = 'leaving';
    this.pathT = 0;
    this.dir = 'left';
  };
  Daemon.prototype.finishPath = function () {
    var m = this.game.maze;
    if (this.state === 'leaving') {
      var top = this.doorTop();
      this.c = top.c; this.r = top.r;
      this.x = OC.tileCenterX(top.c); this.y = OC.tileCenterY(top.r);
      this.state = 'roam';
      this.dir = this.game.player.c <= top.c ? 'left' : 'right';
    } else if (this.state === 'entering') {
      this.reset(true);
      this.releaseT = this.game.time - this.game.penCycleT + 1.2;
    }
  };
  Daemon.prototype.update = function (dt) {
    var g = this.game, m = g.maze, self = this;
    this.stateT += dt;
    var sp = g.daemonSpeed() * this.p.speed;

    if (this.state === 'pen') {
      this.y = this.baseY + Math.sin((g.time + this.bobPhase) * 4.2) * 3.2;
      if (g.time - g.penCycleT > this.releaseT || g.aggro) this.release();
      return;
    }
    if (this.state === 'leaving' || this.state === 'entering') {
      var sp2 = sp * 1.15;
      var pi = Math.floor(this.pathT);
      var wp = this.path[pi];
      if (!wp) { this.finishPath(); return; }
      var dx = wp.x - this.x, dy = wp.y - this.y;
      var dd = Math.hypot(dx, dy), step = sp2 * T * dt;
      if (dd <= step) { this.x = wp.x; this.y = wp.y; this.pathT = pi + 1; if (pi + 1 >= this.path.length) this.finishPath(); }
      else { this.x += dx / dd * step; this.y += dy / dd * step; }
      return;
    }
    if (this.state === 'eaten') {
      var top2 = this.doorTop();
      if (this.c === top2.c && this.r === top2.r) {
        this.state = 'entering';
        var col2 = this.home.c < 14 ? m.gates[0].c : m.gates[1].c;
        this.path = [
          { x: OC.tileCenterX(col2), y: OC.tileCenterY(m.door.r) },
          { x: OC.tileCenterX(this.home.c), y: this.baseY }
        ];
        this.pathT = 0;
        return;
      }
      sp *= 1.8;
    }

    var frightened = (g.frightT > 0 && this.state === 'roam');
    var eaten = (this.state === 'eaten');
    if (frightened) sp *= 0.58;

    if (this.reverseQueued) { this.dir = opp(this.dir); this.reverseQueued = false; }

    // choose the distance field for this decision cycle
    var field = this.fieldFor(eaten, frightened);

    var self2 = this;
    advance(this, sp * T * dt,
      function (e, dir) {
        var v = vec(dir);
        var nc = e.c + v[0], nr = e.r + v[1];
        if (e.state === 'eaten') return m.open(nc, nr, true);
        return m.open(nc, nr, false);
      },
      function (e) {
        if (e.c < 0) { e.c = COLS - 1; e.x = OC.tileCenterX(e.c); }
        else if (e.c >= COLS) { e.c = 0; e.x = OC.tileCenterX(e.c); }
        e.dir = e.dir || 'left';
        var prev = e.dir;
        var choice = self2.decide(field, frightened, eaten);
        if (choice) e.dir = choice; else e.dir = opp(prev);
      },
      function (e) { e.dir = opp(e.dir); return true; });
  };
  Daemon.prototype.fieldFor = function (eaten, frightened) {
    var g = this.game, m = g.maze;
    if (eaten) {
      if (g.doorField == null) {
        var top = this.doorTop();
        g.doorField = m.distField(top.c, top.r, true);
      }
      return g.doorField;
    }
    if (frightened || this.p.key === 'sentinel') return g.playerField();
    var t = this.targetTile();
    if (m.wallAt(t.c, t.r) || m.gateAt(t.c, t.r)) t = nearestOpen(m, t.c, t.r);
    var key = this.p.key + ':' + t.c + ',' + t.r;
    if (this.fieldKey !== key || !this.field) {
      this.field = m.distField(t.c, t.r, false);
      this.fieldKey = key;
    }
    return this.field;
  };
  function nearestOpen(m, c0, r0) {
    for (var rad = 1; rad <= 8; rad++) {
      for (var dc = -rad; dc <= rad; dc++) {
        for (var dr = -rad; dr <= rad; dr++) {
          if (Math.max(Math.abs(dc), Math.abs(dr)) !== rad) continue;
          var c = c0 + dc, r = r0 + dr;
          if (m.open(c, r, false)) return { c: c, r: r };
        }
      }
    }
    return { c: c0, r: r0 };
  }
  Daemon.prototype.targetTile = function () {
    var g = this.game, m = g.maze, p = g.player, pc = p.c, pr = p.r;
    var k = this.p.key;
    if (k === 'phantom') {
      var v = vec(p.dir || 'left');
      for (var i = 1; i <= 4; i++) {
        var tc = pc + v[0] * i, tr = pr + v[1] * i;
        if (tc < 0) tc = COLS - 1; if (tc >= COLS) tc = 0;
        if (m.wallAt(tc, tr)) return { c: pc + v[0] * (i - 1), r: pr + v[1] * (i - 1) };
      }
      return { c: pc + v[0] * 4, r: pr + v[1] * 4 };
    }
    if (k === 'shadow') {
      var mc = COLS - 1 - pc, mr = pr;
      if (m.wallAt(mc, mr) || m.gateAt(mc, mr)) return { c: pc, r: pr };
      return { c: mc, r: mr };
    }
    if (k === 'captain') {
      var dist = Math.abs(pc - this.c) + Math.abs(pr - this.r);
      if (dist < 9) { var v2 = vec(p.dir || 'left'); return { c: pc + v2[0] * 2, r: pr + v2[1] * 2 }; }
      return g.farCorner();
    }
    if (k === 'warden') {
      var v3 = vec(p.dir || 'left');
      return { c: pc + v3[0], r: pr + v3[1] };
    }
    return { c: this.c, r: this.r };
  };
  Daemon.prototype.decide = function (field, frightened, eaten) {
    var g = this.game, m = g.maze;
    var best = null, bestV = frightened ? -1 : Infinity;
    var order = ['up', 'left', 'down', 'right'];
    for (var i = 0; i < 4; i++) {
      var d = order[i];
      if (d === opp(this.dir)) continue;
      var v = vec(d), nc = this.c + v[0], nr = this.r + v[1];
      if (eaten ? !m.open(nc, nr, true) : !m.open(nc, nr, false)) continue;
      if (m.gateAt(nc, nr) && !eaten) continue;
      var f = field[nr * COLS + nc];
      if (f < 0) continue;
      var score = f + (this.p.key === 'drone' ? Math.random() * 3 : 0);
      if (frightened ? score > bestV : score < bestV) { bestV = score; best = d; }
    }
    if (!best) {
      // dead end: reverse allowed
      var d2 = opp(this.dir), v2 = vec(d2);
      if (eaten ? m.open(this.c + v2[0], this.r + v2[1], true) : m.open(this.c + v2[0], this.r + v2[1], false)) return d2;
    }
    return best;
  };
  OC.Daemon = Daemon;

  /* ---------------------------- data drops ------------------------------ */
  var DROP_CYCLE = ['CACHE CHIP', 'OVERCLOCK KEY', 'STACK COOKIE', 'GLITCH GUM', 'HOT PIXEL', 'BLOB JUICE', 'CORE FRUIT', 'MEGA BYTE'];
  var DROP_VALUE = [50, 100, 250, 500, 750, 1000, 2000, 5000];
  OC.DROP_CYCLE = DROP_CYCLE;
  OC.DROP_VALUE = DROP_VALUE;

  function Drop(game, seq) {
    var s = game.maze.dropSpawns;
    var sp = s[(game.dropCount + seq) % s.length];
    this.x = OC.tileCenterX(sp.c); this.y = OC.tileCenterY(sp.r);
    this.c = sp.c; this.r = sp.r;
    this.seq = seq % DROP_CYCLE.length;
    this.life = 7; this.t = 0;
  }
  OC.Drop = Drop;

})(typeof window !== 'undefined' ? window : globalThis);
