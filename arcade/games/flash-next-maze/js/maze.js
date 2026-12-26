/* OVERCLOCK — maze model + level layouts.
   Layouts are drawn as the LEFT HALF (14 cols, rows 0..23) and mirrored to 28 cols.
   Legend:
     #  wall            .  data bit (pellet)     o  overclock cell (power)
     ' ' empty floor    T  warp tunnel           G  daemon gate (player can't cross)
     P  player spawn    H  daemon berth (empty floor)     b  drop (bonus) spawn
   Center scaffold used by all sectors (guarantees the daemon pen is legal):
     r9  horizontal hub above the pen
     r10 gate row: G at col 13 (+mirror 14)
     r11..r13 pen interior (H berths)
     r14 pen bottom wall, r15 corridor under the pen
     r17 warp tunnel row
*/
(function (root) {
  'use strict';
  var OC = root.OC = root.OC || {};

  OC.LEVELS = [];
  function level(name, tagline, half) { OC.LEVELS.push({ name: name, tagline: tagline, half: half }); }

  /* ============ 1 : CACHE ALLEY — the warm-up loop ============ */
  level('CACHE ALLEY', 'THE WARM-UP LOOP', [
    '##############',
    '#o...........#',
    '#.##.####.##.#',
    '#............#',
    '#.##.####.##.#',
    '#.#........#.#',
    '#.##.####.##.#',
    '#.....##.....#',
    '#.###.##.###.#',
    '#..#..##...#..',
    '#.##.##.#.###G',
    '#.##.##.#.#HHH',
    '#.##.##.#.#HHH',
    '#.##.##.#.#HHH',
    '#.##.##.#.####',
    '#.##.##.#.....',
    '#.##.##.#.##.#',
    'T.............',
    '#.##.##.#.##.#',
    '#.##.....#...P',
    '#.##.##.#.##.#',
    '#.....##..b..#',
    '#o#...##...#.#',
    '##############'
  ]);

  /* ============ 2 : REGISTER ROWS — long lanes, fast daemons ============ */
  level('REGISTER ROWS', 'LONG LANES, FAST DAEMONS', [
    '##############',
    '#o...........#',
    '#.##########.#',
    '#.....##.....#',
    '#.##.####.##.#',
    '#............#',
    '#.##.####.##.#',
    '#.#........#.#',
    '#.#.######.#.#',
    '#.#...........',
    '#.#.....#.###G',
    '#.#.....#.#HHH',
    '#.#.....#.#HHH',
    '#.#.....#.#HHH',
    '#.#.....#.####',
    '#.#.....#..b..',
    '#.#.###.#.##.#',
    'T.............',
    '#.#.###.#.##.#',
    '#......##....P',
    '#.####.##.####',
    '#............#',
    '#o##.####.##.#',
    '##############'
  ]);

  /* ============ 3 : PIPE ORGAN — vertical slices ============ */
  level('PIPE ORGAN', 'VERTICAL SLICES', [
    '##############',
    '#o...........#',
    '#.#.#.##.#.#.#',
    '#.#.#.##.#.#.#',
    '#.............',
    '#.#.#.##.#.#.#',
    '#.#.#....#.#.#',
    '#..........#.#',
    '#.##.##.##.#.#',
    '#.#....#......',
    '#.#....#..###G',
    '#.#....#..#HHH',
    '#.#....#..#HHH',
    '#.#....#..#HHH',
    '#.#....#..####',
    '#.#....#......',
    '#.#.#.##.#.#.#',
    'T.............',
    '#.#.#.##.#.#.#',
    '#.#....#....bP',
    '#.#.#.##.#.#.#',
    '#.#.#....#.#.#',
    '#o#.#.##.#.#.#',
    '##############'
  ]);

  /* ============ 4 : THE LATTICE — pillars and open floors ============ */
  level('THE LATTICE', 'PILLARS AND OPEN FLOORS', [
    '##############',
    '#o...........#',
    '#.##########.#',
    '#..#..##..#..#',
    '#..#..##..#..#',
    '#.............',
    '#.##.#..#.##.#',
    '#....#..#....#',
    '##.#.#..#.#.##',
    '#..#......#...',
    '#.##.####.###G',
    '#.##.####.#HHH',
    '#.##.####.#HHH',
    '#.##.####.#HHH',
    '#.##.####.####',
    '#.##.####.....',
    '#.#......#.#.#',
    'T.............',
    '#.#.#.##.#.#.#',
    '#.##.....#...P',
    '#.##.##.#.##.#',
    '#..b..##.....#',
    '#o#...##...#.#',
    '##############'
  ]);

  /* ============ 5 : DEADLOCK DEPOT — twisty corridors, few escapes ============ */
  level('DEADLOCK DEPOT', 'TWISTY CORRIDORS, FEW EXITS', [
    '##############',
    '#o.....#.....#',
    '#.####.#.###.#',
    '#.#....#...#.#',
    '#.#.##.###.#.#',
    '#...#....#...#',
    '##.##.##.##.##',
    '#....#..#....#',
    '#.##.#..#.##.#',
    '#.#...........',
    '#.#.####..###G',
    '#.#.####..#HHH',
    '#.#.####..#HHH',
    '#.#.####..#HHH',
    '#.#.####..####',
    '#.#.####......',
    '##.#.##..#.#.#',
    'T.............',
    '#.##.##.#.##.#',
    '#.##.....#...P',
    '#.##.##.#.##.#',
    '#.....##..b..#',
    '#o#...##...#.#',
    '##############'
  ]);

  /* ============ 6 : CORE VAULT — the hub around the heart ============ */
  level('CORE VAULT', 'THE HEART OF THE MACHINE', [
    '##############',
    '#o...........#',
    '#.##.####.##.#',
    '#............#',
    '##.##.##.##.##',
    '#.....##.....#',
    '#.###.##.###.#',
    '#..#......#..#',
    '##.#.####.#.##',
    '#....#....#...',
    '#.##.####.###G',
    '#.##.####.#HHH',
    '#.##.####.#HHH',
    '#.##.####.#HHH',
    '#.##.####.####',
    '#.##.####.....',
    '#.....##.....#',
    'T.............',
    '#.###.##.###.#',
    '#..#......#b.P',
    '##.#.####.#.##',
    '#.....##.....#',
    '#o..#....#...#',
    '##############'
  ]);

  /* ---------------- runtime maze model ---------------- */
  var T = OC.T || 26, COLS = OC.COLS || 28, ROWS = OC.ROWS || 24;

  function Maze(levelIdx) {
    var def = OC.LEVELS[levelIdx % OC.LEVELS.length];
    this.def = def;
    this.name = def.name;
    this.tagline = def.tagline;
    this.grid = new Uint8Array(COLS * ROWS);   // 0 floor, 1 wall, 2 gate
    this.pellet = new Uint8Array(COLS * ROWS); // 0 none, 1 dot, 2 power
    this.berths = [];
    this.dropSpawns = [];
    this.gates = [];
    this.tunnelRow = -1;
    this.playerStart = { c: 13, r: 19 };
    this.remaining = 0;
    var homs = [];
    for (var r2 = 0; r2 < ROWS; r2++) {
      var left = def.half[r2];
      var full = left + left.split('').reverse().join('');
      for (var c = 0; c < COLS; c++) {
        var ch = full[c], i = r2 * COLS + c, m = this;
        switch (ch) {
          case '#': m.grid[i] = 1; break;
          case 'G': m.grid[i] = 2; m.gates.push({ c: c, r: r2 }); break;
          case '.': m.pellet[i] = 1; m.remaining++; break;
          case 'o': m.pellet[i] = 2; m.remaining++; break;
          case 'H': homs.push({ c: c, r: r2 }); break;
          case 'b': m.dropSpawns.push({ c: c, r: r2 }); break;
          case 'P': if (c < 14) m.playerStart = { c: c, r: r2 }; break;
          case 'T': m.tunnelRow = r2; break;
        }
      }
    }
    this.gates.sort(function (a, b) { return a.c - b.c; });
    this.door = this.gates.length ? this.gates[0] : { c: 13, r: 10 };
    // pick up to 6 spread-out berths on the middle row of the pen if possible
    homs.sort(function (a, b) { return a.r - b.r || a.c - b.c; });
    var rowsMap = {};
    homs.forEach(function (h) { (rowsMap[h.r] = rowsMap[h.r] || []).push(h); });
    var bestRow = null;
    Object.keys(rowsMap).forEach(function (k) {
      if (!bestRow || rowsMap[k].length > rowsMap[bestRow].length) bestRow = k;
    });
    var pool = bestRow !== null ? rowsMap[bestRow] : homs;
    for (var i2 = 0; i2 < 6 && pool.length; i2++) {
      this.berths.push(pool[Math.floor(i2 * pool.length / Math.min(6, Math.max(pool.length, 1)))] || pool[i2 % pool.length]);
    }
    this.totalPellets = this.remaining;
  }

  Maze.prototype.idx = function (c, r) { return r * COLS + c; };
  Maze.prototype.wallAt = function (c, r) {
    if (r < 0 || r >= ROWS) return true;
    if (c < 0 || c >= COLS) return r !== this.tunnelRow; // tunnel edges wrap
    return this.grid[r * COLS + c] === 1;
  };
  Maze.prototype.gateAt = function (c, r) {
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return false;
    return this.grid[r * COLS + c] === 2;
  };
  Maze.prototype.open = function (c, r, throughGate) {
    if (r < 0 || r >= ROWS) return false;
    if (c < 0 || c >= COLS) return r === this.tunnelRow; // allow wrap cells
    var g = this.grid[r * COLS + c];
    if (g === 1) return false;
    if (g === 2 && !throughGate) return false;
    return true;
  };
  Maze.prototype.pelletAt = function (c, r) {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return 0;
    return this.pellet[r * COLS + c];
  };
  Maze.prototype.eat = function (c, r) {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return 0;
    var i = r * COLS + c, v = this.pellet[i];
    if (v) { this.pellet[i] = 0; this.remaining--; }
    return v;
  };
  /** BFS distance field from (c0,r0); distances Int16Array, -1 unreachable. */
  Maze.prototype.distField = function (c0, r0, throughGate, out) {
    var f = out && out.length === COLS * ROWS ? out : new Int16Array(COLS * ROWS);
    f.fill(-1);
    if (!this.open(c0, r0, true) || this.gateAt(c0, r0)) {
      if (this.gateAt(c0, r0)) { /* still seed from gate */ }
      else return f;
    }
    var q = [r0 * COLS + c0];
    f[q[0]] = 0;
    var head = 0;
    while (head < q.length) {
      var i = q[head++];
      var c = i % COLS, r = (i - c) / COLS;
      var nd = f[i] + 1;
      var nb = [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]];
      for (var k = 0; k < 4; k++) {
        var nc = nb[k][0], nr = nb[k][1];
        if (nr === this.tunnelRow) { if (nc < 0) nc = COLS - 1; else if (nc >= COLS) nc = 0; }
        if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) continue;
        if (!this.open(nc, nr, throughGate)) continue;
        var j = nr * COLS + nc;
        if (f[j] !== -1) continue;
        f[j] = nd; q.push(j);
      }
    }
    return f;
  };

  OC.Maze = Maze;

  if (typeof module !== 'undefined' && module.exports) module.exports = OC;
})(typeof window !== 'undefined' ? window : globalThis);
