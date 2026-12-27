/* OVERCLOCK — game.js : shell around the simulation.
   Everything that moves, hunts and dies lives in js/entities.js (OC.Sim) — the
   exact same code tools/bot.mjs runs headless.  This file only draws it, keeps
   score, and moves between screens. */
(function (root) {
  'use strict';
  var OC = root.OC;
  var T = OC.T, COLS = OC.COLS, ROWS = OC.ROWS, VW = OC.VW, VH = OC.VH;
  var F, S, I, PT;

  var C = {
    bg: '#03040c',
    wallCore: '#35e0ff',
    wallGlow: '#0a4a6e',
    dot: '#ffd9a0',
    power: '#ff7ad9',
    gate: '#ff5ea8',
    pen: '#2a1030',
    lime: '#c9ff4d',
    cyan: '#3df2ff',
    amber: '#ffe27a'
  };

  var SHAPE = {
    sentinel: 'sentinel', phantom: 'phantom', stalker: 'captain',
    drifter: 'drone', warden: 'warden'
  };

  var G = {
    state: 'boot', stateT: 0, time: 0,
    canvas: null, ctx: null, mazeLayer: null,
    levelIdx: 0, score: 0, hi: 0, lives: 3, nextExtra: 0,
    sim: null, demo: null,
    diedThisLevel: false, hitstop: 0, slowmo: 0.35,
    popups: [], menuIndex: 0, menuItems: [],
    flash: 0, newBest: false, audioReady: false, dpr: 1,

    /* ------------------------------- setup ------------------------------ */
    init: function (canvas) {
      F = OC.Font; S = OC.Sound; I = OC.Input; PT = OC.Particles;
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.hi = OC.hiScore();
      this.resize();
      root.addEventListener('resize', this.resize.bind(this));
      this.setState('boot');
    },
    resize: function () {
      var dpr = Math.min(2, root.devicePixelRatio || 1);
      this.dpr = dpr;
      this.canvas.width = VW * dpr;
      this.canvas.height = VH * dpr;
    },

    /* --------------------------- state machine -------------------------- */
    setState: function (s) {
      this.state = s;
      this.stateT = 0;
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
          S.setTrack(this.sim && this.sim.frightT > 0 ? 'fright' : 'game');
          break;
        case 'paused':
          this.menuItems = [
            { label: 'RESUME', act: function () { G.resume(); } },
            { label: 'RESTART MAZE', act: function () { S.setPaused(false); G.loadMaze(G.levelIdx); G.setState('ready'); } },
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
          this.clearBonus = OC.SCORE.clearBonus + (this.diedThisLevel ? 0 : 500);
          this.addScore(this.clearBonus, VW / 2, 300, C.lime);
          if (!this.diedThisLevel && this.lives < OC.LIVES_MAX) {
            this.lives++;
            this.addPopup('CLEAN SWEEP  +1 LIFE', VW / 2, 170, C.cyan, 2.4);
          }
          break;
        case 'gameover':
          S.setTrack(null);
          S.sfx.gameOver();
          this.saveRun();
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

    /* ---------------------------- run / mazes --------------------------- */
    startRun: function () {
      this.score = 0; this.lives = OC.START_LIVES;
      this.nextExtra = OC.EXTRA_LIFE_EVERY; this.newBest = false;
      PT.clear();
      this.loadMaze(0);
      this.setState('ready');
      S.sfx.uiConfirm();
    },
    loadMaze: function (i) {
      this.levelIdx = ((i % OC.LEVELS.length) + OC.LEVELS.length) % OC.LEVELS.length;
      this.sim = new OC.Sim(this.levelIdx);
      this.mazeLayer = this.buildMazeLayerFor(this.sim.maze);
      this.diedThisLevel = false;
      this.popups.length = 0;
      PT.clear();
    },
    respawn: function () {
      this.sim.respawn();
      PT.clear();
      this.setState('ready');
    },
    nextMaze: function () {
      if (this.levelIdx + 1 >= OC.LEVELS.length) { this.setState('victory'); return; }
      this.loadMaze(this.levelIdx + 1);
      this.setState('ready');
    },
    endRun: function () {
      this.setState('gameover');
    },

    /* ------------------------------ scoring ----------------------------- */
    addScore: function (n, x, y, color) {
      this.score += n;
      if (this.score >= this.nextExtra) {
        this.nextExtra += OC.EXTRA_LIFE_EVERY;
        if (this.lives < OC.LIVES_MAX) {
          this.lives++;
          S.sfx.extraLife();
          this.addPopup('EXTRA LIFE', VW / 2, 200, C.cyan, 1.6);
        }
      }
      if (x !== undefined) this.addPopup(String(n), x, y, color || '#fff', 0.9);
    },
    addPopup: function (text, x, y, color, life) {
      this.popups.push({ text: text, x: x, y: y, color: color || '#fff', t: 0, life: life || 1 });
    },
    addPopupTile: function (text, c, r, color, life) {
      this.addPopup(text, OC.tileCenterX(c), OC.tileCenterY(r) - 10, color, life);
    },

    /* ------------------------------- update ----------------------------- */
    update: function (dt) {
      this.time += dt;
      this.stateT += dt;
      OC.shake.update(dt);
      if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 3);
      this.updatePopups(dt);

      switch (this.state) {
        case 'boot':
          if (this.stateT > 1.4) this.setState('title');
          break;
        case 'title':
          this.updateDemo(dt);
          if (this.stateT > 0.4 && (I.pressed('confirm') || I.pressed('pause'))) {
            S.sfx.uiConfirm();
            this.setState('menu');
          }
          break;
        case 'menu': this.navMenu(dt); break;
        case 'howto':
        case 'scores':
          if (I.pressed('back') || I.pressed('confirm')) { S.sfx.uiBack(); this.setState('title'); }
          break;
        case 'ready':
          if (this.stateT > 2.2 || (this.stateT > 0.35 && I.pressed('confirm'))) this.setState('play');
          break;
        case 'play': this.updatePlay(dt); break;
        case 'paused': this.navMenu(dt); break;
        case 'dying':
          PT.update(dt);
          if (this.stateT > 1.5) {
            if (this.lives <= 0) this.endRun();
            else this.respawn();
          }
          break;
        case 'clear':
          PT.update(dt);
          if (this.stateT > 2.6 && (this.stateT > 3.4 || I.pressed('confirm'))) this.nextMaze();
          break;
        case 'gameover':
          PT.update(dt);
          if (this.stateT > 2.0 && I.pressed('confirm')) { S.sfx.uiConfirm(); this.setState('title'); }
          break;
        case 'victory':
          PT.update(dt);
          if (this.stateT > 2.2 && I.pressed('confirm')) { S.sfx.uiConfirm(); this.setState('title'); }
          break;
      }
      // M on the keyboard, Back or X on the pad: mute anywhere except during boot
      if ((I.pressed('sound') || I.pressed('select')) && this.state !== 'boot') this.toggleSound();
    },

    updatePlay: function (dt) {
      if (I.pressed('pause')) { S.sfx.uiConfirm(); this.setState('paused'); return; }
      var sim = this.sim;
      sim.setIntent(I.moveDir, true, I.boostHeld);
      sim.update(dt);
      this.handleEvents();
      PT.update(dt);
    },

    handleEvents: function () {
      var sim = this.sim, SC = OC.SCORE;
      for (var i = 0; i < sim.events.length; i++) {
        var e = sim.events[i];
        var x = e.c !== undefined ? OC.tileCenterX(e.c) : VW / 2;
        var y = e.r !== undefined ? OC.tileCenterY(e.r) : VH / 2;
        switch (e.e) {
          case 'dot':
            S.sfx.dot();
            this.addScore(SC.dot);
            break;
          case 'power':
            S.sfx.power();
            this.addScore(SC.power, x, y, C.power);
            PT.burst(x, y, [C.power, '#ffffff', C.cyan], 22, { speed: 150, life: 0.6, size: 3, square: true });
            this.flash = 0.5;
            S.setTrack('fright');
            break;
          case 'frightEnd':
            S.setTrack('game');
            break;
          case 'eat':
            var d = sim.daemons[e.idx];
            var gain = SC.comboBase * Math.pow(2, Math.min(e.combo - 1, 4));
            S.sfx.daemon(e.combo);
            this.addScore(gain, x, y, C.amber);
            PT.burst(x, y, [C.cyan, '#ffffff', C.amber], 26, { speed: 190, life: 0.7, size: 3.2, square: true });
            OC.shake.kick(3, 0.18);
            I.rumble(0.5, 0.3, 120);
            break;
          case 'dropSpawn':
            S.sfx.drop();
            this.addPopupTile('DATA DROP', e.c, e.r, C.amber, 1.2);
            break;
          case 'drop':
            S.sfx.drop();
            this.addScore(SC.drop, x, y, C.amber);
            PT.burst(x, y, [C.amber, '#ffffff'], 18, { speed: 130, life: 0.6, size: 3, square: true });
            break;
          case 'release':
            S.sfx.boost();
            break;
          case 'hunt':
            this.flash = Math.max(this.flash, 0.18);
            break;
          case 'boostStart':
            S.sfx.boost();
            I.rumble(0.2, 0.5, 90);
            break;
          case 'boostEnd':
            break;
          case 'death':
            this.onDeath(e);
            break;
          case 'clear':
            this.setState('clear');
            break;
        }
      }
    },

    onDeath: function (e) {
      this.lives--;
      this.diedThisLevel = true;
      S.setTrack(null);
      S.sfx.death();
      OC.shake.kick(9, 0.4);
      I.rumble(0.9, 0.6, 380);
      var x = OC.tileCenterX(e.c), y = OC.tileCenterY(e.r);
      PT.burst(x, y, [C.lime, '#ffffff', C.cyan], 40, { speed: 230, life: 0.9, size: 3.4, square: true });
      this.addPopup('SIGNAL LOST', x, y - 24, '#ff5a6e', 1.4);
      this.setState('dying');
    },

    navMenu: function (dt) {
      var items = this.menuItems;
      if (!items.length) return;
      if (I.pressed('up')) { this.menuIndex = (this.menuIndex + items.length - 1) % items.length; S.sfx.uiMove(); }
      if (I.pressed('down')) { this.menuIndex = (this.menuIndex + 1) % items.length; S.sfx.uiMove(); }
      if (I.pressed('confirm')) { I.consumeEdges(); items[this.menuIndex].act(); return; }
      if (I.pressed('back') || I.pressed('pause')) {
        S.sfx.uiBack();
        if (this.state === 'paused') this.resume();
        else this.setState('title');
      }
    },
    resume: function () { S.setPaused(false); this.setState('play'); },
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

    /* -------------------------- attract-mode demo ----------------------- */
    buildDemo: function () {
      var sim = new OC.Sim(0);
      // let the crew out immediately so the title screen has something to watch
      for (var i = 0; i < sim.daemons.length; i++) {
        sim.daemons[i].releaseAt = 0.6 + i * 2.2;
      }
      this.demo = { sim: sim, layer: this.buildMazeLayerFor(sim.maze) };
    },
    updateDemo: function (dt) {
      var dm = this.demo;
      if (!dm) return;
      var sim = dm.sim;
      sim.setIntent('none', false, false);
      sim.update(dt);
      for (var i = 0; i < sim.events.length; i++) {
        if (sim.events[i].e === 'death') { sim.respawn(); break; }
      }
      PT.update(dt);
    },

    /* ---------------------------- score storage ------------------------- */
    saveRun: function () {
      this.newBest = this.score > OC.hiScore();
      OC.saveHiScore(this.score);
      this.hi = OC.hiScore();
      var runs = [];
      try { runs = JSON.parse(OC.store.get('oc_runs') || '[]'); } catch (e) { runs = []; }
      runs.push({ s: this.score, lv: this.levelIdx + 1, w: this.state === 'victory' });
      runs.sort(function (a, b) { return b.s - a.s; });
      OC.store.set('oc_runs', JSON.stringify(runs.slice(0, 6)));
    },
    loadRuns: function () {
      try { return JSON.parse(OC.store.get('oc_runs') || '[]'); } catch (e) { return []; }
    },

    /* ------------------------------ maze art ---------------------------- */
    buildMazeLayerFor: function (maze) {
      var cv = document.createElement('canvas');
      cv.width = VW; cv.height = VH;
      var ctx = cv.getContext('2d');
      ctx.strokeStyle = 'rgba(40,90,140,0.07)';
      ctx.lineWidth = 1;
      for (var gx = 0; gx <= VW; gx += 32) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, VH); ctx.stroke(); }
      for (var gy = 0; gy <= VH; gy += 32) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(VW, gy); ctx.stroke(); }

      var self = this;
      // corridor floor: the lanes are the maze, so paint them first
      ctx.save();
      for (var lr = 0; lr < ROWS; lr++) {
        for (var lc = 0; lc < COLS; lc++) {
          if (maze.grid[lr * COLS + lc] === 1) continue;
          var lx = OC.MAZE_X + lc * T, ly = OC.MAZE_Y + lr * T;
          ctx.fillStyle = 'rgba(18,58,92,0.55)';
          ctx.fillRect(lx, ly, T, T);
          ctx.fillStyle = 'rgba(90,200,255,0.05)';
          ctx.fillRect(lx + 3, ly + 3, T - 6, T - 6);
        }
      }
      ctx.restore();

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

      // the pen: a dark cell block with a magenta rim
      ctx.save();
      ctx.fillStyle = 'rgba(255,94,168,0.07)';
      for (var p = 0; p < maze.penCells.length; p++) {
        var pc = maze.penCells[p];
        ctx.fillRect(OC.MAZE_X + pc.c * T, OC.MAZE_Y + pc.r * T, T, T);
      }
      ctx.strokeStyle = 'rgba(255,94,168,0.5)';
      ctx.lineWidth = 1.5;
      var box = this.penBox(maze);
      ctx.strokeRect(OC.MAZE_X + box.c0 * T + 3, OC.MAZE_Y + box.r0 * T + 3,
                     (box.c1 - box.c0 + 1) * T - 6, (box.r1 - box.r0 + 1) * T - 6);
      ctx.restore();

      // gate bars
      ctx.save();
      ctx.fillStyle = C.gate;
      ctx.shadowColor = C.gate; ctx.shadowBlur = 8;
      for (var g = 0; g < maze.gates.length; g++) {
        var gt = maze.gates[g];
        ctx.fillRect(OC.MAZE_X + gt.c * T + 2, OC.MAZE_Y + gt.r * T + T / 2 - 2, T - 4, 4);
      }
      ctx.restore();

      // warp tunnels: yellow chevrons at both edges of every wrapping row
      ctx.save();
      ctx.strokeStyle = C.amber;
      ctx.shadowColor = C.amber; ctx.shadowBlur = 8;
      ctx.lineWidth = 2;
      for (var tr = 0; tr < maze.tunnels.length; tr++) {
        var ty = OC.MAZE_Y + maze.tunnels[tr] * T + T / 2;
        [[OC.MAZE_X - 14, -1], [OC.MAZE_X + COLS * T + 14, 1]].forEach(function (m) {
          for (var k = -1; k <= 1; k++) {
            ctx.beginPath();
            ctx.moveTo(m[0] - m[1] * 5, ty + k * 7 - 4);
            ctx.lineTo(m[0] + m[1] * 3, ty + k * 7);
            ctx.lineTo(m[0] - m[1] * 5, ty + k * 7 + 4);
            ctx.stroke();
          }
        });
      }
      ctx.restore();
      return cv;
    },
    penBox: function (maze) {
      var c0 = 999, c1 = -1, r0 = 999, r1 = -1;
      for (var i = 0; i < maze.penCells.length; i++) {
        var p = maze.penCells[i];
        c0 = Math.min(c0, p.c); c1 = Math.max(c1, p.c);
        r0 = Math.min(r0, p.r); r1 = Math.max(r1, p.r);
      }
      return { c0: c0, c1: c1, r0: r0, r1: r1 };
    },
    solid: function (maze, c, r) {
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return true;
      return maze.grid[r * COLS + c] === 1;
    },

    /* ------------------------------- render ----------------------------- */
    px: function (x) { return OC.MAZE_X + x * T + T / 2; },
    py: function (y) { return OC.MAZE_Y + y * T + T / 2; },

    render: function () {
      var ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, VW, VH);

      switch (this.state) {
        case 'boot': this.renderBoot(ctx); break;
        case 'title': this.renderTitle(ctx); break;
        case 'menu': this.renderMenu(ctx, this.menuItems); break;
        case 'howto': this.renderHowto(ctx); break;
        case 'scores': this.renderScores(ctx); break;
        case 'ready': this.renderReady(ctx); break;
        case 'play': this.renderWorld(ctx, this.sim, this.mazeLayer, 1, true); this.renderHUD(ctx); break;
        case 'paused':
          this.renderWorld(ctx, this.sim, this.mazeLayer, 0.45, true);
          this.renderHUD(ctx); this.renderPause(ctx);
          break;
        case 'dying': this.renderWorld(ctx, this.sim, this.mazeLayer, 1, false); this.renderHUD(ctx); break;
        case 'clear': this.renderClear(ctx); break;
        case 'gameover': this.renderGameOver(ctx); break;
        case 'victory': this.renderVictory(ctx); break;
      }
      this.renderAudioHint(ctx);
    },

    renderWorld: function (ctx, sim, layer, alpha, showPlayer) {
      var maze = sim.maze;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(OC.shake.x, OC.shake.y);
      ctx.drawImage(layer, 0, 0);

      // pellets
      var pulse = 0.6 + 0.4 * Math.sin(this.time * 6);
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          var p = maze.pellet[r * COLS + c];
          if (!p) continue;
          var x = OC.tileCenterX(c), y = OC.tileCenterY(r);
          if (p === 1) {
            ctx.fillStyle = C.dot;
            ctx.shadowColor = C.dot; ctx.shadowBlur = 4;
            ctx.globalAlpha = alpha * (0.72 + 0.28 * pulse);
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
            ctx.beginPath(); ctx.arc(0, 0, 9 + Math.sin(this.time * 5) * 3, 0, OC.tau); ctx.stroke();
            ctx.restore();
            ctx.globalAlpha = alpha;
          }
        }
      }
      ctx.shadowBlur = 0;

      // data drop
      if (sim.drop) {
        var dr = sim.drop;
        var bob = Math.sin(this.time * 5) * 2;
        var fade = dr.t < 1.6 ? (Math.sin(dr.t * 14) > 0 ? 0.35 : 1) : 1;
        ctx.save();
        ctx.globalAlpha = alpha * fade;
        ctx.translate(this.px(dr.c), this.py(dr.r) + bob);
        ctx.shadowColor = C.amber; ctx.shadowBlur = 14;
        ctx.fillStyle = '#ff9d3e'; ctx.fillRect(-7, -7, 14, 14);
        ctx.fillStyle = C.amber; ctx.fillRect(-4, -4, 8, 8);
        ctx.fillStyle = '#fff'; ctx.fillRect(-1.5, -1.5, 3, 3);
        ctx.restore();
      }

      // trails: where each walker has been in the last half second
      var i;
      for (i = 0; i < sim.daemons.length; i++) this.drawTrail(ctx, sim.daemons[i], alpha);
      if (showPlayer) this.drawTrail(ctx, sim.player, alpha * 0.8);

      for (i = 0; i < sim.daemons.length; i++) this.drawDaemon(ctx, sim.daemons[i], alpha, sim);
      if (showPlayer) this.drawPlayer(ctx, sim.player, alpha);

      PT.draw(ctx);

      if (sim.frightT > 0) {
        var fa = sim.frightT < 2 ? 0.10 + 0.06 * Math.sin(this.time * 16) : 0.06;
        ctx.fillStyle = 'rgba(50,90,255,' + fa + ')';
        ctx.fillRect(-40, -40, VW + 80, VH + 80);
      }
      ctx.restore();

      if (this.flash > 0) {
        ctx.save();
        ctx.globalAlpha = this.flash * 0.5;
        ctx.fillStyle = '#8fd8ff';
        ctx.fillRect(0, 0, VW, VH);
        ctx.restore();
      }

      for (i = 0; i < this.popups.length; i++) {
        var pp = this.popups[i];
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - pp.t / pp.life);
        F.draw(ctx, pp.text, pp.x, pp.y, { scale: 2, color: pp.color, align: 'center', glow: 8, shadow: 'rgba(0,0,0,0.8)' });
        ctx.restore();
      }
    },

    drawTrail: function (ctx, w, alpha) {
      if (!w.trail || !w.trail.length) return;
      var col = w.kind === 'player' ? C.cyan : OC.rgba(w.def.color[0], w.def.color[1], w.def.color[2], 1);
      ctx.save();
      ctx.fillStyle = col;
      for (var i = 0; i < w.trail.length; i++) {
        var t = w.trail[i];
        var a = 1 - t.t / 0.55;
        if (a <= 0) continue;
        ctx.globalAlpha = alpha * a * 0.35;
        var s = 3 + a * 3;
        ctx.fillRect(this.px(t.x) - s / 2, this.py(t.y) - s / 2, s, s);
      }
      ctx.restore();
    },

    drawPlayer: function (ctx, p, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(this.px(p.x), this.py(p.y));
      var ang = { up: -Math.PI / 2, down: Math.PI / 2, left: Math.PI, right: 0, none: 0 }[p.dir] || 0;
      if (this.state === 'dying') { ctx.rotate(this.stateT * 9); ang = 0; }
      else ctx.rotate(ang);
      var R = T * 0.40;
      var moving = p.blocked || this.state === 'dying';
      var open = this.state === 'dying' ? 0.05 : (moving ? 0.2 : 0.16 + 0.3 * Math.abs(Math.sin(this.time * 14)));
      if (p.boosting) { ctx.shadowColor = C.cyan; ctx.shadowBlur = 24; }
      else { ctx.shadowColor = C.lime; ctx.shadowBlur = 14; }
      var grad = ctx.createLinearGradient(-R, 0, R, 0);
      grad.addColorStop(0, p.boosting ? C.cyan : C.lime);
      grad.addColorStop(1, '#ffffff');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, R, open * Math.PI, OC.tau - open * Math.PI);
      ctx.closePath();
      ctx.fill();
      // overclock sparks behind the player
      if (p.boosting) {
        ctx.globalAlpha = alpha * 0.6;
        ctx.fillStyle = C.cyan;
        for (var i = 0; i < 4; i++) {
          ctx.fillRect(-R - 4 - i * 5, -1 + Math.sin(this.time * 30 + i) * 3, 4, 2);
        }
      }
      ctx.restore();
    },

    drawDaemon: function (ctx, d, alpha, simOpt) {
      var sim = simOpt || this.sim;
      var fright = sim.frightT > 0 && (d.state === 'out' || d.state === 'leaving');
      var eyes = d.state === 'eyes';
      var body = d.def.color;
      ctx.save();
      ctx.globalAlpha = alpha * (d.state === 'home' ? 0.75 : 1);
      ctx.translate(this.px(d.x), this.py(d.y));
      var R = T * 0.38;

      if (!eyes) {
        var col = OC.rgba(body[0], body[1], body[2], 1);
        if (fright) col = (sim.frightT < 2 && Math.sin(this.time * 18) > 0) ? '#ffffff' : '#3ea6ff';
        ctx.fillStyle = col;
        ctx.shadowColor = fright ? '#3ea6ff' : OC.rgba(body[0], body[1], body[2], 0.8);
        ctx.shadowBlur = 12;
        this.daemonShape(ctx, SHAPE[d.type] || 'sentinel', R, fright ? Math.sin(this.time * 30) * 1.5 : 0);

        // intent ring: warm while hunting, cool while wandering, white on flip
        ctx.shadowBlur = 0;
        if (!fright) {
          var ring = d.phase === 'hunt' ? 'rgba(255,120,80,' : 'rgba(90,180,255,';
          ctx.strokeStyle = ring + (d.state === 'out' ? 0.55 : 0.25) + ')';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, R + 4.5, 0, OC.tau);
          ctx.stroke();
        }
        if (d.flipT > 0) {
          ctx.strokeStyle = 'rgba(255,255,255,' + (d.flipT / 0.55) * 0.8 + ')';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, R + 4 + (0.55 - d.flipT) * 26, 0, OC.tau);
          ctx.stroke();
        }
        // where it means to go: a short chevron ahead of it
        if (d.state === 'out' && !fright) {
          var v = OC.dirVec[d.dir] || OC.dirVec.none;
          ctx.fillStyle = OC.rgba(body[0], body[1], body[2], 0.55);
          for (var k2 = 1; k2 <= 2; k2++) {
            ctx.fillRect(v[0] * (R + 5 + k2 * 5) - 1.5, v[1] * (R + 5 + k2 * 5) - 1.5, 3, 3);
          }
        }
      }

      // eyes always show the heading
      var v2 = OC.dirVec[d.dir] || OC.dirVec.left;
      var ex = v2[0] * 3, ey = v2[1] * 3;
      var perp = [-v2[1], v2[0]];
      ctx.shadowBlur = 0;
      ctx.fillStyle = eyes ? '#9fd8ff' : (fright ? '#0a1030' : '#0a1030');
      [-1, 1].forEach(function (s) {
        ctx.beginPath();
        ctx.arc(perp[0] * s * 5 + ex, perp[1] * s * 5 + ey, 3.4, 0, OC.tau);
        ctx.fill();
      });
      if (!eyes && !fright) {
        ctx.fillStyle = '#fff';
        [-1, 1].forEach(function (s) {
          ctx.beginPath();
          ctx.arc(perp[0] * s * 5 + ex * 1.35, perp[1] * s * 5 + ey * 1.35, 1.4, 0, OC.tau);
          ctx.fill();
        });
      }
      if (fright) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.2;
        ctx.globalAlpha = alpha * 0.35;
        for (var k = 0; k < 4; k++) {
          var a1 = this.time * 7 + k * 1.7;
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
        case 'captain':
          for (i = 0; i < 6; i++) {
            a = -Math.PI / 2 + i * OC.tau / 6;
            ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * (R + jit * (i % 2)), Math.sin(a) * (R + jit * (i % 2)));
          }
          break;
        case 'drone':
          ctx.arc(0, 0, R * 0.86, 0, OC.tau);
          ctx.moveTo(R * 1.25, 0); ctx.arc(R * 1.25, 0, 2.4, 0, OC.tau);
          break;
        default:
          for (i = 0; i < 5; i++) {
            a = -Math.PI / 2 + i * OC.tau / 5;
            ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R);
          }
      }
      ctx.closePath();
      ctx.fill();
    },

    /* -------------------------------- HUD ------------------------------- */
    renderHUD: function (ctx) {
      var sim = this.sim, cfg = sim.cfg;
      F.draw(ctx, 'SCORE', 20, 16, { scale: 1, color: '#5d7fa3' });
      F.draw(ctx, String(this.score), 20, 26, { scale: 2, color: '#e8f6ff', glow: 6 });
      F.draw(ctx, 'HI', VW / 2, 16, { scale: 1, color: '#5d7fa3', align: 'center' });
      F.draw(ctx, String(this.hi), VW / 2, 26, { scale: 2, color: '#ffd9a0', align: 'center', glow: 5 });

      var left = sim.maze.remaining, total = sim.maze.totalPellets;
      F.draw(ctx, 'MAZE ' + (this.levelIdx + 1) + '/' + OC.LEVELS.length + '  ' + sim.maze.name,
        VW - 20, 16, { scale: 1, color: '#5d7fa3', align: 'right' });
      F.draw(ctx, left + '/' + total + ' BITS', VW - 20, 26, { scale: 1, color: '#3d5f80', align: 'right' });

      // progress bar under the score
      ctx.save();
      ctx.strokeStyle = '#20384e';
      ctx.strokeRect(20, 46, 180, 5);
      ctx.fillStyle = C.dot;
      ctx.fillRect(21, 47, 178 * (1 - left / total), 3);
      ctx.restore();

      // lives
      for (var i = 0; i < Math.min(this.lives, 6); i++) {
        ctx.save();
        ctx.translate(26 + i * 22, VH - 18);
        ctx.fillStyle = C.lime;
        ctx.shadowColor = C.lime; ctx.shadowBlur = 6;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 7, 0.25, OC.tau - 0.25); ctx.closePath(); ctx.fill();
        ctx.restore();
      }

      // overclock gauge
      var bx = VW / 2 - 70, by = VH - 32, bw = 140, bh = 8;
      var p = sim.player;
      ctx.save();
      ctx.strokeStyle = '#2a4a66';
      ctx.strokeRect(bx, by, bw, bh);
      var grd = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      grd.addColorStop(0, '#3df2ff'); grd.addColorStop(1, '#c9ff4d');
      ctx.fillStyle = p.boosting ? '#ffffff' : grd;
      ctx.shadowColor = C.cyan; ctx.shadowBlur = p.boosting ? 12 : 5;
      ctx.fillRect(bx + 1, by + 1, (bw - 2) * p.boost, bh - 2);
      if (p.boostCool > 0) {
        ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,60,90,0.65)';
        ctx.fillRect(bx + 1, by + 1, (bw - 2) * (p.boostCool / cfg.boostCooldown), bh - 2);
      }
      ctx.restore();
      F.draw(ctx, 'OVERCLOCK  SHIFT OR RT', VW / 2, VH - 19, { scale: 1, color: '#3d5f80', align: 'center' });

      // fright bar
      if (sim.frightT > 0) {
        var fw = 120 * (sim.frightT / cfg.fright);
        ctx.save();
        ctx.fillStyle = sim.frightT < 2 && Math.sin(this.time * 16) > 0 ? '#fff' : C.power;
        ctx.shadowColor = C.power; ctx.shadowBlur = 8;
        ctx.fillRect(VW / 2 - 60, 46, fw, 4);
        ctx.restore();
        F.draw(ctx, 'DAEMONS FLEEING', VW / 2, 54, { scale: 1, color: C.power, align: 'center' });
      }

      // crew status: who is loose and what they are doing
      var cx = 20, cy = VH - 44;
      for (var k = 0; k < sim.daemons.length; k++) {
        var d = sim.daemons[k];
        var col = d.def.color;
        ctx.save();
        ctx.translate(cx + k * 20, cy);
        ctx.globalAlpha = d.state === 'home' ? 0.35 : d.state === 'eyes' ? 0.5 : 1;
        ctx.fillStyle = OC.rgba(col[0], col[1], col[2], 1);
        this.daemonShape(ctx, SHAPE[d.type] || 'sentinel', 6, 0);
        if (d.phase === 'hunt' && d.state === 'out') {
          ctx.strokeStyle = 'rgba(255,150,90,0.9)';
          ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(0, 0, 9, 0, OC.tau); ctx.stroke();
        }
        ctx.restore();
      }
      F.draw(ctx, I.padConnected ? 'PAD' : 'KB', VW - 20, VH - 19, {
        scale: 1, align: 'right', color: I.padConnected ? '#7dff9a' : '#3d5f80'
      });
    },

    /* ------------------------------ screens ----------------------------- */
    bigTitle: function (ctx, y) {
      var t = 'OVERCLOCK';
      F.draw(ctx, t, VW / 2 + 3, y + 3, { scale: 9, align: 'center', color: 'rgba(255,40,90,0.55)' });
      F.draw(ctx, t, VW / 2 - 3, y - 1, { scale: 9, align: 'center', color: 'rgba(60,240,255,0.55)' });
      F.draw(ctx, t, VW / 2, y, { scale: 9, align: 'center', color: '#eafcff', glow: 14 });
    },

    renderBoot: function (ctx) {
      var flick = Math.sin(this.stateT * 40) > -0.6;
      if (flick && this.stateT > 0.3) {
        this.bigTitle(ctx, VH / 2 - 60 + Math.sin(this.stateT * 3) * 2);
        F.draw(ctx, 'BOOTING...', VW / 2, VH / 2 + 60, { scale: 2, align: 'center', color: '#5d7fa3' });
      }
      var pct = Math.min(1, this.stateT / 1.1);
      ctx.fillStyle = C.cyan;
      ctx.fillRect(VW / 2 - 100, VH / 2 + 90, 200 * pct, 4);
      if (this.stateT > 1.1 && Math.sin(this.time * 4) > -0.3) {
        F.draw(ctx, 'BOOTING...', VW / 2, VH / 2 + 130, { scale: 1.5, align: 'center', color: '#3d5f80' });
      }
    },

    renderTitle: function (ctx) {
      var dm = this.demo;
      if (dm) {
        ctx.save();
        ctx.globalAlpha = 0.34;
        ctx.drawImage(dm.layer, 0, 0);
        ctx.restore();
        ctx.save();
        ctx.translate(OC.shake.x, OC.shake.y);
        var sim = dm.sim;
        for (var i = 0; i < sim.daemons.length; i++) this.drawDaemon(ctx, sim.daemons[i], 0.65, sim);
        var pl = sim.player;
        ctx.globalAlpha = 0.7;
        ctx.fillStyle = C.lime; ctx.shadowColor = C.lime; ctx.shadowBlur = 16;
        ctx.beginPath(); ctx.arc(this.px(pl.x), this.py(pl.y), 7, 0, OC.tau); ctx.fill();
        ctx.restore();
        ctx.shadowBlur = 0;
      }
      var yo = Math.sin(this.time * 1.6) * 3;
      this.bigTitle(ctx, 150 + yo);
      F.draw(ctx, 'A NEON MAZE-CHASE', VW / 2, 250, { scale: 2, align: 'center', color: '#ffd9a0', glow: 6 });
      F.draw(ctx, OC.LEVELS.length + ' GENERATED GRIDS  ·  NO DEAD ENDS  ·  NO TRAPS',
        VW / 2, 282, { scale: 1, align: 'center', color: '#3d5f80' });
      if (Math.sin(this.time * 4) > -0.3) {
        F.draw(ctx, 'PRESS ENTER OR A', VW / 2, VH - 150, { scale: 2, align: 'center', color: '#eafcff', glow: 10 });
      }
      F.draw(ctx, 'ARROWS/WASD/STICK MOVE   SHIFT/RT OVERCLOCK   P START/PAUSE',
        VW / 2, VH - 100, { scale: 1, align: 'center', color: '#5d7fa3' });
      F.draw(ctx, 'SOUND IS SYNTHESIZED LIVE. NO FILES WERE HARMED.',
        VW / 2, VH - 40, { scale: 1, align: 'center', color: '#24405a' });
    },

    renderMenu: function (ctx, items) {
      this.bigTitle(ctx, 90);
      F.draw(ctx, this.state === 'paused' ? 'PAUSED' : 'MAIN MENU', VW / 2, 200,
        { scale: 2, align: 'center', color: '#5d7fa3' });
      for (var i = 0; i < items.length; i++) {
        var y = 260 + i * 46;
        var sel = i === this.menuIndex;
        if (sel) {
          ctx.save();
          ctx.fillStyle = C.lime; ctx.shadowColor = C.lime; ctx.shadowBlur = 10;
          var tri = VW / 2 - F.width(items[i].label, 2) / 2 - 24 + Math.sin(this.time * 8) * 3;
          ctx.beginPath();
          ctx.moveTo(tri, y + 4); ctx.lineTo(tri + 10, y + 8); ctx.lineTo(tri, y + 12);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        F.draw(ctx, items[i].label, VW / 2, y, {
          scale: 2, align: 'center', color: sel ? '#eafcff' : '#4d7093', glow: sel ? 8 : 0
        });
      }
      this.renderInputHints(ctx);
    },
    renderPause: function (ctx) {
      ctx.fillStyle = 'rgba(2,4,12,0.72)';
      ctx.fillRect(0, 0, VW, VH);
      var items = this.menuItems;
      var panelH = 150 + items.length * 46;
      ctx.save();
      ctx.fillStyle = 'rgba(4,10,22,0.92)';
      ctx.strokeStyle = C.wallCore; ctx.lineWidth = 2;
      ctx.shadowColor = C.wallCore; ctx.shadowBlur = 16;
      var py = VH / 2 - panelH / 2;
      ctx.fillRect(VW / 2 - 210, py, 420, panelH);
      ctx.strokeRect(VW / 2 - 210, py, 420, panelH);
      ctx.restore();
      F.draw(ctx, 'PAUSED', VW / 2, py + 34, { scale: 3, align: 'center', color: '#eafcff', glow: 10 });
      F.draw(ctx, OC.LEVELS[this.levelIdx].name, VW / 2, py + 76, { scale: 1.5, align: 'center', color: '#5d7fa3' });
      for (var i = 0; i < items.length; i++) {
        var y = py + 120 + i * 46;
        var sel = i === this.menuIndex;
        if (sel) {
          ctx.save();
          ctx.fillStyle = C.lime; ctx.shadowColor = C.lime; ctx.shadowBlur = 10;
          var tri = VW / 2 - F.width(items[i].label, 2) / 2 - 22 + Math.sin(this.time * 8) * 3;
          ctx.beginPath();
          ctx.moveTo(tri, y + 4); ctx.lineTo(tri + 10, y + 8); ctx.lineTo(tri, y + 12);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        F.draw(ctx, items[i].label, VW / 2, y, {
          scale: 2, align: 'center', color: sel ? '#eafcff' : '#4d7093', glow: sel ? 8 : 0
        });
      }
      this.renderInputHints(ctx, VH - 52);
    },
    renderHowto: function (ctx) {
      var y = 54;
      F.draw(ctx, 'HOW TO PLAY', VW / 2, y, { scale: 3, align: 'center', color: '#eafcff', glow: 8 }); y += 56;
      var lines = [
        [C.lime, 'EAT EVERY DATA BIT IN THE GRID TO PURGE THE MAZE.'],
        [C.dot, 'BITS ARE 10. PULSE CELLS ARE 50 AND SCARE THE CREW.'],
        [C.power, 'WHILE THEY FLEE THEY ARE SLOW AND EDIBLE - CHAIN THEM'],
        [C.power, 'FOR 200, 400, 800... BUT THE FEAR RUNS OUT FAST.'],
        [C.cyan, 'YOU ARE ALWAYS FASTER THAN A DAEMON. OVERCLOCK (SHIFT/RT)'],
        [C.cyan, 'TURNS THAT GAP INTO AN ESCAPE - IT RUNS OUT AND RECHARGES.'],
        [C.amber, 'YELLOW CHEVRONS ARE WARP TUNNELS. DAEMONS SLOW DOWN IN THEM.'],
        ['#ff5a6e', 'A SOBER DAEMON TAKES A LIFE. THEY HUNT IN TURNS: WATCH'],
        ['#ff5a6e', 'THEIR EYES AND THE RING AROUND THEM - RED RING = HUNTING.'],
        [C.gate, 'CLEAR A MAZE WITHOUT LOSING A LIFE AND YOU GET AN EXTRA ONE.']
      ];
      for (var i = 0; i < lines.length; i++) {
        F.draw(ctx, lines[i][1], VW / 2, y, { scale: 1.5, align: 'center', color: lines[i][0] });
        y += 27;
      }
      y += 12;
      F.draw(ctx, 'CONTROLS', VW / 2, y, { scale: 2, align: 'center', color: '#eafcff' }); y += 30;
      F.draw(ctx, 'KEYBOARD   ARROWS OR WASD MOVE - ENTER/SPACE GO - ESC BACK', VW / 2, y,
        { scale: 1.5, align: 'center', color: '#5d7fa3' }); y += 24;
      F.draw(ctx, '           P PAUSE - SHIFT OVERCLOCK - M SOUND', VW / 2, y,
        { scale: 1.5, align: 'center', color: '#5d7fa3' }); y += 28;
      F.draw(ctx, '8BITDO ULTIMATE 2 (STANDARD MAPPING)', VW / 2, y,
        { scale: 1.5, align: 'center', color: '#7dff9a' }); y += 24;
      F.draw(ctx, '           DPAD/STICK MOVE - A GO - B BACK - START PAUSE', VW / 2, y,
        { scale: 1.5, align: 'center', color: '#5d7fa3' }); y += 24;
      F.draw(ctx, '           RB OR RT OVERCLOCK. RUMBLE ON BITES AND DEATHS.', VW / 2, y,
        { scale: 1.5, align: 'center', color: '#5d7fa3' });
      F.draw(ctx, 'ESC OR B BACK', VW / 2, VH - 36, { scale: 2, align: 'center', color: '#eafcff', glow: 6 });
    },
    renderScores: function (ctx) {
      F.draw(ctx, 'HIGH SCORES', VW / 2, 80, { scale: 3, align: 'center', color: '#eafcff', glow: 8 });
      var runs = this.loadRuns();
      if (!runs.length) {
        F.draw(ctx, 'NO RUNS YET. THE GRID WAITS.', VW / 2, 300, { scale: 2, align: 'center', color: '#5d7fa3' });
      }
      for (var i = 0; i < runs.length; i++) {
        var r = runs[i];
        var txt = (i + 1) + '.  ' + ('      ' + r.s).slice(-8) + '   MAZE ' + r.lv +
          (r.w ? '  ALL GRIDS PURGED' : '');
        F.draw(ctx, txt, VW / 2, 170 + i * 44, { scale: 2, align: 'center', color: i === 0 ? '#ffd9a0' : '#7fa3c4' });
      }
      F.draw(ctx, 'BEST ' + this.hi, VW / 2, 520, { scale: 2, align: 'center', color: C.lime });
      F.draw(ctx, 'ESC OR B BACK', VW / 2, VH - 36, { scale: 2, align: 'center', color: '#eafcff', glow: 6 });
    },
    renderReady: function (ctx) {
      this.renderWorld(ctx, this.sim, this.mazeLayer, 0.5, true);
      var cfg = this.sim.cfg;
      var crew = [];
      for (var i = 0; i < this.sim.daemons.length; i++) {
        var d = this.sim.daemons[i];
        crew.push(OC.DAEMONS[d.type].label.slice(0, 4));
      }
      F.draw(ctx, 'MAZE ' + (this.levelIdx + 1) + ' OF ' + OC.LEVELS.length, VW / 2, 200,
        { scale: 2, align: 'center', color: '#5d7fa3' });
      F.draw(ctx, cfg.name, VW / 2, 240, { scale: 4, align: 'center', color: '#eafcff', glow: 12 });
      F.draw(ctx, cfg.tag.toUpperCase(), VW / 2, 300, { scale: 1.5, align: 'center', color: '#ffd9a0' });
      F.draw(ctx, this.sim.daemons.length + ' DAEMONS   OVERCLOCK ' + cfg.fright + 'S   TUNNELS ' +
        this.sim.maze.tunnels.length, VW / 2, 344, { scale: 1.5, align: 'center', color: C.cyan });
      F.draw(ctx, 'CREW: ' + crew.join(' '), VW / 2, 374, { scale: 1.5, align: 'center', color: '#7fa3c4' });
      if (this.diedThisLevel) {
        F.draw(ctx, 'LIVES LEFT ' + this.lives, VW / 2, 410, { scale: 1.5, align: 'center', color: '#ff5a6e' });
      }
      if (this.stateT < 0.6) {
        ctx.save();
        ctx.globalAlpha = 1 - this.stateT / 0.6;
        F.draw(ctx, cfg.name, VW / 2, 240, { scale: 4 + this.stateT * 8, align: 'center', color: '#fff' });
        ctx.restore();
      }
      if (Math.sin(this.time * 5) > -0.2) {
        F.draw(ctx, 'ENTER / A TO GO', VW / 2, 470, { scale: 1.5, align: 'center', color: '#eafcff' });
      }
    },
    renderClear: function (ctx) {
      this.renderWorld(ctx, this.sim, this.mazeLayer, 1, false);
      this.renderHUD(ctx);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.sin(this.stateT * 12) > 0 ? 0.2 : 0.06;
      ctx.drawImage(this.mazeLayer, 0, 0);
      ctx.restore();
      F.draw(ctx, 'GRID PURGED', VW / 2, 270, { scale: 4, align: 'center', color: C.lime, glow: 16 });
      F.draw(ctx, this.sim.maze.name + ' OFFLINE', VW / 2, 330, { scale: 2, align: 'center', color: '#eafcff' });
      F.draw(ctx, 'MAZE BONUS ' + this.clearBonus, VW / 2, 372, { scale: 1.5, align: 'center', color: '#ffd9a0' });
      F.draw(ctx, (this.levelIdx + 1 < OC.LEVELS.length ? 'NEXT: ' + OC.LEVELS[this.levelIdx + 1].name
        : 'THE CORE IS NEXT'), VW / 2, 410, { scale: 1.5, align: 'center', color: '#5d7fa3' });
    },
    renderGameOver: function (ctx) {
      ctx.fillStyle = '#02030a';
      ctx.fillRect(0, 0, VW, VH);
      PT.draw(ctx);
      var gl = Math.sin(this.time * 20) > -0.8;
      F.draw(ctx, 'SYSTEM HALT', VW / 2, 220, { scale: 5, align: 'center', color: gl ? '#ff3b4e' : '#801020', glow: 18 });
      F.draw(ctx, 'FINAL SCORE  ' + this.score, VW / 2, 320, { scale: 2, align: 'center', color: '#eafcff' });
      if (this.newBest) F.draw(ctx, 'NEW PERSONAL BEST', VW / 2, 360, { scale: 2, align: 'center', color: '#ffd9a0', glow: 8 });
      F.draw(ctx, 'FELL ON MAZE ' + (this.levelIdx + 1) + ' OF ' + OC.LEVELS.length +
        '  ·  ' + OC.LEVELS[this.levelIdx].name,
        VW / 2, 396, { scale: 1.5, align: 'center', color: '#5d7fa3' });
      F.draw(ctx, 'THE CREW KEEPS THE GRID. FOR NOW.', VW / 2, 430, { scale: 1.5, align: 'center', color: '#3d5f80' });
      if (this.stateT > 2.0 && Math.sin(this.time * 4) > -0.3) {
        F.draw(ctx, 'PRESS ENTER / A', VW / 2, 500, { scale: 2, align: 'center', color: '#eafcff' });
      }
    },
    renderVictory: function (ctx) {
      ctx.fillStyle = '#02030a';
      ctx.fillRect(0, 0, VW, VH);
      if (OC.random() < 0.3) {
        PT.burst(OC.rand(100, VW - 100), OC.rand(80, 300),
          [C.lime, C.cyan, C.power, C.dot], 8, { speed: 120, life: 1, grav: 120, square: true });
      }
      PT.draw(ctx);
      this.bigTitle(ctx, 150);
      F.draw(ctx, 'ROOT ACCESS GRANTED', VW / 2, 280, { scale: 3, align: 'center', color: C.lime, glow: 16 });
      F.draw(ctx, 'SIX GRIDS PURGED. THE MACHINE RUNS COOL AND YOU OWN IT.',
        VW / 2, 340, { scale: 1.5, align: 'center', color: '#ffd9a0' });
      F.draw(ctx, 'FINAL SCORE  ' + this.score, VW / 2, 400, { scale: 2, align: 'center', color: '#eafcff' });
      F.draw(ctx, this.newBest ? 'NEW PERSONAL BEST' : 'BEST ' + this.hi, VW / 2, 436,
        { scale: 1.5, align: 'center', color: C.cyan });
      F.draw(ctx, 'THANK YOU FOR PLAYING OVERCLOCK', VW / 2, 480, { scale: 1.5, align: 'center', color: '#5d7fa3' });
      if (this.stateT > 2.2 && Math.sin(this.time * 4) > -0.3) {
        F.draw(ctx, 'PRESS ENTER / A', VW / 2, 540, { scale: 2, align: 'center', color: '#eafcff' });
      }
    },
    renderInputHints: function (ctx, y) {
      y = y === undefined ? VH - 36 : y;
      var msg = I.padConnected
        ? 'DPAD/STICK SELECT   A CONFIRM   B BACK'
        : 'ARROWS/WASD SELECT   ENTER CONFIRM   ESC BACK';
      F.draw(ctx, msg, VW / 2, y, { scale: 1.5, align: 'center', color: '#3d5f80' });
    },
    /* Browsers only let audio start after a key/click/touch; a gamepad button
       is not user activation, so say so instead of failing silently. */
    renderAudioHint: function (ctx) {
      if (this.audioReady || this.state === 'boot') return;
      var y = VH - 78;
      ctx.save();
      ctx.globalAlpha = 0.85 + 0.15 * Math.sin(this.time * 5);
      F.draw(ctx, 'SOUND NEEDS ONE KEY PRESS OR CLICK FIRST', VW / 2, y,
        { scale: 1.5, align: 'center', color: '#ffd9a0', glow: 6 });
      F.draw(ctx, '(A GAMEPAD BUTTON CANNOT WAKE THE AUDIO DRIVER)', VW / 2, y + 18,
        { scale: 1, align: 'center', color: '#5d7fa3' });
      ctx.restore();
    }
  };

  OC.Game = G;
})(typeof window !== 'undefined' ? window : globalThis);
