/* OVERCLOCK — game.js : state machine, rendering, scoring, HUD, menus. */
(function (root) {
  'use strict';
  var OC = root.OC;
  var T = OC.T, COLS = OC.COLS, ROWS = OC.ROWS, VW = OC.VW, VH = OC.VH;
  var F, S, I, PT;

  var LEVELS = [
    // daemon count, fright seconds, base daemon speed (tiles/s), intro modifiers
    { daemons: 3, fright: 8, dspeed: 4.6 },
    { daemons: 4, fright: 7, dspeed: 4.8 },
    { daemons: 4, fright: 6, dspeed: 5.0 },
    { daemons: 5, fright: 5, dspeed: 5.25 },
    { daemons: 5, fright: 4, dspeed: 5.45 },
    { daemons: 6, fright: 3, dspeed: 5.6 }
  ];

  var C = {
    bg: '#03040c',
    wallCore: '#35e0ff',
    wallGlow: '#0a4a6e',
    dot: '#ffd9a0',
    power: '#ff7ad9',
    gate: '#ff5ea8',
    lime: '#c9ff4d',
    cyan: '#3df2ff'
  };

  var G = {
    state: 'boot', stateT: 0, time: 0,
    canvas: null, ctx: null, mazeLayer: null,
    levelIdx: 0, loop: 0, score: 0, hi: 0, lives: 3, nextExtra: 0,
    maze: null, player: null, daemons: [], drops: [], dropCount: 0,
    dropTimer: 0, frightT: 0, combo: 0, hitstop: 0,
    boost: 0.35, boosting: false, boostWasOn: false,
    playerField_: null, playerFieldKey: '', doorField: null,
    aggro: false, penCycleT: 0, clearBonus: 0,
    popups: [], menuIndex: 0, menuItems: [],
    flash: 0, slowmo: 1, dpr: 1, cssScale: 1,
    demo: null,
    lastDeathLevel: 0, runEndT: 0, newBest: false,

    /* ------------------------------ setup ------------------------------ */
    init: function (canvas) {
      F = OC.Font; S = OC.Sound; I = OC.Input; PT = OC.Particles;
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.hi = OC.hiScore();
      this.resize();
      window.addEventListener('resize', this.resize.bind(this));
      this.setState('boot');
    },
    resize: function () {
      var dpr = Math.min(2, root.devicePixelRatio || 1);
      this.dpr = dpr;
      this.canvas.width = VW * dpr;
      this.canvas.height = VH * dpr;
      // CSS handles display size; nothing else needed
    },

    /* --------------------------- state machine -------------------------- */
    setState: function (s) {
      this.state = s;
      this.stateT = 0;
      var ctx = this;
      switch (s) {
        case 'boot':
          S.setTrack('menu');
          break;
        case 'title':
          this.buildDemo();
          S.setTrack('menu');
          break;
        case 'menu':
          this.menuItems = [
            { label: 'START RUN', act: function () { G.startRun(); } },
            { label: 'HOW TO PLAY', act: function () { G.setState('howto'); } },
            { label: 'HIGH SCORES', act: function () { G.setState('scores'); } },
            { label: 'SOUND: ' + (S.enabled ? 'ON' : 'OFF'), act: function () { G.toggleSound(); } },
            { label: 'BACK (TITLE)', act: function () { G.setState('title'); } }
          ];
          this.menuIndex = 0;
          S.setTrack('menu');
          break;
        case 'ready':
          S.setTrack('game');
          break;
        case 'play':
          S.setTrack(this.frightT > 0 ? 'fright' : 'game');
          break;
        case 'paused':
          this.menuItems = [
            { label: 'RESUME', act: function () { G.resume(); } },
            { label: 'RESTART LEVEL', act: function () { S.setPaused(false); G.loadLevel(G.levelIdx); G.setState('ready'); } },
            { label: 'QUIT RUN', act: function () { S.setPaused(false); G.endRun(false); } }
          ];
          this.menuIndex = 0;
          S.setPaused(true);
          break;
        case 'dying':
          S.setTrack(null);
          break;
        case 'clear':
          S.setTrack(null);
          S.sfx.levelClear();
          this.clearBonus = this.lives * 250;
          this.addScore(this.clearBonus, OC.VW / 2, 300, C.lime);
          break;
        case 'gameover':
          S.setTrack(null);
          S.sfx.gameOver();
          this.saveRun();
          this.runEndT = 0;
          break;
        case 'victory':
          S.setTrack(null);
          S.sfx.extraLife();
          this.saveRun();
          break;
        case 'howto':
        case 'scores':
          S.setTrack('menu');
          break;
      }
    },

    /* ----------------------------- run / level -------------------------- */
    startRun: function () {
      this.score = 0; this.lives = 3; this.loop = 0; this.nextExtra = 0;
      this.newBest = false;
      this.loadLevel(0);
      this.setState('ready');
      S.sfx.uiConfirm();
    },
    loadLevel: function (i) {
      this.levelIdx = i % OC.LEVELS.length;
      var L = LEVELS[this.levelIdx];
      this.maze = new OC.Maze(this.levelIdx);
      this.buildMazeLayer();
      this.player = new OC.Player(this);
      this.daemons = [];
      var n = Math.min(6, L.daemons + (this.loop > 1 ? 1 : 0));
      for (var d = 0; d < n; d++) this.daemons.push(new OC.Daemon(this, d));
      this.drops = [];
      this.dropTimer = 8;
      this.dropCount = 0;
      this.frightT = 0;
      this.combo = 0;
      this.boost = 0.35;
      this.aggro = false;
      this.penCycleT = this.time;
      this.playerField_ = null; this.playerFieldKey = ''; this.doorField = null;
      PT.clear();
      this.popups = [];
    },
    respawn: function () {
      this.player.reset();
      var self = this;
      this.daemons.forEach(function (d) { d.reset(true); });
      this.penCycleT = this.time;
      this.frightT = 0; this.combo = 0;
      this.drops = [];
      this.dropTimer = 5;
      this.doorField = null;
      PT.clear();
      this.setState('ready');
    },
    endRun: function (won) {
      this.setState(won ? 'victory' : 'gameover');
    },

    /* --------------------------- field helpers -------------------------- */
    playerField: function () {
      var key = this.player.c + ',' + this.player.r;
      if (key !== this.playerFieldKey) {
        this.playerField_ = this.maze.distField(this.player.c, this.player.r, false);
        this.playerFieldKey = key;
      }
      return this.playerField_;
    },
    farCorner: function () {
      var p = this.player;
      var corners = [[1, 1], [COLS - 2, 1], [1, ROWS - 2], [COLS - 2, ROWS - 2]];
      var best = corners[0], bd = -1;
      for (var i = 0; i < 4; i++) {
        var dd = Math.abs(p.c - corners[i][0]) + Math.abs(p.r - corners[i][1]);
        if (dd > bd) { bd = dd; best = corners[i]; }
      }
      return { c: best[0], r: best[1] };
    },
    playerSpeed: function () {
      return 5.85 * (this.boosting ? 1.32 : 1) * (1 + this.loop * 0.03);
    },
    daemonSpeed: function () {
      var L = LEVELS[this.levelIdx];
      return Math.min(6.3, L.dspeed + this.loop * 0.15);
    },
    frightDur: function () {
      return Math.max(2, LEVELS[this.levelIdx].fright - this.loop);
    },
    frightened: function () { return this.frightT > 0; },

    addScore: function (n, x, y, color) {
      this.score += n;
      if (this.score > this.hi) this.hi = this.score;
      while (this.nextExtra < 2 && this.score >= [10000, 40000][this.nextExtra]) {
        this.nextExtra++; this.lives++;
        S.sfx.extraLife();
        this.popups.push({ x: OC.VW / 2, y: 250, text: 'EXTRA LIFE!', color: C.lime, t: 0, life: 1.6 });
      }
      if (x != null) this.popups.push({ x: x, y: y, text: String(n), color: color || '#fff', t: 0, life: 0.8 });
    },

    /* --------------------------- gameplay hooks ------------------------- */
    onPlayerTile: function (c, r) {
      var v = this.maze.eat(c, r);
      if (!v) return;
      var x = OC.tileCenterX(c), y = OC.tileCenterY(r);
      if (v === 1) {
        this.addScore(10);
        S.sfx.dot();
        this.boost = Math.min(1, this.boost + 0.014);
        PT.spawn(x, y, { color: C.dot, life: 0.25, size: 2, speed: 0, vx: OC.rand(-20, 20), vy: OC.rand(-20, 20) });
      } else {
        this.addScore(60, x, y - 14, C.power);
        S.sfx.power();
        this.boost = Math.min(1, this.boost + 0.15);
        this.frightT = this.frightDur();
        this.combo = 0;
        this.doorField = null;
        PT.burst(x, y, ['#ff7ad9', '#ffffff', '#b66bff'], 26, { speed: 160, life: 0.7, size: 3 });
        this.daemons.forEach(function (d) {
          if (d.state === 'roam') d.reverseQueued = true;
        });
        OC.shake.kick(3, 0.25);
        I.rumble(0.3, 0.5, 120);
      }
    },
    daemonCollisionCheck: function () {
      var p = this.player, self = this;
      for (var i = 0; i < this.daemons.length; i++) {
        var d = this.daemons[i];
        if (d.state !== 'roam') continue;
        if (Math.abs(d.x - p.x) > T * 0.55 || Math.abs(d.y - p.y) > T * 0.55) continue;
        if (this.frightened()) {
          d.state = 'eaten';
          d.fieldKey = '';
          this.combo++;
          var pts = Math.min(1600, 200 << Math.min(this.combo - 1, 3));
          this.addScore(pts, d.x, d.y - 12, '#7df9ff');
          S.sfx.daemon(this.combo - 1);
          PT.burst(d.x, d.y, [d.p.color, '#ffffff'], 22, { speed: 130, life: 0.5 });
          this.hitstop = 0.12;
          OC.shake.kick(4, 0.2);
          I.rumble(0.5, 0.3, 120);
        } else {
          this.killPlayer();
          return;
        }
      }
    },
    killPlayer: function () {
      var p = this.player;
      this.lives--;
      this.lastDeathLevel = this.levelIdx;
      S.sfx.death();
      S.setTrack(null);
      OC.shake.kick(8, 0.5);
      I.rumble(0.9, 0.7, 400);
      PT.burst(p.x, p.y, [C.lime, C.cyan, '#ffffff'], 46, { speed: 220, life: 1.1, size: 3.2 });
      this.slowmo = 0.35;
      this.setState('dying');
    },

    /* ------------------------------- update ----------------------------- */
    update: function (dt) {
      var self = this;
      this.time += dt;
      this.stateT += dt;
      OC.shake.update(dt);
      this.flash = Math.max(0, this.flash - dt * 3);
      if (this.hitstop > 0) { this.hitstop -= dt; return; }

      // unlock audio on first interaction (autoplay policies)
      if (!S.ctx && I.anyPressed()) { S.init(); S.resume(); S.setPaused(S.paused); }

      // global sound toggle
      if (I.pressed('sound')) this.toggleSound();

      switch (this.state) {
        case 'boot':
          if (this.stateT > 1.6 || I.pressed('confirm')) this.setState('title');
          break;

        case 'title':
          this.updateDemo(dt);
          if (I.pressed('confirm') || I.pressed('select')) { S.sfx.uiConfirm(); this.setState('menu'); }
          break;

        case 'menu':
          this.navMenu(dt);
          break;

        case 'howto':
        case 'scores':
          if (I.pressed('back') || I.pressed('confirm')) { S.sfx.uiBack(); this.setState('menu'); }
          break;

        case 'ready':
          if (this.stateT > 2.1 || I.pressed('confirm')) this.setState('play');
          break;

        case 'play':
          this.updatePlay(dt);
          break;

        case 'paused':
          this.navMenu(dt);
          break;

        case 'dying':
          this.player.spin += dt * 9;
          PT.update(dt);
          this.slowmo = Math.min(1, this.slowmo + dt * 0.9);
          if (this.stateT > 1.9) {
            if (this.lives > 0) this.respawn();
            else this.endRun(false);
          }
          break;

        case 'clear':
          PT.update(dt);
          if (this.stateT > 2.4) {
            if (this.levelIdx + 1 >= OC.LEVELS.length) {
              if (this.loop >= 2) this.endRun(true);
              else { this.loop++; this.loadLevel(0); this.setState('ready'); }
            } else {
              this.loadLevel(this.levelIdx + 1);
              this.setState('ready');
            }
          }
          break;

        case 'gameover':
          this.runEndT += dt;
          PT.update(dt);
          if (this.stateT > 2.4 && (I.pressed('confirm') || I.pressed('back'))) { S.sfx.uiBack(); this.setState('menu'); }
          break;

        case 'victory':
          PT.update(dt);
          if (this.stateT > 2.2 && (I.pressed('confirm') || I.pressed('back'))) { S.sfx.uiBack(); this.setState('menu'); }
          break;
      }
      this.updatePopups(dt);
    },

    updatePlay: function (dt) {
      // pause
      if (I.pressed('pause')) { this.setState('paused'); return; }

      // boost
      var moving = !this.player.blocked;
      this.boosting = I.boostHeld && this.boost > 0.02 && moving;
      if (this.boosting) {
        this.boost = Math.max(0, this.boost - dt * 0.52);
        if (!this.boostWasOn) {
          S.sfx.boost();
          I.rumble(0.15, 0.35, 90);
          PT.burst(this.player.x, this.player.y, [C.lime, C.cyan], 10, { speed: 60, life: 0.4 });
        }
      } else if (moving) {
        this.boost = Math.min(1, this.boost + dt * 0.055);
      }
      this.boostWasOn = this.boosting;

      this.player.update(dt);
      for (var i = 0; i < this.daemons.length; i++) this.daemons[i].update(dt);

      // fright
      if (this.frightT > 0) {
        var was = this.frightT;
        this.frightT -= dt;
        if (this.frightT <= 0) { this.frightT = 0; this.combo = 0; }
        else if (was > 2 && this.frightT <= 2) { S.sfx.uiBack(); }
      }
      S.setTrack(this.frightT > 0 ? 'fright' : 'game');

      // drops
      this.dropTimer -= dt;
      if (this.dropTimer <= 0 && this.drops.length === 0 && this.maze.remaining > 0) {
        this.drops.push(new OC.Drop(this, this.dropCount));
        this.dropCount++;
        S.sfx.drop();
      }
      for (var j = this.drops.length - 1; j >= 0; j--) {
        var dr = this.drops[j];
        dr.life -= dt; dr.t += dt;
        if (dr.life <= 0) { this.drops.splice(j, 1); continue; }
        if (Math.abs(dr.x - this.player.x) < T * 0.7 && Math.abs(dr.y - this.player.y) < T * 0.7) {
          var val = OC.DROP_VALUE[dr.seq];
          this.addScore(val, dr.x, dr.y - 12, '#ffe27a');
          S.sfx.drop();
          PT.burst(dr.x, dr.y, ['#ffe27a', '#ff9d3e', '#fff'], 24, { speed: 140, life: 0.8, square: true, spin: 6 });
          this.boost = Math.min(1, this.boost + 0.25);
          this.drops.splice(j, 1);
        }
      }

      // trail while moving
      if (!this.player.blocked && Math.random() < (this.boosting ? 0.9 : 0.25)) {
        var v = OC.dirVec[this.player.dir || 'none'];
        PT.spawn(this.player.x - v[0] * 7, this.player.y - v[1] * 7, {
          color: this.boosting ? C.cyan : '#6fdcff', life: this.boosting ? 0.4 : 0.22,
          size: this.boosting ? 3 : 2, vx: OC.rand(-14, 14), vy: OC.rand(-14, 14)
        });
      }

      this.daemonCollisionCheck();
      PT.update(dt);

      // aggro + level clear
      var frac = this.maze.remaining / this.maze.totalPellets;
      if (!this.aggro && frac < 0.16) {
        this.aggro = true;
        this.popups.push({ x: OC.VW / 2, y: OC.MAZE_Y + ROWS * T + 14, text: 'DAEMONS AGGRO', color: '#ff3b4e', t: 0, life: 1.6 });
      }
      if (this.maze.remaining <= 0) this.setState('clear');
    },

    navMenu: function (dt) {
      var items = this.menuItems;
      if (I.pressed('up')) { this.menuIndex = (this.menuIndex + items.length - 1) % items.length; S.sfx.uiMove(); }
      if (I.pressed('down')) { this.menuIndex = (this.menuIndex + 1) % items.length; S.sfx.uiMove(); }
      if (I.pressed('confirm')) { S.sfx.uiConfirm(); items[this.menuIndex].act(); }
      if (I.pressed('back') || (this.state === 'paused' && I.pressed('pause'))) {
        S.sfx.uiBack();
        if (this.state === 'paused') this.resume();
        else this.setState('title');
      }
    },
    resume: function () {
      S.setPaused(false);
      this.setState('play');
    },
    toggleSound: function () {
      S.setEnabled(!S.enabled);
      S.setPaused(S.paused);
      if (this.state === 'menu') this.setState('menu');
      S.sfx.uiConfirm();
    },

    updatePopups: function (dt) {
      for (var i = this.popups.length - 1; i >= 0; i--) {
        var p = this.popups[i];
        p.t += dt; p.y -= dt * 22;
        if (p.t > p.life) this.popups.splice(i, 1);
      }
    },

    /* ------------------------------ demo (title) ------------------------- */
    buildDemo: function () {
      var m = new OC.Maze(0);
      var cells = [];
      for (var r = 1; r < ROWS - 1; r++) for (var c = 1; c < COLS - 1; c++)
        if (m.open(c, r, false) && !m.gateAt(c, r) && r < 9) cells.push([c, r]);
      var phantom = cells[(Math.random() * cells.length) | 0];
      var savedMaze = this.maze;
      this.maze = m; // Daemon.reset reads game.maze for berths
      var demoDaemons = [new OC.Daemon(this, 1), new OC.Daemon(this, 2), new OC.Daemon(this, 4)];
      this.maze = savedMaze;
      this.demo = {
        maze: m,
        layer: this.buildMazeLayerFor(m),
        daemons: demoDaemons,
        phantom: { c: phantom[0], r: phantom[1], t: 0 },
        cells: cells,
        pf: null
      };
      this.demo.daemons.forEach(function (d) { d.state = 'roam'; d.c = d.home.c; d.r = d.home.r; d.dir = Math.random() < 0.5 ? 'left' : 'right'; });
      this.aggro = true;
    },
    updateDemo: function (dt) {
      var dm = this.demo;
      if (!dm) return;
      dm.phantom.t -= dt;
      if (dm.phantom.t <= 0) {
        var n = this.randOpenNear(dm.phantom.c, dm.phantom.r);
        dm.phantom.c = n[0]; dm.phantom.r = n[1];
        dm.phantom.t = OC.rand(0.9, 2.2);
      }
      // demo daemons roam using sentinel logic vs phantom: swap in demo context
      var savedPlayer = this.player, savedMaze = this.maze;
      var savedField = this.playerField_, savedKey = this.playerFieldKey;
      this.maze = dm.maze;
      dm.pf = dm.maze.distField(dm.phantom.c, dm.phantom.r, false);
      this.player = { c: dm.phantom.c, r: dm.phantom.r, dir: 'left' };
      this.playerField_ = dm.pf; this.playerFieldKey = 'demo';
      dm.daemons.forEach(function (d) { d.update(dt); });
      this.player = savedPlayer; this.maze = savedMaze;
      this.playerField_ = savedField; this.playerFieldKey = savedKey;
      PT.update(dt);
    },
    randOpenNear: function (c0, r0) {
      var dm = this.demo;
      for (var i = 0; i < 20; i++) {
        var cell = dm.cells[(Math.random() * dm.cells.length) | 0];
        if (Math.abs(cell[0] - c0) + Math.abs(cell[1] - r0) > 5) return cell;
      }
      return dm.cells[0];
    },

    /* ------------------------------- scoring save ------------------------ */
    saveRun: function () {
      var prevHi = OC.hiScore();
      this.newBest = this.score > prevHi;
      OC.saveHiScore(this.score);
      this.hi = OC.hiScore();
      var runs = [];
      try { runs = JSON.parse(OC.store.get('oc_runs') || '[]'); } catch (e) { runs = []; }
      runs.push({ s: this.score, lv: Math.min(this.levelIdx + 1 + this.loop * OC.LEVELS.length, 99), loop: this.loop, w: this.state === 'victory' });
      runs.sort(function (a, b) { return b.s - a.s; });
      OC.store.set('oc_runs', JSON.stringify(runs.slice(0, 6)));
    },
    loadRuns: function () {
      try { return JSON.parse(OC.store.get('oc_runs') || '[]'); } catch (e) { return []; }
    },

    /* ------------------------------- maze layer ------------------------- */
    buildMazeLayer: function () { this.mazeLayer = this.buildMazeLayerFor(this.maze); },
    buildMazeLayerFor: function (maze) {
      var cv = document.createElement('canvas');
      cv.width = VW; cv.height = VH;
      var ctx = cv.getContext('2d');
      // faint outer grid
      ctx.strokeStyle = 'rgba(40,90,140,0.07)';
      ctx.lineWidth = 1;
      for (var gx = 0; gx <= VW; gx += 32) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, VH); ctx.stroke(); }
      for (var gy = 0; gy <= VH; gy += 32) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(VW, gy); ctx.stroke(); }

      var self = this;
      function edgePass(width, color, blur) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (blur) { ctx.shadowColor = color; ctx.shadowBlur = blur; }
        ctx.beginPath();
        for (var r = 0; r < ROWS; r++) {
          for (var c = 0; c < COLS; c++) {
            if (maze.grid[r * COLS + c] !== 1) continue;
            var x = OC.MAZE_X + c * T, y = OC.MAZE_Y + r * T;
            var openU = !self.solid(maze, c, r - 1), openD = !self.solid(maze, c, r + 1);
            var openL = !self.solid(maze, c - 1, r), openR = !self.solid(maze, c + 1, r);
            if (openU) { ctx.moveTo(x, y + 0.5); ctx.lineTo(x + T, y + 0.5); }
            if (openD) { ctx.moveTo(x, y + T - 0.5); ctx.lineTo(x + T, y + T - 0.5); }
            if (openL) { ctx.moveTo(x + 0.5, y); ctx.lineTo(x + 0.5, y + T); }
            if (openR) { ctx.moveTo(x + T - 0.5, y); ctx.lineTo(x + T - 0.5, y + T); }
          }
        }
        ctx.stroke();
        ctx.restore();
      }
      edgePass(5.5, C.wallGlow, 10);
      edgePass(2, C.wallCore, 6);

      // gate bars
      ctx.save();
      ctx.fillStyle = C.gate;
      ctx.shadowColor = C.gate; ctx.shadowBlur = 8;
      for (var g = 0; g < maze.gates.length; g++) {
        var gt = maze.gates[g];
        ctx.fillRect(OC.MAZE_X + gt.c * T + 2, OC.MAZE_Y + gt.r * T + T / 2 - 2, T - 4, 4);
      }
      ctx.restore();

      // warp tunnel markers
      if (maze.tunnelRow >= 0) {
        ctx.save();
        ctx.strokeStyle = '#ffe27a';
        ctx.shadowColor = '#ffe27a'; ctx.shadowBlur = 8;
        ctx.lineWidth = 2;
        var ty = OC.MAZE_Y + maze.tunnelRow * T + T / 2;
        [[OC.MAZE_X - 16, -1], [OC.MAZE_X + COLS * T + 16, 1]].forEach(function (m) {
          for (var k = -1; k <= 1; k++) {
            ctx.beginPath();
            ctx.moveTo(m[0] - m[1] * 5, ty + k * 7 - 4);
            ctx.lineTo(m[0] + m[1] * 3, ty + k * 7);
            ctx.lineTo(m[0] - m[1] * 5, ty + k * 7 + 4);
            ctx.stroke();
          }
        });
        ctx.restore();
      }
      return cv;
    },
    solid: function (maze, c, r) {
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return true;
      return maze.grid[r * COLS + c] === 1;
    },

    /* -------------------------------- render ----------------------------- */
    render: function () {
      var ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, VW, VH);

      switch (this.state) {
        case 'boot': this.renderBoot(ctx); break;
        case 'title': this.renderTitle(ctx); break;
        case 'menu': this.renderMenu(ctx, 'OVERCLOCK', this.menuItems); break;
        case 'howto': this.renderHowto(ctx); break;
        case 'scores': this.renderScores(ctx); break;
        case 'ready': this.renderReady(ctx); break;
        case 'play': this.renderWorld(ctx, 1); this.renderHUD(ctx); break;
        case 'paused': this.renderWorld(ctx, 0.45); this.renderHUD(ctx); this.renderPause(ctx); break;
        case 'dying': this.renderWorld(ctx, 1); this.renderHUD(ctx); break;
        case 'clear': this.renderClear(ctx); break;
        case 'gameover': this.renderGameOver(ctx); break;
        case 'victory': this.renderVictory(ctx); break;
      }
    },

    applyCamera: function (ctx) { ctx.translate(OC.shake.x, OC.shake.y); },

    renderWorld: function (ctx, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      this.applyCamera(ctx);
      ctx.drawImage(this.mazeLayer, 0, 0);

      var self = this;
      // pellets
      var pulse = 0.6 + 0.4 * Math.sin(this.time * 6);
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          var p = this.maze.pellet[r * COLS + c];
          if (!p) continue;
          var x = OC.tileCenterX(c), y = OC.tileCenterY(r);
          if (p === 1) {
            ctx.fillStyle = C.dot;
            ctx.shadowColor = C.dot; ctx.shadowBlur = 4;
            ctx.globalAlpha = alpha * (0.75 + 0.25 * pulse);
            ctx.beginPath(); ctx.arc(x, y, 2.4, 0, OC.tau); ctx.fill();
            ctx.globalAlpha = alpha;
          } else {
            var s = 6 + Math.sin(this.time * 9) * 2;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(this.time * 2);
            ctx.fillStyle = C.power;
            ctx.shadowColor = C.power; ctx.shadowBlur = 16;
            ctx.fillRect(-s / 2, -s / 2, s, s);
            ctx.strokeStyle = '#fff';
            ctx.globalAlpha = alpha * 0.5;
            ctx.lineWidth = 1.5;
            var rr = 9 + Math.sin(this.time * 5) * 3;
            ctx.beginPath(); ctx.arc(0, 0, rr, 0, OC.tau); ctx.stroke();
            ctx.restore();
            ctx.globalAlpha = alpha;
          }
        }
      }
      ctx.shadowBlur = 0;

      // drops
      this.drops.forEach(function (dr) {
        var bob = Math.sin(dr.t * 5) * 2;
        var fade = dr.life < 1.6 ? (Math.sin(dr.life * 14) > 0 ? 0.35 : 1) : 1;
        ctx.save();
        ctx.globalAlpha = alpha * fade;
        ctx.translate(dr.x, dr.y + bob);
        ctx.shadowColor = '#ffe27a'; ctx.shadowBlur = 14;
        ctx.fillStyle = '#ff9d3e';
        ctx.fillRect(-7, -7, 14, 14);
        ctx.fillStyle = '#ffe27a';
        ctx.fillRect(-4, -4, 8, 8);
        ctx.fillStyle = '#fff';
        ctx.fillRect(-1.5, -1.5, 3, 3);
        ctx.restore();
      });

      // daemons
      for (var i = 0; i < this.daemons.length; i++) this.drawDaemon(ctx, this.daemons[i], alpha);

      // player
      if (this.state !== 'dying' && this.state !== 'clear') this.drawPlayer(ctx, this.player, alpha);

      PT.draw(ctx);

      // fright screen tint
      if (this.frightT > 0) {
        var fa = this.frightT < 2 ? 0.10 + 0.06 * Math.sin(this.time * 16) : 0.07;
        ctx.fillStyle = 'rgba(50,90,255,' + fa + ')';
        ctx.fillRect(0, 0, VW, VH);
      }
      ctx.restore();

      // popups (screen space)
      this.popups.forEach(function (p) {
        var a = 1 - p.t / p.life;
        F.draw(ctx, p.text, p.x, p.y, { scale: 2, color: p.color, align: 'center', glow: 8, shadow: 'rgba(0,0,0,0.8)' });
        ctx.globalAlpha = 1;
      });
    },

    drawPlayer: function (ctx, p, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      var ang = { up: -Math.PI / 2, down: Math.PI / 2, left: Math.PI, right: 0, none: 0 }[p.dir] || 0;
      if (this.state === 'dying') { ctx.rotate(this.player.spin); ang = 0; }
      else ctx.rotate(ang);
      var open = this.state === 'dying' ? 0.05 : (p.blocked ? 0.22 : 0.16 + 0.30 * Math.abs(Math.sin(p.mouth)));
      var R = T * 0.40;
      if (this.boosting) {
        ctx.shadowColor = C.cyan; ctx.shadowBlur = 22;
      } else {
        ctx.shadowColor = '#a8ff40'; ctx.shadowBlur = 14;
      }
      var grad = ctx.createLinearGradient(-R, 0, R, 0);
      grad.addColorStop(0, this.boosting ? C.cyan : C.lime);
      grad.addColorStop(1, '#ffffff');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, R, open * Math.PI, OC.tau - open * Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },

    drawDaemon: function (ctx, d, alpha) {
      if (d.state === 'eaten' && !d.path) { /* eyes only */ }
      var fright = this.frightT > 0 && d.state === 'roam';
      var eaten = d.state === 'eaten';
      ctx.save();
      ctx.globalAlpha = alpha * (d.state === 'pen' ? 0.9 : 1);
      ctx.translate(d.x, d.y);
      var R = T * 0.40;
      var body = d.p.color;
      if (fright) {
        body = this.frightT < 2 && Math.sin(this.time * 18) > 0 ? '#ffffff' : '#3ea6ff';
      }
      if (!eaten) {
        ctx.fillStyle = body;
        ctx.shadowColor = fright ? '#3ea6ff' : d.p.glow;
        ctx.shadowBlur = 12;
        this.daemonShape(ctx, d.p.key, R, fright ? Math.sin(this.time * 30) * 1.5 : 0);
      }
      // eyes
      ctx.shadowBlur = 0;
      var v = OC.dirVec[d.dir || 'left'];
      var ex = v[0] * 3, ey = v[1] * 3;
      var perp = [-v[1], v[0]];
      ctx.fillStyle = eaten ? '#9fd8ff' : '#0a1030';
      [-1, 1].forEach(function (s) {
        ctx.beginPath();
        ctx.arc(perp[0] * s * 5 + ex, perp[1] * s * 5 + ey, eaten ? 3.4 : 3.4, 0, OC.tau);
        ctx.fill();
      });
      if (!eaten && !fright) {
        ctx.fillStyle = '#fff';
        [-1, 1].forEach(function (s) {
          ctx.beginPath();
          ctx.arc(perp[0] * s * 5 + ex * 1.3, perp[1] * s * 5 + ey * 1.3, 1.4, 0, OC.tau);
          ctx.fill();
        });
      }
      if (fright) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.2;
        for (var k = 0; k < 4; k++) {
          var a1 = this.time * 7 + k * 1.7;
          ctx.globalAlpha = alpha * 0.35;
          ctx.strokeRect(Math.cos(a1) * R * 1.3 - 1.5, Math.sin(a1) * R * 1.3 - 1.5, 3, 3);
        }
      }
      ctx.restore();
    },
    daemonShape: function (ctx, key, R, jit) {
      ctx.beginPath();
      var i, a;
      switch (key) {
        case 'sentinel':
          ctx.moveTo(0, -R);
          ctx.lineTo(R, R * 0.7); ctx.lineTo(R * 0.35, R * 0.4); ctx.lineTo(0, R * 0.85);
          ctx.lineTo(-R * 0.35, R * 0.4); ctx.lineTo(-R, R * 0.7);
          break;
        case 'phantom':
          ctx.moveTo(0, -R - jit); ctx.lineTo(R, 0); ctx.lineTo(0, R + jit); ctx.lineTo(-R, 0);
          break;
        case 'shadow':
          ctx.rect(-R * 0.82 + jit, -R * 0.82, R * 1.64, R * 1.55);
          break;
        case 'captain':
          for (i = 0; i < 6; i++) { a = -Math.PI / 2 + i * OC.tau / 6; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * (R + jit * (i % 2)), Math.sin(a) * (R + jit * (i % 2))); }
          break;
        case 'drone':
          ctx.arc(0, 0, R * 0.86, 0, OC.tau);
          ctx.moveTo(R * 1.25, 0); ctx.arc(R * 1.25, 0, 2.4, 0, OC.tau);
          break;
        default: // warden pentagon
          for (i = 0; i < 5; i++) { a = -Math.PI / 2 + i * OC.tau / 5; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); }
      }
      ctx.closePath();
      ctx.fill();
    },

    renderHUD: function (ctx) {
      F.draw(ctx, 'SCORE', 20, 16, { scale: 1, color: '#5d7fa3' });
      F.draw(ctx, String(this.score), 20, 26, { scale: 2, color: '#e8f6ff', glow: 6 });
      F.draw(ctx, 'HI', OC.VW / 2, 16, { scale: 1, color: '#5d7fa3', align: 'center' });
      F.draw(ctx, String(this.hi), OC.VW / 2, 26, { scale: 2, color: '#ffd9a0', align: 'center', glow: 5 });
      var lvName = this.maze ? this.maze.name : '';
      F.draw(ctx, 'LV ' + (this.levelIdx + 1) + (this.loop ? '+' + this.loop : '') + '  ' + lvName, OC.VW - 20, 16, { scale: 1, color: '#5d7fa3', align: 'right' });
      var dotsLeft = this.maze ? this.maze.remaining : 0;
      F.draw(ctx, dotsLeft + ' BITS LEFT', OC.VW - 20, 26, { scale: 1, color: '#3d5f80', align: 'right' });

      // lives
      for (var i = 0; i < Math.min(this.lives, 6); i++) {
        ctx.save();
        ctx.translate(26 + i * 22, OC.VH - 18);
        ctx.fillStyle = C.lime;
        ctx.shadowColor = C.lime; ctx.shadowBlur = 6;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 7, 0.25, OC.tau - 0.25); ctx.closePath(); ctx.fill();
        ctx.restore();
      }

      // boost gauge
      var bx = OC.VW / 2 - 70, by = OC.VH - 24, bw = 140, bh = 8;
      ctx.save();
      ctx.strokeStyle = '#2a4a66';
      ctx.strokeRect(bx, by, bw, bh);
      var grd = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      grd.addColorStop(0, '#3df2ff'); grd.addColorStop(1, '#c9ff4d');
      ctx.fillStyle = this.boosting ? '#ffffff' : grd;
      ctx.shadowColor = C.cyan; ctx.shadowBlur = this.boosting ? 12 : 5;
      ctx.fillRect(bx + 1, by + 1, (bw - 2) * this.boost, bh - 2);
      ctx.restore();
      F.draw(ctx, 'BOOST  RB/RT OR SHIFT', OC.VW / 2, OC.VH - 16, { scale: 1, color: '#3d5f80', align: 'center' });

      // fright meter
      if (this.frightT > 0) {
        var fw = 120 * (this.frightT / this.frightDur());
        ctx.save();
        ctx.fillStyle = this.frightT < 2 && Math.sin(this.time * 16) > 0 ? '#fff' : '#ff7ad9';
        ctx.shadowColor = '#ff7ad9'; ctx.shadowBlur = 8;
        ctx.fillRect(OC.VW / 2 - 60, 46, fw, 4);
        ctx.restore();
      }

      // pad indicator
      if (I.padConnected) {
        F.draw(ctx, 'PAD', OC.VW - 20, OC.VH - 16, { scale: 1, color: '#7dff9a', align: 'right' });
      } else {
        F.draw(ctx, 'KB', OC.VW - 20, OC.VH - 16, { scale: 1, color: '#3d5f80', align: 'right' });
      }
    },

    /* ----------------------------- screens ----------------------------- */
    bigTitle: function (ctx, y) {
      var t = 'OVERCLOCK';
      F.draw(ctx, t, OC.VW / 2 + 3, y + 3, { scale: 9, align: 'center', color: 'rgba(255,40,90,0.55)' });
      F.draw(ctx, t, OC.VW / 2 - 3, y - 1, { scale: 9, align: 'center', color: 'rgba(60,240,255,0.55)' });
      F.draw(ctx, t, OC.VW / 2, y, { scale: 9, align: 'center', color: '#eafcff', glow: 14 });
    },

    renderBoot: function (ctx) {
      var flick = Math.sin(this.stateT * 40) > -0.6;
      if (flick && this.stateT > 0.3) {
        this.bigTitle(ctx, OC.VH / 2 - 60 + Math.sin(this.stateT * 3) * 2);
        F.draw(ctx, 'BOOTING...', OC.VW / 2, OC.VH / 2 + 60, { scale: 2, align: 'center', color: '#5d7fa3' });
      }
      var pct = Math.min(1, this.stateT / 1.4);
      ctx.fillStyle = '#3df2ff';
      ctx.fillRect(OC.VW / 2 - 100, OC.VH / 2 + 90, 200 * pct, 4);
    },

    renderTitle: function (ctx) {
      var dm = this.demo;
      if (dm) {
        ctx.save();
        ctx.globalAlpha = 0.35;
        ctx.drawImage(dm.layer, 0, 0);
        var saved = this.daemons; this.daemons = dm.daemons;
        var savedMaze = this.maze; this.maze = dm.maze;
        dm.daemons.forEach(function (d) { G.drawDaemon(ctx, d, 0.6); });
        this.daemons = saved; this.maze = savedMaze;
        var px = OC.tileCenterX(dm.phantom.c), py = OC.tileCenterY(dm.phantom.r);
        ctx.globalAlpha = 0.7;
        ctx.fillStyle = C.lime; ctx.shadowColor = C.lime; ctx.shadowBlur = 16;
        ctx.beginPath(); ctx.arc(px, py, 7, 0, OC.tau); ctx.fill();
        ctx.restore();
        ctx.shadowBlur = 0;
      }
      var yo = Math.sin(this.time * 1.6) * 3;
      this.bigTitle(ctx, 150 + yo);
      F.draw(ctx, 'A NEON MAZE-CHASE', OC.VW / 2, 250, { scale: 2, align: 'center', color: '#ffd9a0', glow: 6 });
      F.draw(ctx, 'GORKON SOFTWARE MMXXVI', OC.VW / 2, 280, { scale: 1, align: 'center', color: '#3d5f80' });
      if (Math.sin(this.time * 4) > -0.3) {
        F.draw(ctx, 'PRESS ENTER OR A', OC.VW / 2, OC.VH - 150, { scale: 2, align: 'center', color: '#eafcff', glow: 10 });
      }
      F.draw(ctx, 'ARROWS/WASD/STICK MOVE   SHIFT/RT BOOST   P START/PAUSE', OC.VW / 2, OC.VH - 100, { scale: 1, align: 'center', color: '#5d7fa3' });
      F.draw(ctx, 'SOUND IS SYNTHESIZED LIVE. NO FILES WERE HARMED.', OC.VW / 2, OC.VH - 40, { scale: 1, align: 'center', color: '#24405a' });
    },

    renderMenu: function (ctx, title, items) {
      this.bigTitle(ctx, 90);
      F.draw(ctx, 'MAIN MENU', OC.VW / 2, 200, { scale: 2, align: 'center', color: '#5d7fa3' });
      for (var i = 0; i < items.length; i++) {
        var y = 260 + i * 46;
        var sel = i === this.menuIndex;
        if (sel) {
          ctx.save();
          ctx.fillStyle = C.lime; ctx.shadowColor = C.lime; ctx.shadowBlur = 10;
          var tri = OC.VW / 2 - F.width(items[i].label, 2) / 2 - 24 + Math.sin(this.time * 8) * 3;
          ctx.beginPath();
          ctx.moveTo(tri, y + 4); ctx.lineTo(tri + 10, y + 8); ctx.lineTo(tri, y + 12);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        F.draw(ctx, items[i].label, OC.VW / 2, y, {
          scale: 2, align: 'center',
          color: sel ? '#eafcff' : '#4d7093',
          glow: sel ? 8 : 0
        });
      }
      this.renderInputHints(ctx);
    },
    renderPause: function (ctx) {
      ctx.fillStyle = 'rgba(2,4,12,0.55)';
      ctx.fillRect(0, 0, VW, VH);
      F.draw(ctx, 'PAUSED', OC.VW / 2, 170, { scale: 5, align: 'center', color: '#eafcff', glow: 12 });
      this.renderMenu(ctx, 'PAUSED', this.menuItems);
    },
    renderHowto: function (ctx) {
      var y = 60;
      F.draw(ctx, 'HOW TO PLAY', OC.VW / 2, y, { scale: 3, align: 'center', color: '#eafcff', glow: 8 }); y += 60;
      var lines = [
        ['#c9ff4d', 'EAT EVERY DATA BIT IN THE GRID TO CLEAR THE LEVEL.'],
        ['#ffd9a0', 'SMALL BITS ARE 10. THE BIG PULSE CELLS ARE 60.'],
        ['#ff7ad9', 'A PULSE CELL OVERCLOCKS YOU: DAEMONS TURN BLUE AND'],
        ['#ff7ad9', 'FLEE FOR A FEW SECONDS. EAT THEM FOR BONUS POINTS.'],
        ['#2fe0ff', 'BOOST (SHIFT OR RT) FOR 2X FUN WHILE THE METER HOLDS.'],
        ['#ffe27a', 'CATCH DATA DROPS AS THEY BOOT. THEY ARE WORTH A LOT.'],
        ['#ff3b4e', 'TOUCH A SOBER DAEMON AND YOU LOSE A LIFE. THE LAST'],
        ['#ff3b4e', '15% OF BITS ENRAGES EVERY DAEMON. RUN.'],
        ['#b66bff', 'WARP TUNNELS (YELLOW CHEVRONS) WRAP THE ARENA.']
      ];
      for (var i = 0; i < lines.length; i++) {
        F.draw(ctx, lines[i][1], OC.VW / 2, y, { scale: 1.5, align: 'center', color: lines[i][0] });
        y += 30;
      }
      y += 20;
      F.draw(ctx, 'CONTROLS', OC.VW / 2, y, { scale: 2, align: 'center', color: '#eafcff' }); y += 34;
      F.draw(ctx, 'KEYBOARD   ARROWS OR WASD MOVE - ENTER/SPACE CONFIRM', OC.VW / 2, y, { scale: 1.5, align: 'center', color: '#5d7fa3' }); y += 26;
      F.draw(ctx, '           ESC BACK - P PAUSE - SHIFT BOOST - M SOUND', OC.VW / 2, y, { scale: 1.5, align: 'center', color: '#5d7fa3' }); y += 32;
      F.draw(ctx, '8BITDO ULTIMATE 2 (STANDARD MAPPING)', OC.VW / 2, y, { scale: 1.5, align: 'center', color: '#7dff9a' }); y += 26;
      F.draw(ctx, '           DPAD/STICK MOVE - A GO - B BACK - START PAUSE', OC.VW / 2, y, { scale: 1.5, align: 'center', color: '#5d7fa3' }); y += 26;
      F.draw(ctx, '           RB OR RT BOOST. RUMBLE ON BITES AND DEATHS.', OC.VW / 2, y, { scale: 1.5, align: 'center', color: '#5d7fa3' });
      F.draw(ctx, 'ESC OR B BACK', OC.VW / 2, OC.VH - 36, { scale: 2, align: 'center', color: '#eafcff', glow: 6 });
    },
    renderScores: function (ctx) {
      F.draw(ctx, 'HIGH SCORES', OC.VW / 2, 80, { scale: 3, align: 'center', color: '#eafcff', glow: 8 });
      var runs = this.loadRuns();
      if (!runs.length) {
        F.draw(ctx, 'NO RUNS YET. THE GRID WAITS.', OC.VW / 2, 300, { scale: 2, align: 'center', color: '#5d7fa3' });
      }
      for (var i = 0; i < runs.length; i++) {
        var r = runs[i];
        var txt = (i + 1) + '.  ' + ('      ' + r.s).slice(-8) + '   LV' + r.lv + (r.loop ? '+' + r.loop : '') + (r.w ? '  CLEARED ALL' : '');
        F.draw(ctx, txt, OC.VW / 2, 170 + i * 44, { scale: 2, align: 'center', color: i === 0 ? '#ffd9a0' : '#7fa3c4' });
      }
      F.draw(ctx, 'BEST ' + this.hi, OC.VW / 2, 520, { scale: 2, align: 'center', color: '#c9ff4d' });
      F.draw(ctx, 'ESC OR B BACK', OC.VW / 2, OC.VH - 36, { scale: 2, align: 'center', color: '#eafcff', glow: 6 });
    },
    renderReady: function (ctx) {
      this.renderWorld(ctx, 0.55);
      var L = LEVELS[this.levelIdx];
      var info = OC.LEVELS[this.levelIdx];
      F.draw(ctx, 'LEVEL ' + (this.levelIdx + 1) + (this.loop ? ' LOOP ' + (this.loop + 1) : ''), OC.VW / 2, 220, { scale: 2, align: 'center', color: '#5d7fa3' });
      F.draw(ctx, info.name, OC.VW / 2, 256, { scale: 4, align: 'center', color: '#eafcff', glow: 12 });
      F.draw(ctx, info.tagline, OC.VW / 2, 320, { scale: 1.5, align: 'center', color: '#ffd9a0' });
      var mods = [L.daemons + ' DAEMONS', L.fright + 'S OVERCLOCK', 'BOOST ONLINE'];
      F.draw(ctx, mods.join('   '), OC.VW / 2, 380, { scale: 1.5, align: 'center', color: '#3df2ff' });
      if (this.stateT < 0.6) {
        var a = 1 - this.stateT / 0.6;
        ctx.save(); ctx.globalAlpha = a;
        F.draw(ctx, info.name, OC.VW / 2, 256, { scale: 4 + this.stateT * 8, align: 'center', color: '#fff' });
        ctx.restore();
      }
      if (Math.sin(this.time * 5) > -0.2) {
        F.draw(ctx, 'PRESS ENTER / A TO GO', OC.VW / 2, 470, { scale: 1.5, align: 'center', color: '#eafcff' });
      }
    },
    renderClear: function (ctx) {
      this.renderWorld(ctx, 1);
      this.renderHUD(ctx);
      var flash = Math.sin(this.stateT * 12) > 0;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = flash ? 0.20 : 0.06;
      ctx.drawImage(this.mazeLayer, 0, 0);
      ctx.restore();
      F.draw(ctx, 'GRID PURGED', OC.VW / 2, 280, { scale: 4, align: 'center', color: '#c9ff4d', glow: 16 });
      F.draw(ctx, this.maze.name + ' OFFLINE', OC.VW / 2, 340, { scale: 2, align: 'center', color: '#eafcff' });
      F.draw(ctx, 'LIVES BONUS ' + this.clearBonus, OC.VW / 2, 380, { scale: 1.5, align: 'center', color: '#ffd9a0' });
    },
    renderGameOver: function (ctx) {
      ctx.fillStyle = '#02030a';
      ctx.fillRect(0, 0, VW, VH);
      PT.draw(ctx);
      var gl = Math.sin(this.time * 20) > -0.8;
      F.draw(ctx, 'SYSTEM HALT', OC.VW / 2, 220, { scale: 5, align: 'center', color: gl ? '#ff3b4e' : '#801020', glow: 18 });
      F.draw(ctx, 'FINAL SCORE  ' + this.score, OC.VW / 2, 320, { scale: 2, align: 'center', color: '#eafcff' });
      if (this.newBest) F.draw(ctx, 'NEW PERSONAL BEST', OC.VW / 2, 360, { scale: 2, align: 'center', color: '#ffd9a0', glow: 8 });
      F.draw(ctx, 'CLEARED ' + this.levelIdx + '/' + OC.LEVELS.length + ' GRIDS' + (this.loop ? ' + ' + this.loop + ' LOOP(S)' : ''), OC.VW / 2, 396, { scale: 1.5, align: 'center', color: '#5d7fa3' });
      if (this.stateT > 2.4) {
        if (Math.sin(this.time * 4) > -0.3) F.draw(ctx, 'PRESS ENTER / A', OC.VW / 2, 480, { scale: 2, align: 'center', color: '#eafcff' });
      }
    },
    renderVictory: function (ctx) {
      ctx.fillStyle = '#02030a';
      ctx.fillRect(0, 0, VW, VH);
      if (Math.random() < 0.3) {
        PT.burst(OC.rand(100, VW - 100), OC.rand(80, 300), ['#c9ff4d', '#3df2ff', '#ff7ad9', '#ffd9a0'], 8, { speed: 120, life: 1, grav: 120, square: true });
      }
      PT.draw(ctx);
      this.bigTitle(ctx, 170);
      F.draw(ctx, 'ALL GRIDS PURGED', OC.VW / 2, 300, { scale: 3, align: 'center', color: '#c9ff4d', glow: 16 });
      F.draw(ctx, 'THE MACHINE IS COOL. YOU ARE LEGEND.', OC.VW / 2, 360, { scale: 1.5, align: 'center', color: '#ffd9a0' });
      F.draw(ctx, 'SCORE  ' + this.score, OC.VW / 2, 420, { scale: 2, align: 'center', color: '#eafcff' });
      if (this.stateT > 2.2 && Math.sin(this.time * 4) > -0.3) F.draw(ctx, 'PRESS ENTER / A', OC.VW / 2, 520, { scale: 2, align: 'center', color: '#eafcff' });
    },
    renderInputHints: function (ctx) {
      var msg = I.padConnected
        ? 'DPAD/STICK SELECT   A CONFIRM   B BACK'
        : 'ARROWS/WASD SELECT   ENTER CONFIRM   ESC BACK';
      F.draw(ctx, msg, OC.VW / 2, OC.VH - 36, { scale: 1.5, align: 'center', color: '#3d5f80' });
    }
  };

  OC.Game = G;
})(typeof window !== 'undefined' ? window : globalThis);
