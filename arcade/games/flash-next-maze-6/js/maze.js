/* OVERCLOCK — maze.js : runtime model for the generated mazes (js/mazes.js).
   Layouts come from tools/gen_mazes.py; '#' is wall, anything else is floor.
   These mazes have no dead ends, no trap corridors and no open rooms, and the
   edge rows listed in `tunnels` wrap around.  The enemy pen sits on cells that
   are wall in the exported layout, so the maze the player walks is exactly the
   maze that mazecheck.py measures.

   Also usable from Node (tools/bot.mjs) — no DOM involved. */
(function (root) {
  'use strict';
  var OC = root.OC = root.OC || {};

  var T = OC.T || 26, COLS = OC.COLS || 28, ROWS = OC.ROWS || 21;

  function Maze(levelIdx) {
    var def = OC.MAZES[((levelIdx % OC.MAZES.length) + OC.MAZES.length) % OC.MAZES.length];
    this.def = def;
    this.name = def.name;
    this.tagline = def.tag;
    this.grid = new Uint8Array(COLS * ROWS);    // 0 floor, 1 wall, 2 gate
    this.pellet = new Uint8Array(COLS * ROWS);  // 0 none, 1 dot, 2 power
    this.tunnels = def.tunnels.slice();
    this.gates = def.gates.map(function (p) { return { c: p[0], r: p[1] }; });
    this.penCells = def.pen.map(function (p) { return { c: p[0], r: p[1] }; });
    this.penOutside = def.penOutside.map(function (p) { return { c: p[0], r: p[1] }; });
    this.playerStart = { c: def.player[0], r: def.player[1] };
    this.dropSpawns = def.drops.map(function (p) { return { c: p[0], r: p[1] }; });
    this.berths = this.pickBerths();
    this.remaining = 0;
    this.totalPellets = 0;

    for (var r = 0; r < ROWS; r++) {
      var row = def.rows[r];
      for (var c = 0; c < COLS; c++) {
        var i = r * COLS + c;
        if (row[c] === '#') this.grid[i] = 1;
      }
    }
    // the pen and its gates are wall in the layout; gates become passable doors
    for (var k = 0; k < this.penCells.length; k++) {
      var p = this.penCells[k];
      this.grid[p.r * COLS + p.c] = 1;
    }
    for (var g = 0; g < this.gates.length; g++) {
      var q = this.gates[g];
      this.grid[q.r * COLS + q.c] = 2;
    }
    // one pellet on every corridor tile, powers on their own cells
    for (var r2 = 0; r2 < ROWS; r2++) {
      for (var c2 = 0; c2 < COLS; c2++) {
        var j = r2 * COLS + c2;
        if (this.grid[j] !== 0) continue;
        if (c2 === this.playerStart.c && r2 === this.playerStart.r) continue;
        this.pellet[j] = 1;
        this.remaining++;
      }
    }
    for (var w = 0; w < def.powers.length; w++) {
      var pw = def.powers[w], i2 = pw[1] * COLS + pw[0];
      if (this.pellet[i2] === 1) this.remaining--;
      this.pellet[i2] = 2;
      this.remaining++;
    }
    this.totalPellets = this.remaining;
    this.door = this.gates[0];
  }

  /* Berths: one per daemon, spread over the pen so they never stack. */
  Maze.prototype.pickBerths = function () {
    var gate = this.def.gates[0][1];
    var cells = this.penCells.slice().sort(function (a, b) {
      var da = Math.abs(a.r - gate), db = Math.abs(b.r - gate);
      return da !== db ? da - db : a.c - b.c;
    });
    var out = [];
    for (var k = 0; k < 6 && cells.length; k++) {
      out.push(cells[Math.floor(k * cells.length / 6) % cells.length]);
    }
    return out;
  };

  Maze.prototype.idx = function (c, r) { return r * COLS + c; };
  Maze.prototype.wrapC = function (c) { return ((c % COLS) + COLS) % COLS; };
  Maze.prototype.isTunnelRow = function (r) { return this.tunnels.indexOf(r) >= 0; };

  Maze.prototype.wallAt = function (c, r) { return !this.open(c, r, false); };

  Maze.prototype.gateAt = function (c, r) {
    if (r < 0 || r >= ROWS) return false;
    return this.grid[r * COLS + this.wrapC(c)] === 2;
  };

  Maze.prototype.insidePen = function (c, r) {
    if (r < 0 || r >= ROWS) return false;
    c = this.wrapC(c);
    for (var i = 0; i < this.penCells.length; i++) {
      if (this.penCells[i].c === c && this.penCells[i].r === r) return true;
    }
    return false;
  };

  /** Passable for the player (and for daemons that are not leaving the pen).
      Columns wrap, but only tunnel rows have floor at the edge, so wrapping
      anywhere else simply hits a wall. */
  Maze.prototype.open = function (c, r, throughGate) {
    if (r < 0 || r >= ROWS) return false;
    var g = this.grid[r * COLS + this.wrapC(c)];
    if (g === 1) return false;
    if (g === 2 && !throughGate) return false;
    return true;
  };

  Maze.prototype.pelletAt = function (c, r) {
    if (r < 0 || r >= ROWS) return 0;
    return this.pellet[r * COLS + this.wrapC(c)];
  };

  Maze.prototype.eat = function (c, r) {
    if (r < 0 || r >= ROWS) return 0;
    var i = r * COLS + this.wrapC(c), v = this.pellet[i];
    if (v) { this.pellet[i] = 0; this.remaining--; }
    return v;
  };

  /** BFS distance field from (c0,r0); -1 = unreachable.  `mode`:
      'player' (no gates), 'door' (gates passable), 'pen' (pen + gates passable). */
  Maze.prototype.distField = function (c0, r0, mode, out) {
    var throughGate = mode === 'door' || mode === 'pen';
    var f = out && out.length === COLS * ROWS ? out : new Int16Array(COLS * ROWS);
    f.fill(-1);
    var inPen = mode === 'pen';
    var ok = function (c, r) {
      if (r < 0 || r >= ROWS) return false;
      var cc = ((c % COLS) + COLS) % COLS;
      var g = this.grid[r * COLS + cc];
      if (g === 2) return throughGate;
      if (g === 1) return inPen && this.insidePen(cc, r);
      return true;
    }.bind(this);
    if (!ok(c0, r0)) return f;
    var q = [r0 * COLS + this.wrapC(c0)];
    f[q[0]] = 0;
    var head = 0;
    while (head < q.length) {
      var i = q[head++];
      var c = i % COLS, r = (i - c) / COLS;
      var nd = f[i] + 1;
      for (var k = 0; k < 4; k++) {
        var dc = [1, -1, 0, 0][k], dr = [0, 0, 1, -1][k];
        var nc = this.wrapC(c + dc), nr = r + dr;
        if (!ok(nc, nr)) continue;
        var j = nr * COLS + nc;
        if (f[j] !== -1) continue;
        f[j] = nd;
        q.push(j);
      }
    }
    return f;
  };

  /** Neighbour tiles of (c,r) a walker can step into (wrap aware).  mode:
      'player' | 'door' (gates passable) | 'pen' (gates + pen interior). */
  Maze.prototype.neighbors = function (c, r, mode) {
    var out = [];
    var names = ['right', 'left', 'down', 'up'];
    var dcs = [1, -1, 0, 0], drs = [0, 0, 1, -1];
    var gate = mode === 'pen' || mode === 'door';
    for (var k = 0; k < 4; k++) {
      var nc = this.wrapC(c + dcs[k]), nr = r + drs[k];
      if (nr < 0 || nr >= ROWS) continue;
      var g = this.grid[nr * COLS + nc];
      var ok = (g === 0) || (g === 2 && gate) || (g === 1 && mode === 'pen' && this.insidePen(nc, nr));
      if (ok) out.push({ dir: names[k], c: nc, r: nr });
    }
    return out;
  };

  Maze.prototype.dirOf = function (dc, dr) {
    if (dc > 0) return 'right';
    if (dc < 0) return 'left';
    if (dr > 0) return 'down';
    if (dr < 0) return 'up';
    return 'none';
  };

  OC.COLS = COLS;
  OC.ROWS = ROWS;
  OC.Maze = Maze;
})(typeof window !== 'undefined' ? window : globalThis);
